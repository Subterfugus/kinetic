// Repeat logging (1.17): suggestions in the calorie dialog and Quick log, copying a meal or a day on the Calories page, the
// Saved meals card and its dialogs, the Undo toast every one-tap log offers, and entryDay, the day new food goes to.
// Calculations live in meals.js.
import {TODAY, uid} from './store.js';
import {esc, icon, btn, field, select, num, dateLabel, modal, toast} from './ui.js';
import {MACROS, MEALS, MEAL_NAMES, cleanEntry} from './nutrition.js';
import {addDays} from './science.js';
import {
  groupEntries,
  copyEntries,
  addEntries,
  mealEntries,
  mealTotals,
  saveMeal,
  mealName,
  mealSuggestions,
  yesterdayMeal,
  slotAt,
  undoAdds,
  resizeItem,
  entryItem,
  MEAL_ITEM_LIMIT
} from './meals.js';
import {foodAdder, bindFoodAdder} from './food-search.js';
import {nutrientFields} from './nutrients-view.js';
import {NUTRIENTS} from './nutrients.js';

const line = r =>
  `${num(r.kcal)} kcal${MACROS.filter(k => r[k] != null)
    .map(k => ' · ' + num(r[k], 1) + ' g ' + k)
    .join('')}`;
const when = d => (d === TODAY() ? 'today' : dateLabel(d)),
  on = d => (d === TODAY() ? 'today' : 'on ' + dateLabel(d)),
  lower = m => (m ? MEAL_NAMES[m].toLowerCase() : '');
const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const GROUPS = [...MEALS, 'none'],
  groupName = g => (g === 'none' ? 'No meal' : MEAL_NAMES[g]),
  /* The group as a button's name says it: "Save lunch as a meal", "Save the entries without a meal as a meal". */
  groupWhat = g => (g === 'none' ? 'the entries without a meal' : groupName(g).toLowerCase());
const mealOptions = (none = 'Not set') => [['', none], ...MEALS.map(m => [m, MEAL_NAMES[m]])];

// ---------- The day food is logged to ----------
// One rule for every way in (Add calories, Quick log, Estimate a meal, one-tap logs): the day open on Calories, otherwise today.
const page = () => location.hash.slice(1) || 'overview';
export const viewedDay = C => (C.ui.calorieDate && C.ui.calorieDate <= TODAY() ? C.ui.calorieDate : TODAY());
export const entryDay = C => (page() === 'calories' ? viewedDay(C) : TODAY());
// Whether the page behind shows that day's entries, so a save there needs no toast.
export const dayShown = (C, date) => (page() === 'calories' ? date === viewedDay(C) : page() === 'overview' && date === TODAY());

// ---------- Undo ----------
// Each one-tap log keeps what it added; the toast's Undo removes exactly that. Only the last few are kept.
const undos = new Map();
export const clearMealUndos = () => undos.clear();
export function offerUndo(message, undo) {
  if (!undo?.ids?.length) return;
  const token = uid();
  undos.set(token, undo);
  if (undos.size > 10) undos.delete(undos.keys().next().value);
  toast(message, {action: 'log-undo:' + token, label: 'Undo'});
}
async function runUndo(C, token) {
  const undo = undos.get(token);
  undos.delete(token);
  const t = document.querySelector('#toast'),
    hadFocus = t?.contains(document.activeElement);
  if (!undo) {
    toast('Nothing to undo');
    return;
  }
  const n = undoAdds(C.state, undo);
  if (!n) {
    toast('Already removed');
    return;
  }
  /* A failed save puts the entries back (the last saved journal), so the same Undo can be tried again. */ try {
    await C.save(`Undone · removed ${count(n, 'entry', 'entries')}`);
  } catch (err) {
    undos.set(token, undo);
    toast(err.message, {action: 'log-undo:' + token, label: 'Undo'});
    return;
  }
  if (hadFocus) document.querySelector('#main')?.focus({preventScroll: true});
}

