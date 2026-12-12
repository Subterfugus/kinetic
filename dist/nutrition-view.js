// Nutrition screens (1.15): the calorie dialog with macros and meals, My foods, macro bars and the Targets card on the Calories page,
// and the saved foods in the quick-log chooser. Calculations live in nutrition.js.
import {TODAY, uid} from './store.js';
import {esc, icon, btn, field, select, num, dateLabel, modal, toast, formData, dayTrack, chartBar} from './ui.js';
import {currentWeight, calorieGoal, addDays} from './science.js';
import {
  MACROS,
  MACRO_NAMES,
  MEALS,
  MEAL_NAMES,
  dayMacros,
  periodMacros,
  macroSuggestion,
  proteinByMeal,
  cleanEntry,
  addCalorieEntry,
  foodToEntry,
  saveFood,
  entryToFood,
  foodsByUse,
  recentEntries
} from './nutrition.js';
import {MACRO_TARGETS} from './validation.js';
import {barcodePanel, bindBarcode} from './barcode.js';
import {foodSearchPanel, bindFoodSearch} from './food-search.js';
import {nutrientFields, nutrientInput, fillNutrients} from './nutrients-view.js';
import {trackAdds} from './meals.js';
import {suggestPanel, bindSuggest, offerUndo, entryDay, dayShown} from './meals-view.js';

const TARGET = {protein: 'proteinTarget', carbs: 'carbTarget', fat: 'fatTarget', fiber: 'fiberTarget'},
  EXTRA = ['carbs', 'fat', 'fiber'];
const STEP = 'min="0" step="any"',
  MAX = {protein: 1000, carbs: 2000, fat: 1000, fiber: 300};
const macroField = (k, value, optional = false) =>
  field(k, MACRO_NAMES[k] + ' (g)' + (optional ? ' · optional' : ''), value ?? '', 'number', `${STEP} max="${MAX[k]}"`);
// Carbs, fat and fiber sit in one compact row under the main fields, easy to skip.
const extraRow = r =>
  `<fieldset class="macro-row"><legend>Carbs, fat and fiber · optional</legend>${EXTRA.map(k => macroField(k, r[k])).join('')}</fieldset>`;
// "640 kcal · 42 g protein · 60 g carbs", the order the Calories page has always used.
export const macroLine = r =>
  `${num(r.kcal)} kcal${MACROS.filter(k => r[k] != null)
    .map(k => ' · ' + num(r[k], 1) + ' g ' + k)
    .join('')}`;

