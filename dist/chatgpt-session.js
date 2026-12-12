// OpenAI's public-client flow. The browser holds only the registration and its file key, sealed with
// ai-settings. OAuth tokens live in an authenticated, atomically replaced file outside browser storage.
import {isNative, chatGPTStart, chatGPTWait, chatGPTFile, chatGPTKeys, openExternal} from './native-bridge.js';

const issuer = 'https://auth.openai.com';
export const resource = 'https://api.openai.com/v1';
const dynamic = 'dynamic_agent_client',
  direct = 'chatgpt.tokens.use.direct';
const scope = 'openid profile email offline_access resource.invoke ' + direct;
export const limitCode = 'subscription_sharing_usage_limit_exceeded';
export const fail = code => Object.assign(Error('ChatGPT request failed.'), {code});
const encoder = new TextEncoder(),
  decoder = new TextDecoder();
const encode = bytes =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
const decode = text => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));
const safe = {credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error'};
const timeout = () => AbortSignal.timeout(20000);
export const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    if (signal?.aborted) stop();
    else signal?.addEventListener('abort', stop, {once: true});
  });

async function local(action, body, signal) {
  const r = await fetch('/chatgpt/' + action, {
    ...safe,
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
    signal: signal || timeout(),
    keepalive: action === 'file' && body.op === 'write'
  });
  if (!r.ok) throw fail(r.status === 408 ? 'cancelled' : 'local');
  return r.json();
}

export async function available() {
  if (!globalThis.navigator?.locks) return false;
  if (isNative) return true;
  if (navigator.onLine === false || location.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(location.hostname)) return false;
  try {
    const r = await fetch('/chatgpt/status', {...safe, signal: AbortSignal.timeout(2500)});
    return r.ok && (await r.json()).loopback === true;
  } catch {
    return false;
  }
}

export async function authorization(host, redirect, state, account, hint) {
  const verifier = random(),
    nonce = random();
  const challenge = encode(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(verifier))));
  const params = new URLSearchParams({
    client_id: account?.client || dynamic,
    ext_agent_host_id: host,
    response_type: 'code',
    redirect_uri: redirect,
    scope,
    resource,
    state,
    nonce,
    code_challenge_method: 'S256',
    code_challenge: challenge
  });
  if (!account) params.set('agent_name_hint', 'Kinetic');
  if (hint) params.set('id_token_hint', hint);
  if (account?.disabled) params.set('prompt', 'consent');
  return {url: issuer + '/api/accounts/authorize?' + params, state, nonce, verifier, redirect};
}

export function serviceError(response, body) {
  const detail = body?.error ?? body;
  const code = typeof detail === 'string' ? detail : detail?.code || detail?.type;
  return Object.assign(fail(code), {status: response.status, body, param: detail?.param, requestId: response.headers.get('x-request-id')});
}
export async function checked(response) {
  if (!response.ok) throw serviceError(response, await response.json().catch(() => null));
  return response;
}

