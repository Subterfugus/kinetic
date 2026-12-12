// All derived metrics are pure functions. See scientific-methodology.md and offline evidence.
import {exerciseById} from './data.js';
// Date.parse is slow and trend maths calls this for every pair of records, so results are memoised per date string.
const days = new Map();
export const dayNumber = d => {
  let n = days.get(d);
  if (n === undefined) {
    if (days.size > 50000) days.clear();
    n = Date.parse(d + 'T12:00:00Z') / 86400000;
    days.set(d, n);
  }
  return n;
};
// Oldest first; and one decimal, the precision weights and grams are kept and shown to.
export const byDate = (a, b) => a.date.localeCompare(b.date);
export const round1 = v => Math.round(v * 10) / 10;
export const addDays = (d, n) => new Date((dayNumber(d) + n) * 86400000).toISOString().slice(0, 10);
export const within = (date, end, days) => date <= end && dayNumber(date) > dayNumber(end) - days;
export function dailyCalories(entries, completeDays = [], end, days = 30) {
  const dates = Array.from({length: days}, (_, i) => addDays(end, i - days + 1)),
    wanted = new Set(dates),
    byDate = new Map(),
    complete = new Set(completeDays);
  for (const x of entries) if (wanted.has(x.date)) byDate.set(x.date, (byDate.get(x.date) ?? 0) + x.kcal);
  return dates.map(date => ({date, value: byDate.get(date) ?? 0, complete: complete.has(date), logged: byDate.has(date)}));
}
// Each value is the mean of the weigh-ins dated within the `days` days ending on that entry's date (same-day entries included).
// Entries are sorted, so the window is a contiguous run found with two pointers instead of a filter per entry.
export function smoothWeight(entries, days = 7) {
  const sorted = [...entries].sort(byDate);
  let lo = 0,
    hi = 0;
  return sorted.map(e => {
    const at = dayNumber(e.date);
    while (hi < sorted.length && sorted[hi].date <= e.date) hi++;
    while (lo < hi && !(at - dayNumber(sorted[lo].date) < days)) lo++;
    let sum = 0;
    for (let i = lo; i < hi; i++) sum += sorted[i].kg;
    return {date: e.date, value: sum / (hi - lo), observations: hi - lo};
  });
}
export function regression(points) {
  if (points.length < 3) return null;
  const origin = dayNumber(points[0].date),
    x = points.map(p => dayNumber(p.date) - origin),
    y = points.map(p => p.value),
    mx = x.reduce((a, b) => a + b) / x.length,
    my = y.reduce((a, b) => a + b) / y.length,
    ss = x.reduce((a, v) => a + (v - mx) ** 2, 0);
  if (!ss) return null;
  const slope = x.reduce((a, v, i) => a + (v - mx) * (y[i] - my), 0) / ss,
    intercept = my - slope * mx,
    residual = y.reduce((a, v, i) => a + (v - intercept - slope * x[i]) ** 2, 0);
  return {
    slope,
    intercept,
    standardError: Math.sqrt(residual / Math.max(1, x.length - 2) / ss),
    span: Math.max(...x) - Math.min(...x),
    n: x.length
  };
}
export function weightTrend(entries, end, days = 28) {
  const e = entries.filter(x => within(x.date, end, days));
  const r = regression(e.map(x => ({date: x.date, value: x.kg})).sort(byDate));
  return r && r.span >= 14 && r.n >= 5 ? {...r, weekly: r.slope * 7} : null;
}
export function rmr({age, height, sex}, kg) {
  if (!(age >= 19 && age <= 78 && height >= 100 && height <= 250 && kg >= 25 && kg <= 400 && ['male', 'female'].includes(sex))) return null;
  return 10 * kg + 6.25 * height - 5 * age + (sex === 'male' ? 5 : -161);
}
export function tdee(profile, kg) {
  if (profile.measuredTdee > 0) return {value: profile.measuredTdee, method: 'User-supplied maintenance estimate'};
  const rest = rmr(profile, kg);
  return rest ? {value: rest * profile.activity, rmr: rest, method: 'Mifflin–St Jeor × selected activity factor (heuristic)'} : null;
}
// Body weight for energy estimates: the 7-day mean of weigh-ins, unless the Settings weight was edited on or after the latest weigh-in's date. Logging a weigh-in clears that edit date, so a same-day weigh-in wins.
export function currentWeight(state) {
  const w = [...(state.weights || [])].sort(byDate),
    last = w.at(-1),
    p = state.profile;
  if (p.weight > 0 && (!last || (p.weightDate && p.weightDate >= last.date))) return {kg: p.weight, source: 'profile'};
  if (!last) return null;
  const m = smoothWeight(w).at(-1);
  return {kg: m.value, source: m.observations > 1 ? 'trend' : 'weigh-in', date: last.date};
}
// Automatic daily calorie target: maintenance adjusted for the goal. Starting-point conventions from the cited reviews, not prescriptions. Fat loss: 20% below maintenance, at most 500 kcal (helms2014; murphy2022 found larger deficits blunted lean-mass gains). Muscle gain: a small surplus, 10% for beginners and 5% for trained lifters (iraki2019; helms2023 found a 5% surplus built muscle as well as 15% with less fat). Recomposition: 10% below maintenance. Never below the resting estimate, and a deficit never goes under 1,200 kcal (1,500 for a male body), the least a weight-loss diet is set at without medical supervision (jensen2013), unless maintenance itself is lower. With a BMI under 18.5 (underweight) no deficit is set. A reached target weight returns to maintenance.
// With no sex chosen, the midpoint of the male (+5) and female (−161) constants still gives a usable estimate.
// Maintenance estimate: tdee(), or with sex unset the average of the male and female equations (they differ by a constant 166 kcal).
export function energyEstimate(p, kg) {
  const e = tdee(p, kg);
  if (e || ['male', 'female'].includes(p.sex)) return e;
  const m = rmr({...p, sex: 'male'}, kg);
  if (!m) return null;
  const rest = m - 83;
  return {
    value: rest * p.activity,
    rmr: rest,
    method: 'Mifflin–St Jeor (average of the male and female versions) × activity factor',
    average: true
  };
}
export function calorieGoal(state) {
  const p = state.profile,
    w = currentWeight(state);
  const e = energyEstimate(p, w?.kg),
    average = !!e?.average;
  if (!e)
    return {
      ready: false,
      reason:
        p.measuredTdee > 0
          ? ''
          : !(p.age >= 19 && p.age <= 78)
            ? 'Add your age (19 to 78) in Settings.'
            : !p.height
              ? 'Add your height in Settings.'
              : !w
                ? 'Add your weight in Settings or log a weigh-in.'
                : 'Complete your profile in Settings.'
    };
  const m = e.value,
    reached =
      p.targetWeight > 0 &&
      w &&
      (p.goal === 'fat-loss' ? w.kg <= p.targetWeight + 0.01 : p.goal === 'muscle-growth' ? w.kg >= p.targetWeight - 0.01 : false);
  const bmi = w && p.height > 0 ? w.kg / (p.height / 100) ** 2 : null,
    under = bmi !== null && bmi < 18.5 && ['fat-loss', 'recomposition'].includes(p.goal);
  let delta = 0,
    label = 'Maintenance for your goal';
  if (under) label = 'Maintenance (BMI under 18.5, so no deficit)';
  else if (!reached && p.goal === 'fat-loss') {
    delta = -Math.min(500, m * 0.2);
    label = 'Fat loss (20% less, max 500)';
  } else if (!reached && p.goal === 'muscle-growth') {
    const r = p.experience === 'beginner' ? 0.1 : 0.05;
    delta = m * r;
    label = 'Muscle gain (' + r * 100 + '% more)';
  } else if (!reached && p.goal === 'recomposition') {
    delta = -m * 0.1;
    label = 'Recomposition (10% less)';
  } else if (reached) label = 'Target weight reached: maintenance';
  let value = m + delta;
  const floor = e.rmr || rmr(p, w?.kg);
  if (floor && value < floor) {
    value = floor;
    label += ' (raised to your resting estimate)';
  }
  const least = Math.min(m, p.sex === 'male' ? 1500 : 1200);
  if (delta < 0 && value < least) {
    value = least;
    label +=
      value >= m ? ' (no deficit: maintenance is under the unsupervised minimum)' : ' (raised to the minimum without medical supervision)';
  }
  value = Math.min(10000, Math.max(500, Math.round(value / 10) * 10));
  return {ready: true, value, maintenance: m, delta: value - m, label, method: e.method, weight: w, average};
}
// Keeps an automatic target in step with the profile and weigh-ins. A custom target is left alone. calorieTarget is null until it can
// be calculated or is typed; older journals started at an invented 2,000, which is cleared while nothing backs it.
export function syncCalorieTarget(state) {
  if (state.profile.calorieMode === 'manual') return false;
  const g = calorieGoal(state);
  if (!g.ready) {
    if (state.profile.calorieTarget !== 2000) return false;
    state.profile.calorieTarget = null;
    return true;
  }
  if (g.value === state.profile.calorieTarget) return false;
  state.profile.calorieTarget = g.value;
  return true;
}
export function adaptiveMaintenance(state, end) {
  const complete = state.calorieDays || [],
    daily = dailyCalories(state.calories, complete, end, 28).filter(x => x.complete),
    weights = state.weights.filter(x => within(x.date, end, 28)),
    trend = weightTrend(weights, end, 28),
    latest = [...weights].sort(byDate).at(-1);
  if (daily.length < 24 || weights.length < 8 || !trend || trend.span < 21)
    return {ready: false, reason: 'Needs at least 24 complete calorie days and 8 weigh-ins spanning 21 days in the last 28 days.'};
  const average = daily.reduce((a, b) => a + b.value, 0) / daily.length;
  if (Math.abs(trend.weekly) > (latest?.kg || 70) * 0.001)
    return {
      ready: false,
      reason: 'Weight is changing. Intake alone cannot establish maintenance; review the trend and adjust gradually.',
      average,
      weekly: trend.weekly
    };
  return {
    ready: true,
    value: average,
    method: 'Average recorded intake during approximately stable weight',
    reason: 'Observed maintenance heuristic, not a measurement. Complete records, stable activity and fluid balance are assumed.',
    days: daily.length,
    weekly: trend.weekly
  };
}
// One estimate everywhere (Training, Goals, programs): Epley with logged reps in reserve added back; an unrated set counts as 0 in reserve, which errs low. Capped at 10 reps: linear equations like Epley shouldn't be used past 10 (reynolds2006; lesuer1997), so a set of more than 10 has no estimate, and reserve counts only up to 10 in total (10 reps at 2 in reserve is estimated as 10), which errs low.
export function e1rm(load, reps, rir = 0) {
  if (!(load > 0) || !(reps >= 1) || !Number.isInteger(reps) || reps > 10) return null;
  const r = reps + Math.min(Math.max(rir ?? 0, 0), 10 - reps);
  return r <= 1 ? load : load * (1 + r / 30);
}
export function resistanceMetricsEligible(exerciseId) {
  const e = exerciseById(exerciseId);
  return (
    !!e &&
    e.category === 'strength' &&
    e.tracking === 'reps-load' &&
    !e.equipment.some(x => ['band', 'bodyweight', 'cable', 'machine'].includes(x))
  );
}
export function hasObservation(s, exerciseId) {
  const tracking = exerciseById(exerciseId)?.tracking;
  return tracking === 'duration' ? s.duration > 0 : tracking === 'duration-distance' ? s.duration > 0 || s.distance > 0 : s.reps > 0;
}
export const workSets = e => e.sets.filter(s => s.done && !s.warmup && hasObservation(s, e.exerciseId));
// sets is the count shown everywhere: a set is 1 for an exercise's main muscles and half for muscles that assist.
export function muscleStats(sessions, exercises, groups, end, days = 7) {
  const result = Object.fromEntries(groups.map(g => [g.id, {primary: 0, secondary: 0, days: new Set(), last: null, history: []}]));
  for (const session of sessions) {
    if (!within(session.date, end, days)) continue;
    for (const item of session.exercises) {
      const ex = exercises.find(e => e.id === item.exerciseId);
      if (!ex || ex.category !== 'strength') continue;
      const sets = workSets(item).length;
      for (const [role, ids] of [
        ['primary', ex.primary],
        ['secondary', ex.secondary]
      ])
        for (const id of ids) {
          if (!result[id] || !sets) continue;
          result[id][role] += sets;
          result[id].days.add(session.date);
          if (!result[id].last || session.date > result[id].last) result[id].last = session.date;
          result[id].history.push({sessionId: session.id, date: session.date, exerciseId: ex.id, sets, role});
        }
    }
  }
  return Object.fromEntries(
    Object.entries(result).map(([id, v]) => [id, {...v, sets: v.primary + v.secondary / 2, frequency: v.days.size, days: [...v.days]}])
  );
}
export function performance(sessions, exerciseId) {
  return sessions
    .filter(s => s.exercises.some(e => e.exerciseId === exerciseId))
    .sort(byDate)
    .flatMap(s => {
      const items = s.exercises.filter(e => e.exerciseId === exerciseId),
        sets = items.flatMap(workSets);
      if (!sets.length) return [];
      const loads = sets.map(x => x.load).filter(x => Number.isFinite(x)),
        reps = sets.map(x => x.reps).filter(x => x > 0),
        estimates = resistanceMetricsEligible(exerciseId) ? sets.map(x => e1rm(x.load, x.reps, x.rir)).filter(x => x !== null) : [];
      const targets = [...new Set(items.map(x => x.targetReps).filter(x => Number.isInteger(x) && x > 0))];
      return [
        {
          date: s.date,
          sessionId: s.id,
          load: loads.length ? Math.max(...loads) : null,
          reps: reps.length ? Math.max(...reps) : null,
          volume: sets.some(x => Number.isFinite(x.load) && x.reps > 0)
            ? sets.reduce((a, x) => a + (x.load ?? 0) * (x.reps ?? 0), 0)
            : null,
          e1rm: estimates.length ? Math.max(...estimates) : null,
          target: targets.length === 1 ? targets[0] : null,
          sets
        }
      ];
    });
}
export function progression(sessions, exerciseId, explicitTarget) {
  if (!resistanceMetricsEligible(exerciseId))
    return {ready: false, message: 'There are no weight suggestions for machine, cable, band, bodyweight or timed exercises.'};
  const history = performance(sessions, exerciseId);
  if (history.length < 2) return {ready: false, message: 'Log this exercise in two workouts to get a suggestion.'};
  const recent = history.slice(-2),
    target = explicitTarget ?? recent[1].target ?? 12,
    consistent = explicitTarget !== undefined || recent.every(p => (p.target ?? 12) === target);
  if (!consistent)
    return {
      ready: false,
      target,
      message: 'Your last two workouts had different rep targets. Use the same target twice to get a suggestion.'
    };
  const loads = recent.map(p => p.sets.map(s => s.load)),
    same = loads.every(ls => ls.every(l => l > 0 && Math.abs(l - loads[0][0]) < 0.01)),
    exceeded = recent.every(p => p.sets.length >= 2 && p.sets.every(s => s.reps >= target + 1 && s.rir !== null && s.rir >= 1));
  if (!same || !exceeded) return {ready: false, target, message: 'Keep this weight and try for one more rep.'};
  return {
    ready: true,
    target,
    load: loads[0][0] * 1.025,
    message: 'You beat ' + target + ' reps with reps to spare in your last two workouts.'
  };
}
export function lastSets(sessions, exerciseId) {
  const s = sessions
    .filter(s => s.exercises.some(e => e.exerciseId === exerciseId && workSets(e).length))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startedAt || 0) - (b.startedAt || 0))
    .at(-1);
  return s ? {date: s.date, sets: s.exercises.filter(e => e.exerciseId === exerciseId).flatMap(workSets)} : null;
}
export const hrmax = age => (age >= 18 && age <= 100 ? 208 - 0.7 * age : null);
export function hrBands(age, measured) {
  const max = measured > 0 ? measured : hrmax(age);
  return max
    ? {
        max,
        moderate: [Math.round(0.5 * max), Math.round(0.7 * max)],
        vigorous: [Math.round(0.7 * max), Math.round(0.85 * max)],
        method: measured
          ? 'User-entered HRmax with AHA percent bands'
          : 'Tanaka age estimate with AHA percent bands' + (age > 81 ? ' (less certain past 81, the oldest age in its data)' : '')
      }
    : null;
}
export function metEnergy(met, kg, minutes) {
  return met >= 1 && kg > 0 && minutes > 0 ? {gross: (met * kg * minutes) / 60, net: ((met - 1) * kg * minutes) / 60} : null;
}
export function bodyComposition(kg, percentage) {
  return kg > 0 && percentage > 0 && percentage < 75 ? {fat: (kg * percentage) / 100, lean: kg * (1 - percentage / 100)} : null;
}
export const kgToLb = kg => kg / 0.45359237;
export const lbToKg = lb => lb * 0.45359237;
export const cmToIn = cm => cm / 2.54;
export const inToCm = inch => inch * 2.54;
