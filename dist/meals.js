// Repeat logging (1.17): copying entries to another day or meal, saved meals, and what you usually eat at this time. Pure, no DOM.
// A saved meal is several separate entries logged together (eggs, toast, coffee); a recipe (recipes.js) is one dish made of
// ingredients and logs as one entry. Copies and saved-meal items keep every field an entry has except its id, date and meal, so
// nutrients added to entries later are carried along without being listed here. Suggestions are plain counts, explained on screen.
import {uid, TODAY} from './store.js';
import {validateCalorie, validateSavedMeal, MEALS, SAVED_MEAL_LIMIT, MEAL_ITEM_LIMIT} from './validation.js';
import {cleanEntry, MACROS} from './nutrition.js';
import {addDays, round1} from './science.js';
import {NUTRIENT_INFO, NUTRIENT_MAX, roundNutrient, nutrientHeader, nutrientCells} from './nutrients.js';

export {SAVED_MEAL_LIMIT, MEAL_ITEM_LIMIT};
const given = v => v !== null && v !== undefined && v !== '';
// "Oats × 2" and "oats" are the same food when counting what you eat.
export const baseName = d =>
  String(d || '')
    .replace(/ × [\d.]+$/, '')
    .trim()
    .toLowerCase();

// An entry without the fields that place it (id, date, meal): what a copy or a saved-meal item keeps. Empty values are dropped.
export function entryItem(e) {
  const out = {};
  for (const [k, v] of Object.entries(e || {})) if (!['id', 'date', 'meal'].includes(k) && given(v)) out[k] = v;
  return out;
}

// A new entry (no id) for `date` and `meal` ('' for none) with every field of `src`. The fields cleanEntry knows are checked and
// normalised; the rest are kept as they are and checked by validateCalorie. Throws a plain message (a future date, for example).
export function copyEntry(src, date, meal = '') {
  const rest = entryItem(src),
    e = {...rest, ...cleanEntry({...rest, date, meal})};
  validateCalorie(e);
  return e;
}

// Scales an item by a number of servings (0.1 to 20), as foodToEntry scales a saved food: calories to whole numbers, an extended
// nutrient to its own precision (B12 to 0.01 µg, sodium to 1 mg) and at most its limit, every other number (grams) to 0.1.
// One serving returns the item unchanged.
export function scaleItem(item, servings = 1) {
  const n = Number(servings);
  if (!Number.isFinite(n) || n < 0.1 || n > 20) throw Error('Servings must be from 0.1 to 20.');
  if (n === 1) return {...item};
  const out = {};
  for (const [k, v] of Object.entries(item))
    out[k] =
      k === 'kcal'
        ? Math.max(1, Math.round(v * n))
        : typeof v !== 'number' || !Number.isFinite(v)
          ? v
          : NUTRIENT_INFO[k]
            ? Math.min(NUTRIENT_MAX[k], roundNutrient(k, v * n))
            : round1(v * n);
  out.description = item.description ? `${item.description} × ${round1(n)}` : '';
  return out;
}

// A saved meal's item at another amount, named for the total: "Eggs × 2" at 1.5 is "Eggs × 3", "Oats · 40 g" at 2 is "Oats · 80 g".
export function resizeItem(item, amount = 1) {
  const n = Number(amount),
    out = scaleItem(item, amount),
    d = item.description || '';
  if (n === 1) return out;
  const r = v => Math.round(v * 100) / 100,
    w = /^(.* · )([\d.]+)( (?:g|ml|oz))$/.exec(d),
    x = /^(.*) × ([\d.]+)$/.exec(d),
    total = x ? r(x[2] * n) : 0;
  if (w) out.description = w[1] + r(w[2] * n) + w[3];
  else if (x) out.description = total === 1 ? x[1] : `${x[1]} × ${total}`;
  return out;
}

// Adds entries (each without an id) at once and returns what an undo needs: the new ids and the days that were marked complete
// before and are reopened by the new entries (as adding to a complete day always does). Nothing is added if any entry is invalid.
export function addEntries(state, list) {
  const added = list.map(e => ({id: uid(), ...e}));
  for (const e of added) validateCalorie(e);
  const dates = new Set(added.map(e => e.date)),
    was = state.calorieDays || [];
  state.calories = [...state.calories, ...added];
  state.calorieDays = was.filter(d => !dates.has(d));
  return {ids: added.map(e => e.id), reopened: was.filter(d => dates.has(d)), kcal: added.reduce((a, e) => a + e.kcal, 0)};
}

