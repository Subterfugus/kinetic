// Suggested changes: when a workout starts, any step up (or down) in load or reps is offered in a popup, never applied
// without asking. Until accepted, each exercise starts at what was done last time.
import {exerciseById} from './data.js';
import {performance} from './science.js';
import {plannedNext, sameLoad, workingLoad} from './programs.js';
import {assisted} from './records.js';
import {esc, modal, num, toast} from './ui.js';

// Last session's top load and the fewest reps done at it: the baseline a suggestion is compared with.
export function lastTime(sessions, exerciseId) {
  const last = performance(sessions.filter(s => !s.program?.deload), exerciseId).at(-1);
  if (!last) return null;
  const load = workingLoad(last, exerciseId),
    reps = last.sets
      .filter(s => load === null || sameLoad(s.load, load))
      .map(s => s.reps)
      .filter(r => r > 0);
  return reps.length ? {load, reps: Math.min(...reps)} : null;
}
// The change a target would make, or null when it matches last time.
export function change(prev, target) {
  if (!prev || !target) return null;
  const load = Number.isFinite(target.load) && Number.isFinite(prev.load) && !sameLoad(target.load, prev.load) ? target.load : null,
    reps = target.reps > 0 && target.reps !== prev.reps ? target.reps : null;
  return load === null && reps === null
    ? null
    : {load: target.load ?? prev.load, reps: target.reps > 0 ? target.reps : prev.reps, from: prev};
}
const setAll = (item, load, reps) => {
  for (const s of item.sets)
    if (!s.done) {
      if (Number.isFinite(load)) s.load = load;
      s.reps = reps;
    }
};
// Put an item that already carries its program target back to last time's numbers, keeping the target as a suggestion.
export function holdBack(C, item) {
  const e = exerciseById(item.exerciseId);
  // A next workout approved in the coach isn't asked about again.
  if (e?.tracking !== 'reps-load' || plannedNext(C.state.nextLoads, C.state.sessions, item.exerciseId)) return item;
  const prev = lastTime(C.state.sessions, item.exerciseId),
    c = change(prev, {load: item.targetLoad, reps: item.targetReps});
  if (!c) return item;
  item.suggest = {load: c.load, reps: c.reps, note: (item.why || '').slice(0, 300)};
  setAll(item, prev.load, prev.reps);
  item.targetLoad = prev.load;
  item.targetReps = prev.reps;
  item.why = '';
  return item;
}
const describe = (C, i) => {
  const s = i.suggest,
    f = s.from || lastTime(C.state.sessions, i.exerciseId) || {},
    w = kg => num(C.displayLoad(kg), 1) + ' ' + C.loadUnit(),
    parts = [];
  if (Number.isFinite(s.load) && Number.isFinite(f.load) && !sameLoad(s.load, f.load))
    parts.push((assisted(i.exerciseId) ? 'Assistance ' : '') + w(f.load) + ' → ' + w(s.load));
  if (s.reps !== f.reps) parts.push((f.reps ?? '?') + ' → ' + s.reps + ' reps');
  return parts.join(' · ');
};
// Goes to Training, then runs fn. Changing the page closes any open dialog, so the step-up popup (and focus mode) must open
// after the route change, not before it.
export function onTraining(fn) {
  if (location.hash === '#training') {
    fn();
    return;
  }
  addEventListener('hashchange', fn, {once: true});
  location.hash = 'training';
}
// Offer every pending suggestion in one popup. Ticked ones are applied; the rest stay at last time's numbers.
// Closing it any other way (Keep last time's, the X, Escape) keeps last time's numbers too, so no hidden suggestion is left behind.
export function offerSteps(C) {
  const d = C.state.draft,
    items = d?.exercises.filter(i => i.suggest) || [];
  if (!items.length) return;
  // The title follows the direction: a load reset after two short sessions is not a step up.
  const up = i => {
    const s = i.suggest,
      f = s.from || lastTime(C.state.sessions, i.exerciseId) || {};
    if (Number.isFinite(s.load) && Number.isFinite(f.load) && !sameLoad(s.load, f.load))
      return assisted(i.exerciseId) ? s.load < f.load : s.load > f.load;
    return s.reps >= (f.reps ?? 0);
  };
  const dialog = modal(
    items.every(up) ? 'Ready to step up?' : items.some(up) ? 'Suggested changes' : 'Time to ease off?',
    `<p>Based on your last sessions, Kinetic suggests these changes. Untick any you’d rather keep at last time’s numbers.</p>${items
      .map(
        i =>
          `<label class="check step-row"><input type="checkbox" name="step" value="${esc(i.id)}" checked><span>` +
          `<strong>${esc(exerciseById(i.exerciseId).name)}</strong> · ${esc(describe(C, i))}<br>` +
          `<small>${esc(i.suggest.note)}</small></span></label>`
      )
      .join('')}`,
    async fd => {
      // The draft as it is now: a failed save replaces the journal with the last good copy while this stays open.
      const now = C.state.draft;
      if (!now || now.id !== d.id) return;
      const ticked = new Set(fd.getAll('step'));
      let n = 0;
      for (const i of now.exercises)
        if (i.suggest && ticked.has(i.id)) {
          setAll(i, i.suggest.load, i.suggest.reps);
          i.targetLoad = i.suggest.load ?? i.targetLoad;
          i.targetReps = i.suggest.reps;
          i.why = i.suggest.note;
          n++;
        }
      for (const i of now.exercises) delete i.suggest;
      await C.save(n ? n + ' suggested change' + (n === 1 ? '' : 's') + ' applied' : 'Kept last time’s numbers');
    }
  );
  dialog.querySelector('.modal-footer .primary').textContent = 'Use ticked';
  dialog.querySelector('.modal-footer [data-close]').textContent = 'Keep last time’s';
  dialog.addEventListener(
    'close',
    () => {
      const now = C.state.draft;
      if (now?.id === d.id && now.exercises.some(i => i.suggest)) {
        for (const i of now.exercises) delete i.suggest;
        C.save('Kept last time’s numbers').catch(err => toast(err.message));
      }
    },
    {once: true}
  );
}
