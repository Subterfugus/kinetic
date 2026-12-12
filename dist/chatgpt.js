// Responses over HTTP/SSE. Neither a previous response nor a journal is stored on the service.
import {access, checked, fail, limitCode, resource, serviceError, sleep} from './chatgpt-session.js';

export const active = s => s?.chatgpt?.accounts.find(a => a.client === s.chatgpt.active);
export const plan = s => s?.provider === 'chatgpt';
export const usageLink = (primary = false) =>
  '<a href="https://chatgpt.com/settings/usage" target="_blank" rel="noopener noreferrer"' +
  (primary ? ' class="btn primary small"' : '') +
  '>Manage usage</a>';
export const planLabel = '<div class="chatgpt-plan"><span>Using ChatGPT plan</span>' + usageLink() + '</div>';

const levels = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
export function catalog(data) {
  const models = [];
  for (const m of data?.models || []) {
    if (m.visibility !== 'list' || !m.slug || !m.display_name) continue;
    const supported = m.supported_reasoning_levels?.map(x => x.effort ?? x);
    const efforts = supported?.length ? levels.filter(e => supported.includes(e)) : ['low', 'medium', 'high'];
    models.push({id: m.slug, name: m.display_name, efforts, defaultEffort: m.default_reasoning_level});
  }
  if (!models.length) throw fail('models');
  return models;
}
export function efforts(models, model) {
  return (models.find(m => m.id === model)?.efforts || []).map(v => [v, v === 'xhigh' ? 'xHigh' : v[0].toUpperCase() + v.slice(1)]);
}
// The catalog has no weight field. Prefer the smallest named variant supporting High,
// then the last High-capable model in service order. Never override an explicit effort.
export function lightest(models) {
  const high = models.filter(m => m.efforts.includes('high'));
  const choices = high.length ? high : models;
  for (const tier of ['nano', 'mini', 'luna', 'terra', 'sol']) {
    const m = choices.find(x => x.id.split('-').includes(tier));
    if (m) return m.id;
  }
  return choices.at(-1)?.id;
}
export function choices(s) {
  const models = active(s)?.models || [];
  const model = models.find(m => m.id === s.model) || models[0];
  const meal = models.find(m => m.id === s.mealModel) || models.find(m => m.id === lightest(models));
  const pick = (m, v) => (m?.efforts.includes(v) ? v : m?.efforts.includes('high') ? 'high' : m?.defaultEffort || m?.efforts.at(-1) || '');
  return {
    ...s,
    model: model?.id || '',
    effort: pick(model, s.effort),
    mealModel: s.mealModel === 'coach' ? 'coach' : meal?.id || '',
    mealEffort: pick(meal, s.mealEffort)
  };
}

const retryWaits = [500, 1500];
async function request(account, path, {signal, body} = {}) {
  const send = async token => {
    for (let i = 0; ; i++) {
      const response = await fetch(resource + path, {
        method: body ? 'POST' : 'GET',
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        headers: {Authorization: 'Bearer ' + token, ...(body ? {'Content-Type': 'application/json'} : {})},
        signal,
        body: body && JSON.stringify(body)
      });
      if (response.status !== 503 || i === retryWaits.length) return response;
      await response.body?.cancel().catch(() => {});
      await sleep(retryWaits[i], signal);
    }
  };
  try {
    const token = await access(account);
    let response = await send(token);
    if (response.status === 401) {
      const next = await access(account, {rejected: token});
      if (next !== token) response = await send(next);
    }
    return await checked(response);
  } catch (e) {
    // These two come from the sign-in itself. A refused request (it has a status) leaves the sign-in alone.
    if (!e.status && e.code === 'expired') account.expired = true;
    if (!e.status && e.code === 'disabled') account.disabled = true;
    throw e;
  }
}
export async function listModels(account) {
  const r = await request(account, '/models', {signal: AbortSignal.timeout(30000)});
  return catalog(await r.json());
}