// Add or edit a calorie entry. New entries go to entryDay unless a day is given, start at mealChosen when one was already picked, and
// offer My foods (scaled by servings) and the last few foods to log again.
export function calorieDialog(C, id = '', day = '', mealChosen = '') {
  const s = C.state,
    c = s.calories.find(x => x.id === id) || {date: day || entryDay(C), description: '', kcal: '', meal: mealChosen},
    recent = id ? [] : recentEntries(s).slice(0, 6);
  const foods = id ? [] : foodsByUse(s).slice(0, 8);
  const d = modal(
    id ? 'Edit calorie entry' : 'Add calories',
    `${
      id ? '' : suggestPanel(C, c.date, c.meal) + foodSearchPanel() + (C.aiFoodButton?.('meal-ai-entry') || '') + barcodePanel()
    }<div class="form-grid">${field('date', 'Date', c.date, 'date', 'required max="' + TODAY() + '"')}${field(
      'kcal',
      'Calories (kcal)',
      c.kcal,
      'number',
      'required min="1" max="20000" step="1"'
    )}${macroField('protein', c.protein, true)}${select('meal', 'Meal · optional', c.meal || '', [
      ['', 'Not set'],
      ...MEALS.map(m => [m, MEAL_NAMES[m]])
    ])}</div>${extraRow(c)}${nutrientFields(s, c)}<div class="form-grid"><div class="wide">${field(
      'description',
      'Description · optional',
      c.description,
      'text',
      'maxlength="160"'
    )}</div></div><label class="check"><input type="checkbox" name="saveFood"> Save to My foods</label>${
      foods.length
        ? `<div class="quick-picks food-picks"><span class="meta">My foods</span>` +
          `<label class="servings">Servings <input name="servings" form="servings-none" type="number" value="1" min="0.1" max="20" step="any" inputmode="decimal"></label>${foods
            .map(f => `<button type="button" class="btn small" data-food="${esc(f.id)}">${esc(f.name)} · ${num(f.kcal)} kcal</button>`)
            .join('')}</div>`
        : ''
    }${
      recent.length
        ? `<div class="quick-picks"><span class="meta">Log again</span>${recent
            .map(
              (r, i) =>
                `<button type="button" class="btn small" data-fill="${i}">${esc(r.description)} · ${num(r.kcal)} kcal${
                  r.protein != null ? ' · ' + num(r.protein, 1) + ' g protein' : ''
                }</button>`
            )
            .join('')}</div>`
        : ''
    }`,
    async fd => {
      // A picked food's servings box sits outside the form, so the form's own checks skip it, and an empty, zero or out-of-range
      // amount leaves the last calculation in the fields: refuse to save that. A valid amount has already been applied as typed.
      if (chosen) {
        const n = servings.value.trim() === '' ? NaN : Number(servings.value);
        if (!Number.isFinite(n) || n < 0.1 || n > 20) {
          badServings(true);
          servings.focus();
          throw Error('Servings: enter a number from 0.1 to 20, or pick another food.');
        }
        badServings(false);
      }
      barcode.check();
      // Read now, not when the dialog opened: a failed save replaces C.state with the last good journal while the dialog stays open.
      const s = C.state,
        v = {
          id: id || uid(),
          ...cleanEntry({
            date: fd.get('date'),
            kcal: fd.get('kcal'),
            description: fd.get('description'),
            meal: fd.get('meal'),
            ...Object.fromEntries(MACROS.map(k => [k, fd.get(k)])),
            ...nutrientInput(fd, c)
          })
        };
      let keep = fd.has('saveFood');
      if (keep) {
        if (!v.description) throw Error('Add a description to save this to My foods.');
        if (v.description.length > 100)
          throw Error('To save it to My foods, keep the description to 100 characters (it becomes the food’s name).');
        const prior = (s.foods || []).find(x => x.name.toLowerCase() === v.description.toLowerCase());
        if (prior) {
          const {id: _, date: __, ...known} = prior;
          saveFood(s, {...known, ...entryToFood(v)});
        } else saveFood(s, entryToFood(v));
        keep = prior ? 'updated' : 'added';
      }
      s.calories = id ? s.calories.map(x => (x.id === id ? v : x)) : [...s.calories, v];
      s.calorieDays = s.calorieDays.filter(x => x !== v.date && (!id || x !== c.date));
      await C.save(
        !keep && dayShown(C, v.date)
          ? ''
          : (v.date === TODAY() ? 'Calories saved for today' : 'Calories saved for ' + dateLabel(v.date)) +
              (keep === 'updated' ? ' and updated in My foods' : keep ? ' and added to My foods' : '')
      );
    },
    // On a phone, focusing Calories would cover the search, the barcode and the recent foods with a number keyboard.
    !id && matchMedia('(pointer:coarse)').matches ? {focus: '#modal-title'} : {}
  );
  // The meal comes along when the source has one (a Log again entry). Focus goes to the amount to check, not straight to Save:
  // the servings box for My foods, else calories.
  const fill = (e, focus = true) => {
    d.querySelector('[name=kcal]').value = e.kcal;
    d.querySelector('[name=description]').value = e.description;
    for (const k of MACROS) d.querySelector(`[name=${k}]`).value = e[k] ?? '';
    meal(e);
    fillNutrients(d, e);
    if (focus) ((chosen && d.querySelector('[name=servings]')) || d.querySelector('[name=kcal]')).focus();
  };
  // A meal the person chose stays. Otherwise a source with a meal sets it, and one without clears a meal the previous source set, so
  // a Log again dinner followed by a My foods pick doesn't stay filed as dinner.
  let filledMeal = null,
    ownMeal = !!mealChosen;
  d.querySelector('[name=meal]').addEventListener('change', e => {
    ownMeal = e.target.value !== '';
  });
  const meal = e => {
    const m = d.querySelector('[name=meal]');
    if (ownMeal) return;
    if (e.meal) {
      m.value = e.meal;
      filledMeal = e.meal;
    } else if (filledMeal && m.value === filledMeal) {
      m.value = c.meal || '';
      filledMeal = null;
    }
  };
  let chosen = null;
  const servings = d.querySelector('[name=servings]'),
    error = d.querySelector('.error'),
    badServings = bad => {
      if (!servings) return;
      if (bad) {
        servings.setAttribute('aria-invalid', 'true');
        servings.setAttribute('aria-describedby', error.id);
      } else if (servings.getAttribute('aria-invalid')) {
        servings.removeAttribute('aria-invalid');
        servings.removeAttribute('aria-describedby');
        if (error.dataset.servings) error.textContent = '';
      }
      if (bad) error.dataset.servings = '1';
      else delete error.dataset.servings;
    },
    fromFood = focus => {
      try {
        fill(foodToEntry(chosen, TODAY(), Number(servings.value || 1)), focus);
        badServings(false);
      } catch (err) {
        badServings(true);
        error.textContent = err.message;
      }
    };
  d.querySelectorAll('[data-fill]').forEach(
    b =>
      (b.onclick = () => {
        barcode.clear();
        chosen = null;
        badServings(false);
        fill(recent[Number(b.dataset.fill)]);
      })
  );
  d.querySelectorAll('[data-food]').forEach(
    b =>
      (b.onclick = () => {
        chosen = s.foods.find(f => f.id === b.dataset.food);
        if (chosen) {
          barcode.clear();
          fromFood(true);
        }
      })
  );
  servings?.addEventListener('input', () => {
    if (!chosen) return;
    if (servings.value.trim() !== '' && Number(servings.value) > 0) fromFood(false);
    else badServings(true);
  });
  // Enter in the servings box saves, as in the form's own fields.
  servings?.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      d.querySelector('form').requestSubmit();
    }
  });
  const barcode = bindBarcode(d, e => {
    chosen = null;
    badServings(false);
    fill(e, false);
  });
  bindFoodSearch(d, C, {
    onPick: ({entry}) => {
      barcode.clear();
      chosen = null;
      badServings(false);
      fill(entry);
    }
  });
  if (!id) bindSuggest(d, C, {date: () => d.querySelector('[name=date]').value, follow: d.querySelector('[name=meal]')});
  return d;
}

