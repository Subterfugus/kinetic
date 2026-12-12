// Year in review: a story-style recap of one calendar year of the journal, opened from Today (December and January)
// or from Progress (any time, as "so far"). yearRecap() is pure and only reads records; nothing here is saved.
// Every slide is built from logged records and skipped when its data is missing.
import {exerciseById} from './data.js';
import {dayNumber, smoothWeight, workSets, e1rm, resistanceMetricsEligible} from './science.js';
import {sessionVolume, sessionSets} from './progress.js';
import {muscleLoad, figure, topGroups} from './figure.js';
import {TODAY} from './store.js';
import {esc, num, btn, icon, toast} from './ui.js';
import {CARD, xml, fit, figureMarkup, shareImage} from './share.js';
import {recordTimeline} from './records.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
// Monday-first weekday (0 = Monday) and the day number of that week's Monday.
const weekday = d => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7;
const monday = d => Math.floor(dayNumber(d)) - weekday(d);
const byDate = (a, b) => a.date.localeCompare(b.date) || (a.startedAt || 0) - (b.startedAt || 0);

// Reference masses for the "you lifted…" comparison, heaviest first. Each is a round, typical figure and the slide says which one it used.
const COMPARISONS = [
  {min: 200000, kg: 41000, one: 'Boeing 737', many: 'Boeing 737s', note: 'an empty Boeing 737-800 at about 41,000 kg'},
  {min: 15000, kg: 1500, one: 'car', many: 'cars', note: 'a typical car at about 1,500 kg'},
  {min: 1200, kg: 400, one: 'grand piano', many: 'grand pianos', note: 'a grand piano at about 400 kg'}
];
export function comparison(kg) {
  const c = COMPARISONS.find(c => kg >= c.min);
  return c ? {...c, count: kg / c.kg} : null;
}

// Longest run of consecutive Monday-start weeks that each hold at least one workout.
export function longestWeekStreak(dates) {
  const weeks = [...new Set(dates.map(monday))].sort((a, b) => a - b);
  let best = null,
    start = 0;
  for (let i = 0; i < weeks.length; i++) {
    if (i && weeks[i] - weeks[i - 1] !== 7) start = i;
    const len = i - start + 1;
    if (!best || len > best.weeks) best = {weeks: len, from: weeks[start], to: weeks[i]};
  }
  const iso = n => new Date(n * 86400000).toISOString().slice(0, 10);
  return best ? {weeks: best.weeks, from: iso(best.from), to: iso(best.to + 6)} : null;
}

// Best set of one exercise in one session: heaviest completed working load, and best estimated max where estimates are meaningful.
function sessionBest(items) {
  const sets = items.flatMap(workSets).filter(s => s.load > 0 && s.reps > 0);
  if (!sets.length) return null;
  const id = items[0].exerciseId,
    estimates = resistanceMetricsEligible(id) ? sets.map(s => e1rm(s.load, s.reps, s.rir)).filter(x => x !== null) : [];
  return {load: Math.max(...sets.map(s => s.load)), max: estimates.length ? Math.max(...estimates) : null};
}

// Personal records (records.js): workouts where an exercise beat its heaviest weight, best estimated max, most reps at a weight
// or longest time. Earlier years count as history; the first time an exercise is ever logged is a starting point. One per exercise per workout.
export const yearRecords = (sessions, year) => recordTimeline(sessions).filter(r => r.date.startsWith(year + '-'));