const keys = () => (isNative ? chatGPTKeys() : local('keys', {}));
async function verifyId(token, client, nonce, subject, jwks) {
  try {
    const [header, payload, signature, extra] = token.split('.');
    const {alg, kid} = JSON.parse(decoder.decode(decode(header)));
    if (extra !== undefined || alg !== 'RS256' || !kid) throw fail('identity');
    const key = jwks.keys.find(k => k.kid === kid && k.kty === 'RSA' && (!k.use || k.use === 'sig'));
    const publicKey = await crypto.subtle.importKey('jwk', key, {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['verify']);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', publicKey, decode(signature), encoder.encode(header + '.' + payload));
    const t = JSON.parse(decoder.decode(decode(payload)));
    const audiences = Array.isArray(t.aud) ? t.aud : [t.aud];
    if (
      !valid ||
      t.iss !== issuer ||
      !audiences.includes(client) ||
      ((t.azp || audiences.length > 1) && t.azp !== client) ||
      !Number.isFinite(t.exp) ||
      t.exp * 1000 <= Date.now() ||
      (nonce && t.nonce !== nonce) ||
      !t.sub ||
      typeof t.sub !== 'string' ||
      (subject && t.sub !== subject)
    )
      throw fail('identity');
    return t;
  } catch {
    throw fail('identity');
  }
}

async function post(path, fields, keepalive = false) {
  return checked(
    await fetch(issuer + '/api/accounts/oauth/' + path, {
      ...safe,
      method: 'POST',
      body: new URLSearchParams(fields),
      signal: timeout(),
      keepalive
    })
  );
}
// `previous`: the tokens being refreshed. A refresh may leave out whatever hasn't changed, so those are kept.
// The first answer must be complete.
async function grant(client, fields, {nonce, subject, previous} = {}) {
  // Fetch keys before consuming a single-use code or rotating token.
  const jwks = await keys();
  const t = await (await post('token', {...fields, client_id: client, resource})).json();
  const identity = !previous || t.id_token ? await verifyId(t.id_token, client, nonce, subject, jwks) : null;
  const scopes = previous && t.scope == null ? previous.scopes : String(t.scope || '').split(/\s+/),
    enabled = scopes.includes(direct) && scopes.includes('resource.invoke'),
    type = t.token_type || previous?.token_type,
    lifetime = Number(t.expires_in ?? (previous ? 3600 : 0));
  const usable = !!t.access_token && /^bearer$/i.test(type) && lifetime > 0;
  if (enabled && !previous && (!usable || !t.refresh_token)) throw fail('identity');
  const now = Date.now();
  return {
    identity,
    enabled,
    tokens: {
      client,
      subject: identity?.sub || previous.subject,
      id_token: t.id_token || previous?.id_token,
      access_token: t.access_token,
      refresh_token: t.refresh_token || previous?.refresh_token,
      token_type: type,
      scopes,
      saved: now,
      expires: usable ? now + 1000 * lifetime : 0,
      earliest:
        Number(t.earliest_refresh_at) > 1e12
          ? Number(t.earliest_refresh_at)
          : Number(t.earliest_refresh_at) * 1000 || Date.parse(t.earliest_refresh_at) || 0
    }
  };
}

export async function exchange(attempt, callback, account) {
  const {state, nonce, verifier, redirect} = attempt;
  if (!state || state !== callback.state) throw fail('state');
  if (callback.error) throw fail(callback.error === 'access_denied' ? 'access_denied' : 'cancelled');
  const client = callback.client_id ?? account?.client;
  if (!callback.code || !client || client === dynamic || (account && client !== account.client)) throw fail('identity');
  return grant(
    client,
    {grant_type: 'authorization_code', code: callback.code, code_verifier: verifier, redirect_uri: redirect},
    {nonce, subject: account?.subject}
  );
}

const file = options => (isNative ? chatGPTFile(options) : local('file', options));
const fileKey = account => crypto.subtle.importKey('raw', decode(account.key), 'AES-GCM', false, ['encrypt', 'decrypt']);
// Refreshed tokens whose file couldn't be written, still encrypted, by registration. The old file then holds a spent
// refresh token, so these win until a later write succeeds.
const unsaved = new Map();
const remove = account => {
  unsaved.delete(account.id);
  return file({op: 'delete', id: account.id});
};
const write = async (id, data) => {
  await file({op: 'write', id, data});
  unsaved.delete(id);
};
async function seal(account, tokens) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const box = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, await fileKey(account), encoder.encode(JSON.stringify(tokens)));
  return encode([...iv, ...new Uint8Array(box)]);
}
async function unseal(account, data) {
  let t;
  try {
    const bytes = decode(data);
    const plain = await crypto.subtle.decrypt({name: 'AES-GCM', iv: bytes.slice(0, 12)}, await fileKey(account), bytes.slice(12));
    t = JSON.parse(decoder.decode(plain));
  } catch {
    // A damaged file never becomes readable: only signing in again helps.
    throw fail('expired');
  }
  if (t.client !== account.client || t.subject !== account.subject) throw fail('identity');
  return t;
}
async function read(account) {
  const held = unsaved.get(account.id);
  let data;
  try {
    ({data} = await file({op: 'read', id: account.id}));
  } catch (e) {
    if (held) return unseal(account, held);
    throw e;
  }
  if (!held) return data ? unseal(account, data) : null;
  // No file: another tab signed out. A newer file: another tab signed in or refreshed.
  const stored = data && (await unseal(account, data).catch(() => null)),
    tokens = await unseal(account, held);
  if (!data || stored?.saved > tokens.saved) {
    unsaved.delete(account.id);
    return stored || null;
  }
  await write(account.id, held).catch(() => {});
  return tokens;
}
export const writeTokens = async (account, tokens) => write(account.id, await seal(account, tokens));
// The refresh token these replace is already spent, so a failed write must not lose them.
async function keep(account, tokens) {
  const data = await seal(account, tokens);
  unsaved.set(account.id, data);
  for (const wait of [200, 800, 0]) {
    try {
      return await write(account.id, data);
    } catch {
      if (wait) await sleep(wait);
    }
  }
}