// ---------- Suggestions ----------
const ago = (d, date) => {
  const n = Math.round((Date.parse(date) - Date.parse(d)) / 864e5);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago';
};
function suggestList(C, date, meal) {
  const s = C.state,
    y = yesterdayMeal(s, date, meal),
    list = mealSuggestions(s, {date, meal});
  const pick = (action, name, sub, why) =>
    `<button type="button" class="suggest-pick" data-action="${esc(action)}"><span class="suggest-main">` +
    `<strong>${esc(name)}</strong><small>${esc(sub)}</small></span><small class="suggest-why">${esc(why)}</small></button>`;
  const rows = [
    ...(y.length
      ? [
          pick(
            `meal-yesterday:${meal}:${date}`,
            date === TODAY() ? `Yesterday’s ${lower(meal)}` : `${MEAL_NAMES[meal]} on ${dateLabel(addDays(date, -1))}`,
            `${count(y.length, 'item')} · ${num(y.reduce((a, e) => a + e.kcal, 0))} kcal`,
            y.map(e => e.description || 'Calorie entry').join(', ')
          )
        ]
      : []),
    ...list
      .map(x =>
        x.type === 'meal'
          ? pick(
              `meal-suggest:meal:${x.key}:${meal}:${date}`,
              x.name,
              `Saved meal · ${count(x.meal.items.length, 'item')} · ${num(mealTotals(x.meal.items).kcal)} kcal`,
              x.days ? `All of it ${count(x.days, 'day')} in the last 4 weeks · last ${ago(x.last, date)}` : `Saved for ${lower(meal)}`
            )
          : pick(
              `meal-suggest:entry:${x.key}:${meal}:${date}`,
              x.entry.description,
              line(x.entry),
              `${count(x.days, 'day')} in the last 4 weeks · last ${ago(x.last, date)}`
            )
      )
      .filter(Boolean)
  ];
  return rows.length
    ? rows.join('')
    : `<p class="meta suggest-empty">Nothing for ${lower(meal)} yet: foods logged as ${lower(meal)} on 2 days in 4 weeks, and saved meals, appear here.</p>`;
}

// The meal already chosen in the dialog that is open: its Meal field, or a meal tapped in the panel. '' when none.
export const chosenMeal = () => {
  const d = document.querySelector('#modal');
  return d?.open ? d.querySelector('[name=meal]')?.value || d.querySelector('[data-suggest]')?.dataset.picked || '' : '';
};

// Shown once there is something to learn from: a saved meal, or an entry with a meal in the last 4 weeks.
const hasHistory = (s, date) =>
  (s.savedMeals || []).length > 0 || s.calories.some(c => c.meal && c.date < date && c.date >= addDays(date, -28));

// The panel: meal buttons (the time of day picks the first one) and one-tap picks for that meal on `date`.
export function suggestPanel(C, date = TODAY(), meal = '') {
  if (!hasHistory(C.state, date)) return '';
  const m = MEALS.includes(meal) ? meal : slotAt();
  return (
    `<section class="suggest-panel" data-suggest data-date="${esc(date)}" data-meal="${m}" aria-labelledby="suggest-title">` +
    `<div class="suggest-head"><h3 id="suggest-title">Usually at this meal</h3>` +
    `<div class="suggest-slots" role="group" aria-label="Meal to suggest for">${MEALS.map(
      x => `<button type="button" class="btn small" data-suggest-slot="${x}" aria-pressed="${x === m}">${MEAL_NAMES[x]}</button>`
    ).join(
      ''
    )}</div></div><p class="meta suggest-note">One tap logs it as ${lower(m)} ${on(date)}.</p><div class="suggest-list">${suggestList(C, date, m)}</div></section>`
  );
}

// Binds the meal buttons. date(): the date to log for (the calorie dialog's date field); follow: the dialog's meal select, which
// moves the panel and is set by it. A meal tapped here is kept (data-picked) when Quick log goes on to another dialog.
export function bindSuggest(root, C, {date = () => entryDay(C), follow = null} = {}) {
  const panel = root.querySelector('[data-suggest]');
  if (!panel) return;
  const paint = (meal, focus = false) => {
    const d = date();
    const day = d && d <= TODAY() ? d : TODAY();
    panel.dataset.meal = meal;
    panel.dataset.date = day;
    for (const b of panel.querySelectorAll('[data-suggest-slot]')) b.setAttribute('aria-pressed', String(b.dataset.suggestSlot === meal));
    panel.querySelector('.suggest-note').textContent = `One tap logs it as ${lower(meal)} ${on(day)}.`;
    panel.querySelector('.suggest-list').innerHTML = suggestList(C, day, meal);
    if (focus) panel.querySelector(`[data-suggest-slot="${meal}"]`)?.focus();
  };
  panel.addEventListener('click', e => {
    const b = e.target.closest('[data-suggest-slot]');
    if (!b) return;
    const meal = (panel.dataset.picked = b.dataset.suggestSlot);
    if (follow) {
      follow.value = meal;
      follow.dispatchEvent(new Event('change'));
    }
    paint(meal, true);
  });
  follow?.addEventListener('change', () => {
    if (MEALS.includes(follow.value)) paint(follow.value);
  });
  root.querySelector('[name=date]')?.addEventListener('change', () => paint(panel.dataset.meal));
}

