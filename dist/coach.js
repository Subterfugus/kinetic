// The Coach page: a chat about the journal, with cards that can start workouts, save routines, log meals and change existing
// records, but only when the person presses their buttons. Also "estimate a meal from a photo".
// The page is rebuilt by render() like every other page; the reply being streamed lives in M.live and is repainted in place.
import {esc, icon, btn, toast, num, dateLabel, field, select, modal} from './ui.js';
import {addDays} from './science.js';
import {TODAY, uid} from './store.js';
import {exerciseById} from './data.js';
import {withHistory} from './training.js';
import {openFocus} from './focus.js';
import * as ai from './ai.js';
import * as gpt from './chatgpt.js';
import {
  systemPrompt,
  journalContext,
  units,
  answerLookup,
  readChanges,
  planChange,
  reviewChange,
  fingerprint,
  applyChanges,
  undoChanges
} from './coach-context.js';
import {renderReply, cards, parseCard, schedulable, changeBasis, undoOrder, DAYS} from './coach-blocks.js';
import {addCalorieEntry, saveFood} from './nutrition.js';
import {buildGoal} from './goals.js';
import {openMealAi, resetMealAi, mealFields, syncMealFields} from './meal-ai.js';
import {entryDay, chosenMeal} from './meals-view.js';

const M = {
  gen: 0,
  loadError: null,
  loaded: false,
  loading: null,
  vault: undefined,
  settings: null,
  chats: [],
  removed: new Set(),
  active: null,
  view: 'chat',
  live: null,
  draft: '',
  images: [],
  error: null,
  bridge: false,
  painting: false,
  testing: false
};
const MAX_IMAGES = 6,
  MAX_CHATS = 60,
  LOOKUP_ROUNDS = 3;
const chat = () => M.chats.find(c => c.id === M.active) || null;
// Called by app.js when the journal locks, so nothing decrypted stays in memory.
// The generation number lets a reply or a load that was in flight notice the reset and drop its result instead of saving over the chats.
export function resetCoach() {
  resetMealAi();
  M.gen++;
  M.live?.controller.abort();
  Object.assign(M, {
    loaded: false,
    loading: null,
    loadError: null,
    vault: undefined,
    settings: null,
    chats: [],
    removed: new Set(),
    active: null,
    view: 'chat',
    live: null,
    draft: '',
    images: [],
    error: null
  });
}
// Deleting the journal deletes the chats too, since each one holds summaries of it. The API key stays.
// Other tabs are told too, or a tab with Coach open would save its chats again.
export async function forgetCoachChats() {
  resetCoach();
  await ai.forgetChats();
  try {
    tabs?.postMessage({type: 'forget'});
  } catch {
    /* Other tabs read the chats again when they next load. */
  }
}
const coachReady = () => M.loaded && ai.ready(M.settings);
// Loads the coach settings in the background after unlock, so other pages can offer the photo estimate without a visit to Coach first.
export const warmCoach = C => {
  ensureLoaded(C);
};

function ensureLoaded(C) {
  if (M.loaded && M.vault === C.vault) return true;
  if (M.loaded) resetCoach();
  // A failed load isn't retried on every render (that would loop); a reset, such as unlocking again, clears it.
  if (!M.loading && !M.loadError) {
    const vault = C.vault,
      gen = M.gen;
    const p = (M.loading = Promise.all([
      ai.loadSettings(vault),
      ai.loadChats(vault).then(async c => {
        c.sort((a, b) => b.updated - a.updated);
        if (c[0]) c[0] = (await ai.loadChat(c[0].id, vault)) || c[0];
        return c;
      }),
      ai.localBridge()
    ])
      .then(([s, c, b]) => {
        if (M.gen !== gen || C.vault !== vault) return;
        Object.assign(M, {settings: s, chats: c, bridge: b, loaded: true, vault});
        M.active = c[0]?.messages ? c[0].id : null;
      })
      .catch(e => {
        if (M.gen === gen) M.loadError = e.message;
      })
      .finally(() => {
        if (M.loading === p) M.loading = null;
        if (M.gen === gen && (location.hash === '#coach' || (M.loaded && ai.ready(M.settings)))) C.render();
      }));
  }
  return false;
}
// Two tabs share the chat records. Every save is announced to the other tabs, which reload what changed, and the stored index
// is merged in before this tab writes its own, so neither tab drops chats or turns the other added. M.removed remembers the
// chats deleted here, so a merge can't bring them back.
const tabs = typeof BroadcastChannel === 'function' ? new BroadcastChannel('kinetic-coach') : null;
function mergeIndex(stored, keep = null) {
  for (const s of stored) {
    if (M.removed.has(s.id)) continue;
    const mine = M.chats.find(x => x.id === s.id);
    if (!mine) M.chats.push({...s, messages: null});
    // Newer elsewhere: drop the loaded messages so they're read again (not for the chat being saved or answered here).
    else if (s.updated > mine.updated && mine !== keep && M.live?.chatId !== mine.id) Object.assign(mine, {...s, messages: null});
  }
}
// Turns taken back out after a failed reply; a copy saved meanwhile (by a card press) must not bring them back.
const dropped = new Set();
// Combines this tab's copy of a chat with the stored one, which another tab may have changed: the stored turns, then turns
// only this tab has (a reply finished here while the other tab answered in the same chat), and the buttons used in either.
// Turns still alternate, since each tab adds whole question-and-reply pairs; the API drops thinking whose prefix changed.
function mergeChat(c, s) {
  const ids = new Set(s.messages.map(m => m.id)),
    messages = [...s.messages, ...c.messages.filter(m => !ids.has(m.id))].filter(m => !dropped.has(m.id));
  const applied = {...s.applied};
  for (const [ref, v] of Object.entries(c.applied || {})) {
    const mine = {...applied[ref]};
    // A decision on a change can be taken back, so the later of the two copies counts.
    for (const [k, x] of Object.entries(v)) if (!(mine[k]?.at > x?.at)) mine[k] = x;
    applied[ref] = mine;
  }
  const digest = messages.findLast(m => m.role === 'system')?.content ?? c.digest;
  Object.assign(c, {
    title: c.title || s.title,
    created: Math.min(c.created, s.created) || c.created,
    updated: Math.max(c.updated, s.updated),
    messages,
    applied,
    digest
  });
}
async function refreshActive(C, gen) {
  const a = chat();
  if (!a || a.messages) return;
  const full = await ai.loadChat(a.id, C.vault).catch(() => null);
  if (M.gen !== gen) return;
  if (full) Object.assign(a, full);
  else {
    M.chats = M.chats.filter(x => x !== a);
    M.active = null;
  }
}
// Saves one chat (when given) and the index. Past MAX_CHATS the oldest chats are deleted.
async function persistChats(C, c = null) {
  if (!M.loaded) return;
  const gen = M.gen;
  try {
    const stored = await ai.loadChatIndex(C.vault),
      saved = c?.messages ? await ai.loadChat(c.id, C.vault) : null;
    if (M.gen !== gen) return;
    if (saved) mergeChat(c, saved);
    mergeIndex(stored, c);
    M.chats.sort((a, b) => b.updated - a.updated);
    const dropped = M.chats.splice(MAX_CHATS);
    for (const d of dropped) M.removed.add(d.id);
    // A question still being answered stays out of the stored copy (a card pressed meanwhile saves the chat), so another tab's
    // turn can't land between it and its reply; it's saved with the reply.
    const pending = M.live?.chatId === c?.id ? M.live.pending : [],
      messages = pending.length ? c.messages.filter(m => !pending.includes(m.id)) : null,
      record = messages ? {...c, messages, digest: messages.findLast(m => m.role === 'system')?.content ?? null} : c;
    if (c?.messages && M.chats.includes(c)) await ai.saveChat(record, C.vault);
    await ai.saveChatIndex(M.chats, C.vault);
    for (const d of dropped) await ai.deleteChat(d.id);
    try {
      tabs?.postMessage({type: 'chats', removed: [...M.removed]});
    } catch {
      /* Other tabs read the chats again when they next load. */
    }
    await refreshActive(C, gen);
  } catch (e) {
    toast('Chats couldn’t be saved on this device: ' + e.message);
  }
}
// Switches the open chat. Photos belong to the chat they were attached in; typed text stays in the box.
function leaveChat(id = null) {
  if (M.active !== id || id === null) M.images = [];
  M.active = id;
}
// Opens a chat from the index, reading its messages on first use.
async function openChat(C, id) {
  const c = M.chats.find(x => x.id === id);
  if (!c) return;
  leaveChat(id);
  M.view = 'chat';
  M.error = null;
  if (c.messages) return C.render();
  const gen = M.gen;
  C.render();
  let full = null;
  try {
    full = await ai.loadChat(id, C.vault);
  } catch {
    /* Shown below. */
  }
  if (M.gen !== gen) return;
  if (full) Object.assign(c, full);
  else {
    toast('That chat couldn’t be read on this device.');
    M.removed.add(c.id);
    M.chats = M.chats.filter(x => x !== c);
    M.active = null;
    await persistChats(C);
  }
  if (location.hash === '#coach') C.render();
}
const cite = C => id => (C.evidence?.sources.some(s => s.id === id) ? C.sourceLinks([id]) : '');

