import {validateDraft} from './validation.js';
import {exercises, exerciseById, groups, equipmentLabels, searchExercises} from './data.js';
import {workSets, performance, progression, hasObservation, lastSets, resistanceMetricsEligible} from './science.js';
import {esc, icon, btn, empty, field, select, num, dateLabel, modal, toast, chart} from './ui.js';
import {TODAY, uid} from './store.js';
import {programById, nextTarget, plannedNext, loadable, rangeText, deloading} from './programs.js';
import {openFocus, closeFocus, focusOpen} from './focus.js';
import {lastTime, change, offerSteps, onTraining} from './steps.js';
import {programPrompt} from './program-view.js';
import {nextWorkout} from './workouts.js';
import {figure, muscleLoad, groupChips} from './figure.js';
import {assisted, liveRecord, shortRecord} from './records.js';
import {showSummary} from './summary.js';
import {openComparison} from './training-report.js';
import {addWarmups, canWarmUp} from './warmup.js';
const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
export const newSet = (reps = 0, load = null) => ({
  id: uid(),
  reps,
  load,
  duration: 0,
  distance: 0,
  resistance: '',
  rpe: null,
  rir: null,
  warmup: false,
  done: false
});
export const itemFor = (id, sets = 3, reps = 10, duration = 30, previous = null) => {
  const timed = exerciseById(id).tracking !== 'reps-load',
    prior = i => (previous?.sets?.length ? ((previous.sets[i] ?? previous.sets.at(-1)).load ?? null) : null);
  return {
    id: uid(),
    exerciseId: id,
    sets: Array.from({length: sets}, (_, i) => newSet(timed ? 0 : reps, prior(i))),
    targetReps: timed ? 0 : reps,
    targetDuration: timed ? duration || 30 : null,
    superset: '',
    notes: ''
  };
};
// A weighted exercise ticked Done with no weight: asked about once per set, then allowed (some machines have no number).
export const needsWeight = (e, set) =>
  e?.tracking === 'reps-load' && loadable(e) && !(set.load > 0 || (assisted(e.id) && set.load === 0));