// ---------- Calories page: copy and save ----------
// Under the day's entries: from today, yesterday's meals in one tap; on any day, each meal group to copy (past days) or save.
export function repeatBar(C, day) {
  const s = C.state,
    today = TODAY(),
    entries = s.calories.filter(c => c.date === day),
    groups = GROUPS.map(g => [g, groupEntries(s, day, g)]).filter(([, l]) => l.length);
  const shortcuts = day === today ? MEALS.map(m => [m, yesterdayMeal(s, today, m)]).filter(([, l]) => l.length) : [];
  if (!groups.length && !shortcuts.length) return '';
  const past = day < today;
  return `<div class="repeat-box" id="repeat-meals"><h3 class="subsection">${past ? 'Copy or save' : 'Repeat'}</h3>${
    shortcuts.length
      ? `<div class="quick-picks repeat-shortcuts">${shortcuts
          .map(([m, l]) =>
            btn(
              `Copy yesterday’s ${lower(m)} · ${count(l.length, 'item')} · ${num(l.reduce((a, e) => a + e.kcal, 0))} kcal`,
              'meal-yesterday:' + m + ':' + today,
              'small'
            )
          )
          .join('')}</div>`
      : ''
  }${groups
    .map(
      ([g, l]) =>
        `<div class="row repeat-group"><div class="entry-description"><strong>${g === 'none' ? 'Not in a meal' : groupName(g)}</strong>` +
        `<p>${count(l.length, 'item')} · ${num(mealTotals(l).kcal)} kcal</p></div>` +
        `<div class="row-actions">${
          past
            ? `<button type="button" class="btn small" data-action="meal-copy:${day}:${g}" aria-label="Copy ${esc(groupWhat(g))} to another day">Copy…</button>`
            : ''
        }<button type="button" class="btn small" data-action="meal-save:${day}:${g}" aria-label="Save ${esc(groupWhat(g))} as a meal">Save as meal</button></div></div>`
    )
    .join('')}${
    past && entries.length > 1 && groups.length > 1
      ? `<div class="button-group repeat-day">${btn(
          `Copy the whole day (${count(entries.length, 'entry', 'entries')})…`,
          'meal-copy:' + day + ':all',
          'small'
        )}</div>`
      : ''
  }</div>`;
}

// A checklist of entries or items with a live total. Returns the html; paintTotal(root) refreshes the total.
const checklist = (list, name = 'pick') =>
  `<fieldset class="repeat-list"><legend class="sr-only">Entries</legend>${list
    .map(
      (e, i) =>
        `<label class="check repeat-item"><input type="checkbox" name="${name}" value="${i}" checked><span>` +
        `<strong>${esc(e.description || 'Calorie entry')}</strong>` +
        `<small>${e.meal ? MEAL_NAMES[e.meal] + ' · ' : ''}${line(e)}</small></span></label>`
    )
    .join('')}</fieldset><p class="meta repeat-total" aria-live="polite"></p>`;
function bindTotal(d, list, label) {
  const total = d.querySelector('.repeat-total'),
    submit = d.querySelector('[type=submit]');
  const paint = () => {
    const chosen = [...d.querySelectorAll('[name=pick]')].filter(x => x.checked).map(x => list[Number(x.value)]);
    total.textContent = chosen.length ? `${count(chosen.length, 'entry', 'entries')} · ${line(mealTotals(chosen))}` : 'Nothing chosen';
    submit.textContent = label(chosen.length);
  };
  d.querySelector('.repeat-list').addEventListener('change', paint);
  paint();
}
const chosenFrom = (fd, list) =>
  fd
    .getAll('pick')
    .map(Number)
    .map(i => list[i])
    .filter(Boolean);

