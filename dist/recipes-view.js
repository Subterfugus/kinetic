// Recipes on the Calories page: the list with one-tap logging, and the editor, which adds ingredients from the food search
// (database, My foods, recent entries, other recipes) or by hand. Calculations live in recipes.js.
import {TODAY} from './store.js';
import {esc, icon, btn, field, num, dateLabel, modal} from './ui.js';
import {addCalorieEntry} from './nutrition.js';
import {recipeTotals, perServing, recipeToEntry, saveRecipe, scaleIngredient, cleanIngredient, INGREDIENT_LIMIT} from './recipes.js';
import {foodAdder, bindFoodAdder} from './food-search.js';
import {OZ} from './foods-db.js';
import {tracking} from './nutrients-view.js';
import {NUTRIENTS, NUTRIENT_INFO, nutrientText} from './nutrients.js';
import {trackAdds} from './meals.js';
import {offerUndo, entryDay} from './meals-view.js';

const MACROS = ['protein', 'carbs', 'fat', 'fiber'],
  given = v => v !== null && v !== undefined;
const line = v =>
  `${num(v.kcal)} kcal${MACROS.filter(k => given(v[k]))
    .map(k => ' · ' + num(v[k], 1) + ' g ' + k)
    .join('')}`;
const weightText = (g, imperial) => (imperial ? `${num(g / OZ, 1)} oz` : `${num(g)} g`);

export function recipesCard(C, day) {
  const list = [...(C.state.recipes || [])].sort((a, b) => a.name.localeCompare(b.name)),
    imperial = C.state.profile.units === 'imperial';
  return !list.length
    ? ''
    : `<section class="card rows" id="recipes"><div class="card-head"><h2>Recipes</h2>${btn('New recipe', 'recipe-add', 'small', 'plus')}</div>${list
        .map(r => {
          const s = perServing(r),
            w = recipeTotals(r).weight;
          return (
            `<div class="row food-row recipe-row">${icon('calories', 'row-icon')}<div class="entry-description"><strong>${esc(r.name)}</strong>` +
            `<p>${num(r.servings, 1)} ${r.servings === 1 ? 'serving' : 'servings'}${s.grams ? ` of ${weightText(s.grams, imperial)}` : ''} · each ${line(s)}</p></div>` +
            `<div class="row-actions"><input class="servings-input" type="number" name="recipe-amount-${esc(r.id)}" value="1" min="0.1" step="any" inputmode="decimal" aria-label="Amount of ${esc(r.name)}">` +
            `<select class="recipe-unit" name="recipe-unit-${esc(r.id)}" aria-label="Unit for ${esc(r.name)}" data-serving-grams="${s.grams || ''}">` +
            `<option value="serving">servings</option>${
              w ? `<option value="g">g</option><option value="oz">oz</option>` : ''
            }</select>${btn('Log', 'recipe-log:' + r.id, 'small primary', '', 'Log ' + r.name)}${btn(
              'Edit',
              'recipe-edit:' + r.id,
              'small',
              '',
              'Edit ' + r.name
            )}</div></div>`
          );
        })
        .join('')}${day === TODAY() ? '' : `<p class="meta">Logs to ${dateLabel(day)}.</p>`}</section>`;
}

const DETACHED = 'form="recipe-none"';