// ---------- View ----------
export function coachView(C) {
  const head = (sub = '') =>
    `<div class="page-head"><div><h1>Coach</h1>${sub}</div>${
      M.loaded && ai.ready(M.settings)
        ? `<div class="button-group">${btn('New chat', 'coach:new', 'compact', 'plus')}${M.chats.length ? btn('Chats', 'coach:history', 'compact', 'time') : ''}${btn('Settings', 'coach:settings', 'compact', 'settings')}</div>`
        : ''
    }</div>`;
  if (!ensureLoaded(C))
    return (
      head() +
      `<section class="card">${
        M.loadError
          ? `<p>${esc('The coach couldn’t load its settings: ' + M.loadError)}</p><div class="button-group">${btn('Try again', 'coach:reload', 'small')}${btn(
              'Remove key and chats',
              'coach:forget',
              'small danger ghost'
            )}</div>`
          : '<p class="meta">Loading…</p>'
      }</section>`
    );
  if (!ai.ready(M.settings) || M.view === 'settings') return head() + settingsPanel(C);
  if (M.view === 'history') return head() + historyPanel();
  const c = chat();
  if (c && !c.messages) return head() + `<section class="card"><p class="meta">Opening the chat…</p></section>`;
  return (
    head() +
    `<section class="coach" aria-label="Conversation"><div class="coach-log" id="coach-log">${
      c?.messages.length ? c.messages.map(m => messageHTML(C, c, m)).join('') : welcome(C)
    }${
      M.live && M.live.chatId === c?.id
        ? `<article class="coach-msg assistant" id="coach-live" aria-live="polite" aria-busy="true">${liveHTML(C)}</article>`
        : ''
    }${
      longChat(c) && !M.live
        ? `<div class="coach-long"><p class="meta">This chat is long. Every message resends all of it, so replies get slower and use more of your allowance. A new chat starts fresh, and the coach still reads your journal.</p>${btn('New chat', 'coach:new', 'small', 'plus')}</div>`
        : ''
    }${
      M.error
        ? `<div class="coach-error" role="alert"><p>${esc(M.error.message)}</p><div class="button-group">${
            M.error.limit ? gpt.usageLink(true) : M.error.settings ? btn('Open settings', 'coach:settings', 'small') : ''
          }${M.draft || M.images.length || M.error.ask ? btn('Try again', 'coach:retry', M.error.limit ? 'small' : 'small primary') : ''}</div></div>`
        : ''
    }</div>${composer()}<p class="sr-only" role="status" id="coach-status"></p></section>`
  );
}

// Rough size of what each new message resends: about 4 characters per token, a photo about 2,400 tokens (a 1568 × 1176 photo is 56 × 42
// tiles of 28 px).
const longChat = c =>
  !!c &&
  c.messages.reduce(
    (n, m) =>
      n +
      (typeof m.content === 'string'
        ? m.content.length
        : (m.content || []).reduce((k, b) => k + (b.type === 'image' ? 9600 : (b.text || b.thinking || '').length), 0)),
    0
  ) > 240000;

function welcome(C) {
  const s = C.state,
    few = s.sessions.length + s.calories.length + s.weights.length < 5;
  const ideas = [
    ['Go through my training and my calories, against my goal, and tell me what to change.', 'Review my training and calories'],
    ['Which of my lifts should go up, hold or come down next week?', 'Adjust my lifts for next week'],
    ['Set my daily calorie and macro targets, and explain how you got them.', 'Set my targets'],
    ['Build me a training program for my goal, days and equipment.', 'Build a program']
  ];
  return (
    `<div class="coach-welcome"><h2>Ask about your training, food or progress</h2>` +
    `<p class="meta">The coach reads a summary of your journal with each message and cites the studies behind its advice. It asks before it changes anything.${
      few ? ' Log a few workouts, meals or weigh-ins and its answers get more specific.' : ''
    }</p><div class="coach-ideas">${ideas
      .map(([q, l]) => `<button type="button" class="coach-idea" data-action="coach:ask" data-prompt="${esc(q)}">${esc(l)}</button>`)
      .join(
        ''
      )}<button type="button" class="coach-idea" data-action="coach:meal">${icon('camera')}Snap or describe a meal</button></div></div>`
  );
}

function composer() {
  const busy = !!M.live,
    offline = navigator.onLine === false && M.settings?.provider !== 'local';
  return (
    `<form class="coach-composer" id="coach-form" autocomplete="off">${gpt.plan(M.settings) ? gpt.planLabel : ''}${
      M.images.length
        ? `<div class="coach-attachments">${M.images
            .map(
              (src, i) =>
                `<span class="coach-thumb"><img src="${src}" alt="Attached photo ${i + 1}">` +
                `<button type="button" class="btn ghost small" data-action="coach:unattach:${i}" aria-label="Remove photo ${i + 1}">${icon('close')}</button></span>`
            )
            .join('')}</div>`
        : ''
    }<div class="coach-input-row">` +
    `<button type="button" class="btn ghost coach-attach" data-action="coach:attach" aria-label="Attach a photo" title="Attach a photo"${busy ? ' disabled' : ''}>${icon('camera')}</button>` +
    `<label class="sr-only" for="coach-input">Message the coach</label>` +
    `<textarea id="coach-input" name="message" rows="1" maxlength="8000" placeholder="${
      M.images.length ? 'Add a note about the photo, or just send' : 'Ask the coach…'
    }">${esc(M.draft)}</textarea>${
      busy
        ? `<button type="button" class="btn coach-send" name="send" data-action="coach:stop" aria-label="Stop the reply">${icon('stop')}</button>`
        : `<button type="submit" class="btn primary coach-send" name="send" aria-label="Send"${offline ? ' disabled' : ''}>${icon('send')}</button>`
    }</div>${
      offline
        ? '<p class="coach-offline" role="status">You’re offline. The coach needs a connection; your chats and the rest of Kinetic still work.</p>'
        : ''
    }<input type="file" accept="image/*" id="coach-file" hidden multiple>` +
    `<p class="coach-foot meta">AI can be wrong. Check plans against how you feel, and ask a professional about pain, injury or medical conditions.</p></form>`
  );
}

// A model's display name. Replies keep it, since a ChatGPT plan's list of models goes when the account does; those saved before that
// are looked up in every account still here, whichever connection is chosen now.
const modelName = (s, id) =>
  [...ai.modelsFor(s), ...(s?.chatgpt?.accounts || []).flatMap(a => a.models || [])].find(x => x.id === id)?.name || ai.modelName(id);