function copyDialog(C, day, group) {
  const all = group === 'all',
    list = groupEntries(C.state, day, all ? '' : group);
  if (!list.length) throw Error('Those entries are no longer there.');
  const from = all
    ? `Everything logged on ${dateLabel(day, {weekday: 'short', month: 'short', day: 'numeric'})}`
    : `${groupName(group)} on ${dateLabel(day, {weekday: 'short', month: 'short', day: 'numeric'})}`;
  const d = modal(
    all ? 'Copy a day' : 'Copy a meal',
    `<p class="meta">${esc(from)}</p><div class="form-grid">${field(
      'date',
      'Copy to date',
      TODAY(),
      'date',
      'required max="' + TODAY() + '"'
    )}${select('meal', 'As meal', all || group === 'none' ? 'keep' : group, [
      ['keep', 'Keep each entry’s meal'],
      ...MEALS.map(m => [m, MEAL_NAMES[m]]),
      ['', 'No meal']
    ])}</div>${checklist(list)}`,
    async fd => {
      const date = fd.get('date'),
        meal = fd.get('meal'),
        chosen = chosenFrom(fd, list);
      if (date === day && meal === 'keep') throw Error('These entries are already on that day. Choose another date or a meal.');
      if (!chosen.length) throw Error('Choose at least one entry to copy.');
      const undo = copyEntries(C.state, chosen, date, meal),
        msg = `Copied ${count(undo.ids.length, 'entry', 'entries')} to ${meal && meal !== 'keep' ? lower(meal) + ' ' : ''}${on(date)}`;
      await C.save(msg);
      offerUndo(msg, undo);
    }
  );
  bindTotal(d, list, n => (n ? `Copy ${count(n, 'entry', 'entries')}` : 'Copy'));
  return d;
}

function saveMealDialog(C, day, group) {
  const list = groupEntries(C.state, day, group);
  if (!list.length) throw Error('Those entries are no longer there.');
  const d = modal(
    'Save as a meal',
    `<div class="form-grid"><div class="wide">${field(
      'name',
      'Meal name',
      mealName(list),
      'text',
      'required maxlength="100"'
    )}</div>${select('meal', 'Usually eaten as', MEALS.includes(group) ? group : '', mealOptions())}</div>${checklist(list)}`,
    async fd => {
      const chosen = chosenFrom(fd, list);
      if (!chosen.length) throw Error('Choose at least one entry for the meal.');
      const saved = saveMeal(C.state, {name: fd.get('name'), meal: fd.get('meal'), items: chosen});
      await C.save(`Saved ${saved.name} to Saved meals`);
    }
  );
  bindTotal(d, list, () => 'Save meal');
  return d;
}

// ---------- Saved meals ----------
export function savedMealsCard(C, day) {
  const list = [...(C.state.savedMeals || [])].sort((a, b) => a.name.localeCompare(b.name)),
    shown = C.ui.allMeals ? list : list.slice(0, 8);
  return !list.length
    ? ''
    : `<section class="card rows" id="saved-meals"><div class="card-head"><h2>Saved meals</h2>${
        day === TODAY() ? '' : `<span class="meta">Logs to ${when(day)}</span>`
      }</div>${
        shown
          .map(m => {
            const t = mealTotals(m.items);
            return (
              `<div class="row food-row saved-meal-row">${icon('calories', 'row-icon')}<div class="entry-description"><strong>${esc(m.name)}</strong>` +
              `<p>${m.meal ? MEAL_NAMES[m.meal] + ' · ' : ''}${count(m.items.length, 'item')}: ${esc(
                m.items.map(i => i.description || 'Calorie entry').join(', ')
              )}</p><p>${line(t)}</p></div><div class="row-actions">` +
              `<button type="button" class="btn small primary" data-action="saved-meal-log:${esc(m.id)}" aria-label="Log ${esc(m.name)}">Log</button>` +
              `<button type="button" class="btn small" data-action="saved-meal-adjust:${esc(m.id)}" aria-label="Adjust and log ${esc(m.name)}">Adjust…</button>` +
              `<button type="button" class="btn small" data-action="saved-meal-edit:${esc(m.id)}" aria-label="Edit ${esc(m.name)}">Edit</button></div></div>`
            );
          })
          .join('') + (list.length > 8 ? btn(C.ui.allMeals ? 'Show fewer' : 'Show all ' + list.length, 'saved-meals-all', 'small') : '')
      }</section>`;
}

