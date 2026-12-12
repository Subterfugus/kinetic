// The coach's connections: settings and chats storage, the official Anthropic SDK (bundled in vendor/, loaded
// only when the coach is used), streaming, cost and plain-language errors.
// Settings (with the API key) and chats live in IndexedDB beside the journal, never in backups or CSV exports. When the
// journal has a passphrase they are encrypted with the same key, and app.js re-encrypts them when the passphrase changes.
import {getRecord, putRecord, deleteRecord, recordKeys} from './store.js';
import {encryptState, decryptWithVault} from './vault.js';
import {isNative} from './native.js';
import * as gpt from './chatgpt.js';
import * as session from './chatgpt-session.js';

const SETTINGS_KEY = 'ai-settings',
  CHATS_KEY = 'ai-chats',
  CHAT_PREFIX = 'ai-chat-';
export const MODELS = [
  {
    id: 'claude-opus-5-5',
    name: 'Claude Opus 5.5',
    note: 'Most capable. Best for programs and meal plans.',
    input: 4,
    output: 20,
    cacheRead: 0.2,
    maxOut: 128000
  },
  {
    id: 'claude-sonnet-5-5',
    name: 'Claude Sonnet 5.5',
    note: 'Faster, about half the cost.',
    input: 2,
    output: 10,
    cacheRead: 0.1,
    maxOut: 128000
  },
  {
    id: 'claude-haiku-5-5',
    name: 'Claude Haiku 5.5',
    note: 'Fastest and cheapest. Plans are less thorough.',
    input: 0.1,
    output: 0.5,
    cacheRead: 0.01,
    maxOut: 128000,
    long: {over: 1e5, input: 0.5, output: 2.5, cacheRead: 0.05}
  }
];
// Claude's own effort levels, by their own names. Every model above takes all five.
export const EFFORTS = [
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
  ['xhigh', 'xHigh'],
  ['max', 'Max']
];
// mealModel and mealEffort: the model and effort for Snap or describe a meal (meal-ai.js). mealModel 'coach' means the coach's
// own model and effort, and mealEffort is then ignored. This line is the only place the defaults are set.
export const defaults = () => ({
  provider: 'anthropic',
  apiKey: '',
  model: 'claude-opus-5-5',
  effort: 'high',
  mealModel: 'claude-haiku-5-5',
  mealEffort: 'high'
});
// Settings with anything missing or unknown (saved by an older version, for example) replaced by its default.
export function cleanSettings(s) {
  if (gpt.plan(s)) return gpt.choices(s);
  const d = defaults(),
    c = {...d, ...(s && typeof s === 'object' ? s : {})},
    model = id => MODELS.some(m => m.id === id),
    effort = v => EFFORTS.some(([id]) => id === v);
  // 1.17.1 and older saved their default, Sonnet, as if it had been picked, and had no mealEffort. Those get today's default.
  if (s && s.mealEffort === undefined && c.mealModel === 'claude-sonnet-5-5') c.mealModel = d.mealModel;
  return {
    ...c,
    model: model(c.model) ? c.model : d.model,
    effort: effort(c.effort) ? c.effort : d.effort,
    mealModel: c.mealModel === 'coach' || model(c.mealModel) ? c.mealModel : d.mealModel,
    mealEffort: effort(c.mealEffort) ? c.mealEffort : d.mealEffort
  };
}

async function readSealed(key, vault) {
  const raw = await getRecord('state', key);
  if (!raw) return null;
  if (raw.encrypted) {
    if (!vault) return null;
    try {
      return await decryptWithVault(raw, vault);
    } catch {
      return null;
    }
  }
  return raw;
}
async function writeSealed(key, value, vault) {
  await putRecord('state', key, vault ? await encryptState(value, vault) : value);
}

export async function loadSettings(vault) {
  const [s, supportsPlan] = await Promise.all([readSealed(SETTINGS_KEY, vault), session.available()]);
  if (supportsPlan) await session.syncAccount(gpt.active(s)).catch(() => {});
  return {...cleanSettings(s), supportsPlan: supportsPlan || !!(s?.chatgpt && navigator.onLine === false)};
}
const preferences = ({model, effort, mealModel, mealEffort}) => ({model, effort, mealModel, mealEffort});
export function connection(s, provider, client = s.chatgpt?.active) {
  if (provider === 'chatgpt') {
    const chatgpt = {...s.chatgpt, accounts: s.chatgpt?.accounts || [], active: client};
    const account = gpt.active({chatgpt});
    const prefs = gpt.plan(s) && client === s.chatgpt.active ? preferences(s) : account?.prefs;
    return cleanSettings({...s, provider, chatgpt, claude: gpt.plan(s) ? s.claude : preferences(s), ...preferences(prefs || {})});
  }
  return cleanSettings({...s, ...(gpt.plan(s) ? s.claude || preferences(defaults()) : {}), provider});
}