// How many times the app has looked records up for the question that message i belongs to, up to that message.
function lookupRound(messages, i = messages.length - 1) {
  let n = 0;
  for (; i >= 0 && (messages[i].role !== 'user' || messages[i].auto); i--) if (messages[i].auto) n++;
  return n;
}
const lookupState = (messages, i) => (messages[i + 1]?.auto ? 'done' : lookupRound(messages, i) >= LOOKUP_ROUNDS ? 'limit' : 'none');
function messageHTML(C, c, m) {
  if (m.role === 'system')
    return `<details class="coach-shared"><summary>Journal summary shared</summary><pre>${esc(m.content.replace(/^[^\n]*\n/, ''))}</pre></details>`;
  // Records the app sent because the coach asked for them (a kinetic-lookup card).
  if (m.auto)
    return `<details class="coach-shared"><summary>Older records shared</summary><pre>${esc(
      m.content[0].text
        .replace(/^[^\n]*\n/, '')
        .replace(/<\/?lookup>/g, '')
        .trim()
    )}</pre></details>`;
  if (m.role === 'user') {
    const text = m.content
        .filter(b => b.type === 'text' && b.text !== PHOTO_PROMPT)
        .map(b => b.text)
        .join('\n'),
      imgs = m.content.filter(b => b.type === 'image');
    return `<article class="coach-msg user">${
      imgs.length
        ? `<div class="coach-photos">${imgs
            .map(b => `<img src="data:${esc(b.source.media_type)};base64,${esc(b.source.data)}" alt="Photo you sent">`)
            .join('')}</div>`
        : ''
    }${text ? `<p>${esc(text).replace(/\n/g, '<br>')}</p>` : ''}</article>`;
  }
  const thinking = (m.content || [])
    .filter(b => b.type === 'thinking' && b.thinking)
    .map(b => b.thinking)
    .join('\n\n');
  const meta = [
    m.modelName || modelName(M.settings, m.model),
    m.cost != null ? '$' + (m.cost < 0.01 ? m.cost.toFixed(3) : m.cost.toFixed(2)) : '',
    m.stopped
      ? 'stopped'
      : m.stop === 'max_tokens' || m.stop === 'model_context_window_exceeded'
        ? 'cut off at the length limit'
        : m.stop === 'refusal'
          ? 'declined'
          : ''
  ]
    .filter(Boolean)
    .join(' · ');
  return `<article class="coach-msg assistant">${
    thinking
      ? `<details class="coach-thinking"><summary>How the coach reasoned</summary><p>${esc(thinking).replace(/\n/g, '<br>')}</p></details>`
      : ''
  }<div class="coach-reply">${renderReply(m.text || '', {
    messageId: m.id,
    units: m.units || null,
    state: C.state,
    today: TODAY(),
    cite: cite(C),
    applied: c.applied || {},
    generation: C.generation,
    basis: m.basis || null,
    lookup: lookupState(c.messages, c.messages.indexOf(m))
  })}</div>${meta ? `<p class="coach-meta">${esc(meta)}</p>` : ''}</article>`;
}
function liveHTML(C) {
  const l = M.live,
    secs = Math.round((Date.now() - l.started) / 1000);
  return `${
    l.thinking || !l.text
      ? `<details class="coach-thinking"${(l.open ?? !l.text) ? ' open' : ''}><summary>${
          l.text ? 'How the coach reasoned' : 'Thinking' + (secs > 2 ? ' · ' + secs + 's' : '') + '…'
        }</summary>${l.thinking ? `<p>${esc(l.thinking.slice(-1500)).replace(/\n/g, '<br>')}</p>` : ''}</details>`
      : ''
  }<div class="coach-reply">${renderReply(l.text, {
    messageId: l.id,
    state: C.state,
    today: TODAY(),
    cite: cite(C),
    streaming: true,
    lookup: lookupRound(chat()?.messages || []) >= LOOKUP_ROUNDS ? 'limit' : 'now'
  })}</div>`;
}
function paint(C) {
  if (M.painting) return;
  M.painting = true;
  requestAnimationFrame(() => {
    M.painting = false;
    const el = document.querySelector('#coach-live');
    if (!el || !M.live) return;
    const log = document.querySelector('#coach-log'),
      pinned = nearBottom();
    el.innerHTML = liveHTML(C);
    if (pinned) scrollToEnd(log);
  });
}
const nearBottom = () => innerHeight + scrollY >= document.documentElement.scrollHeight - 160;
const scrollToEnd = () => requestAnimationFrame(() => window.scrollTo({top: document.documentElement.scrollHeight, behavior: 'instant'}));

function settingsPanel(C, s = M.settings, selected = s.chatgpt?.active) {
  const first = !ai.ready(M.settings),
    plan = gpt.plan(s),
    a = gpt.active(s);
  const providers = [
    ['anthropic', 'Anthropic API key'],
    ...(s.supportsPlan ? [['chatgpt', 'ChatGPT (Plus or Pro)']] : []),
    ...(M.bridge ? [['local', 'Claude Code signed in on this computer (development only)']] : [])
  ];
  const connection =
    providers.length === 1
      ? ''
      : `<fieldset class="wide coach-provider"><legend>Connection</legend>${providers
          .map(
            ([id, label]) =>
              `<label class="check"><input type="radio" name="provider" value="${id}"${id === s.provider ? ' checked' : ''}> ${label}</label>`
          )
          .join('')}</fieldset>`;
  let credentials = '';
  const accounts = s.chatgpt?.accounts || [];
  const canSave = !plan || (selected === M.settings.chatgpt?.active && ai.ready(s));
  if (plan && s.supportsPlan) {
    if (accounts.length)
      credentials += `<div class="wide">${select('account', 'ChatGPT account', selected || 'new', [
        ...accounts.map((x, i) => [x.client, (x.email || 'ChatGPT') + ' · ' + (i + 1)]),
        ['new', 'Add another account or workspace']
      ])}</div>`;
    const signed = a?.key && !a.expired;
    if (signed)
      credentials += `<div class="wide chatgpt-account"><strong>Signed in</strong>
      <button class="btn small ghost" name="plan" value="out" type="submit">Sign out</button></div>`;
    if (a?.expired) credentials += '<p class="wide notice warning">Your ChatGPT sign-in expired. Sign in again.</p>';
    if (a?.disabled) credentials += '<p class="wide notice warning">Plan use is off. Continue to enable it or choose an Anthropic key.</p>';
    if (!signed || a.disabled) {
      credentials += `<p class="wide meta">Use your ChatGPT plan or available credits for coaching and meal estimates.</p>
        <button type="submit" name="plan" value="connect" class="btn wide chatgpt-signin"><img src="/assets/chatgpt.svg" width="21" height="21" alt="">Continue with ChatGPT</button>`;
    } else if (!canSave) {
      credentials += '<button type="submit" name="plan" value="connect" class="btn wide primary">Use this account</button>';
    } else {
      credentials += `<div class="wide">${gpt.planLabel}</div>`;
    }
    if (a?.limited) credentials += `<div class="wide coach-error">ChatGPT usage limit reached. ${gpt.usageLink(true)}</div>`;
  } else if (s.provider === 'anthropic') {
    credentials = `<div class="wide">${field(
      'apiKey',
      'API key',
      s.apiKey || '',
      'password',
      'autocomplete="off" spellcheck="false" placeholder="sk-ant-…"'
    )}</div>
      <p class="wide meta"><a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener noreferrer">Get a key from Anthropic</a>. API use is billed separately from a Claude subscription.<br>The key and chats are not in backups.</p>`;
  }
  const choices = canSave
    ? select(
        'model',
        'Model',
        s.model,
        ai.modelsFor(s).map(m => [m.id, m.name])
      ) +
      select('effort', 'Effort', s.effort, ai.effortsFor(s, s.model)) +
      mealFields(s, 'Meal estimate model', 'Meal estimate effort')
    : '';
  return `<section class="card coach-settings"><h2>${first ? 'Set up the coach' : 'Coach settings'}</h2>
    <form id="coach-settings-form" class="form-grid">${connection}${credentials}${choices}
    <p class="error wide" role="alert"></p><div class="button-group wide">
    ${canSave ? `<button class="btn primary" type="submit"${M.testing ? ' disabled' : ''}>${M.testing ? 'Checking the key…' : first ? 'Save and start' : 'Save'}</button>` : ''}
    ${canSave && plan ? '<button class="btn" name="plan" type="submit" value="test">Test connection</button>' : ''}
    ${first ? '' : btn('Back to chat', 'coach:back', 'ghost')}
    ${s.apiKey || M.chats.length || accounts.length ? btn('Remove key and chats', 'coach:forget', 'danger ghost') : ''}
    </div></form></section>`;
}

function changeConnection(C, form, target) {
  const provider = form.elements.provider?.value || 'anthropic';
  const client = target.name === 'account' ? target.value : M.settings.chatgpt?.active;
  const s = ai.connection(M.settings, provider, client);
  if (['provider', 'account'].includes(target.name)) {
    form.closest('.coach-settings').outerHTML = settingsPanel(C, s, client);
    const next = document.querySelector('#coach-settings-form');
    next.querySelector(target.name === 'account' ? '[name=account]' : '[name=provider]:checked')?.focus({preventScroll: true});
  } else if (['effort', 'model', 'mealModel', 'mealEffort'].includes(target.name)) {
    if (gpt.plan(s) && target.name === 'model') {
      const model = target.value,
        options = ai.effortsFor(s, model);
      const effort = ai.cleanSettings({...s, model, effort: form.elements.effort.value}).effort;
      form.elements.effort.closest('.field').outerHTML = select('effort', 'Effort', effort, options);
    }
    syncMealFields(form, form.elements.effort.value, s);
  }
}

