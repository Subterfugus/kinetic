// Recipes: totals from the ingredients, a serving or a weight of the finished dish as a calorie entry, and saving. No DOM.
// Rules: scientific-methodology.md, item 53. Stored in state.recipes; validated by validateRecipe in validation.js.
import {uid, TODAY} from './store.js';
import {validateRecipe, RECIPE_LIMIT, INGREDIENT_LIMIT, MACRO_MAX} from './validation.js';
import {round1} from './science.js';
import {NUTRIENTS, NUTRIENT_INFO, NUTRIENT_MAX, roundNutrient, copyNutrients, nutrientHeader, nutrientCells} from './nutrients.js';

const MACROS = ['protein', 'carbs', 'fat', 'fiber'],
  given = v => v !== null && v !== undefined && v !== '';
// Macros and the optional extended nutrients sum, scale and round the same way, each to its own precision and limit.
const AMOUNTS = [...MACROS, ...NUTRIENTS],
  MAX = {...MACRO_MAX, ...NUTRIENT_MAX},
  rnd = (k, v) => (NUTRIENT_INFO[k] ? roundNutrient(k, v) : round1(v));
export {RECIPE_LIMIT, INGREDIENT_LIMIT};

// Whole-recipe totals. A macro or extended nutrient is null when no ingredient recorded it (unknown, not zero); recorded counts the ones that did.
// rawGrams is the ingredients' weight when every ingredient has one. weight is the dish's weight for logging by grams:
// the cooked weight when given (cooking loses or gains water), else the raw weight.
export function recipeTotals(r) {
  const list = r?.ingredients || [],
    out = {
      kcal: round1(list.reduce((a, i) => a + (Number(i.kcal) || 0), 0)),
      recorded: {},
      rawGrams: list.length && list.every(i => i.grams > 0) ? round1(list.reduce((a, i) => a + i.grams, 0)) : null
    };
  // Extended nutrients appear only when an ingredient recorded them, so recipes without them look as they always did.
  for (const k of AMOUNTS) {
    const has = list.filter(i => given(i[k]));
    if (!has.length && NUTRIENT_INFO[k]) continue;
    out.recorded[k] = has.length;
    out[k] = has.length
      ? rnd(
          k,
          has.reduce((a, i) => a + i[k], 0)
        )
      : null;
  }
  out.weight = r?.cooked > 0 ? r.cooked : out.rawGrams;
  return out;
}

// One serving: totals divided by the number of servings, with the serving's weight when the dish's weight is known.
export function perServing(r) {
  const t = recipeTotals(r),
    n = r.servings > 0 ? r.servings : 1,
    out = {kcal: Math.round(t.kcal / n), grams: t.weight ? round1(t.weight / n) : null};
  for (const k of AMOUNTS) if (k in t) out[k] = t[k] === null ? null : rnd(k, t[k] / n);
  return out;
}

const fmt = n => String(round1(n));
// A calorie entry (no id) for servings of the recipe, or for grams of the finished dish. Descriptions follow My foods
// ("Chili × 2") so logged recipes show up as recent entries; a weight reads "Chili · 250 g". Throws a plain message.
export function recipeToEntry(r, {servings = 1, grams = null} = {}, date = TODAY()) {
  const t = recipeTotals(r);
  let f, description;
  if (given(grams)) {
    const g = Number(grams);
    if (!Number.isFinite(g) || g <= 0) throw Error('Enter a weight above 0.');
    if (!t.weight) throw Error('Add the cooked weight (or a weight for every ingredient) to log this recipe by weight.');
    if (g > 20000) throw Error('That is more than 20 kg. Check the amount.');
    f = g / t.weight;
    description = `${r.name} · ${fmt(g)} g`;
  } else {
    const n = Number(servings);
    if (!Number.isFinite(n) || n < 0.1 || n > 20) throw Error('Servings must be from 0.1 to 20.');
    f = n / r.servings;
    description = n === 1 ? r.name : `${r.name} × ${fmt(n)}`;
  }
  const kcal = Math.round(t.kcal * f);
  if (kcal < 1) throw Error('That amount has under 1 kcal, so there is nothing to log.');
  if (kcal > 20000) throw Error('That is over 20,000 kcal. Check the amount.');
  // An extended nutrient is logged only when every ingredient recorded it: a partial subtotal saved as an ordinary value
  // would count as the full amount on a complete day (limits, averages).
  const all = (r.ingredients || []).length;
  const e = {date, description: description.slice(0, 160), kcal};
  for (const k of AMOUNTS) if (t[k] != null && (!NUTRIENT_INFO[k] || t.recorded[k] === all)) e[k] = Math.min(MAX[k], rnd(k, t[k] * f));
  return e;
}