// The undo record for any logging done by `work` (My foods, recipes): ids that appeared and complete days that were reopened.
export function trackAdds(state, work) {
  const ids = new Set(state.calories.map(c => c.id)),
    days = [...(state.calorieDays || [])];
  work();
  const added = state.calories.filter(c => !ids.has(c.id)),
    now = new Set(state.calorieDays || []);
  return {ids: added.map(c => c.id), reopened: days.filter(d => !now.has(d)), kcal: added.reduce((a, c) => a + c.kcal, 0)};
}

// Removes what an add logged (entries edited since are removed too) and marks reopened days complete again. Returns how many
// entries were removed; with none left, nothing changes.
export function undoAdds(state, undo) {
  const ids = new Set(undo?.ids || []),
    n = state.calories.filter(c => ids.has(c.id)).length;
  if (!n) return 0;
  state.calories = state.calories.filter(c => !ids.has(c.id));
  const days = state.calorieDays || [];
  state.calorieDays = [...days, ...(undo.reopened || []).filter(d => !days.includes(d))];
  return n;
}

// Entries of one day in a meal group: a meal name, '' for the whole day, or 'none' for entries without a meal.
export const groupEntries = (state, date, group = '') =>
  state.calories.filter(c => c.date === date && (!group || (group === 'none' ? !c.meal : c.meal === group)));

// Copies entries to `date`. meal 'keep' keeps each entry's own meal; otherwise every copy gets `meal` ('' for none).
export function copyEntries(state, entries, date, meal = 'keep') {
  if (!entries.length) throw Error('Choose at least one entry to copy.');
  return addEntries(
    state,
    entries.map(e => copyEntry(e, date, meal === 'keep' ? e.meal || '' : meal))
  );
}

// Saved meals.
export function cleanSavedMeal(input) {
  const name = String(input?.name ?? '').trim();
  if (!name) throw Error('Give the meal a name.');
  if (name.length > 100) throw Error('Keep the name to 100 characters.');
  const meal = given(input.meal) ? input.meal : '';
  if (meal && !MEALS.includes(meal)) throw Error('Meal must be breakfast, lunch, dinner or snack.');
  const items = (input.items || []).map(entryItem);
  if (!items.length) throw Error('A saved meal needs at least one item.');
  if (items.length > MEAL_ITEM_LIMIT) throw Error(`A saved meal holds at most ${MEAL_ITEM_LIMIT} items.`);
  const m = {name, items};
  if (meal) m.meal = meal;
  validateSavedMeal(m);
  return m;
}

// Adds a saved meal, or updates the one with `id` (keeping its id and creation date). Names are unique, ignoring case.
export function saveMeal(state, input, id = '') {
  const m = cleanSavedMeal(input),
    list = state.savedMeals || [],
    old = id ? list.find(x => x.id === id) : null;
  const clash = list.find(x => x.id !== old?.id && x.name.toLowerCase() === m.name.toLowerCase());
  if (clash) throw Error(`You already have a saved meal called ${clash.name}. Use another name.`);
  if (old) {
    const next = {id: old.id, date: old.date, ...m};
    state.savedMeals = list.map(x => (x === old ? next : x));
    return next;
  }
  if (list.length >= SAVED_MEAL_LIMIT) throw Error(`Saved meals is full (${SAVED_MEAL_LIMIT}). Delete one to add another.`);
  const next = {id: uid(), date: TODAY(), ...m};
  state.savedMeals = [...list, next];
  return next;
}

// The entries a saved meal logs for `date` and `meal` ('' for none). servings: one number per item (0 leaves the item out).
export function mealEntries(saved, date, meal = '', servings = []) {
  const out = [];
  saved.items.forEach((item, i) => {
    const n = servings[i] === undefined || servings[i] === '' ? 1 : Number(servings[i]);
    if (n === 0) return;
    out.push(copyEntry(scaleItem(item, n), date, meal));
  });
  if (!out.length) throw Error('Choose at least one item to log.');
  return out;
}

export function mealTotals(items) {
  const t = {kcal: items.reduce((a, i) => a + i.kcal, 0)};
  for (const k of MACROS) {
    const has = items.filter(i => given(i[k]));
    t[k] = has.length ? round1(has.reduce((a, i) => a + i[k], 0)) : null;
  }
  return t;
}

// A default name for a group of entries: "Oats, banana and coffee", cut to fit 100 characters.
export function mealName(entries) {
  const names = [
    ...new Set(
      entries
        .map(e =>
          String(e.description || '')
            .replace(/ × [\d.]+$/, '')
            .trim()
        )
        .filter(Boolean)
    )
  ];
  if (!names.length) return '';
  const s = names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
  return s.length > 100 ? s.slice(0, 99).trimEnd() + '…' : s;
}

