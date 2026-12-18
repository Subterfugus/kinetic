import {exerciseById, equipmentLabels} from './data.js';
import {calorieGoal, currentWeight, performance, workSets, lbToKg, addDays, byDate, kgToLb} from './science.js';
import {programById, buildProgram, nextTarget, plannedNext, loadStep, defaultReps, available, workingLoad, recoveryPlan, deloading, rangeText} from './programs.js';
import {assisted} from './records.js';
import {buildGoal, paceCheck, goalStatus, fmtTime} from './goals.js';
import {cleanEntry, calorieFloor, MEAL_NAMES} from './nutrition.js';
import {MACRO_TARGETS, PROGRAM_DAY_LIMIT, validDate, validateDraft, validateState} from './validation.js';
import {num, dateLabel} from './ui.js';
import {uid} from './store.js';

import {foodHash, applyPatches, same, canon, hash} from './coach-undo.js';

// ---------- Changes the coach proposes ----------
// To records that already exist (the kinetic-changes card). Pure functions: read the model's JSON, work out what each change would do
// to the journal as it is now, and build small patches that can be applied and undone. Model output is untrusted: only the change
// types and fields below are read, every value goes through the rules the app uses for the same edit by hand, and nothing here saves
// (coach.js applies a patch after the person approves it).
export const CHANGE_LIMIT = 30;
const EDIT_LIMIT = 30,
  MANY = 60;
const GOALS = {
  'fat-loss': 'Fat loss',
  maintenance: 'Maintenance',
  'muscle-growth': 'Muscle growth',
  strength: 'Strength',
  endurance: 'Endurance',
  general: 'General fitness',
  recomposition: 'Recomposition',
  mobility: 'Mobility'
};
const LEVELS = {beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced'},
  REPS = {balanced: 'Balanced', lower: 'Lower reps, heavier', higher: 'Higher reps, lighter'};

const fail = message => {
  throw Error(message);
};
const given = v => v !== undefined && v !== null && v !== '';
const short = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const plain = s =>
  String(s || '')
    .replace(/\s*\[\[[a-z0-9_-]{2,60}\]\]/gi, '')
    .trim();
const day = d => dateLabel(d, {weekday: 'short', month: 'short', day: 'numeric'});
const name = id => exerciseById(id)?.name || 'An exercise';
const isNormal = s => !s.program?.deload;

// ---------- Ids ----------
// The journal's ids are long, so the digest shows the first 8 characters when no other record of that kind shares them.
export function shortIds(list) {
  const count = new Map();
  for (const r of list) count.set(r.id.slice(0, 8), (count.get(r.id.slice(0, 8)) || 0) + 1);
  return id => (id.length > 8 && count.get(id.slice(0, 8)) === 1 ? id.slice(0, 8) : id);
}
function find(list, id) {
  if (typeof id !== 'string' || id.length < 1 || id.length > 100) return null;
  const exact = list.find(r => r.id === id);
  if (exact || id.length < 8) return exact || null;
  const near = list.filter(r => r.id.startsWith(id));
  return near.length === 1 ? near[0] : null;
}

// ---------- Reading the card ----------
// Field kinds: n number, s short text, d date, e exercise id, ids/dates lists. Anything else in the JSON is ignored.
const FIELDS = {
  'food-edit': {id: 's', kcal: 'n', protein: 'n', carbs: 'n', fat: 'n', fiber: 'n', name: 's', meal: 's', date: 'd'},
  'food-delete': {id: 's'},
  targets: {kcal: 'auto', protein: 'n', carbs: 'n', fat: 'n', fiber: 'n'},
  'routine-edit': {id: 's', name: 's', rest: 'n', edits: 'edits'},
  'routine-delete': {id: 's'},
  'program-session': {session: 'n', edits: 'edits'},
  'program-switch': {program: 's'},
  'program-next': {session: 'n'},
  'program-recovery': {on: 'b'},
  'program-end': {},
  'schedule-add': {routineId: 's', dates: 'dates', date: 'd'},
  'schedule-move': {id: 's', date: 'd'},
  'schedule-delete': {ids: 'ids', id: 's'},
  'next-load': {exerciseId: 'e', load: 'n', reps: 'n'},
  'weigh-in-edit': {id: 's', weight: 'n', date: 'd'},
  'weigh-in-delete': {id: 's'},
  'goal-edit': {id: 's', target: 'any', reps: 'n', distance: 'n', deadline: 'none', note: 's'},
  'goal-delete': {id: 's'},
  'workout-edit': {id: 's', sets: 'sets'},
  profile: {days: 'n', experience: 's', goal: 's', repPreference: 's', addEquipment: 'ids', removeEquipment: 'ids'}
};
export const CHANGE_TYPES = Object.keys(FIELDS);
const number = v => {
  const x = typeof v === 'string' && v.trim() && v.length < 24 ? Number(v) : v;
  return typeof x === 'number' && Number.isFinite(x) ? x : fail('A number in this change can’t be read.');
};
const repRange = v => {
  const r = (Array.isArray(v) ? v.slice(0, 2) : [v]).map(number).map(Math.round);
  if (!r.length || r.some(x => x < 1 || x > 100)) fail('Reps must be from 1 to 100.');
  return [Math.min(...r), Math.max(...r)];
};
const OPS = ['swap', 'set', 'add', 'remove', 'move'];
const READ = {
  n: number,
  s: v => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, 400) : fail('A text in this change can’t be read.')),
  b: v => v === true || v === 'true',
  any: v => (typeof v === 'string' ? v.trim().slice(0, 20) : number(v)),
  auto: v => (v === 'auto' ? 'auto' : number(v)),
  d: v => (validDate(v) ? v : fail('A date in this change isn’t valid.')),
  none: v => (v === 'none' ? 'none' : READ.d(v)),
  e: v => (exerciseById(v) ? v : fail('That exercise isn’t in the library.')),
  ids: v =>
    Array.isArray(v) && v.length <= MANY
      ? v.filter(x => typeof x === 'string').map(x => x.slice(0, 100))
      : fail('A list in this change can’t be read.'),
  dates: v => (Array.isArray(v) && v.length <= MANY ? [...new Set(v.map(READ.d))].sort() : fail('A list in this change can’t be read.')),
  sets: v => {
    if (!Array.isArray(v) || !v.length || v.length > MANY) fail('The sets in this change can’t be read.');
    return v.map(s => {
      const x = {exerciseId: READ.e(s?.exerciseId), set: Math.round(number(s?.set))};
      for (const k of ['load', 'reps', 'rir']) if (given(s[k])) x[k] = number(s[k]);
      return x;
    });
  },
  edits: v => {
    if (!Array.isArray(v) || !v.length || v.length > EDIT_LIMIT) fail('The exercise changes can’t be read.');
    return v.map(e => {
      if (!OPS.includes(e?.op)) fail('An exercise change isn’t one Kinetic knows.');
      const x = {op: e.op, exerciseId: READ.e(e.exerciseId)};
      if (e.op === 'swap') x.to = READ.e(e.to);
      if (e.op === 'move') x.to = Math.round(number(e.to));
      if (given(e.at)) x.at = Math.round(number(e.at));
      if (given(e.reps)) x.reps = repRange(e.reps);
      for (const k of ['sets', 'seconds', 'rir', 'rest', 'load']) if (given(e[k])) x[k] = number(e[k]);
      return x;
    });
  }
};
// → {title, changes}, or null when the JSON holds no list of changes. A change that can't be read keeps its place with an error.
export function readChanges(o) {
  if (!Array.isArray(o?.changes) || !o.changes.length) return null;
  return {
    title: short(o.title, 100),
    extra: Math.max(0, o.changes.length - CHANGE_LIMIT),
    changes: o.changes.slice(0, CHANGE_LIMIT).map(c => {
      const type = typeof c?.type === 'string' && Object.hasOwn(FIELDS, c.type) ? c.type : null,
        why = short(c?.why, 600);
      if (!type) return {type: '', why, error: 'This isn’t a change Kinetic can make.'};
      const x = {type, why};
      try {
        for (const [k, kind] of Object.entries(FIELDS[type])) if (Object.hasOwn(c, k) && given(c[k])) x[k] = READ[kind](c[k]);
      } catch (error) {
        return {type, why, error: error.message};
      }
      return x;
    })
  };
}

