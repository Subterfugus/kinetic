import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {chatgptBridge} from './chatgpt-server.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist');
const port = Number(process.env.PORT) || 4173;
const origin = `http://127.0.0.1:${port}`;
// Development only: `npm run dev:ai` passes --dev-claude, and the coach can then answer through the Claude Code CLI
// signed in on this computer instead of an API key. Off by default, so a plain `npm start` never exposes it.
const devClaude = process.env.KINETIC_DEV_CLAUDE === '1' || process.argv.includes('--dev-claude');
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};
// Sent with every file: the app is never framed by another site (its dialogs could be clicked through an invisible frame),
// files can't be loaded cross-origin as scripts or images, and source links don't tell the site the local address.
const headers = {'Cache-Control':'no-cache','Service-Worker-Allowed':'/','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Content-Security-Policy':"frame-ancestors 'none'",'Referrer-Policy':'no-referrer','Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Resource-Policy':'same-origin'};

const server = http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { res.writeHead(400).end('Invalid path'); return; }
  if (pathname.startsWith('/dev-claude/')) { devBridge(req, res, pathname); return; }
  if (pathname.startsWith('/chatgpt/') || pathname === '/auth/callback') {
    chatgptBridge(req, res, pathname, port).catch(() => res.writeHead(502).end());
    return;
  }
  // A NUL byte (%00) made fs.readFile throw outside the callback, and that one request stopped the server. A colon is never in a
  // file name here; on Windows it names an alternate data stream (index.html::$DATA) or a drive.
  if (/[\0:]/.test(pathname)) { res.writeHead(400).end('Invalid path'); return; }
  const target = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!target.startsWith(root + path.sep)) { res.writeHead(403).end('Forbidden'); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  const done = (error, data) => {
    if (error) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, {'Content-Type':types[path.extname(target).toLowerCase()] || 'application/octet-stream', ...headers});
    res.end(req.method === 'HEAD' ? undefined : data);
  };
  try { fs.readFile(target, done); } catch (error) { done(error); }
});