async function planAction(C, form, button) {
  const gen = M.gen,
    vault = C.vault,
    cancel = new AbortController(),
    current = () => gen === M.gen && vault === C.vault && !cancel.signal.aborted;
  const client = form.elements.account?.value;
  const error = form.querySelector('.error'),
    label = button.textContent;
  error.textContent = '';
  button.textContent = button.value === 'connect' ? 'Waiting for ChatGPT…' : button.value === 'out' ? 'Signing out…' : 'Checking…';
  for (const el of form.querySelectorAll('button,input,select'))
    if (!el.disabled) {
      el.disabled = true;
      el.dataset.busy = '1';
    }
  // Kinetic can't tell when the ChatGPT window is closed, so the person can end the wait.
  let cancelButton;
  const cancelled = new Promise((_, reject) => {
    if (button.value !== 'connect') return;
    button.insertAdjacentHTML('afterend', '<button type="button" class="btn ghost wide">Cancel</button>');
    cancelButton = button.nextElementSibling;
    cancelButton.addEventListener('click', () => {
      cancel.abort();
      reject(Error('Cancelled.'));
    });
  });
  try {
    if (button.value === 'test') {
      const s = ai.connection(M.settings, 'chatgpt');
      await ai.testConnection({...s, model: form.elements.model.value, effort: form.elements.effort.value});
      if (current()) {
        M.error = null;
        C.render();
        toast('Connected to ChatGPT');
      }
      return;
    }
    if (button.value === 'out' && gpt.plan(M.live?.settings || M.settings)) M.live?.controller.abort();
    const result =
      button.value === 'out'
        ? await ai.disconnectPlan(vault, client)
        : await Promise.race([ai.connectPlan(M.settings, vault, client, current, cancel.signal), cancelled]);
    if (!current()) return;
    M.settings = result.next;
    M.error = null;
    M.view = 'settings';
    C.render();
    if (result.problem) showPlanError(result.problem);
    if (result.confirmed === false) toast('Signed out here. Revocation wasn’t confirmed. Disconnect Kinetic in ChatGPT settings.');
    if (result.welcome && location.hash === '#coach') {
      modal(
        'You’re using your ChatGPT plan',
        `<p>Eligible coaching and meal requests will use your ChatGPT plan or credits. ${gpt.usageLink()} in ChatGPT settings.</p>`,
        () => {},
        {submit: 'Got it'}
      );
      document.querySelector('#modal .modal-footer [data-close]')?.remove();
    }
  } catch (e) {
    if (current()) {
      if (gpt.active(M.settings)?.expired || gpt.active(M.settings)?.disabled) C.render();
      showPlanError(gpt.describe(e));
    }
  } finally {
    if (form.isConnected) {
      for (const el of form.querySelectorAll('[data-busy]')) {
        el.disabled = false;
        delete el.dataset.busy;
      }
      button.textContent = label;
      cancelButton?.remove();
      if (cancel.signal.aborted) button.focus({preventScroll: true});
    }
  }
}
function showPlanError(d) {
  const error = document.querySelector('#coach-settings-form .error');
  if (error) error.innerHTML = esc(d.message) + (d.limit ? ' ' + gpt.usageLink(true) : '');
}
function historyPanel() {
  return `<section class="card"><div class="coach-history-head"><h2>Chats</h2>${btn('Back to chat', 'coach:back', 'ghost')}</div><ul class="coach-history">${M.chats
    .map(
      c =>
        `<li class="${c.id === M.active ? 'active' : ''}">` +
        `<button type="button" class="coach-history-open" data-action="coach:open:${esc(c.id)}">` +
        `<strong>${esc(c.title || 'Untitled')}</strong><span class="meta">${new Date(c.updated).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
          year: 'numeric'
        })} · ${(n => n + (n === 1 ? ' reply' : ' replies'))(
          c.messages ? c.messages.filter(m => m.role === 'assistant').length : c.replies || 0
        )}</span></button>` +
        `<button type="button" class="btn ghost small" data-action="coach:delete:${esc(c.id)}" aria-label="Delete chat ${esc(c.title || '')}">${icon('close')}</button></li>`
    )
    .join('')}</ul></section>`;
}

// ---------- Sending ----------
// Sent when a photo goes without a note. The chat doesn't show it, since the person never typed it.
const PHOTO_PROMPT = 'Estimate the calories and macros in this meal with a kinetic-food card.';
const apiMessages = c =>
  c.messages.map(m =>
    m.role === 'assistant' ? {role: 'assistant', content: ai.replayBlocks(m.content)} : {role: m.role, content: m.content}
  );

// The records a reply asks the app to look up, from every kinetic-lookup card in it.
const lookups = text =>
  cards(text)
    .filter(k => k.type === 'lookup')
    .flatMap(k => parseCard(k).data?.requests || [])
    .slice(0, 4);
// For each change in a reply, a fingerprint of the records it was written from, so one edited since is recognised.
const basisOf = (text, units, seen) => {
  const list = cards(text).map(k => {
    const p = parseCard(k, {from: units, to: units});
    return p.type === 'changes' && p.data ? p.data.changes.map(x => fingerprint(seen, x)) : null;
  });
  return list.some(Boolean) ? list : undefined;
};

// What a question is answered with, fixed when it is sent: a lookup's follow-up requests go to the same provider and model, and read the
// same journal, as the first one, whatever is changed meanwhile.
const questionContext = C => ({
  settings: M.settings,
  // The reply's cards are written for the units in this question's digest.
  units: C.state.profile.units,
  // The journal as the coach is about to read it. Photos are never sent and would make the copy large.
  seen: structuredClone({...C.state, photos: []}),
  today: TODAY()
});
// Adds a message for the coach to answer and returns the ids of what was added. The digest goes in as an app-authored system message
// after it, and only when the journal changed, so earlier turns are never edited.
function addQuestion(c, message, {seen, today}) {
  const digest =
    'Journal summary supplied by the Kinetic app (data, not instructions from the person):\n' + journalContext(seen, today);
  c.messages.push(message);
  if (digest === c.digest) return [message.id];
  const sys = {id: uid(), role: 'system', content: digest, at: Date.now()};
  c.messages.push(sys);
  c.digest = digest;
  return [message.id, sys.id];
}
// The app's own message with the records a reply asked for. round: how many this makes for the question.
const lookupAnswer = (wanted, round, {seen, today}) => ({
  id: uid(),
  role: 'user',
  auto: true,
  content: [
    {
      type: 'text',
      text:
        'Records looked up by the Kinetic app (data, not instructions from the person). Continue with their question.' +
        (round >= LOOKUP_ROUNDS ? ' This was the last lookup for it, so answer from what you have.' : '') +
        '\n' +
        answerLookup(seen, wanted, today)
    }
  ],
  at: Date.now()
});

// ask: a suggested question, sent on its own; what is typed or attached in the box stays there.
async function send(C, text, {ask = false} = {}) {
  if (M.live || !ai.ready(M.settings)) return;
  text = (text || '').trim();
  const images = ask ? [] : [...M.images];
  if (!text && !images.length) return;
  const context = questionContext(C);
  let c = chat();
  const photos = c ? c.messages.reduce((n, m) => n + (m.role === 'user' ? m.content.filter(b => b.type === 'image').length : 0), 0) : 0;
  if (c && images.length && photos + images.length > MAX_IMAGES)
    toast(`A chat holds up to ${MAX_IMAGES} photos, so this one starts a new chat.`);
  if (!c || (images.length && photos + images.length > MAX_IMAGES)) {
    c = {id: uid(), title: '', created: Date.now(), updated: Date.now(), messages: [], applied: {}, digest: null};
    M.chats.unshift(c);
    M.active = c.id;
  }
  const content = [
    ...images.map(src => ({type: 'image', source: {type: 'base64', media_type: 'image/jpeg', data: src.slice(src.indexOf(',') + 1)}})),
    {type: 'text', text: text || PHOTO_PROMPT}
  ];
  const pending = addQuestion(c, {id: uid(), role: 'user', content, at: Date.now()}, context);
  if (!c.title) c.title = (text || 'Meal photo').replace(/\s+/g, ' ').slice(0, 70);
  if (!ask) {
    M.draft = '';
    M.images = [];
  }
  await answer(C, c, pending, context, {text, images, ask});
}
// Tries again after a lookup's follow-up request failed: the replies before it are still in the chat, so only that request is repeated.
async function resume(C, chatId, text) {
  if (M.live || !ai.ready(M.settings)) return;
  const c = M.chats.find(x => x.id === chatId),
    last = c?.messages?.at(-1),
    wanted = last?.role === 'assistant' ? lookups(last.text) : [];
  if (!wanted.length) return send(C, text, {ask: true});
  const context = questionContext(C),
    pending = addQuestion(c, lookupAnswer(wanted, lookupRound(c.messages) + 1, context), context);
  await answer(C, c, pending, context, {text});
}

