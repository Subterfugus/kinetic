// Reports read completed sessions and calendar entries directly. The date picker and comparison never change the journal.
import {exercises, exerciseById, groups} from './data.js';
import {addDays, byDate, muscleStats, workSets} from './science.js';
import {assisted, describeRecord, sessionRecords} from './records.js';
import {TODAY} from './store.js';
import {btn, dateLabel, esc, icon, modal, num, select} from './ui.js';

export const monday = date => addDays(date, -((new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7));
const count = (n, word) => num(n, 1) + ' ' + word + (n === 1 ? '' : 's');
const bySession = (a, b) => byDate(a, b) || (a.startedAt || 0) - (b.startedAt || 0);
const dated = date => dateLabel(date, {month: 'short', day: 'numeric', year: 'numeric'});

// Credit a workout to the week it was planned for, even when it was logged early or renamed. An unfinished
// occurrence can only be missed after its date. The percentage uses the whole week's plan as its denominator.
export function scheduleWeek(state, date, today = TODAY()) {
  const from = monday(date),
    to = addDays(from, 6),
    completedIds = new Set(state.sessions.map(s => s.scheduleId).filter(Boolean)),
    rows = state.schedule
      .filter(r => r.date >= from && r.date <= to)
      .sort(byDate)
      .map(r => ({...r, status: completedIds.has(r.id) ? 'Completed' : r.date < today ? 'Missed' : 'Planned'})),
    planned = rows.length,
    completed = rows.filter(r => r.status === 'Completed').length,
    missed = rows.filter(r => r.status === 'Missed').length;
  return {
    from,
    to,
    rows,
    planned,
    completed,
    missed,
    remaining: planned - completed - missed,
    percent: planned ? Math.round((100 * completed) / planned) : null
  };
}

function groupedSets(sessions) {
  const entries = new Map();
  for (const session of sessions) {
    for (const item of session.exercises) {
      const sets = workSets(item);
      if (!sets.length) continue;
      if (!entries.has(item.exerciseId)) entries.set(item.exerciseId, []);
      entries.get(item.exerciseId).push(...sets);
    }
  }
  return entries;
}

// Keep the load and reps from one actual set. The number on an assisted machine is help.
function topSet(id, sets) {
  if (!sets?.length) return null;
  const timed = exerciseById(id).tracking !== 'reps-load',
    score = s => (timed ? s.duration || 0 : assisted(id) ? -(s.load ?? Infinity) : s.load || 0),
    tie = s => (timed ? s.distance || 0 : s.reps);
  return sets.reduce((a, b) => (score(b) > score(a) || (score(b) === score(a) && tie(b) > tie(a)) ? b : a));
}

export function weeklyReport(state, date, today = TODAY()) {
  const plan = scheduleWeek(state, date, today),
    {from, to} = plan,
    inWeek = x => x.date >= from && x.date <= to && x.date <= today,
    sessions = state.sessions.filter(inWeek).sort(bySession),
    current = groupedSets(sessions),
    last = addDays(from, -7),
    previous = groupedSets(state.sessions.filter(s => s.date >= last && s.date < from)),
    progression = [...current].map(([id, sets]) => ({id, now: topSet(id, sets), before: topSet(id, previous.get(id))})),
    records = sessions.flatMap(s => sessionRecords(state.sessions, s).map(r => ({...r, date: s.date}))),
    muscles = muscleStats(sessions, exercises, groups, to, 7),
    coverage = groups.map(g => ({name: g.name, sets: muscles[g.id].sets})).sort((a, b) => b.sets - a.sets),
    logs = state.wellbeing.filter(inWeek),
    recovery = [];
  for (const [key, label, unit] of [
    ['sleep', 'Sleep', ' h'],
    ['energy', 'Energy', ' / 5'],
    ['soreness', 'Soreness', ' / 5'],
    ['recovery', 'Recovery', ' / 5'],
    ['steps', 'Steps', '']
  ]) {
    const values = logs.map(x => x[key]).filter(Number.isFinite);
    if (values.length) recovery.push({key, label, unit, average: values.reduce((a, b) => a + b, 0) / values.length, days: values.length});
  }
  const weeks = Array.from({length: 4}, (_, i) => {
    const w = i ? scheduleWeek(state, addDays(from, -7 * i), today) : plan,
      days = new Set(state.sessions.filter(s => s.date >= w.from && s.date <= w.to && s.date <= today).map(s => s.date));
    return {...w, days: days.size};
  });
  const sets = [...current.values()].reduce((n, list) => n + list.length, 0);
  return {plan, sessions, sets, weeks, progression, records, coverage, recovery};
}

export function compareSessions(first, second) {
  const a = groupedSets([first]),
    b = groupedSets([second]);
  return [...new Set([...a.keys(), ...b.keys()])].map(id => ({id, a: a.get(id) || [], b: b.get(id) || []}));
}

const pct = w => (w.percent === null ? '—' : num(w.percent) + '%');
const planLine = w =>
  w.planned
    ? `${w.completed} of ${w.planned} planned workout${w.planned === 1 ? '' : 's'} completed · ${w.missed} missed · ${w.remaining} remaining`
    : 'No workouts scheduled this week.';
const bar = n => `<div class="progress${n >= 100 ? ' met' : ''}" aria-hidden="true"><span style="width:${n}%"></span></div>`;

export function planSummary(state, today) {
  if (!state.schedule.length) return '';
  const w = scheduleWeek(state, today, today);
  return `<div class="report-plan"><div><strong>This week${w.planned ? ' · ' + pct(w) : ''}</strong>${btn('Weekly report', 'weekly-report', 'small')}</div>
    ${w.planned ? bar(w.percent) : ''}<p class="meta">${planLine(w)}</p></div>`;
}

const weight = (C, n) => num(C.displayLoad(n), 2) + ' ' + C.loadUnit();
function setText(C, id, set) {
  if (!set) return '—';
  const load = Number.isFinite(set.load) ? weight(C, set.load) + (assisted(id) ? ' assist' : '') : '';
  if (exerciseById(id).tracking === 'reps-load') return load ? load + ' × ' + num(set.reps) : count(set.reps, 'rep');
  return [load, set.duration ? num(set.duration, 1) + ' s' : '', set.distance ? num(set.distance, 1) + ' m' : '']
    .filter(Boolean)
    .join(' · ');
}

function scheduleDetails(C, w) {
  if (!w.planned) return '';
  return `<details class="report-schedule"><summary>View each workout</summary>${w.rows
    .map(r => {
      const name = C.state.routines.find(x => x.id === r.routineId)?.name;
      return `<div><span>${dateLabel(r.date, {weekday: 'short'})}</span><strong>${esc(name)}</strong><span class="report-${r.status}">${r.status}</span></div>`;
    })
    .join('')}</details>`;
}

function consistency(C, r) {
  const w = r.plan;
  return `<section><h3>Consistency</h3>
    <div class="report-plan"><div><strong>Scheduled workouts</strong>${w.planned ? `<strong>${pct(w)}</strong>` : ''}</div>
    ${w.planned ? bar(w.percent) : ''}<p class="meta">${planLine(w)}</p>${scheduleDetails(C, w)}</div>
    <table class="report-table"><caption class="sr-only">Training days and schedule completion by week</caption>
      <thead><tr><th scope="col">Week of</th><th scope="col">Days trained</th><th scope="col">Done / planned</th><th scope="col">Missed</th><th scope="col">Done %</th></tr></thead>
      <tbody>${r.weeks.map(week => `<tr><th scope="row">${dateLabel(week.from)}</th><td>${week.days}</td><td>${week.planned ? week.completed + ' / ' + week.planned : '—'}</td><td>${week.planned ? week.missed : '—'}</td><td>${pct(week)}</td></tr>`).join('')}</tbody>
    </table><p class="meta">Days trained include all workouts. Only workouts started from the schedule count toward the weekly plan.</p>
  </section>`;
}

function progressionTable(C, rows) {
  if (!rows.length) return '<p class="meta">No working sets logged this week.</p>';
  return `<table class="report-table"><thead><tr><th scope="col">Exercise</th><th scope="col">Prior week</th><th scope="col">Selected week</th></tr></thead>
  <tbody>${rows.map(({id, before, now}) => `<tr><th scope="row">${esc(exerciseById(id).name)}</th><td>${setText(C, id, before)}</td><td>${setText(C, id, now)}</td></tr>`).join('')}</tbody></table>
  <p class="meta">Each row shows the heaviest working set, the least assistance or the longest timed set. Ties go to more reps or a longer distance.</p>`;
}

function coverageBody(list) {
  const hit = list.filter(g => g.sets > 0);
  if (!hit.length) return '<p class="meta">No strength sets logged this week.</p>';
  const row = g =>
    `<div class="report-muscle"><span>${esc(g.name)}</span>${bar((100 * g.sets) / hit[0].sets)}<strong>${num(g.sets, 1)}</strong></div>`;
  return `<p class="meta">${hit.length} of ${list.length} groups trained. An assisting muscle gets half a set.</p>
    ${hit.slice(0, 4).map(row).join('')}
    <details><summary>Other muscle groups</summary>${hit.slice(4).map(row).join('')}
      ${
        hit.length < list.length
          ? `<p class="meta"><strong>No sets this week</strong> · ${list
              .filter(g => !g.sets)
              .map(g => esc(g.name))
              .join(', ')}</p>`
          : ''
      }
    </details>`;
}

function weeklyBody(C, date) {
  const r = weeklyReport(C.state, date),
    stats = [
      ['Workouts', r.sessions.length],
      ['Working sets', r.sets],
      ['Days trained', r.weeks[0].days]
    ];
  return `<div class="report-stats">${stats.map(([label, n]) => `<div><strong>${num(n)}</strong><small>${label}</small></div>`).join('')}</div>
    ${consistency(C, r)}
    <section><h3>Progression</h3>${progressionTable(C, r.progression)}</section>
    <section><h3>${icon('trophy')}Personal records</h3>${
      r.records
        .map(
          x => `<div class="report-record"><strong>${esc(x.name)}</strong> · ${dateLabel(x.date)}
      ${x.kinds.map(k => `<p class="meta">${esc(describeRecord(k, C))}</p>`).join('')}</div>`
        )
        .join('') || '<p class="meta">No new records this week.</p>'
    }</section>
    <section><h3>Muscle coverage</h3>${coverageBody(r.coverage)}</section>
    <section><h3>Recovery</h3>${
      r.recovery.length
        ? `<table class="report-table"><thead><tr><th scope="col">Check-in</th><th scope="col">Daily average</th><th scope="col">Days logged</th></tr></thead><tbody>
      ${r.recovery.map(x => `<tr><th scope="row">${x.label}</th><td>${num(x.average, x.key === 'steps' ? 0 : 1)}${x.unit}</td><td>${x.days}</td></tr>`).join('')}</tbody></table>`
        : `<p class="meta">${C.state.profile.trackWellbeing ? 'No recovery numbers this week. Log sleep and recovery on Cardio.' : 'Turn on recovery logs in Settings to include check-ins here.'}</p>`
    }</section>`;
}

function reportDialog(title, body) {
  const d = modal(title, `<div class="training-report">${body}</div>`, () => {}, {focus: '#modal-title'});
  d.querySelector('.modal-footer [type=submit]').remove();
  d.querySelector('.modal-footer [data-close]').textContent = 'Done';
  return d.querySelector('.training-report');
}

export function openWeeklyReport(C) {
  const today = TODAY(),
    latest = monday(today);
  const root = reportDialog(
    'Weekly report',
    `<div class="report-nav">
      <button class="btn small" type="button" aria-label="Previous week" data-week="-1">${icon('chevron')}</button>
      <label><span class="sr-only">Choose a day in the week</span><input type="date" class="search" max="${today}" value="${latest}"></label>
      <button class="btn small" type="button" aria-label="Next week" data-week="1">${icon('chevron')}</button>
    </div><p class="report-dates" aria-live="polite"></p><div data-report-body></div>`
  );
  const input = root.querySelector('input'),
    next = root.querySelector('[data-week="1"]');
  let from = latest;
  const show = date => {
    from = monday(date);
    input.value = date;
    next.disabled = from === latest;
    if (next.disabled && document.activeElement === next) input.focus();
    root.querySelector('.report-dates').textContent =
      (from === latest ? 'This week · ' : '') + dated(from) + ' – ' + dated(addDays(from, 6));
    root.querySelector('[data-report-body]').innerHTML = weeklyBody(C, from);
  };
  root.querySelectorAll('[data-week]').forEach(button => {
    button.onclick = () => show(addDays(from, Number(button.dataset.week) * 7));
  });
  input.onchange = () => show(input.value && input.validity.valid ? input.value : from);
  show(from);
}

function setCell(C, id, s) {
  if (!s) return '<td>—</td>';
  const effort = [s.rir != null ? count(s.rir, 'rep') + ' left' : '', s.rpe != null ? 'RPE ' + num(s.rpe, 1) : '']
    .filter(Boolean)
    .join(' · ');
  return `<td>${setText(C, id, s)}${effort ? `<small>${effort}</small>` : ''}</td>`;
}

function comparisonBody(C, a, b) {
  const rows = compareSessions(a, b),
    total = side => rows.reduce((n, r) => n + r[side].length, 0),
    time = s => (s.durationMinutes > 0 ? num(s.durationMinutes, 1) + ' min' : '—');
  return `<table class="report-table report-comparison"><caption class="sr-only">Working sets and effort for two workouts</caption>
    <thead><tr><th scope="col">Workout</th>${[a, b].map((s, i) => `<th scope="col"><span>${i ? 'B' : 'A'} · ${dateLabel(s.date)}</span>${esc(s.name)}</th>`).join('')}</tr></thead>
    <tbody><tr><th scope="row">Duration</th><td>${time(a)}</td><td>${time(b)}</td></tr>
      <tr><th scope="row">Working sets</th><td>${total('a')}</td><td>${total('b')}</td></tr></tbody>
    ${rows
      .map(
        r => `<tbody><tr><th colspan="3" scope="rowgroup">${esc(exerciseById(r.id).name)}</th></tr>
      ${Array.from(
        {length: Math.max(r.a.length, r.b.length)},
        (_, i) => `<tr><th scope="row">Set ${i + 1}</th>${setCell(C, r.id, r.a[i])}${setCell(C, r.id, r.b[i])}</tr>`
      ).join('')}</tbody>`
      )
      .join('')}
  </table><p class="meta">Only completed working sets are shown. A dash means no entry. Effort is shown as reps left or a rating out of 10 (RPE) when logged.</p>`;
}

export function openComparison(C) {
  const sessions = [...C.state.sessions].sort(bySession).reverse();
  if (sessions.length < 2) return;
  const seen = new Map(),
    options = sessions.map(s => {
      const label = dated(s.date) + ' · ' + s.name,
        n = (seen.get(label) || 0) + 1;
      seen.set(label, n);
      return [s.id, label + (n > 1 ? ' (' + n + ')' : '')];
    });
  let a = sessions[1],
    b = sessions[0];
  const root = reportDialog(
      'Compare workouts',
      `<div class="compare-picks">${select('compare-a', 'Workout A', a.id, options)}${select('compare-b', 'Workout B', b.id, options)}</div>
    <span class="sr-only" role="status"></span><div data-comparison></div>`
    ),
    left = root.querySelector('[name="compare-a"]'),
    right = root.querySelector('[name="compare-b"]');
  const show = () => {
    // Choosing the other column's workout reverses the pair instead of comparing a workout with itself.
    if (left.value === right.value) {
      left.value = b.id;
      right.value = a.id;
    }
    a = sessions.find(s => s.id === left.value);
    b = sessions.find(s => s.id === right.value);
    root.querySelector('[data-comparison]').innerHTML = comparisonBody(C, a, b);
    root.querySelector('[role=status]').textContent = 'Comparing ' + left.selectedOptions[0].text + ' and ' + right.selectedOptions[0].text;
  };
  left.onchange = right.onchange = show;
  show();
}