export function yearRecap(state, year) {
  const y = String(year),
    inYear = d => typeof d === 'string' && d.startsWith(y + '-'),
    sessions = state.sessions.filter(s => inYear(s.date)).sort(byDate);
  const days = [...new Set(sessions.map(s => s.date))];
  const timed = sessions.filter(s => s.durationMinutes > 0),
    minutes = timed.reduce((a, s) => a + s.durationMinutes, 0);
  const volume = sessions.reduce((a, s) => a + sessionVolume(s), 0),
    hardSets = sessions.reduce((a, s) => a + sessionSets(s), 0);
  // Muscles: working sets of strength exercises, a full set for each main group and half for assisting groups.
  const load = muscleLoad(sessions.flatMap(s => s.exercises.map(e => ({exerciseId: e.exerciseId, sets: workSets(e).length})))),
    muscles = topGroups(load, 20);
  // Favourite exercise: most working sets of a strength exercise.
  const count = {};
  for (const s of sessions)
    for (const e of s.exercises) {
      if (exerciseById(e.exerciseId)?.category !== 'strength') continue;
      const n = workSets(e).length;
      if (!n) continue;
      const c = count[e.exerciseId] || (count[e.exerciseId] = {sets: 0, sessions: new Set()});
      c.sets += n;
      c.sessions.add(s.id);
    }
  const favId = Object.keys(count).sort((a, b) => count[b].sets - count[a].sets || count[b].sessions.size - count[a].sessions.size)[0];
  const favourite = favId
    ? {exerciseId: favId, name: exerciseById(favId).name, sets: count[favId].sets, sessions: count[favId].sessions.size}
    : null;
  // Biggest estimated-max gain: the first session of the year against the best later session, as a percentage.
  let gain = null;
  for (const id of Object.keys(count)) {
    if (!resistanceMetricsEligible(id)) continue;
    const maxes = sessions
      .map(s => s.exercises.filter(e => e.exerciseId === id))
      .filter(x => x.length)
      .map(sessionBest)
      .filter(b => b?.max != null)
      .map(b => b.max);
    if (maxes.length < 2) continue;
    const first = maxes[0],
      best = Math.max(...maxes.slice(1));
    if (best > first) {
      const g = {exerciseId: id, name: exerciseById(id).name, first, best, change: best - first, pct: ((best - first) / first) * 100};
      if (!gain || g.pct > gain.pct) gain = g;
    }
  }
  const records = yearRecords(state.sessions, y);
  const months = Array(12).fill(0),
    weekdays = Array(7).fill(0);
  for (const s of sessions) {
    months[+s.date.slice(5, 7) - 1]++;
    weekdays[weekday(s.date)]++;
  }
  const top = (arr, names) => {
    const n = Math.max(...arr);
    return n > 0 ? {name: names[arr.indexOf(n)], index: arr.indexOf(n), sessions: n} : null;
  };
  const cardio = (state.cardio || []).filter(c => inYear(c.date)),
    cardioOut = cardio.length
      ? {
          count: cardio.length,
          minutes: cardio.reduce((a, c) => a + (c.duration || 0), 0),
          distance: cardio.reduce((a, c) => a + (c.distance || 0), 0)
        }
      : null;
  // Bodyweight: 7-day averages (counting weigh-ins up to a week before the first one of the year), first against last. Needs 3 weigh-ins over 2 weeks.
  const weighIns = (state.weights || []).filter(w => inYear(w.date)).sort((a, b) => a.date.localeCompare(b.date));
  let weight = null;
  if (weighIns.length >= 3 && dayNumber(weighIns.at(-1).date) - dayNumber(weighIns[0].date) >= 14) {
    const sm = smoothWeight((state.weights || []).filter(w => w.date <= y + '-12-31')).filter(x => inYear(x.date));
    weight = {start: sm[0].value, end: sm.at(-1).value, change: sm.at(-1).value - sm[0].value, weighIns: weighIns.length};
  }
  const calorieDays = new Set((state.calories || []).filter(c => inYear(c.date)).map(c => c.date)).size;
  return {
    year: +y,
    sessions: sessions.length,
    trainingDays: days.length,
    minutes,
    timedSessions: timed.length,
    volume,
    hardSets,
    muscleLoad: load,
    muscles,
    favourite,
    gain,
    records: records.length,
    recordList: records,
    streak: (st => st && {...st, from: st.from < y + '-01-01' ? y + '-01-01' : st.from, to: st.to > y + '-12-31' ? y + '-12-31' : st.to})(
      longestWeekStreak(days)
    ),
    busiestMonth: top(months, MONTHS),
    favouriteWeekday: top(weekdays, WEEKDAYS),
    cardio: cardioOut,
    weight,
    calorieDays
  };
}

// The year to recap from Today: this year in December, last year in January, otherwise none.
export function recapYear(today = TODAY()) {
  const m = +today.slice(5, 7),
    y = +today.slice(0, 4);
  return m === 12 ? y : m === 1 ? y - 1 : null;
}

