// Focus mode: a full-screen, one-set-at-a-time view of the unfinished workout.
// It edits the same draft as the Training page, so leaving it loses nothing.
import {exerciseById} from './data.js';
import {loadStep, plates, rangeText} from './programs.js';
import {validateDraft} from './validation.js';
import {newSet, trainingAction, needsWeight, noWeightOk, cancelButton, restFor} from './training.js';
import {assisted, liveRecord, describeRecord} from './records.js';
import {workSets} from './science.js';
import {addWarmups, canWarmUp} from './warmup.js';
import {dateLabel, esc, icon, modal, num, toast} from './ui.js';
import {figure, exerciseLoad} from './figure.js';

let el = null,
  C = null,
  at = 0,
  mode = 'set',
  justDone = null,
  ticker = null,
  busy = false,
  live = null,
  want = null,
  restSaid = true,
  inerted = [];
const draft = () => C?.state?.draft;
const nextOpen = item => item.sets.findIndex(s => !s.done);
const firstOpenItem = () => {
  const d = draft(),
    i = d.exercises.findIndex(e => nextOpen(e) >= 0);
  return i < 0 ? null : i;
};
// The exercise for the next set after one of exercise `from`. Exercises with the same superset or circuit label take turns, a set
// each; otherwise it's this exercise until its sets are done, then the first with sets left. null when every set is done.
const label = item =>
  String(item?.superset || '')
    .trim()
    .toLowerCase();
function following(from) {
  const list = draft().exercises,
    cur = list[from],
    g = label(cur);
  if (g)
    for (let k = 1; k <= list.length; k++) {
      const j = (from + k) % list.length;
      if (label(list[j]) === g && nextOpen(list[j]) >= 0) return j;
    }
  return cur && nextOpen(cur) >= 0 ? from : firstOpenItem();
}
const range = item => (item.range ? rangeText(item.range) : item.targetReps);
const clock = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
const shown = kg => (Number.isFinite(kg) ? Number(Number(C.displayLoad(kg)).toFixed(2)) : '');
const unitStep = e => Number(Number(C.displayLoad(loadStep(e, C.state.profile.units))).toFixed(2));

export const focusOpen = () => !!el;
export function openFocus(context) {
  C = context;
  if (!draft()) return;
  if (el) closeFocus(false);
  at = firstOpenItem() ?? 0;
  mode = 'set';
  justDone = null;
  el = document.createElement('div');
  el.className = 'focus';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Focus mode');
  el.tabIndex = -1;
  document.body.append(el);
  document.body.classList.add('focus-open');
  // Everything else on the page is inert, the skip link included, so Tab stays in focus mode. The dialog and the toast stay live:
  // focus mode opens dialogs (Swap, How to) and a toast can carry Undo. Only what this set inert is restored on close.
  inerted = [...document.body.children].filter(n => n !== el && n.id !== 'modal' && n.id !== 'toast' && n.tagName !== 'SCRIPT' && !n.inert);
  for (const n of inerted) n.inert = true;
  // A live region that outlives repaints (paint swaps every other child), for rest start and end.
  live = document.createElement('div');
  live.className = 'sr-only';
  live.style.width = '1px';
  live.setAttribute('aria-live', 'polite');
  live.dataset.focusLive = '';
  restSaid = true;
  el.addEventListener('click', onClick);
  el.addEventListener('change', onChange);
  el.addEventListener('keydown', onKey);
  document.addEventListener('keydown', onDocKey);
  ticker = setInterval(tick, 250);
  paint();
}
export function closeFocus(render = true) {
  if (!el) return;
  clearInterval(ticker);
  document.removeEventListener('keydown', onDocKey);
  el.remove();
  el = null;
  live = null;
  want = null;
  busy = false;
  document.body.classList.remove('focus-open');
  for (const n of inerted) n.inert = false;
  inerted = [];
  if (render && C?.state) {
    C.render();
    /* Keyboard focus returns to the button that opens focus mode. */ document.querySelector('[data-action="focus-open"]')?.focus();
  }
}
// Called after every app render so a swap, an added exercise or a deleted workout shows up here too.
export function refreshFocus() {
  if (!el) return;
  if (!draft()) {
    closeFocus(false);
    return;
  }
  at = Math.min(at, Math.max(0, draft().exercises.length - 1));
  if (mode === 'set' && draft().exercises.length && nextOpen(draft().exercises[at]) < 0) at = firstOpenItem() ?? at;
  paint();
}

