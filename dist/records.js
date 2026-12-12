// Personal records, shared by the live "New record" badge in a workout, the summary after finishing, and the year in review.
// A record compares completed working sets (warm-ups never count) with every earlier working set of the same exercise.
// The first time an exercise is logged sets the baseline: there is nothing to beat yet, so it is never a record.
import {exerciseById} from './data.js';
import {workSets, e1rm, resistanceMetricsEligible} from './science.js';

// Kinds, most impressive first. Only the first that applies is shown as a set's headline.
const KINDS = {
  load: 'Heaviest weight',
  assist: 'Least assistance',
  reps: 'Most reps at this weight',
  max: 'Best estimated 1-rep max',
  duration: 'Longest time'
};
// On an assisted machine the number is the help the machine gives, so less is harder: those records run the other way.
export const assisted = id => id === 'assisted-pull-up-machine';
const EPS = 1e-9;
const sessionOrder = (a, b) => a.date.localeCompare(b.date) || (a.startedAt || 0) - (b.startedAt || 0);

// Running bests of a list of working sets, so checking a set doesn't rescan the whole history. reps maps each load to the most reps done with it.
export function bests(sets = []) {
  const b = {n: 0, duration: 0, heaviest: 0, lightest: Infinity, e1rm: 0, reps: new Map()};
  for (const s of sets) addBest(b, s);
  return b;
}
function addBest(b, s) {
  const load = s.load > 0 ? s.load : 0;
  b.n++;
  b.duration = Math.max(b.duration, s.duration || 0);
  b.heaviest = Math.max(b.heaviest, load);
  if (s.reps > 0) b.lightest = Math.min(b.lightest, load);
  if (load > 0) b.e1rm = Math.max(b.e1rm, e1rm(s.load, s.reps, s.rir) ?? 0);
  if (s.reps > 0) b.reps.set(load, Math.max(b.reps.get(load) || 0, s.reps));
  return b;
}
const copyBests = b => ({...b, reps: new Map(b.reps)});