// Carbs, fat and fiber for one day, shown under the protein meter. A macro with a target gets a bar.
export function macroMeters(C, day) {
  const p = C.state.profile,
    m = dayMacros(C.state, day),
    partial = EXTRA.some(k => m.recorded[k] && m.recorded[k] < m.entries);
  if (EXTRA.every(k => m[k] === null && !p[TARGET[k]])) return mealProtein(C, day);
  return `<div class="macro-meters">${EXTRA.map(k => {
    const t = p[TARGET[k]],
      g = m[k];
    return `<div class="macro-meter"><div class="meter-head"><span style="color:var(--${k},var(--green))">${MACRO_NAMES[k]}</span><span class="mono">${
      g === null ? '—' + (t ? ' / ' + num(t) + ' g' : '') : num(g) + (t ? ' / ' + num(t) : '') + ' g'
    }</span></div>${
      t ? `<div class="progress ${k}" aria-hidden="true"><span style="width:${Math.min(100, ((g || 0) / t) * 100)}%"></span></div>` : ''
    }</div>`;
  }).join(
    ''
  )}</div>${partial ? '<p class="meta macro-note">Some entries have no macros, so totals may be low.</p>' : ''}${mealProtein(C, day)}`;
}

// Protein spread over the day's meals, once two or more meals have protein logged.
function mealProtein(C, day) {
  const by = proteinByMeal(C.state, day);
  if (by.length < 2) return '';
  return `<p class="meta macro-note meal-protein">Protein by meal: ${by
    .map(x => `${MEAL_NAMES[x.meal]} ${num(x.protein)} g`)
    .join(' · ')}</p>`;
}

// A suggestion within the limits a target may take, so what is shown is what gets stored (a very low calorie target can leave 0 g of carbohydrate).
const TARGET_LIMITS = {proteinTarget: [20, 500], ...MACRO_TARGETS},
  fitTarget = (k, v) => (v === null ? null : Math.min(TARGET_LIMITS[TARGET[k]][1], Math.max(TARGET_LIMITS[TARGET[k]][0], v)));
function suggestion(C) {
  const p = C.state.profile,
    sug = macroSuggestion(p, currentWeight(C.state)?.kg ?? null, p.calorieTarget);
  for (const k of MACROS) sug[k] = fitTarget(k, sug[k]);
  return sug;
}