// Clearing first lets the same words be announced twice in a row.
function say(text) {
  if (!live) return;
  live.textContent = '';
  setTimeout(() => {
    if (live) live.textContent = text;
  }, 50);
}
// Replaces the view but keeps the live region.
function show(html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  el.replaceChildren(live, t.content);
}
// A selector for the control that has focus, so a repaint can put focus back on its new copy (a RIR chip, the bar weight).
const selectorFor = n => {
  if (n.matches('.focus-num')) return '.focus-num[data-key="' + CSS.escape(n.dataset.key) + '"]';
  const a = ['f', 'key', 'by', 'rir', 'action']
    .filter(k => n.dataset[k] !== undefined)
    .map(k => '[data-' + k + '="' + CSS.escape(n.dataset[k]) + '"]')
    .join('');
  return a || null;
};
// A control focus can actually land on: not disabled (Skip on the last exercise, Previous on the first), shown, not inert.
const usable = n =>
  !!n &&
  n.isConnected &&
  !n.disabled &&
  !n.closest('[inert]') &&
  n.getClientRects().length > 0 &&
  getComputedStyle(n).visibility !== 'hidden';
// Puts focus on the wanted control's new copy, else the main button, else the next control in order, else the dialog itself,
// checking each time that focus really moved: focusing a disabled button leaves it on the body, where keys reach nothing.
function settle(selector) {
  const list = [selector && el.querySelector(selector), el.querySelector('.focus-done'), ...tabbable()];
  for (const n of list)
    if (usable(n)) {
      n.focus({preventScroll: true});
      if (document.activeElement === n) return;
    }
  el.focus({preventScroll: true});
}
const tabbable = () =>
  [
    ...el.querySelectorAll('button,input,select,textarea,a[href],[tabindex]:not([tabindex="-1"])'),
    ...document.querySelectorAll('#toast.show button')
  ].filter(usable);
