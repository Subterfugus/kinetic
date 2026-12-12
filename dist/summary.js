// The summary shown after finishing a workout (and from any past workout): time, sets, weight lifted, the muscles worked,
// how it compares with the last time you did the same workout, and every personal record it set. "Save image" draws a
// shareable card on the device (share.js). Nothing here is saved to the journal.
import {exerciseById} from './data.js';
import {workSets} from './science.js';
import {sessionVolume, sessionSets} from './progress.js';
import {sessionRecords, describeRecord} from './records.js';
import {muscleLoad, figure, groupChips, topGroups} from './figure.js';
import {esc, icon, btn, num, dateLabel, modal, toast} from './ui.js';
import {CARD, xml, fit, figureMarkup, shareImage} from './share.js';

// The previous time this workout was done: the same program session, or else a workout with the same name.
export function previousOf(sessions, session) {
  const same = s =>
    session.program?.templateId
      ? s.program?.templateId === session.program.templateId && s.program?.day === session.program.day
      : (s.name || '').trim().toLowerCase() === (session.name || '').trim().toLowerCase();
  return (
    sessions
      .filter(
        s =>
          s.id !== session.id &&
          (s.date < session.date || (s.date === session.date && (s.startedAt || 0) < (session.startedAt || 0))) &&
          same(s)
      )
      .sort((a, b) => a.date.localeCompare(b.date) || (a.startedAt || 0) - (b.startedAt || 0))
      .at(-1) || null
  );
}

// Best set of each exercise, for the card and the list: heaviest load (then most reps), or longest time for timed moves.
function bestSets(session) {
  return session.exercises
    .map(item => {
      const e = exerciseById(item.exerciseId),
        sets = workSets(item);
      if (!e || !sets.length) return null;
      const best =
        e.tracking === 'reps-load'
          ? [...sets].sort((a, b) => (b.load || 0) - (a.load || 0) || b.reps - a.reps)[0]
          : [...sets].sort((a, b) => (b.duration || 0) - (a.duration || 0) || (b.distance || 0) - (a.distance || 0))[0];
      return {exerciseId: e.id, name: e.name, sets: sets.length, best, tracking: e.tracking};
    })
    .filter(Boolean);
}

// Totals are only compared when both workouts did the same exercises; otherwise a skipped exercise reads as a drop.
const ids = s => [...new Set(s.exercises.filter(e => workSets(e).length).map(e => e.exerciseId))].sort().join('|');
const same = (a, b) => ids(a) === ids(b);

export function workoutSummary(sessions, session) {
  const load = muscleLoad(session.exercises.map(i => ({exerciseId: i.exerciseId, sets: workSets(i).length}))),
    prev = previousOf(sessions, session);
  const volume = sessionVolume(session),
    sets = sessionSets(session),
    totalSets = session.exercises.reduce((a, i) => a + workSets(i).length, 0);
  const firstEver = !sessions.some(
    s => s.id !== session.id && (s.date < session.date || (s.date === session.date && (s.startedAt || 0) < (session.startedAt || 0)))
  );
  return {
    id: session.id,
    name: session.name,
    date: session.date,
    minutes: session.durationMinutes || null,
    exercises: bestSets(session),
    sets: totalSets,
    hardSets: sets,
    volume,
    load,
    muscles: topGroups(load, 3),
    records: sessionRecords(sessions, session),
    firstEver,
    previous: prev ? {date: prev.date, volume: sessionVolume(prev), sets: sessionSets(prev), sameExercises: same(prev, session)} : null
  };
}

const setText = (x, C) =>
  x.tracking === 'reps-load'
    ? (x.best.load > 0 ? num(C.displayLoad(x.best.load), 1) + ' ' + C.loadUnit() + ' × ' : '') + num(x.best.reps) + ' reps'
    : [
        x.best.load > 0 ? num(C.displayLoad(x.best.load), 1) + ' ' + C.loadUnit() : '',
        x.best.duration ? num(x.best.duration) + ' s' : '',
        x.best.distance ? num(x.best.distance) + ' m' : ''
      ]
        .filter(Boolean)
        .join(' · ');
const pct = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

// One line comparing with last time, or '' when there is nothing comparable.
export function comparisonLine(s, C) {
  const p = s.previous;
  if (!p || !p.sameExercises) return '';
  const v = pct(s.volume, p.volume),
    since = dateLabel(p.date);
  if (s.volume > 0 && p.volume > 0)
    return `${v > 0 ? '+' : ''}${v}% weight lifted vs ${since} (${num(C.displayLoad(p.volume))} → ${num(C.displayLoad(s.volume))} ${C.loadUnit()})`;
  return p.sets ? `${s.hardSets} sets vs ${p.sets} on ${since}` : '';
}

