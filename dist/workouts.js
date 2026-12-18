// The next workout (Today and Training), the suggested workout, and starting a suggested session.
import {exerciseById, groupById} from './data.js';
import {FOCI, suggestWorkout} from './suggest.js';
import {itemFromSlot, programNext} from './program-view.js';
import {rangeText as range} from './programs.js';
import {figure, muscleLoad, groupChips} from './figure.js';
import {esc, btn} from './ui.js';
import {TODAY, uid} from './store.js';
import {openFocus} from './focus.js';
import {holdBack, offerSteps, onTraining} from './steps.js';

const current = C => suggestWorkout(C.state, {focus: C.ui.suggestFocus || 'auto', today: TODAY(), shuffle: C.ui.suggestShuffle || 0});
const names = ids => ids.map(id => (groupById(id)?.name || id).toLowerCase()).join(', ');

const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
const size = items =>
  count(items.length, 'exercise') +
  ' · ' +
  count(
    items.reduce((a, i) => a + i.sets, 0),
    'set'
  );
// A session started from Plan can be logged early or renamed. Only its original occurrence is done.
export function pendingSchedule({schedule, sessions}) {
  if (!schedule.length) return [];
  const done = new Set();
  for (const s of sessions) if (s.scheduleId) done.add(s.scheduleId);
  return schedule.filter(x => !done.has(x.id));
}
// Today's scheduled routines that aren't done yet, in the order they were planned.
function scheduledNext(C) {
  const today = TODAY(),
    next = [];
  for (const row of pendingSchedule(C.state)) {
    if (row.date !== today) continue;
    const r = C.state.routines.find(r => r.id === row.routineId);
    if (!r) continue;
    next.push({
      label: 'Scheduled today',
      name: r.name,
      action: 'start-scheduled:' + row.id,
      items: r.exercises
        .filter(e => exerciseById(e.exerciseId))
        .map(e => ({
          exerciseId: e.exerciseId,
          sets: e.sets,
          text: e.sets + ' × ' + (e.reps > 0 ? range(e.range || [e.reps, e.reps]) : (e.duration || 30) + ' s')
        }))
    });
  }
  return next;
}
// One next workout: the routine scheduled for today, else the program's next session, else a suggestion from what was trained this
// week. Everything else that can be started is folded into Other workouts. compact (Today) leaves out the exercise list.
export function nextWorkout(C, {compact = false} = {}) {
  if (C.state.draft) return '';
  const [main, ...rest] = [...scheduledNext(C), programNext(C)].filter(Boolean);
  const line = w =>
    `<div class="row"><div><strong>${esc(w.name)}</strong><p>${esc(w.label)} · ${size(w.items)}</p></div>${btn('Start', w.action, 'small', '', 'Start ' + w.name)}</div>`;
  const suggested = main ? current(C) : null,
    others =
      rest.map(line).join('') +
      (suggested?.items.length
        ? compact
          ? line({name: suggested.name, label: 'Suggested', items: suggested.items, action: 'suggest-start'})
          : suggestionCard(C, {nested: true})
        : '');
  const card = main
    ? `<section class="card next-workout"><div class="card-head"><div><div class="eyebrow">${esc(main.label)}</div>` +
      `<h2>${esc(main.name)}</h2>${compact ? `<p class="meta">${size(main.items)}</p>` : ''}</div>${btn(
        'Start',
        main.action,
        'primary',
        'plus',
        'Start ' + main.name
      )}</div>${
        compact
          ? ''
          : `<div class="program-today">${figure(muscleLoad(main.items), {size: 'small'})}<div>${main.items
              .map(
                i => `<div class="row"><span>${esc(exerciseById(i.exerciseId).name)}</span><span class="mono target">${i.text}</span></div>`
              )
              .join('')}</div></div>`
      }</section>`
    : suggestionCard(C, {compact});
  return (
    card +
    (`<details class="card other-workouts">` +
      `<summary>Other workouts</summary>${others}<div class="button-group">${btn('Empty workout', 'start-workout', '', 'plus')}</div></details>`)
  );
}

