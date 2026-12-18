// Food search panel, used by the calorie dialog (fills the entry), the recipe editor and the saved-meal editor (both through
// foodAdder: the search plus adding by hand). Recipes and
// My foods come first, then recent entries, then the offline USDA database, which loads the first time the search box is
// used. Picking a result opens a portion picker. Open Food Facts is searched only when the person presses the button.
import {esc, num, dateLabel} from './ui.js';
import {loadFoods, loadNutrients, searchAll, portionUnits, foodEntry, searchOnline, amountText, splitAmount, OZ} from './foods-db.js';
import {NUTRIENTS, copyNutrients} from './nutrients.js';
import {scaleProduct} from './barcode.js';
import {round1} from './science.js';
import {foodToEntry} from './nutrition.js';
import {recipeToEntry, perServing, recipeTotals} from './recipes.js';
import {nutrientFields} from './nutrients-view.js';

const MACROS = ['protein', 'carbs', 'fat', 'fiber'],
  given = v => v !== null && v !== undefined;
const line = v =>
  `${num(v.kcal)} kcal${MACROS.filter(k => given(v[k]))
    .map(k => ' · ' + num(v[k], 1) + ' g ' + k)
    .join('')}`;
const DETACHED = 'form="food-search-none"';

export const foodSearchPanel = (label = 'Search foods') =>
  `<div class="food-search"><div class="field"><label for="food-query">${esc(label)}</label>` +
  `<input id="food-query" class="food-query" type="search" name="foodQuery" ${DETACHED} autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" maxlength="100" placeholder="Oats, chicken breast, banana…"></div>` +
  `<p class="meta food-status" role="status"></p><div class="food-results"></div><div class="food-pick" hidden></div></div>`;

// What a result can be measured in, and how an amount turns into values. Each kind returns {entry, ingredient} for qty × unit.
function units(item, profile) {
  const imperial = profile.units === 'imperial';
  if (item.type === 'usda') return portionUnits(item.food, profile.units);
  if (item.type === 'online') {
    const p = item.product,
      u = p.unit,
      w = [
        {label: u, grams: 1, weight: true},
        {label: 'oz', grams: OZ, weight: true}
      ];
    return [...(p.serving ? [{label: `serving (${num(p.serving, 1)} ${u})`, grams: p.serving}] : []), ...(imperial ? w.reverse() : w)];
  }
  if (item.type === 'food') return [{label: item.food.serving ? `serving (${item.food.serving})` : 'serving', serving: true}];
  const w = recipeTotals(item.recipe).weight,
    ws = w
      ? [
          {label: 'g', grams: 1, weight: true},
          {label: 'oz', grams: OZ, weight: true}
        ]
      : [];
  return [{label: 'serving', serving: true, grams: w ? w / item.recipe.servings : undefined}, ...(imperial ? ws.reverse() : ws)];
}