function recordList(s, C) {
  if (!s.records.length) return s.firstEver ? '<p class="note-box">Your first workout. These are the numbers to beat next time.</p>' : '';
  return `<div class="summary-records"><h3>${icon('trophy')}${
    s.records.length === 1 ? '1 exercise set a record' : s.records.length + ' exercises set records'
  }</h3><ul>${s.records
    .map(r => `<li><strong>${esc(r.name)}</strong>${r.kinds.map(k => `<span>${esc(describeRecord(k, C))}</span>`).join('')}</li>`)
    .join('')}</ul></div>`;
}

function summaryBody(C, s) {
  const time = s.minutes ? (s.minutes >= 60 ? Math.floor(s.minutes / 60) + ' h ' + (s.minutes % 60) + ' min' : s.minutes + ' min') : '—',
    cmp = comparisonLine(s, C);
  return (
    `<div class="summary-hero"><div class="eyebrow">${dateLabel(s.date, {
      weekday: 'long',
      month: 'long',
      day: 'numeric'
    })}</div><h3>${esc(s.name)}</h3></div>
<div class="summary-stats"><div><strong>${time}</strong><small>time</small></div><div><strong>${num(s.sets)}</strong>` +
    `<small>${s.sets === 1 ? 'set' : 'sets'}</small></div><div>` +
    `<strong>${s.volume > 0 ? num(C.displayLoad(s.volume)) : '—'}</strong>` +
    `<small>${s.volume > 0 ? C.loadUnit() + ' lifted' : 'weight lifted'}</small></div><div><strong>${s.records.length}</strong>` +
    `<small>${s.records.length === 1 ? 'record' : 'records'}</small></div></div>
${recordList(s, C)}${cmp ? `<p class="summary-compare">${esc(cmp)}</p>` : ''}${
      Object.keys(s.load).length
        ? `<div class="summary-figure">${figure(s.load, {size: 'small'})}${groupChips(s.load, {limit: 4})}</div>`
        : ''
    }
<ul class="summary-sets">${s.exercises
      .map(
        x => `<li><span>${esc(x.name)}</span><small>${x.sets === 1 ? '1 set' : x.sets + ' sets'} · best ${esc(setText(x, C))}</small></li>`
      )
      .join('')}</ul>`
  );
}

// Opens the summary for a finished workout. `fresh` is true straight after finishing it.
export function showSummary(C, id, fresh = false) {
  const session = C.state.sessions.find(s => s.id === id);
  if (!session) return;
  const s = workoutSummary(C.state.sessions, session);
  const d = modal(
    fresh ? (s.records.length ? 'New records' : 'Workout complete') : 'Workout summary',
    summaryBody(C, s) +
      `<div class="button-group summary-actions">${btn(
        'Save image',
        'summary-share:' + id,
        'primary',
        'download'
      )}${fresh ? '' : btn('Set details', 'session:' + id)}${
        C.askCoach?.(
          `Review my workout “${session.name || 'Workout'}” on ${session.date}: what went well, and what should I change next time?`
        ) || ''
      }</div>`,
    () => {}
  );
  d.querySelector('.modal-footer [type=submit]').remove();
  d.querySelector('.modal-footer [data-close]').textContent = 'Done';
  d.classList.add('summary-dialog');
  if (fresh && s.records.length)
    try {
      navigator.vibrate?.([60, 40, 60, 40, 120]);
    } catch {
      /* Optional. */
    }
}

