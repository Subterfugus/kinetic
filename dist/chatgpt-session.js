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

async function local(action, body) {
  const r = await fetch('/chatgpt/' + action, {
    ...safe,
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
    signal: action === 'wait' ? AbortSignal.timeout(310000) : timeout(),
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

async function post(path, fields) {
  return checked(
    await fetch(issuer + '/api/accounts/oauth/' + path, {
      ...safe,
      method: 'POST',
      body: new URLSearchParams(fields),
      signal: timeout()
    })
  );
}
async function grant(client, fields, nonce, subject) {
  // Fetch keys before consuming a single-use code or rotating token.
  const jwks = await keys();
  const t = await (await post('token', {...fields, client_id: client, resource})).json();
  const identity = await verifyId(t.id_token, client, nonce, subject, jwks);
  const scopes = String(t.scope || '').split(/\s+/),
    enabled = scopes.includes(direct) && scopes.includes('resource.invoke');
  if (enabled && (!t.access_token || !t.refresh_token || !/^bearer$/i.test(t.token_type) || !(t.expires_in > 0))) throw fail('identity');
  const now = Date.now();
  return {
    identity,
    enabled,
    tokens: {
      client,
      subject: identity.sub,
      id_token: t.id_token,
      access_token: t.access_token,
      refresh_token: t.refresh_token,
      token_type: t.token_type,
      scopes,
      saved: now,
      expires: now + 1000 * Number(t.expires_in || 0),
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
    nonce,
    account?.subject
  );
}

const file = options => (isNative ? chatGPTFile(options) : local('file', options));
const fileKey = account => crypto.subtle.importKey('raw', decode(account.key), 'AES-GCM', false, ['encrypt', 'decrypt']);
const remove = account => file({op: 'delete', id: account.id});
async function read(account) {
  const {data} = await file({op: 'read', id: account.id});
  if (!data) return null;
  const bytes = decode(data);
  const plain = await crypto.subtle.decrypt({name: 'AES-GCM', iv: bytes.slice(0, 12)}, await fileKey(account), bytes.slice(12));
  const t = JSON.parse(decoder.decode(plain));
  if (t.client !== account.client || t.subject !== account.subject) throw fail('identity');
  return t;
}
export async function writeTokens(account, tokens) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const box = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, await fileKey(account), encoder.encode(JSON.stringify(tokens)));
  await file({op: 'write', id: account.id, data: encode([...iv, ...new Uint8Array(box)])});
}

// Keep the old account usable until the new attempt has passed all checks. The caller commits
// the returned file key to the sealed record before discarding any earlier file.
let retryRegistration;
export async function signIn(host, account, popup, current) {
  const state = random();
  // A consumed code cannot be retried. Retain just its issued ID for the next explicit attempt.
  const selected = account || (retryRegistration?.host === host ? retryRegistration : null);
  retryRegistration = null;
  try {
    const hint = account?.key && (await locked(() => read(account)));
    const listener = isNative ? await chatGPTStart(state) : await local('start', {state});
    const attempt = await authorization(host, listener.redirect, state, selected, hint?.id_token);
    let callback;
    if (isNative) {
      // The WebView can pause as soon as the external browser becomes visible.
      [callback] = await Promise.all([chatGPTWait(listener.redirect), openExternal(attempt.url)]).catch(() => {
        throw fail('cancelled');
      });
    } else {
      popup.opener = null;
      popup.location.replace(attempt.url);
      callback = await local('wait', {state, ticket: listener.ticket});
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

export const locked = work => navigator.locks.request('kinetic-chatgpt', work);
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
  const t = await locked(() => read(account));
  account.expired = !t;
  account.disabled = !!t && !permitted(t);
  account.limited = !!t?.limited;
}

// The Web Lock spans read, refresh and atomic replacement across every tab. A waiting request
// always reads the replacement. A failed network call leaves the existing grant intact.
function accessHere(account, {resume = false, rejected}, defer = false) {
  return locked(async () => {
    let t = account?.key && (await read(account));
    if (!t) throw fail('expired');
    if (t.limited && !resume) throw fail(limitCode);
    if (!permitted(t)) throw fail('disabled');
    if ((t.expires <= Date.now() + 60000 || rejected === t.access_token) && Date.now() >= t.earliest) {
      if (defer) return null;
      try {
        const {tokens} = await grant(account.client, {grant_type: 'refresh_token', refresh_token: t.refresh_token}, null, account.subject);
        await writeTokens(account, tokens);
        t = tokens;
      } catch (e) {
        if (!terminal.has(e.code)) throw e;
        await remove(account);
        throw fail('expired');
      }
    }
    if (!permitted(t)) throw fail('disabled');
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
    e.waitUntil(
      accessHere(e.data.account, e.data.options).then(
        token => port.postMessage({token}),
        ({code, status, requestId}) => port.postMessage({error: {code, status, requestId}})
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
      if (data.error) reject(Object.assign(fail(data.error.code), data.error));
      else resolve(data.token);
    };
    worker.postMessage({type: 'rotate', account, options}, [port2]);
  });
}

export async function pause(account, limited) {
  await locked(async () => {
    const t = await read(account);
    if (t) await writeTokens(account, {...t, limited});
  });
  account.limited = limited;
}

export async function signOut(account) {
  if (!account?.key) return true;
  return locked(async () => {
    let confirmed = false;
    try {
      const t = await read(account);
      if (!t?.refresh_token) return true;
      for (let i = 0; i < 2; i++) {
        try {
          await post('revoke', {token: t.refresh_token, token_type_hint: 'refresh_token', client_id: account.client});
          confirmed = true;
          break;
        } catch (e) {
          if (i || (e.status && e.status < 500)) break;
          await new Promise(resolve => {
            setTimeout(resolve, 500);
          });
        }
      }
    } catch {
      /* Clear the file key even if the file was unavailable. */
    } finally {
      await remove(account).catch(() => {});
    }
    return confirmed;
  });
}
export const discard = account => locked(() => remove(account));