const edit = (list, before, after) => ({list, id: before.id, before, after});
const drop = (state, list, before) => ({list, id: before.id, before, after: null, at: state[list].indexOf(before)});
const add = (list, after) => ({list, id: after.id, before: null, after});
// As on the Calories page, editing a day's food takes off its Complete mark.
const reopen = (state, dates) => {
  const days = [...new Set(dates)].filter(d => state.calorieDays.includes(d));
  return days.length ? [{days, food: Object.fromEntries(days.map(d => [d, foodHash(state, d)]))}] : [];
};

// ---------- Describing ----------
const unit = ctx => {
  const imp = ctx.show === 'imperial';
  return {
    w: imp ? 'lb' : 'kg',
    d: imp ? 'mi' : 'km',
    load: kg => num(imp ? kgToLb(kg) : kg, 1) + ' ' + (imp ? 'lb' : 'kg'),
    dist: km => num(imp ? km / 1.609344 : km, 1) + ' ' + (imp ? 'mi' : 'km')
  };
};
// What the model wrote is in the units of the question it answered.
const toKg = (v, ctx) => (ctx.units === 'imperial' ? lbToKg(v) : v);
const restText = s => (s >= 60 ? Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0') + ' min' : s + ' s');
const doseParts = (i, u) => ({
  dose: i.reps ? i.sets + ' × ' + rangeText(i.reps) : i.sets + ' × ' + (i.seconds || 30) + ' s',
  rir: Number.isInteger(i.rir) ? i.rir + ' in reserve' : '',
  rest: Number.isFinite(i.rest) ? 'rest ' + restText(i.rest) : '',
  load: i.load > 0 ? 'starting at ' + u.load(i.load) : ''
});
const doseText = (i, u) => Object.values(doseParts(i, u)).filter(Boolean).join(' · ');
const listText = a => a.join(', ') || 'Nothing';
// An automatic calorie target follows the profile and the goal weight, so a change to those says what it does to the target.
function targetEffect(state, patches) {
  if (state.profile.calorieMode === 'manual') return [];
  const next = {...state};
  applyPatches(next, patches);
  const open = next.goals.filter(g => g.type === 'weight' && !g.achieved).sort(byDate).at(-1);
  if (open) next.profile = {...next.profile, targetWeight: open.target};
  const a = state.profile.calorieTarget,
    g = calorieGoal(next),
    b = g.ready ? g.value : a;
  return a && b && a !== b ? [`Your automatic calorie target follows: ${num(a, 0)} → ${num(b, 0)} kcal.`] : [];
}

// ---------- Exercise lists (routines and program sessions) ----------
const fromRoutine = e => ({
  exerciseId: e.exerciseId,
  sets: e.sets,
  reps: e.reps > 0 ? (e.range ? [...e.range] : [e.reps, e.reps]) : null,
  seconds: e.reps > 0 ? null : e.duration || 30,
  rir: e.rir ?? null,
  rest: e.rest ?? null,
  load: e.load ?? null,
  note: e.note || ''
});
const toRoutine = i => {
  const x = {exerciseId: i.exerciseId, sets: i.sets, reps: i.reps ? i.reps[0] : 0};
  if (i.reps && i.reps[1] > i.reps[0]) x.range = i.reps;
  if (!i.reps) x.duration = i.seconds;
  for (const k of ['rir', 'rest', 'load']) if (i[k] !== null && i[k] !== undefined) x[k] = i[k];
  if (i.note) x.note = i.note;
  return x;
};
const whole = (v, lo, hi, label) => {
  const x = Math.round(v);
  return x >= lo && x <= hi ? x : fail(`${label} must be from ${num(lo)} to ${num(hi)}.`);
};
function setDose(item, e, ctx, {state, program}) {
  const ex = exerciseById(item.exerciseId),
    timed = ex.tracking !== 'reps-load';
  if (e.sets !== undefined) item.sets = whole(e.sets, 1, 20, 'Sets');
  if (e.reps && !timed) item.reps = e.reps;
  if (e.seconds !== undefined && timed) item.seconds = whole(e.seconds, 1, 7200, 'Seconds');
  if (e.rir !== undefined) item.rir = whole(e.rir, 0, 5, 'Reps in reserve');
  if (e.rest !== undefined) item.rest = whole(e.rest, 0, 1800, 'Rest');
  if (e.load !== undefined) {
    // A lift that has been logged takes its load from its last workout, so a load written here would never be used.
    if (program || lastDone(state, item.exerciseId)) fail(`${ex.name} takes its load from your logged workouts, not from the plan.`);
    const kg = toKg(e.load, ctx);
    if (timed || !(kg > 0 && kg <= 1000)) fail('That load can’t be used.');
    item.load = kg;
  }
}
// Applies the edits to a copy of the list and says what each one does.
function editList(source, edits, ctx, {state, program = false}) {
  const items = source.map(i => ({...i})),
    lines = [],
    u = unit(ctx),
    where = program ? 'session' : 'routine',
    have = state.profile.equipment,
    missing = new Set();
  const spot = (v, max) => whole(v, 1, max, 'Position') - 1;
  const fresh = (id, e, like) => {
    const ex = exerciseById(id),
      timed = ex.tracking !== 'reps-load';
    if (program && timed) fail(`${ex.name} is timed, so it can’t go in a program session.`);
    if (items.some(i => i.exerciseId === id)) fail(`${ex.name} is already in this ${where}.`);
    if (!available(ex, have)) missing.add(ex.name);
    const item = {
      exerciseId: id,
      sets: like?.sets ?? 3,
      reps: timed ? null : (like?.reps ?? defaultReps(ex)),
      seconds: timed ? (like?.seconds ?? 30) : null,
      rir: like?.rir ?? (program ? 2 : null),
      rest: like?.rest ?? (program ? 90 : null),
      load: null,
      note: '',
      ...(program ? {main: false} : {})
    };
    setDose(item, e, ctx, {state, program});
    return item;
  };
  for (const e of edits) {
    if (e.op === 'add') {
      const item = fresh(e.exerciseId, e, null),
        to = e.at === undefined ? items.length : spot(e.at, items.length + 1);
      items.splice(to, 0, item);
      lines.push({label: name(e.exerciseId), from: 'Not in the ' + where, to: doseText(item, u)});
      continue;
    }
    const i = items.findIndex(x => x.exerciseId === e.exerciseId);
    if (i < 0) fail(`${name(e.exerciseId)} isn’t in this ${where}.`);
    const item = items[i];
    if (e.op === 'remove') {
      items.splice(i, 1);
      lines.push({label: name(e.exerciseId), from: doseText(item, u), to: 'Removed'});
    } else if (e.op === 'move') {
      const to = spot(e.to, items.length);
      if (to !== i) {
        items.splice(to, 0, ...items.splice(i, 1));
        lines.push({label: name(e.exerciseId), from: 'Exercise ' + (i + 1), to: 'Exercise ' + (to + 1)});
      }
    } else if (e.op === 'swap') {
      const next = fresh(e.to, e, item);
      items[i] = next;
      lines.push({label: 'Exercise ' + (i + 1), from: name(e.exerciseId) + ', ' + doseText(item, u), to: name(e.to) + ', ' + doseText(next, u)});
    } else {
      const next = {...item};
      setDose(next, e, ctx, {state, program});
      items[i] = next;
      const a = doseParts(item, u),
        b = doseParts(next, u),
        keys = Object.keys(b).filter(k => a[k] !== b[k]);
      if (keys.length)
        lines.push({
          label: name(e.exerciseId),
          from: keys.map(k => a[k] || 'no ' + {rir: 'reps in reserve set', rest: 'own rest', load: 'starting load'}[k]).join(' · '),
          to: keys.map(k => b[k]).join(' · ')
        });
    }
  }
  if (!items.length) fail(`That would leave the ${where} empty. Delete it instead.`);
  const notes = missing.size ? [`Needs equipment that isn’t in your Settings: ${[...missing].join(', ')}.`] : [];
  return {items, lines, notes};
}

// ---------- Lifts ----------
const lastDone = (state, id) => performance(state.sessions.filter(isNormal), id).at(-1) || null;
// The sets, reps and reserve a lift is trained with: the active program, else a saved routine, else its last workout.
export function slotFor(state, id) {
  const ex = exerciseById(id);
  if (!ex || ex.tracking !== 'reps-load') return null;
  if (state.program) {
    const built = buildProgram(state.program.templateId, state.profile, state.program.custom),
      order = [...built.days.slice(state.program.next), ...built.days.slice(0, state.program.next)];
    for (const d of order) {
      const i = d.items.find(x => x.exerciseId === id);
      if (i) return {exerciseId: id, sets: i.sets, reps: i.reps, rir: i.rir, from: d.name, program: true};
    }
  }
  const soon = new Set(state.schedule.map(x => x.routineId)),
    routines = [...state.routines].reverse().sort((a, b) => soon.has(b.id) - soon.has(a.id));
  for (const r of routines) {
    const e = r.exercises.find(x => x.exerciseId === id && x.reps > 0);
    if (e) return {exerciseId: id, sets: e.sets, reps: e.range || [e.reps, e.reps], rir: e.rir ?? 2, from: r.name};
  }
  const done = state.sessions.filter(s => isNormal(s) && s.exercises.some(e => e.exerciseId === id && workSets(e).length)).sort(byDate).at(-1),
    item = done?.exercises.find(e => e.exerciseId === id && workSets(e).length);
  if (!item) return null;
  return {
    exerciseId: id,
    sets: workSets(item).length,
    reps: item.range || (item.targetReps > 0 ? [item.targetReps, item.targetReps] : defaultReps(ex)),
    rir: item.targetRir ?? 2,
    from: ''
  };
}
// Working sets of one exercise in a workout, in the order the digest numbers them from 1.
export const listedSets = (session, id) => session.exercises.filter(e => e.exerciseId === id).flatMap(workSets);
const repsAt = (p, load) => {
  const top = p.sets.filter(s => load === null || (Number.isFinite(s.load) && Math.abs(s.load - load) < 0.01)).map(s => s.reps);
  return Math.min(...top.filter(r => r > 0));
};

// ---------- One change ----------
const record = (state, list, id, what) => find(state[list], id) || fail(`This ${what} isn’t in your journal.`);
const program = state => state.program || fail('No program is running.');
const session = (state, n) => {
  const days = buildProgram(program(state).templateId, state.profile, state.program.custom).days,
    i = whole(n ?? NaN, 1, days.length, 'Session') - 1;
  return {i, day: days[i], days};
};
const cleanSlot = i => ({exerciseId: i.exerciseId, sets: i.sets, reps: [...i.reps], rir: i.rir, rest: i.rest, main: !!i.main});
const foodLine = e =>
  [num(e.kcal) + ' kcal', e.protein != null && 'P ' + num(e.protein) + ' g', e.carbs != null && 'C ' + num(e.carbs) + ' g', e.fat != null && 'F ' + num(e.fat) + ' g']
    .filter(Boolean)
    .join(' · ');

// Each entry: watch(state, change, ctx) is what the change depends on (compared to tell whether it is out of date), and
// plan(state, change, ctx) returns {kind, title, lines, notes?, patches}. Either throws a readable Error when it can't be done.
const KINDS = {
  'food-edit': {
    watch: (s, c) => find(s.calories, c.id),
    plan(s, c) {
      const old = record(s, 'calories', c.id, 'food entry'),
        next = {
          id: old.id,
          ...cleanEntry({
            ...old,
            ...Object.fromEntries(['kcal', 'protein', 'carbs', 'fat', 'fiber', 'meal', 'date'].filter(k => given(c[k])).map(k => [k, c[k]])),
            ...(given(c.name) ? {description: c.name} : {})
          })
        },
        g = v => (v == null ? 'not recorded' : num(v, 0) + ' g'),
        lines = [
          ['Name', old.description || 'No name', next.description],
          ['Day', day(old.date), day(next.date)],
          ['Meal', MEAL_NAMES[old.meal] || 'Not set', MEAL_NAMES[next.meal] || 'Not set'],
          ['Calories', num(old.kcal) + ' kcal', num(next.kcal) + ' kcal'],
          ['Protein', g(old.protein), g(next.protein)],
          ['Carbs', g(old.carbs), g(next.carbs)],
          ['Fat', g(old.fat), g(next.fat)],
          ['Fiber', g(old.fiber), g(next.fiber)]
        ],
        days = reopen(s, [old.date, next.date]);
      return {
        kind: 'Food entry',
        title: (old.description || 'Entry') + ', ' + day(old.date),
        lines,
        notes: days.length ? ['The day is no longer marked complete, as after any edit.'] : [],
        patches: same('calories', old, next) ? [] : [...days, edit('calories', old, next)]
      };
    }
  },
  'food-delete': {
    watch: (s, c) => find(s.calories, c.id),
    plan(s, c) {
      const old = record(s, 'calories', c.id, 'food entry'),
        days = reopen(s, [old.date]);
      return {
        kind: 'Food entry',
        title: (old.description || 'Entry') + ', ' + day(old.date),
        lines: [['', foodLine(old), 'Deleted']],
        notes: days.length ? ['The day is no longer marked complete, as after any edit.'] : [],
        patches: [...days, drop(s, 'calories', old)]
      };
    }
  },
  targets: {
    // An automatic calorie target moves with each weigh-in, so only its mode counts.
    watch: (s, c) =>
      Object.entries(TARGETS)
        .filter(([k]) => c[k] !== undefined)
        .map(([, f]) => (f === 'calorieTarget' ? [s.profile.calorieMode, s.profile.calorieMode === 'manual' ? s.profile[f] : null] : s.profile[f])),
    plan(s, c) {
      const p = s.profile,
        lines = [],
        patches = [],
        set = (k, v) => canon(p[k]) !== canon(v) && patches.push({path: ['profile', k], before: p[k] ?? null, after: v});
      let kcal = p.calorieTarget;
      if (c.kcal === 'auto') {
        const g = calorieGoal({...s, profile: {...p, calorieMode: 'auto'}});
        if (!g.ready) fail('An automatic calorie target needs your age, height and weight in Settings.');
        kcal = g.value;
        lines.push(['Calories', p.calorieTarget ? num(p.calorieTarget) + ' kcal' : 'Not set', 'Automatic, ' + num(kcal) + ' kcal']);
        if (p.calorieMode !== 'auto') {
          set('calorieMode', 'auto');
          set('calorieTarget', kcal);
        }
      } else if (c.kcal !== undefined) {
        const floor = calorieFloor(p);
        kcal = Math.round(c.kcal);
        if (kcal < floor)
          fail(`${num(kcal)} kcal is below ${num(floor)} kcal, the usual floor without medical supervision, so it can’t be applied here.`);
        if (kcal > 10000) fail('That calorie target is too high.');
        lines.push(['Calories', p.calorieTarget ? num(p.calorieTarget) + ' kcal' : 'Not set', num(kcal) + ' kcal']);
        if (kcal !== p.calorieTarget) {
          set('calorieTarget', kcal);
          set('calorieMode', 'manual');
        }
      }
      for (const [k, f] of Object.entries(TARGETS)) {
        if (k === 'kcal' || c[k] === undefined) continue;
        const [lo, hi] = MACRO_TARGETS[f] || [20, 500],
          v = whole(c[k], lo, hi, k[0].toUpperCase() + k.slice(1));
        if (k === 'fat' && kcal > 0 && v * 9 < 0.2 * kcal)
          fail(`${num(v)} g of fat is under 20% of ${num(kcal)} kcal, the low end of the accepted range, so it can’t be applied here.`);
        lines.push([k[0].toUpperCase() + k.slice(1), p[f] ? num(p[f]) + ' g' : 'Not set', num(v) + ' g']);
        set(f, v);
      }
      if (!lines.length) fail('No targets were given.');
      return {kind: 'Daily targets', title: '', lines, patches};
    }
  },
  'routine-edit': {
    watch: (s, c) => find(s.routines, c.id),
    plan(s, c, ctx) {
      const old = record(s, 'routines', c.id, 'routine'),
        next = structuredClone(old),
        lines = [];
      let notes = [];
      if (given(c.name)) {
        if (c.name.length > 100) fail('Keep the name to 100 characters.');
        next.name = c.name;
        lines.push(['Name', old.name, next.name]);
      }
      if (c.rest !== undefined) {
        next.restSeconds = whole(c.rest, 0, 1800, 'Rest');
        lines.push(['Rest between sets', restText(old.restSeconds), restText(next.restSeconds)]);
      }
      if (c.edits) {
        const r = editList(old.exercises.map(fromRoutine), c.edits, ctx, {state: s});
        // Exercises that weren't touched keep their record exactly.
        next.exercises = r.items.map(i => old.exercises.find(e => canon(fromRoutine(e)) === canon(i)) || toRoutine(i));
        lines.push(...r.lines);
        notes = r.notes;
      }
      return {kind: 'Routine', title: old.name, lines, notes, patches: same('routines', old, next) ? [] : [edit('routines', old, next)]};
    }
  },
  'routine-delete': {
    watch: (s, c) => find(s.routines, c.id),
    plan(s, c) {
      const old = record(s, 'routines', c.id, 'routine'),
        rows = s.schedule.filter(x => x.routineId === old.id);
      return {
        kind: 'Routine',
        title: old.name,
        lines: [['', listText(old.exercises.map(e => name(e.exerciseId))), 'Deleted']],
        notes: rows.length ? [`Also takes ${rows.length} scheduled ${rows.length === 1 ? 'session' : 'sessions'} off your calendar.`] : [],
        patches: [...rows.map(x => drop(s, 'schedule', x)).reverse(), drop(s, 'routines', old)]
      };
    }
  },
  'program-session': {
    watch: (s, c) => s.program && {id: s.program.templateId, from: s.program.startedAt, items: session(s, c.session).day.items.map(cleanSlot)},
    plan(s, c, ctx) {
      const {i, day: d} = session(s, c.session),
        source = d.items.map(cleanSlot);
      if (!c.edits) fail('No exercise changes were given.');
      const {items, lines, notes} = editList(source, c.edits, ctx, {state: s, program: true});
      if (items.length > PROGRAM_DAY_LIMIT) fail('That is too many exercises for one session.');
      const after = items.map(cleanSlot);
      return {
        kind: 'Program session',
        title: d.name,
        lines,
        notes,
        patches: canon(source) === canon(after) ? [] : [{path: ['program', 'custom', String(i)], before: s.program.custom?.[i] ?? null, after}]
      };
    }
  },
  'program-switch': {
    watch: s => s.program && {...s.program},
    plan(s, c, ctx) {
      const t = programById(c.program) || fail('That isn’t one of Kinetic’s programs.'),
        old = s.program;
      return {
        kind: 'Program',
        title: t.name,
        lines: [['Active program', old ? programById(old.templateId).name : 'None', t.name]],
        notes: old && old.templateId !== t.id ? ['Your week count starts again. Workout history is kept.'] : [],
        patches:
          old?.templateId === t.id
            ? []
            : [{path: ['program'], before: old, after: {templateId: t.id, startedAt: ctx.today, next: 0, completed: 0, deloadUntil: null}}]
      };
    }
  },
  'program-next': {
    watch: s => s.program && {...s.program},
    plan(s, c) {
      const {i, day: d, days} = session(s, c.session);
      return {
        kind: 'Program',
        title: programById(s.program.templateId).name,
        lines: [['Next session', days[s.program.next].name, d.name]],
        patches: i === s.program.next ? [] : [{path: ['program', 'next'], before: s.program.next, after: i}]
      };
    }
  },
  'program-recovery': {
    watch: s => s.program && {...s.program},
    plan(s, c) {
      const p = program(s),
        now = deloading(p),
        scheduled = !now && !!recoveryPlan(p),
        after = c.on ? p.completed + programById(p.templateId).perWeek : null;
      return {
        kind: 'Program',
        title: programById(p.templateId).name,
        lines: [['Recovery week', scheduled ? 'Scheduled' : now ? 'On' : 'Off', c.on ? 'On: the same loads, half the sets' : 'Off']],
        notes: scheduled && c.on ? ['This replaces your scheduled recovery week with one starting now.'] : [],
        patches: !scheduled && now === !!c.on ? [] : [
          {path: ['program', 'deloadUntil'], before: p.deloadUntil ?? null, after},
          ...(p.recovery ? [{path: ['program', 'recovery'], before: p.recovery, after: null}] : [])
        ]
      };
    }
  },
  'program-end': {
    watch: s => s.program && {...s.program},
    plan(s) {
      const p = program(s);
      return {
        kind: 'Program',
        title: programById(p.templateId).name,
        lines: [['Active program', programById(p.templateId).name, 'None']],
        notes: ['Workout history is kept.'],
        patches: [{path: ['program'], before: p, after: null}]
      };
    }
  },
  'schedule-add': {
    watch: (s, c) => ({routine: find(s.routines, c.routineId)?.id, days: s.schedule.filter(x => datesOf(c).includes(x.date))}),
    plan(s, c, ctx) {
      const r = record(s, 'routines', c.routineId, 'routine'),
        dates = datesOf(c),
        lines = [],
        gone = [],
        added = [];
      if (!dates.length) fail('No days were given.');
      for (const d of dates) {
        scheduleDay(d, ctx);
        const there = s.schedule.filter(x => x.date === d);
        if (there.length === 1 && there[0].routineId === r.id) continue;
        lines.push([day(d), listText(there.map(x => routineName(s, x))), r.name]);
        // The calendar holds one session a day, so what is there is replaced.
        gone.push(...there.map(x => drop(s, 'schedule', x)));
        added.push(add('schedule', {id: uid(), date: d, routineId: r.id}));
      }
      // Last row first, so an undo puts them back in their places from the top.
      return {kind: 'Calendar', title: r.name, lines, patches: [...gone.sort((a, b) => b.at - a.at), ...added]};
    }
  },
  'schedule-move': {
    watch: (s, c) => ({row: find(s.schedule, c.id), day: s.schedule.filter(x => x.date === c.date)}),
    plan(s, c, ctx) {
      const old = record(s, 'schedule', c.id, 'scheduled session');
      if (!c.date) fail('No day was given.');
      scheduleDay(c.date, ctx);
      const there = s.schedule.filter(x => x.date === c.date && x.id !== old.id);
      return {
        kind: 'Calendar',
        title: routineName(s, old),
        lines: [['Day', day(old.date), day(c.date)]],
        notes: there.length ? [`Replaces ${listText(there.map(x => routineName(s, x)))} on that day.`] : [],
        patches:
          old.date === c.date ? [] : [...there.map(x => drop(s, 'schedule', x)).reverse(), edit('schedule', old, {...old, date: c.date})]
      };
    }
  },
  'schedule-delete': {
    watch: (s, c) => rowIds(c).map(id => find(s.schedule, id)),
    plan(s, c) {
      const rows = [...new Set(rowIds(c).map(id => record(s, 'schedule', id, 'scheduled session')))].sort(byDate);
      if (!rows.length) fail('No scheduled sessions were given.');
      return {
        kind: 'Calendar',
        title: rows.length === 1 ? routineName(s, rows[0]) : rows.length + ' scheduled sessions',
        lines: rows.map(x => [day(x.date), routineName(s, x), 'Nothing']),
        patches: rows.map(x => drop(s, 'schedule', x)).sort((a, b) => b.at - a.at)
      };
    }
  },
  'next-load': {
    watch(s, c) {
      const last = lastDone(s, c.exerciseId),
        p = plannedNext(s.nextLoads, s.sessions, c.exerciseId);
      return last && {after: last.sessionId, sets: last.sets.map(x => [x.load, x.reps]), planned: p && [p.load, p.reps]};
    },
    plan(s, c, ctx) {
      const ex = exerciseById(c.exerciseId) || fail('That exercise isn’t in the library.'),
        u = unit(ctx),
        last = lastDone(s, ex.id),
        slot = slotFor(s, ex.id);
      if (ex.tracking !== 'reps-load') fail('Next loads are for exercises counted in reps.');
      if (!last || !slot) fail(`${ex.name} has no logged workout to go from yet.`);
      const was = workingLoad(last, ex.id),
        help = assisted(ex.id),
        low = repsAt(last, was);
      let load = null;
      if (c.load !== undefined) {
        load = toKg(c.load, ctx);
        if (!(load > 0)) fail('That load can’t be used.');
        if (was === null) fail(`${ex.name} was last done without a load, so there is nothing to go up from.`);
        // A load meant as last time's lands a hair off when it goes through pounds.
        if (Math.abs(load - was) < 0.06) load = was;
        const step = Math.max(was * 0.1, loadStep(ex, ctx.show));
        if (help && load < was - step - 0.05) fail('Reduce assistance in smaller steps.');
        if (!help && load > was + step + 0.05) fail(`${u.load(load)} is more than 10% above last time’s ${u.load(was)}. Go up in smaller steps.`);
        if (!help && load < was * 0.5) fail(`${u.load(load)} is less than half of last time’s ${u.load(was)}.`);
      } else if (was) load = was;
      const rule = nextTarget(slot, s.sessions, {units: ctx.show}),
        moved = load !== null && load !== was,
        reps = c.reps !== undefined ? whole(c.reps, 1, 100, 'Reps') : moved ? slot.reps[0] : rule.reps,
        say = (kg, r) => (kg > 0 ? u.load(kg) + ' × ' : '') + r + (kg > 0 ? '' : ' reps'),
        done = last.sets.filter(x => (x.load || 0) === (was || 0)).map(x => x.reps).slice(0, 10),
        up = moved ? (help ? load < was : load > was) : reps > low,
        down = moved ? (help ? load > was : load < was) : reps < low,
        old = s.nextLoads.find(x => x.exerciseId === ex.id),
        live = plannedNext(s.nextLoads, s.sessions, ex.id),
        next = {id: uid(), date: ctx.today, exerciseId: ex.id, load, reps, after: last.sessionId, note: plain(c.why).slice(0, 300)},
        ruled = !(Math.abs((rule.load || 0) - (load || 0)) < 0.06 && rule.reps === reps);
      return {
        kind: up ? 'Go up' : down ? 'Go down' : 'Hold',
        title: ex.name,
        lines: [[help ? 'Assistance' : 'Next workout', say(was, done.join(', ') || low) + ' last time', say(load, reps)]],
        notes: [
          ...(ruled ? [`Kinetic’s own rule would use ${say(rule.load, rule.reps)}.`] : []),
          ...(slot.program && (ctx.recovery || deloading(s.program))
            ? [s.program?.recovery?.load < 100
              ? 'Your recovery plan has its own load targets. This change starts after it.'
              : 'A recovery week keeps last time’s loads, so this starts after it.']
            : [])
        ],
        patches:
          live && Math.abs((live.load || 0) - (load || 0)) < 0.06 && live.reps === reps
            ? []
            : [...(old ? [drop(s, 'nextLoads', old)] : []), add('nextLoads', next)]
      };
    }
  },
  'weigh-in-edit': {
    watch: (s, c) => find(s.weights, c.id),
    plan(s, c, ctx) {
      const old = record(s, 'weights', c.id, 'weigh-in'),
        u = unit(ctx),
        next = {...old, ...(c.weight !== undefined ? {kg: toKg(c.weight, ctx)} : {}), ...(c.date ? {date: c.date} : {})};
      if (!(next.kg >= 25 && next.kg <= 400)) fail(`Enter a weight between ${u.load(25)} and ${u.load(400)}.`);
      if (next.date > ctx.today) fail('A weigh-in can’t be in the future.');
      if (s.weights.some(x => x.id !== old.id && x.date === next.date)) fail(`There is already a weigh-in for ${day(next.date)}.`);
      const p = s.profile,
        patches = [edit('weights', old, next)];
      if (p.weightDate && next.date >= p.weightDate) patches.push({path: ['profile', 'weightDate'], before: p.weightDate, after: null});
      return {
        kind: 'Weigh-in',
        title: day(old.date),
        lines: [
          ['Weight', u.load(old.kg), u.load(next.kg)],
          ['Day', day(old.date), day(next.date)]
        ],
        patches: same('weights', old, next) ? [] : patches
      };
    }
  },
  'weigh-in-delete': {
    watch: (s, c) => find(s.weights, c.id),
    plan(s, c, ctx) {
      const old = record(s, 'weights', c.id, 'weigh-in');
      return {kind: 'Weigh-in', title: day(old.date), lines: [['', unit(ctx).load(old.kg), 'Deleted']], patches: [drop(s, 'weights', old)]};
    }
  },
  'goal-edit': {
    watch: (s, c) => strip(find(s.goals, c.id)),
    plan(s, c, ctx) {
      const old = record(s, 'goals', c.id, 'goal'),
        u = unit(ctx),
        kg = v => (v === undefined ? old.target : toKg(number(v), ctx)),
        fd = new FormData(),
        set = (k, v) => fd.set(k, String(v ?? ''));
      set('type', old.type);
      set('deadline', c.deadline === 'none' ? '' : c.deadline || old.deadline || '');
      set('note', plain(c.note) || old.note || '');
      if (old.type === 'lift') {
        set('exerciseId', old.exerciseId);
        set('liftTarget', kg(c.target));
        set('reps', c.reps ?? old.reps ?? 1);
      } else if (old.type === 'weight') set('weightTarget', kg(c.target));
      else if (old.type === 'run') {
        set('activity', old.activity || 'Running');
        set('distance', c.distance === undefined ? old.distance : ctx.units === 'imperial' ? c.distance * 1.609344 : c.distance);
        set('runTarget', c.target === undefined ? fmtTime(old.target) : c.target);
      } else set('perWeek', c.target ?? old.target);
      // The Goals dialog's own builder, given values already in kg and km.
      const keep = v => v,
        next = buildGoal(fd, old, {state: s, parseLoad: keep, parseWeight: keep, parseDist: keep, weightUnit: () => u.w}, ctx.today),
        pace = next.type === 'run' || next.type === 'habit' ? null : paceCheck(next, goalStatus(next, s, ctx.today).current, s.profile, ctx.today);
      if (next.type === 'weight' && pace?.level === 'fast') fail(pace.message);
      const what = g =>
          g.type === 'lift'
            ? `${u.load(g.target)} × ${g.reps || 1}`
            : g.type === 'weight'
              ? u.load(g.target)
              : g.type === 'run'
                ? `${u.dist(g.distance)} in ${fmtTime(g.target)}`
                : `${g.target} workouts a week`,
        patches = same('goals', old, next) ? [] : [edit('goals', old, next)];
      return {
        kind: 'Goal',
        title: goalName(old),
        lines: [
          ['Target', what(old), what(next)],
          ['Deadline', old.deadline ? day(old.deadline) : 'None', next.deadline ? day(next.deadline) : 'None'],
          ['Note', old.note || 'None', next.note || 'None']
        ],
        notes: [...(pace && pace.level !== 'ok' ? [pace.message] : []), ...(next.type === 'weight' ? targetEffect(s, patches) : [])],
        patches
      };
    }
  },
  'goal-delete': {
    watch: (s, c) => strip(find(s.goals, c.id)),
    plan(s, c, ctx) {
      const old = record(s, 'goals', c.id, 'goal'),
        u = unit(ctx);
      return {
        kind: 'Goal',
        title: goalName(old),
        lines: [['', old.type === 'lift' || old.type === 'weight' ? 'Target ' + u.load(old.target) : 'Active', 'Deleted']],
        patches: [drop(s, 'goals', old)]
      };
    }
  },
  'workout-edit': {
    watch(s, c) {
      const w = find(s.sessions, c.id);
      return w && {id: w.id, sets: (c.sets || []).map(x => listedSets(w, x.exerciseId)[x.set - 1] || null)};
    },
    plan(s, c, ctx) {
      const old = record(s, 'sessions', c.id, 'workout'),
        u = unit(ctx),
        next = structuredClone(old),
        say = x => `${x.load > 0 ? u.load(x.load) + ' × ' : ''}${x.reps} reps${x.rir != null ? ', ' + num(x.rir, 1) + ' in reserve' : ''}`;
      if (s.draft?.editingId === old.id) fail('This workout is open for editing. Finish or cancel that first.');
      if (!c.sets) fail('No sets were given.');
      const lines = c.sets.map(e => {
        const set = listedSets(next, e.exerciseId)[e.set - 1];
        if (!set) fail(`This workout has no set ${e.set} of ${name(e.exerciseId)}.`);
        if (exerciseById(e.exerciseId).tracking !== 'reps-load') fail('Only sets counted in reps can be corrected here.');
        const from = say(set);
        if (e.load !== undefined) {
          const kg = toKg(e.load, ctx);
          if (!(kg >= 0 && kg <= 1000)) fail('That load can’t be used.');
          set.load = kg;
        }
        if (e.reps !== undefined) set.reps = whole(e.reps, 1, 1000, 'Reps');
        if (e.rir !== undefined) {
          if (!(e.rir >= 0 && e.rir <= 10)) fail('Reps in reserve must be from 0 to 10.');
          set.rir = e.rir;
        }
        return [`${name(e.exerciseId)}, set ${e.set}`, from, say(set)];
      });
      validateDraft(next, {requireTracking: true});
      return {
        kind: 'Logged workout',
        title: old.name + ', ' + day(old.date),
        lines,
        patches: same('sessions', old, next) ? [] : [edit('sessions', old, next)]
      };
    }
  },
  profile: {
    watch: (s, c) =>
      ['days', 'experience', 'goal', 'repPreference'].filter(k => c[k] !== undefined).map(k => s.profile[k]).concat(c.addEquipment || c.removeEquipment ? [s.profile.equipment] : []),
    plan(s, c, ctx) {
      const p = s.profile,
        lines = [],
        patches = [],
        set = (k, label, v, show = x => x) => {
          lines.push([label, show(p[k]), show(v)]);
          if (canon(p[k]) !== canon(v)) patches.push({path: ['profile', k], before: p[k], after: v});
        },
        pick = (v, map, label) => (Object.hasOwn(map, v) ? v : fail(`That isn’t one of the choices for ${label}.`));
      if (c.days !== undefined) set('days', 'Training days a week', whole(c.days, 1, 7, 'Training days'), String);
      if (c.experience !== undefined) set('experience', 'Experience', pick(c.experience, LEVELS, 'experience'), v => LEVELS[v]);
      if (c.goal !== undefined) {
        const kg = currentWeight(s)?.kg;
        pick(c.goal, GOALS, 'the goal');
        if (c.goal === 'fat-loss' && kg > 0 && p.height > 0 && kg / (p.height / 100) ** 2 < 18.5)
          fail('Your weight is below a BMI of 18.5 (underweight) for your height, so a fat-loss goal can’t be set here.');
        set('goal', 'Goal', c.goal, v => GOALS[v]);
      }
      if (c.repPreference !== undefined) set('repPreference', 'Rep ranges', pick(c.repPreference, REPS, 'rep ranges'), v => REPS[v]);
      if (c.addEquipment || c.removeEquipment) {
        const all = [...(c.addEquipment || []), ...(c.removeEquipment || [])];
        if (all.some(x => !Object.hasOwn(equipmentLabels, x))) fail('That equipment isn’t one Kinetic knows.');
        const next = Object.keys(equipmentLabels).filter(
          x => x === 'bodyweight' || (p.equipment.includes(x) || c.addEquipment?.includes(x)) && !c.removeEquipment?.includes(x)
        );
        if (canon([...next].sort()) !== canon([...p.equipment].sort()))
          set('equipment', 'Equipment', next, v => listText(v.filter(x => x !== 'bodyweight').map(x => equipmentLabels[x])));
      }
      if (!lines.length) fail('No settings were given.');
      return {kind: 'Settings', title: '', lines, notes: targetEffect(s, patches), patches};
    }
  }
};
const TARGETS = {kcal: 'calorieTarget', protein: 'proteinTarget', carbs: 'carbTarget', fat: 'fatTarget', fiber: 'fiberTarget'};
const strip = g => g && {...g, achieved: null};
const datesOf = c => c.dates || (c.date ? [c.date] : []);
const rowIds = c => c.ids || (c.id ? [c.id] : []);
const routineName = (s, x) => s.routines.find(r => r.id === x.routineId)?.name || 'A routine';
const scheduleDay = (d, ctx) => {
  if (d < ctx.today) fail('Sessions can’t be scheduled in the past.');
  if (d > addDays(ctx.today, 366)) fail('That day is more than a year away.');
};
const goalName = g =>
  g.type === 'lift' ? name(g.exerciseId) : g.type === 'weight' ? 'Body weight' : g.type === 'run' ? g.activity || 'Running' : 'Weekly habit';

// ctx: {today, units: the units the model wrote in, show: the units the person uses now}
// What a change would do now: {kind, title, lines:[{label, from, to}], notes, patches}, or {kind, error}. No patches: nothing to change.
export function planChange(state, change, ctx) {
  if (change.error) return {kind: 'Change', error: change.error};
  try {
    const p = KINDS[change.type].plan(state, change, ctx),
      lines = p.lines.map(l => (Array.isArray(l) ? {label: l[0], from: String(l[1]), to: String(l[2])} : l));
    return {...p, lines: lines.filter(l => l.from !== l.to), notes: p.notes || []};
  } catch (error) {
    return {kind: 'Change', error: error.message};
  }
}
// A short fingerprint of the records a change depends on, or null when they don't exist.
export function fingerprint(state, change) {
  if (change.error) return null;
  let v;
  try {
    v = KINDS[change.type].watch(state, change);
  } catch {
    v = null;
  }
  return v === null || v === undefined ? null : hash(canon(v));
}
// status: same (already so); stale (its record was edited, deleted or logged again since the reply); refused; ready.
// basis: the fingerprint taken from the journal the coach answered from. undefined means it isn't known yet (a streaming reply).
export function reviewChange(state, change, basis, ctx) {
  const plan = planChange(state, change, ctx);
  if (!plan.error && !plan.patches.length) return {status: 'same', plan};
  if (!change.error && basis !== undefined && basis !== fingerprint(state, change)) return {status: 'stale', plan};
  return {status: plan.error ? 'refused' : 'ready', plan};
}

// Applies the changes numbered in `picks` to the live journal, in order, checking the whole journal after each with the same rule a
// save uses. `bases` are checked before anything is applied; one that fails is left out and the rest still go through.
// Returns {done: [{index, plan}], failed: [{index, message}]}. The caller saves.
export function applyChanges(state, changes, picks, bases, ctx) {
  const ready = picks.filter(i => changes[i] && reviewChange(state, changes[i], bases[i], ctx).status === 'ready'),
    done = [],
    failed = [];
  let trial = {...state, photos: []};
  for (const i of ready) {
    const plan = planChange(trial, changes[i], ctx);
    if (plan.error || !plan.patches.length) {
      failed.push({index: i, message: plan.error || 'It is already like that.'});
      continue;
    }
    const next = {...trial};
    try {
      applyPatches(next, plan.patches);
      validateState(next);
    } catch (error) {
      failed.push({index: i, message: error.message});
      continue;
    }
    trial = next;
    done.push({index: i, plan});
  }
  for (const d of done) applyPatches(state, d.plan.patches);
  return {done, failed};
}