// ---- Development bridge: an Anthropic Messages endpoint answered by `claude -p` ----
// Only requests from this server's own pages are accepted: the Origin must match and the JSON content type forces a CORS
// preflight, which this server never answers, so another website open in the browser cannot reach it.
function apiError(res, status, type, message) {
  res.writeHead(status, {'Content-Type':'application/json'}).end(JSON.stringify({type:'error', error:{type, message}}));
}
const BRIDGE_LIMIT = 30e6;
function devBridge(req, res, pathname) {
  // DNS rebinding: a website whose name is made to resolve to 127.0.0.1 is same-origin with itself and sends its own name as
  // Host. The Origin check below already stops it; answering only this server's own names stops it even reading the status.
  if (req.headers.host !== `127.0.0.1:${port}` && req.headers.host !== `localhost:${port}`) { apiError(res, 403, 'permission_error', 'The bridge answers only on 127.0.0.1 or localhost.'); return; }
  if (pathname === '/dev-claude/status' && req.method === 'GET') { res.writeHead(200, {'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({enabled:devClaude})); return; }
  if (!devClaude) { apiError(res, 404, 'not_found_error', 'The local Claude Code bridge is off. Start the server with npm run dev:ai.'); return; }
  const sameOrigin = req.headers.origin === origin || req.headers.origin === `http://localhost:${port}`;
  if (pathname !== '/dev-claude/v1/messages' || req.method !== 'POST') { apiError(res, 404, 'not_found_error', 'Unknown bridge path.'); return; }
  if (!sameOrigin || !String(req.headers['content-type']).startsWith('application/json')) { apiError(res, 403, 'permission_error', 'Only Kinetic pages on this server can use the bridge.'); return; }
  // Too large (photos in a long chat): a 413 the SDK turns into a plain message, instead of a cut connection that reads as
  // "the bridge didn't answer". The body is read to the end (and not kept past the limit) so the answer arrives.
  const tooLarge = () => apiError(res, 413, 'request_too_large', 'The request is larger than the bridge accepts (30 MB). Start a new chat or send fewer photos.');
  let size = 0; const chunks = [];
  req.on('data', c => { size += c.length; if (size <= BRIDGE_LIMIT) chunks.push(c); });
  req.on('end', () => { if (size > BRIDGE_LIMIT) { tooLarge(); return; } let body; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { apiError(res, 400, 'invalid_request_error', 'Invalid JSON.'); return; } runClaude(body, req, res); });
}

const text = content => typeof content === 'string' ? content : (content || []).map(b => b.type === 'text' ? b.text : b.type === 'image' ? '[photo]' : '').filter(Boolean).join('\n');
// The CLI takes one new user turn, so earlier turns travel as a transcript in front of the latest message, and the app's
// mid-conversation system messages (the journal summary) travel as tagged text.
export function cliContent(messages) {
  const list = (messages || []).filter(m => ['user','assistant','system'].includes(m.role)), lastUser = list.findLastIndex(m => m.role === 'user');
  if (lastUser < 0 || list.slice(lastUser + 1).some(m => m.role === 'assistant')) throw Error('The last message must come from the user.');
  const last = list[lastUser], label = {user:'User', assistant:'Assistant', system:'App (system message)'};
  const blocks = typeof last.content === 'string' ? [{type:'text', text:last.content}] : last.content.flatMap(b => b.type === 'text' ? [{type:'text', text:b.text}] : b.type === 'image' && b.source?.type === 'base64' ? [{type:'image', source:b.source}] : []);
  const earlier = list.slice(0, lastUser).map(m => label[m.role] + ':\n' + text(m.content)).join('\n\n');
  if (earlier) blocks.unshift({type:'text', text:'<earlier_conversation>\n' + earlier + '\n</earlier_conversation>\n\nThe user\'s latest message follows.'});
  for (const m of list.slice(lastUser + 1)) blocks.push({type:'text', text:'<system_message from="app">\n' + text(m.content) + '\n</system_message>'});
  return blocks;
}

// The only tool a request can turn on: web search, when its body asks for Anthropic's own web search tool. Claude Code then gets its
// WebSearch tool and nothing else; every other tool in a body is ignored. Claude Code has no search limit to set, so max_uses is
// kept by the instructions alone.
export const wantsSearch = body => Array.isArray(body?.tools) && body.tools.some(t => t?.name === 'web_search' && /^web_search_\d{8}$/.test(String(t.type)));
export const toolArgs = body => wantsSearch(body) ? ['--tools', 'WebSearch', '--allowedTools', 'WebSearch'] : ['--tools', ''];

// Claude Code's search result is text with a JSON list of links in it. Returns the API's result block: those links, or an error.
export function searchResult(block) {
  const body = typeof block.content === 'string' ? block.content : (block.content || []).map(b => b?.text || '').join('\n'), at = body.indexOf('Links: [');
  let links = [];
  if (at >= 0) for (let end = body.indexOf(']', at); end > 0; end = body.indexOf(']', end + 1)) { try { links = JSON.parse(body.slice(at + 7, end + 1)); break; } catch { /* A title can hold a bracket: try the next one. */ } }
  const results = links.filter(l => typeof l?.url === 'string').map(l => ({type:'web_search_result', url:l.url, title:String(l.title || ''), encrypted_content:'', page_age:null}));
  return {type:'web_search_tool_result', tool_use_id:String(block.tool_use_id), content:block.is_error ? {type:'web_search_tool_result_error', error_code:'unavailable'} : results};
}

// Claude Code streams a second message when it retries on a fallback model (after a refusal, for example) and after each web search.
// The SDK accepts one message per response, so each message's closing events are held back; the next message drops them and continues
// the same one, with its content blocks numbered after the earlier ones. flush() sends the last message's closing events.
// A search is passed on as the API's own blocks (server_tool_use, then web_search_tool_result), and the final usage covers every
// message of a search turn plus the number of searches, as on the API.
export function streamRelay(send) {
  let opened = false, held = [], offset = 0, blocks = 0, searches = 0; const before = {}, calls = new Set();
  const relay = ev => {
    if (ev.type === 'message_start') {
      if (!opened) { opened = true; send(ev); return; }
      const done = held.find(e => e.type === 'message_delta');
      if (done?.delta?.stop_reason === 'tool_use') for (const [k, v] of Object.entries(done.usage || {})) if (typeof v === 'number') before[k] = (before[k] || 0) + v;
      held = []; offset = blocks; return;
    }
    if (ev.type === 'message_delta' || ev.type === 'message_stop') { held.push(ev); return; }
    if (typeof ev.index === 'number') { ev = {...ev, index:ev.index + offset}; if (ev.type === 'content_block_start') blocks = Math.max(blocks, ev.index + 1); }
    if (ev.type === 'content_block_start' && ev.content_block?.type === 'tool_use' && ev.content_block.name === 'WebSearch') { calls.add(ev.content_block.id); ev = {...ev, content_block:{type:'server_tool_use', id:ev.content_block.id, name:'web_search', input:{}}}; }
    send(ev);
  };
  // A tool result from Claude Code's own turn: only results of the searches relayed above are passed on.
  const result = block => {
    if (block?.type !== 'tool_result' || !calls.has(block.tool_use_id)) return;
    const index = blocks++, content_block = searchResult(block); if (Array.isArray(content_block.content)) searches++;
    send({type:'content_block_start', index, content_block}); send({type:'content_block_stop', index});
  };
  const flush = () => {
    for (const ev of held) {
      if (ev.type !== 'message_delta' || !calls.size) { send(ev); continue; }
      const usage = {...ev.usage, server_tool_use:{web_search_requests:searches}}; delete usage.iterations;
      for (const [k, v] of Object.entries(before)) usage[k] = (usage[k] || 0) + v;
      send({...ev, usage});
    }
    held = [];
  };
  return {relay, result, flush};
}

// On Windows an npm install of Claude Code puts a claude.cmd shim on PATH, which spawn() cannot run without a shell.
// The shim only starts node on the package's cli.js, so that is run directly; a native claude.exe is preferred.
function claudeCommand() {
  if (process.platform !== 'win32') return ['claude', []];
  for (const dir of (process.env.PATH || '').split(path.delimiter).filter(Boolean)) {
    if (fs.existsSync(path.join(dir, 'claude.exe'))) return [path.join(dir, 'claude.exe'), []];
    const cli = path.join(dir, 'node_modules', '@anthropic-ai', 'claude-code', 'cli.js');
    if (fs.existsSync(path.join(dir, 'claude.cmd')) && fs.existsSync(cli)) return [process.execPath, [cli]];
  }
  return ['claude', []];
}

function runClaude(body, req, res) {
  let content, system, dir, promptFile;
  try {
    content = cliContent(body.messages);
    if (body.system != null && typeof body.system !== 'string' && !Array.isArray(body.system)) throw new Error('system must be a string or an array of text blocks.');
    system = typeof body.system === 'string' ? body.system : (body.system || []).map(b => typeof b?.text === 'string' ? b.text : '').join('\n\n');
  } catch (e) { apiError(res, 400, 'invalid_request_error', e.message); return; }
  try {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kinetic-claude-')); promptFile = path.join(dir, 'system.txt');
    fs.writeFileSync(promptFile, system || 'You are a helpful assistant.');
  } catch (e) { if (dir) fs.rm(dir, {recursive:true, force:true}, () => {}); apiError(res, 500, 'api_error', `Could not prepare the request: ${e.message}`); return; }
  const effort = ['low','medium','high','xhigh','max'].includes(body.output_config?.effort) ? body.output_config.effort : 'high';
  const args = ['-p', '--model', (/^claude-[a-z0-9-]{1,60}$/.test(String(body.model)) ? String(body.model) : 'claude-opus-5-5'), '--effort', effort, '--system-prompt-file', promptFile, ...toolArgs(body), '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence', '--input-format', 'stream-json', '--output-format', 'stream-json', '--include-partial-messages', '--verbose'];
  const [command, prefix] = claudeCommand();
  const child = spawn(command, [...prefix, ...args], {cwd:dir, stdio:['pipe','pipe','pipe'], windowsHide:true});
  // A multi-byte character can be split across two chunks; decoding the streams as UTF-8 keeps it whole.
  child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
  // Writing the request after the child failed to start or exited raises EPIPE; the close handler reports the failure.
  child.stdin.on('error', () => {});
  const cleanup = () => fs.rm(dir, {recursive:true, force:true}, () => {});
  const stream = body.stream === true;
  let started = false, buffer = '', stderr = '', final = null, failure = null;
  const send = event => { if (!started) { started = true; res.writeHead(200, {'Content-Type':'text/event-stream','Cache-Control':'no-store','Connection':'keep-alive'}); } res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`); };
  const {relay, result, flush} = streamRelay(send);
  child.stdout.on('data', chunk => {
    buffer += chunk; let i;
    while ((i = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, i).trim(); buffer = buffer.slice(i + 1); if (!line) continue;
      let msg; try { msg = JSON.parse(line); } catch { continue; }
      if (msg.type === 'stream_event' && !msg.parent_tool_use_id && stream) relay(msg.event);
      else if (msg.type === 'user' && !msg.parent_tool_use_id && stream && Array.isArray(msg.message?.content)) msg.message.content.forEach(result);
      // The last message is the answer; one that calls the search is not, so a run that stops there is an error.
      else if (msg.type === 'assistant' && !msg.parent_tool_use_id) final = msg.message.content?.some(b => b.type === 'tool_use') ? null : {...msg.message, stop_reason:msg.message.stop_reason || 'end_turn'};
      else if (msg.type === 'result' && msg.is_error) failure = msg.result || msg.subtype || 'Claude Code reported an error.';
    }
  });
  child.stderr.on('data', c => { stderr += c; });
  child.on('error', e => { failure = e.code === 'ENOENT' ? 'The claude command was not found. Install Claude Code and sign in.' : e.message; });
  child.on('close', code => {
    cleanup();
    if (res.writableEnded) return;
    if (failure || !final) {
      const message = String(failure || stderr.trim().split('\n').at(-1) || (code ? `Claude Code exited with code ${code}.` : 'Claude Code returned no answer.')).slice(0, 500);
      if (started) { send({type:'error', error:{type:'api_error', message}}); res.end(); } else apiError(res, 502, 'api_error', message);
      return;
    }
    if (stream) { flush(); res.end(); } else res.writeHead(200, {'Content-Type':'application/json'}).end(JSON.stringify(final));
  });
  res.on('close', () => { if (!res.writableFinished) child.kill(); });
  child.stdin.end(JSON.stringify({type:'user', message:{role:'user', content}}) + '\n');
}

// --open (used by Start-Kinetic.cmd) opens the app in the default browser once it is reachable.
const openBrowser = process.argv.includes('--open');
function launchBrowser(url) {
  const [command, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  const child = spawn(command, args, {stdio:'ignore', detached:true, windowsHide:true, windowsVerbatimArguments:true});
  child.on('error', () => console.log(`Open ${url} in your browser.`));
  child.unref();
}
// Another Kinetic server already on this port answers its own status route; anything else is a different program.
async function kineticAlreadyRunning() {
  try { const res = await fetch(origin + '/dev-claude/status', {signal:AbortSignal.timeout(2000)}); return res.ok && typeof (await res.json()).enabled === 'boolean'; }
  catch { return false; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  server.on('error', async error => {
    process.exitCode = 1;
    if (error.code !== 'EADDRINUSE') { console.error(error.message); return; }
    if (await kineticAlreadyRunning()) {
      console.log(`Kinetic is already running at ${origin} in another window.${openBrowser ? ' Opening it in your browser.' : ''}`);
      if (openBrowser) launchBrowser(origin + '/');
      process.exitCode = 0;
      return;
    }
    // Not switching ports silently: the browser keeps each port's journal separately, so another port opens an empty one.
    console.error(`Port ${port} is used by another program. Close that program and try again, or start Kinetic on another port`
      + ` (Windows: set PORT=4180 then node server.mjs; Mac or Linux: PORT=4180 npm start). A different port starts a separate, empty journal in the browser.`);
  });
  server.listen(port, '127.0.0.1', () => {
    console.log(`Kinetic is ready: ${origin}\n${devClaude ? 'Development: the coach can use the Claude Code CLI signed in on this computer.\n' : ''}Keep this window open. Press Ctrl+C to stop.`);
    if (openBrowser) launchBrowser(origin + '/');
  });
}
export {server};
