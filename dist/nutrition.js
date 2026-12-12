// Nutrition (1.15): pure macro calculations, the suggested macro split, and adding calorie entries and saved foods.
// No DOM. Rules and sources: scientific-methodology.md, "Nutrition (1.15)", items 39 to 43.
import {uid, TODAY} from './store.js';
import {validDate, validateCalorie, validateFood, MACRO_MAX, MEALS, FOOD_LIMIT} from './validation.js';
import {addDays, kgToLb, round1} from './science.js';
import {NUTRIENTS, copyNutrients} from './nutrients.js';

export const MACROS = ['protein', 'carbs', 'fat', 'fiber'];
export const MACRO_NAMES = {protein: 'Protein', carbs: 'Carbs', fat: 'Fat', fiber: 'Fiber'};
export const MEAL_NAMES = {breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack'};
export {MEALS, FOOD_LIMIT};
// Atwater energy factors (kcal per gram), the convention food labels use.
export const KCAL_PER_G = {protein: 4, carbs: 4, fat: 9};
const given = v => v !== null && v !== undefined && v !== '';

// One day's totals. A macro is null when no entry that day recorded it (unknown, not zero); kcal is null on a day with no entries.
// recorded counts the entries that carry each macro, so a page can say "2 of 5 entries have no fat amount".
export function dayMacros(state, date) {
  const list = (state.calories || []).filter(c => c.date === date),
    out = {kcal: list.length ? list.reduce((a, c) => a + c.kcal, 0) : null, entries: list.length, recorded: {}};
  for (const k of MACROS) {
    const has = list.filter(c => given(c[k]));
    out.recorded[k] = has.length;
    out[k] = has.length ? round1(has.reduce((a, c) => a + c[k], 0)) : null;
  }
  return out;
}

// Averages over the days in [end-days+1, end] that have any entries. Each macro averages over the logged days that recorded it.
// A partly logged day pulls an average down; `complete` says how many of the logged days were marked complete.
export function periodMacros(state, end, days = 7) {
  const dates = Array.from({length: days}, (_, i) => addDays(end, -i)),
    logged = dates.map(d => ({d, m: dayMacros(state, d)})).filter(x => x.m.entries),
    out = {
      days: logged.length,
      complete: logged.filter(x => (state.calorieDays || []).includes(x.d)).length,
      kcal: logged.length ? Math.round(logged.reduce((a, x) => a + x.m.kcal, 0) / logged.length) : null,
      recorded: {}
    };
  for (const k of MACROS) {
    const has = logged.filter(x => x.m[k] !== null);
    out.recorded[k] = has.length;
    out[k] = has.length ? round1(has.reduce((a, x) => a + x.m[k], 0) / has.length) : null;
  }
  return out;
}

// Kilograms protein is worked out from: body weight, or with a BMI over 30 the weight of the same height at BMI 25.
export function referenceWeight(profile, kg) {
  const m = profile?.height > 0 ? profile.height / 100 : null;
  return m && kg / (m * m) > 30 ? 25 * m * m : null;
}

// Protein per meal on one day, for entries with a meal and a protein amount, in meal order.
export function proteinByMeal(state, date) {
  const out = [];
  for (const meal of MEALS) {
    const list = (state.calories || []).filter(c => c.date === date && c.meal === meal && given(c.protein));
    if (list.length) out.push({meal, protein: round1(list.reduce((a, c) => a + c.protein, 0))});
  }
  return out;
}

// Suggested daily grams. Protein 1.6 g/kg (2.0 g/kg with a fat-loss or recomposition goal); with a BMI over 30 the kilograms are those of the
// same height at BMI 25, since the trials behind these amounts were mostly in non-obese adults and the higher figures are per kg of lean mass, fat 25% of energy (never under the 20% floor),
// carbohydrate the remaining energy, fiber 14 g per 1,000 kcal. Without a weight protein and carbs are null; without a calorie target only protein is set.
// Returns {protein, fat, carbs, fiber} in whole grams (or null), share (percent of energy), why (one sentence each) and sources (evidence.json ids).
export function macroSuggestion(profile, weightKg, kcalTarget) {
  const kg = Number.isFinite(weightKg) && weightKg > 0 ? weightKg : null,
    kcal = Number.isFinite(kcalTarget) && kcalTarget > 0 ? kcalTarget : null,
    deficit = ['fat-loss', 'recomposition'].includes(profile?.goal),
    perKg = deficit ? 2 : 1.6;
  const s = {
    protein: null,
    fat: null,
    carbs: null,
    fiber: null,
    share: {protein: null, fat: null, carbs: null},
    why: {},
    sources: {
      protein: deficit ? ['morton2018', 'longland2016', 'jager2017'] : ['morton2018', 'dga2025'],
      fat: ['iom2005'],
      carbs: ['iom2005'],
      fiber: ['iom2005', 'dga2020']
    }
  };
  if (kg) {
    const ref = referenceWeight(profile, kg),
      basis = ref
        ? ` of a reference weight (${
            profile?.units === 'imperial' ? Math.round(kgToLb(ref)) + ' lb' : Math.round(ref) + ' kg'
          }, your height at a BMI of 25, since the studies were mostly in people without obesity)`
        : ' of body weight';
    s.protein = Math.round((ref ?? kg) * perKg);
    s.why.protein = deficit
      ? `2.0 g per kg${basis}. In a trial during a large deficit with hard training, 2.4 g/kg built more lean mass than 1.2 g/kg, and a position stand suggests 2.3–3.1 g/kg (originally per kg of lean mass, in lean athletes) may be needed to keep the most lean mass when trained people diet; 2.0 g/kg is a moderate start.`
      : `1.6 g per kg${basis}. For people who lift, gains from extra protein plateaued around this amount on average in a meta-analysis, though some may benefit from up to about 2.2 g/kg.`;
  } else s.why.protein = 'Needs your body weight. Log a weigh-in or add your weight in Settings.';
  if (!kcal) {
    for (const k of ['fat', 'carbs', 'fiber']) s.why[k] = 'Needs a daily calorie target.';
    return s;
  }
  s.fat = Math.round((kcal * 0.25) / KCAL_PER_G.fat);
  s.share.fat = 25;
  s.why.fat =
    '25% of your calories. Guidelines put fat at 20–35% of energy; below 20%, low-fat, high-carbohydrate diets lowered HDL cholesterol and raised triglycerides, and tend to supply less essential fatty acids.';
  s.fiber = Math.round((kcal / 1000) * 14);
  s.why.fiber = '14 g for every 1,000 kcal, the amount the US dietary reference intakes and Dietary Guidelines use.';
  if (s.protein !== null) {
    s.share.protein = Math.round(((s.protein * KCAL_PER_G.protein) / kcal) * 100);
    const rest = kcal - s.protein * KCAL_PER_G.protein - s.fat * KCAL_PER_G.fat;
    s.carbs = Math.max(0, Math.round(rest / KCAL_PER_G.carbs));
    s.share.carbs = Math.round(((s.carbs * KCAL_PER_G.carbs) / kcal) * 100);
    s.why.carbs = `The calories left after protein and fat: ${s.share.carbs}% of energy. Population guidelines give 45–65% for general health. They were not written for people eating extra protein for training, so the app does not force carbs into that range${
      s.share.carbs < 45 ? '; whole grains, fruit and vegetables still supply most fiber' : ''
    }.`;
  } else s.why.carbs = 'Needs your body weight, because carbohydrate fills the calories left after protein and fat.';
  return s;
}

// Number in grams, or absent. Accepts numbers and numeric strings (form fields); throws a plain message when out of range.
function macroValue(v, k) {
  if (!given(v)) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > MACRO_MAX[k])
    throw Error(`Enter ${MACRO_NAMES[k].toLowerCase()} from 0 to ${MACRO_MAX[k].toLocaleString('en-US')} g, or leave it blank.`);
  return round1(n);
}

