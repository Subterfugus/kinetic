import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../dist/store.js';
import {monday, scheduleWeek, weeklyReport, compareSessions} from '../dist/training-report.js';

const today = '2026-12-18';
const set = (load, reps, extra = {}) => ({done: true, warmup: false, load, reps, ...extra});
const bench = (...sets) => ({exerciseId: 'bench-press', sets});
const workout = (id, date, ...exercises) => ({id, name: 'Bench day', date, exercises});
const occurrence = (id, date) => ({id, date, routineId: 'bench'});

test('schedule credit follows the occurrence across weeks and titles, never an unrelated session or draft', () => {
  const state = initialState();
  state.schedule = [
    occurrence('today', today),
    occurrence('next', '2026-12-21'),
    occurrence('first', '2026-12-14'),
    occurrence('missed', '2026-12-15'),
    occurrence('upcoming', '2026-12-20'),
    occurrence('prior', '2026-12-13')
  ];
  state.sessions = [
    {...workout('a', '2026-12-13'), name: 'Early workout', scheduleId: 'first'},
    workout('b', '2026-12-15'),
    {...workout('c', '2026-12-14'), scheduleId: 'first'}
  ];
  state.draft = {scheduleId: 'missed'};
  const w = scheduleWeek(state, today, today);
  assert.deepEqual(
    w.rows.map(r => [r.id, r.status]),
    [
      ['first', 'Completed'],
      ['missed', 'Missed'],
      ['today', 'Planned'],
      ['upcoming', 'Planned']
    ]
  );
  assert.deepEqual([w.planned, w.completed, w.missed, w.remaining, w.percent], [4, 1, 1, 2, 25]);
  assert.equal(scheduleWeek(initialState(), today, today).percent, null);
  assert.equal(monday('2027-01-03'), '2026-12-28');
});

test('the weekly report counts actual training days, past records, assisting muscles and only recorded check-ins', () => {
  const s = initialState();
  s.sessions = [
    workout('first', '2026-12-12', bench(set(70, 10))),
    workout('latest', '2026-12-14', bench(set(75, 5), set(60, 12), set(100, 1, {warmup: true}))),
    workout('extra', '2026-12-14', {exerciseId: 'plank', sets: [set(null, 0, {duration: 45})]}),
    workout('future', '2026-12-19', bench(set(120, 10)))
  ];
  s.wellbeing = [
    {date: '2026-12-14', sleep: 7, energy: 3},
    {date: '2026-12-15', sleep: 8, energy: null, steps: 0},
    {date: '2026-12-19', sleep: 10}
  ];
  const r = weeklyReport(s, today, today);
  assert.deepEqual([r.sessions.length, r.weeks[0].days, r.weeks[1].days, r.sets], [2, 1, 1, 3]);
  assert.deepEqual([r.progression[0].before.load, r.progression[0].now.load, r.progression[0].now.reps], [70, 75, 5]);
  assert.equal(r.records[0].kinds[0].previous, 70);
  assert.equal(r.coverage.find(g => g.name === 'Chest').sets, 2);
  assert.equal(r.coverage.find(g => g.name === 'Triceps').sets, 1);
  assert.deepEqual(
    r.recovery.map(x => [x.key, x.average, x.days]),
    [
      ['sleep', 7.5, 2],
      ['energy', 3, 1],
      ['steps', 0, 1]
    ]
  );
  assert.deepEqual(weeklyReport(s, '2026-12-10', today).records, []);
});

test('comparison aligns repeated exercises and keeps effort while dropping unfinished sets and warm-ups', () => {
  const a = workout('a', today, bench(set(50, 6, {rir: 2}), set(20, 8, {warmup: true})), bench(set(55, 5, {rpe: 8})));
  const b = workout('b', today, {exerciseId: 'plank', sets: [set(null, 0, {duration: 50})]}, bench(set(70, 4), set(75, 4, {done: false})));
  const [weighted, timed] = compareSessions(a, b);
  assert.equal(weighted.id, 'bench-press');
  assert.deepEqual(
    weighted.a.map(s => s.load),
    [50, 55]
  );
  assert.equal(weighted.a[0].rir, 2);
  assert.equal(weighted.a[1].rpe, 8);
  assert.equal(weighted.b.length, 1);
  assert.equal(timed.a.length, 0);
  assert.equal(timed.b[0].duration, 50);
});

test('less assistance and longer timed sets win their separate comparisons', () => {
  const state = initialState();
  state.sessions = [
    workout(
      'a',
      today,
      {exerciseId: 'assisted-pull-up-machine', sets: [set(40, 5), set(20, 3)]},
      {exerciseId: 'plank', sets: [set(null, 0, {duration: 60}), set(null, 0, {duration: 45})]}
    )
  ];
  const [help, hold] = weeklyReport(state, today, today).progression;
  assert.equal(help.now.load, 20);
  assert.equal(hold.now.duration, 60);
});