function compute(item, unit, qty) {
  const n = Number(qty);
  if (!Number.isFinite(n) || n <= 0) throw Error('Enter an amount above 0.');
  if (item.type === 'usda') {
    const {entry, grams} = foodEntry(item.food, unit, n),
      f = item.food,
      x = grams / 100,
      ing = {name: f.name, amount: amountText(unit, n), grams: round1(grams), kcal: round1(f.kcal * x), fdcId: f.fdcId};
    for (const k of MACROS) if (given(f[k])) ing[k] = round1(f[k] * x);
    copyNutrients(ing, f, x);
    return {entry, grams, ingredient: ing};
  }
  if (item.type === 'online') {
    const p = item.product,
      grams = n * unit.grams;
    if (grams > 20000) throw Error('That is more than 20 kg. Check the amount.');
    const v = scaleProduct(p, grams),
      name = `${p.name}${p.brand ? ' (' + p.brand + ')' : ''}`,
      entry = {description: `${name} · ${num(grams, 1)} ${p.unit}`.slice(0, 160), kcal: v.kcal},
      ing = {name: name.slice(0, 100), amount: `${num(grams, 1)} ${p.unit}`, kcal: round1((p.per100.kcal * grams) / 100)};
    if (p.unit === 'g') ing.grams = round1(grams);
    for (const k of MACROS)
      if (v[k] !== null) {
        entry[k] = v[k];
        ing[k] = round1((p.per100[k] * grams) / 100);
      }
    copyNutrients(entry, v);
    copyNutrients(ing, v);
    return {entry, grams, ingredient: ing};
  }
  if (item.type === 'food') {
    const f = item.food,
      entry = foodToEntry(f, undefined, n),
      ing = {name: f.name, amount: `${num(n, 2)} × ${f.serving || 'serving'}`, kcal: round1(f.kcal * n)};
    for (const k of MACROS) if (given(f[k])) ing[k] = round1(f[k] * n);
    copyNutrients(ing, f, n);
    delete entry.date;
    return {entry, grams: null, ingredient: ing};
  }
  const r = item.recipe,
    entry = recipeToEntry(r, unit.serving ? {servings: n} : {grams: n * unit.grams});
  delete entry.date;
  const t = recipeTotals(r),
    grams = unit.serving ? (t.weight ? (t.weight * n) / r.servings : null) : n * unit.grams,
    f = unit.serving ? n / r.servings : grams / t.weight,
    ing = {name: r.name, amount: unit.serving ? `${num(n, 2)} × serving` : `${num(grams, 1)} g`, kcal: round1(t.kcal * f)};
  if (grams) ing.grams = round1(grams);
  for (const k of MACROS) if (t[k] !== null) ing[k] = round1(t[k] * f);
  // A nested recipe must also omit nutrients that only some of its ingredients recorded.
  copyNutrients(ing, entry);
  return {entry, grams, ingredient: ing};
}

const label = item =>
  item.type === 'usda'
    ? item.food.name
    : item.type === 'online'
      ? item.product.name
      : item.type === 'food'
        ? item.food.name
        : item.type === 'recipe'
          ? item.recipe.name
          : item.entry.description;
function meta(item) {
  if (item.type === 'recipe') return `Recipe · ${num(perServing(item.recipe).kcal)} kcal a serving`;
  if (item.type === 'food')
    return `My foods · ${num(item.food.kcal)} kcal ${item.food.serving ? 'per ' + esc(item.food.serving) : 'a serving'}`;
  if (item.type === 'recent') return `Logged ${esc(dateLabel(item.entry.date))} · ${line(item.entry)}`;
  if (item.type === 'online')
    return `${item.product.brand ? esc(item.product.brand) + ' · ' : ''}${num(item.product.per100.kcal)} kcal per 100 ${item.product.unit} · Open Food Facts`;
  return `${num(item.food.kcal)} kcal per 100 g${item.recent ? ' · logged before' : ''}`;
}