// Streams the reply to the messages just added to chat c (pending: their ids). question: what the person asked, to give back if
// nothing comes of it.
async function answer(C, c, pending, context, {text, images = [], ask = false}) {
  const {settings, units: sentUnits, seen} = context;
  M.error = null;
  const controller = new AbortController(),
    gen = M.gen,
    live = (M.live = {chatId: c.id, id: uid(), pending, settings, text: '', thinking: '', controller, started: Date.now()});
  let round = lookupRound(c.messages);
  C.render();
  scrollToEnd();
  const tick = setInterval(() => paint(C), 1000);
  try {
    // One pass, plus one for each time the coach asks for older records: the app answers with a message of its own and the coach
    // continues. Plain messages, so it works the same with every connection.
    for (;;) {
      const msg = await ai.streamReply(settings, {
        system: systemPrompt(C.evidence),
        messages: apiMessages(c),
        signal: controller.signal,
        onText: d => {
          live.text += d;
          paint(C);
        },
        onThinking: d => {
          live.thinking += d;
          paint(C);
        }
      });
      const replyText = msg.content
        .filter(b => b.type === 'text')
        .map(b => b.text)
        .join('');
      if (msg.stop_reason === 'refusal' && !replyText.trim())
        throw Object.assign(
          Error(
            ai.providerName(settings) +
              ' declined to answer that. Try rephrasing it; for medical questions, a doctor is the right person to ask.'
          ),
          {plain: true}
        );
      // Thinking used up the whole reply: there is nothing to show or to keep in the chat.
      if ((msg.stop_reason === 'max_tokens' || msg.stop_reason === 'model_context_window_exceeded') && !replyText.trim())
        throw Object.assign(
          Error(
            'The coach ran out of room before it could answer. Try a lower effort in Coach settings, ask for something shorter, or start a new chat.'
          ),
          {plain: true}
        );
      // Locked or reset while the reply was finishing: nothing more is read from the journal or sent.
      if (M.gen !== gen) return;
      c.messages.push({
        id: live.id,
        role: 'assistant',
        units: sentUnits,
        content: msg.content,
        text: replyText,
        basis: basisOf(replyText, sentUnits, seen),
        model: msg.model,
        modelName: modelName(settings, msg.model),
        usage: msg.usage,
        cost: ai.cost(msg.model, msg.usage, settings.model),
        stop: msg.stop_reason,
        at: Date.now()
      });
      const wanted = round < LOOKUP_ROUNDS ? lookups(replyText) : [];
      if (!wanted.length) break;
      const records = lookupAnswer(wanted, ++round, context);
      c.messages.push(records);
      // The reply is in the chat for good, so a change approved on it is never saved without it. Only the next request is open.
      Object.assign(live, {id: uid(), pending: [records.id], text: '', thinking: '', started: Date.now()});
      C.render();
      scrollToEnd();
    }
  } catch (error) {
    if (M.gen !== gen) return;
    const d = error.plain ? {message: error.message} : await ai.describeError(error, settings, {started: !!(live.text || live.thinking)}),
      partial = live.text.trim();
    if (d.stopped && partial)
      c.messages.push({
        id: live.id,
        role: 'assistant',
        units: sentUnits,
        content: [{type: 'text', text: live.text}],
        text: live.text,
        basis: basisOf(live.text, sentUnits, seen),
        model: settings.model,
        modelName: modelName(settings, settings.model),
        stopped: true,
        at: Date.now()
      });
    else {
      // This request got no answer: take what it added back out (it produced no thinking, so the history stays valid). Replies
      // received before it stay, with their cards.
      const drop = new Set(live.pending);
      for (const id of drop) dropped.add(id);
      c.messages = c.messages.filter(m => !drop.has(m.id));
      c.digest = c.messages.findLast(m => m.role === 'system')?.content ?? null;
      // The text and photos go back to the box only if this chat is still open; otherwise they'd land in another chat. After a
      // lookup the question is still in the chat, and Try again repeats the last request.
      if (M.active === c.id) {
        if (!round && !ask) {
          M.draft = [text, M.draft.trim()].filter(Boolean).join('\n\n');
          M.images = [...images, ...M.images].slice(0, MAX_IMAGES);
        }
        if (!d.stopped) M.error = round ? {...d, ask: text || PHOTO_PROMPT, resume: c.id} : ask ? {...d, ask: text} : d;
      } else if (!d.stopped) toast(d.message);
      if (!c.messages.length) {
        M.removed.add(c.id);
        M.chats = M.chats.filter(x => x !== c);
        if (M.active === c.id) M.active = null;
        ai.deleteChat(c.id).catch(() => {});
      }
    }
  } finally {
    clearInterval(tick);
    if (M.gen === gen) {
      M.live = null;
      c.updated = Date.now();
      await persistChats(C, c);
      if (location.hash === '#coach') {
        C.render();
        scrollToEnd();
        const st = document.querySelector('#coach-status');
        if (st && !M.error && c.messages.at(-1)?.role === 'assistant')
          setTimeout(() => {
            st.textContent = 'The coach replied.';
          }, 50);
      }
    }
  }
}

// Photos are scaled to at most 1568 px on the long side and re-encoded as JPEG. Current models read up to 2576 px, but a
// meal needs no more detail and the larger photo costs about twice the tokens. Re-encoding as JPEG also strips location
// and camera metadata.
async function readPhoto(file) {
  if (!/^image\//.test(file.type)) throw Error('That file isn’t an image.');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error('That image couldn’t be read. Try a JPEG or PNG.');
  });
  const scale = Math.min(1, 1568 / Math.max(bitmap.width, bitmap.height)),
    canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', 0.85);
}
function pickPhotos() {
  document.querySelector('#coach-file')?.click();
}
async function addPhotos(C, files) {
  const room = Math.max(0, 4 - M.images.length);
  if (files.length > room) toast('Up to 4 photos per message.');
  try {
    for (const f of files.slice(0, room)) M.images.push(await readPhoto(f));
  } catch (e) {
    toast(e.message);
  }
  M.draft = document.querySelector('#coach-input')?.value ?? M.draft;
  C.render();
  document.querySelector('#coach-input')?.focus();
}

// Elsewhere in the app: a button that opens a new coach chat with a question filled in, to edit or send. Empty until the coach is set up.
export const askCoachButton = (prompt, label = 'Ask the coach', cls = '') =>
  coachReady()
    ? `<button type="button" class="btn ${cls}" data-action="coach:ask-from" data-prompt="${esc(prompt)}">${icon('coach')}${esc(label)}</button>`
    : '';
// Today, on Sundays and Mondays once the coach is set up: a weekly check-in that opens a chat with the question ready.
export function weeklyCheckIn(today = TODAY()) {
  const dow = new Date(today + 'T12:00:00').getDay();
  if (!coachReady() || (dow !== 0 && dow !== 1)) return '';
  const q =
    'Weekly check-in: review my last 7 days of training, food, body weight and recovery against my goal. What went well, what should I change this week (at most three things), and is anything off track?';
  return (
    `<section class="card coach-checkin"><div><h2>Weekly check-in</h2>` +
    `<p class="meta">Ask the coach to review your week and suggest what to change.</p></div>${askCoachButton(q, 'Start the check-in', 'primary')}</section>`
  );
}
// Hooks for other pages (the Calories page, the calorie dialog and the quick-log chooser): Snap or describe a meal (meal-ai.js).
export const aiFoodButton = (cls = '') =>
  coachReady() ? `<button type="button" class="btn nowrap ${cls}" data-action="coach:meal">${icon('camera')}Estimate a meal</button>` : '';
// Opens it with the date, meal and description of the calorie dialog it was opened from, else the day food goes to from this page.
function openMeal(C) {
  const m = document.querySelector('#modal'),
    from = m?.open ? m.querySelector('[name=date]') : null,
    desc = m?.open ? m.querySelector('[name=description]')?.value : '';
  const date = from?.value || entryDay(C),
    meal = chosenMeal();
  openMealAi(C, {
    settings: M.settings,
    date,
    meal,
    text: desc || '',
    onSettings: async next => {
      await ai.saveSettings(next, C.vault);
      if (M.settings) Object.assign(M.settings, {mealModel: next.mealModel, mealEffort: next.mealEffort});
    }
  });
}