// A stale form must never restore credentials removed in another tab. Only the account operations
// below replace registrations. A change to meal effort can only change preferences.
const editSettings = work => (navigator.locks ? navigator.locks.request('kinetic-coach-settings', work) : work());
async function writeSettings(s, vault) {
  const {provider, apiKey, chatgpt, claude} = s;
  const account = gpt.active(s);
  if (account?.models.length && gpt.plan(s)) account.prefs = preferences(s);
  await writeSealed(SETTINGS_KEY, {provider, apiKey, ...preferences(s), ...(chatgpt ? {chatgpt, claude} : {})}, vault);
}
export function saveSettings(s, vault) {
  return editSettings(async () => {
    const latest = await readSealed(SETTINGS_KEY, vault);
    const next = cleanSettings({...s, chatgpt: latest?.chatgpt});
    if (!gpt.plan(s) && next.chatgpt) next.claude = preferences(next);
    if (gpt.plan(s) && (gpt.active(s)?.id !== gpt.active(next)?.id || !gpt.active(next)?.key))
      throw Error('The ChatGPT account changed. Open Coach settings again.');
    await writeSettings(next, vault);
  });
}
// `signal` ends the wait for the sign-in window.
export async function connectPlan(s, vault, client, current, signal) {
  const account = s.chatgpt?.accounts.find(a => a.client === client);
  const authorize = !account?.key || account.expired || account.disabled;
  const popup = authorize && !isNative ? window.open('about:blank', '_blank') : null;
  if (authorize && !isNative && !popup) throw session.fail('popup');
  let registration;
  try {
    const host = await editSettings(async () => {
      const saved = cleanSettings(await readSealed(SETTINGS_KEY, vault));
      if (!current()) throw session.fail('cancelled');
      if (!saved.chatgpt) {
        saved.chatgpt = {host: 'urn:uuid:' + crypto.randomUUID(), accounts: []};
        await writeSettings(saved, vault);
      }
      return saved.chatgpt.host;
    });
    registration = authorize ? await session.signIn(host, account, popup, current, signal) : {...account, limited: false};
    let problem;
    if (!registration.disabled) {
      try {
        registration.models = await gpt.listModels(registration);
      } catch (e) {
        problem = gpt.describe(e);
      }
    }
    const out = await editSettings(async () => {
      const saved = cleanSettings(await readSealed(SETTINGS_KEY, vault)),
        p = saved.chatgpt;
      if (!current() || p?.host !== host) throw session.fail('cancelled');
      const index = p.accounts.findIndex(a => a.client === registration.client);
      if (index >= 0 && p.accounts[index].id !== account?.id) throw session.fail('identity');
      if (index < 0 && account) throw session.fail('cancelled');
      const welcome = !registration.disabled && !p.accounts.some(a => a.subject === registration.subject && a.welcomed);
      if (welcome) registration.welcomed = true;
      if (index < 0) p.accounts.push(registration);
      else p.accounts[index] = registration;
      const next = connection({...saved, supportsPlan: true}, 'chatgpt', registration.client);
      await writeSettings(next, vault);
      return {next, welcome, problem};
    });
    if (authorize && account?.key) await session.discard(account).catch(() => {});
    return out;
  } catch (e) {
    if (authorize && registration) await session.discard(registration).catch(() => {});
    if (popup && !popup.closed) popup.close();
    throw e;
  }
}
export async function disconnectPlan(vault, client) {
  return editSettings(async () => {
    const s = cleanSettings(await readSealed(SETTINGS_KEY, vault));
    const a = s.chatgpt?.accounts.find(x => x.client === client);
    if (!a) throw session.fail('expired');
    const confirmed = await session.signOut(a);
    delete a.key;
    Object.assign(a, {models: [], disabled: false, expired: false, limited: false});
    await writeSettings(s, vault);
    return {next: {...s, supportsPlan: true}, confirmed};
  });
}
// Chats: an index (ai-chats) lists each chat's title, dates and reply count, and each chat, photos included, is its own
// record (ai-chat-<id>), read when it's opened and rewritten alone when it changes. Index entries have messages: null.
const meta = c => ({
  id: c.id,
  title: c.title || '',
  created: c.created,
  updated: c.updated,
  replies: c.messages ? c.messages.filter(m => m.role === 'assistant').length : c.replies || 0
});
export async function loadChats(vault) {
  const index = await readSealed(CHATS_KEY, vault);
  // Version 1 kept every chat in the index record: split it up once.
  if (index?.version === 1 && Array.isArray(index.chats)) {
    await saveChats(index.chats, vault);
    return index.chats.map(c => ({...meta(c), messages: null}));
  }
  return Array.isArray(index?.chats) ? index.chats.filter(c => c && typeof c.id === 'string').map(c => ({...c, messages: null})) : [];
}
export async function loadChat(id, vault) {
  const c = await readSealed(CHAT_PREFIX + id, vault);
  return c && Array.isArray(c.messages) ? c : null;
}
// The index as stored, for merging with another tab's changes before writing.
export async function loadChatIndex(vault) {
  const i = await readSealed(CHATS_KEY, vault);
  return i?.version === 2 && Array.isArray(i.chats) ? i.chats.filter(c => c && typeof c.id === 'string') : [];
}
export const saveChatIndex = (chats, vault) => writeSealed(CHATS_KEY, {version: 2, chats: chats.map(meta)}, vault);
export async function saveChat(chat, vault, chats) {
  await writeSealed(CHAT_PREFIX + chat.id, chat, vault);
  if (chats) await saveChatIndex(chats, vault);
}
export const deleteChat = id => deleteRecord('state', CHAT_PREFIX + id);
// Writes whole chats and the index (used when migrating, and by tests to seed chats).
export async function saveChats(chats, vault) {
  for (const c of chats) if (c.messages) await writeSealed(CHAT_PREFIX + c.id, c, vault);
  await saveChatIndex(chats, vault);
}
const chatKeys = async () => (await recordKeys('state')).filter(k => String(k).startsWith(CHAT_PREFIX));
export async function forgetPlan(vault) {
  await editSettings(async () => {
    const s = await readSealed(SETTINGS_KEY, vault);
    if (!s?.chatgpt) return;
    const keep = connection(s, gpt.plan(s) ? 'anthropic' : s.provider);
    for (const a of s.chatgpt.accounts) if (a.key) await session.signOut(a, {wait: false}).catch(() => {});
    delete keep.chatgpt;
    await writeSettings(keep, vault);
  });
}
export async function forgetChats() {
  for (const k of await chatKeys()) await deleteRecord('state', k);
  await deleteRecord('state', CHATS_KEY);
}
export async function forgetAll(vault) {
  await forgetPlan(vault);
  await forgetChats();
  await deleteRecord('state', SETTINGS_KEY);
}
export function ready(s) {
  const a = gpt.active(s);
  return gpt.plan(s)
    ? !!(a?.key && !a.disabled && !a.expired && a.models.length)
    : !!s && (s.provider === 'local' || /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(s.apiKey || ''));
}
export const providerName = s => (gpt.plan(s) ? 'ChatGPT' : 'Claude');
export const modelsFor = s => (gpt.plan(s) ? gpt.active(s)?.models || [] : MODELS);
export const effortsFor = (s, model) => (gpt.plan(s) ? gpt.efforts(modelsFor(s), model) : EFFORTS);