function logMealDialog(C, id) {
  const m = (C.state.savedMeals || []).find(x => x.id === id);
  if (!m) throw Error('That meal is no longer saved.');
  const date = entryDay(C);
  const d = modal(
    `Log ${m.name}`,
    `<div class="form-grid">${field(
      'date',
      'Date',
      date,
      'date',
      'required max="' + TODAY() + '"'
    )}${select('meal', 'Meal', m.meal || '', mealOptions())}</div><fieldset class="repeat-list"><legend>Servings of each item · 0 leaves it out</legend>${m.items
      .map(
        (i, n) =>
          `<div class="row repeat-item"><div class="entry-description"><strong>${esc(i.description || 'Calorie entry')}</strong>` +
          `<p>${line(i)}</p></div><input class="servings-input" type="number" name="serv-${n}" value="1" min="0" max="20" step="any" inputmode="decimal" aria-label="Servings of ${esc(i.description || 'item ' + (n + 1))}"></div>`
      )
      .join('')}</fieldset><p class="meta repeat-total" aria-live="polite"></p>`,
    async fd => {
      const day = fd.get('date'),
        meal = fd.get('meal'),
        servings = m.items.map((_, n) => fd.get('serv-' + n));
      for (const v of servings) {
        const n = Number(v);
        if (v !== '' && (!Number.isFinite(n) || (n !== 0 && (n < 0.1 || n > 20)))) throw Error('Servings must be 0, or from 0.1 to 20.');
      }
      const undo = addEntries(C.state, mealEntries(m, day, meal, servings)),
        msg = `Logged ${m.name} (${count(undo.ids.length, 'item')}) for ${meal ? lower(meal) + ' ' : ''}${on(day)}`;
      await C.save(msg);
      offerUndo(msg, undo);
    }
  );
  const total = d.querySelector('.repeat-total'),
    submit = d.querySelector('[type=submit]');
  const paint = () => {
    try {
      const list = mealEntries(
        m,
        TODAY(),
        '',
        m.items.map((_, n) => d.querySelector(`[name=serv-${n}]`).value)
      );
      total.textContent = `${count(list.length, 'item')} · ${line(mealTotals(list))}`;
      submit.textContent = `Log ${count(list.length, 'item')}`;
    } catch {
      total.textContent = 'Check the servings';
      submit.textContent = 'Log';
    }
  };
  d.querySelector('.repeat-list').addEventListener('input', paint);
  paint();
  return d;
}

// Foods are added with the recipe editor's chooser. Each item keeps the figures it was saved with (base) and an amount to scale
// them by, so going back to 1 restores it; Edit changes the figures themselves.
const ITEM = 'form="saved-meal-none"',
  MACRO_LABEL = {protein: 'Protein (g)', carbs: 'Carbs (g)', fat: 'Fat (g)', fiber: 'Fiber (g)'};