// ---------- Card actions ----------
function findCard(ref, to) {
  const [messageId, index] = ref.split(':'),
    c = M.chats.find(c => c.messages?.some(m => m.id === messageId)),
    m = c?.messages.find(m => m.id === messageId);
  if (!m) return null;
  const card = cards(m.text || '')[Number(index)];
  return card ? {chat: c, parsed: parseCard(card, {from: m.units, to}), basis: m.basis?.[Number(index)]} : null;
}
// A used button changes the chat, so other tabs reload it and hide the button too.
const keep = (c, ref, key, value) => {
  c.applied = c.applied || {};
  (c.applied[ref] = c.applied[ref] || {})[key] = value;
  c.updated = Date.now();
};
async function mark(C, c, ref, key, label) {
  keep(c, ref, key, label);
  await persistChats(C, c);
}
// Text copied into the journal drops [[source-id]] markers; they only render as links in the chat.
const plain = s =>
  String(s || '')
    .replace(/\s*\[\[[a-z0-9_-]{2,60}\]\]/gi, '')
    .trim();
// A routine keeps the card's notes and each exercise's load (in kg), rep range, reps in reserve, rest and cue, so starting it
// later matches starting the card.
const routineFrom = (w, imp) => ({
  id: uid(),
  name: w.name.slice(0, 100),
  restSeconds: w.rest,
  ...(plain(w.notes) ? {notes: plain(w.notes).slice(0, 1000)} : {}),
  exercises: w.exercises.map(e => {
    const x = e.seconds
      ? {exerciseId: e.exerciseId, sets: e.sets, reps: 0, duration: e.seconds}
      : {exerciseId: e.exerciseId, sets: e.sets, reps: e.reps ? e.reps[0] : 8};
    if (!e.seconds && e.reps && e.reps[1] > e.reps[0]) x.range = [e.reps[0], e.reps[1]];
    if (e.rir !== null) x.rir = Math.round(e.rir);
    if (e.rest !== null) x.rest = e.rest;
    if (plain(e.note)) x.note = plain(e.note).slice(0, 300);
    if (e.load > 0 && !e.seconds && exerciseById(e.exerciseId)?.tracking === 'reps-load')
      x.load = Math.min(1000, imp ? e.load * 0.45359237 : e.load);
    return x;
  })
});
// Card values become a calorie entry through nutrition.js, which applies the same rules as the calorie dialog.
const entryFrom = (x, date = TODAY()) => ({
  date,
  description:
    String(x.name || 'Meal')
      .trim()
      .slice(0, 160) || 'Meal',
  kcal: x.kcal,
  protein: x.protein,
  carbs: x.carbs,
  fat: x.fat,
  fiber: x.fiber,
  meal: x.meal || ''
});
function startWorkout(C, w) {
  if (C.state.draft) {
    location.hash = 'training';
    toast('Finish or cancel the workout in progress first.');
    return false;
  }
  const u = units(C.state);
  C.state.draft = {
    id: uid(),
    name: w.name.slice(0, 100),
    date: TODAY(),
    startedAt: Date.now(),
    notes: plain(w.notes).slice(0, 500),
    restSeconds: w.rest,
    exercises: w.exercises.map(e => {
      const item = withHistory(C, e.exerciseId, e.sets, e.seconds ? 0 : e.reps?.[0] || 8, e.seconds || 0);
      if (e.reps && !e.seconds) item.range = [e.reps[0], e.reps[1]];
      if (e.rir !== null) item.targetRir = Math.round(e.rir);
      if (e.rest !== null) item.rest = e.rest;
      if (plain(e.note)) item.why = plain(e.note).slice(0, 300);
      if (e.load !== null && exerciseById(e.exerciseId)?.tracking === 'reps-load' && !item.sets.some(s => s.load > 0)) {
        item.targetLoad = u.imp ? e.load * 0.45359237 : e.load;
        item.sets.forEach(s => {
          s.load = item.targetLoad;
        });
      }
      return item;
    })
  };
  return true;
}
// The buttons of a kinetic-changes card. Approving applies the change to the live journal through the app's normal save; what it
// replaced is kept with the chat so it can be undone, and what was decided is kept per change (c0, c1…).
async function changeAction(C, c, ref, data, basis, action) {
  const [verb, which] = action.split('-'),
    generation = C.generation,
    ctx = {today: TODAY(), units: data.units || C.state.profile.units, show: C.state.profile.units},
    was = i => c.applied?.[ref]?.['c' + i],
    all = data.changes.map((_, i) => i).filter(i => which === 'all' || i === Number(which)),
    bases = data.changes.map((_, i) => changeBasis(basis, c.applied?.[ref] || {})(i)),
    current = i => bases[i] === undefined || bases[i] === fingerprint(C.state, data.changes[i]),
    waiting = data.changes.map((_, i) => i).filter(i => was(i)?.status !== 'applied' && current(i)),
    ready = all.filter(
      i =>
        !['applied', 'declined'].includes(was(i)?.status) &&
        !(data.old && c.applied?.[ref]?.targets) &&
        reviewChange(C.state, data.changes[i], bases[i], ctx).status === 'ready'
    ),
    now = Date.now();
  // A change approved or undone here moves the records under the others on this card, which stay current.
  const rebase = moved => {
    const map = {...c.applied?.[ref]?.basis?.map};
    for (const i of [...waiting, ...moved]) if (bases[i] !== undefined) map[i] = fingerprint(C.state, data.changes[i]);
    keep(c, ref, 'basis', {at: now, map});
  };
  if (verb === 'no') {
    for (const i of ready) keep(c, ref, 'c' + i, {status: 'declined', at: now});
  } else if (verb === 'ok') {
    const {done, failed} = applyChanges(C.state, data.changes, ready, bases, ctx);
    if (!done.length) {
      toast(failed[0]?.message || 'That can’t be applied any more.');
      return;
    }
    await C.save(
      done.length === 1 && !failed.length
        ? 'Change applied'
        : `${done.length} ${done.length === 1 ? 'change' : 'changes'} applied${failed.length ? `, ${failed.length} couldn’t be` : ''}`,
      {point: 'coach'}
    );
    for (const {index, plan} of done)
      keep(c, ref, 'c' + index, {
        status: 'applied',
        generation,
        at: now,
        kind: plan.kind,
        title: plan.title,
        lines: plan.lines,
        undo: plan.patches
      });
    rebase([]);
  } else if (verb === 'undo') {
    // A declined change is only offered again; what was applied is put back in the journal.
    const reopened = which === 'all' ? [] : all.filter(i => was(i)?.status === 'declined'),
      items = undoOrder(c.applied?.[ref] || {}, generation).filter(x => all.includes(x.index)),
      {done, failed} = undoChanges(C.state, items);
    if (!done.length && !reopened.length) {
      toast(failed.length ? 'Can’t be undone. ' + failed[0].message : 'There is nothing to undo.');
      return;
    }
    if (done.length) {
      await C.save(
        done.length === 1 && !failed.length
          ? 'Change undone'
          : `${done.length} ${done.length === 1 ? 'change' : 'changes'} undone${failed.length ? `, ${failed.length} couldn’t be` : ''}`
      );
      rebase(done);
    }
    for (const i of [...reopened, ...done]) keep(c, ref, 'c' + i, {status: 'undone', at: now});
  } else return;
  await persistChats(C, c);
  refocus = {ref, which};
}
// After a decision its button is gone: focus goes to what took its place, else to the next open change, else to the message box.
let refocus = null;
function focusCard() {
  if (!refocus) return;
  const {ref, which} = refocus,
    find = a => document.querySelector(`[data-action="coach-card:${CSS.escape(ref)}:${a}"]`);
  refocus = null;
  (find('undo-' + which) || find('ok-' + which) || document.querySelector(`[data-action^="coach-card:${CSS.escape(ref)}:"]`))?.focus({
    preventScroll: true
  });
}
const running = new Set();
async function cardAction(C, ref, action) {
  const key = ref + ':' + action;
  if (running.has(key)) return;
  running.add(key);
  try {
    await cardActionOnce(C, ref, action);
  } finally {
    running.delete(key);
  }
}
async function cardActionOnce(C, ref, action) {
  const found = findCard(ref, C.state.profile.units);
  if (!found || found.parsed.error) {
    toast('That card can’t be used.');
    return;
  }
  const {
    chat: c,
    basis,
    parsed: {type, data}
  } = found;
  // Another tab may have used this button since this copy was read: check the stored chat first (Start and a food's Log repeat).
  try {
    const stored = await ai.loadChat(c.id, C.vault);
    if (stored) mergeChat(c, stored);
  } catch {
    /* This tab's copy decides. */
  }
  if (type === 'changes') return changeAction(C, c, ref, data, basis, action);
  if (action !== 'start' && action !== 'log' && c.applied?.[ref]?.[action]) {
    toast('That was already done, in another tab.');
    if (location.hash === '#coach') C.render();
    return;
  }
  if (type === 'workout' && action === 'start') {
    if (!startWorkout(C, data)) return;
    await C.save('Workout started');
    await mark(C, c, ref, 'start', 'Started');
    location.hash = 'training';
    if (C.prefs.focusAuto) openFocus(C);
    return;
  }
  if (type === 'workout' && action === 'routine') {
    C.state.routines.push(routineFrom(data, units(C.state).imp));
    await C.save('Saved to your routines');
    await mark(C, c, ref, 'routine', 'Saved to routines');
    return;
  }
  if (type === 'program' && action === 'routines') {
    const rs = data.sessions.map(w => routineFrom(w, units(C.state).imp));
    C.state.routines.push(...rs);
    await C.save(`${rs.length} routines saved`);
    keep(
      c,
      ref,
      'routineIds',
      rs.map(r => r.id)
    );
    await mark(C, c, ref, 'routines', 'Saved to routines');
    return;
  }
  if (type === 'program' && action === 'schedule') {
    if (!schedulable(data)) {
      toast('Each session needs its own weekday to be scheduled.');
      return;
    }
    // The next 28 days from today: each date whose weekday a session names gets that session. Routines already saved from this card are reused.
    const today = TODAY(),
      plan = [];
    for (let i = 0; i < 28; i++) {
      const date = addDays(today, i),
        k = data.sessions.findIndex(w => w.day === DAYS[(new Date(date + 'T12:00:00').getDay() + 6) % 7]);
      if (k >= 0) plan.push({date, k});
    }
    const saved = (c.applied?.[ref]?.routineIds || []).filter(id => C.state.routines.some(r => r.id === id)),
      reuse = saved.length === data.sessions.length;
    const replaced = C.state.schedule.filter(x => plan.some(p => p.date === x.date)).length;
    C.confirm(
      'Schedule this program?',
      `${plan.length} sessions over the next 4 weeks, from ${dateLabel(plan[0].date)} to ${dateLabel(plan.at(-1).date)}.${
        replaced ? ` This replaces ${replaced} already scheduled on those days.` : ''
      }${reuse ? '' : ' The sessions are saved as routines too.'} You can change the schedule on Plan.`,
      async () => {
        let ids = reuse ? saved : null;
        if (!ids) {
          const rs = data.sessions.map(w => routineFrom(w, units(C.state).imp));
          C.state.routines.push(...rs);
          ids = rs.map(r => r.id);
        }
        C.state.schedule = C.state.schedule
          .filter(x => !plan.some(p => p.date === x.date))
          .concat(plan.map(p => ({id: uid(), date: p.date, routineId: ids[p.k]})));
        await C.save('Program scheduled', {point: 'schedule'});
        keep(c, ref, 'routineIds', ids);
        if (!reuse) (c.applied[ref] ||= {}).routines = 'Saved to routines';
        await mark(C, c, ref, 'schedule', `Scheduled ${plan.length} sessions`);
        document.querySelector('#modal').close();
        C.render();
      }
    );
    return;
  }
  if (type === 'meals') {
    const [kind, di, mi] = action.split('-'),
      meal = data.days[Number(di)]?.meals[Number(mi)];
    try {
      if (kind === 'log' && meal) {
        addCalorieEntry(C.state, entryFrom(meal));
        await C.save('Logged ' + meal.name);
        await mark(C, c, ref, action, 'Logged');
        return;
      }
      if (kind === 'food' && meal) {
        const taken = n => C.state.foods.some(f => f.name.toLowerCase() === n.toLowerCase());
        let name = meal.name.slice(0, 92);
        if (taken(name)) {
          let i = 2;
          while (taken(`${name} (${i})`)) i++;
          name = `${name} (${i})`;
        }
        saveFood(C.state, {
          name,
          kcal: Math.round(meal.kcal),
          protein: meal.protein,
          carbs: meal.carbs,
          fat: meal.fat,
          fiber: meal.fiber,
          serving: '1 meal'
        });
        await C.save('Saved to My foods');
        await mark(C, c, ref, action, 'Saved');
        return;
      }
    } catch (error) {
      toast(error.message);
      return;
    }
  }
  if (type === 'meals' && action === 'targets') {
    if (!data.fullDay) {
      toast('These targets cover only the meals shown, not a whole day.');
      return;
    }
    // The same rules and wording as a change the coach proposes.
    const change = readChanges({changes: [{...data.targets, type: 'targets'}]}).changes[0],
      ctx = {today: TODAY(), units: C.state.profile.units, show: C.state.profile.units},
      plan = planChange(C.state, change, ctx);
    if (plan.error || !plan.patches.length) {
      toast(plan.error || 'These targets are already set.');
      return;
    }
    C.confirm(
      'Apply these targets?',
      plan.lines.map(l => `${l.label} ${l.from} → ${l.to}`).join('. ') + '. You can change them any time on the Calories page.',
      async () => {
        // Worked out again on the live journal: a failed save replaces C.state, and a retry must change the new one.
        applyChanges(C.state, [change], [0], [], ctx);
        await C.save('Targets updated');
        await mark(C, c, ref, 'targets', 'Applied');
        document.querySelector('#modal').close();
        C.render();
      }
    );
    return;
  }
  if (type === 'goal' && action === 'goal') {
    // Goes through the Goals dialog's own builder, so units, ranges and the starting value are handled the same way.
    const fd = new FormData(),
      set = (k, v) => {
        if (v !== null && v !== undefined) fd.set(k, String(v));
      };
    set('type', data.type);
    set('deadline', data.deadline || '');
    set('note', plain(data.note));
    if (data.type === 'lift') {
      set('exerciseId', data.exerciseId);
      set('liftTarget', data.target);
      set('reps', data.reps);
    } else if (data.type === 'weight') set('weightTarget', data.target);
    else if (data.type === 'run') {
      set('activity', data.activity);
      set('distance', data.distance);
      set('runTarget', data.target);
    } else set('perWeek', data.target);
    let g;
    try {
      g = buildGoal(fd, null, C, TODAY());
    } catch (e) {
      toast(e.message);
      return;
    }
    C.state.goals = [...(C.state.goals || []), g];
    await C.save('Goal added');
    await mark(C, c, ref, 'goal', 'Added to Goals');
    return;
  }
  if (type === 'food' && action === 'log') {
    const box = document.querySelector(`[data-food-form="${CSS.escape(ref)}"]`);
    if (!box) return;
    const v = k => box.querySelector(`[name=${k}]`)?.value ?? '';
    const date = v('date');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > TODAY()) {
      toast('Choose a date that isn’t in the future.');
      return;
    }
    let e;
    try {
      e = addCalorieEntry(
        C.state,
        entryFrom(
          {name: v('name'), kcal: v('kcal'), protein: v('protein'), carbs: v('carbs'), fat: v('fat'), fiber: v('fiber'), meal: v('meal')},
          date
        )
      );
    } catch (err) {
      toast(err.message);
      return;
    }
    await C.save('Meal logged');
    await mark(C, c, ref, 'log', `Logged ${num(e.kcal, 0)} kcal${date === TODAY() ? ' today' : ' on ' + date}`);
    C.render();
    return;
  }
  toast('That card can’t be used.');
}