// Keep the old account usable until the new attempt has passed all checks. The caller commits
// the returned file key to the sealed record before discarding any earlier file.
let retryRegistration;
// `signal` ends the wait for the browser.
export async function signIn(host, account, popup, current, signal) {
  const state = random();
  // A consumed code cannot be retried. Retain just its issued ID for the next explicit attempt.
  const selected = account || (retryRegistration?.host === host ? retryRegistration : null);
  retryRegistration = null;
  try {
    const hint = account?.key && (await locked(() => read(account)).catch(() => null));
    const listener = isNative ? await chatGPTStart(state) : await local('start', {state});
    const attempt = await authorization(host, listener.redirect, state, selected, hint?.id_token);
    if (!current()) throw fail('cancelled');
    let callback;
    if (isNative) {
      // The WebView can pause as soon as the external browser becomes visible.
      const ended = new Promise((_, reject) => {
        signal?.addEventListener('abort', () => reject(fail('cancelled')), {once: true});
      });
      [callback] = await Promise.race([ended, Promise.all([chatGPTWait(listener.redirect), openExternal(attempt.url)])]).catch(() => {
        throw fail('cancelled');
      });
    } else {
      popup.opener = null;
      popup.location.replace(attempt.url);
      const limit = AbortSignal.timeout(310000);
      callback = await local('wait', {state, ticket: listener.ticket}, signal ? AbortSignal.any([signal, limit]) : limit);
    }
    if (!current()) throw fail('cancelled');
    const {identity, tokens, enabled} = await exchange(attempt, callback, selected).catch(e => {
      if (!account && e.code === 'invalid_grant') retryRegistration = {host, client: callback.client_id || selected?.client};
      throw e;
    });
    const registration = {
      ...account,
      id: crypto.randomUUID(),
      key: random(),
      client: tokens.client,
      subject: identity.sub,
      email: typeof identity.email === 'string' ? identity.email : '',
      disabled: !enabled,
      expired: false,
      limited: false,
      models: []
    };
    await writeTokens(registration, tokens);
    return registration;
  } finally {
    if (popup && !popup.closed) popup.close();
  }
}

// One at a time across tabs. Where Web Locks is missing, one at a time in this page.
let queue = Promise.resolve();
export const locked = work => {
  if (navigator.locks) return navigator.locks.request('kinetic-chatgpt', work);
  const run = queue.then(() => work());
  queue = run.catch(() => {});
  return run;
};
const terminal = new Set([
  'invalid_grant',
  'invalid_refresh_token',
  'token_expired',
  'refresh_token_expired',
  'refresh_token_invalidated',
  'refresh_token_reused'
]);
const permitted = t => t.scopes.includes(direct) && t.scopes.includes('resource.invoke');

export async function syncAccount(account) {
  if (!account?.key) return;
  const t = await locked(() => read(account)).catch(e => {
    if (e.code !== 'expired') throw e;
    return null;
  });
  account.expired = !t;
  account.disabled = !!t && !permitted(t);
}

