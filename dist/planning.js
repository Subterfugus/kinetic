import {exerciseById, equipmentLabels} from './data.js';
import {addDays, byDate} from './science.js';
import {TODAY, uid} from './store.js';
import {esc, icon, btn, empty, field, select, dateLabel, modal} from './ui.js';
import {programSection} from './program-view.js';
import {pendingSchedule} from './workouts.js';
import {openWeeklyReport, planSummary} from './training-report.js';
// A distinct accessible name for a button repeated on every row; the visible word starts it.
const named = (html, label) => html.replace('<button ', '<button aria-label="' + esc(label) + '" ');
const eligible = (C, e) => e.equipment.every(x => x === 'bodyweight' || C.state.profile.equipment.includes(x));
export function planView(C) {
  planC = C;
  const p = C.state.profile,
    today = TODAY(),
    start = C.ui.scheduleStart || today,
    planDays = Array.from({length: 7}, (_, i) => addDays(start, i)),
    pending = pendingSchedule(C.state),
    schedule = pending.filter(s => s.date >= today).sort(byDate);
  const status = date => {
    if (!C.state.schedule.some(s => s.date === date)) return C.state.sessions.some(s => s.date === date) ? 'Workout recorded' : '';
    if (!pending.some(s => s.date === date)) return 'Completed';
    return date < today ? 'Missed' : 'Planned';
  };
  return (
    `<div class="page-head"><div><h1>Plan</h1></div>${btn('New routine', 'routine-new', '', 'plus')}</div>${programSection(C)}${
      p.goal === 'mobility'
        ? `<section class="card accent-card"><h2>Mobility routine</h2>` +
          `<p>${p.equipment.map(x => equipmentLabels[x]).join(', ')}</p>${btn('Create a mobility routine', 'generate-plan')}</section>`
        : ''
    }<div class="grid equal">` +
    `<section class="card"><div class="card-head"><h2>Schedule</h2>` +
    `<input class="search day-selector" type="date" name="schedule-start" value="${start}" aria-label="Week starting date"></div>${planSummary(C.state, today)}${
      C.state.routines.length
        ? `<form id="schedule-form"><input type="hidden" name="start" value="${start}">${planDays
            .map(
              date =>
                `<div class="schedule-day"><div class="split-header"><h3>${dateLabel(date, {
                  weekday: 'long',
                  month: 'short',
                  day: 'numeric'
                })}</h3><small>${status(date)}</small></div>${select(
                  'day-' + date,
                  'Routine for ' + dateLabel(date, {weekday: 'long', month: 'long', day: 'numeric'}),
                  C.state.schedule.find(s => s.date === date)?.routineId || '',
                  [['', 'Rest / no scheduled workout'], ...C.state.routines.map(r => [r.id, r.name])]
                )}</div>`
            )
            .join('')}<label class="check"><input type="checkbox" name="repeat">Repeat these seven days for 4 weeks</label>` +
          `<button class="btn primary" type="submit" data-action="save-schedule">Save schedule</button></form>`
        : empty('No routines yet', 'Build a routine, then give it days here.', 'routine-new', 'New routine')
    }</section>${
      schedule.length
        ? `<section class="card rows"><div class="card-head"><h2>Upcoming</h2></div>${schedule
            .slice(0, 16)
            .map(s => {
              const n = C.state.routines.find(r => r.id === s.routineId)?.name,
                on = dateLabel(s.date, {weekday: 'short', month: 'short', day: 'numeric'});
              return `<div class="row">${icon('plan', 'row-icon')}<div><strong>${esc(n)}</strong><p>${on}</p></div><div class="row-actions">${named(
                btn('Start', 'start-scheduled:' + s.id, 'small'),
                'Start ' + (n || 'routine') + ', scheduled ' + on
              )}${named(btn('Remove', 'remove-schedule:' + s.id, 'small danger'), 'Remove ' + (n || 'routine') + ' on ' + on)}</div></div>`;
            })
            .join('')}</section>`
        : ''
    }</div>`
  );
}
const mobilityRoutine = C => ['calf-stretch', 'hip-flexor-mobility', 'thoracic-rotation'].filter(id => eligible(C, exerciseById(id)));
// The submit handler (app.js) saves every day in the range, the 4-week repeat included, so a save that would change
// or clear days already scheduled asks first. This listener runs in the capture phase, before that handler, and holds the submit
// back until Confirm; the confirmed submit is let through once (data-confirmed).
let planC = null;
function replacedDays(C, form) {
  const fd = new FormData(form),
    start = fd.get('start') || C.ui.scheduleStart || TODAY(),
    dates = Array.from({length: fd.has('repeat') ? 28 : 7}, (_, i) => addDays(start, i)),
    pick = i => fd.get('day-' + addDays(start, i % 7)) || '';
  return C.state.schedule
    .filter(x => {
      const i = dates.indexOf(x.date);
      return i >= 0 && pick(i) !== x.routineId;
    })
    .sort(byDate);
}
if (typeof document !== 'undefined')
  document.addEventListener(
    'submit',
    e => {
      const form = e.target,
        C = planC;
      if (form?.id !== 'schedule-form' || !C?.state) return;
      if (form.dataset.confirmed) {
        delete form.dataset.confirmed;
        return;
      }
      const list = replacedDays(C, form);
      if (!list.length) return;
      e.preventDefault();
      e.stopPropagation();
      const name = id => C.state.routines.find(r => r.id === id)?.name || 'A removed routine',
        shown =
          list
            .slice(0, 4)
            .map(x => name(x.routineId) + ' on ' + dateLabel(x.date, {weekday: 'short', month: 'short', day: 'numeric'}))
            .join(', ') + (list.length > 4 ? ' and ' + (list.length - 4) + ' more' : '');
      C.confirm(
        list.length === 1 ? 'Replace a scheduled day?' : 'Replace ' + list.length + ' scheduled days?',
        'Saving changes or clears ' + shown + '.',
        async () => {
          if (form.isConnected) {
            form.dataset.confirmed = '1';
            form.requestSubmit();
          }
        }
      );
    },
    true
  );
export async function planAction(a, id, C) {
  if (a === 'weekly-report') {
    openWeeklyReport(C);
    return true;
  }
  if (a === 'generate-plan') {
    const ids = mobilityRoutine(C);
    if (!ids.length) throw Error('None of these stretches match your equipment in Settings.');
    modal(
      'Mobility routine',
      `${ids.map(id => `<div class="row"><strong>${esc(exerciseById(id).name)}</strong><span>30 seconds</span></div>`).join('')}${field(
        'name',
        'Routine name',
        'Mobility essentials',
        'text',
        'required maxlength="100"'
      )}`,
      async fd => {
        C.state.routines.push({
          id: uid(),
          name: fd.get('name').trim(),
          restSeconds: 120,
          exercises: ids.map(id => ({exerciseId: id, sets: 1, reps: 0, duration: 30}))
        });
        await C.save('Routine added to Training');
      }
    );
    return true;
  }
  if (a === 'remove-schedule') {
    C.state.schedule = C.state.schedule.filter(s => s.id !== id);
    await C.save('');
    return true;
  }
  return false;
}