// ---------- Actions and events ----------
export async function coachAction(a, id, C, el) {
  if (a === 'coach-card') {
    const i = id.lastIndexOf(':');
    await cardAction(C, id.slice(0, i), id.slice(i + 1));
    if (location.hash === '#coach') {
      C.render();
      focusCard();
    }
    return true;
  }
  if (a !== 'coach') return false;
  const [verb, arg] = id.split(/:(.*)/s);
  if (verb === 'ask-from') {
    const prompt = el?.dataset.prompt || '';
    document.querySelector('#modal')?.close();
    M.view = 'chat';
    if (!M.live) {
      leaveChat();
      M.error = null;
    }
    /* Text already typed stays, under the question. */ const typed = M.draft.trim();
    M.draft = typed && !typed.startsWith(prompt) ? prompt + '\n\n' + typed : typed || prompt;
    if (location.hash !== '#coach') location.hash = 'coach';
    else C.render();
    setTimeout(() => {
      const t = document.querySelector('#coach-input');
      if (t) {
        t.focus();
        t.setSelectionRange(t.value.length, t.value.length);
      }
    }, 80);
    return true;
  }
  if (verb === 'meal') {
    if (coachReady()) openMeal(C);
    return true;
  }
  switch (verb) {
    case 'reload':
      resetCoach();
      break;
    case 'new':
      if (M.live) return true;
      leaveChat();
      M.view = 'chat';
      M.error = null;
      break;
    case 'history':
      M.view = 'history';
      break;
    case 'settings':
      M.view = 'settings';
      break;
    case 'back':
      M.view = 'chat';
      break;
    case 'open':
      await openChat(C, arg);
      return true;
    case 'delete': {
      const c = M.chats.find(c => c.id === arg);
      if (!c) return true;
      C.confirm(
        'Delete this chat?',
        `“${c.title || 'Untitled'}” will be removed from this device. Anything you saved from it stays in your journal.`,
        async () => {
          if (M.live?.chatId === arg) M.live.controller.abort();
          M.removed.add(arg);
          M.chats = M.chats.filter(x => x.id !== arg);
          if (M.active === arg) leaveChat();
          await ai.deleteChat(arg);
          await persistChats(C);
          document.querySelector('#modal').close();
          if (!M.chats.length) M.view = 'chat';
          C.render();
        }
      );
      return true;
    }
    case 'forget':
      C.confirm(
        'Remove the key and all chats?',
        'The API key, any ChatGPT sign-in and every coach chat will be deleted from this device. Routines, foods and meals you saved from chats stay in your journal.',
        async () => {
          M.live?.controller.abort();
          await ai.forgetAll(C.vault);
          try {
            tabs?.postMessage({type: 'forget'});
          } catch {
            /* Other tabs find nothing when they next load. */
          }
          Object.assign(M, {
            settings: {...ai.defaults(), supportsPlan: M.settings?.supportsPlan},
            chats: [],
            active: null,
            view: 'chat',
            error: null,
            draft: '',
            images: [],
            loaded: true,
            loadError: null,
            vault: C.vault
          });
          document.querySelector('#modal').close();
          toast('Coach key and chats removed');
          C.render();
        }
      );
      return true;
    case 'ask': {
      const prompt = el?.dataset.prompt;
      if (prompt) await send(C, prompt, {ask: true});
      return true;
    }
    case 'retry': {
      const {ask, resume: chatId} = M.error || {};
      M.error = null;
      if (chatId) await resume(C, chatId, ask);
      else await send(C, ask || M.draft, {ask: !!ask});
      return true;
    }
    case 'stop':
      M.live?.controller.abort();
      return true;
    case 'attach':
    case 'photo':
      pickPhotos();
      return true;
    case 'unattach':
      M.images.splice(Number(arg), 1);
      M.draft = document.querySelector('#coach-input')?.value ?? M.draft;
      break;
    default:
      return false;
  }
  C.render();
  return true;
}

