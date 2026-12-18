import {initialState} from './store.js';
import {exercises, equipmentLabels, exerciseById} from './data.js';
import {programById} from './programs.js';
import {tdee} from './science.js';
import {validateWater, validateWaterProfile} from './hydration.js';
import {validateFast, validateFasting, validateFastProfile} from './fasting.js';
import {checkNutrients, validateNutrientProfile} from './nutrients.js';
const ids = new Set(exercises.map(e => e.id));
function fail(message) {
  throw new Error(message);
}
// Checked with arithmetic instead of a Date round trip: it runs for every record on every load and save.
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export function validDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const y = +v.slice(0, 4),
    m = +v.slice(5, 7),
    d = +v.slice(8);
  return m >= 1 && m <= 12 && d >= 1 && d <= (m === 2 && y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : MONTH_DAYS[m - 1]);
}
function number(v, min, max, label, nullable = false, integer = false) {
  if (nullable && (v === null || v === undefined)) return;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (integer && !Number.isInteger(v)))
    fail(label + ' is outside the allowed range.');
}
function text(v, max, label) {
  if (typeof v !== 'string' || v.length > max) fail(label + ' is invalid or too long.');
}
function id(v) {
  if (typeof v !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(v)) fail('Invalid record identifier.');
}
function record(r, collection) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) fail('Invalid ' + collection + ' record.');
  id(r.id);
  if (!validDate(r.date)) fail('Invalid date in ' + collection + '.');
}
const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
export function noDangerousKeys(v) {
  if (v && typeof v === 'object') {
    for (const key of Object.keys(v)) {
      if (UNSAFE_KEYS.has(key)) fail('Unsafe backup key.');
      const x = v[key];
      if (x && typeof x === 'object') noDangerousKeys(x);
    }
  }
}
// Nutrition (1.15). Calorie entries and saved foods share these rules; nutrition.js uses them for entries it adds (the AI coach, My foods).
// Each macro is absent/null (not recorded) or grams in range. Fiber is not checked against carbohydrate: labels differ on whether carbohydrate includes it.
export const MACRO_MAX = {protein: 1000, carbs: 2000, fat: 1000, fiber: 300},
  MEALS = ['breakfast', 'lunch', 'dinner', 'snack'],
  FOOD_LIMIT = 500;
export const MACRO_TARGETS = {
  carbTarget: [10, 1500, 'Daily carbohydrate target'],
  fatTarget: [10, 500, 'Daily fat target'],
  fiberTarget: [5, 150, 'Daily fiber target']
};
const MACRO_LABELS = {protein: 'Protein', carbs: 'Carbohydrate', fat: 'Fat', fiber: 'Fiber'};
// Extended nutrients (sodium, sugars, saturated fat, six micronutrients; nutrients.js) are optional on the same records.
function macros(r) {
  for (const [k, max] of Object.entries(MACRO_MAX)) number(r[k], 0, max, MACRO_LABELS[k], true);
  checkNutrients(r);
}
export function validateCalorie(c) {
  number(c.kcal, 1, 20000, 'Calories', false, true);
  macros(c);
  text(c.description, 160, 'Calorie description');
  if (![...MEALS, '', null, undefined].includes(c.meal)) fail('Invalid meal.');
}
export function validateFood(f) {
  if (typeof f.name !== 'string' || !f.name.trim()) fail('A saved food needs a name.');
  text(f.name, 100, 'Food name');
  number(f.kcal, 1, 20000, 'Food calories', false, true);
  macros(f);
  if (f.serving !== null && f.serving !== undefined) text(f.serving, 60, 'Serving');
}
// Recipes: each ingredient holds what was used (kcal and macros for that amount, grams when known); servings and the optional
// cooked weight turn the totals into a serving or a gram of the finished dish. fdcId links an ingredient to the food database.
export const RECIPE_LIMIT = 200,
  INGREDIENT_LIMIT = 60;