const num = (v, min, max, label, optional = false) => {
  if (!given(v)) {
    if (optional) return null;
    throw Error(`Enter ${label}.`);
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max)
    throw Error(
      `Enter ${label} from ${min.toLocaleString('en-US')} to ${max.toLocaleString('en-US')}${optional ? ', or leave it blank' : ''}.`
    );
  return n;
};
// One ingredient from loose input: name, kcal and macros for the amount used, and optionally grams, an amount label and a database id.
export function cleanIngredient(i) {
  const name = String(i?.name ?? '').trim();
  if (!name) throw Error('Give each ingredient a name.');
  if (name.length > 100) throw Error('Keep ingredient names to 100 characters.');
  const out = {name: name, kcal: round1(num(i.kcal, 0, 20000, `calories for ${name}`))},
    amount = String(i.amount ?? '')
      .trim()
      .slice(0, 80),
    grams = num(i.grams, 0.1, 20000, `a weight in grams for ${name}`, true);
  if (amount) out.amount = amount;
  if (grams !== null) out.grams = round1(grams);
  for (const k of MACROS) {
    const v = num(i[k], 0, MACRO_MAX[k], `${k} in grams for ${name}`, true);
    if (v !== null) out[k] = round1(v);
  }
  copyNutrients(out, i);
  if (Number.isInteger(i.fdcId) && i.fdcId > 0) out.fdcId = i.fdcId;
  return out;
}

// A clean recipe (no id or date) from loose input. Throws a plain message.
export function cleanRecipe(input) {
  const name = String(input?.name ?? '').trim();
  if (!name) throw Error('Give the recipe a name.');
  if (name.length > 100) throw Error('Keep the name to 100 characters.');
  const servings = num(input.servings, 0.1, 100, 'the number of servings'),
    cooked = num(input.cooked, 1, 50000, 'the cooked weight in grams', true);
  const list = Array.isArray(input.ingredients) ? input.ingredients : [];
  if (!list.length) throw Error('Add at least one ingredient.');
  if (list.length > INGREDIENT_LIMIT) throw Error(`A recipe holds at most ${INGREDIENT_LIMIT} ingredients.`);
  const r = {name, servings: round1(servings), cooked: cooked === null ? null : Math.round(cooked), ingredients: list.map(cleanIngredient)};
  if (recipeTotals(r).kcal / r.servings < 1) throw Error('A serving has under 1 kcal. Check the ingredients and servings.');
  validateRecipe(r);
  return r;
}

// Adds a recipe, or updates the one with `id` (keeping its id). Names must differ, ignoring case. Returns the saved record.
export function saveRecipe(state, input, id = '') {
  const r = cleanRecipe(input),
    list = state.recipes || [],
    old = id ? list.find(x => x.id === id) : null;
  const clash = list.find(x => x !== old && x.name.toLowerCase() === r.name.toLowerCase());
  if (clash) throw Error(`You already have a recipe called ${clash.name}.`);
  if (!old && list.length >= RECIPE_LIMIT) throw Error(`Recipes are full (${RECIPE_LIMIT}). Delete one to add another.`);
  const next = {id: old?.id || uid(), date: old?.date || TODAY(), ...r};
  state.recipes = old ? list.map(x => (x === old ? next : x)) : [...list, next];
  return next;
}

// The same ingredient at another weight: calories and macros scale with the grams. Needs a weight to scale from.
export function scaleIngredient(i, grams) {
  const g = Number(grams);
  if (!(i.grams > 0)) throw Error('This ingredient has no weight to scale from.');
  if (!Number.isFinite(g) || g < 0.1 || g > 20000) throw Error('Enter a weight from 0.1 to 20,000 g.');
  const f = g / i.grams,
    out = {...i, grams: round1(g), kcal: round1(i.kcal * f)};
  delete out.amount;
  for (const k of AMOUNTS) if (given(i[k])) out[k] = Math.min(MAX[k], rnd(k, i[k] * f));
  return out;
}

// Recipes as CSV rows (header first): one row per ingredient, with the recipe's servings and cooked weight on each.
export function recipeRows(state) {
  return [
    [
      'recipe',
      'servings',
      'cooked_g',
      'ingredient',
      'amount',
      'grams',
      'kcal',
      'protein_g',
      'carbs_g',
      'fat_g',
      'fiber_g',
      'usda_fdc_id',
      ...nutrientHeader()
    ],
    ...(state.recipes || []).flatMap(r =>
      r.ingredients.map(i => [
        r.name,
        r.servings,
        r.cooked,
        i.name,
        i.amount,
        i.grams,
        i.kcal,
        i.protein,
        i.carbs,
        i.fat,
        i.fiber,
        i.fdcId,
        ...nutrientCells(i)
      ])
    )
  ];
}
