// Warm-up sets for a weighted exercise, built from the first working set's weight.
// The ramp follows Ribeiro 2020 (ribeiro2020warmup): a light set and a set close to the working weight, about 6 reps each at
// 40% and 80% of the working load. A set near the working load beat light sets alone; the 40% + 80% ramp was best for bench press
// and a single 80% set for squat. Heavy loads add a
// 60% step and barbells start with the empty bar; those two steps, the rounding and the rep caps are app conventions.
// Warm-up sets are marked as warm-ups, so they never count as working sets, toward records or toward weight lifted.
import {exerciseById} from './data.js';
import {loadable, loadStep} from './programs.js';
import {newSet} from './training.js';
import {assisted} from './records.js';

const LB = 0.45359237;

// The weight to warm up for: the heaviest working set planned in the exercise, else its target load.
export function workingLoad(item) {
  const loads = item.sets.filter(s => !s.warmup && s.load > 0).map(s => s.load);
  return loads.length ? Math.max(...loads) : item.targetLoad > 0 ? item.targetLoad : null;
}

// Returns [{load (kg), reps}] lightest first, or [] when a warm-up ramp makes no sense (no weight, too light, timed moves).
// `bar` is the bar weight in kg for barbell lifts.
export function warmupPlan(exerciseId, work, {units = 'metric', bar = null, targetReps = 8} = {}) {
  // An assisted machine's number is help, not load: 40% of it would make the warm-up harder than the work.
  const e = exerciseById(exerciseId);
  if (!e || e.tracking !== 'reps-load' || !loadable(e) || assisted(e.id) || !(work > 0)) return [];
  const barbell = e.equipment.includes('barbell'),
    barKg = barbell ? (bar ?? (units === 'imperial' ? 45 * LB : 20)) : 0;
  const step = loadStep(e, units),
    round = kg => Math.round(kg / step) * step,
    reps = Math.max(2, Math.min(6, targetReps || 6));
  const steps = [
    [0.4, reps],
    ...(work >= (units === 'imperial' ? 135 * LB : 60) ? [[0.6, Math.max(2, Math.min(4, reps))]] : []),
    [0.8, Math.max(2, Math.min(reps, Math.ceil(reps / 2) + 1))]
  ];
  const out = [];
  if (barbell && work >= barKg * 1.75) out.push({load: barKg, reps: Math.max(8, reps)});
  for (const [pct, r] of steps) {
    const load = Math.max(barKg, round(work * pct));
    // Skip a step that is no lighter than the work, or no heavier than the step before it.
    if (load <= 0 || load >= work - 1e-9 || (out.length && load <= out.at(-1).load + 1e-9)) continue;
    out.push({load, reps: r});
  }
  return out;
}

// Replaces any unticked warm-up sets at the start of the exercise with a fresh ramp. Returns the number of sets added.
export function addWarmups(item, C) {
  const work = workingLoad(item);
  if (!work) throw Error('Enter the weight for your working sets first, then add warm-ups.');
  const units = C.state.profile.units,
    barShown = C.prefs?.bar?.[units],
    bar = barShown ? (units === 'imperial' ? barShown * LB : barShown) : null;
  const plan = warmupPlan(item.exerciseId, work, {units, bar, targetReps: item.targetReps || item.range?.[0] || 8});
  if (!plan.length) throw Error('This weight is light enough to start with your first working set.');
  item.sets = [...plan.map(p => ({...newSet(p.reps, p.load), warmup: true})), ...item.sets.filter(s => !(s.warmup && !s.done))];
  return plan.length;
}

export const canWarmUp = item => {
  const e = exerciseById(item.exerciseId);
  return !!e && e.tracking === 'reps-load' && loadable(e) && !assisted(e.id);
};