export function validateRecipe(r) {
  if (typeof r.name !== 'string' || !r.name.trim()) fail('A recipe needs a name.');
  text(r.name, 100, 'Recipe name');
  number(r.servings, 0.1, 100, 'Recipe servings');
  number(r.cooked, 1, 50000, 'Cooked weight', true);
  if (!Array.isArray(r.ingredients) || !r.ingredients.length || r.ingredients.length > INGREDIENT_LIMIT)
    fail('A recipe needs 1 to ' + INGREDIENT_LIMIT + ' ingredients.');
  for (const i of r.ingredients) {
    if (!i || typeof i !== 'object' || Array.isArray(i) || typeof i.name !== 'string' || !i.name.trim())
      fail('Each ingredient needs a name.');
    text(i.name, 100, 'Ingredient name');
    if (i.amount !== undefined && i.amount !== null) text(i.amount, 80, 'Ingredient amount');
    number(i.grams, 0.1, 20000, 'Ingredient weight', true);
    number(i.kcal, 0, 20000, 'Ingredient calories');
    macros(i);
    number(i.fdcId, 1, 1e9, 'Food database reference', true, true);
  }
}
// Saved meals (several separate entries logged together, unlike a recipe, which is one dish logged as one entry). Each item is
// a calorie entry without id, date or meal, checked with the entry rules, so any nutrient an entry may carry is allowed here too.
export const SAVED_MEAL_LIMIT = 200,
  MEAL_ITEM_LIMIT = 30;