// compact: name and size only. nested: inside Other workouts, so it isn't the page's main button or a card of its own.
function suggestionCard(C, {compact = false, nested = false} = {}) {
  const s = C.state;
  if (s.draft) return '';
  const w = current(C),
    head = `<div class="card-head"><div><div class="eyebrow">Suggested workout</div><h2>${esc(w.name)}</h2>${
      compact && w.items.length ? `<p class="meta">${size(w.items)}</p>` : ''
    }</div>${w.items.length ? btn('Start', 'suggest-start', nested ? '' : 'primary', nested ? '' : 'plus', 'Start ' + w.name) : ''}</div>`,
    none = '<p class="meta">Nothing in this focus fits your equipment. Add equipment in Settings or pick another focus.</p>';
  if (compact) return `<section class="card next-workout">${head}${w.items.length ? '' : none}</section>`;
  const load = muscleLoad(w.items),
    chips = `<div class="studio-filter suggest-focus" role="group" aria-label="Workout focus">${FOCI.map(
      ([id, label]) =>
        `<button type="button" class="btn small studio-chip" data-action="suggest-focus:${id}" aria-pressed="${(C.ui.suggestFocus || 'auto') === id}">${label}</button>`
    ).join('')}</div>`;
  const list = w.items.length
    ? w.items
        .map(
          i =>
            `<div class="row"><div><strong>${esc(exerciseById(i.exerciseId).name)}</strong><p class="meta">${esc(i.why)}</p></div>` +
            `<span class="mono target">${i.sets} × ${range(i.reps)}</span></div>`
        )
        .join('')
    : none;
  const notes = [
    w.skipped.length ? `Left out, trained in the last ${s.profile.recoveryHours || 48} hours: ${esc(names(w.skipped))}.` : '',
    w.tired.length ? `Trained recently, so go easier today: ${esc(names(w.tired))}.` : ''
  ]
    .filter(Boolean)
    .map(x => `<p class="meta">${x}</p>`)
    .join('');
  return (
    `<section class="${nested ? '' : 'card '}suggest-card">${head}${chips}<div class="suggest-body">${figure(load, {size: nested ? 'small' : 'medium'})}<div class="suggest-list">${list}${notes}</div></div>${groupChips(load)}<div class="button-group">${btn('Different exercises', 'suggest-shuffle', 'small')}</div>` +
    `<p class="meta">Picks the muscles furthest below ${w.target[0]}–${w.target[1]} sets this week and skips any trained in the last ${s.profile.recoveryHours || 48} hours.</p></section>`
  );
}

async function startSuggested(C) {
  if (C.state.draft) {
    location.hash = 'training';
    return;
  }
  const w = current(C);
  if (!w.items.length) return;
  C.state.draft = {
    id: uid(),
    name: w.name,
    date: TODAY(),
    startedAt: Date.now(),
    exercises: w.items.map(s => {
      const item = itemFromSlot(C, s, false);
      if (!item.why) item.why = s.why.slice(0, 300);
      return holdBack(C, item);
    }),
    notes: '',
    restSeconds: 150
  };
  C.ui.equipmentToday = null;
  await C.save('');
  onTraining(() => {
    if (C.prefs.focusAuto) openFocus(C);
    offerSteps(C);
  });
}

export async function suggestAction(a, id, C) {
  if (a === 'suggest-focus') {
    C.ui.suggestFocus = id;
    C.ui.suggestShuffle = 0;
    C.render();
    return true;
  }
  if (a === 'suggest-shuffle') {
    C.ui.suggestShuffle = (C.ui.suggestShuffle || 0) + 1;
    C.render();
    return true;
  }
  if (a === 'suggest-start') {
    await startSuggested(C);
    return true;
  }
  return false;
}
