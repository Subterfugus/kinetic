import {test, expect, openApp, go, sampleJournal, storedJournal} from './fixtures.js';

const workout = (id, day, kg, reps, effort) => {
  const s = sampleJournal().sessions[0];
  s.exercises[0].sets = [{...s.exercises[0].sets[0], load: kg, reps, rir: null, ...effort}];
  return {...s, id, name: 'Bench workout', date: '2026-12-' + day, durationMinutes: day === 16 ? 40 : 30};
};
const journal = () => ({
  routines: [{id: 'r', name: 'Push day', restSeconds: 90, exercises: [{exerciseId: 'bench-press', sets: 3, reps: 8}]}],
  schedule: [14, 16, 19].map(day => ({id: 'sc' + day, routineId: 'r', date: '2026-12-' + day})),
  sessions: [
    workout('x', 10, 55, 8, {rir: 2}),
    workout('a', 14, 60, 8, {rir: 2}),
    {...workout('b', 16, 65, 6, {rpe: 8}), scheduleId: 'sc16', name: 'Chest and arms'}
  ],
  wellbeing: [{id: 'check', date: '2026-12-15', sleep: 7.5, energy: 4}]
});

test.beforeEach(async ({page}) => {
  await page.clock.setFixedTime(new Date('2026-12-18T12:00:00'));
});

test('Plan and Progress show weekly adherence, records, muscle coverage and recovery by calendar week', async ({page}) => {
  await openApp(page, {journal: journal(), hash: '#plan'});
  await expect(page.locator('#main .report-plan')).toContainText('33%');
  const report = page.getByRole('button', {name: 'Weekly report'}),
    dialog = page.locator('#modal');
  await report.click();
  await expect(dialog.locator('.report-plan')).toContainText('1 of 3 planned workouts completed · 1 missed · 1 remaining');
  await dialog.locator('.report-schedule summary').click();
  await expect(dialog.locator('.report-schedule strong')).toHaveCount(3);
  await expect(dialog.locator('.report-schedule div span:last-child')).toHaveText(['Missed', 'Completed', 'Planned']);
  await expect(dialog).toContainText('55 kg × 8');
  await expect(dialog).toContainText('65 kg × 6');
  await expect(dialog).toContainText('heaviest weight');
  await expect(dialog).toContainText('7.5 h');
  await expect(dialog).toContainText('Chest');
  await expect(dialog.getByRole('button', {name: 'Next week'})).toBeDisabled();
  await dialog.getByRole('button', {name: 'Previous week'}).click();
  await expect(dialog.locator('.report-plan')).toContainText('No workouts scheduled');
  await expect(dialog).not.toContainText('65 kg');
  await dialog.getByRole('button', {name: 'Next week'}).click();
  await expect(dialog).toContainText('65 kg');
  await page.keyboard.press('Escape');
  await expect(report).toBeFocused();
  await go(page, 'progress');
  await report.click();
  await dialog.getByLabel('Choose a day in the week').fill('2026-12-09');
  await expect(dialog.locator('.report-dates')).toContainText('Dec 7');
  await expect(dialog).not.toContainText('7.5 h');
});

test('History and Progress compare two different sessions side by side, read-only and in display units', async ({page}) => {
  await openApp(page, {journal: {...journal(), profile: {units: 'imperial'}}, hash: '#training'});
  const before = await storedJournal(page);
  const compare = page.getByRole('button', {name: 'Compare workouts'}),
    dialog = page.locator('#modal');
  await compare.click();
  const a = dialog.getByLabel('Workout A', {exact: true}),
    b = dialog.getByLabel('Workout B', {exact: true});
  await expect(a).toHaveValue('a');
  await expect(b).toHaveValue('b');
  await expect(dialog).toContainText('30 min');
  await expect(dialog).toContainText('40 min');
  await expect(dialog).toContainText('132.28 lb × 8');
  await expect(dialog).toContainText('2 reps left');
  await expect(dialog).toContainText('RPE 8');
  await a.selectOption('b');
  await expect(b).toHaveValue('a');
  await b.selectOption('x');
  await expect(dialog).toContainText('121.25 lb × 8');
  await expect(dialog).not.toContainText('132.28 lb');
  await dialog.getByRole('button', {name: 'Done'}).click();
  await go(page, 'progress');
  await compare.click();
  await expect(dialog).toContainText('Chest and arms');
  expect(await storedJournal(page)).toEqual(before);
});

test('long names and enlarged text fit the report and comparison on a narrow phone', async ({page}) => {
  await page.setViewportSize({width: 360, height: 740});
  const data = journal();
  data.sessions.forEach(s => {
    s.name = 'A'.repeat(100);
  });
  await openApp(page, {journal: data, hash: '#progress'});
  await page.addStyleTag({content: ':root{font-size:32px!important}'});
  for (const name of ['Weekly report', 'Compare workouts']) {
    await page.getByRole('button', {name}).click();
    const dialog = page.locator('#modal');
    await expect(dialog.getByRole('heading', {name, exact: true})).toBeVisible();
    expect(await dialog.evaluate(d => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');
  }
});