function editMealDialog(C, id) {
  const m = (C.state.savedMeals || []).find(x => x.id === id);
  if (!m) throw Error('That meal is no longer saved.');
  let items = m.items.map(i => ({base: {...i}, n: '1'})),
    open = null;
  const name = x => x.base.description || 'Calorie entry';
  const d = modal(
    'Edit saved meal',
    `<div class="form-grid"><div class="wide">${field('name', 'Meal name', m.name, 'text', 'required maxlength="100"')}</div>${select(
      'meal',
      'Usually eaten as',
      m.meal || '',
      mealOptions()
    )}</div><h3 class="subsection">Foods</h3><div class="repeat-items"></div><p class="meta repeat-total" aria-live="polite"></p>${foodAdder(
      C,
      {label: 'Add a food', manual: 'Add a food by hand', weight: false}
    )}${btn('Delete saved meal', 'saved-meal-delete:' + m.id, 'small danger recipe-delete')}`,
    async fd => {
      if (open) close();
      const list = items.map(x => {
        try {
          return resizeItem(x.base, x.n);
        } catch {
          box.querySelector(`[data-amount="${items.indexOf(x)}"]`)?.focus();
          throw Error(`${name(x)}: enter an amount from 0.1 to 20.`);
        }
      });
      saveMeal(C.state, {name: fd.get('name'), meal: fd.get('meal'), items: list}, id);
      await C.save('');
    }
  );
  const box = d.querySelector('.repeat-items'),
    total = d.querySelector('.repeat-total'),
    error = d.querySelector('.modal-body>.error'),
    sized = x => {
      try {
        return resizeItem(x.base, x.n);
      } catch {
        return null;
      }
    };
  const sum = () => {
    const list = items.map(sized);
    total.textContent = list.includes(null) ? 'Check the amounts' : `${count(list.length, 'item')} · ${line(mealTotals(list))}`;
  };
  const editor = x =>
    `<div class="item-editor"><div class="form-grid targets-grid"><div class="wide">${field(
      'item-description',
      'Food',
      x.base.description,
      'text',
      `${ITEM} maxlength="160"`
    )}</div>${field('item-kcal', 'Calories (kcal)', x.base.kcal, 'number', `${ITEM} min="1" max="20000" step="1"`)}${MACROS.map(k =>
      field('item-' + k, MACRO_LABEL[k], x.base[k] ?? '', 'number', `${ITEM} min="0" step="any"`)
    ).join('')}</div>${nutrientFields(C.state, x.base, {
      prefix: 'item-',
      attrs: ITEM
    })}<button type="button" class="btn small" data-done>Done</button></div>`;
  const paint = () => {
    box.innerHTML = items
      .map((x, n) => {
        const i = sized(x) || x.base,
          what = esc(name(x));
        return `<div class="row repeat-item meal-item"><div class="entry-description"><strong>${esc(i.description || 'Calorie entry')}</strong><p>${line(i)}</p></div>${
          open === x
            ? editor(x)
            : `<div class="row-actions"><label class="servings">Amount × <input class="servings-input" type="number" ${ITEM} data-amount="${n}" value="${esc(x.n)}" min="0.1" max="20" step="any" inputmode="decimal" aria-label="Amount of ${what}"></label>` +
              `<button type="button" class="btn small" data-edit="${n}" aria-label="Edit ${what}">Edit</button>${
                items.length > 1
                  ? `<button type="button" class="btn small danger" data-remove="${n}" aria-label="Remove ${what}">Remove</button>`
                  : ''
              }</div>`
        }</div>`;
      })
      .join('');
    sum();
  };
  // Takes the open editor's values; an invalid one throws its message and stays open.
  const close = () => {
    const v = k => box.querySelector(`[name="item-${k}"]`)?.value,
      x = open,
      keep = v(NUTRIENTS[0]) === undefined ? Object.fromEntries(NUTRIENTS.map(k => [k, x.base[k]])) : {};
    x.base = entryItem(
      cleanEntry({
        ...keep,
        ...Object.fromEntries(['description', 'kcal', ...MACROS, ...NUTRIENTS].filter(k => v(k) !== undefined).map(k => [k, v(k)]))
      })
    );
    open = null;
    paint();
  };
  const attempt = work => {
    error.textContent = '';
    try {
      work();
      return true;
    } catch (err) {
      error.textContent = err.message;
      return false;
    }
  };
  box.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.done !== undefined) {
      const n = items.indexOf(open);
      if (attempt(close)) box.querySelector(`[data-edit="${n}"]`)?.focus();
      return;
    }
    if (b.dataset.edit !== undefined) {
      const x = items[Number(b.dataset.edit)];
      attempt(() => {
        if (open) close();
        /* The editor shows the figures at the amount set. */ const i = sized(x);
        if (!i) throw Error(`${name(x)}: enter an amount from 0.1 to 20.`);
        x.base = i;
        x.n = '1';
        open = x;
        paint();
        box.querySelector('[name="item-description"]').focus();
      });
      return;
    }
    if (b.dataset.remove !== undefined)
      attempt(() => {
        const n = Number(b.dataset.remove),
          x = items[n];
        if (open) close();
        items = items.filter(y => y !== x);
        paint();
        (box.querySelector(`[data-remove="${Math.min(n, items.length - 1)}"]`) || d.querySelector('[name=name]')).focus();
      });
  });
  box.addEventListener('input', e => {
    const n = e.target.dataset.amount;
    if (n === undefined) return;
    const x = items[Number(n)];
    x.n = e.target.value;
    const i = sized(x),
      row = e.target.closest('.row');
    e.target.toggleAttribute('aria-invalid', !i);
    if (i) {
      row.querySelector('strong').textContent = i.description || 'Calorie entry';
      row.querySelector('p').textContent = line(i);
      error.textContent = '';
    }
    sum();
  });
  bindFoodAdder(d, C, {
    mode: 'item',
    add: e =>
      attempt(() => {
        if (items.length >= MEAL_ITEM_LIMIT) throw Error(`A saved meal holds at most ${MEAL_ITEM_LIMIT} foods.`);
        if (open) close();
        items = [...items, {base: entryItem(cleanEntry(e)), n: '1'}];
        paint();
      })
  });
  paint();
  return d;
}