// One card for every daily target. An empty calories box means the calculated figure, or none until Settings has what it needs.
const gram = v => (v == null ? 'not set' : num(v) + ' g');
export function targetsCard(C) {
  bind(C);
  const p = C.state.profile,
    g = calorieGoal(C.state),
    manual = p.calorieMode === 'manual',
    sug = suggestion(C),
    differ = MACROS.filter(k => sug[k] !== null && sug[k] !== p[TARGET[k]]),
    off = g.ready && Math.abs(g.delta) >= 10;
  const note = manual
    ? 'Your own number.'
    : g.ready
      ? `Calculated from your profile and weight: ${num(g.maintenance)} kcal to maintain${
          off ? `, ${g.delta > 0 ? '+' : '−'}${num(Math.abs(g.delta))} kcal. ${g.label}` : ''
        }.`
      : p.calorieTarget
        ? `Calculated earlier. ${g.reason}`
        : `${g.reason} Or type your own number.`;
  return `<section class="card" id="targets"><h2>Targets per day</h2><form id="targets-form"><div class="form-grid targets-grid"><div class="wide">${field(
    'target',
    'Calories (kcal)',
    p.calorieTarget ?? '',
    'number',
    'min="500" max="10000" step="1"',
    note
  )}${
    manual && g.ready
      ? btn(`Use calculated: ${num(g.value)} kcal`, 'calorie-auto', 'small')
      : !g.ready && !manual
        ? btn('Open Settings', 'go-settings:profile', 'small')
        : ''
  }</div>${MACROS.map(k =>
    field(
      k + '-target',
      MACRO_NAMES[k] + ' (g)',
      p[TARGET[k]] ?? '',
      'number',
      `min="${TARGET_LIMITS[TARGET[k]][0]}" max="${TARGET_LIMITS[TARGET[k]][1]}" step="1"`
    )
  ).join('')}</div><button class="btn primary" type="submit">Save targets</button></form>${
    differ.length
      ? `<div class="macro-suggest"><h3>Suggested</h3><p class="meta">${MACROS.filter(k => sug[k] !== null)
          .map(k => `${num(sug[k])} g ${k}`)
          .join(' · ')}</p>${btn('Use suggested targets', 'macro-suggest', 'small')}</div>`
      : ''
  }</section>`;
}

// Average intake per logged day over the 7 days ending on the selected date.
export function weekMacrosCard(C, day) {
  const p = C.state.profile,
    w = periodMacros(C.state, day, 7),
    days = Array.from({length: 7}, (_, i) => {
      const date = addDays(day, i - 6);
      return {date, complete: C.state.calorieDays.includes(date), ...dayMacros(C.state, date)};
    });
  const row = k => {
    const label = MACRO_NAMES[k] || 'Calories',
      unit = k === 'kcal' ? 'kcal' : 'g',
      t = p[TARGET[k] || 'calorieTarget'],
      v = w[k],
      color = k === 'kcal' ? 'blue' : k === 'fiber' ? 'green' : k,
      max = Math.max(1, t || 0, ...days.map(d => d[k] || 0)),
      last = days.findLastIndex(d => d[k] !== null);
    const bars = days.map((d, i) => {
      const x = 14 + i * 28;
      if (d[k] === null) return dayTrack(d.date, x, 16, 2, 114);
      const tip = dateLabel(d.date) + ' · ' + label + ' ' + num(d[k], 1) + ' ' + unit + ' · ' + (d.complete ? 'Complete' : 'Partial');
      return dayTrack(d.date, x, 16, 2, 114, tip) +
        chartBar(x, 16, 114, 114 - (d[k] / max) * 112, d.complete ? '' : 'partial', tip, i === last);
    }).join('');
    return (
      `<div class="week-average chart-block" style="--series:var(--${color})"><div><span>${label}</span>` +
      `<strong>${v === null ? '—' : num(v) + ' ' + unit}${t && v !== null ? ` <small>of ${num(t)}</small>` : ''}</strong></div>` +
      `<svg class="chart" role="img" aria-label="${label}" viewBox="0 0 196 138">${bars}</svg>` +
      '<div class="chart-readout" aria-live="polite"></div></div>'
    );
  };
  return (
    `<section class="card"><h2>Average per day</h2>` +
    `<p class="meta">Last 7 days to ${day === TODAY() ? 'today' : dateLabel(day)} · ${w.days} ${w.days === 1 ? 'day' : 'days'} with entries${w.days ? `, ${w.complete} marked complete` : ''}</p>${
      w.days ? ['kcal', ...MACROS].map(row).join('') : ''
    }</section>`
  );
}