function plateLine(e, kg) {
  if (!e.equipment.includes('barbell') || !(kg > 0)) return '';
  const units = C.state.profile.units,
    bar = C.prefs.bar?.[units] ?? (units === 'imperial' ? 45 : 20),
    p = plates(kg, units, bar),
    u = C.loadUnit();
  return `<button type="button" class="focus-plates" data-f="bar" title="Change bar weight">${
    p
      ? (p.perSide.length ? 'Plates on each end of the bar: ' + p.perSide.join(' + ') + ' ' + u : 'Just the empty bar') +
        (p.remainder ? ' · ' + num(Math.abs(p.remainder), 2) + ' ' + u + ' short of an exact match' : '')
      : 'Lighter than the bar'
  } · ${bar} ${u} bar (tap to change)</button>`;
}
function dial(key, label, value, step, unit) {
  return (
    `<div class="focus-dial"><span class="focus-label">${label}</span><div class="focus-stepper">` +
    `<button type="button" data-f="step" data-key="${key}" data-by="${-step}" aria-label="Lower ${label.toLowerCase()}">−</button>` +
    `<input class="focus-num" data-key="${key}" type="number" inputmode="decimal" min="0" step="any" value="${esc(String(value ?? ''))}" aria-label="${label}">` +
    `<button type="button" data-f="step" data-key="${key}" data-by="${step}" aria-label="Raise ${label.toLowerCase()}">+</button></div>` +
    `<span class="focus-unit">${unit}</span></div>`
  );
}
// The countdown. With no rest running there is nothing to count or extend, so the ring and +30 s are left out.
function ring() {
  if (C.restEnd === null) return '';
  const left = Math.max(0, Math.ceil((C.restEnd - Date.now()) / 1000)),
    item = draft().exercises[justDone?.item ?? at],
    total = restFor(draft(), item, item?.sets[justDone?.set]) || 120,
    r = 54,
    c = 2 * Math.PI * r,
    frac = Math.min(1, left / total);
  return (
    `<div class="focus-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="${r}" class="track"/>` +
    `<circle cx="60" cy="60" r="${r}" class="fill" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - frac)}" transform="rotate(-90 60 60)"/></svg>` +
    `<div class="focus-ring-text" role="timer"><strong data-rest>${clock(left)}</strong>` +
    `<small>${left ? 'Rest' : 'Go'}</small></div></div>`
  );
}
function upNext() {
  const d = draft(),
    i = following(justDone?.item ?? at);
  if (i === null) return 'That was the last set.';
  // Numbered like the set screen: warm-ups apart, working sets counted on their own.
  const item = d.exercises[i],
    k = nextOpen(item),
    s = item.sets[k],
    e = exerciseById(item.exerciseId),
    load = Number.isFinite(s.load) && s.load > 0 ? ' · ' + num(C.displayLoad(s.load), 1) + ' ' + C.loadUnit() : '';
  return (
    'Next: ' +
    e.name +
    ' · ' +
    (s.warmup
      ? 'warm-up set'
      : 'set ' + (k + 1 - item.sets.slice(0, k).filter(x => x.warmup).length) + ' of ' + item.sets.filter(x => !x.warmup).length) +
    load
  );
}
// Read history only when requested. The set editor and its running timer stay mounted behind the dialog.
function showHistory(item) {
  const id = item.exerciseId,
    sessions = C.state.sessions
      .filter(s => s.id !== draft().editingId && s.exercises.some(e => e.exerciseId === id && workSets(e).length))
      .sort((a, b) => b.date.localeCompare(a.date) || (b.startedAt || 0) - (a.startedAt || 0))
      .slice(0, 5);
  const line = s => {
    const weight = Number.isFinite(s.load) ? num(C.displayLoad(s.load), 2) + ' ' + C.loadUnit() + (assisted(id) ? ' assistance' : '') : '',
      reps = s.reps ? num(s.reps) + (s.reps === 1 ? ' rep' : ' reps') : '',
      values = [[weight, reps].filter(Boolean).join(' × '), s.duration && num(s.duration) + ' s', s.distance && num(s.distance) + ' m'],
      effort = Number.isFinite(s.rir) ? s.rir + ' RIR' : Number.isFinite(s.rpe) ? 'RPE ' + s.rpe : '';
    return `<li><span>${esc(values.filter(Boolean).join(' · '))}</span><small>${esc(effort)}</small></li>`;
  };
  const body = sessions.map(s => {
    const items = s.exercises.filter(e => e.exerciseId === id && workSets(e).length);
    return `<section class="focus-past"><h3>${dateLabel(s.date)}${s.program?.deload ? ' · Recovery' : ''}</h3>` +
      `<p class="meta">${esc(s.name)}</p><ol>${items.flatMap(workSets).map(line).join('')}</ol>` +
      items.filter(e => e.notes).map(e => `<p class="meta">${esc(e.notes)}</p>`).join('') + '</section>';
  }).join('');
  const d = modal(
    exerciseById(id).name,
    body ? '<p class="meta">Recent working sets, newest session first.</p>' + body : '<p>No working sets logged for this exercise yet.</p>',
    () => {},
    {submit: 'Back to workout', focus: '#modal-title'}
  );
  d.querySelector('.modal-footer [data-close]').remove();
}
function paint() {
  const d = draft();
  if (!d || !el) return;
  const a = document.activeElement;
  if (a && a !== el && el.contains(a)) want = selectorFor(a) || want;
  // Focus stays on the control that was pressed when the new view has it (a RIR chip, the bar weight); otherwise it goes to the main button.
  queueMicrotask(() => {
    if (el && !document.querySelector('#modal').open && !el.contains(document.activeElement)) settle(want);
    want = null;
  });
  const total = d.exercises.reduce((n, e) => n + e.sets.length, 0),
    done = d.exercises.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0);
  // Cancel workout is in the header, so every state has it, on screen without scrolling and far from the main button.
  const head =
    `<header class="focus-head"><button type="button" class="btn small" data-f="close">List</button><div class="focus-progress">` +
    `<div class="progress"><span style="width:${total ? (done / total) * 100 : 0}%"></span></div></div>` +
    (d.exercises.length ? `<button type="button" class="btn small" data-f="history" aria-haspopup="dialog">${icon('time')}History</button>` : '') + '</header>' +
    `<div class="focus-sub"><small>${done} of ${total} sets<span data-elapsed class="after-dot"></span></small>${cancelButton(d, 'ghost small')}</div>`;
  if (!d.exercises.length) {
    show(
      head +
        `<div class="focus-body"><h1>No exercises yet</h1><button type="button" class="btn primary focus-done" data-action="pick-exercise">Add exercise</button></div>`
    );
    return;
  }
  if (mode === 'rest' && justDone) {
    const item = d.exercises[justDone.item],
      set = item?.sets[justDone.set],
      finished = firstOpenItem() === null;
    const rec = set ? liveRecord(C.state, item, set) : null;
    show(
      head +
        (`<div class="focus-body">${
          rec
            ? `<div class="eyebrow focus-record-badge">${icon('trophy')}New record</div><p class="focus-record">${esc(describeRecord({...rec, set}, C))}</p>`
            : '<div class="eyebrow">Set done</div>'
        }${ring()}<div class="focus-rir">` +
          `<span class="focus-label" id="focus-rir-label">How many more could you have done?</span>` +
          `<div class="focus-chips" role="group" aria-labelledby="focus-rir-label">${[0, 1, 2, 3, 4]
            .map(
              n =>
                `<button type="button" data-f="rir" data-rir="${n}" class="${set?.rir === n ? 'on' : ''}" aria-pressed="${set?.rir === n}" aria-label="${
                  n === 4 ? '4 or more reps' : n === 1 ? '1 rep' : n + ' reps'
                } in reserve">${n === 4 ? '4+' : n}</button>`
            )
            .join('')}</div></div>` +
          `<p class="focus-why">${esc(upNext())}</p>` +
          `<button type="button" class="btn primary focus-done" data-f="${finished ? 'finish' : 'next'}">${finished ? 'Finish workout' : 'Start next set'}</button>` +
          `<div class="button-group focus-rest-actions">${
            C.restEnd === null ? '' : '<button type="button" class="btn small" data-action="timer-add:30">+30 s</button>'
          }<button type="button" class="btn small" data-f="undo">Undo set</button></div></div>`)
    );
    return;
  }
  const item = d.exercises[at],
    e = exerciseById(item.exerciseId),
    open = nextOpen(item),
    timed = e.tracking !== 'reps-load';
  if (open < 0) {
    const all = firstOpenItem() === null;
    show(
      head +
        (`<div class="focus-body"><div class="eyebrow">Exercise ${at + 1} of ${d.exercises.length}</div><h1>${esc(e.name)}</h1>` +
          `<p class="focus-why">All ${item.sets.length} sets done.</p>` +
          `<button type="button" class="btn primary focus-done" data-f="${all ? 'finish' : 'jump'}">${all ? 'Finish workout' : 'Next exercise'}</button>` +
          `<div class="button-group focus-rest-actions">` +
          `<button type="button" class="btn small" data-f="add-set">Add a set</button></div></div>${foot(d)}`)
    );
    return;
  }
  const set = item.sets[open],
    target = set.warmup
      ? 'Warm-up · ' + (set.reps || '') + ' easy reps, nowhere near failure'
      : timed
        ? 'Target ' + (item.targetDuration || 30) + ' seconds'
        : 'Target ' +
          range(item) +
          ' reps' +
          (item.targetRir !== null && item.targetRir !== undefined ? ' · leave about ' + item.targetRir + ' in reserve' : '');
  show(
    head +
      (`<div class="focus-body"><div class="eyebrow">Exercise ${at + 1} of ${d.exercises.length} · ${
        item.sets[open]?.warmup
          ? 'warm-up set'
          : 'set ' + (open + 1 - item.sets.slice(0, open).filter(s => s.warmup).length) + ' of ' + item.sets.filter(s => !s.warmup).length
      }</div>` +
        `<h1>${esc(e.name)}</h1>${figure(exerciseLoad(e), {size: 'tiny', unit: 'role'})}<p class="focus-target">${esc(target)}</p>${item.why ? `<p class="focus-why">${esc(item.why)}</p>` : ''}<div class="focus-dials">${fields(
          e
        )
          .map(key =>
            ({
              load: () => dial('load', assisted(e.id) ? 'Assistance' : 'Load', shown(set.load), unitStep(e), C.loadUnit()),
              reps: () => dial('reps', 'Reps', set.reps || item.targetReps || '', 1, 'reps'),
              duration: () => dial('duration', 'Seconds', set.duration || item.targetDuration || 30, 5, 's'),
              distance: () => dial('distance', 'Metres', set.distance || '', 10, 'm')
            })[key]()
          )
          .join(
            ''
          )}</div>${timed ? '' : plateLine(e, set.load)}<button type="button" class="btn primary focus-done" data-f="done">${icon('check')}Done</button>${
          open === 0 && canWarmUp(item) && !item.sets.some(s => s.warmup || s.done)
            ? '<button type="button" class="btn small focus-warmup" data-f="warmups">Add warm-up sets</button>'
            : ''
        }</div>${foot(d)}`)
  );
}
// The same numbers as the list view: a carry takes its weight, time and distance, a cardio move its time and distance.
const fields = e =>
  e.tracking === 'reps-load'
    ? ['load', 'reps']
    : e.pattern === 'carry'
      ? ['load', 'duration', 'distance']
      : e.tracking === 'duration-distance'
        ? ['duration', 'distance']
        : ['duration'];
const foot = d =>
  `<footer class="focus-foot"><button type="button" class="btn small" data-f="prev" ${at === 0 ? 'disabled' : ''}>Previous</button>` +
  `<button type="button" class="btn small" data-action="swap-exercise:${d.exercises[at].id}">Swap</button>` +
  `<button type="button" class="btn small" data-action="exercise:${d.exercises[at].exerciseId}">How to</button>` +
  `<button type="button" class="btn small" data-f="skip" ${at >= d.exercises.length - 1 ? 'disabled' : ''}>Skip</button></footer>`;

function readDials(set, e) {
  for (const input of el.querySelectorAll('.focus-num')) {
    const v = input.value === '' ? null : Number(input.value),
      key = input.dataset.key;
    if (v !== null && !(v >= 0)) throw Error('Enter a positive number.');
    set[key] =
      key === 'load'
        ? v === null
          ? null
          : Number.isFinite(set.load) && shown(set.load) === v
            ? set.load
            : C.parseLoad(v)
        : key === 'reps'
          ? v === null
            ? 0
            : Math.round(v)
          : (v ?? 0);
  }
}
async function commit() {
  try {
    validateDraft(draft(), {editing: true});
    await C.persistDraft();
  } catch (err) {
    toast(err.message);
    throw err;
  }
}
async function onClick(event) {
  const b = event.target.closest('[data-f]');
  if (!b || !draft() || busy) return;
  busy = true;
  const d = draft(),
    item = d.exercises[at],
    f = b.dataset.f;
  try {
    if (f === 'close') {
      closeFocus();
      return;
    }
    if (f === 'history') {
      showHistory(item);
      return;
    }
    if (f === 'step') {
      const input = el.querySelector('.focus-num[data-key="' + b.dataset.key + '"]'),
        next = Math.max(0, (Number(input.value) || 0) + Number(b.dataset.by));
      input.value = Number(next.toFixed(2));
      input.dispatchEvent(new Event('change', {bubbles: true}));
      return;
    }
    if (f === 'bar') {
      const units = C.state.profile.units,
        options = units === 'imperial' ? [45, 35, 25, 15] : [20, 15, 10, 7.5],
        current = C.prefs.bar?.[units] ?? options[0];
      C.setPref('bar', {...C.prefs.bar, [units]: options[(options.indexOf(current) + 1) % options.length]});
      paint();
      return;
    }
    if (f === 'done') {
      const e = exerciseById(item.exerciseId),
        i = nextOpen(item),
        set = item.sets[i];
      const before = {...set};
      try {
        readDials(set, e);
        set.done = true;
        validateDraft({...d, exercises: [{...item, sets: [set]}]}, {requireTracking: true});
        validateDraft(d, {editing: true});
      } catch (err) {
        Object.assign(set, before);
        throw err;
      }
      if (needsWeight(e, set) && !noWeightOk.has(set.id)) {
        noWeightOk.add(set.id);
        set.done = false;
        el.querySelector('.focus-warn')?.remove();
        b.insertAdjacentHTML(
          'beforebegin',
          '<p class="focus-warn" role="alert">No weight entered. Add the weight you used, or press Done again to save without it.</p>'
        );
        el.querySelector('.focus-num[data-key="load"]')?.focus();
        return;
      }
      // Remember exactly which blanks we filled. A preset can have the same weight.
      const carried = new Set();
      if (!set.warmup && Number.isFinite(set.load)) {
        for (const later of item.sets.slice(i + 1)) {
          if (later.done || later.load !== null) continue;
          later.load = set.load;
          carried.add(later.id);
        }
      }
      await commit();
      justDone = {item: at, set: i, carried, load: set.load};
      mode = 'rest';
      C.startRest(restFor(d, item, set));
      {
        const left = C.restEnd === null ? 0 : Math.max(0, Math.round((C.restEnd - Date.now()) / 1000));
        restSaid = !left;
        say(left ? 'Set saved. Rest started: ' + clock(left) + '.' : 'Set saved.');
      }
      if (liveRecord(C.state, item, set))
        try {
          navigator.vibrate?.([40, 30, 90]);
        } catch {
          /* Optional. */
        }
      paint();
      return;
    }
    if (f === 'warmups') {
      addWarmups(item, C);
      await commit();
      paint();
      return;
    }
    if (f === 'rir' && justDone) {
      const set = d.exercises[justDone.item].sets[justDone.set],
        n = Number(b.dataset.rir);
      set.rir = set.rir === n ? null : n;
      set.rpe = null;
      await commit();
      paint();
      return;
    }
    if (f === 'undo' && justDone) {
      const sets = d.exercises[justDone.item].sets;
      sets[justDone.set].done = false;
      // Another tab may have changed or completed one of these sets during rest.
      for (const later of sets) {
        if (justDone.carried.has(later.id) && !later.done && later.load === justDone.load) later.load = null;
      }
      await commit();
      /* The rest was for the set just undone. */ C.stopRest();
      at = justDone.item;
      justDone = null;
      mode = 'set';
      paint();
      return;
    }
    if (f === 'next' || f === 'jump') {
      /* Moving on ends the rest. */ C.stopRest();
      at = following(justDone?.item ?? at) ?? at;
      mode = 'set';
      justDone = null;
      paint();
      return;
    }
    if (f === 'prev') {
      C.stopRest();
      at = Math.max(0, at - 1);
      mode = 'set';
      paint();
      return;
    }
    if (f === 'skip') {
      C.stopRest();
      const left = item.sets.filter(s => !s.done).length;
      at = Math.min(d.exercises.length - 1, at + 1);
      mode = 'set';
      paint();
      if (left) toast('Skipped with ' + left + (left === 1 ? ' set' : ' sets') + ' not done');
      return;
    }
    if (f === 'add-set') {
      const last = item.sets.at(-1);
      item.sets.push({...newSet(last?.reps || 0, last?.load ?? null), duration: last?.duration ?? 0, distance: last?.distance ?? 0});
      await commit();
      paint();
      return;
    }
    if (f === 'finish') {
      closeFocus(false);
      await trainingAction('finish-workout', '', C);
      return;
    }
  } catch (err) {
    toast(err.message);
  } finally {
    busy = false;
  }
}
// Typing a number saves it straight to the set, so leaving focus mode keeps it.
async function onChange(event) {
  const input = event.target.closest('.focus-num');
  if (!input || !draft()) return;
  const item = draft().exercises[at],
    i = nextOpen(item);
  if (i < 0) return;
  const before = {...item.sets[i]};
  try {
    readDials(item.sets[i], exerciseById(item.exerciseId));
    item.sets[i].edited = true;
    try {
      await commit();
    } catch (err) {
      Object.assign(item.sets[i], before);
      throw err;
    }
    const html = plateLine(exerciseById(item.exerciseId), item.sets[i].load),
      line = el.querySelector('.focus-plates');
    if (line) line.outerHTML = html;
    else if (html) el.querySelector('.focus-dials')?.insertAdjacentHTML('afterend', html);
  } catch {
    /* The message is already shown. */
  }
}
function onKey(event) {
  if (event.key === 'Enter' && event.target.matches('.focus-num')) {
    event.preventDefault();
    el.querySelector('[data-f="done"]')?.click();
  }
}
// On the document, so Escape closes focus mode and Tab stays in it wherever the focus is: a control, the toast's Undo, or the
// body after a control it was on went away. A dialog opened from focus mode (Swap, How to) handles its own keys.
function onDocKey(event) {
  if (!el || document.querySelector('#modal').open || document.querySelector('.recap')) return;
  if (event.key === 'Escape' && !event.defaultPrevented) {
    event.preventDefault();
    closeFocus();
    return;
  }
  if (event.key !== 'Tab') return;
  const list = tabbable(),
    i = list.indexOf(document.activeElement);
  if (!list.length) return;
  if (i < 0) {
    event.preventDefault();
    (event.shiftKey ? list.at(-1) : list[0]).focus();
    return;
  }
  if (!event.shiftKey && i === list.length - 1) {
    event.preventDefault();
    list[0].focus();
  } else if (event.shiftKey && i === 0) {
    event.preventDefault();
    list.at(-1).focus();
  }
}
function tick() {
  if (!el) return;
  if (!draft()) {
    closeFocus(false);
    return;
  }
  if (mode !== 'rest') return;
  const end = C.restEnd,
    text = el.querySelector('[data-rest]');
  if (!!text !== (end !== null)) {
    paint();
    return;
  }
  if (end !== null && Date.now() >= end && !restSaid) {
    restSaid = true;
    say('Rest over. ' + upNext());
  }
  if (end !== null && Date.now() >= end && firstOpenItem() !== null) {
    at = following(justDone?.item ?? at) ?? at;
    mode = 'set';
    justDone = null;
    paint();
    return;
  }
  if (text) {
    const label = clock(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    if (text.textContent !== label) {
      const body = el.querySelector('.focus-ring');
      if (body) body.outerHTML = ring();
    }
  }
}