function recipeDialog(C, id = '') {
  const r = (C.state.recipes || []).find(x => x.id === id),
    imperial = C.state.profile.units === 'imperial',
    unit = imperial ? 'oz' : 'g';
  // Scale every change from the original figures. Scaling already rounded amounts loses nutrients at small weights.
  const row = base => ({base, current: base}),
    items = r ? r.ingredients.map(row) : [],
    ingredients = () => items.map(item => item.current);
  const cooked = r?.cooked ? (imperial ? Math.round((r.cooked / OZ) * 10) / 10 : r.cooked) : '';
  const d = modal(
    r ? 'Edit recipe' : 'New recipe',
    `<div class="form-grid"><div class="wide">${field(
      'name',
      'Recipe name',
      r?.name || '',
      'text',
      'required maxlength="100" placeholder="Chili, overnight oats…"'
    )}</div>${field('servings', 'Servings it makes', r?.servings ?? 4, 'number', 'required min="0.1" max="100" step="any"')}${field(
      'cooked',
      `Cooked weight (${unit}) · optional`,
      cooked,
      'number',
      `min="0" max="${imperial ? 1764 : 50000}" step="any"`,
      'Weigh the finished dish to log it by weight.'
    )}</div><h3 class="subsection">Ingredients</h3><div class="recipe-ingredients"></div>${foodAdder(C)}<div class="recipe-totals" aria-live="polite"></div>${
      r ? btn('Delete recipe', 'recipe-delete:' + r.id, 'small danger recipe-delete') : ''
    }`,
    async fd => {
      const g = fd.get('cooked'),
        grams = g === '' || g === null ? null : Number(g) * (imperial ? OZ : 1);
      saveRecipe(C.state, {name: fd.get('name'), servings: fd.get('servings'), cooked: grams, ingredients: ingredients()}, id);
      await C.save('');
    }
  );
  d.querySelector('[type=submit]').textContent = 'Save recipe';
  const box = d.querySelector('.recipe-ingredients'),
    totals = d.querySelector('.recipe-totals'),
    servings = d.querySelector('[name=servings]'),
    cookedInput = d.querySelector('[name=cooked]'),
    error = d.querySelector('.modal-body>.error');
  function paint() {
    const list = ingredients();
    box.innerHTML = list.length
      ? list
          .map(
            (i, n) =>
              `<div class="row recipe-ing"><div class="entry-description"><strong>${esc(i.name)}</strong><p>${
                i.amount ? esc(i.amount) + ' · ' : i.grams ? num(i.grams, 1) + ' g · ' : ''
              }${line(i)}</p></div><div class="row-actions">${
                i.grams > 0
                  ? `<label class="servings">g <input class="servings-input" type="number" ${DETACHED} data-grams="${n}" value="${i.grams}" min="0.1" max="20000" step="any" inputmode="decimal" aria-label="Grams of ${esc(i.name)}"></label>`
                  : ''
              }<button type="button" class="btn small danger" data-remove="${n}" aria-label="Remove ${esc(i.name)}">Remove</button></div></div>`
          )
          .join('')
      : '<p class="meta">No ingredients yet. Search for one below, or add it by hand.</p>';
    const draft = {
        servings: Number(servings.value) || 1,
        cooked: Number(cookedInput.value) > 0 ? Number(cookedInput.value) * (imperial ? OZ : 1) : null,
        ingredients: list
      },
      t = recipeTotals(draft),
      s = perServing(draft);
    totals.innerHTML = list.length
      ? `<div class="row"><span>Whole recipe</span><strong>${line(t)}</strong></div><div class="row">` +
        `<span>Each of ${num(draft.servings, 1)} ${draft.servings === 1 ? 'serving' : 'servings'}${s.grams ? ` (${weightText(s.grams, imperial)})` : ''}</span>` +
        `<strong>${line(s)}</strong></div>${
          MACROS.some(k => t.recorded[k] && t.recorded[k] < list.length)
            ? '<p class="meta">Some ingredients have no amount for a macro, so its total may be low.</p>'
            : ''
        }${
          t.rawGrams && draft.cooked
            ? `<p class="meta">Raw ingredients weigh ${weightText(t.rawGrams, imperial)}; the cooked weight is used for logging by weight.</p>`
            : ''
        }${extraLine(C.state, s, t, list.length)}`
      : '';
  }
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-remove]');
    if (!b) return;
    items.splice(Number(b.dataset.remove), 1);
    paint();
  });
  box.addEventListener('change', e => {
    const n = e.target.dataset.grams;
    if (n === undefined) return;
    try {
      const item = items[Number(n)];
      item.current = Number(e.target.value) === item.base.grams ? item.base : scaleIngredient(item.base, e.target.value);
      error.textContent = '';
    } catch (err) {
      error.textContent = err.message;
    }
    paint();
  });
  servings.addEventListener('input', paint);
  cookedInput.addEventListener('input', paint);
  const add = i => {
    if (items.length >= INGREDIENT_LIMIT) {
      error.textContent = `A recipe holds at most ${INGREDIENT_LIMIT} ingredients.`;
      return false;
    }
    items.push(row(cleanIngredient(i)));
    error.textContent = '';
    paint();
    return true;
  };
  bindFoodAdder(d, C, {add});
  paint();
  return d;
}

