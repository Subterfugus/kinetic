// Only the browser callback, public signing keys (no CORS), and opaque encrypted files.
// OAuth and Responses go directly to OpenAI. No request here accepts an upstream URL.
import {randomUUID} from 'node:crypto';
import {promises as fs} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const attempts = new Map();
const dir = path.join(os.homedir(), '.kinetic', 'chatgpt');
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const json = (res, code, value = {}) => res.writeHead(code, {'Content-Type': 'application/json'}).end(JSON.stringify(value));

async function file(body) {
  if (typeof body.id !== 'string' || !uuid.test(body.id)) return null;
  const target = path.join(dir, body.id);
  if (body.op === 'delete') {
    await fs.rm(target, {force: true});
    return {};
  }
  if (body.op === 'read') {
    try {
      return {data: await fs.readFile(target, 'utf8')};
    } catch (e) {
      if (e.code === 'ENOENT') return {};
      throw e;
    }
  }
  if (body.op !== 'write' || typeof body.data !== 'string' || !/^[A-Za-z0-9_-]{38,60000}$/.test(body.data)) return null;
  await fs.mkdir(dir, {recursive: true, mode: 0o700});
  const temp = target + '.' + randomUUID();
  try {
    await fs.writeFile(temp, body.data, {flag: 'wx', mode: 0o600, flush: true});
    await fs.rename(temp, target);
  } finally {
    await fs.rm(temp, {force: true});
  }
  return {};
}

function finish(state, result) {
  const a = attempts.get(state);
  if (!a) return;
  attempts.delete(state);
  clearTimeout(a.timer);
  if (a.res) json(a.res, result ? 200 : 408, result);
}

export async function chatgptBridge(req, res, route, port) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const host = req.headers.host;
  if (host !== '127.0.0.1:' + port && host !== 'localhost:' + port) return json(res, 403);
  if (route === '/auth/callback') {
    const q = new URL(req.url, 'http://' + host).searchParams,
      state = q.get('state'),
      a = attempts.get(state);
    if (
      host !== '127.0.0.1:' + port ||
      req.method !== 'GET' ||
      !req.url.startsWith('/auth/callback?') ||
      !a ||
      a.result ||
      !(q.get('error') || q.get('code')) ||
      ['state', 'code', 'client_id', 'error'].some(k => q.getAll(k).length > 1)
    )
      return json(res, 400);
    a.result = {state, code: q.get('code'), client_id: q.get('client_id'), error: q.get('error')};
    if (a.res) finish(state, a.result);
    res
      .writeHead(200, {'Content-Type': 'text/html; charset=utf-8'})
      .end('<!doctype html><title>Kinetic</title><p>Return to Kinetic. You can close this tab.</p>');
    return;
  }
  if (route === '/chatgpt/status' && req.method === 'GET') return json(res, 200, {loopback: true});
  if (req.method !== 'POST' || req.headers.origin !== 'http://' + host || req.headers['content-type']?.split(';')[0] !== 'application/json')
    return json(res, 403);
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size <= 65536) chunks.push(c);
  }
  if (size > 65536) return json(res, 413);
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    return json(res, 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json(res, 400);
  if (route === '/chatgpt/keys' && !Object.keys(body).length) {
    const r = await fetch('https://auth.openai.com/.well-known/jwks.json', {redirect: 'error', signal: AbortSignal.timeout(10000)});
    if (!r.ok) return json(res, 502);
    return json(res, 200, {keys: (await r.json()).keys});
  }
  if (route === '/chatgpt/file') {
    const out = await file(body);
    return json(res, out ? 200 : 400, out);
  }
  const {state} = body;
  if (route === '/chatgpt/start') {
    if (typeof state !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(state) || attempts.has(state) || attempts.size >= 16)
      return json(res, 400);
    const ticket = randomUUID(),
      timer = setTimeout(() => finish(state), 300000);
    timer.unref();
    attempts.set(state, {ticket, timer, host});
    return json(res, 200, {ticket, redirect: 'http://127.0.0.1:' + port + '/auth/callback'});
  }
  if (route !== '/chatgpt/wait') return json(res, 404);
  const a = attempts.get(state);
  if (!a || a.host !== host || a.ticket !== body.ticket || a.res) return json(res, 400);
  a.res = res;
  if (a.result) finish(state, a.result);
  else res.once('close', () => finish(state));
}