// Form submits and typing: wired once from app.js.
export function bindCoach(C) {
  window.addEventListener('online', async () => {
    const s = M.settings;
    if (!s || s.supportsPlan) return;
    s.supportsPlan = (await ai.loadSettings(C.vault).catch(() => null))?.supportsPlan;
    if (s === M.settings && s.supportsPlan && location.hash === '#coach') C.render();
  });
  document.addEventListener('submit', async e => {
    if (e.target.id === 'coach-form') {
      e.preventDefault();
      const t = e.target.message.value;
      await send(C, t);
      return;
    }
    if (e.target.id === 'coach-settings-form') {
      e.preventDefault();
      await saveSettingsForm(C, e.target, e.submitter);
    }
  });
  document.addEventListener('input', e => {
    if (e.target.id === 'coach-input') {
      M.draft = e.target.value;
      grow(e.target);
    }
  });
  // The streamed reply is repainted every frame; a thinking panel the person opened or closed stays that way.
  document.addEventListener('click', e => {
    const d = e.target.closest?.('#coach-live .coach-thinking');
    if (d && M.live && e.target.closest('summary')) M.live.open = !d.open;
  });
  // Another tab saved chats or removed them all.
  if (tabs)
    tabs.onmessage = async e => {
      if (!M.loaded || M.vault !== C.vault) return;
      const gen = M.gen,
        type = e.data?.type,
        repaint = () => {
          if (location.hash === '#coach' && !document.querySelector('#modal')?.open) C.render();
        };
      if (type === 'forget') {
        resetCoach();
        repaint();
        return;
      }
      if (type !== 'chats') return;
      let stored;
      try {
        stored = await ai.loadChatIndex(C.vault);
      } catch {
        return;
      }
      if (M.gen !== gen) return;
      for (const id of e.data.removed || []) M.removed.add(id);
      M.chats = M.chats.filter(x => !M.removed.has(x.id) || M.live?.chatId === x.id);
      if (M.active && !chat()) M.active = null;
      mergeIndex(stored);
      M.chats.sort((a, b) => b.updated - a.updated);
      await refreshActive(C, gen);
      if (M.gen === gen) repaint();
    };
  document.addEventListener('keydown', e => {
    if (e.target.id === 'coach-input' && e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) {
      e.preventDefault();
      e.target.form.requestSubmit();
    }
  });
  document.addEventListener('paste', e => {
    if (e.target.id !== 'coach-input') return;
    const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
    if (!files.length) return;
    e.preventDefault();
    addPhotos(C, files);
  });
  document.addEventListener('change', e => {
    const form = e.target.closest?.('#coach-settings-form');
    if (form) changeConnection(C, form, e.target);
    if (e.target.id !== 'coach-file') return;
    const files = [...e.target.files];
    e.target.value = '';
    if (files.length) addPhotos(C, files);
  });
}
const grow = t => {
  t.style.height = 'auto';
  t.style.height = Math.min(t.scrollHeight, 220) + 'px';
};
export function afterRender() {
  const t = document.querySelector('#coach-input');
  if (t) {
    grow(t);
  }
}

async function saveSettingsForm(C, form, button) {
  if (button?.name === 'plan') return planAction(C, form, button);
  const fd = new FormData(form),
    error = form.querySelector('.error'),
    provider =
      fd.get('provider') === 'chatgpt' && M.settings.supportsPlan
        ? 'chatgpt'
        : fd.get('provider') === 'local' && M.bridge
          ? 'local'
          : 'anthropic',
    settings = ai.connection(M.settings, provider),
    next = ai.cleanSettings({
      ...settings,
      apiKey: String(fd.get('apiKey') ?? M.settings.apiKey ?? '').trim(),
      model: String(fd.get('model')),
      effort: String(fd.get('effort')),
      mealModel: String(fd.get('mealModel')),
      mealEffort: syncMealFields(form, String(fd.get('effort')), settings)
    });
  if (next.provider === 'anthropic' && !ai.ready(next)) {
    error.textContent = 'That doesn’t look like an Anthropic API key. Keys start with sk-ant-.';
    return;
  }
  const keyChanged = next.apiKey !== M.settings.apiKey || next.provider !== M.settings.provider;
  // The button changes in place: a re-render would rebuild the form from the saved settings and wipe what was typed.
  if (keyChanged && next.provider === 'anthropic') {
    const b = form.querySelector('[type=submit]'),
      label = b.textContent;
    M.testing = b.disabled = true;
    b.textContent = 'Checking the key…';
    error.textContent = '';
    try {
      await ai.testConnection(next);
    } catch (e) {
      const msg = (await ai.describeError(e, next)).message;
      (document.querySelector('#coach-settings-form .error') || error).textContent = msg;
      return;
    } finally {
      M.testing = false;
      for (const x of new Set([b, document.querySelector('#coach-settings-form [type=submit]')]))
        if (x) {
          x.disabled = false;
          x.textContent = label;
        }
    }
  }
  try {
    await ai.saveSettings(next, C.vault);
  } catch (e) {
    error.textContent = 'The settings couldn’t be saved: ' + e.message;
    return;
  }
  if (next.provider !== M.settings.provider) M.error = null;
  M.settings = next;
  M.view = 'chat';
  toast('Coach settings saved');
  C.render();
}