// The Web Lock spans read, refresh and atomic replacement across every tab. A waiting request
// always reads the replacement. A failed network call leaves the existing grant intact.
function accessHere(account, {rejected} = {}, defer = false) {
  return locked(async () => {
    let t = account?.key && (await read(account));
    if (!t) throw fail('expired');
    if (!permitted(t)) throw fail('disabled');
    if ((t.expires <= Date.now() + 60000 || rejected === t.access_token) && Date.now() >= t.earliest) {
      if (defer) return null;
      try {
        const fields = {grant_type: 'refresh_token', refresh_token: t.refresh_token};
        ({tokens: t} = await grant(account.client, fields, {subject: account.subject, previous: t}));
      } catch (e) {
        if (!terminal.has(e.code)) throw e;
        await remove(account);
        throw fail('expired');
      }
      await keep(account, t);
      if (!permitted(t)) throw fail('disabled');
      if (!t.expires) throw fail('garbled');
    }
    return t.access_token;
  });
}

// On desktop waitUntil keeps a rotation alive across a tab reload. This module worker has a
// separate, unused scope, so it never handles navigation or interferes with the offline cache.
// Re-read inside the worker's lock in case another tab or a sign-out won the race.
if (globalThis.ServiceWorkerGlobalScope && globalThis instanceof globalThis.ServiceWorkerGlobalScope) {
  globalThis.addEventListener('message', e => {
    const port = e.ports[0];
    if (!port || e.origin !== location.origin || e.data?.type !== 'rotate') return;
    const {account, options, held} = e.data,
      answer = value => port.postMessage({...value, held: unsaved.get(account.id)});
    // The browser may have stopped this worker since the page was handed unsaved tokens.
    if (held && !unsaved.has(account.id)) unsaved.set(account.id, held);
    e.waitUntil(
      accessHere(account, options).then(
        token => answer({token}),
        ({code, status, requestId}) => answer({error: {code, status, requestId}})
      )
    );
  });
}
export async function access(account, options = {}) {
  const workers = !isNative && navigator.serviceWorker;
  const token = await accessHere(account, options, !!workers?.controller);
  if (token) return token;
  let worker;
  try {
    const reg = await workers.register('/chatgpt-session.js', {type: 'module', scope: '/chatgpt/refresh/'});
    worker = reg.active || reg.installing || reg.waiting;
  } catch {
    /* A browser without module workers can still rotate while the tab is open. */
  }
  if (!worker) return accessHere(account, options);
  return new Promise((resolve, reject) => {
    const {port1, port2} = new MessageChannel();
    const timer = setTimeout(() => {
      port1.close();
      reject(fail('local'));
    }, 65000);
    port1.onmessage = ({data}) => {
      clearTimeout(timer);
      port1.close();
      if (data.held) unsaved.set(account.id, data.held);
      else unsaved.delete(account.id);
      if (data.error) reject(Object.assign(fail(data.error.code), data.error));
      else resolve(data.token);
    };
    worker.postMessage({type: 'rotate', account, options, held: unsaved.get(account.id)}, [port2]);
  });
}

async function revoke(client, token) {
  for (let i = 0; i < 2; i++) {
    try {
      await post('revoke', {token, token_type_hint: 'refresh_token', client_id: client}, true);
      return true;
    } catch (e) {
      if (i || (e.status && e.status < 500)) break;
      await sleep(500);
    }
  }
  return false;
}
// The tokens leave this device first, then OpenAI is told. Resolves false when the revocation wasn't confirmed;
// with `wait` false it doesn't wait to find out.
export async function signOut(account, {wait = true} = {}) {
  if (!account?.key) return true;
  let t;
  await locked(async () => {
    t = await read(account).catch(() => undefined);
    await remove(account).catch(() => {});
  });
  if (t === undefined) return false;
  if (!t?.refresh_token) return true;
  const revoked = revoke(account.client, t.refresh_token);
  return !wait || revoked;
}
export const discard = account => locked(() => remove(account));