// mode 'entry' (fill the dialog) and 'item' (add to a saved meal) call onPick({entry}) with a calorie entry's description, kcal,
// macros and nutrients, plus its meal for a recent entry; mode 'ingredient' calls onPick({ingredient}). onPick returns false when it
// refused the food.
export function bindFoodSearch(root, C, {mode = 'entry', onPick}) {
  const panel = root.querySelector('.food-search');
  if (!panel) return;
  const input = panel.querySelector('.food-query'),
    status = panel.querySelector('.food-status'),
    results = panel.querySelector('.food-results'),
    pick = panel.querySelector('.food-pick');
  let index = null,
    failed = '',
    items = [],
    more = false,
    online = null,
    onlineError = '',
    seq = 0,
    timer = 0;
  // With extended nutrients on, their per-100 g values (a second file) are attached before the first results; if that file can't
  // load, search still works without them.
  const load = () => {
    if (index || failed === 'loading') return;
    failed = 'loading';
    status.textContent = 'Loading the food database…';
    /* A portion picker opened before the database arrived stays open; the results catch up when it closes. */ const loaded = () => {
      if (pick.hidden) render();
      else status.textContent = failed;
    };
    loadFoods()
      .then(i => (C.state.profile.trackNutrients ? loadNutrients(i).catch(() => i) : i))
      .then(
        i => {
          index = i;
          failed = '';
          loaded();
        },
        err => {
          failed = err.message;
          loaded();
        }
      );
  };
  const row = (item, i) =>
    `<button type="button" class="food-result" data-pick="${i}"><span class="food-result-name">${esc(label(item))}</span>` +
    `<span class="food-result-meta">${meta(item)}</span></button>`;
  function render() {
    const q = input.value.trim();
    pick.hidden = true;
    pick.innerHTML = '';
    results.hidden = false;
    if (q.length < 2) {
      items = [];
      results.innerHTML = '';
      status.textContent = failed && failed !== 'loading' ? failed : '';
      return;
    }
    const s = C.state,
      found = searchAll(s, index, q, {limit: more ? 25 : 6}),
      groups = [
        ['Recipes and My foods', found.mine],
        ['Recent', found.recent],
        ['Food database · USDA', found.db],
        ['Open Food Facts', (online?.query === q ? online.products : []).map(product => ({type: 'online', product}))]
      ];
    items = [];
    let html = '';
    for (const [title, list] of groups) {
      if (!list.length) continue;
      html += `<p class="food-group">${title}</p>` + list.map(x => row(x, items.push(x) - 1)).join('');
    }
    const total = found.mine.length + found.recent.length + found.db.length;
    if (index && found.db.length === 6 && !more)
      html += '<button type="button" class="btn small ghost food-more" data-more>More from the database</button>';
    html +=
      `<div class="food-online"><button type="button" class="btn small" data-online>Search Open Food Facts online</button>` +
      `<p class="meta">Branded products. Data © Open Food Facts contributors (ODbL).</p>${
        online?.query === q && !online.products.length ? '<p class="meta">No products with calorie values found online.</p>' : ''
      }${onlineError ? `<p class="barcode-error" role="alert">${esc(onlineError)}</p>` : ''}</div>`;
    results.innerHTML = html;
    status.textContent =
      failed && failed !== 'loading'
        ? failed
        : !index
          ? 'Loading the food database…'
          : total
            ? `${total === 1 ? '1 match' : total + ' matches'}${found.db.length ? ', values per 100 g from USDA FoodData Central' : ''}.`
            : 'No matches. Check the spelling, try fewer words, or search online.';
  }
  function open(item) {
    if (item.type === 'recent') {
      const e = item.entry,
        v = {description: e.description, kcal: e.kcal, ...(e.meal ? {meal: e.meal} : {})};
      for (const k of MACROS) if (given(e[k])) v[k] = e[k];
      const ing = {name: String(e.description).slice(0, 100), amount: 'as logged', kcal: e.kcal};
      for (const k of MACROS) if (given(e[k])) ing[k] = e[k];
      copyNutrients(v, e);
      copyNutrients(ing, e);
      done({entry: v, ingredient: ing});
      return;
    }
    const us = units(item, C.state.profile),
      p = item.product,
      warn = item.type === 'online' ? p.warnings : [],
      basis =
        item.type === 'usda'
          ? `Per 100 g: ${line(item.food)}. USDA FoodData Central #${esc(item.food.fdcId)}.`
          : item.type === 'online'
            ? `Per 100 ${p.unit}: ${line(p.per100)}. Open Food Facts.`
            : item.type === 'food'
              ? `One serving: ${line(item.food)}.`
              : `One serving (of ${num(item.recipe.servings, 1)}): ${line(perServing(item.recipe))}.`;
    // An amount typed with the food ("2 eggs", "150 g chicken") starts the picker: in that weight unit, or as a count of the first household portion.
    const typed = splitAmount(input.value);
    let ui = 0,
      start = us[0].weight ? (us[0].label === 'oz' ? 4 : 100) : 1;
    if (typed.qty) {
      const w = typed.unit && us.findIndex(u => u.weight && u.label === typed.unit);
      if (typed.unit && w >= 0) {
        ui = w;
        start = typed.qty;
      } else if (!typed.unit && !us[0].weight) start = typed.qty;
    }
    const imperial = C.state.profile.units === 'imperial',
      weight = g => (imperial ? num(g / OZ, 1) + ' oz' : num(g, g < 10 ? 1 : 0) + ' g');
    pick.innerHTML =
      `<div class="food-pick-head"><strong>${esc(label(item))}</strong>` +
      `<button type="button" class="btn small ghost" data-back>Back</button></div><p class="meta">${basis}</p>${warn
        .map(w => `<p class="notice warning barcode-warning">${esc(w)}</p>`)
        .join('')}${
        us.filter(u => !u.weight && !u.serving).length
          ? `<div class="quick-picks food-portions">${us
              .map((u, i) =>
                u.weight || u.serving
                  ? ''
                  : `<button type="button" class="btn small" data-unit="${i}">${esc(u.label)} · ${weight(u.grams)}</button>`
              )
              .join('')}</div>`
          : ''
      }<div class="food-amount"><div class="field"><label for="food-qty">Amount</label>` +
      `<input id="food-qty" name="foodQty" ${DETACHED} type="number" min="0" step="any" inputmode="decimal" value="${start}"></div>` +
      `<div class="field"><label for="food-unit">Unit</label><select id="food-unit" name="foodUnit" ${DETACHED}>${us
        .map((u, i) => `<option value="${i}">${esc(u.label)}</option>`)
        .join('')}</select></div></div><p class="food-total" aria-live="polite"></p><p class="barcode-error" role="alert"></p>` +
      `<div class="button-group"><button type="button" class="btn primary" data-use>${
        {entry: 'Use these values', item: 'Add to meal'}[mode] || 'Add to recipe'
      }</button></div>`;
    results.hidden = true;
    pick.hidden = false;
    const qty = pick.querySelector('[name=foodQty]'),
      unit = pick.querySelector('[name=foodUnit]'),
      total = pick.querySelector('.food-total'),
      error = pick.querySelector('.barcode-error'),
      use = pick.querySelector('[data-use]');
    unit.value = String(ui);
    let last = us[ui];
    const update = () => {
      error.textContent = '';
      try {
        const v = compute(item, us[Number(unit.value)], qty.value);
        total.textContent = `${v.grams ? weight(v.grams) + ' · ' : ''}${line(v.entry)}`;
        use.disabled = false;
        return v;
      } catch (err) {
        total.textContent = '';
        error.textContent = err.message;
        use.disabled = true;
        return null;
      }
    };
    // Switching units keeps the same amount of food when both units have a weight: 1 medium (118 g) becomes 118 g.
    unit.onchange = () => {
      const to = us[Number(unit.value)],
        g = Number(qty.value) * (last.grams || 0);
      if (g > 0 && to.grams) qty.value = String(Math.round((g / to.grams) * 100) / 100);
      last = to;
      update();
    };
    qty.oninput = update;
    qty.onkeydown = e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        use.click();
      }
    };
    pick.querySelectorAll('[data-unit]').forEach(
      b =>
        (b.onclick = () => {
          unit.value = b.dataset.unit;
          last = us[Number(b.dataset.unit)];
          qty.value = '1';
          update();
        })
    );
    pick.querySelector('[data-back]').onclick = () => {
      render();
      input.focus({preventScroll: true});
    };
    use.onclick = () => {
      const v = update();
      if (v) done(v);
    };
    update();
    qty.focus({preventScroll: true});
    qty.select();
    pick.scrollIntoView?.({block: 'nearest'});
  }
  function done(v) {
    input.value = '';
    more = false;
    online = null;
    onlineError = '';
    render();
    const ok = onPick(mode === 'ingredient' ? {ingredient: v.ingredient} : {entry: v.entry}) !== false;
    status.textContent = !ok
      ? ''
      : mode === 'entry'
        ? `Filled in below: ${v.entry.description}.`
        : `Added ${mode === 'item' ? v.entry.description : v.ingredient.name}.`;
  }
  input.addEventListener('focus', load);
  input.addEventListener('input', () => {
    load();
    more = false;
    onlineError = '';
    clearTimeout(timer);
    timer = setTimeout(render, 80);
  });
  input.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    clearTimeout(timer);
    render();
    if (items[0]) open(items[0]);
  });
  results.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.pick !== undefined) {
      /* A refresh still waiting from the last letter typed would close the portion picker again. */ clearTimeout(timer);
      const item = items[Number(b.dataset.pick)];
      if (item) open(item);
      return;
    }
    if (b.hasAttribute('data-more')) {
      more = true;
      render();
      return;
    }
    if (b.hasAttribute('data-online')) {
      const q = input.value.trim(),
        mine = ++seq;
      onlineError = '';
      b.disabled = true;
      b.textContent = 'Searching…';
      try {
        const products = await searchOnline(q);
        if (mine === seq) {
          online = {query: q, products};
          render();
        }
      } catch (err) {
        if (mine === seq) {
          onlineError = err.message;
          render();
        }
      }
    }
  });
  root.addEventListener(
    'close',
    () => {
      seq++;
      clearTimeout(timer);
    },
    {once: true}
  );
}