// Builds a clean calorie entry (no id) from loose input, with the same rules as validation.js. Throws an Error with a plain message.
export function cleanEntry(input) {
  if (!input || typeof input !== 'object') throw Error('A calorie entry needs at least a number of calories.');
  const date = input.date || TODAY();
  if (!validDate(date)) throw Error('Use a date written as YYYY-MM-DD.');
  if (date > TODAY()) throw Error('Calories can’t be logged for a future date.');
  const kcal = Number(input.kcal);
  if (!given(input.kcal) || !Number.isFinite(kcal) || Math.round(kcal) < 1 || Math.round(kcal) > 20000)
    throw Error('Enter a whole number from 1 to 20,000 calories.');
  const description = String(input.description ?? '').trim();
  if (description.length > 160) throw Error('Keep the description to 160 characters.');
  const e = {date, description, kcal: Math.round(kcal)};
  for (const k of MACROS) {
    const v = macroValue(input[k], k);
    if (v !== undefined) e[k] = v;
  }
  copyNutrients(e, input);
  if (given(input.meal)) {
    if (!MEALS.includes(input.meal)) throw Error('Meal must be breakfast, lunch, dinner or snack.');
    e.meal = input.meal;
  }
  validateCalorie(e);
  return e;
}

// Validates one entry, gives it an id, adds it to state.calories and returns it. Logging into a day marked complete reopens that day,
// as editing it on the Calories page does. The caller saves the journal. Throws an Error with a plain message if the entry is invalid.
export function addCalorieEntry(state, entry) {
  const e = {id: uid(), ...cleanEntry(entry)};
  state.calories = [...state.calories, e];
  state.calorieDays = (state.calorieDays || []).filter(d => d !== e.date);
  return e;
}