export const noWeightOk = new Set();
// Sets whose numbers were typed or changed but never ticked Done. Only ticked sets are saved, so these are asked about on finish.
export const untickedEdited = d => d.exercises.reduce((n, e) => n + e.sets.filter(s => s.edited && !s.done).length, 0);
// An exercise starts at last time's loads, or at what the person approved for its next workout (a coach change).
export const withHistory = (C, id, sets, reps, duration) => {
  const last = lastSets(C.state.sessions.filter(s => !s.program?.deload), id) ?? lastSets(C.state.sessions, id),
    item = itemFor(id, sets, reps, duration, last),
    p = C.state.draft?.program?.deload ? null : plannedNext(C.state.nextLoads, C.state.sessions, id);
  if (!p || exerciseById(id).tracking !== 'reps-load') return item;
  for (const s of item.sets) {
    if (p.load > 0) s.load = p.load;
    if (p.reps > 0) s.reps = p.reps;
  }
  if (p.load > 0) item.targetLoad = p.load;
  if (p.reps > 0) item.targetReps = p.reps;
  if (p.note) item.why = p.note;
  return item;
};
// A saved routine has one rep target per exercise. Treat it as a range of one rep and progress it like a program:
// same load until every set reaches the target, then the smallest sensible jump (double progression, plotkin2022).
// The change is only offered (steps.js); the workout starts at last time's numbers.
// Routines saved from a coach card can also carry a rep range, reps in reserve, rest and a cue; the range drives progression.
function progressed(C, e) {
  const item = withHistory(C, e.exerciseId, e.sets, e.reps, e.duration),
    ex = exerciseById(e.exerciseId),
    range = e.range && e.reps > 0 ? e.range : null;
  if (range) item.range = [range[0], range[1]];
  if (Number.isInteger(e.rir)) item.targetRir = e.rir;
  if (Number.isFinite(e.rest)) item.rest = e.rest;
  if (e.note && !item.why) item.why = e.note;
  if (e.load > 0 && ex.tracking === 'reps-load' && !item.sets.some(s => s.load > 0 || (assisted(ex.id) && s.load === 0))) {
    item.targetLoad = e.load;
    item.sets.forEach(s => {
      s.load = e.load;
    });
  }
  // Approved in the coach already, so nothing is left to suggest.
  if (ex.tracking !== 'reps-load' || !(e.reps > 0) || plannedNext(C.state.nextLoads, C.state.sessions, e.exerciseId)) return item;
  const t = nextTarget(
    {exerciseId: e.exerciseId, sets: e.sets, reps: range || [e.reps, e.reps], rir: Number.isInteger(e.rir) ? e.rir : 2},
    C.state.sessions,
    {units: C.state.profile.units}
  );
  if (t.reason === 'first') return item;
  const prev = lastTime(C.state.sessions, e.exerciseId),
    c =
      prev &&
      change(
        {load: prev.load, reps: e.reps},
        {load: loadable(ex) ? t.load : null, reps: Math.max(e.reps, range ? t.reps : (t.aim ?? t.reps))}
      );
  if (c) item.suggest = {load: c.load, reps: c.reps, from: c.from, note: t.note.slice(0, 300)};
  return item;
}
export async function startWorkout(C, routineId, scheduleId) {
  if (C.state.draft) {
    location.hash = 'training';
    toast('Your unfinished workout is ready');
    return;
  }
  const routine = C.state.routines.find(r => r.id === routineId);
  C.state.draft = {
    id: uid(),
    name: routine?.name || 'New workout',
    ...(scheduleId && {scheduleId}),
    date: TODAY(),
    startedAt: Date.now(),
    exercises: (routine?.exercises || []).map(e => progressed(C, e)),
    notes: routine?.notes || '',
    restSeconds: routine?.restSeconds ?? 120
  };
  C.ui.equipmentToday = null;
  await C.save('');
  onTraining(() => {
    if (C.prefs.focusAuto && C.state.draft.exercises.length) openFocus(C);
    offerSteps(C);
  });
}
// Cancelling: one button label and one handler for Training, Today and focus mode. A past session open for editing only loses the edits.
export const cancelButton = (d, cls = '') => btn(d.editingId ? 'Cancel edit' : 'Cancel workout', 'cancel-workout', cls);
export const tickedSets = d => d.exercises.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0);
function cancelWorkout(C) {
  const d = C.state.draft;
  if (!d) return;
  const n = tickedSets(d),
    edit = !!d.editingId;
  if (!edit && !n) return dropDraft(C);
  const q = C.confirm(
    edit ? 'Cancel this edit?' : 'Cancel this workout?',
    edit
      ? 'Your changes will be dropped. The saved session stays as it was.'
      : n === 1
        ? '1 logged set will be deleted.'
        : n + ' logged sets will be deleted.',
    () => dropDraft(C),
    {submit: edit ? 'Cancel edit' : 'Cancel workout', danger: true}
  );
  q.querySelector('.modal-footer [data-close]').textContent = edit ? 'Keep editing' : 'Keep workout';
}
async function dropDraft(C) {
  const d = C.state.draft;
  if (!d) return;
  const equipment = C.ui.equipmentToday,
    inFocus = focusOpen(),
    message = d.editingId ? 'Edit cancelled. The saved session is unchanged.' : 'Workout cancelled';
  C.state.draft = null;
  C.ui.equipmentToday = null;
  C.stopRest();
  // A failed save puts the workout back, so its equipment goes back too.
  try {
    await C.save(message);
  } catch (error) {
    if (C.state?.draft) C.ui.equipmentToday = equipment;
    throw error;
  }
  // Again: a tick still saving when this began starts its rest once that save ends.
  closeFocus(false);
  C.stopRest();
  if (location.hash === '#training') scrollTo({top: 0, behavior: 'instant'});
  toast(message, async () => {
    try {
      if (C.state.draft) throw Error('Another workout is open, so this one can’t be put back.');
      C.state.draft = d;
      C.ui.equipmentToday = equipment;
      try {
        await C.save(d.editingId ? 'Edit restored' : 'Workout restored');
      } catch (error) {
        if (!C.state?.draft) C.ui.equipmentToday = null;
        throw error;
      }
      if (inFocus && location.hash === '#training') openFocus(C);
    } catch (error) {
      toast(error.message);
    }
  });
}
const input = (value, attrs) => `<input value="${esc(value ?? '')}" ${attrs}>`;
export function trainingView(C) {
  const {state} = C,
    d = state.draft;
  return d
    ? draftView(C, d)
    : `<div class="page-head"><div><h1>Training</h1></div></div>${nextWorkout(C)}${programPrompt(C)}<div class="grid equal">` +
        `<section class="card rows"><div class="card-head">` +
        `<h2>Routines</h2>${btn('New', 'routine-new', 'small', 'plus')}</div>${
          state.routines.length
            ? state.routines
                .map(
                  r =>
                    `<div class="row">${icon('training', 'row-icon')}<div><strong>${esc(r.name)}</strong><p>${count(r.exercises.length, 'exercise')} · ${count(
                      r.exercises.reduce((a, e) => a + e.sets, 0),
                      'set'
                    )}</p></div><div class="row-actions">${btn('Start', 'start-routine:' + r.id, 'small', '', 'Start ' + r.name)}${btn(
                      'Edit',
                      'routine-edit:' + r.id,
                      'small',
                      '',
                      'Edit ' + r.name
                    )}</div></div>`
                )
                .join('')
            : empty('No routines yet', 'Save a list of exercises to start a workout from it.', 'routine-new', 'New routine')
        }</section><section class="card rows"><div class="card-head report-history"><div><h2>History</h2><span class="meta">${count(state.sessions.length, 'workout')}</span></div>${
          state.sessions.length > 1 ? btn('Compare workouts', 'compare-workouts', 'small') : ''
        }</div>${
          state.sessions.length
            ? sessionRows(state.sessions, C.ui.allSessions ? Infinity : 8) +
              (state.sessions.length > 8
                ? `<div class="button-group" style="margin-top:12px">${btn(
                    C.ui.allSessions ? 'Show fewer' : 'Show all ' + state.sessions.length + ' workouts',
                    'toggle-sessions',
                    'small'
                  )}</div>`
                : '')
            : empty('No workouts yet', 'Finished workouts show up here.')
        }</section></div>${
          state.sessions.length
            ? `<section class="card subsection"><div class="card-head"><h2>Exercise performance</h2></div>${select(
                'performance-ex',
                'Choose an exercise',
                C.ui.performanceExercise || C.recentExercise(),
                exercises.filter(e => e.category === 'strength').map(e => [e.id, e.name])
              )}<div id="performance-panel">${performancePanel(C, C.ui.performanceExercise || C.recentExercise())}</div></section>`
            : ''
        }`;
}
// The muscle map for the workout in progress: planned working sets, with completed sets counted separately in the badge.
function workoutMap(d) {
  if (!d.exercises.length) return '';
  const work = d.exercises.map(i => ({
      exerciseId: i.exerciseId,
      sets: i.sets.filter(s => !s.warmup).length,
      done: i.sets.filter(s => !s.warmup && s.done).length
    })),
    load = muscleLoad(work),
    total = work.reduce((a, x) => a + x.sets, 0),
    done = work.reduce((a, x) => a + x.done, 0);
  return `<section class="card workout-map"><div class="card-head"><h2>Muscles in this workout</h2><span class="badge">${done} of ${total} sets done</span></div>${figure(
    load,
    {size: 'small', caption: 'Assisting muscles count as half a set.'}
  )}${groupChips(load)}</section>`;
}
// The exercises come first; what is set once or never (name, date, rest, notes) is folded away in Workout details.
function draftView(C, d) {
  const any = d.exercises.length > 0;
  return (
    `<div class="page-head"><div><h1>Workout</h1><p>${esc(d.name)} · ${
      d.editingId ? dateLabel(d.date) : '<span data-elapsed></span>'
    } · <span data-save-status>Saved</span></p></div>` +
    `<div class="button-group workout-actions">${btn('Finish workout', 'finish-workout', 'primary', 'check')}${cancelButton(d)}${
      any ? btn('Focus mode', 'focus-open') + btn('Add exercise', 'pick-exercise', '', 'plus') : ''
    }</div></div><details class="card workout-details"><summary>Workout details</summary><div class="form-grid">${field(
      'session-name',
      'Workout name',
      d.name,
      'text',
      'maxlength="100" data-draft-field="name" required'
    )}${field('session-date', 'Date', d.date, 'date', 'data-draft-field="date" required max="' + TODAY() + '"')}${field(
      'restSeconds',
      'Rest between sets (seconds)',
      d.restSeconds,
      'number',
      'required min="0" max="1800" data-draft-field="restSeconds"'
    )}${field('session-notes', 'Notes', d.notes, 'text', 'maxlength="1000" data-draft-field="notes"')}</div>` +
    `<div class="button-group">${btn('Equipment today', 'equipment-today')}${any ? btn('Save as routine', 'draft-to-routine') : ''}</div>` +
    `<div class="pref-row"><label class="check">` +
    `<input type="checkbox" data-pref="autoRest" ${C.prefs.autoRest ? 'checked' : ''}>Start the rest timer when I complete a set</label>` +
    `<label class="check"><input type="checkbox" data-pref="restSound" ${C.prefs.restSound ? 'checked' : ''}>Beep when rest ends</label>` +
    `<label class="check"><input type="checkbox" data-pref="focusAuto" ${C.prefs.focusAuto ? 'checked' : ''}>Open focus mode when I start a workout</label></div></details>${d.exercises.map(item => exerciseEditor(C, item)).join('')}${
      any
        ? '<div class="workout-footer">' + btn('Finish workout', 'finish-workout', 'primary', 'check') + '</div>' + workoutMap(d)
        : empty('No exercises yet', '', 'pick-exercise', 'Add exercise')
    }`
  );
}
function exerciseEditor(C, item) {
  const e = exerciseById(item.exerciseId),
    timed = e.tracking !== 'reps-load',
    carry = e.pattern === 'carry';
  const primary = timed
    ? carry
      ? ['load', 'duration', 'distance']
      : e.tracking === 'duration-distance'
        ? ['duration', 'distance']
        : ['duration']
    : ['load', 'reps'];
  const extra = ['rir', 'rpe', ...(!primary.includes('load') && timed ? ['load'] : [])],
    rest = restFor(C.state.draft, item);
  const labels = {
    load: assisted(e.id) ? 'Assistance (' + C.loadUnit() + ')' : C.loadUnit(),
    reps: 'Reps',
    duration: 'Seconds',
    distance: 'Metres',
    rpe: 'Effort 1–10 (RPE)',
    rir: 'Reps left (RIR)'
  };
  /* Sets are named as their legends count them: working sets skip warm-ups, which are counted on their own. */ const setName = i => {
    const set = item.sets[i],
      n = item.sets.slice(0, i + 1).filter(s => !!s.warmup === !!set.warmup).length;
    return (set.warmup ? 'warm-up set ' : 'set ') + n;
  };
  const fieldFor = (key, set, i) =>
    '<label class="set-field"><span>' +
    labels[key] +
    '</span>' +
    input(
      key === 'load' && Number.isFinite(set[key]) ? Number(C.displayLoad(set[key]).toFixed(2)) : set[key],
      `type="number" inputmode="decimal" aria-label="${esc(e.name)} ${setName(i)} ${key}" data-set-field="${key}" min="${key === 'rpe' ? 1 : 0}" max="${
        key === 'rpe' || key === 'rir'
          ? 10
          : key === 'reps'
            ? 1000
            : key === 'load'
              ? C.state.profile.units === 'imperial'
                ? 2204.62
                : 1000
              : key === 'duration'
                ? 86400
                : 100000
      }" step="${['load', 'rpe'].includes(key) ? 'any' : '1'}"`
    ) +
    '</label>';
  const prev = lastSets(
      C.state.sessions.filter(s => s.id !== C.state.draft.editingId),
      item.exerciseId
    ),
    prog = timed ? null : progression(C.state.sessions, item.exerciseId),
    fmt = s =>
      timed
        ? [
            s.load > 0 ? num(C.displayLoad(s.load), 1) + ' ' + C.loadUnit() : '',
            s.duration ? num(s.duration) + ' s' : '',
            s.distance ? num(s.distance) + ' m' : ''
          ]
            .filter(Boolean)
            .join(' · ')
        : (Number.isFinite(s.load) ? num(C.displayLoad(s.load), 1) + ' ' + C.loadUnit() + ' × ' : '') + s.reps,
    history =
      (prev ? `<p class="last-time"><strong>Last time</strong> · ${dateLabel(prev.date)} · ${prev.sets.map(fmt).join(', ')}</p>` : '') +
      (prog?.ready
        ? `<p class="last-time ready"><strong>Ready for more</strong> · you beat ${prog.target} reps with reps to spare in two workouts. Try about ${num(C.displayLoad(prog.load), 1)} ${C.loadUnit()}.</p>`
        : '');
  return (
    `<section class="card session-exercise" data-exercise-editor="${item.id}"><div class="card-head"><div>` +
    `<h2>${esc(e.name)}</h2>` +
    `<p class="meta" style="margin:5px 0 0">` +
    `<span data-set-count>${item.sets.filter(s => s.done).length}/${item.sets.length} sets complete</span> · ${
      timed
        ? 'Target ' + esc(String(item.targetDuration || 30)) + ' seconds'
        : 'Target ' +
          (item.range ? rangeText(item.range) : esc(String(item.targetReps ?? ''))) +
          ' reps' +
          (item.targetLoad > 0 ? ' at ' + num(C.displayLoad(item.targetLoad), 1) + ' ' + C.loadUnit() : '') +
          (Number.isInteger(item.targetRir) ? ' · leave about ' + item.targetRir + ' in reserve' : '')
    }</p></div><div class="button-group">${btn('Details', 'exercise:' + e.id, 'small', '', 'Details for ' + e.name)}${
      canWarmUp(item) && !item.sets.some(s => s.warmup || s.done) ? btn('Add warm-ups', 'add-warmups:' + item.id, 'small') : ''
    }${btn('Swap', 'swap-exercise:' + item.id, 'small', '', 'Swap ' + e.name)}${btn(
      'Remove',
      'remove-draft-exercise:' + item.id,
      'small danger',
      '',
      'Remove ' + e.name
    )}</div></div>${history}${item.why ? `<p class="last-time">${esc(item.why)}</p>` : ''}<div class="set-list${
      primary.length > 2 ? ' three' : primary.length < 2 ? ' one' : ''
    }"><div class="set-head" aria-hidden="true"><span></span>${primary
      .map(key => '<span>' + labels[key] + '</span>')
      .join('')}<span>Done</span></div>${item.sets
      .map(
        (set, i) =>
          `<fieldset class="set-row ${set.done ? 'is-complete' : ''} ${
            set.done && liveRecord(C.state, item, set) ? 'is-record' : ''
          } ${set.warmup ? 'is-warmup' : ''}" data-item="${item.id}" data-set="${set.id}"><legend>${
            set.warmup ? 'Warm-up' : 'Set ' + (i + 1 - item.sets.slice(0, i).filter(s => s.warmup).length)
          }</legend>${primary.map(key => fieldFor(key, set, i)).join('')}<label class="set-done">` +
          `<input type="checkbox" data-set-field="done" aria-label="Complete ${esc(e.name)} ${setName(i)}" ${set.done ? 'checked' : ''}></label>` +
          `<details class="set-options"><summary aria-label="Effort, warm-up or remove: ${esc(e.name)} ${setName(i)}${set.rir !== null ? ', ' + set.rir + ' reps left' : ''}">${set.rir !== null ? set.rir + ' left' : 'Effort'}</summary>` +
          `<div class="set-extra">${extra.map(key => fieldFor(key, set, i)).join('')}<label class="check">` +
          `<input type="checkbox" data-set-field="warmup" aria-label="${esc(e.name)} ${setName(i)}: warm-up" ${set.warmup ? 'checked' : ''}>Warm-up</label>` +
          `<button type="button" class="btn small danger" data-action="remove-set:${item.id}|${set.id}" aria-label="Remove ${esc(e.name)} ${setName(i)}">Remove set</button></div></details>` +
          `<p class="set-error error" role="alert"></p></fieldset>`
      )
      .join('')}</div>` +
    `<div class="button-group set-buttons">${btn('Add set', 'add-set:' + item.id, 'small', 'plus')}${restButton(rest)}</div>` +
    `<details class="exercise-notes"><summary>Notes${item.notes || item.superset ? ' · saved' : ''}</summary>` +
    `<div class="form-grid">${field(
      'group-' + item.id,
      'Superset / circuit label',
      item.superset,
      'text',
      `maxlength="30" placeholder="e.g. A or Circuit 1" data-item-field="superset" data-item="${item.id}"`
    )}${field(
      'notes-' + item.id,
      'Exercise notes / resistance',
      item.notes,
      'text',
      `maxlength="500" data-item-field="notes" data-item="${item.id}"`
    )}</div></details></section>`
  );
}
// Rest after a set: the exercise's own time (from a program or coach) until the person types one for the workout, which then holds
// for every exercise. Warm-ups rest a minute at most. Used by the list view and focus mode.
export const restFor = (d, item, set = null) => {
  const s = item?.rest || d.restSeconds || 0;
  return set?.warmup ? Math.min(60, s) : s;
};
const restButton = s => (s > 0 ? btn('Rest ' + s + 's', 'timer:' + s, 'small', 'time') : '');
// Newest first, under a heading for each month. limit keeps a long history from burying the page on phones.
function sessionRows(sessions, limit = Infinity) {
  let month = '';
  return (
    '<div class="long-list">' +
    [...sessions]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, limit)
      .map(
        s =>
          (s.date.slice(0, 7) !== month
            ? ((month = s.date.slice(0, 7)), `<h3 class="row-group">${dateLabel(s.date, {month: 'long', year: 'numeric'})}</h3>`)
            : '') +
          `<div class="row">${icon('training', 'row-icon')}<div><strong>${esc(s.name)}</strong><p>${dateLabel(s.date)} · ${count(
            s.exercises.reduce((a, e) => a + workSets(e).length, 0),
            'set'
          )} · ${count(s.exercises.length, 'exercise')}</p></div>${btn(
            'View',
            'session:' + s.id,
            'small',
            '',
            'View ' + s.name + ', ' + dateLabel(s.date)
          )}</div>`
      )
      .join('') +
    '</div>'
  );
}
function performancePanel(C, id) {
  const h = performance(C.state.sessions, id),
    est = h.filter(p => p.e1rm !== null),
    p = progression(C.state.sessions, id);
  return `<div class="metrics summary-metrics"><div><div class="meta">Heaviest set</div><div class="large-number">${
    h.some(p => p.load !== null) ? num(C.displayLoad(Math.max(...h.filter(p => p.load !== null).map(p => p.load))), 1) : '—'
  } <small>${C.loadUnit()}</small></div></div>${
    resistanceMetricsEligible(id)
      ? `<div><div class="meta">Best estimated max</div><div class="large-number">${
          est.length ? num(C.displayLoad(Math.max(...est.map(p => p.e1rm))), 1) : '—'
        } <small>${C.loadUnit()}</small></div></div>`
      : ''
  }<div><div class="meta">Workouts</div><div class="large-number">${h.length}</div></div></div>${
    h.length && !est.length && resistanceMetricsEligible(id) ? '<p class="meta">An estimated max needs a set of 10 reps or fewer.</p>' : ''
  }${chart(
    h.filter(p => p.load !== null).map(p => ({date: p.date, value: C.displayLoad(p.load)})),
    {unit: 'Heaviest set (' + C.loadUnit() + ')'}
  )}<div class="notice" style="margin-top:22px"><strong>Next time${p.target ? ' · target ' + p.target + ' reps' : ''}</strong><p>${esc(p.message)}</p>${
    p.ready ? `<p>Try about ${num(C.displayLoad(p.load), 1)} ${C.loadUnit()}.</p>` : ''
  }</div>`;
}
// The exercise search, used for a workout, a swap and the routine editor. pickList fills a box that holds pickerHTML.
const pickerHTML =
  '<div class="field"><label for="exercise-search">Search exercises</label><input id="exercise-search" type="search" placeholder="Name, muscle, equipment" autocomplete="off" enterkeyhint="search" data-pick-search></div><div data-pick-results></div>';