// The meal of a time of day, used when none is chosen: before 4:00 a snack, breakfast to 11:00, lunch to 15:00, a snack to 17:00,
// dinner to 22:00, then a snack.
export const slotAt = (hour = new Date().getHours()) =>
  hour < 4 ? 'snack' : hour < 11 ? 'breakfast' : hour < 15 ? 'lunch' : hour < 17 ? 'snack' : hour < 22 ? 'dinner' : 'snack';

// What you usually eat at a meal: entries and saved meals from the `days` days before `date`, in that meal only (entries without
// a meal are not counted). Each day a food was eaten counts 1, plus up to 1 more the more recent the day (yesterday +0.96,
// four weeks ago +0); ties go to the more recent, then the name. A food needs 2 days; a saved meal counts on days its items were
// all eaten at that meal, and one saved for that meal is offered even before it has been used. Anything already logged at that
// meal on `date` is left out. A day a food was eaten within a saved meal counts for the meal only. Returns at most `limit`.
export function mealSuggestions(state, {date = TODAY(), meal, days = 28, limit = 4} = {}) {
  if (!MEALS.includes(meal)) return [];
  const from = addDays(date, -days),
    age = d => Math.round((Date.parse(date) - Date.parse(d)) / 86400000),
    weight = d => 1 + Math.max(0, days - age(d)) / days;
  const slot = state.calories.filter(c => c.meal === meal && c.date >= from && c.date < date),
    byDay = new Map(),
    already = new Set(state.calories.filter(c => c.date === date && c.meal === meal).map(c => baseName(c.description)));
  for (const c of slot) {
    const k = baseName(c.description);
    if (!k) continue;
    if (!byDay.has(c.date)) byDay.set(c.date, new Set());
    byDay.get(c.date).add(k);
  }
  const foods = new Map();
  for (const c of slot) {
    const k = baseName(c.description);
    if (!k || already.has(k)) continue;
    let x = foods.get(k);
    if (!x) foods.set(k, (x = {type: 'entry', key: k, days: new Set(), entry: c}));
    x.days.add(c.date);
    if (c.date >= x.entry.date) x.entry = c;
  }
  const out = [];
  for (const m of state.savedMeals || []) {
    const names = [...new Set(m.items.map(i => baseName(i.description)).filter(Boolean))];
    if (!names.length || names.every(n => already.has(n))) continue;
    const used = [...byDay].filter(([, set]) => names.every(n => set.has(n))).map(([d]) => d);
    if (!used.length && m.meal !== meal) continue;
    out.push({
      type: 'meal',
      key: m.id,
      name: m.name,
      meal: m,
      names,
      used,
      days: used.length,
      last: used.sort().at(-1) || null,
      score: used.length ? used.reduce((a, d) => a + weight(d), 0) : 0.5
    });
  }
  // A day a food was eaten as part of a saved meal counts for the meal, not again for the food.
  const inMeal = new Map();
  for (const m of out)
    for (const n of m.names)
      for (const d of m.used) {
        if (!inMeal.has(n)) inMeal.set(n, new Set());
        inMeal.get(n).add(d);
      }
  for (const x of foods.values()) {
    const list = [...x.days].filter(d => !inMeal.get(x.key)?.has(d)).sort();
    if (list.length < 2) continue;
    out.push({
      type: 'entry',
      key: x.entry.id,
      name: x.entry.description,
      entry: x.entry,
      days: list.length,
      last: list.at(-1),
      score: list.reduce((a, d) => a + weight(d), 0)
    });
  }
  out.sort((a, b) => b.score - a.score || String(b.last || '').localeCompare(String(a.last || '')) || a.name.localeCompare(b.name));
  return out.slice(0, limit);
}

// Yesterday's entries at a meal, offered on `date` while that meal has nothing logged yet.
export function yesterdayMeal(state, date, meal) {
  if (state.calories.some(c => c.date === date && c.meal === meal)) return [];
  return groupEntries(state, addDays(date, -1), meal);
}

// Saved meals for the CSV export: one row per item, with the extended nutrient columns of the calories and recipes CSVs (same
// names with units, same order, blank when unknown).
export function savedMealRows(state) {
  const meals = state.savedMeals || [];
  return [
    ['saved_meal', 'meal', 'item', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', ...nutrientHeader()],
    ...meals.flatMap(m => m.items.map(i => [m.name, m.meal || '', i.description, i.kcal, ...MACROS.map(k => i[k]), ...nutrientCells(i)]))
  ];
}