export function validateSavedMeal(m) {
  if (typeof m.name !== 'string' || !m.name.trim()) fail('A saved meal needs a name.');
  text(m.name, 100, 'Saved meal name');
  if (![...MEALS, '', null, undefined].includes(m.meal)) fail('Invalid meal.');
  if (!Array.isArray(m.items) || !m.items.length || m.items.length > MEAL_ITEM_LIMIT)
    fail('A saved meal needs 1 to ' + MEAL_ITEM_LIMIT + ' items.');
  for (const i of m.items) {
    if (!i || typeof i !== 'object' || Array.isArray(i) || i.id !== undefined || i.date !== undefined) fail('Invalid saved meal item.');
    validateCalorie(i);
  }
}
export function validateDraft(d, {editing = false, requireTracking = false} = {}) {
  id(d.id);
  text(d.name, 100, 'Workout name');
  if (d.editingId !== undefined && d.editingId !== null) id(d.editingId);
  // A completed workout can outlive its schedule entry.
  if (d.scheduleId !== undefined && d.scheduleId !== null) id(d.scheduleId);
  number(d.startedAt, 0, 8.64e15, 'Workout start time', true);
  if (!validDate(d.date)) fail('Choose a valid workout date.');
  if (!Array.isArray(d.exercises) || d.exercises.length > 100) fail('Invalid workout exercises.');
  for (const e of d.exercises) {
    id(e.id);
    if (!ids.has(e.exerciseId)) fail('Unknown exercise identifier: ' + e.exerciseId);
    if (!Array.isArray(e.sets) || e.sets.length > 100) fail('Too many sets.');
    text(e.notes || '', 500, 'Exercise note');
    text(e.why || '', 300, 'Target note');
    text(e.covers || '', 40, 'Target note');
    number(e.targetLoad, 0, 1000, 'Target load', true);
    number(e.targetRir, 0, 10, 'Target RIR', true, true);
    number(e.rest, 0, 1800, 'Rest time', true, true);
    if (
      e.range !== undefined &&
      e.range !== null &&
      !(Array.isArray(e.range) && e.range.length === 2 && e.range.every(n => Number.isInteger(n) && n >= 1 && n <= 100))
    )
      fail('Invalid repetition range.');
    text(e.superset || '', 30, 'Superset label');
    number(e.targetReps, 0, 100000, 'Target repetitions', true);
    number(e.targetDuration, 0, 100000, 'Target duration', true);
    for (const s of e.sets) {
      id(s.id);
      number(s.load, 0, 1000, 'Set load', true);
      number(s.reps, 0, 1000, 'Repetitions', true, true);
      number(s.duration, 0, 86400, 'Set duration', true);
      number(s.distance, 0, 100000, 'Set distance', true);
      number(s.rpe, 1, 10, 'RPE', true);
      number(s.rir, 0, 10, 'RIR', true);
      if (typeof s.done !== 'boolean' || typeof s.warmup !== 'boolean') fail('Invalid set status.');
      if (!editing && s.done && !(s.reps > 0 || s.duration > 0 || s.distance > 0))
        fail('A completed set needs repetitions, duration, or distance.');
      if (requireTracking && s.done) {
        const tracking = exerciseById(e.exerciseId).tracking;
        if (tracking === 'duration' && !(s.duration > 0)) fail('Log a duration before completing this timed set.');
        if (tracking === 'duration-distance' && !(s.duration > 0 || s.distance > 0))
          fail('Log duration or distance before completing this set.');
        if (tracking === 'reps-load' && !(s.reps > 0)) fail('Log repetitions before completing this set.');
      }
      if (!editing && s.done && s.rpe >= 8 && s.rir !== null && s.rir !== undefined && Math.abs(s.rpe + s.rir - 10) > 0.5)
        fail('The effort and the reps left don’t match: RPE 8 means about 2 reps left. Change one of them.');
    }
  }
  text(d.notes || '', 1000, 'Session notes');
  if (d.program !== undefined && d.program !== null) {
    const p = d.program;
    if (typeof p !== 'object' || !programById(p.templateId) || typeof p.deload !== 'boolean') fail('Invalid program reference.');
    number(p.day, 0, 20, 'Program day', false, true);
    number(p.week, 1, 100000, 'Program week', false, true);
  }
  number(d.restSeconds ?? 120, 0, 1800, 'Rest time');
  return d;
}
// Journals saved before automatic targets keep a number the person typed; the untouched default or an accepted maintenance estimate becomes automatic.
function legacyCalorieMode(s) {
  const p = s.profile,
    t = p.calorieTarget,
    kg =
      [...(Array.isArray(s.weights) ? s.weights : [])]
        .filter(w => w && typeof w.date === 'string')
        .sort((a, b) => a.date.localeCompare(b.date))
        .at(-1)?.kg || p.weight,
    e = tdee(p, kg);
  return t == null || t === 2000 || (e && Math.abs(Math.round(e.value) - t) <= 1) ? 'auto' : 'manual';
}
// Sessions of the active program the person changed: day index → the session's exercises, in the same shape as the program's own.
export const PROGRAM_DAY_LIMIT = 20;
function validateCustomDays(custom, days) {
  if (typeof custom !== 'object' || Array.isArray(custom)) fail('Invalid program changes.');
  for (const [day, items] of Object.entries(custom)) {
    if (!/^\d{1,2}$/.test(day) || Number(day) >= days) fail('Invalid program day.');
    if (!Array.isArray(items) || !items.length || items.length > PROGRAM_DAY_LIMIT) fail('Invalid program session.');
    for (const i of items) {
      if (!i || !ids.has(i.exerciseId) || exerciseById(i.exerciseId).tracking !== 'reps-load') fail('Unknown program exercise.');
      number(i.sets, 1, 20, 'Program sets', false, true);
      if (!Array.isArray(i.reps) || i.reps.length !== 2 || i.reps.some(n => !Number.isInteger(n) || n < 1 || n > 100) || i.reps[0] > i.reps[1])
        fail('Invalid program repetition range.');
      number(i.rir, 0, 10, 'Program RIR', false, true);
      number(i.rest, 0, 1800, 'Program rest', false, true);
      if (i.main !== undefined && typeof i.main !== 'boolean') fail('Invalid program exercise.');
    }
  }
}
export function validateState(input) {
  noDangerousKeys(input);
  if (!input || input.version !== 1) fail('Unsupported backup version.');
  const rootKeys = Object.keys(initialState());
  if (Object.keys(input).some(k => !rootKeys.includes(k))) fail('Unexpected backup field.');
  const s = {...initialState(), ...input, profile: {...initialState().profile, ...input.profile}};
  const p = s.profile;
  if (input.profile && input.profile.calorieMode === undefined) p.calorieMode = legacyCalorieMode(s);
  if (input.profile && input.profile.goalWeightMoved === undefined) p.goalWeightMoved = false;
  if (typeof p.goalWeightMoved !== 'boolean') fail('Invalid goal weight marker.');
  if (input.profile && input.profile.calorieModeChecked === undefined) {
    if (p.calorieMode === 'manual' && p.calorieTarget === 2000) p.calorieMode = 'auto';
    p.calorieModeChecked = true;
  }
  text(p.name, 100, 'Name');
  number(p.age, 18, 100, 'Age', true, true);
  number(p.height, 100, 250, 'Height', true);
  number(p.weight, 25, 400, 'Profile weight', true);
  number(p.targetWeight, 25, 400, 'Target weight', true);
  number(p.calorieTarget, 500, 10000, 'Daily calorie target', true, true);
  if (!['auto', 'manual'].includes(p.calorieMode) || typeof p.calorieModeChecked !== 'boolean') fail('Invalid calorie target mode.');
  if (p.weightDate !== null && !validDate(p.weightDate)) fail('Invalid profile weight date.');
  number(p.proteinTarget, 20, 500, 'Daily protein target', true, true);
  for (const [k, [lo, hi, label]] of Object.entries(MACRO_TARGETS)) number(p[k], lo, hi, label, true, true);
  number(p.activity, 1.1, 2.5, 'Activity factor');
  number(p.measuredTdee, 500, 10000, 'Maintenance estimate', true);
  number(p.hrmax, 80, 250, 'HRmax', true);
  number(p.activityGoal, 30, 1000, 'Activity goal');
  number(p.recoveryHours, 24, 168, 'Recovery display window');
  number(p.days, 1, 7, 'Training days', false, true);
  text(p.limitations || '', 1000, 'Limitations');
  /* An empty value of another type (null, 0 or false in an edited backup) reads as no limitations; text is expected everywhere. */ if (
    !p.limitations
  )
    p.limitations = '';
  if (
    !['male', 'female', ''].includes(p.sex) ||
    !['metric', 'imperial'].includes(p.units) ||
    !['dark', 'light'].includes(p.theme) ||
    !['beginner', 'intermediate', 'advanced'].includes(p.experience) ||
    !['fat-loss', 'maintenance', 'muscle-growth', 'strength', 'endurance', 'general', 'recomposition', 'mobility'].includes(p.goal)
  )
    fail('Invalid profile option.');
  if (!Array.isArray(p.equipment) || p.equipment.some(e => !equipmentLabels[e])) fail('Unknown equipment.');
  if (!['balanced', 'lower', 'higher'].includes(p.repPreference)) fail('Invalid rep preference.');
  if (
    !p.repPrefs ||
    typeof p.repPrefs !== 'object' ||
    Array.isArray(p.repPrefs) ||
    Object.entries(p.repPrefs).some(([k, v]) => !ids.has(k) || !['balanced', 'lower', 'higher'].includes(v))
  )
    fail('Invalid exercise rep preference.');
  if (typeof p.trackWellbeing !== 'boolean') fail('Invalid tracking preference.');
  for (const collection of rootKeys.filter(k => !['version', 'profile', 'draft', 'program'].includes(k))) {
    if (!Array.isArray(s[collection]) || s[collection].length > 100000) fail('Invalid ' + collection + ' collection.');
    if (collection === 'calorieDays') {
      if (s[collection].some(d => !validDate(d)) || new Set(s[collection]).size !== s[collection].length)
        fail('Invalid complete calorie days.');
      continue;
    }
    const unique = new Set();
    for (const r of s[collection]) {
      id(r.id);
      if (unique.has(r.id)) fail('Duplicate identifier in ' + collection);
      unique.add(r.id);
      if (collection !== 'routines') record(r, collection);
    }
  }
  validateWaterProfile(s.profile);
  validateFastProfile(s.profile);
  validateNutrientProfile(s.profile);
  for (const w of s.water) validateWater(w);
  for (const f of s.fasting) validateFast(f);
  validateFasting(s.fasting);
  for (const c of s.calories) validateCalorie(c);
  if (s.foods.length > FOOD_LIMIT) fail('My foods holds at most ' + FOOD_LIMIT + ' foods.');
  for (const f of s.foods) validateFood(f);
  if (s.recipes.length > RECIPE_LIMIT) fail('Recipes hold at most ' + RECIPE_LIMIT + ' recipes.');
  for (const r of s.recipes) validateRecipe(r);
  if (s.savedMeals.length > SAVED_MEAL_LIMIT) fail('Saved meals hold at most ' + SAVED_MEAL_LIMIT + ' meals.');
  for (const m of s.savedMeals) validateSavedMeal(m);
  for (const w of s.weights) {
    number(w.kg, 25, 400, 'Weight');
    text(w.note || '', 300, 'Weight note');
  }
  if (new Set(s.weights.map(x => x.date)).size !== s.weights.length) fail('Only one weigh-in per date is supported.');
  for (const m of s.measurements) {
    for (const k of ['waist', 'hips', 'chest', 'arm', 'thigh', 'neck']) number(m[k], 1, 400, 'Measurement', true);
    text(m.note || '', 500, 'Measurement note');
  }
  for (const b of s.bodyfat) {
    number(b.percentage, 1, 74, 'Body fat');
    number(b.uncertainty, 0, 30, 'Body-fat uncertainty', true);
    text(b.method, 100, 'Body-fat method');
    text(b.note || '', 500, 'Body-fat note');
  }
  for (const p of s.photos) {
    if (typeof p.data !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p.data) || p.data.length > 6000000)
      fail('Invalid or oversized photo.');
    text(p.caption || '', 300, 'Photo caption');
    if (!['front', 'side', 'back', '', undefined].includes(p.pose)) fail('Invalid photo view.');
  }
  for (const s0 of s.sessions) validateDraft(s0);
  if (s.draft !== null) validateDraft(s.draft, {editing: true});
  for (const r of s.routines) {
    text(r.name, 100, 'Routine name');
    text(r.notes || '', 1000, 'Routine notes');
    number(r.restSeconds, 0, 1800, 'Routine rest');
    if (!Array.isArray(r.exercises) || !r.exercises.length || r.exercises.length > 100) fail('Invalid routine exercises.');
    for (const e of r.exercises) {
      if (!ids.has(e.exerciseId)) fail('Unknown routine exercise.');
      number(e.sets, 1, 20, 'Routine sets', false, true);
      number(e.reps, 0, 100, 'Routine reps', false, true);
      number(e.duration, 1, 86400, 'Routine duration', true);
      if (exerciseById(e.exerciseId).tracking === 'reps-load' && e.reps < 1) fail('A repetition-based routine needs a repetition target.');
      if (
        e.range !== undefined &&
        e.range !== null &&
        !(
          Array.isArray(e.range) &&
          e.range.length === 2 &&
          e.range.every(n => Number.isInteger(n) && n >= 1 && n <= 100) &&
          e.range[0] <= e.range[1]
        )
      )
        fail('Invalid routine repetition range.');
      number(e.rir, 0, 10, 'Routine RIR', true, true);
      number(e.rest, 0, 1800, 'Routine exercise rest', true, true);
      number(e.load, 0, 1000, 'Routine load', true);
      text(e.note || '', 300, 'Routine note');
    }
  }
  for (const x of s.schedule) {
    if (!s.routines.some(r => r.id === x.routineId)) fail('Schedule refers to a missing routine.');
  }
  for (const c of s.cardio) {
    text(c.type, 100, 'Activity type');
    number(c.duration, 1, 1440, 'Activity duration');
    number(c.distance, 0, 1000, 'Activity distance', true);
    number(c.hr, 30, 250, 'Heart rate', true);
    number(c.met, 1, 25, 'MET', true);
    text(c.note || '', 500, 'Activity note');
    if (!['light', 'moderate', 'vigorous'].includes(c.intensity)) fail('Invalid activity intensity.');
  }
  for (const w of s.wellbeing) {
    number(w.sleep, 0, 24, 'Sleep duration', true);
    number(w.steps, 0, 200000, 'Steps', true, true);
    for (const key of ['energy', 'soreness', 'recovery']) number(w[key], 1, 5, key, true, true);
    text(w.note || '', 500, 'Recovery note');
  }
  if (new Set(s.wellbeing.map(x => x.date)).size !== s.wellbeing.length) fail('Only one recovery record per date is supported.');
  for (const g of s.goals) {
    if (!['lift', 'weight', 'run', 'habit'].includes(g.type)) fail('Invalid goal type.');
    number(g.target, 0.1, 100000, 'Goal target');
    number(g.start, 0, 100000, 'Goal starting value', true);
    number(g.distance, 0.1, 1000, 'Goal distance', true);
    text(g.activity || '', 100, 'Goal activity');
    text(g.note || '', 300, 'Goal note');
    if (g.deadline !== null && g.deadline !== undefined && !validDate(g.deadline)) fail('Invalid goal deadline.');
    if (g.achieved !== null && g.achieved !== undefined && !validDate(g.achieved)) fail('Invalid goal date.');
    if (g.type === 'lift' && !ids.has(g.exerciseId)) fail('Unknown goal exercise.');
  }
  // A next workout the person approved for a lift (a coach change): at most one per exercise.
  for (const x of s.nextLoads) {
    if (!ids.has(x.exerciseId)) fail('Unknown exercise in a planned next workout.');
    number(x.load, 0.1, 1000, 'Planned load', true);
    number(x.reps, 1, 100, 'Planned repetitions', true, true);
    if (x.after !== null && x.after !== undefined) id(x.after);
    text(x.note || '', 300, 'Planned workout note');
  }
  if (new Set(s.nextLoads.map(x => x.exerciseId)).size !== s.nextLoads.length) fail('Only one planned next workout per exercise is supported.');
  if (s.program !== null) {
    const p = s.program;
    if (typeof p !== 'object' || Array.isArray(p) || !programById(p.templateId) || !validDate(p.startedAt)) fail('Invalid program.');
    number(p.next, 0, programById(p.templateId).days.length - 1, 'Program day', false, true);
    number(p.completed, 0, 100000, 'Program sessions', false, true);
    number(p.deloadUntil, 0, 100001, 'Program recovery week', true, true);
    if (p.recovery != null) {
      const r = p.recovery;
      if (typeof r !== 'object' || Array.isArray(r) || !(r.start < p.deloadUntil)) fail('Invalid recovery plan.');
      number(r.start, 0, 100000, 'Recovery start', false, true);
      number(r.sets, 25, 100, 'Recovery set percentage', false, true);
      number(r.load, 50, 100, 'Recovery load percentage', false, true);
      number(r.rir, 2, 10, 'Recovery reps in reserve', false, true);
    }
    if (p.custom !== null && p.custom !== undefined) validateCustomDays(p.custom, programById(p.templateId).days.length);
  }
  return s;
}
// Salvages what it can from a journal or backup that validateState rejects, so one bad record never locks someone out of the rest.
// Each record is checked on its own (with the repaired profile and routines around it); unreadable records, unknown fields and
// later duplicates are left out and counted. Returns {state, dropped, kept}. The caller keeps the original before saving this.
const REPAIR_LABELS = {
  calories: 'calorie',
  calorieDays: 'complete-day',
  weights: 'weigh-in',
  measurements: 'measurement',
  bodyfat: 'body-fat',
  photos: 'photo',
  sessions: 'workout',
  routines: 'routine',
  schedule: 'schedule',
  cardio: 'activity',
  wellbeing: 'recovery',
  goals: 'goal',
  foods: 'saved food',
  recipes: 'recipe',
  savedMeals: 'saved meal',
  nextLoads: 'planned next workout'
};
export function repairState(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('This is not a Kinetic journal.');
  try {
    noDangerousKeys(input);
  } catch {
    input = JSON.parse(JSON.stringify(input, (k, v) => (['__proto__', 'prototype', 'constructor'].includes(k) ? undefined : v)));
  }
  const base = initialState(),
    rootKeys = Object.keys(base),
    dropped = [];
  let kept = 0;
  const ok = candidate => {
    try {
      validateState({version: 1, ...candidate});
      return true;
    } catch {
      return false;
    }
  };
  for (const k of Object.keys(input)) if (!rootKeys.includes(k)) dropped.push('the unknown field “' + k + '”');
  // Profile: keep the whole profile if it passes, otherwise each setting that passes on its own.
  let profile;
  const given = input.profile && typeof input.profile === 'object' && !Array.isArray(input.profile) ? input.profile : {};
  if (input.profile !== undefined && input.profile !== null && given !== input.profile) dropped.push('the profile settings');
  // Settings the journal never had stay unset, so validateState's migrations for older journals still run on them.
  if (ok({profile: given})) profile = given;
  else {
    profile = {...base.profile};
    for (const k of ['calorieMode', 'calorieModeChecked', 'goalWeightMoved']) if (given[k] === undefined) delete profile[k];
    let reset = 0;
    for (const [k, v] of Object.entries(given)) {
      if (ok({profile: {...profile, [k]: v}})) profile[k] = v;
      else reset++;
    }
    if (reset) dropped.push(reset + (reset === 1 ? ' profile setting' : ' profile settings'));
  }
  // Normalized by the final validateState below, which sees the repaired weigh-ins (an old journal's calorie mode depends on them).
  const out = {...base, profile};
  // Routines go first so schedule entries can be checked against the routines that survived.
  const order = ['routines', ...rootKeys.filter(k => !['version', 'profile', 'draft', 'program', 'routines'].includes(k))];
  for (const key of order) {
    const list = Array.isArray(input[key]) ? input[key] : [];
    if (input[key] !== undefined && !Array.isArray(input[key])) dropped.push('the ' + key + ' list');
    const seen = new Set(),
      dates = new Set(),
      keep = [];
    let lost = 0;
    for (const r of list.slice(0, 100000)) {
      const context = {profile, routines: key === 'schedule' ? out.routines : []};
      if (!ok({...context, [key]: [r]})) {
        lost++;
        continue;
      }
      if (key === 'calorieDays') {
        if (seen.has(r)) {
          lost++;
          continue;
        }
        seen.add(r);
        keep.push(r);
        continue;
      }
      if (seen.has(r.id)) {
        lost++;
        continue;
      }
      if ((key === 'weights' || key === 'wellbeing') && dates.has(r.date)) {
        lost++;
        continue;
      }
      if (key === 'foods' && keep.length >= FOOD_LIMIT) {
        lost++;
        continue;
      }
      if (key === 'recipes' && keep.length >= RECIPE_LIMIT) {
        lost++;
        continue;
      }
      if (key === 'savedMeals' && keep.length >= SAVED_MEAL_LIMIT) {
        lost++;
        continue;
      }
      if (key === 'nextLoads' && keep.some(x => x.exerciseId === r.exerciseId)) {
        lost++;
        continue;
      }
      // One fast can run at a time (validateFasting): a second running fast is left out, not the whole journal.
      if (key === 'fasting' && r.end == null && keep.some(f => f.end == null)) {
        lost++;
        continue;
      }
      seen.add(r.id);
      dates.add(r.date);
      keep.push(r);
    }
    out[key] = keep;
    kept += keep.length;
    lost += Math.max(0, list.length - 100000);
    if (lost) dropped.push(lost + ' ' + (REPAIR_LABELS[key] || key) + (lost === 1 ? ' record' : ' records'));
  }
  if (input.draft != null) {
    if (ok({profile, draft: input.draft})) out.draft = input.draft;
    else dropped.push('the unfinished workout');
  }
  if (input.program != null) {
    if (ok({profile, program: input.program})) out.program = input.program;
    else dropped.push('the active program');
  }
  return {state: validateState(out), dropped, kept};
}