function pickList(root, list, onPick, label = () => 'Choose') {
  const box = root.querySelector('[data-pick-search]'),
    out = root.querySelector('[data-pick-results]'),
    muscles = e =>
      e.primary
        .map(g => groups.find(x => x.id === g)?.name)
        .filter(Boolean)
        .join(', ');
  const paint = () => {
    out.innerHTML =
      searchExercises(list, box.value)
        .map(
          e =>
            `<div class="row"><div><strong>${esc(e.name)}</strong>` +
            `<p>${esc(muscles(e))}${e.primary.length ? ' · ' : ''}${e.equipment.map(x => equipmentLabels[x]).join(' · ')}</p></div>` +
            `<button type="button" class="btn small" data-pick="${e.id}" aria-label="${label(e.id)} ${esc(e.name)}">${label(e.id)}</button></div>`
        )
        .join('') ||
      `<div class="empty"><strong>No matching exercises</strong>` +
        `<p>Check the spelling, or try a muscle such as chest or a piece of equipment such as dumbbell.</p>` +
        `<button type="button" class="btn small" data-browse-all>Browse all exercises</button></div>`;
    const all = out.querySelector('[data-browse-all]');
    if (all)
      all.onclick = () => {
        box.value = '';
        paint();
        box.focus();
      };
    out.querySelectorAll('[data-pick]').forEach(b => (b.onclick = () => onPick(b.dataset.pick, b)));
  };
  box.oninput = paint;
  /* Enter searches; in the routine editor it must not save the form. */ box.onkeydown = e => {
    if (e.key === 'Enter') e.preventDefault();
  };
  paint();
  return paint;
}
export function picker(C, onChoose, filter = null) {
  const d = modal('Choose an exercise', pickerHTML, () => {});
  d.querySelector('.modal-footer').remove();
  pickList(d, filter || exercises, async id => {
    /* One pick at a time: a second tap while the first saves would add the exercise twice. */ if (d.dataset.picking) return;
    d.dataset.picking = '1';
    const box = d.firstElementChild;
    try {
      await onChoose(id);
      if (d.firstElementChild === box) d.close();
    } catch (err) {
      toast(err.message);
    } finally {
      delete d.dataset.picking;
    }
  });
}
// A live workout saved as a routine keeps its working sets (not warm-ups) and its targets: rep range, reps in reserve, rest, load
// and cue, which a routine carries too.
const fromItem = e => {
  const x = {
    exerciseId: e.exerciseId,
    sets: Math.min(20, Math.max(1, e.sets.filter(s => !s.warmup).length)),
    reps: e.targetReps || 0,
    duration: e.targetDuration || 30
  };
  if (e.range) x.range = [e.range[0], e.range[1]];
  if (Number.isInteger(e.targetRir)) x.rir = e.targetRir;
  if (Number.isFinite(e.rest)) x.rest = e.rest;
  if (e.targetLoad > 0) x.load = Math.min(1000, e.targetLoad);
  if (e.why) x.note = String(e.why).slice(0, 300);
  return x;
};
// Two screens in one dialog: the routine (its exercises in order, each with its sets and reps) and the exercise search. Exercises keep
// the order they were picked in; the arrows move one up or down.
function routineDialog(C, id = '', fromDraft = false) {
  const r = C.state.routines.find(r => r.id === id) || {
    name: fromDraft ? C.state.draft.name : '',
    notes: fromDraft ? C.state.draft.notes || '' : '',
    restSeconds: fromDraft ? C.state.draft.restSeconds : 120,
    exercises: fromDraft ? C.state.draft.exercises.map(fromItem) : []
  };
  const reps = e => e.tracking === 'reps-load',
    row = x => {
      const e = exerciseById(x.exerciseId);
      return {old: x, e, sets: x.sets || 3, amount: reps(e) ? x.reps || 10 : x.duration || 30};
    },
    items = r.exercises.filter(x => exerciseById(x.exerciseId)).map(row);
  const d = modal(
    id ? 'Edit routine' : 'New routine',
    `<div data-routine-main>${field(
      'name',
      'Routine name',
      r.name,
      'text',
      'required maxlength="100"'
    )}<div data-routine-items></div><div class="button-group routine-add">` +
      `<button type="button" class="btn" data-routine-add>${icon('plus')}Add exercise</button></div>${field(
        'rest',
        'Rest between sets (seconds)',
        r.restSeconds,
        'number',
        'required min="0" max="1800"'
      )}${field(
        'routine-notes',
        'Notes for each workout',
        r.notes || '',
        'text',
        'maxlength="1000" placeholder="e.g. Warm up the shoulders first"'
      )}</div><div data-routine-pick hidden>${pickerHTML}<div class="modal-footer"><button type="button" class="btn primary" data-routine-done>Done</button></div></div>`,
    async fd => {
      if (!items.length) throw Error('Add at least one exercise.');
      const notes = String(fd.get('routine-notes') || '').trim(),
        restSeconds = Number(fd.get('rest')),
        updated = {
          id: id || uid(),
          name: fd.get('name').trim(),
          ...(notes ? {notes} : {}),
          restSeconds,
          exercises: items.map(i => {
            const x = {
                exerciseId: i.e.id,
                sets: Number(i.sets),
                reps: reps(i.e) ? Number(i.amount) : 0,
                duration: reps(i.e) ? null : Number(i.amount)
              },
              old = i.old;
            if (old.range && old.reps === x.reps) x.range = old.range;
            /* A rest changed here counts for every exercise, as it does in a workout. */ for (const k of ['rir', 'rest', 'note', 'load'])
              if (old[k] !== undefined && old[k] !== null && (k !== 'rest' || restSeconds === r.restSeconds)) x[k] = old[k];
            return x;
          })
        };
      if (!updated.name) throw Error('Enter a routine name.');
      if (id) C.state.routines = C.state.routines.map(x => (x.id === id ? updated : x));
      else C.state.routines.push(updated);
      await C.save(fromDraft ? 'Routine saved' : '');
    }
  );
  const main = d.querySelector('[data-routine-main]'),
    pick = d.querySelector('[data-routine-pick]'),
    list = d.querySelector('[data-routine-items]'),
    error = d.querySelector('#modal-error'),
    footer = [...d.querySelectorAll('.modal-footer')].at(-1),
    title = d.querySelector('#modal-title').textContent;
  const paint = () => {
    list.innerHTML =
      items
        .map((i, n) => {
          const name = esc(i.e.name),
            last = n === items.length - 1;
          return (
            `<div class="routine-row" data-index="${n}"><strong>${name}</strong><div class="routine-move">` +
            `<button type="button" class="btn ghost small" data-move="-1" aria-label="Move ${name} up" ${n ? '' : 'disabled'}>↑</button>` +
            `<button type="button" class="btn ghost small" data-move="1" aria-label="Move ${name} down" ${last ? 'disabled' : ''}>↓</button>` +
            `<button type="button" class="btn ghost small" data-remove aria-label="Remove ${name}">${icon('close')}</button></div>` +
            `<div class="routine-target"><input type="number" inputmode="numeric" required min="1" max="20" value="${esc(i.sets)}" data-key="sets" aria-label="${name} target sets" class="routine-num">` +
            `<span>sets ×</span><input type="number" inputmode="numeric" required min="1" max="${reps(i.e) ? 100 : 86400}" value="${esc(i.amount)}" data-key="amount" aria-label="${name} target ${reps(i.e) ? 'reps' : 'seconds'}" class="routine-num">` +
            `<span>${reps(i.e) ? 'reps' : 'seconds'}</span></div></div>`
          );
        })
        .join('') || '<p class="meta">No exercises yet.</p>';
  };
  const added = id => (items.some(i => i.e.id === id) ? 'Added' : 'Add'),
    repick = pickList(
      pick,
      exercises,
      (id, b) => {
        const at = items.findLastIndex(i => i.e.id === id);
        if (at < 0) items.push(row({exerciseId: id}));
        else items.splice(at, 1);
        b.textContent = added(id);
        b.setAttribute('aria-label', added(id) + ' ' + exerciseById(id).name);
        b.setAttribute('aria-pressed', String(at < 0));
      },
      added
    );
  const show = picking => {
    main.hidden = footer.hidden = picking;
    pick.hidden = !picking;
    d.querySelector('#modal-title').textContent = picking ? 'Add exercises' : title;
    error.textContent = '';
    if (picking) {
      pick.querySelector('[data-pick-search]').value = '';
      repick();
      pick.querySelector('[data-pick-search]').focus();
    } else {
      paint();
      d.querySelector('[data-routine-add]').focus();
    }
    d.querySelector('.modal-body').scrollTop = d.scrollTop = 0;
  };
  paint();
  list.addEventListener('input', e => {
    const i = items[e.target.closest('[data-index]').dataset.index];
    i[e.target.dataset.key] = e.target.value;
  });
  list.addEventListener('click', e => {
    const b = e.target.closest('button'),
      n = Number(b?.closest('[data-index]').dataset.index);
    if (!b) return;
    if ('remove' in b.dataset) {
      items.splice(n, 1);
      paint();
      (
        list.querySelector('[data-index="' + Math.min(n, items.length - 1) + '"] [data-remove]') || d.querySelector('[data-routine-add]')
      ).focus();
      return;
    }
    const by = Number(b.dataset.move),
      to = n + by;
    items.splice(to, 0, ...items.splice(n, 1));
    paint();
    const moved = list.querySelector('[data-index="' + to + '"]');
    [...moved.querySelectorAll('[data-move="' + by + '"],[data-move]')].find(x => Number(x.dataset.move) === by && !x.disabled)?.focus() ||
      moved.querySelector('[data-move]:not(:disabled)')?.focus();
  });
  d.querySelector('[data-routine-add]').onclick = () => show(true);
  d.querySelector('[data-routine-done]').onclick = () => show(false);
  /* Closing the search goes back to the routine, so the X or Escape there doesn't throw away what was picked. */
  d.querySelector('.modal-header [data-close]').onclick = () => (pick.hidden ? d.close() : show(false));
  d.oncancel = e => {
    if (pick.isConnected && !pick.hidden) {
      e.preventDefault();
      show(false);
    }
  };
  if (id) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn danger';
    b.textContent = 'Delete routine';
    b.onclick = () =>
      C.confirm('Delete this routine?', 'Scheduled entries using it will be removed. Workout history stays available.', async () => {
        C.state.routines = C.state.routines.filter(x => x.id !== id);
        C.state.schedule = C.state.schedule.filter(x => x.routineId !== id);
        await C.save('');
      });
    footer.prepend(b);
  }
}
function sessionDialog(C, id) {
  const s = C.state.sessions.find(x => x.id === id);
  if (!s) return;
  const load = muscleLoad(s.exercises.map(i => ({exerciseId: i.exerciseId, sets: workSets(i).length}))),
    d = modal(
      s.name,
      `<p class="meta">${dateLabel(s.date)}${s.durationMinutes ? ' · ' + num(s.durationMinutes) + ' min' : ''}</p>${
        Object.keys(load).length ? figure(load, {size: 'small'}) + groupChips(load) : ''
      }${s.exercises
        .map(item => {
          const e = exerciseById(item.exerciseId);
          return (
            `<h3>${esc(e?.name || item.exerciseId)}</h3>${
              item.superset ? `<p class="meta">Group: ${esc(item.superset)}</p>` : ''
            }<div class="table-wrap"><table class="data-table"><thead><tr><th>Set</th><th>Load</th><th>Reps</th>` +
            `<th>Time / distance</th><th>Reps left</th><th>Type</th></tr></thead>` +
            `<tbody>${item.sets
              .filter(x => x.done)
              .map(
                (x, i) =>
                  `<tr><td>${i + 1}</td><td>${
                    Number.isFinite(x.load) ? num(C.displayLoad(x.load), 1) + ' ' + C.loadUnit() : '—'
                  }</td><td>${x.reps > 0 ? num(x.reps) : '—'}</td>` +
                  `<td>${x.duration ? num(x.duration) + 's ' : ''}${x.distance ? num(x.distance) + 'm' : ''}</td><td>${x.rir ?? '—'}</td>` +
                  `<td>${x.warmup ? 'Warm-up' : 'Working'}</td></tr>`
              )
              .join('')}</tbody></table></div>${item.notes ? `<p class="note-box">${esc(item.notes)}</p>` : ''}`
          );
        })
        .join(
          ''
        )}${s.notes ? `<p class="notice">${esc(s.notes)}</p>` : ''}<div class="button-group">${btn('Summary and image', 'summary:' + id, '', 'trophy')}${btn('Duplicate', 'duplicate-session:' + id)}${btn('Edit session', 'edit-session:' + id)}${btn('Delete', 'delete-session:' + id, 'danger')}</div>`,
      () => {}
    );
  d.querySelector('.modal-footer').remove();
}
// Opens whatever the field is folded into and puts the focus on it. False when there is no such field.
function showField(selector) {
  const el = document.querySelector(selector);
  if (!el) return false;
  for (let d = el.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
  el.focus();
  return true;
}
export async function trainingAction(a, id, C) {
  const d = C.state.draft;
  if (a === 'compare-workouts') {
    openComparison(C);
    return true;
  }
  if (a === 'toggle-sessions') {
    C.ui.allSessions = !C.ui.allSessions;
    C.render();
    return true;
  }
  if (a === 'start-workout') {
    await startWorkout(C);
    return true;
  }
  if (a === 'start-routine') {
    await startWorkout(C, id);
    return true;
  }
  if (a === 'start-scheduled') {
    const row = C.state.schedule.find(x => x.id === id);
    if (!row) throw Error('This workout is no longer scheduled.');
    await startWorkout(C, row.routineId, row.id);
    return true;
  }
  if (a === 'routine-new') {
    routineDialog(C);
    return true;
  }
  if (a === 'routine-edit') {
    routineDialog(C, id);
    return true;
  }
  if (a === 'draft-to-routine') {
    routineDialog(C, '', true);
    return true;
  }
  /* Dialog callbacks read C.state.draft when they run: a failed save replaces the journal with the last good copy. */ if (
    a === 'pick-exercise'
  ) {
    picker(C, async id => {
      const now = C.state.draft;
      if (!now) throw Error('The workout is no longer open.');
      now.exercises.push(withHistory(C, id));
      await C.save('');
      if (C.prefs.focusAuto && now.exercises.length === 1 && !focusOpen()) openFocus(C);
    });
    return true;
  }
  if (a === 'add-warmups') {
    const item = d.exercises.find(e => e.id === id);
    if (!item) return true;
    addWarmups(item, C);
    await C.save('');
    return true;
  }
  if (a === 'add-set') {
    const item = d?.exercises.find(e => e.id === id);
    if (!item) return true;
    const last = item.sets.at(-1);
    item.sets.push({
      ...newSet(last?.reps || 0, last?.load ?? null),
      duration: last?.duration ?? 0,
      distance: last?.distance ?? 0,
      rir: null
    });
    await C.save('');
    return true;
  }
  if (a === 'remove-set') {
    const [itemId, setId] = id.split('|');
    d.exercises.find(e => e.id === itemId).sets = d.exercises.find(e => e.id === itemId).sets.filter(s => s.id !== setId);
    await C.save('');
    return true;
  }
  if (a === 'remove-draft-exercise') {
    C.confirm('Remove this exercise?', 'Its sets will be removed from this unfinished workout.', async () => {
      const now = C.state.draft;
      if (!now) return;
      now.exercises = now.exercises.filter(e => e.id !== id);
      await C.save('');
    });
    return true;
  }
  if (a === 'cancel-workout') {
    await cancelWorkout(C);
    return true;
  }
  if (a === 'finish-workout') {
    if (!d) return true;
    if (!d.exercises.some(e => workSets(e).length || e.sets.some(s => s.done && s.warmup)))
      throw Error('Tick Done on the sets you did before finishing. Only ticked sets are saved.');
    const left = untickedEdited(d);
    if (left && id !== 'anyway') {
      const q = modal(
        left === 1 ? '1 set isn’t ticked Done' : left + ' sets aren’t ticked Done',
        `<p>${left === 1 ? 'One set has' : left + ' sets have'} numbers but ${left === 1 ? 'isn’t' : 'aren’t'} ticked Done. Only ticked sets are saved, so ${left === 1 ? 'it' : 'they'} will be left out of your history.</p>`,
        async () => {
          await trainingAction('finish-workout', 'anyway', C);
        }
      );
      q.querySelector('.modal-footer [data-close]').textContent = 'Go back';
      q.querySelector('.modal-footer [type=submit]').textContent = 'Save anyway';
      return true;
    }
    if (!d.name.trim()) {
      showField('[data-draft-field="name"]');
      throw Error('Enter a workout name.');
    }
    if (d.date > TODAY()) throw Error('Choose today or an earlier date.');
    C.validateDraft(d);
    if (showField('[data-draft-field]:invalid,[data-item-field]:invalid,[data-set-field]:invalid'))
      throw Error('Check the highlighted workout fields before finishing.');
    validateDraft(d, {requireTracking: true});
    const session = completedSession(d);
    if (d.editingId) {
      session.id = d.editingId;
      /* If the original went missing meanwhile, the edited copy is kept rather than dropped. */ C.state.sessions = C.state.sessions.some(
        s => s.id === d.editingId
      )
        ? C.state.sessions.map(s => (s.id === d.editingId ? session : s))
        : [...C.state.sessions, session];
    } else {
      C.state.sessions.push(session);
      const p = C.state.program;
      if (p && session.program?.templateId === p.templateId) {
        // Starting recovery while a regular workout is open should not use up a recovery session.
        if (!session.program.deload && deloading(p)) p.deloadUntil++;
        p.completed++;
        /* A skip on Plan while this workout was open already moved the program on: keep that. */ if (p.next === session.program.day)
          p.next = (session.program.day + 1) % programById(p.templateId).days.length;
      }
    }
    const edited = !!d.editingId;
    C.state.draft = null;
    C.ui.equipmentToday = null;
    C.stopRest();
    /* A finished workout opens its summary, which says it all; an edited one just goes back to Training. */ await C.save(
      edited ? 'Workout saved' : ''
    ); // After the dialog that called this ("Save anyway") has closed, or it would close the summary too.
    if (!edited) setTimeout(() => showSummary(C, session.id, true));
    return true;
  }
  if (a === 'session') {
    sessionDialog(C, id);
    return true;
  }
  if (a === 'duplicate-session' || a === 'edit-session') {
    if (d) throw Error('Finish or cancel your current workout first.');
    const found = C.state.sessions.find(s => s.id === id);
    if (!found) throw Error('That workout is no longer in your journal.');
    const s = structuredClone(found);
    if (a === 'duplicate-session') {
      s.startedAt = Date.now();
      s.id = uid();
      s.date = TODAY();
      s.name = (s.name + ' · repeat').slice(0, 100);
      delete s.program;
      delete s.scheduleId;
      s.exercises.forEach(e =>
        e.sets.forEach(x => {
          x.done = false;
          x.rir = null;
          x.rpe = null;
        })
      );
    } else s.editingId = id;
    C.state.draft = s;
    document.querySelector('#modal').close();
    location.hash = 'training';
    await C.save('');
    return true;
  }
  if (a === 'delete-session') {
    if (C.state.draft?.editingId === id) throw Error('This session is open for editing on Training. Finish or cancel the edit first.');
    C.confirm('Delete this session?', 'This removes it from your history and muscle analytics.', async () => {
      C.state.sessions = C.state.sessions.filter(s => s.id !== id);
      await C.save('');
    });
    return true;
  }
  return false;
}
// Typed numbers start saving on the key itself, without waiting for the write: while one save runs, further keys only mark the
// workout as changed, and one more save follows with the latest numbers. A fast typist never queues a save per key, and nothing
// waits for a pause that closing the app could cut short.
let saving = null,
  again = false;
const saveStatus = text => {
  const st = document.querySelector('[data-save-status]');
  if (st) st.textContent = text;
};
function queueDraftSave(C) {
  if (saving) {
    again = true;
    return saving;
  }
  saving = (async () => {
    try {
      do {
        again = false;
        await C.persistDraft();
      } while (again);
      saveStatus('Saved');
    } catch (err) {
      saveStatus('Not saved · check this field');
      toast(err.message);
      C.render();
    } finally {
      saving = null;
    }
  })();
  return saving;
}
export const flushDraftSave = () => saving || Promise.resolve();
export async function trainingInput(e, C) {
  const el = e.target;
  if (el.name === 'performance-ex') {
    C.ui.performanceExercise = el.value;
    document.querySelector('#performance-panel').innerHTML = performancePanel(C, el.value);
    return true;
  }
  if (!el.matches('[data-draft-field],[data-item-field],[data-set-field]')) return false;
  const status = document.querySelector('[data-save-status]'),
    row = el.closest('[data-set]'),
    error = row?.querySelector('.set-error');
  if (!el.checkValidity()) {
    el.setAttribute('aria-invalid', 'true');
    if (error) error.textContent = el.validationMessage;
    if (status) status.textContent = 'Check this field · edit not saved';
    return true;
  }
  el.removeAttribute('aria-invalid');
  if (error) error.textContent = '';
  const draft = structuredClone(C.state.draft);
  if (el.dataset.draftField) {
    const key = el.dataset.draftField;
    draft[key] = key === 'restSeconds' ? Number(el.value) : el.value;
    /* The rest typed last counts for every exercise, so none keeps a time of its own. */ if (
      key === 'restSeconds' &&
      draft.restSeconds !== C.state.draft.restSeconds
    ) {
      for (const x of draft.exercises) delete x.rest;
      document.querySelectorAll('.set-buttons').forEach(b => {
        b.querySelector('[data-action^="timer:"]')?.remove();
        b.insertAdjacentHTML('beforeend', restButton(draft.restSeconds));
      });
    }
  }
  if (el.dataset.itemField) draft.exercises.find(x => x.id === el.dataset.item)[el.dataset.itemField] = el.value;
  if (el.dataset.setField) {
    const item = draft.exercises.find(x => x.id === row.dataset.item),
      set = item.sets.find(x => x.id === row.dataset.set),
      key = el.dataset.setField;
    set[key] =
      el.type === 'checkbox'
        ? el.checked
        : el.value === ''
          ? null
          : key === 'load'
            ? Number.isFinite(set.load) && Number(Number(C.displayLoad(set.load)).toFixed(2)) === Number(el.value)
              ? set.load
              : C.parseLoad(Number(el.value))
            : Number(el.value);
    if (['load', 'reps', 'duration', 'distance'].includes(key)) set.edited = true;
    if (key === 'done' && set.done) {
      try {
        validateDraft({...draft, exercises: [{...item, sets: [set]}]}, {requireTracking: true});
      } catch (err) {
        el.checked = false;
        if (error) error.textContent = err.message;
        return true;
      }
      if (needsWeight(exerciseById(item.exerciseId), set) && !noWeightOk.has(set.id)) {
        noWeightOk.add(set.id);
        el.checked = false;
        if (error) error.textContent = 'No weight entered. Add the weight you used, or tick Done again to save without it.';
        row.querySelector('[data-set-field="load"]')?.focus();
        return true;
      }
    }
    if (set.done && !hasObservation(set, item.exerciseId)) {
      set.done = false;
      row.querySelector('[data-set-field="done"]').checked = false;
    }
    if (key === 'done' && set.done) {
      C.startRest(restFor(draft, item, set));
      celebrate(C, item, set);
    }
    row.classList.toggle('is-complete', set.done);
    row.classList.toggle('is-record', !!(set.done && liveRecord(C.state, item, set)));
    row.closest('[data-exercise-editor]').querySelector('[data-set-count]').textContent =
      item.sets.filter(s => s.done).length + '/' + item.sets.length + ' sets complete';
  }
  let stored = false;
  try {
    validateDraft(draft, {editing: true});
    if (JSON.stringify(draft) === JSON.stringify(C.state.draft)) return true;
    C.state.draft = draft;
    stored = true;
    if (status) status.textContent = 'Saving…';
    if (e.type === 'input' && el.type !== 'checkbox') {
      queueDraftSave(C);
      return true;
    }
    await flushDraftSave();
    await C.persistDraft();
    if (status) status.textContent = 'Saved';
  } catch (err) {
    if (error) error.textContent = err.message;
    if (status) status.textContent = 'Not saved · check this field';
    if (stored) C.render();
    throw err;
  }
  return true;
}

// A workout open for more than 6 hours was left running (finished the next morning, say): its length isn't known, so none is
// saved rather than a 14-hour session in the summary and the year's total.
const MAX_MINUTES = 360;
export function completedSession(d, now = Date.now()) {
  validateDraft(d, {requireTracking: true});
  const session = structuredClone(d);
  session.exercises = session.exercises
    .filter(e => e.sets.some(s => s.done))
    .map(({suggest, ...e}) => ({...e, sets: e.sets.filter(s => s.done).map(({edited, ...s}) => s)}));
  const minutes = Math.max(1, Math.round((now - d.startedAt) / 60000));
  session.durationMinutes = d.editingId ? d.durationMinutes : minutes > MAX_MINUTES ? null : minutes;
  delete session.editingId;
  return session;
}

// A just-ticked set that beats every earlier set of the exercise gets a toast and a short buzz. Used by the list view and focus mode.
function celebrate(C, item, set) {
  const r = liveRecord(C.state, item, set);
  if (!r) return null;
  toast('New record · ' + (exerciseById(item.exerciseId)?.name || '') + ' · ' + shortRecord({...r, set}, C));
  try {
    navigator.vibrate?.([40, 30, 90]);
  } catch {
    /* Optional. */
  }
  return r;
}