// 1080 × 1350 card: name and date, the muscle figures, four numbers, records and the best set of each exercise.
export function summaryCardSVG(s, C, figures = '') {
  const {ACCENT, INK, PAPER, MUTED, FAINT, TILE, FONT} = CARD,
    W = 1080,
    H = 1350,
    L = C.loadUnit();
  const time = s.minutes ? (s.minutes >= 60 ? Math.floor(s.minutes / 60) + 'h ' + (s.minutes % 60) + 'm' : s.minutes + ' min') : null;
  const tiles = [
    time && {v: time, l: 'time'},
    {v: num(s.sets), l: s.sets === 1 ? 'set' : 'sets'},
    s.volume > 0 && {v: num(C.displayLoad(s.volume)) + ' ' + L, l: 'lifted'},
    {v: String(s.records.length), l: s.records.length === 1 ? 'record' : 'records'}
  ]
    .filter(Boolean)
    .slice(0, 4);
  const tile = (t, i) => {
    const x = 72 + i * (936 / tiles.length),
      w = 936 / tiles.length - 20,
      fs = fit(t.v, 56, w - 40);
    return (
      `<rect x="${x}" y="560" width="${w}" height="140" rx="22" fill="${TILE}"/>` +
      `<text x="${x + 26}" y="${620 + fs * 0.3}" font-size="${fs}" font-weight="800" fill="${PAPER}">${xml(t.v)}</text>` +
      `<text x="${x + 26}" y="672" font-size="26" fill="${MUTED}">${xml(t.l)}</text>`
    );
  };
  const recs = s.records
    .slice(0, 3)
    .map((r, i) => {
      const k = r.kinds[0],
        y = 790 + i * 96,
        d = describeRecord(k, C);
      return (
        `<rect x="72" y="${y - 30}" width="64" height="38" rx="10" fill="${ACCENT}"/>` +
        `<text x="104" y="${y - 2}" font-size="24" font-weight="800" fill="${INK}" text-anchor="middle">PR</text>` +
        `<text x="156" y="${y}" font-size="${fit(r.name, 34, 850)}" font-weight="700" fill="${PAPER}">${xml(r.name)}</text>` +
        `<text x="156" y="${y + 40}" font-size="${fit(d, 28, 850)}" fill="${MUTED}">${xml(d)}</text>`
      );
    })
    .join('');
  const listTop = s.records.length ? 790 + Math.min(3, s.records.length) * 96 + 30 : 790,
    room = Math.max(0, Math.floor((H - 140 - listTop) / 54));
  const list = s.exercises
    .slice(0, room)
    .map((x, i) => {
      const y = listTop + i * 54;
      return (
        `<text x="72" y="${y}" font-size="${fit(x.name, 32, 560)}" fill="${PAPER}">${xml(x.name)}</text>` +
        `<text x="${W - 72}" y="${y}" font-size="28" text-anchor="end" fill="${MUTED}">${xml(
          (x.sets === 1 ? '1 set' : x.sets + ' sets') + ' · best ' + setText(x, C)
        )}</text>`
      );
    })
    .join('');
  const more =
    s.exercises.length > room && room
      ? `<text x="72" y="${listTop + room * 54}" font-size="26" fill="${FAINT}">+ ${s.exercises.length - room} more</text>`
      : '';
  const top = s.muscles.map(m => m.name).join(' · ');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">` +
    `<rect width="${W}" height="${H}" fill="${INK}"/>` +
    `<circle cx="1000" cy="90" r="280" fill="${ACCENT}" opacity=".14"/>
<text x="72" y="120" font-size="32" font-weight="700" fill="${ACCENT}" letter-spacing="2">${
      s.records.length ? 'KINETIC · NEW RECORDS' : 'KINETIC · WORKOUT'
    }</text>
<text x="72" y="215" font-size="${fit(s.name, 84, 560)}" font-weight="900" fill="${PAPER}">${xml(s.name)}</text>
<text x="72" y="275" font-size="32" fill="${MUTED}">${xml(
      new Date(s.date + 'T12:00:00').toLocaleDateString(undefined, {weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'})
    )}</text>
${
  top
    ? `<text x="72" y="360" font-size="26" fill="${FAINT}">Muscles worked</text>` +
      `<text x="72" y="408" font-size="${fit(top, 36, 560)}" font-weight="700" fill="${PAPER}">${xml(top)}</text>`
    : ''
}
${figures ? `<g transform="translate(700 150)">${figures}</g>` : ''}${tiles.map(tile).join('')}${recs}${list}${more}
<text x="72" y="${H - 56}" font-size="26" fill="${FAINT}">Logged offline in Kinetic</text></svg>`
  );
}

export function summaryAction(a, id, C) {
  if (a === 'summary') {
    showSummary(C, id);
    return true;
  }
  if (a !== 'summary-share') return false;
  const session = C.state.sessions.find(s => s.id === id);
  if (!session) return true;
  const s = workoutSummary(C.state.sessions, session);
  const figures = (() => {
    try {
      return figureMarkup(s.load, {width: 150, gap: 6});
    } catch {
      return '';
    }
  })();
  shareImage(summaryCardSVG(s, C, figures), 'kinetic-workout-' + s.date, s.name).catch(err =>
    toast('The image could not be saved. ' + err.message)
  );
  return true;
}