// My foods on the Calories page: log with servings, edit, delete.
export function myFoodsCard(C, day) {
  const foods = [...C.state.foods].sort((a, b) => a.name.localeCompare(b.name)),
    shown = C.ui.allFoods ? foods : foods.slice(0, 12);
  return !foods.length
    ? ''
    : `<section class="card rows" id="my-foods"><div class="card-head"><h2>My foods</h2>${btn('Add food', 'food-add', 'small', 'plus')}</div>${
        shown
          .map(
            f =>
              `<div class="row food-row">${icon('calories', 'row-icon')}<div class="entry-description"><strong>${esc(f.name)}</strong>` +
              `<p>${f.serving ? esc(f.serving) + ' · ' : ''}${macroLine(f)}</p></div><div class="row-actions">` +
              `<label class="servings">Servings <input class="servings-input" type="number" name="servings-${esc(f.id)}" value="1" min="0.1" max="20" step="any" inputmode="decimal" aria-label="Servings of ${esc(f.name)}"></label>${btn(
                'Log',
                'food-log:' + f.id,
                'small primary',
                '',
                'Log ' + f.name
              )}${btn('Edit', 'food-edit:' + f.id, 'small', '', 'Edit ' + f.name)}${btn(
                'Delete',
                'food-delete:' + f.id,
                'small danger',
                '',
                'Delete ' + f.name
              )}</div></div>`
          )
          .join('') + (foods.length > 12 ? btn(C.ui.allFoods ? 'Show fewer' : 'Show all ' + foods.length, 'foods-all', 'small') : '')
      }${day === TODAY() ? '' : `<p class="meta">Logs to ${dateLabel(day)}.</p>`}</section>`;
}

// My foods, Recipes and Saved meals while they are empty: a line each in one card.
export function emptySavedCard(C) {
  const s = C.state,
    rows = [
      !s.foods.length && ['my-foods', 'My foods', btn('Add food', 'food-add', 'small', 'plus')],
      !s.recipes?.length && ['recipes', 'Recipes', btn('New recipe', 'recipe-add', 'small', 'plus')],
      !s.savedMeals?.length && ['saved-meals', 'Saved meals', '<span class="meta">Save one from a day’s entries</span>']
    ].filter(Boolean);
  return rows.length
    ? `<section class="card empty-saved"><h2>${rows.length === 3 ? 'Saved foods' : 'Nothing saved yet'}</h2>${rows
        .map(([id, name, side]) => `<div class="row" id="${id}"><strong>${name}</strong>${side}</div>`)
        .join('')}</section>`
    : '';
}

function foodDialog(C, id = '') {
  const f = C.state.foods.find(x => x.id === id) || {name: '', kcal: ''};
  const d = modal(
    id ? 'Edit food' : 'Add a food',
    `<div class="form-grid"><div class="wide">${field('name', 'Name', f.name, 'text', 'required maxlength="100"')}</div>${field(
      'serving',
      'Serving · optional',
      f.serving || '',
      'text',
      'maxlength="60" placeholder="1 bowl, 350 g"'
    )}${field(
      'kcal',
      'Calories (kcal)',
      f.kcal,
      'number',
      'required min="1" max="20000" step="1"'
    )}${macroField('protein', f.protein, true)}</div>${extraRow(f)}${nutrientFields(C.state, f)}<p class="meta">Amounts are for one serving.</p>`,
    async fd => {
      /* Adding a food under a saved food's name would replace that food. */ const same =
        !id && C.state.foods.find(x => x.name.toLowerCase() === String(fd.get('name')).trim().toLowerCase());
      if (same) throw Error(`You already have a food called ${same.name}. Edit it in My foods, or use another name.`);
      saveFood(
        C.state,
        {...Object.fromEntries(['name', 'serving', 'kcal', ...MACROS].map(k => [k, fd.get(k)])), ...nutrientInput(fd, id ? f : {})},
        id
      );
      await C.save('');
    }
  );
  queueMicrotask(() => d.querySelector('[name=name]')?.focus({preventScroll: true}));
  return d;
}

export async function logFood(C, id, date = entryDay(C), servings = 1, meal = '') {
  const f = C.state.foods.find(x => x.id === id);
  if (!f) throw Error('That food is no longer in My foods.');
  const undo = trackAdds(C.state, () => addCalorieEntry(C.state, {...foodToEntry(f, date, servings), ...(meal ? {meal} : {})})),
    msg = `Logged ${f.name} for ${meal ? meal + ' ' : ''}${date === TODAY() ? 'today' : dateLabel(date)}`;
  await C.save(msg);
  offerUndo(msg, undo);
}