// Records one set would set against `prior` (earlier working sets of the same exercise, as a list or as bests()). Returns [] when nothing is beaten.
export function setRecords(exerciseId, set, prior) {
  const e = exerciseById(exerciseId),
    b = Array.isArray(prior) ? bests(prior) : prior;
  if (!e || !b.n || set.warmup) return [];
  if (e.tracking !== 'reps-load') {
    if (!(set.duration > 0)) return [];
    return b.duration > 0 && set.duration > b.duration + EPS ? [{kind: 'duration', value: set.duration, previous: b.duration}] : [];
  }
  if (!(set.reps > 0)) return [];
  const out = [],
    load = set.load > 0 ? set.load : 0,
    heaviest = b.heaviest;
  // Assisted: less help than ever, else most reps with this much help or less.
  if (assisted(exerciseId)) {
    if (b.lightest < Infinity && load < b.lightest - EPS) return [{kind: 'assist', value: load, previous: b.lightest}];
    let best = 0;
    for (const [l, r] of b.reps) if (l <= load + EPS && r > best) best = r;
    return best > 0 && set.reps > best ? [{kind: 'reps', value: set.reps, load, previous: best, assist: true}] : [];
  }
  if (load > 0 && load > heaviest + EPS) out.push({kind: 'load', value: load, previous: heaviest > 0 ? heaviest : null});
  if (load > 0 && resistanceMetricsEligible(exerciseId)) {
    const now = e1rm(load, set.reps, set.rir);
    if (now !== null && b.e1rm > 0 && now > b.e1rm + EPS) out.push({kind: 'max', value: now, previous: b.e1rm});
  }
  // Most reps at this weight or heavier. Needs an earlier set at least this heavy, otherwise it is a weight record instead.
  if (!out.some(r => r.kind === 'load')) {
    let best = 0;
    for (const [l, r] of b.reps) if (l >= load - EPS && r > best) best = r;
    if (best > 0 && set.reps > best) out.push({kind: 'reps', value: set.reps, load, previous: best});
  }
  const order = Object.keys(KINDS);
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

// Earlier working sets of one exercise: every finished workout except `skipId` (the workout being edited), plus `extra` sets.
export function priorSets(sessions, exerciseId, {skipId = null, before = null, extra = []} = {}) {
  const out = [];
  for (const s of sessions) {
    if (s.id === skipId || (before && sessionOrder(s, before) >= 0)) continue;
    for (const item of s.exercises) if (item.exerciseId === exerciseId) out.push(...workSets(item));
  }
  return out.concat(extra);
}

// Live check while a workout runs: does this ticked set beat history and the sets ticked before it in this workout?
// Returns the headline record or null. Sets later in the workout never count against it, so a badge stays put.
export function liveRecord(state, item, set) {
  const d = state.draft;
  if (!d || !set?.done || set.warmup) return null;
  const earlier = [];
  for (const x of d.exercises) {
    if (x.exerciseId !== item.exerciseId) continue;
    const i = x.sets.findIndex(s => s.id === set.id);
    earlier.push(...workSets(i < 0 ? x : {...x, sets: x.sets.slice(0, i)}));
    if (i >= 0) break;
  }
  // Only workouts before this one count, so a backdated or edited workout matches its summary.
  const history = priorSets(state.sessions, item.exerciseId, {skipId: d.editingId || null, before: d});
  if (!history.length) return null;
  return setRecords(item.exerciseId, set, [...history, ...earlier])[0] || null;
}

// Every record a finished workout set, one entry per exercise with its kinds (best set for each kind).
export function sessionRecords(sessions, session) {
  const ids = [...new Set(session.exercises.map(e => e.exerciseId))],
    out = [];
  for (const id of ids) {
    const e = exerciseById(id);
    if (!e) continue;
    const prior = bests(priorSets(sessions, id, {skipId: session.id, before: session}));
    if (!prior.n) continue;
    const sets = session.exercises.filter(x => x.exerciseId === id).flatMap(workSets),
      found = {},
      running = copyBests(prior);
    // Each set is compared with history and the sets before it in this workout, so a repeated set never counts twice.
    // A candidate must beat history ("was" names the best before this workout) and the sets before it in this workout.
    sets.forEach(set => {
      const vsHistory = setRecords(id, set, prior),
        now = setRecords(id, set, running);
      addBest(running, set);
      for (const r of now) {
        const h = vsHistory.find(x => x.kind === r.kind);
        if (!h) continue;
        const k = r.kind,
          cur = found[k],
          gain = h.value - h.previous;
        if (!cur || (k === 'reps' ? gain > cur.value - cur.previous : k === 'assist' ? r.value < cur.value : r.value > cur.value))
          found[k] = {...h, set};
      }
    });
    const kinds = Object.keys(KINDS)
      .filter(k => found[k])
      .map(k => found[k]);
    if (kinds.length) out.push({exerciseId: id, name: e.name, kinds});
  }
  return out;
}

// Every workout-level record in the journal, oldest first: [{date, sessionId, exerciseId, kinds}].
// Same rule as sessionRecords: a set counts for a kind only if it beats both history and the earlier sets of its own workout.
// Because the workout's running bests only ever rise above history's, that reduces to checks against the running values,
// so this keeps history's bests per exercise and the workout's in a few numbers and one small map, without copying per workout.
const bestAt = (m, load) => {
    let best = 0;
    for (const [l, r] of m) if (l >= load - EPS && r > best) best = r;
    return best;
  },
  bestHelped = (m, load) => {
    let best = 0;
    for (const [l, r] of m) if (l <= load + EPS && r > best) best = r;
    return best;
  };
export function recordTimeline(sessions) {
  const seen = new Map(),
    out = [];
  for (const s of [...sessions].sort(sessionOrder)) {
    const byId = new Map();
    for (const x of s.exercises) {
      const list = byId.get(x.exerciseId) || [];
      for (const set of workSets(x)) list.push(set);
      byId.set(x.exerciseId, list);
    }
    for (const [id, sets] of byId) {
      if (!sets.length) continue;
      let prior = seen.get(id);
      if (!prior) seen.set(id, (prior = bests()));
      const e = exerciseById(id),
        kinds = new Set();
      if (e && prior.n) {
        const timed = e.tracking !== 'reps-load',
          eligible = !timed && resistanceMetricsEligible(id),
          help = assisted(id),
          mine = new Map();
        let heaviest = prior.heaviest,
          lightest = prior.lightest,
          max = prior.e1rm,
          duration = prior.duration;
        for (const set of sets) {
          const load = set.load > 0 ? set.load : 0;
          if (timed) {
            if (set.duration > 0 && prior.duration > 0 && set.duration > duration + EPS) kinds.add('duration');
          } else if (set.reps > 0 && help) {
            if (load < lightest - EPS) kinds.add('assist');
            if (!(load < prior.lightest - EPS)) {
              const before = bestHelped(prior.reps, load);
              if (before > 0 && set.reps > Math.max(before, bestHelped(mine, load))) kinds.add('reps');
            }
          } else if (set.reps > 0) {
            if (load > 0 && load > heaviest + EPS) kinds.add('load');
            if (load > 0 && eligible) {
              const now = e1rm(load, set.reps, set.rir);
              if (now !== null && prior.e1rm > 0 && now > max + EPS) kinds.add('max');
            }
            if (!(load > 0 && load > prior.heaviest + EPS)) {
              const before = bestAt(prior.reps, load);
              if (before > 0 && set.reps > Math.max(before, bestAt(mine, load))) kinds.add('reps');
            }
          }
          heaviest = Math.max(heaviest, load);
          if (set.reps > 0) lightest = Math.min(lightest, load);
          duration = Math.max(duration, set.duration || 0);
          if (load > 0) max = Math.max(max, e1rm(set.load, set.reps, set.rir) ?? 0);
          if (set.reps > 0) mine.set(load, Math.max(mine.get(load) || 0, set.reps));
        }
      }
      for (const set of sets) addBest(prior, set);
      if (kinds.size) out.push({date: s.date, sessionId: s.id, exerciseId: id, kinds: Object.keys(KINDS).filter(k => kinds.has(k))});
    }
  }
  return out;
}

// Short wording for a record, e.g. "100 kg × 5 · heaviest weight (was 97.5)". `C` supplies units.
export function describeRecord(r, C) {
  const L = C.loadUnit(),
    w = v => Number(C.displayLoad(v)).toLocaleString(undefined, {maximumFractionDigits: 1});
  if (r.kind === 'duration') return `${r.value} s · longest time (was ${r.previous} s)`;
  if (r.kind === 'reps')
    return `${r.load > 0 ? w(r.load) + ' ' + L + ' × ' : ''}${r.value} reps · most reps${
      r.assist ? ' at this assistance' : r.load > 0 ? ' at this weight' : ''
    } (was ${r.previous})`;
  const set = r.set ? `${w(r.set.load)} ${L} × ${r.set.reps} · ` : '';
  if (r.kind === 'assist') return `${r.set ? set : w(r.value) + ' ' + L + ' · '}least assistance (was ${w(r.previous)})`;
  if (r.kind === 'load')
    return `${r.set ? set : w(r.value) + ' ' + L + ' · '}heaviest weight${r.previous ? ' (was ' + w(r.previous) + ')' : ''}`;
  return `${set}estimated max ${w(r.value)} ${L} (was ${w(r.previous)})`;
}

// The few words for a toast: "90 kg × 6", "6 reps at 90 kg", "est. max 108 kg", "75 s".
export function shortRecord(r, C) {
  const L = C.loadUnit(),
    w = v => Number(C.displayLoad(v)).toLocaleString(undefined, {maximumFractionDigits: 1});
  if (r.kind === 'duration') return r.value + ' s, longest yet';
  if (r.kind === 'reps') return r.value + ' reps' + (r.load > 0 ? ' at ' + w(r.load) + ' ' + L : '') + ', most yet';
  if (r.kind === 'load') return (r.set ? w(r.set.load) + ' ' + L + ' × ' + r.set.reps : w(r.value) + ' ' + L) + ', heaviest yet';
  if (r.kind === 'assist') return (r.set ? w(r.set.load) + ' ' + L + ' × ' + r.set.reps : w(r.value) + ' ' + L) + ', least assistance yet';
  return 'estimated max ' + w(r.value) + ' ' + L;
}