const count = n => state => state.sessions.filter(s => s.date?.startsWith(n + '-')).length;
// The card is rebuilt on every Today render through December and January; the full record timeline is only redone after a save or a new journal.
let cached = null;
export function recapCard(C, today = TODAY()) {
  const year = recapYear(today);
  if (!year || count(year)(C.state) < 3) return '';
  if (!(cached && cached.state === C.state && cached.rev === C.rev && cached.year === year))
    cached = {state: C.state, rev: C.rev, year, r: yearRecap(C.state, year)};
  const r = cached.r;
  return `<section class="card accent-card recap-card"><div class="eyebrow">Year in review</div><h2>Your ${year} in Kinetic</h2><p>${num(r.sessions)} workouts${
    r.volume > 0 ? ', ' + num(C.displayLoad(r.volume)) + ' ' + esc(C.loadUnit()) + ' lifted' : ''
  }${
    r.records ? ', ' + num(r.records) + ' personal record' + (r.records === 1 ? '' : 's') : ''
  }.</p>${btn('Open the recap', 'open-recap:' + year)}</section>`;
}
// Progress page: the recap for the year Today would show, or this year so far.
export function recapButton(C, today = TODAY()) {
  const year = recapYear(today) ?? +today.slice(0, 4);
  if (!count(year)(C.state)) return '';
  return btn(
    year === +today.slice(0, 4) && +today.slice(5, 7) < 12 ? 'Your ' + year + ' so far' : 'Your ' + year + ' recap',
    'open-recap:' + year,
    'small',
    'progress'
  );
}

// ---- Story overlay ----------------------------------------------------------------------------------------------

let el = null,
  C = null,
  data = null,
  slides = [],
  at = 0,
  touch = null;
export const recapOpen = () => !!el;
const big = (value, unit = '') => `<div class="recap-big">${value}${unit ? `<span>${esc(unit)}</span>` : ''}</div>`;
const plural = (n, one, many = one + 's') => num(n) + ' ' + (Math.round(n) === 1 ? one : many);
const dateShort = d => new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, {month: 'short', day: 'numeric', timeZone: 'UTC'});
const hours = m => (m >= 120 ? {v: num(m / 60, m < 600 ? 1 : 0), u: 'hours'} : {v: num(m), u: 'minutes'});