// The development bridge exists only when the page is served by `npm run dev:ai` on this computer.
export async function localBridge() {
  if (isNative || navigator.onLine === false || !/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return false;
  try {
    const r = await fetch('/dev-claude/status', {cache: 'no-store'});
    return r.ok && (await r.json()).enabled === true;
  } catch {
    return false;
  }
}

let sdk = null;
export const loadSdk = async () => sdk || (sdk = await import('./vendor/anthropic.js'));
async function client(s) {
  const {default: Anthropic} = await loadSdk();
  if (s.provider === 'local')
    return new Anthropic({
      apiKey: 'local-claude-code',
      baseURL: location.origin + '/dev-claude',
      dangerouslyAllowBrowser: true,
      maxRetries: 0,
      timeout: 900000
    });
  return new Anthropic({apiKey: s.apiKey, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 600000});
}

// Thinking counts toward max_tokens, so every request gets the model's whole output limit: at xHigh or Max effort a smaller one can
// run out before the answer, and a reply that is cut off has been paid for but loses its cards or its estimate.
const maxTokens = id => MODELS.find(m => m.id === id)?.maxOut ?? 64000;

// One streamed reply. `system` is the fixed instructions; the journal digest travels as a mid-conversation system message
// (see coach.js), so the history stays append-only: thinking blocks replayed from earlier turns stay valid and the prompt cache stays warm.
export async function streamReply(s, {system, messages, onText, onThinking, signal}) {
  if (gpt.plan(s)) return gpt.reply(s, {system, messages, onText, onThinking, signal});
  const c = await client(s),
    haiku = s.model.startsWith('claude-haiku');
  const params = {
    model: s.model,
    max_tokens: maxTokens(s.model),
    system: [{type: 'text', text: system, cache_control: {type: 'ephemeral'}}],
    messages,
    cache_control: {type: 'ephemeral'},
    thinking: {type: 'adaptive', display: 'summarized', block_binding: {prefix_mismatch_behavior: 'drop_block'}},
    output_config: {effort: s.effort},
    betas: ['thinking-binding-controls-2026-08-01', ...(haiku ? [] : ['server-side-fallback-2026-07-01'])]
  };
  if (!haiku) params.fallbacks = 'default';
  const stream = c.beta.messages.stream(params, {signal});
  if (onText) stream.on('text', d => onText(d));
  if (onThinking) stream.on('thinking', d => onThinking(d));
  return await stream.finalMessage();
}

// Replayed assistant turns keep text, thinking and fallback blocks. After a mid-reply fallback to another model, thinking
// from before the last fallback block is left out and the fallback block stays where it was, as the API requires.
export function replayBlocks(content = []) {
  const kept = content.filter(b => ['text', 'thinking', 'redacted_thinking', 'fallback'].includes(b.type)),
    last = kept.map(b => b.type).lastIndexOf('fallback');
  return last < 0 ? kept : kept.filter((b, i) => i >= last || !['thinking', 'redacted_thinking'].includes(b.type));
}
// Anthropic's web search, run on its servers. Called directly: each result goes to the model as it is, with no code-execution step.
const webSearch = uses => ({type: 'web_search_20260318', name: 'web_search', max_uses: uses, allowed_callers: ['direct']});
// A 400 that the search tool caused: the key's organisation has web search off, or the API won't combine it with a JSON schema.
const refusedSearch = e =>
  e?.status === 400 && /web.?search|citation|allowed_callers|output_config|output_format|\btools?\b/i.test(String(e.message || ''));
// One structured answer (Snap or describe a meal): JSON constrained by `schema` through structured outputs, streamed so a
// slow answer never hits an HTTP timeout and onText can show progress. No journal, no history: the caller sends one user turn.
// Adaptive thinking is the default on every model offered; effort sets how much. Refusal fallbacks as in streamReply.
// `search` ({uses, system, schema}) lets the model search the web up to `uses` times, with its own instructions and schema. onSearch
// gets the query when a search starts and null when its results are in. If the API refuses the tool, the request is sent again without
// the schema (the instructions ask for the same JSON), then without search. Returns the last message with the content of the whole
// turn, and `paused`: the usage of any parts before it (the API can pause a turn with searches, and is then asked to go on).
export async function structuredReply(s, {model, effort, system, schema, messages, search = null, onText, onSearch, signal}) {
  if (gpt.plan(s)) return gpt.reply(s, {model, effort, system, schema, messages, search, onText, onSearch, signal});
  const c = await client(s),
    haiku = model.startsWith('claude-haiku');
  const ask = async ({find, strict}, turns) => {
    const params = {
      model,
      max_tokens: maxTokens(model),
      system: [{type: 'text', text: find ? search.system : system, cache_control: {type: 'ephemeral'}}],
      messages: turns,
      output_config: {effort, ...(strict ? {format: {type: 'json_schema', schema: find ? search.schema : schema}} : {})}
    };
    if (find) params.tools = [webSearch(search.uses)];
    if (!haiku) Object.assign(params, {betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default'});
    const stream = c.beta.messages.stream(params, {signal});
    if (onText) stream.on('text', d => onText(d));
    if (onSearch)
      stream.on('contentBlock', b => {
        if (b.type === 'server_tool_use' && b.name === 'web_search') onSearch(String(b.input?.query || ''));
        else if (b.type === 'web_search_tool_result') onSearch(null);
      });
    return await stream.finalMessage();
  };
  const ways = [
    ...(search
      ? [
          {find: true, strict: true},
          {find: true, strict: false}
        ]
      : []),
    {find: false, strict: true}
  ];
  for (const [i, way] of ways.entries()) {
    try {
      let msg = await ask(way, messages),
        content = msg.content;
      const paused = [];
      while (msg.stop_reason === 'pause_turn' && paused.length < 4) {
        paused.push(msg.usage);
        msg = await ask(way, [...messages, {role: 'assistant', content}]);
        content = [...content, ...msg.content];
      }
      return {...msg, content, paused};
    } catch (e) {
      if (i === ways.length - 1 || !refusedSearch(e)) throw e;
    }
  }
}
// A short test call when a key is saved, so a wrong key shows up in Settings rather than mid-conversation.
export async function testConnection(s) {
  if (gpt.plan(s)) return gpt.reply(s, {messages: [{role: 'user', content: 'Reply with OK.'}], signal: AbortSignal.timeout(60000)});
  const c = await client(s);
  await c.messages.create({model: s.model, max_tokens: 16, messages: [{role: 'user', content: 'Reply with OK.'}]});
}

// Models a server-side fallback can answer with, priced so the cost line stays right after a switch.
const FALLBACK_PRICES = [
  {id: 'claude-opus-5', name: 'Claude Opus 5', input: 5, output: 25, cacheRead: 0.5},
  {id: 'claude-opus-4-8', name: 'Claude Opus 4.8', input: 5, output: 25, cacheRead: 0.5},
  {id: 'claude-sonnet-5', name: 'Claude Sonnet 5', input: 2, output: 10, cacheRead: 0.2}
];
const priced = id => MODELS.find(x => x.id === id) || FALLBACK_PRICES.find(x => x.id === id);
export const modelName = id => priced(id)?.name || String(id || '');
// One attempt's price. Haiku 5.5 bills a prompt over 100K tokens (cached ones included) at a second, higher rate card.
function attemptCost(m, u) {
  const inTok = u.input_tokens || 0,
    write = u.cache_creation_input_tokens || 0,
    read = u.cache_read_input_tokens || 0,
    r = m.long && inTok + write + read > m.long.over ? m.long : m;
  return (inTok * r.input + write * r.input * 1.25 + read * r.cacheRead + (u.output_tokens || 0) * r.output) / 1e6;
}
// Anthropic's price for one web search, on top of the tokens its results add.
const SEARCH_PRICE = 0.01;
// `requested` is the model the reply was asked of. After a server-side fallback, top-level usage covers only the attempt that
// answered; usage.iterations lists every attempt (a declined one that had started writing is billed too) with its model.
export function cost(model, usage, requested = model) {
  if (!usage) return null;
  const m = priced(model) || priced(requested) || MODELS[0];
  const tries = Array.isArray(usage.iterations)
    ? usage.iterations.filter(i => i && (i.type === 'message' || i.type === 'fallback_message'))
    : [];
  const searches = (Number(usage.server_tool_use?.web_search_requests) || 0) * SEARCH_PRICE;
  return (
    searches +
    (tries.some(i => i.type === 'fallback_message')
      ? tries.reduce((t, i) => t + attemptCost(priced(i.model) || priced(requested) || m, i), 0)
      : attemptCost(m, usage))
  );
}

// Seconds from a 429's retry-after header, as words ("30 seconds", "about 2 minutes"), or '' when there is none.
function retryAfter(error) {
  const h = error?.headers,
    ms = Number(h?.get?.('retry-after-ms')),
    raw = h?.get?.('retry-after'),
    secs =
      Number.isFinite(ms) && ms > 0
        ? ms / 1000
        : raw && Number.isFinite(Number(raw))
          ? Number(raw)
          : raw
            ? (Date.parse(raw) - Date.now()) / 1000
            : NaN;
  return !(secs > 0)
    ? ''
    : secs < 90
      ? Math.ceil(secs) + (Math.ceil(secs) === 1 ? ' second' : ' seconds')
      : 'about ' + Math.ceil(secs / 60) + ' minutes';
}
const TOO_LONG = 'This chat is too long to send. Start a new chat; the coach still reads your whole journal.';
// `started`: the reply had begun to arrive, so a connection error means it dropped halfway rather than never connecting.
export async function describeError(error, s, {started = false} = {}) {
  if (gpt.plan(s)) return gpt.describe(error, started);
  const A = sdk || {};
  const is = name => A[name] && error instanceof A[name];
  if (error?.name === 'AbortError' || is('APIUserAbortError')) return {stopped: true, message: 'Stopped.'};
  const local = s?.provider === 'local',
    offline = navigator.onLine === false,
    msg = String(error?.message || '');
  // An error event inside a stream (overloaded halfway through a reply, for example) has no HTTP status, only the API's error type.
  const streamed = is('APIError') && !error.status ? error.type : null;
  if (is('AuthenticationError'))
    return {
      message: local
        ? 'Claude Code isn’t signed in on this computer. Run claude in a terminal and sign in.'
        : 'Anthropic didn’t accept the API key. Check it in Coach settings.',
      settings: true
    };
  if (is('PermissionDeniedError'))
    return {
      message: 'This API key isn’t allowed to use ' + s.model + '. Pick another model in Coach settings, or check the key’s workspace.',
      settings: true
    };
  // Plain npm start serves no bridge, so its path is a 404 rather than a missing model.
  if (local && is('NotFoundError'))
    return {
      message: 'The local Claude Code bridge is off. Start the app with npm run dev:ai, or switch to an API key in Coach settings.',
      settings: true
    };
  if (is('NotFoundError'))
    return {message: 'That model isn’t available to this key. Pick another model in Coach settings.', settings: true};
  // The SDK has already waited and retried twice by the time a 429 gets here.
  if (is('RateLimitError') || streamed === 'rate_limit_error') {
    const wait = retryAfter(error);
    return {message: 'Too many requests for this key right now. ' + (wait ? `Try again in ${wait}.` : 'Wait a minute and try again.')};
  }
  const credit = 'The API account is out of credit. Add credit in the Anthropic Console, then try again.';
  if (is('PaymentRequiredError') || streamed === 'billing_error') return {message: credit};
  if (is('ContentTooLargeError') || streamed === 'request_too_large')
    return {
      message: 'This chat is too large to send (photos take the most room). Start a new chat; the coach still reads your whole journal.'
    };
  if (is('BadRequestError')) {
    const m = String(error.apiMessage || msg);
    return {
      message: /credit balance/i.test(m)
        ? credit
        : /prompt is too long|too many (total )?tokens|context (window|length)/i.test(m)
          ? TOO_LONG
          : 'The request was refused: ' + m.replace(/^\d+\s*/, '').slice(0, 300)
    };
  }
  if (is('APIConnectionTimeoutError')) return {message: 'The reply took too long. Try again, or ask for something shorter.'};
  const unreachable = offline
    ? 'You’re offline. The coach needs an internet connection; everything else in Kinetic works offline.'
    : local
      ? 'The local Claude Code bridge didn’t answer. Is npm run dev:ai still running?'
      : null;
  const dropped = 'The connection dropped before the reply finished. Try again.';
  if (is('APIConnectionError'))
    return {message: unreachable || (started ? dropped : 'Couldn’t reach Anthropic. Check your connection and try again.')};
  if (is('InternalServerError') || error?.status === 529 || streamed === 'overloaded_error' || streamed === 'api_error')
    return {message: 'Anthropic is busy or having trouble. Try again in a moment.'};
  if (is('APIError'))
    return {
      message: `Anthropic returned an error${error.status ? ' (' + error.status + ')' : ''}: ${String(error.apiMessage || msg).slice(0, 300)}`
    };
  // The SDK's stream parser throws plain errors such as "Unexpected event order…" when a stream is malformed.
  if (/Unexpected event order|stream ended without producing|Unexpected end of JSON/i.test(msg))
    return {message: 'The reply arrived garbled and couldn’t be read. Try again.'};
  // A connection that drops while a reply streams can also surface as the browser's TypeError ("network error", "Load failed") or a plain AnthropicError wrapping it.
  if (error instanceof TypeError || error?.cause instanceof TypeError) return {message: unreachable || dropped};
  return {message: msg || String(error)};
}