// The food search with "by hand" fields under it. The fields sit outside the dialog's form, so they never block or join its save.
const HAND = 'form="recipe-none"';
const handField = (name, label, attrs = '') =>
  `<div class="field"><label for="ri-${name}">${label}</label><input id="ri-${name}" name="ri-${name}" ${HAND} ${attrs}></div>`;
const decimal = 'type="number" min="0" step="any" inputmode="decimal"';
export const foodAdder = (C, {label = 'Add an ingredient', manual = 'Add an ingredient by hand', weight = true} = {}) =>
  `<div class="recipe-add">${foodSearchPanel(label)}<details class="recipe-manual"><summary>${manual}</summary>` +
  `<div class="form-grid">${handField('name', 'Name', 'type="text" maxlength="100"')}${
    weight ? handField('grams', 'Weight (g) · optional', decimal) : ''
  }${handField('kcal', 'Calories (kcal)', 'type="number" min="0" max="20000" step="any" inputmode="decimal"')}${MACROS.map(k =>
    handField(k, `${k[0].toUpperCase() + k.slice(1)} (g) · optional`, decimal)
  ).join('')}</div>${nutrientFields(C.state, {}, {prefix: 'ri-', attrs: HAND})}<p class="barcode-error manual-error" role="alert"></p>` +
  `<button type="button" class="btn small" data-manual-add>${weight ? 'Add ingredient' : 'Add food'}</button></details></div>`;