// One idea per slide. Each entry is [key, eyebrow, body]; a slide with no data is never built.
export function buildSlides(r, C) {
  const L = C.loadUnit(),
    lift = v => C.displayLoad(v),
    out = [];
  out.push([
    'intro',
    'Year in review',
    `<h2 class="recap-title">Your <em>${r.year}</em><br>in Kinetic</h2><p class="recap-lead">${plural(r.sessions, 'workout')} logged. Here is what you did with them.</p>`
  ]);
  const t = hours(r.minutes);
  out.push([
    'workouts',
    'You showed up',
    `${big(
      num(r.sessions),
      r.sessions === 1 ? 'workout' : 'workouts'
    )}<p class="recap-lead">on ${plural(r.trainingDays, 'different day')}.</p>${
      r.timedSessions
        ? `<p class="recap-note">That’s <strong>${t.v} ${t.u}</strong> of training across ${plural(r.timedSessions, 'timed workout')}.</p>`
        : ''
    }`
  ]);
  if (r.volume > 0) {
    const c = comparison(r.volume);
    out.push([
      'volume',
      'You moved',
      `${big(num(lift(r.volume)), L)}<p class="recap-lead">of weight, every set added up.</p>${
        c
          ? `<p class="recap-note">That’s about <strong>${num(c.count, c.count < 10 ? 1 : 0)} ${c.count >= 1.05 || c.count < 0.95 ? c.many : c.one}</strong>, taking ${c.note}.</p>`
          : ''
      }${r.hardSets ? `<p class="recap-note">Across <strong>${plural(r.hardSets, 'set')}</strong>.</p>` : ''}`
    ]);
  } else if (r.hardSets)
    out.push(['sets', 'You put in the work', `${big(num(r.hardSets), 'sets')}<p class="recap-lead">Warm-ups not counted.</p>`]);
  if (r.muscles.length) {
    const top = r.muscles.slice(0, 3);
    out.push([
      'muscles',
      'Your most-trained muscles',
      `<div class="recap-figure">${figure(r.muscleLoad, {size: 'large'})}</div><ol class="recap-rank">${top
        .map(m => `<li><span>${esc(m.name)}</span><strong>${num(m.sets, 0)} sets</strong></li>`)
        .join('')}</ol>`
    ]);
  }
  if (r.favourite)
    out.push([
      'favourite',
      'Your go-to exercise',
      `<h2 class="recap-name">${esc(r.favourite.name)}</h2><p class="recap-lead">` +
        `<strong>${plural(r.favourite.sets, 'set')}</strong> in ${plural(r.favourite.sessions, 'workout')}.</p>`
    ]);
  if (r.gain)
    out.push([
      'gain',
      'Your biggest strength gain',
      `<h2 class="recap-name">${esc(r.gain.name)}</h2>${big('+' + num(r.gain.pct, 0) + '%')}<p class="recap-lead">Estimated max ${num(lift(r.gain.first), 1)} → ${num(lift(r.gain.best), 1)} ${esc(L)}.</p>`
    ]);
  if (r.records)
    out.push([
      'records',
      'New personal records',
      `${big(num(r.records), r.records === 1 ? 'record' : 'records')}<p class="recap-lead">Workouts where an exercise beat its heaviest weight, best estimated max, most reps at a weight or longest hold.</p>${(() => {
        const byEx = {};
        for (const x of r.recordList) byEx[x.exerciseId] = (byEx[x.exerciseId] || 0) + 1;
        const top = Object.entries(byEx)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3);
        return top.length
          ? `<ol class="recap-rank">${top
              .map(([id, n]) => `<li><span>${esc(exerciseById(id)?.name || id)}</span><strong>${n}</strong></li>`)
              .join('')}</ol>`
          : '';
      })()}`
    ]);
  if (r.streak && r.streak.weeks >= 2)
    out.push([
      'streak',
      'Your longest streak',
      `${big(num(r.streak.weeks), 'weeks')}<p class="recap-lead">in a row with at least one workout,<br>${dateShort(r.streak.from)} to ${dateShort(r.streak.to)}.</p>`
    ]);
  if (r.busiestMonth && r.favouriteWeekday)
    out.push([
      'rhythm',
      'Your rhythm',
      `<div class="recap-pair"><div><small>Busiest month</small><strong>${r.busiestMonth.name}</strong>` +
        `<span>${plural(r.busiestMonth.sessions, 'workout')}</span></div><div><small>Favourite day</small>` +
        `<strong>${r.favouriteWeekday.name}</strong><span>${plural(r.favouriteWeekday.sessions, 'workout')}</span></div></div>`
    ]);
  if (r.cardio) {
    const ct = hours(r.cardio.minutes);
    out.push([
      'cardio',
      'On the move',
      r.cardio.distance > 0
        ? `${big(
            num(C.displayDist(r.cardio.distance), r.cardio.distance < 100 ? 1 : 0),
            C.distUnit()
          )}<p class="recap-lead">covered in ${plural(r.cardio.count, 'activity', 'activities')}, over ${ct.v} ${ct.u}.</p>`
        : `${big(ct.v, ct.u)}<p class="recap-lead">of cardio in ${plural(r.cardio.count, 'activity', 'activities')}.</p>`
    ]);
  }
  if (r.weight || r.calorieDays) {
    const W = C.weightUnit(),
      ch = r.weight ? C.displayWeight(r.weight.change) : 0;
    out.push([
      'body',
      'Your body',
      `${
        r.weight
          ? `${big((ch >= 0 ? '+' : '−') + num(Math.abs(ch), 1), W)}<p class="recap-lead">7-day average, ${num(C.displayWeight(r.weight.start), 1)} → ${num(C.displayWeight(r.weight.end), 1)} ${esc(W)} from ${plural(r.weight.weighIns, 'weigh-in')}.</p>`
          : ''
      }${r.calorieDays ? `<p class="recap-note">You logged calories on <strong>${plural(r.calorieDays, 'day')}</strong>.</p>` : ''}`
    ]);
  }
  out.push([
    'summary',
    'That was ' + r.year,
    `<div class="recap-tiles">${summaryStats(r, C)
      .map(s => `<div><strong>${esc(s.value)}</strong><small>${esc(s.label)}</small></div>`)
      .join(
        ''
      )}</div><div class="recap-actions">${btn('Save image', 'recap-save', 'primary', 'download')}${btn('Watch again', 'recap-go:0', '')}</div>`
  ]);
  return out;
}

