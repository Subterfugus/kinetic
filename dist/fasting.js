// Eating window / fasting timer (opt-in, Settings → What to track). Pure rules, no DOM: daily-view.js draws it.
// A fast is {id, date, start, end, target, note}: start and end are absolute times in ms (end is null while it runs), so a running
// fast survives reloads, and durations are real elapsed time across midnight and daylight-saving changes. `date` is the local
// date it started; a fast counts towards the day it ended. `target` is the planned fast in hours. Item 51 in scientific-methodology.md.
import {addDays} from './science.js';

export const FAST_PRESETS = [
    [12, '12:12'],
    [14, '14:10'],
    [16, '16:8']
  ],
  FAST_TARGET_RANGE = [1, 72],
  FAST_MAX_HOURS = 168,
  HOUR = 3600000;
export const presetLabel = h => FAST_PRESETS.find(p => p[0] === h)?.[1] || Math.round(h * 10) / 10 + ' h';
// Local calendar date and datetime-local text for a time in ms, from the device clock's own time zone.
const pad = n => String(n).padStart(2, '0');
export const localDate = ms => {
  const d = new Date(ms);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
};
export const toLocalInput = ms => {
  const d = new Date(ms);
  return localDate(ms) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
};
// "2026-03-29T02:30" read as local time. A time that does not exist (skipped by a daylight-saving change) resolves as the browser does.
export function fromLocalInput(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(v || ''));
  if (!m) return null;
  const t = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime();
  return Number.isFinite(t) ? t : null;
}
export const activeFast = state => (state.fasting || []).find(f => f.end === null || f.end === undefined) || null;
export const fastHours = (f, now = Date.now()) => Math.max(0, ((f.end ?? now) - f.start) / HOUR);
export const fastDone = f => f.end != null && f.end - f.start >= f.target * HOUR;
export const byStart = state => [...(state.fasting || [])].sort((a, b) => b.start - a.start);
// Days in a row, ending today or yesterday, on which a fast that reached its target ended. A day without one ends the streak only once it is over.
export function fastStreak(state, today) {
  const days = new Set((state.fasting || []).filter(fastDone).map(f => localDate(f.end)));
  let d = days.has(today) ? today : addDays(today, -1),
    current = 0;
  while (days.has(d)) {
    current++;
    d = addDays(d, -1);
  }
  let best = 0,
    run = 0,
    prev = null;
  for (const day of [...days].sort()) {
    run = prev && addDays(prev, 1) === day ? run + 1 : 1;
    best = Math.max(best, run);
    prev = day;
  }
  return {current, best, today: days.has(today)};
}
// Finished fasts that ended in the `days` days up to today: how many, average length, how many reached their target.
export function fastStats(state, today, days = 28) {
  const from = addDays(today, -days + 1),
    list = (state.fasting || []).filter(f => f.end != null && localDate(f.end) >= from && localDate(f.end) <= today);
  return {
    count: list.length,
    average: list.length ? list.reduce((a, f) => a + fastHours(f), 0) / list.length : null,
    done: list.filter(fastDone).length
  };
}
// Hours of each finished fast by the day it ended (the longest that day), for the history chart.
export function fastSeries(state, end, days = 30) {
  const from = addDays(end, -days + 1),
    m = new Map();
  for (const f of state.fasting || []) {
    if (f.end == null) continue;
    const d = localDate(f.end);
    if (d < from || d > end) continue;
    m.set(d, Math.max(m.get(d) || 0, fastHours(f)));
  }
  return [...m].sort(([a], [b]) => a.localeCompare(b)).map(([date, h]) => ({date, value: Math.round(h * 10) / 10}));
}
// Field rules, shared by validation.js (on load, restore and save) and the dialogs.
export function validateFast(f) {
  const t = v => typeof v === 'number' && Number.isFinite(v);
  if (!t(f.start) || f.start < 0 || f.start > 8.64e15) throw Error('Invalid fast start time.');
  if (f.end !== null && f.end !== undefined && (!t(f.end) || f.end <= f.start)) throw Error('A fast must end after it starts.');
  if (f.end != null && f.end - f.start > FAST_MAX_HOURS * HOUR) throw Error('A fast can be at most ' + FAST_MAX_HOURS + ' hours long.');
  if (!t(f.target) || f.target < FAST_TARGET_RANGE[0] || f.target > FAST_TARGET_RANGE[1])
    throw Error('The fasting target must be between ' + FAST_TARGET_RANGE[0] + ' and ' + FAST_TARGET_RANGE[1] + ' hours.');
  if (f.note !== undefined && f.note !== null && (typeof f.note !== 'string' || f.note.length > 300))
    throw Error('Fast note is invalid or too long.');
}
export function validateFasting(list) {
  if (list.filter(f => f.end === null || f.end === undefined).length > 1) throw Error('Only one fast can be running at a time.');
}
export function validateFastProfile(p) {
  if (typeof p.trackFasting !== 'boolean') throw Error('Invalid fasting tracking preference.');
  const h = p.fastTarget;
  if (typeof h !== 'number' || !Number.isFinite(h) || h < FAST_TARGET_RANGE[0] || h > FAST_TARGET_RANGE[1])
    throw Error('The fasting target must be between ' + FAST_TARGET_RANGE[0] + ' and ' + FAST_TARGET_RANGE[1] + ' hours.');
}
// Checks an added or edited fast against the clock and the other fasts: nothing in the future, no overlaps, one running at most.
export function checkFast(state, f, now = Date.now()) {
  validateFast(f);
  const slack = 60000;
  if (f.start > now + slack) throw Error('The start can’t be in the future.');
  if (f.end != null && f.end > now + slack) throw Error('The end can’t be in the future.');
  if (f.end == null && now - f.start > FAST_MAX_HOURS * HOUR)
    throw Error('A running fast can have started at most ' + FAST_MAX_HOURS + ' hours ago.');
  const others = (state.fasting || []).filter(x => x.id !== f.id);
  if (f.end == null && others.some(x => x.end == null)) throw Error('Another fast is already running. End it first.');
  const end = f.end ?? now;
  const clash = others.find(x => f.start < (x.end ?? now) && x.start < end);
  if (clash) throw Error('This overlaps another fast. Change the times, or edit that fast.');
  return f;
}
export function saveFast(state, f, now = Date.now()) {
  const rec = {
    id: f.id || crypto.randomUUID(),
    date: localDate(f.start),
    start: f.start,
    end: f.end ?? null,
    target: f.target,
    note: (f.note || '').trim()
  };
  checkFast(state, rec, now);
  state.fasting = (state.fasting || []).some(x => x.id === rec.id)
    ? state.fasting.map(x => (x.id === rec.id ? rec : x))
    : [...(state.fasting || []), rec];
  return rec;
}
export const startFast = (state, target, start = Date.now(), now = Date.now()) => saveFast(state, {start, end: null, target}, now);
// Ending a fast within a minute of starting it is taken as a mis-tap: the fast is removed. Returns the ended fast, or null.
export function endFast(state, now = Date.now()) {
  const f = activeFast(state);
  if (!f) throw Error('No fast is running.');
  if (now - f.start < 60000) {
    state.fasting = state.fasting.filter(x => x.id !== f.id);
    return null;
  }
  const done = {...f, end: Math.max(now, f.start + 1)};
  validateFast(done);
  state.fasting = state.fasting.map(x => (x.id === f.id ? done : x));
  return done;
}
// Readable CSV rows: local start and end times, hours to one decimal.
const stamp = ms => (ms == null ? '' : toLocalInput(ms).replace('T', ' '));
export const fastingCSV = state => [
  ['started', 'ended', 'hours', 'target_h', 'reached_target', 'note'],
  ...[...(state.fasting || [])]
    .sort((a, b) => a.start - b.start)
    .map(f => [
      stamp(f.start),
      stamp(f.end),
      f.end == null ? '' : Math.round(fastHours(f) * 10) / 10,
      f.target,
      f.end == null ? '' : fastDone(f),
      f.note || ''
    ])
];
// For the coach's journal digest. A running fast's length is rounded to the hour, so the digest changes at most once an hour.
export function fastingContext(state, today, now = Date.now(), quote = JSON.stringify) {
  const p = state.profile,
    list = state.fasting || [];
  if (!list.length && !p.trackFasting) return '';
  const out = [],
    h1 = h => Math.round(h * 10) / 10;
  out.push(
    `Eating-window (fasting) timer is ${p.trackFasting ? 'on' : 'off'}. Chosen fast: ${presetLabel(p.fastTarget)} (${p.fastTarget} h fasting).`
  );
  const a = activeFast(state);
  if (a)
    out.push(`Fast running since ${stamp(a.start)} local time, about ${Math.round(fastHours(a, now))} h so far, target ${a.target} h.`);
  if (!list.some(f => f.end != null)) {
    out.push('No finished fasts logged.');
    return out.join('\n');
  }
  const s28 = fastStats(state, today, 28),
    st = fastStreak(state, today);
  out.push(
    `Last 28 days: ${s28.count} fasts finished${
      s28.average != null ? ', average ' + h1(s28.average) + ' h' : ''
    }, ${s28.done} reached their target. Streak of days with a fast that reached its target: ${st.current} (best ${st.best}).`
  );
  out.push(
    `Recent fasts (start to end, local time; hours; target):\n${byStart(state)
      .filter(f => f.end != null)
      .slice(0, 10)
      .reverse()
      .map(
        f =>
          `${stamp(f.start)} to ${stamp(f.end)}: ${h1(fastHours(f))} h, target ${f.target} h${fastDone(f) ? '' : ' (ended early)'}${f.note ? ', note ' + quote(f.note) : ''}`
      )
      .join('\n')}`
  );
  return out.join('\n');
}