// add(food) gets a search pick (an ingredient, or an entry with mode 'item') or the values typed by hand (name, description, grams,
// kcal, macros, nutrients), and returns false, or throws, when it refuses it.
export function bindFoodAdder(d, C, {mode = 'ingredient', add}) {
  bindFoodSearch(d, C, {
    mode,
    onPick: ({ingredient, entry}) => {
      if (add(ingredient || entry) === false) return false;
      d.querySelector('.food-query')?.focus({preventScroll: true});
    }
  });
  const box = d.querySelector('.recipe-manual'),
    error = box.querySelector('.manual-error'),
    v = k => box.querySelector(`[name="ri-${k}"]`)?.value ?? '';
  box.querySelector('[data-manual-add]').onclick = () => {
    error.textContent = '';
    try {
      if (!v('name').trim()) throw Error('Enter a name.');
      if (
        add({
          name: v('name'),
          description: v('name'),
          grams: v('grams'),
          kcal: v('kcal'),
          ...Object.fromEntries([...MACROS, ...NUTRIENTS].map(k => [k, v(k)]))
        }) === false
      )
        return;
      box.querySelectorAll('input').forEach(x => {
        x.value = '';
      });
      box.querySelector('[name="ri-name"]').focus({preventScroll: true});
    } catch (err) {
      error.textContent = err.message;
    }
  };
}