// The handful of numbers on the last slide and the saved image.
export function summaryStats(r, C) {
  const L = C.loadUnit(),
    out = [{value: num(r.sessions), label: r.sessions === 1 ? 'workout' : 'workouts'}];
  if (r.volume > 0) out.push({value: compact(C.displayLoad(r.volume)) + ' ' + L, label: 'lifted'});
  else if (r.hardSets) out.push({value: num(r.hardSets), label: 'sets'});
  if (r.records) out.push({value: num(r.records), label: r.records === 1 ? 'personal record' : 'personal records'});
  if (r.streak?.weeks >= 2) out.push({value: r.streak.weeks + ' weeks', label: 'longest streak'});
  if (r.timedSessions) {
    const t = hours(r.minutes);
    out.push({value: t.v + ' ' + (t.u === 'hours' ? 'h' : 'min'), label: 'training time'});
  }
  if (r.favourite) out.push({value: r.favourite.name, label: 'go-to exercise'});
  if (r.cardio?.distance > 0) out.push({value: num(C.displayDist(r.cardio.distance), 0) + ' ' + C.distUnit(), label: 'cardio distance'});
  if (r.muscles[0]) out.push({value: r.muscles[0].name, label: 'most-trained muscle'});
  return out.slice(0, 6);
}
const compact = v => (v >= 1e6 ? num(v / 1e6, 1) + 'M' : v >= 1e4 ? num(v / 1000, v >= 1e5 ? 0 : 1) + 'k' : num(v));

function openRecap(context, year) {
  C = context;
  data = yearRecap(C.state, year);
  if (!data.sessions) {
    toast('No workouts logged in ' + year + ' yet.');
    return;
  }
  slides = buildSlides(data, C);
  at = 0;
  if (el) closeRecap();
  el = document.createElement('div');
  el.className = 'recap';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Your ' + year + ' in Kinetic');
  el.tabIndex = -1;
  document.body.append(el);
  document.body.classList.add('recap-open');
  const app = document.querySelector('#app');
  if (app) app.inert = true;
  el.addEventListener('keydown', onKey);
  el.addEventListener('pointerdown', e => {
    touch = {x: e.clientX, y: e.clientY, t: Date.now()};
  });
  el.addEventListener('pointerup', onPointerUp);
  addEventListener('hashchange', closeOnNav);
  paint();
  el.focus({preventScroll: true});
}
export function closeRecap(refocus = true) {
  if (!el) return;
  el.remove();
  el = null;
  touch = null;
  document.body.classList.remove('recap-open');
  removeEventListener('hashchange', closeOnNav);
  const app = document.querySelector('#app');
  if (app) app.inert = false;
  if (refocus) document.querySelector('[data-action^="open-recap"]')?.focus({preventScroll: true});
}
// Locking: the overlay goes and nothing computed from the journal is kept (the open year's numbers, its slides, the Today card's cache).
export function forgetRecap() {
  closeRecap(false);
  data = null;
  slides = [];
  at = 0;
  C = null;
  cached = null;
}
const closeOnNav = () => closeRecap();
function go(i) {
  if (!el) return;
  const next = Math.max(0, Math.min(slides.length - 1, i));
  if (next === at && i >= 0 && i < slides.length) return;
  at = next;
  paint();
}
function paint() {
  const [key, eyebrow, body] = slides[at];
  el.innerHTML =
    `<div class="recap-top"><div class="recap-dots" role="tablist" aria-label="Slides">${slides
      .map(
        (s, i) =>
          `<button type="button" role="tab" class="${i < at ? 'seen' : i === at ? 'on' : ''}" aria-selected="${i === at}" aria-label="Slide ${i + 1} of ${slides.length}" data-action="recap-go:${i}"></button>`
      )
      .join(
        ''
      )}</div><button type="button" class="recap-close" data-action="recap-close" aria-label="Close the recap">${icon('close')}</button></div>
<section class="recap-slide recap-${key}" aria-live="polite" aria-roledescription="slide" aria-label="${at + 1} of ${slides.length}">` +
    `<div class="recap-eyebrow">${esc(eyebrow)}</div>${body}</section>
<div class="recap-nav">` +
    `<button type="button" class="btn" data-action="recap-go:${at - 1}" ${at ? '' : 'disabled'}>Previous</button>` +
    `<span class="recap-count">${at + 1} / ${slides.length}</span><button type="button" class="btn primary" data-action="${
      at === slides.length - 1 ? 'recap-close' : 'recap-go:' + (at + 1)
    }">${at === slides.length - 1 ? 'Done' : 'Next'}</button></div>`;
}
function onKey(e) {
  if (e.key === 'Escape') {
    e.preventDefault();
    closeRecap();
    return;
  }
  if (e.target.closest?.('input,select,textarea')) return;
  if (e.key === 'ArrowRight' || (e.key === ' ' && !e.target.closest('button'))) {
    e.preventDefault();
    go(at + 1);
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    go(at - 1);
  } else if (e.key === 'Home') {
    go(0);
  } else if (e.key === 'End') {
    go(slides.length - 1);
  } else if (e.key === 'Tab') {
    const f = [...el.querySelectorAll('button:not([disabled])')];
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) {
      e.preventDefault();
      f.at(-1).focus();
    } else if (!e.shiftKey && document.activeElement === f.at(-1)) {
      e.preventDefault();
      f[0].focus();
    }
  }
}
// Swipe left/right changes slide; a plain tap on the slide (not a button) moves on, or back when it lands on the left fifth.
function onPointerUp(e) {
  if (!touch || e.target.closest('button,a')) return;
  const dx = e.clientX - touch.x,
    dy = e.clientY - touch.y;
  touch = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
    go(at + (dx < 0 ? 1 : -1));
    return;
  }
  if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && e.target.closest('.recap-slide')) go(at + (e.clientX < innerWidth * 0.2 ? -1 : 1));
}