// A saved food logged as an entry (no id) for `date`, scaled by servings (0.1 to 20). Calories round to whole numbers, macros to 0.1 g.
export function foodToEntry(food, date = TODAY(), servings = 1) {
  const n = Number(servings);
  if (!Number.isFinite(n) || n < 0.1 || n > 20) throw Error('Servings must be from 0.1 to 20.');
  const e = {date, description: n === 1 ? food.name : `${food.name} × ${round1(n)}`, kcal: Math.max(1, Math.round(food.kcal * n))};
  for (const k of MACROS) if (given(food[k])) e[k] = round1(food[k] * n);
  return copyNutrients(e, food, n);
}

// Builds a clean saved food (no id) from loose input. Throws an Error with a plain message.
export function cleanFood(input) {
  const name = String(input?.name ?? '').trim();
  if (!name) throw Error('Give the food a name.');
  if (name.length > 100) throw Error('Keep the name to 100 characters.');
  const kcal = Number(input.kcal);
  if (!given(input.kcal) || !Number.isFinite(kcal) || Math.round(kcal) < 1 || Math.round(kcal) > 20000)
    throw Error('Enter a whole number from 1 to 20,000 calories.');
  const serving = String(input.serving ?? '').trim();
  if (serving.length > 60) throw Error('Keep the serving to 60 characters.');
  const f = {name, kcal: Math.round(kcal)};
  if (serving) f.serving = serving;
  for (const k of MACROS) {
    const v = macroValue(input[k], k);
    if (v !== undefined) f[k] = v;
  }
  copyNutrients(f, input);
  validateFood(f);
  return f;
}

// Adds a food, or updates one: the food with `id`, else one with the same name (ignoring case). Keeps its id and creation date,
// and its serving when the input has none (an entry saved back to My foods carries no serving). Returns the saved record.
// Throws when the input is invalid or My foods is full.
export function saveFood(state, input, id = '') {
  const f = cleanFood(input),
    foods = state.foods || [],
    old = foods.find(x => x.id === id) || foods.find(x => x.name.toLowerCase() === f.name.toLowerCase());
  const clash =
    id &&
    old?.id === id &&
    old.name.toLowerCase() !== f.name.toLowerCase() &&
    foods.find(x => x.id !== id && x.name.toLowerCase() === f.name.toLowerCase());
  if (clash) throw Error(`You already have a food called ${clash.name}.`);
  if (old) {
    const next = {id: old.id, date: old.date, ...f};
    if (input.serving === undefined && old.serving) next.serving = old.serving;
    state.foods = foods.map(x => (x === old ? next : x));
    return next;
  }
  if (foods.length >= FOOD_LIMIT) throw Error(`My foods is full (${FOOD_LIMIT}). Delete one to add another.`);
  const next = {id: uid(), date: TODAY(), ...f};
  state.foods = [...foods, next];
  return next;
}

// Saved foods, most recently logged first (an entry matches by its description, with or without "× servings"), then newest saved.
export function foodsByUse(state) {
  const last = new Map();
  for (const c of state.calories || []) {
    const k = String(c.description || '')
      .replace(/ × [\d.]+$/, '')
      .toLowerCase();
    if (k && !(last.get(k) >= c.date)) last.set(k, c.date);
  }
  const used = f => last.get(f.name.toLowerCase()) || '';
  return [...(state.foods || [])].sort((a, b) => used(b).localeCompare(used(a)) || b.date.localeCompare(a.date));
}

// Foods to log again, newest first (the last one added on a day before the ones above it): the newest entry of each description.
// Search → Recent and Log again both use this, and both bring the entry's meal.
export function recentEntries(state, limit = 300) {
  const seen = new Set();
  return (state.calories || [])
    .map((c, i) => [c, i])
    .sort((a, b) => b[0].date.localeCompare(a[0].date) || b[1] - a[1])
    .slice(0, limit)
    .map(x => x[0])
    .filter(c => {
      const k = String(c.description || '')
        .trim()
        .toLowerCase();
      return k && !seen.has(k) && seen.add(k);
    });
}

// A calorie entry's figures as a saved-food input, named after its description.
export const entryToFood = (entry, name = entry.description) => ({
  name,
  kcal: entry.kcal,
  ...Object.fromEntries([...MACROS, ...NUTRIENTS].filter(k => given(entry[k])).map(k => [k, entry[k]]))
});

// The lowest calorie target a card can set: the usual floors without medical supervision (1,200 kcal for women, 1,500 for men;
// 1,200 when sex isn't set). Lower targets can still be typed on the Calories page.
export const calorieFloor = p => (p.sex === 'male' ? 1500 : 1200);
