import {TODAY, uid} from './store.js';
import {
  dailyCalories,
  weightTrend,
  adaptiveMaintenance,
  energyEstimate,
  calorieGoal,
  currentWeight,
  byDate,
  within,
  bodyComposition,
  hrBands,
  metEnergy,
  muscleStats
} from './science.js';
import {esc, icon, btn, empty, field, select, metric, num, dateLabel, modal, chart} from './ui.js';
import {groups, exercises} from './data.js';
import {studioView, focusSaved} from './photos.js';
import {programPrompt} from './program-view.js';
import {goalsSummary, weightGoal, goalOutlook} from './goals.js';
import {nextWorkout, pendingSchedule} from './workouts.js';
import {cancelButton} from './training.js';
import {figure} from './figure.js';
import {recapCard} from './recap.js';
import {weekStreaks, weightChart} from './progress.js';
import {macroMeters, macroLine, targetsCard, weekMacrosCard, myFoodsCard, emptySavedCard, nutritionAction} from './nutrition-view.js';
import {recipesCard, recipeAction} from './recipes-view.js';
import {nutrientsCard} from './nutrients-view.js';
import {repeatBar, savedMealsCard, mealsAction, viewedDay} from './meals-view.js';
import {MEAL_NAMES} from './nutrition.js';
import {dailyCards} from './daily-view.js';
// Protein meter shown with the calorie meter. Hidden until a target is set or protein is logged.
function proteinMeter(C, entries) {
  const t = C.state.profile.proteinTarget,
    logged = entries.filter(x => x.protein != null),
    g = logged.reduce((a, x) => a + x.protein, 0);
  if (!t && !logged.length) return '';
  return `<div class="protein-meter"><div class="meter-head"><span style="color:var(--protein)">Protein</span><span class="mono">${num(g)}${t ? ' / ' + num(t) : ''} g${
    t ? ' · ' + (t - g >= 0.5 ? num(t - g) + ' g to go' : 'target reached') : ''
  }</span></div>${t ? `<div class="progress protein"><span style="width:${Math.min(100, (g / t) * 100)}%"></span></div>` : ''}${
    entries.length && logged.length < entries.length
      ? `<p class="meta">${entries.length - logged.length} of ${entries.length} entries have no protein amount.</p>`
      : ''
  }</div>`;
}
// Today's headline muscle map: fractional working sets per muscle group over the last 7 days.
function weekMap(C) {
  const stats = muscleStats(C.state.sessions, exercises, groups, TODAY(), 7),
    load = Object.fromEntries(Object.entries(stats).map(([g, v]) => [g, v.primary + v.secondary * 0.5])),
    any = Object.values(load).some(Boolean),
    n = C.state.sessions.filter(s => within(s.date, TODAY(), 7)).length,
    st = weekStreaks(
      C.state.sessions.map(s => s.date),
      TODAY()
    );
  return (
    `<section class="card week-map"><div class="card-head"><div><h2>Muscles this week</h2>` +
    `<p class="meta">${n} ${n === 1 ? 'workout' : 'workouts'}${st.current >= 2 ? ' · ' + st.current + '-week streak' : ''}</p></div>${btn('Open atlas', 'atlas-week', 'small')}</div>` +
    `<div class="week-map-body"><div>${figure(load, {
      size: 'large',
      action: 'atlas-week',
      max: 12
    })}</div><div class="week-map-bars">${any ? C.volumeBars(7, 8) : ''}</div></div></section>`
  );
}
// The week at a glance, opening Plan: a ring per day, ticked once a workout is logged.
function weekStrip(C, today) {
  const monday = new Date(today + 'T12:00:00');
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const pending = pendingSchedule(C.state),
    days = Array.from({length: 7}, (_, i) => {
      const at = new Date(monday);
      at.setDate(at.getDate() + i);
      const d = at.toLocaleDateString('en-CA'),
        logged = C.state.sessions.some(s => s.date === d),
        planned = !logged && pending.some(s => s.date === d);
      return {d, logged, planned, said: dateLabel(d, {weekday: 'long'}) + (logged ? ' workout logged' : planned ? ' workout planned' : '')};
    }),
    said = days
      .filter(x => x.logged || x.planned)
      .map(x => x.said)
      .join(', ');
  return `<a class="week" href="#plan" aria-label="View plan. This week: ${esc(said || 'no workouts')}">${days
    .map(
      x =>
        `<span class="day ${x.d === today ? 'today' : ''} ${x.logged ? 'logged' : x.planned ? 'planned' : ''}" aria-hidden="true">` +
        `${dateLabel(x.d, {weekday: 'narrow'})}<span class="ring">${x.logged ? icon('check') : ''}</span></span>`
    )
    .join('')}</a>`;
}
// The day's calories against the target, with the protein meter under it. The whole card opens Calories.
function dayCalories(C, entries, total) {
  const target = C.state.profile.calorieTarget,
    left = target - total;
  return (
    `<div class="card metric wide has-link"><div class="metric-title"><a class="metric-link" href="#calories">Calories today</a>${icon('chevron')}</div>` +
    `<div class="metric-line mono"><span><span class="metric-value">${num(total)}</span> ${target ? '/ ' + num(target) + ' ' : ''}kcal</span><span>${
      target ? `<strong>${num(Math.abs(left))}</strong> ${left >= 0 ? 'remaining' : 'over target'}` : 'No target set'
    }</span></div>${
      target ? `<div class="progress"><span style="width:${Math.min(100, (total / target) * 100)}%"></span></div>` : ''
    }${proteinMeter(C, entries)}</div>`
  );
}
// Today: the week, food and weight, the next workout, what the person chose to track, and the week's muscles. Each number appears
// once; the entries, trends and plan are on their own pages.
export function overviewView(C) {
  const {state} = C,
    today = TODAY(),
    entries = state.calories.filter(c => c.date === today),
    weight = [...state.weights].sort(byDate).at(-1);
  return (
    `<div class="page-head"><div><h1>Today</h1><p>${dateLabel(today, {
      weekday: 'long',
      month: 'long',
      day: 'numeric'
    })}</p></div>` +
    `<div class="button-group">${btn('Log weight', 'add-weight', 'compact', 'weight')}${btn('Add calories', 'add-calories', 'primary compact', 'calories')}</div></div>${weekStrip(C, today)}${C.backupNudge()}${
      state.draft
        ? `<div class="live-banner"><span><strong>${esc(state.draft.name)}</strong> · unfinished workout</span>` +
          `<span class="button-group">${btn('Continue', 'go-training', 'small primary')}${cancelButton(state.draft, 'small')}</span></div>`
        : ''
    }<div class="metrics today">${dayCalories(
      C,
      entries,
      entries.reduce((a, c) => a + c.kcal, 0)
    )}${metric(
      'Latest weight',
      num(C.displayWeight(weight?.kg), 1),
      C.weightUnit(),
      weight ? dateLabel(weight.date) : 'No weigh-ins yet',
      'weight',
      '#body'
    )}</div>${nextWorkout(C, {compact: true})}${programPrompt(C)}${dailyCards(C)}${goalsSummary(C)}${weekMap(C)}${recapCard(C)}${C.weeklyCheckIn?.() || ''}`
  );
}
// The calorie target in Settings: calculated (follows Settings and weigh-ins), a number the person chose, or none yet.
export function calorieTargetLine(C) {
  const p = C.state.profile,
    g = calorieGoal(C.state),
    add = (g.reason || '').replace(' in Settings', '');
  return p.calorieMode === 'manual'
    ? `Calorie target: ${num(p.calorieTarget)} kcal a day, your own number. Change it on the Calories page.`
    : g.ready
      ? `Calorie target: ${num(p.calorieTarget)} kcal a day, calculated from this profile.`
      : p.calorieTarget
        ? `Calorie target: ${num(p.calorieTarget)} kcal a day, calculated earlier. ${add}`
        : `No calorie target yet. ${add}`;
}
export function caloriesView(C) {
  const s = C.state,
    target = s.profile.calorieTarget,
    day = viewedDay(C),
    days = C.ui.caloriePeriod || 30,
    daily = dailyCalories(s.calories, s.calorieDays, day, days),
    entries = s.calories.filter(x => x.date === day),
    total = entries.reduce((a, x) => a + x.kcal, 0),
    complete = daily.filter(d => d.complete),
    avg = complete.length ? complete.reduce((a, x) => a + x.value, 0) / complete.length : null,
    done = s.calorieDays.includes(day);
  const figure = (label, v) => `<div><div class="meta">${label}</div><div class="large-number">${num(v)} <small>kcal</small></div></div>`;
  const entry = c => {
    const name = c.description || 'Calorie entry';
    return (
      `<div class="row"><div class="entry-description"><strong>${esc(name)}</strong>` +
      `<p>${c.meal ? MEAL_NAMES[c.meal] + ' · ' : ''}${macroLine(c)}</p></div><div class="row-actions">${btn(
        'Edit',
        'edit-calories:' + c.id,
        'small',
        '',
        'Edit ' + name
      )}${btn('Delete', 'delete-calories:' + c.id, 'small danger', '', 'Delete ' + name)}</div></div>`
    );
  };
  const dayCard =
    `<section class="card" id="calorie-day"><div class="card-head"><h2>${
      day === TODAY() ? 'Today' : dateLabel(day, {weekday: 'short', month: 'short', day: 'numeric'})
    }</h2>` +
    `<input class="search day-selector" type="date" name="calorie-date" value="${day}" max="${TODAY()}" aria-label="Date to inspect"></div>` +
    `<div class="day-totals">${figure('Eaten', total)}${
      target
        ? figure(total <= target ? 'Left of ' + num(target) : 'Over ' + num(target), Math.abs(target - total))
        : btn('Set a target', 'set-targets', 'small')
    }</div>${
      target ? `<div class="progress"><span style="width:${Math.min(100, (total / target) * 100)}%"></span></div>` : ''
    }${proteinMeter(C, entries)}${macroMeters(C, day)}<div class="button-group day-add">${btn('Add calories', 'add-calories', 'primary', 'plus')}${C.aiFoodButton?.() || ''}</div>${
      entries.map(entry).join('') || '<p class="meta">Nothing logged.</p>'
    }${repeatBar(C, day)}${
      entries.length || done || s.calories.length
        ? `<div class="day-done">${btn(
            done ? 'Day marked complete · reopen' : 'Mark day complete',
            'complete-calories:' + day + ':' + (done ? 0 : 1)
          ).replace('<button ', '<button name="day-status" ')}<p class="meta">Averages use complete days.</p></div>`
        : ''
    }</section>`;
  const history =
    !s.calories.length && !s.calorieDays.length
      ? ''
      : `<section class="card"><div class="card-head"><h2>Intake history</h2><div class="button-group">${[7, 30, 90]
          .map(n => btn(n === 7 ? 'Week' : n === 30 ? 'Month' : '90 days', 'calorie-period:' + n, 'small ' + (days === n ? 'primary' : '')))
          .join('')}</div></div>${chart(
          daily.filter(x => x.logged || x.complete),
          {unit: 'kcal/day', bars: true, domain: [daily[0].date, day]}
        )}<div class="row">` +
        `<span>Complete days</span><strong>${complete.length} / ${days}</strong></div><div class="row">` +
        `<span>Average on complete days</span><strong>${num(avg)} kcal</strong></div><div class="row">` +
        `<span>Days with any entries</span><strong>${daily.filter(x => x.logged).length}</strong></div>` +
        `<div class="button-group" style="margin-top:12px">${btn('Compare with weight', 'go-progress', 'small')}</div></section>`;
  return (
    `<div class="page-head"><h1>Calories</h1></div><div class="grid two">` +
    `<div class="stack">${dayCard}${myFoodsCard(C, day)}${recipesCard(C, day)}${savedMealsCard(C, day)}${emptySavedCard(C)}${history}</div>` +
    `<div class="stack">${targetsCard(C)}${s.calories.length ? weekMacrosCard(C, day) : ''}${nutrientsCard(C, day)}</div></div>`
  );
}
// One entry per day: a new log on a day that already has one edits that entry instead of stopping at an error.
// The dialog follows the date field, loading the chosen day's entry into any field the person has not typed in.
function oneEntryPerDay(d, list, titles, fill) {
  const date = d.querySelector('[name=date]'),
    title = d.querySelector('#modal-title'),
    hint = document.createElement('p'),
    typed = new Set();
  hint.className = 'meta';
  hint.setAttribute('aria-live', 'polite');
  date.closest('.field').after(hint);
  d.querySelector('form').addEventListener('input', e => {
    if (e.target !== date) typed.add(e.target.name);
  });
  const sync = initial => {
    const e = list().find(x => x.date === date.value);
    title.textContent = e ? titles[1] : titles[0];
    hint.textContent = e ? 'This day already has an entry, so saving updates it.' : '';
    if (!initial)
      for (const [name, value] of Object.entries(fill(e))) {
        const input = d.querySelector('[name="' + name + '"]');
        if (input && !typed.has(name)) input.value = value ?? '';
      }
  };
  date.addEventListener('change', () => sync(false));
  sync(true);
}
// The weight is shown to 2 decimals; typing back the shown value keeps the stored kilograms, so a pound round trip doesn't drift.
export function weightDialog(C, id = '') {
  const shownW = kg => (Number.isFinite(kg) ? Number(Number(C.displayWeight(kg)).toFixed(2)) : ''),
    fresh = !id,
    w = C.state.weights.find(x => x.id === id) || C.state.weights.find(x => x.date === TODAY()) || {date: TODAY(), kg: '', note: ''};
  const d = modal(
    id ? 'Edit weigh-in' : 'Log a weigh-in',
    `<div class="form-grid">${field('date', 'Date', w.date, 'date', 'required max="' + TODAY() + '"')}${field(
      'weight',
      'Weight (' + C.weightUnit() + ')',
      shownW(w.kg),
      'number',
      'required min="1" max="1000" step="any"'
    )}<div class="wide">${field('note', 'Conditions / note · optional', w.note, 'text', 'maxlength="300"')}</div></div>`,
    async fd => {
      const typed = Number(fd.get('weight')),
        date = fd.get('date'),
        was = C.state.weights.find(x => (id ? x.id === id : x.date === date)),
        kg = was && shownW(was.kg) === typed ? was.kg : C.parseWeight(typed);
      if (kg < 25 || kg > 400)
        throw Error(
          /* The limits are 25–400 kg; in lb they are shown rounded inwards, so the numbers quoted are accepted. */ C.weightUnit() === 'lb'
            ? `Enter a weight between ${num(Math.ceil(C.displayWeight(25) * 10) / 10, 1)} and ${num(Math.floor(C.displayWeight(400) * 10) / 10, 1)} lb.`
            : 'Enter a weight between 25 and 400 kg.'
        );
      const same = C.state.weights.find(x => x.date === date && x.id !== id);
      if (same && !fresh)
        throw Error('There is already a weigh-in for ' + dateLabel(date) + '. Pick another date, or edit that day’s entry.');
      const target = fresh ? same?.id : id,
        v = {id: target || uid(), date, kg, note: fd.get('note').trim()};
      C.state.weights = target ? C.state.weights.map(x => (x.id === target ? v : x)) : [...C.state.weights, v];
      if (C.state.profile.weightDate && date >= C.state.profile.weightDate) C.state.profile.weightDate = null;
      await C.save(target ? 'Weigh-in updated' : 'Weigh-in saved');
    }
  );
  if (fresh)
    oneEntryPerDay(
      d,
      () => C.state.weights,
      ['Log a weigh-in', 'Edit weigh-in'],
      e => ({weight: e ? shownW(e.kg) : '', note: e?.note || ''})
    );
}
function weighInsCard(C, weights) {
  return `<section class="card rows"><div class="card-head"><h2>Weigh-ins</h2></div>${
    weights.length
      ? [...weights]
          .reverse()
          .slice(0, C.ui.allWeights ? undefined : 10)
          .map(
            w =>
              `<div class="row">${icon('weight', 'row-icon')}<div><strong>${num(C.displayWeight(w.kg), 1)} ${C.weightUnit()}</strong>` +
              `<p>${dateLabel(w.date)}${w.note ? ' · ' + esc(w.note) : ''}</p></div>` +
              `<div class="row-actions">${btn(
                'Edit',
                'edit-weight:' + w.id,
                'small',
                '',
                'Edit weight, ' + dateLabel(w.date)
              )}${btn('Delete', 'delete-weight:' + w.id, 'small danger', '', 'Delete weight, ' + dateLabel(w.date))}</div></div>`
          )
          .join('') +
        (weights.length > 10
          ? `<div class="button-group" style="margin-top:12px">${btn(
              C.ui.allWeights ? 'Show fewer' : 'Show all ' + weights.length + ' weigh-ins',
              'toggle-weights',
              'small'
            )}</div>`
          : '')
      : empty('No weigh-ins yet', 'Log one to start the chart.', 'add-weight', 'Log weight')
  }</section>`;
}
function weightGoalCard(C, goal) {
  return `<section class="card"><h2>Weight goal</h2>${
    goal
      ? `<p>${num(C.displayWeight(goal.target), 1)} ${C.weightUnit()}</p>${goalOutlook(goal, C)}`
      : '<p class="note-box">No goal weight yet.</p>'
  }<div class="button-group" style="margin-top:14px">${
    goal ? btn('Edit goal', 'goal-edit:' + goal.id, 'small') : btn('Set a goal weight', 'goal-new:weight', 'small')
  }</div></section>`;
}
function weightMetrics(C, {latest, trend, energy, adaptive}) {
  return `<div class="metrics">${metric(
    'Latest weigh-in',
    num(C.displayWeight(latest?.kg), 1),
    C.weightUnit(),
    latest ? dateLabel(latest.date) : 'No data yet',
    'weight'
  )}${metric(
    'Recent trend',
    trend ? num(C.displayWeight(trend.weekly), 2) : '—',
    C.weightUnit() + '/week',
    trend ? trend.n + ' weigh-ins over ' + trend.span + ' days' : 'Needs 5 weigh-ins spanning 14 days',
    'insights'
  )}${metric('Calories at rest', num(energy?.rmr), 'kcal/day', energy?.rmr ? 'Estimated from your profile' : '', 'body')}${metric(
    'Maintenance',
    num(adaptive.ready ? adaptive.value : energy?.value),
    'kcal/day',
    adaptive.ready
      ? 'From ' + adaptive.days + ' complete days at a steady weight'
      : C.state.profile.measuredTdee > 0
        ? 'Your own number from Settings'
        : energy
          ? 'Estimated from your profile'
          : 'Add your age, height and weight in Settings',
    'calories'
  )}</div>`;
}
export function bodyView(C) {
  const tab = C.ui.bodyTab || 'weight',
    weights = [...C.state.weights].sort(byDate),
    latest = weights.at(-1),
    trend = weightTrend(weights, TODAY()),
    energy = energyEstimate(C.state.profile, currentWeight(C.state)?.kg),
    adaptive = adaptiveMaintenance(C.state, TODAY()),
    goal = weightGoal(C.state);
  return `<div class="page-head"><div><h1>Body</h1></div>${
    tab === 'weight'
      ? btn('Log weight', 'add-weight', 'primary', 'plus')
      : tab === 'measurements'
        ? btn('Add measurement', 'add-measurement', 'primary', 'plus')
        : ''
  }</div><div class="tabs" role="group" aria-label="Body tracking">${[
    ['weight', 'Weight trend'],
    ['measurements', 'Measurements'],
    ['composition', 'Body composition'],
    ['photos', 'Progress photos']
  ]
    .map(
      ([id, title]) =>
        `<button aria-pressed="${tab === id}" class="${tab === id ? 'active' : ''}" data-action="body-tab:${id}">${title}</button>`
    )
    .join('')}</div>${
    tab === 'weight'
      ? `${weightMetrics(C, {latest, trend, energy, adaptive})}<div class="grid two"><div class="stack">${
          weights.length
            ? `<section class="card"><div class="card-head"><h2>Weight history</h2></div>${weightChart(C, weights[0].date)}</section>`
            : ''
        }${weighInsCard(C, weights)}</div><div class="stack">${weightGoalCard(C, goal)}</div></div>`
      : tab === 'measurements'
        ? measurementsView(C)
        : tab === 'composition'
          ? compositionView(C)
          : studioView(C)
  }`;
}
function measurementsView(C) {
  const selected = C.ui.measurementMetric || 'waist',
    m = [...C.state.measurements].sort(byDate);
  return `<div class="grid equal"><section class="card"><h2>Measurement trend</h2>${select(
    'measurement-metric',
    'Body site',
    selected,
    ['waist', 'hips', 'chest', 'arm', 'thigh', 'neck'].map(s => [s, s[0].toUpperCase() + s.slice(1)])
  )}${chart(
    m.filter(x => x[selected] > 0).map(x => ({date: x.date, value: C.displayLength(x[selected])})),
    {unit: selected + ' (' + C.lengthUnit() + ')'}
  )}</section><section class="card rows"><div class="card-head"><h2>Measurement history</h2>${btn('Add', 'add-measurement', 'small', 'plus')}</div>${
    m.length
      ? [...m]
          .reverse()
          .map(
            x =>
              `<div class="row">${icon('body', 'row-icon')}<div><strong>${dateLabel(x.date)}</strong><p>${['waist', 'hips', 'chest', 'arm', 'thigh', 'neck']
                .filter(s => x[s])
                .map(s => s + ': ' + num(C.displayLength(x[s]), 1) + ' ' + C.lengthUnit())
                .join(' · ')}</p><p>${esc(x.note || '')}</p></div><div class="row-actions">${btn(
                'Edit',
                'edit-measurement:' + x.id,
                'small',
                '',
                'Edit measurements, ' + dateLabel(x.date)
              )}${btn('Delete', 'delete-measurement:' + x.id, 'small danger', '', 'Delete measurements, ' + dateLabel(x.date))}</div></div>`
          )
          .join('')
      : empty('No measurements yet', 'Every field is optional.')
  }</section></div>`;
}
function measurementDialog(C, id = '') {
  const m = C.state.measurements.find(x => x.id === id) || {date: TODAY(), note: ''};
  modal(
    'Body measurements',
    `${field('date', 'Date', m.date, 'date', 'required max="' + TODAY() + '"')}<div class="form-grid">${[
      'waist',
      'hips',
      'chest',
      'arm',
      'thigh',
      'neck'
    ]
      .map(s =>
        field(
          s,
          s[0].toUpperCase() + s.slice(1) + ' (' + C.lengthUnit() + ')',
          m[s] ? C.displayLength(m[s]) : '',
          'number',
          'min="1" max="' + Math.floor(C.displayLength(400)) + '" step="any"'
        )
      )
      .join('')}</div>${field('note', 'Notes · optional', m.note, 'text', 'maxlength="500"')}`,
    async fd => {
      const v = {id: id || uid(), date: fd.get('date'), note: fd.get('note').trim()};
      for (const key of ['waist', 'hips', 'chest', 'arm', 'thigh', 'neck'])
        v[key] = fd.get(key) ? C.parseLength(Number(fd.get(key))) : null;
      if (!['waist', 'hips', 'chest', 'arm', 'thigh', 'neck'].some(s => v[s])) throw Error('Enter at least one measurement.');
      C.state.measurements = id ? C.state.measurements.map(x => (x.id === id ? v : x)) : [...C.state.measurements, v];
      await C.save('Measurements saved');
    }
  );
}
function compositionView(C) {
  const b = [...C.state.bodyfat].sort(byDate),
    last = b.at(-1),
    w = last
      ? [...C.state.weights]
          .filter(w => Math.abs(Date.parse(w.date) - Date.parse(last.date)) <= 7 * 86400000)
          .sort((a, b) => Math.abs(Date.parse(a.date) - Date.parse(last.date)) - Math.abs(Date.parse(b.date) - Date.parse(last.date)))[0]
      : null,
    composition = w && last ? bodyComposition(w.kg, last.percentage) : null;
  return (
    `<div class="grid equal"><section class="card"><div class="card-head">` +
    `<h2>Body-fat readings</h2>${btn('Add reading', 'add-bodyfat', 'small', 'plus')}</div>${chart(
      b.map(x => ({date: x.date, value: x.percentage})),
      {unit: 'Body fat (%)'}
    )}${b
      .slice()
      .reverse()
      .map(
        x =>
          `<div class="row"><div><strong>${num(x.percentage, 1)}% ${
            x.uncertainty ? '± ' + num(x.uncertainty, 1) + ' percentage points' : ''
          }</strong><p>${dateLabel(x.date)} · ${esc(x.method)}${x.note ? ' · ' + esc(x.note) : ''}</p></div><div class="row-actions">${btn(
            'Edit',
            'edit-bodyfat:' + x.id,
            'small',
            '',
            'Edit body fat, ' + dateLabel(x.date)
          )}${btn('Delete', 'delete-bodyfat:' + x.id, 'small danger', '', 'Delete body fat, ' + dateLabel(x.date))}</div></div>`
      )
      .join('')}</section><section class="card"><h2>Fat and lean mass</h2>${
      composition
        ? `<div class="row"><span>Fat</span><strong>${num(C.displayWeight(composition.fat), 1)} ${C.weightUnit()}</strong></div>` +
          `<div class="row"><span>Everything else</span>` +
          `<strong>${num(C.displayWeight(composition.lean), 1)} ${C.weightUnit()}</strong></div>` +
          `<p class="note-box">Calculated from ${num(last.percentage, 1)}% (${esc(last.method)}, ${dateLabel(last.date)}) and ${num(C.displayWeight(w.kg), 1)} ${C.weightUnit()} (${dateLabel(w.date)}).</p>${
            last.uncertainty
              ? `<p class="note-box">Give or take ${num(C.displayWeight((w.kg * last.uncertainty) / 100), 1)} ${C.weightUnit()}.</p>`
              : ''
          }`
        : empty('Not enough data yet', 'Log a body-fat reading and a weigh-in within 7 days of each other.')
    }</section></div>`
  );
}
function bodyfatDialog(C, id = '') {
  const b = C.state.bodyfat.find(x => x.id === id) || {date: TODAY(), method: 'Bioimpedance scale'};
  modal(
    'Body-fat reading',
    `<div class="form-grid">${field('date', 'Date', b.date, 'date', 'required max="' + TODAY() + '"')}${field(
      'percentage',
      'Body fat (%)',
      b.percentage,
      'number',
      'required min="1" max="74" step="any"'
    )}${select('method', 'Measurement method', b.method, [
      'Bioimpedance scale',
      'DXA',
      'Skinfold calipers',
      'Circumference estimate',
      'Other / manual'
    ])}${field(
      'uncertainty',
      'Give or take (percentage points) · optional',
      b.uncertainty,
      'number',
      'min="0" max="30" step="any"',
      '',
      ''
    )}<div class="wide">${field('note', 'Notes · optional', b.note, 'text', 'maxlength="500"')}</div></div>`,
    async fd => {
      const v = {
        id: id || uid(),
        date: fd.get('date'),
        percentage: Number(fd.get('percentage')),
        method: fd.get('method'),
        uncertainty: fd.get('uncertainty') ? Number(fd.get('uncertainty')) : null,
        note: fd.get('note').trim()
      };
      C.state.bodyfat = id ? C.state.bodyfat.map(x => (x.id === id ? v : x)) : [...C.state.bodyfat, v];
      await C.save('Body-fat reading saved');
    }
  );
}