// Extended nutrients per serving, while tracking is on: each over the ingredients that recorded it, saying how many did (item 53).
function extraLine(state, s, t, n) {
  if (!tracking(state)) return '';
  const ks = NUTRIENTS.filter(k => s[k] != null);
  if (!ks.length) return '';
  return `<p class="meta recipe-nutrients">Each serving also: ${ks
    .map(
      k =>
        `${NUTRIENT_INFO[k].name.toLowerCase()} ${nutrientText(k, s[k])}${
          t.recorded[k] < n ? ` (${t.recorded[k]} of ${n} ingredients)` : ''
        }`
    )
    .join(' · ')}.</p>`;
}

// An empty or zero box is a mistake, not a request for one serving.
export function checkAmount(v, what = 'an amount') {
  const s = String(v ?? '').trim();
  if (s === '' || !(Number(s) > 0)) throw Error(`Enter ${what} above 0 to log.`);
  return s;
}
// Switching the unit converts the amount the app put in the box (the default 1 serving → its weight), so "1" never becomes
// "1 g". A number the user typed is kept: typing 100 and then picking g means 100 g.
export function convertAmount(amount, from, to, servingGrams) {
  if (!(servingGrams > 0)) return String(amount ?? '');
  const per = u => (u === 'serving' ? servingGrams : u === 'oz' ? OZ : 1),
    n = Number(amount),
    grams = String(amount ?? '').trim() !== '' && n > 0 ? n * per(from) : servingGrams /* an empty box becomes one serving */,
    v = grams / per(to),
    k = to === 'g' ? 1 : to === 'oz' ? 10 : 100;
  return String(Math.round(v * k) / k);
}
if (typeof document !== 'undefined')
  document.addEventListener('change', e => {
    const sel = e.target.closest?.('select.recipe-unit');
    if (!sel) return;
    const box = sel.closest('.row-actions')?.querySelector('.servings-input');
    if (box && box.value === (box.dataset.written ?? box.defaultValue)) {
      box.value = convertAmount(box.value, sel.dataset.unit || 'serving', sel.value, Number(sel.dataset.servingGrams));
      box.dataset.written = box.value;
    }
    sel.dataset.unit = sel.value;
  });

let logging = false;
export async function recipeAction(a, id, C) {
  if (a === 'recipe-add' || a === 'recipe-edit') {
    recipeDialog(C, a === 'recipe-edit' ? id : '');
    return true;
  }
  if (a === 'recipe-delete') {
    C.confirm('Delete this recipe?', 'It is removed from Recipes. Entries you already logged stay.', async () => {
      C.state.recipes = (C.state.recipes || []).filter(r => r.id !== id);
      await C.save('');
    });
    return true;
  }
  if (a === 'recipe-log') {
    /* One entry per press: a double tap would otherwise log the recipe twice. */ if (logging) return true;
    logging = true;
    try {
      const r = (C.state.recipes || []).find(x => x.id === id);
      if (!r) throw Error('That recipe is no longer saved.');
      const amount = checkAmount(document.querySelector(`[name="recipe-amount-${CSS.escape(id)}"]`)?.value),
        unit = document.querySelector(`[name="recipe-unit-${CSS.escape(id)}"]`)?.value || 'serving',
        date = entryDay(C);
      const undo = trackAdds(C.state, () =>
          addCalorieEntry(
            C.state,
            recipeToEntry(r, unit === 'serving' ? {servings: amount} : {grams: Number(amount) * (unit === 'oz' ? OZ : 1)}, date)
          )
        ),
        msg = `Logged ${r.name} for ${date === TODAY() ? 'today' : dateLabel(date)}`;
      await C.save(msg);
      offerUndo(msg, undo);
    } finally {
      logging = false;
    }
    return true;
  }
  return false;
}