export function recapAction(a, id, context) {
  if (a === 'open-recap') {
    openRecap(context, Number(id) || recapYear() || +TODAY().slice(0, 4));
    return true;
  }
  if (!el) return false;
  if (a === 'recap-close') {
    closeRecap();
    return true;
  }
  if (a === 'recap-go') {
    go(Number(id));
    return true;
  }
  if (a === 'recap-save') {
    saveImage().catch(err => toast('The image could not be saved. ' + err.message));
    return true;
  }
  return false;
}

// ---- Shareable image ------------------------------------------------------------------------------------------
// The card is one SVG (1080 × 1350, system fonts, no external files), turned into a PNG and shared or saved by share.js.

const {ACCENT, INK, PAPER} = CARD;

export function cardSVG(r, C, figures = null) {
  const stats = summaryStats(r, C),
    W = 1080,
    H = 1350,
    tile = (s, i) => {
      const col = i % 2,
        row = Math.floor(i / 2),
        x = 72 + col * 480,
        y = 700 + row * 170,
        fs = fit(s.value, 64, 440);
      return (
        `<rect x="${x}" y="${y}" width="456" height="146" rx="22" fill="#262421"/>` +
        `<text x="${x + 28}" y="${y + 58 + fs * 0.38}" font-size="${fs}" font-weight="800" fill="${PAPER}">${xml(s.value)}</text>` +
        `<text x="${x + 28}" y="${y + 124}" font-size="28" fill="#a19d95">${xml(s.label)}</text>`
      );
    };
  const top = r.muscles.slice(0, 3).map(m => m.name);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Inter,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">` +
    `<rect width="${W}" height="${H}" fill="${INK}"/><circle cx="980" cy="120" r="300" fill="${ACCENT}" opacity=".14"/>` +
    `<circle cx="60" cy="1300" r="220" fill="${ACCENT}" opacity=".08"/>
<text x="72" y="130" font-size="34" font-weight="700" fill="${ACCENT}" letter-spacing="2">KINETIC · YEAR IN REVIEW</text>` +
    `<text x="72" y="300" font-size="190" font-weight="900" fill="${PAPER}" letter-spacing="-8">${r.year}</text>` +
    `<text x="72" y="370" font-size="44" font-weight="600" fill="#a19d95">${xml(
      plural(r.sessions, 'workout') + ' on ' + plural(r.trainingDays, 'day')
    )}</text>
${figures ? `<g transform="translate(600 400)">${figures}</g>` : ''}${
      top.length
        ? `<text x="72" y="470" font-size="30" fill="#a19d95">Most trained</text>${top
            .map(
              (m, i) => `<text x="72" y="${528 + i * 54}" font-size="${fit(m, 42, 500)}" font-weight="700" fill="${PAPER}">${xml(m)}</text>`
            )
            .join('')}`
        : ''
    }
${stats.map(tile).join('')}<text x="72" y="${H - 56}" font-size="28" fill="#6f6b64">Logged offline in Kinetic</text></svg>`
  );
}

// Front and back muscle figures for the card, coloured like the in-app map. Returns '' when the anatomy artwork is not loaded.
async function saveImage() {
  const figures = (() => {
    try {
      return figureMarkup(data.muscleLoad);
    } catch {
      return '';
    }
  })();
  await shareImage(cardSVG(data, C, figures), 'kinetic-' + data.year + '-recap', 'My ' + data.year + ' in Kinetic');
}