function photoDialog(C) {
  modal(
    'Add a progress photo',
    `${field('date', 'Date', TODAY(), 'date', 'required max="' + TODAY() + '"')}<div class="field"><label for="photo-file">Photo</label>` +
      `<input id="photo-file" name="photo" type="file" accept="image/jpeg,image/png,image/webp" required>` +
      `<small>JPEG, PNG or WebP, up to 10 MB. Stored as a resized JPEG up to 1,200 pixels; metadata is removed.</small></div>${select(
        'pose',
        'View',
        ['front', 'side', 'back'].includes(C.ui.photoPose) ? C.ui.photoPose : '',
        [
          ['', 'Not set'],
          ['front', 'Front'],
          ['side', 'Side'],
          ['back', 'Back']
        ]
      )}${field('caption', 'Caption (optional)', '', 'text', 'maxlength="300"')}`,
    async fd => {
      const f = fd.get('photo');
      if (!f || !['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 10 * 1024 * 1024)
        throw Error('Choose a JPEG, PNG or WebP under 10 MB.');
      const image = await createImageBitmap(f),
        scale = Math.min(1, 1200 / Math.max(image.width, image.height)),
        canvas = document.createElement('canvas');
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      const cx = canvas.getContext('2d');
      cx.fillStyle = 'white';
      cx.fillRect(0, 0, canvas.width, canvas.height);
      cx.drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      const id = uid();
      C.state.photos.push({
        id,
        date: fd.get('date'),
        caption: fd.get('caption').trim(),
        pose: fd.get('pose') || '',
        data: canvas.toDataURL('image/jpeg', 0.85)
      });
      await C.save('Photo saved locally');
      focusSaved(id);
    }
  );
}
// Pace as minutes:seconds per km or mile, the way runners read it (5.4 min → 5:24).
export const pace = min => {
  const sec = Math.round(min * 60);
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
};
function activityCard(C, activity) {
  return `<section class="card rows"><div class="card-head"><h2>Activity history</h2></div>${
    activity.length
      ? activity
          .slice(0, C.ui.allCardio ? undefined : 10)
          .map(c => {
            const weight = C.weightAt(c.date),
              energy = c.met ? metEnergy(c.met, weight, c.duration) : null;
            return `<div class="row">${icon('cardio', 'row-icon')}<div><strong>${esc(c.type)} · ${num(c.duration)} min</strong><p>${dateLabel(c.date)} · ${esc(c.intensity)}${
              c.distance
                ? (d =>
                    ' · ' +
                    num(d, 2) +
                    ' ' +
                    C.distUnit() +
                    ' · ' +
                    num(d / (c.duration / 60), 1) +
                    ' ' +
                    (C.distUnit() === 'mi' ? 'mph' : 'km/h') +
                    ' · ' +
                    pace(c.duration / d) +
                    ' /' +
                    C.distUnit())(C.displayDist(c.distance))
                : ''
            }${c.hr ? ' · ' + c.hr + ' bpm avg' : ''}</p>${
              energy ? `<p>About ${num(energy.gross)} kcal, ${num(energy.net)} more than resting</p>` : ''
            }<p>${esc(c.note || '')}</p></div><div class="row-actions">${btn(
              'Edit',
              'edit-cardio:' + c.id,
              'small',
              '',
              'Edit ' + c.type + ', ' + dateLabel(c.date)
            )}${btn('Delete', 'delete-cardio:' + c.id, 'small danger', '', 'Delete ' + c.type + ', ' + dateLabel(c.date))}</div></div>`;
          })
          .join('') +
        (activity.length > 10
          ? `<div class="button-group" style="margin-top:12px">${btn(
              C.ui.allCardio ? 'Show fewer' : 'Show all ' + activity.length + ' activities',
              'toggle-cardio',
              'small'
            )}</div>`
          : '')
      : empty('No activities yet', 'Log a walk, run, ride or anything else.', 'add-cardio', 'Log activity')
  }</section>`;
}
function recoveryCard(C, wellbeing) {
  return `<section class="card rows"><div class="card-head"><h2>Recovery journal</h2></div>${
    wellbeing.length
      ? wellbeing
          .slice(0, C.ui.allWellbeing ? undefined : 10)
          .map(
            w =>
              `<div class="row">${icon('moon', 'row-icon')}<div><strong>${dateLabel(w.date)}</strong><p>${[
                ['sleep', ' h sleep'],
                ['steps', ' steps'],
                ['energy', 'Energy '],
                ['soreness', 'Soreness '],
                ['recovery', 'Recovery ']
              ]
                .filter(([k]) => w[k] !== null && w[k] !== undefined)
                .map(([k, u]) => (u[0] === ' ' ? num(w[k], 1) + u : u + num(w[k], 1) + '/5'))
                .join(' · ')}</p><p>${esc(w.note || '')}</p></div><div class="row-actions">${btn(
                'Edit',
                'edit-wellbeing:' + w.id,
                'small',
                '',
                'Edit recovery check-in, ' + dateLabel(w.date)
              )}${btn(
                'Delete',
                'delete-wellbeing:' + w.id,
                'small danger',
                '',
                'Delete recovery check-in, ' + dateLabel(w.date)
              )}</div></div>`
          )
          .join('') +
        (wellbeing.length > 10
          ? `<div class="button-group" style="margin-top:12px">${btn(
              C.ui.allWellbeing ? 'Show fewer' : 'Show all ' + wellbeing.length + ' recovery logs',
              'toggle-wellbeing',
              'small'
            )}</div>`
          : '')
      : empty('No recovery logs yet', 'Sleep, steps, energy and soreness are all optional.')
  }</section>`;
}
function heartRateCard(C, bands) {
  return `<section class="card"><h2>Heart-rate guide</h2>${
    bands
      ? `<div class="row"><span>${
          C.state.profile.hrmax > 0 ? 'Your maximum' : 'Maximum for your age'
        }</span><strong>${num(bands.max)} bpm</strong></div><div class="row"><span>Moderate · 50–70%</span>` +
        `<strong>${bands.moderate.join('–')} bpm</strong></div><div class="row"><span>Vigorous · 70–85%</span>` +
        `<strong>${bands.vigorous.join('–')} bpm</strong></div>`
      : '<p class="note-box">Add your age or your maximum heart rate in Settings to see your ranges.</p>' +
        btn('Open Settings', 'go-settings:profile', 'small')
  }<p class="note-box" style="margin-top:12px">Moderate: you can talk but not sing. Vigorous: only a few words per breath. Go by this if you take medicine that slows your heart.</p></section>`;
}
function cardioMetrics(C, {recent, equivalent, wellbeing}) {
  return `<div class="metrics">${metric(
    'Last 7 days',
    num(recent.reduce((a, c) => a + c.duration, 0)),
    'min',
    recent.length + (recent.length === 1 ? ' recorded activity' : ' recorded activities'),
    'cardio'
  )}${metric(
    'Weekly goal',
    num(equivalent),
    'of ' + (C.state.profile.activityGoal || 150) + ' min',
    'Vigorous minutes count double',
    'time'
  )}${
    C.state.profile.trackWellbeing
      ? metric(
          'Steps today',
          num(C.state.wellbeing.find(x => x.date === TODAY())?.steps),
          'steps',
          C.state.wellbeing.find(x => x.date === TODAY())?.steps != null ? 'Logged today' : 'Not logged',
          'body'
        ) +
        metric(
          'Sleep · latest',
          num(wellbeing.find(x => x.sleep != null)?.sleep, 1),
          'hours',
          wellbeing.find(x => x.sleep != null) ? dateLabel(wellbeing.find(x => x.sleep != null).date) : 'Not logged',
          'moon'
        )
      : ''
  }</div>`;
}
export function cardioView(C) {
  const recent = C.state.cardio.filter(c => within(c.date, TODAY(), 7)),
    equivalent = recent.reduce((a, c) => a + c.duration * (c.intensity === 'vigorous' ? 2 : c.intensity === 'moderate' ? 1 : 0), 0),
    bands = hrBands(C.state.profile.age, C.state.profile.hrmax),
    activity = [...C.state.cardio].sort((a, b) => b.date.localeCompare(a.date)),
    wellbeing = [...C.state.wellbeing].sort((a, b) => b.date.localeCompare(a.date));
  return `<div class="page-head"><div><h1>Cardio</h1></div><div class="button-group">${
    C.state.profile.trackWellbeing ? btn('Log recovery', 'add-wellbeing', 'compact', 'moon') : ''
  }${btn('Log activity', 'add-cardio', 'primary', 'plus')}</div></div>${cardioMetrics(C, {recent, equivalent, wellbeing})}<div class="grid two"><div class="stack">${activityCard(C, activity)}${
    C.state.profile.trackWellbeing ? recoveryCard(C, wellbeing) : ''
  }</div><div class="stack">${heartRateCard(C, bands)}</div></div>`;
}
export function cardioDialog(C, id = '') {
  const c = C.state.cardio.find(x => x.id === id) || {date: TODAY(), type: 'Walking', intensity: 'moderate', met: null},
    metOptions = [
      ['', 'No energy estimate'],
      ...C.evidence.activityMetExamples.map(e => [String(e.met), e.label]),
      ['custom', 'Type a MET value']
    ];
  const d = modal(
    id ? 'Edit activity' : 'Log an activity',
    `<div class="form-grid">${field('date', 'Date', c.date, 'date', 'required max="' + TODAY() + '"')}${select('type', 'Activity', c.type, [
      'Walking',
      'Running',
      'Cycling',
      'Rowing',
      'Swimming',
      'Hiking',
      'Other'
    ])}${field('duration', 'Duration (minutes)', c.duration, 'number', 'required min="1" max="1440" step="1"')}${field(
      'distance',
      'Distance (' + C.distUnit() + ') · optional',
      c.distance ? Number(C.displayDist(c.distance).toFixed(2)) : c.distance,
      'number',
      'min="0" max="' + Math.floor(C.displayDist(1000)) + '" step=".01"'
    )}${select(
      'intensity',
      'Intensity',
      c.intensity,
      [
        ['light', 'Light'],
        ['moderate', 'Moderate'],
        ['vigorous', 'Vigorous']
      ],
      'Moderate: you can talk but not sing. Vigorous: only a few words per breath.'
    )}${field('hr', 'Average heart rate (bpm) · optional', c.hr, 'number', 'min="30" max="250" step="1"')}<div class="wide">${select(
      'metPreset',
      'Pace · for a calorie estimate',
      c.met ? (C.evidence.activityMetExamples.some(e => e.met === c.met) ? String(c.met) : 'custom') : '',
      metOptions
    )}${field(
      'met',
      'MET value · optional',
      c.met,
      'number',
      'min="1" max="25" step="any"',
      'Times the energy of resting. Only used when you pick “Type a MET value”.'
    )}${field(
      'note',
      'Notes · optional',
      c.note,
      'text',
      'maxlength="500"'
    )}</div></div><p class="meta">The calorie estimate is rough and doesn’t change your calorie target.</p>`,
    async fd => {
      const v = {
        id: id || uid(),
        date: fd.get('date'),
        type: fd.get('type'),
        duration: Number(fd.get('duration')),
        distance: fd.get('distance')
          ? c.distance && Number(fd.get('distance')) === Number(C.displayDist(c.distance).toFixed(2))
            ? c.distance
            : C.parseDist(Number(fd.get('distance')))
          : null,
        intensity: fd.get('intensity'),
        hr: fd.get('hr') ? Number(fd.get('hr')) : null,
        met:
          fd.get('metPreset') === ''
            ? null
            : fd.get('metPreset') === 'custom'
              ? fd.get('met')
                ? Number(fd.get('met'))
                : null
              : Number(fd.get('metPreset')),
        note: fd.get('note').trim()
      };
      if (fd.get('metPreset') === 'custom' && !v.met) throw Error('Enter a MET value or choose no estimate.');
      C.state.cardio = id ? C.state.cardio.map(x => (x.id === id ? v : x)) : [...C.state.cardio, v];
      await C.save('Activity saved');
    }
  );
  d.querySelector('[name=metPreset]').onchange = e => {
    const input = d.querySelector('[name=met]');
    if (e.target.value !== 'custom') input.value = e.target.value;
  };
}
export function wellbeingDialog(C, id = '') {
  const fresh = !id,
    w = C.state.wellbeing.find(x => x.id === id) || C.state.wellbeing.find(x => x.date === TODAY()) || {date: TODAY()};
  const d = modal(
    'Recovery log',
    `${field('date', 'Date', w.date, 'date', 'required max="' + TODAY() + '"')}<div class="form-grid">${field(
      'sleep',
      'Sleep (hours) · optional',
      w.sleep,
      'number',
      'min="0" max="24" step="any"'
    )}${field('steps', 'Steps · optional', w.steps, 'number', 'min="0" max="200000" step="1"')}${['energy', 'soreness', 'recovery']
      .map(s =>
        select(s, s === 'recovery' ? 'Recovery' : s[0].toUpperCase() + s.slice(1), String(w[s] ?? ''), [
          ['', 'Not tracked'],
          ['1', '1 · ' + (s === 'soreness' ? 'None / very mild' : 'Very low')],
          ['2', '2'],
          ['3', '3 · Moderate'],
          ['4', '4'],
          ['5', '5 · ' + (s === 'soreness' ? 'Very high' : 'Very high')]
        ])
      )
      .join('')}</div>${field('note', 'Notes', w.note, 'text', 'maxlength="500"')}`,
    async fd => {
      const v = {id: id || uid(), date: fd.get('date'), note: fd.get('note').trim()};
      for (const k of ['sleep', 'steps', 'energy', 'soreness', 'recovery']) v[k] = fd.get(k) !== '' ? Number(fd.get(k)) : null;
      if (!['sleep', 'steps', 'energy', 'soreness', 'recovery'].some(k => v[k] !== null) && !v.note)
        throw Error('Enter an observation or a note.');
      const same = C.state.wellbeing.find(x => x.date === v.date && x.id !== id);
      if (same && !fresh)
        throw Error('There is already a recovery log for ' + dateLabel(v.date) + '. Pick another date, or edit that day’s entry.');
      if (fresh && same) v.id = same.id;
      C.state.wellbeing = C.state.wellbeing.some(x => x.id === v.id)
        ? C.state.wellbeing.map(x => (x.id === v.id ? v : x))
        : [...C.state.wellbeing, v];
      await C.save(fresh && !same ? 'Recovery log saved' : 'Recovery log updated');
    }
  );
  if (fresh)
    oneEntryPerDay(
      d,
      () => C.state.wellbeing,
      ['Recovery log', 'Edit recovery log'],
      e => Object.fromEntries(['sleep', 'steps', 'energy', 'soreness', 'recovery', 'note'].map(k => [k, e?.[k] ?? '']))
    );
}
export async function journalAction(a, id, C) {
  if ((await nutritionAction(a, id, C)) || (await recipeAction(a, id, C)) || (await mealsAction(a, id, C))) return true;
  const map = {
    'add-weight': () => weightDialog(C),
    'edit-weight': () => weightDialog(C, id),
    'add-measurement': () => measurementDialog(C),
    'edit-measurement': () => measurementDialog(C, id),
    'add-bodyfat': () => bodyfatDialog(C),
    'edit-bodyfat': () => bodyfatDialog(C, id),
    'add-photo': () => photoDialog(C),
    'add-cardio': () => cardioDialog(C),
    'edit-cardio': () => cardioDialog(C, id),
    'add-wellbeing': () => wellbeingDialog(C),
    'edit-wellbeing': () => wellbeingDialog(C, id)
  };
  if (map[a]) {
    map[a]();
    return true;
  }
  if (a === 'calorie-auto') {
    C.state.profile.calorieMode = 'auto';
    await C.save('');
    return true;
  }
  if (a === 'toggle-cardio') {
    C.ui.allCardio = !C.ui.allCardio;
    C.render();
    return true;
  }
  if (a === 'toggle-wellbeing') {
    C.ui.allWellbeing = !C.ui.allWellbeing;
    C.render();
    return true;
  }
  if (a === 'toggle-weights') {
    C.ui.allWeights = !C.ui.allWeights;
    C.render();
    return true;
  }
  if (a === 'body-tab') {
    C.ui.bodyTab = id;
    C.render();
    return true;
  }
  if (a === 'calorie-period') {
    C.ui.caloriePeriod = Number(id);
    C.render();
    return true;
  }
  if (a === 'complete-calories') {
    const [day, on] = id.split(':'),
      want = on !== '0';
    if (C.state.calorieDays.includes(day) === want) return true;
    C.state.calorieDays = want ? [...C.state.calorieDays, day] : C.state.calorieDays.filter(x => x !== day);
    await C.save('');
    return true;
  }
  const collection = {
    'delete-weight': 'weights',
    'delete-measurement': 'measurements',
    'delete-bodyfat': 'bodyfat',
    'delete-photo': 'photos',
    'delete-cardio': 'cardio',
    'delete-wellbeing': 'wellbeing',
    'delete-calories': 'calories'
  }[a];
  if (collection) {
    C.confirm('Delete this entry?', 'This removes the record and updates the related charts.', async () => {
      const old = C.state[collection].find(x => x.id === id);
      C.state[collection] = C.state[collection].filter(x => x.id !== id);
      if (collection === 'calories') C.state.calorieDays = C.state.calorieDays.filter(d => d !== old.date);
      await C.save(collection === 'calories' ? '' : 'Entry deleted');
    });
    return true;
  }
  return false;
}