// Saved foods in the quick-log chooser: one tap logs one serving.
export function quickFoods(C) {
  const foods = foodsByUse(C.state).slice(0, 8);
  return foods.length
    ? `<div class="quick-foods"><p class="meta">My foods · one tap logs one serving ${(day =>
        day === TODAY() ? 'today' : 'on ' + dateLabel(day))(entryDay(C))}</p><div class="quick-picks">${foods
        .map(
          f =>
            `<button type="button" class="btn small" data-action="quick-log:food:${esc(f.id)}">${esc(f.name)} · ${num(f.kcal)} kcal</button>`
        )
        .join('')}</div></div>`
    : '';
}

let foodLogging = false;
export async function nutritionAction(a, id, C) {
  if (a === 'food-add' || a === 'food-edit') {
    foodDialog(C, a === 'food-edit' ? id : '');
    return true;
  }
  if (a === 'food-log') {
    /* One entry per press: a double tap would otherwise log the food twice. */ if (foodLogging) return true;
    foodLogging = true;
    try {
      const input = document.querySelector(`[name="servings-${CSS.escape(id)}"]`),
        v = String(input?.value ?? '1').trim(),
        n = Number(v);
      /* An empty box is a slip, not one serving. */ if (v === '' || !(n > 0)) throw Error('Enter a number of servings above 0 to log.');
      await logFood(C, id, entryDay(C), n);
    } finally {
      foodLogging = false;
    }
    return true;
  }
  if (a === 'food-delete') {
    C.confirm('Delete this food?', 'It is removed from My foods. Entries you already logged stay.', async () => {
      C.state.foods = C.state.foods.filter(f => f.id !== id);
      await C.save('');
    });
    return true;
  }
  if (a === 'foods-all') {
    C.ui.allFoods = !C.ui.allFoods;
    C.render();
    return true;
  }
  // Targets already set are only replaced after the change is shown.
  if (a === 'macro-suggest') {
    const p = C.state.profile,
      sug = suggestion(C),
      list = MACROS.filter(k => sug[k] !== null && sug[k] !== p[TARGET[k]]),
      apply = async () => {
        for (const k of list) C.state.profile[TARGET[k]] = sug[k];
        await C.save('');
      };
    if (list.some(k => p[TARGET[k]] != null))
      C.confirm(
        'Change these targets?',
        list.map(k => `${MACRO_NAMES[k]}: ${gram(p[TARGET[k]])} → ${num(sug[k])} g`).join('. ') + '.',
        apply,
        {submit: 'Change'}
      );
    else await apply();
    return true;
  }
  // From Today, the day's card or anywhere else: the Targets card, with the calories box ready to type in.
  if (a === 'set-targets') {
    if (location.hash !== '#calories') {
      const shown = new Promise(r => {
        addEventListener('hashchange', () => setTimeout(r), {once: true});
      });
      location.hash = 'calories';
      await shown;
    }
    const input = document.querySelector('#targets-form [name=target]');
    input?.scrollIntoView({block: 'center'});
    input?.focus({preventScroll: true});
    return true;
  }
  return false;
}

// The Targets form is not bound by app.js, so one document listener handles it, with the context from the last render.
let ctx = null;
function bind(C) {
  if (ctx) return;
  ctx = C;
  document.addEventListener('submit', async e => {
    if (e.target.id !== 'targets-form' || !ctx.state) return;
    e.preventDefault();
    const fd = formData(e.target),
      old = {...ctx.state.profile},
      p = ctx.state.profile,
      value = k => (fd.get(k) === '' || fd.get(k) === null ? null : Number(fd.get(k))),
      kcal = value('target');
    try {
      if (kcal === null) {
        p.calorieMode = 'auto';
        if (!calorieGoal(ctx.state).ready) p.calorieTarget = null;
      } else if (kcal !== p.calorieTarget) {
        p.calorieTarget = kcal;
        p.calorieMode = 'manual';
      }
      for (const k of MACROS) p[TARGET[k]] = value(k + '-target');
      await ctx.save('Targets saved');
    } catch (err) {
      if (!err.later && ctx.state) ctx.state.profile = old;
      toast(err.message);
    }
  });
}