// ---------- One-tap logging ----------
async function logSuggestion(C, type, key, meal, date) {
  const s = C.state;
  let undo, msg;
  if (type === 'meal') {
    const m = (s.savedMeals || []).find(x => x.id === key);
    if (!m) throw Error('That meal is no longer saved.');
    undo = addEntries(s, mealEntries(m, date, meal));
    msg = `Logged ${m.name} (${count(undo.ids.length, 'item')}) for ${lower(meal)} ${on(date)}`;
  } else {
    const e = s.calories.find(x => x.id === key);
    if (!e) throw Error('That entry is no longer in your journal.');
    undo = copyEntries(s, [e], date, meal);
    msg = `Logged ${e.description || 'the entry'} for ${lower(meal)} ${on(date)}`;
  }
  await C.save(msg);
  offerUndo(msg, undo);
}

let busy = false;
export async function mealsAction(a, id, C) {
  if (a === 'log-undo') {
    await runUndo(C, id);
    return true;
  }
  if (a === 'meal-copy' || a === 'meal-save') {
    const [day, group] = id.split(':');
    (a === 'meal-copy' ? copyDialog : saveMealDialog)(C, day, group);
    return true;
  }
  if (a === 'saved-meal-adjust') {
    logMealDialog(C, id);
    return true;
  }
  if (a === 'saved-meal-edit') {
    editMealDialog(C, id);
    return true;
  }
  if (a === 'saved-meals-all') {
    C.ui.allMeals = !C.ui.allMeals;
    C.render();
    return true;
  }
  if (a === 'saved-meal-delete') {
    const m = (C.state.savedMeals || []).find(x => x.id === id);
    C.confirm(
      'Delete this saved meal?',
      `${m ? m.name + ' is' : 'It is'} removed from Saved meals. Entries you already logged stay.`,
      async () => {
        C.state.savedMeals = (C.state.savedMeals || []).filter(x => x.id !== id);
        await C.save('');
      }
    );
    return true;
  }
  if (!['meal-suggest', 'meal-yesterday', 'saved-meal-log'].includes(a)) return false;
  /* One log per press: a double tap would otherwise log twice. */ if (busy) return true;
  busy = true;
  try {
    const dialog = document.querySelector('#modal');
    if (dialog?.open && a !== 'saved-meal-log') dialog.close();
    if (a === 'meal-suggest') {
      const [type, key, meal, date] = id.split(':');
      await logSuggestion(C, type, key, meal, date);
    }
    if (a === 'meal-yesterday') {
      const [meal, date] = id.split(':'),
        list = yesterdayMeal(C.state, date, meal);
      if (!list.length) throw Error(`Nothing to copy: ${lower(meal)} is already logged, or yesterday had none.`);
      const undo = copyEntries(C.state, list, date, meal),
        msg = `Copied yesterday’s ${lower(meal)} to ${when(date)} (${count(undo.ids.length, 'entry', 'entries')})`;
      await C.save(msg);
      offerUndo(msg, undo);
    }
    if (a === 'saved-meal-log') {
      const m = (C.state.savedMeals || []).find(x => x.id === id);
      if (!m) throw Error('That meal is no longer saved.');
      const date = entryDay(C),
        undo = addEntries(C.state, mealEntries(m, date, m.meal || '')),
        msg = `Logged ${m.name} (${count(undo.ids.length, 'item')}) for ${m.meal ? lower(m.meal) + ' ' : ''}${on(date)}`;
      await C.save(msg);
      offerUndo(msg, undo);
    }
  } finally {
    busy = false;
  }
  return true;
}