export function inputFor(messages) {
  return messages.flatMap(({role, content}) => {
    const parts = typeof content === 'string' ? [{type: 'text', text: content}] : content;
    // Replay the visible answer only, never thinking signatures, tool calls or fallback blocks.
    if (role === 'assistant') {
      const text = parts
        .filter(b => b.type === 'text')
        .map(b => b.text)
        .join('');
      return text ? [{role, content: text}] : [];
    }
    const input = parts.flatMap(b => {
      if (b.type === 'text') return [{type: 'input_text', text: b.text}];
      if (b.type === 'image' && b.source?.type === 'base64')
        return [{type: 'input_image', image_url: 'data:' + b.source.media_type + ';base64,' + b.source.data}];
      return [];
    });
    return [{role: role === 'system' ? 'developer' : 'user', content: input}];
  });
}

async function* events(response) {
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let pending = '';
  try {
    while (true) {
      const {value, done} = await reader.read();
      pending += decoder.decode(value, {stream: !done});
      const frames = pending.split(/\r?\n\r?\n/);
      pending = done ? '' : frames.pop();
      for (const frame of frames) {
        const raw = frame
          .split(/\r?\n/)
          .filter(l => l.startsWith('data:'))
          .map(l => l.slice(5).trimStart())
          .join('\n');
        if (!raw || raw === '[DONE]') continue;
        try {
          yield JSON.parse(raw);
        } catch {
          throw fail('garbled');
        }
      }
      if (done) return;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function readStream(response, {model, onText, onThinking, onSearch}) {
  let text = '',
    refused = false;
  for await (const e of events(response)) {
    switch (e.type) {
      case 'response.output_text.delta':
        text += e.delta;
        onText?.(e.delta);
        break;
      case 'response.reasoning_summary_text.delta':
        onThinking?.(e.delta);
        break;
      case 'response.refusal.delta':
        refused = true;
        break;
      case 'response.web_search_call.in_progress':
        onSearch?.('');
        break;
      case 'response.web_search_call.completed':
        onSearch?.(null);
        break;
      case 'error':
        throw serviceError(response, {...e, type: ''});
      case 'response.failed':
        throw serviceError(response, e.response);
      case 'response.incomplete':
      case 'response.completed': {
        const output = e.response?.output || [];
        const parts = output.flatMap(o => (o.type === 'message' ? o.content || [] : []));
        const finalText = parts
          .filter(b => b.type === 'output_text')
          .map(b => b.text)
          .join('');
        refused ||= parts.some(b => b.type === 'refusal');
        const searches = output.filter(o => o.type === 'web_search_call');
        const citations = parts.flatMap(b => b.annotations || []).filter(a => a.type === 'url_citation');
        const content = searches.map(o => ({
          type: 'web_search_tool_result',
          content: [...(o.action?.sources || []), ...citations].map(a => ({url: a.url}))
        }));
        if (!refused && !(finalText || text).trim()) throw fail('incomplete');
        content.push({type: 'text', text: finalText || text});
        const stop_reason = refused ? 'refusal' : e.type === 'response.incomplete' ? 'max_tokens' : 'end_turn';
        return {model, content, usage: null, paused: [], stop_reason};
      }
    }
  }
  throw fail('dropped');
}

export async function reply(s, options) {
  const {model = s.model, effort = s.effort, messages, signal, search, schema} = options;
  const account = active(s);
  const ask = async find => {
    const body = {
      model,
      instructions: find ? search.system : options.system,
      input: inputFor(messages),
      stream: true,
      store: false,
      ...(effort ? {reasoning: {effort}} : {}),
      ...(schema
        ? {text: {format: {type: 'json_schema', name: 'meal_estimate', strict: true, schema: find ? search.schema : schema}}}
        : {}),
      ...(find ? {tools: [{type: 'web_search'}], include: ['web_search_call.action.sources']} : {})
    };
    // `limited` only shows the notice in Coach settings. Every request goes out, since OpenAI alone knows when a limit ends.
    try {
      const answer = await readStream(await request(account, '/responses', {body, signal}), {...options, model});
      account.limited = false;
      return answer;
    } catch (e) {
      if (e.code === limitCode) account.limited = true;
      throw e;
    }
  };
  try {
    return await ask(!!search);
  } catch (e) {
    const searchField = /^(tools?|include|web_search)(\b|\[)/.test(e.param || '');
    const searchError = /web.?search|\btools?\b/i.test(e.body?.error?.message || e.body?.detail || '');
    if (
      !search ||
      !(searchField || searchError) ||
      !([400, 403].includes(e.status) || e.code === 'subscription_sharing_unsupported_capability')
    )
      throw e;
    options.onSearch?.(null);
    return ask(false);
  }
}

export function describe(e, started = false) {
  const messages = {
    expired: 'Your ChatGPT sign-in expired. Sign in again in Coach settings.',
    disabled: 'ChatGPT plan use is off. Enable it in Coach settings or use an Anthropic key.',
    access_denied: 'ChatGPT sign-in was declined.',
    cancelled: 'Sign-in ended. Please try again.',
    popup: 'Allow Kinetic to open the ChatGPT sign-in window, then try again.',
    state: 'The sign-in didn’t match this request. Start again.',
    identity: 'Kinetic couldn’t verify this ChatGPT account. Sign in again.',
    local: 'Kinetic couldn’t open the local sign-in. Check that the app server is running.',
    invalid_grant: 'This sign-in code expired. Sign in again.',
    invalid_client: 'OpenAI didn’t recognize this registration. Choose another ChatGPT account.',
    models: 'No models are available for this ChatGPT account.',
    garbled: 'The reply was unreadable. Try again.',
    dropped: 'The connection dropped before the reply finished. Try again.',
    incomplete: 'ChatGPT didn’t finish the reply. Ask for something shorter or try a lower effort.',
    subscription_sharing_user_not_eligible:
      'ChatGPT plan use isn’t available for this account or workspace. Choose an eligible Plus or Pro account.',
    [limitCode]: 'ChatGPT usage limit reached. Check your plan or Kinetic’s limit.',
    subscription_sharing_usage_unavailable: 'ChatGPT couldn’t check usage. Try again later.',
    subscription_sharing_user_unavailable: 'ChatGPT couldn’t check your account or workspace. Try again later.',
    subscription_sharing_unsupported_capability: 'ChatGPT doesn’t support that request. Try another model or leave out the photo.',
    subscription_sharing_route_not_supported: 'This ChatGPT plan doesn’t support that operation.',
    subscription_sharing_invalid_user: 'ChatGPT couldn’t verify this account. Check the account in Coach settings.',
    server_error: 'ChatGPT had a problem. Try again in a moment.',
    rate_limit_exceeded: 'Too many requests to ChatGPT. Wait a moment and try again.',
    context_length_exceeded: 'This chat is too long to send. Start a new chat.',
    chatpass_v2_scope_not_authorized: 'ChatGPT hasn’t granted permission for this request. Check Coach settings.',
    chatpass_v2_invalid_authorization_context: 'ChatGPT couldn’t verify the plan permission. Check Coach settings.'
  };
  const message = Object.hasOwn(messages, e.code) ? messages[e.code] : '';
  if (e.name === 'AbortError') return {stopped: true, message: 'Stopped.'};
  const generic = {
    400: 'ChatGPT couldn’t accept that request. Try another model.',
    401: 'ChatGPT refused this request. If it keeps happening, sign out and back in from Coach settings.',
    403: 'ChatGPT plan use is restricted by your region or account policy.',
    404: 'That ChatGPT model isn’t available. Choose another in Coach settings.',
    413: 'This chat is too large. Send fewer photos or start a new chat.',
    429: 'Too many requests to ChatGPT. Wait a moment and try again.'
  }[e.status];
  const other =
    e.status >= 500
      ? 'ChatGPT is temporarily unavailable. Try again later.'
      : e.status
        ? 'ChatGPT returned an error. Try again.'
        : navigator.onLine === false
          ? 'You’re offline. ChatGPT needs an internet connection.'
          : started
            ? 'The connection dropped before the reply finished. Try again.'
            : 'Couldn’t reach ChatGPT. Check your connection and try again.';
  // What to quote to OpenAI when the message alone can't explain an answer from the service.
  const code = /^[\w.-]{1,80}$/.test(e.code || '') ? e.code : '';
  const details =
    e.status && (e.status === 401 || (!message && (code || !generic)))
      ? (code ? ' Error code: ' + code + '.' : '') + (e.requestId ? ' Request ID: ' + e.requestId + '.' : '')
      : '';
  return {
    message: (message || generic || other) + details,
    limit: e.code === limitCode,
    settings: ['expired', 'disabled', 'models', 'invalid_client'].includes(e.code) || [401, 403, 404].includes(e.status)
  };
}
