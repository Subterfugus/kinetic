// Progress: long-range charts of bodyweight, calories, weight lifted, each exercise and sets per muscle.
// Charts are plain SVG drawn here; tap or drag across one to read the values for that date.
import {exercises, exerciseById, groups} from './data.js';
import {
  addDays,
  dayNumber,
  muscleStats,
  smoothWeight,
  regression,
  workSets,
  e1rm,
  resistanceMetricsEligible,
  dailyCalories
} from './science.js';
import {TODAY} from './store.js';
import {esc, btn, empty, select, num, metric, formatDate, dateLabel, icon, chartBar} from './ui.js';
import {recapButton} from './recap.js';
import {volumeTargets} from './programs.js';

export const RANGES = [
  [28, '4 weeks'],
  [91, '3 months'],
  [182, '6 months'],
  [365, '1 year'],
  [0, 'All time']
];

// Estimated one-rep max: the app's shared estimate (Epley, counting reps in reserve) so it matches Training and Goals.
export const estimateMax = (load, reps, rir) => e1rm(load, reps, rir);

const loadSets = item =>
  exerciseById(item.exerciseId)?.tracking === 'reps-load'
    ? workSets(item).filter(s => Number.isFinite(s.load) && s.load > 0 && s.reps > 0)
    : [];
export const sessionVolume = session =>
  session.exercises.reduce((a, item) => a + loadSets(item).reduce((b, s) => b + s.load * s.reps, 0), 0);
export const sessionSets = session =>
  session.exercises.reduce((a, item) => a + (exerciseById(item.exerciseId)?.category === 'strength' ? workSets(item).length : 0), 0);

// First day of the selected range. "All time" starts at the earliest record (or today with no records).
export function rangeStart(state, days, end = TODAY()) {
  if (days) return addDays(end, -days + 1);
  const dates = [...state.sessions.map(s => s.date), ...state.weights.map(w => w.date)].filter(d => d <= end).sort();
  return dates[0] || end;
}

// Consecutive bins ending on `end`: weeks, or calendar months when the range is longer than about 14 months.
export function bins(start, end) {
  const span = dayNumber(end) - dayNumber(start) + 1;
  if (span > 430) {
    const out = [];
    let y = +start.slice(0, 4),
      m = +start.slice(5, 7);
    for (;;) {
      const from = `${y}-${String(m).padStart(2, '0')}-01`;
      if (from > end) break;
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
      const next = `${y}-${String(m).padStart(2, '0')}-01`;
      const last = addDays(next, -1) < end ? addDays(next, -1) : end;
      out.push({from, to: last, days: dayNumber(last) - dayNumber(from) + 1});
    }
    return {unit: 'month', list: out};
  }
  const n = Math.max(1, Math.ceil(span / 7));
  return {
    unit: 'week',
    list: Array.from({length: n}, (_, i) => {
      const to = addDays(end, -7 * (n - 1 - i));
      return {from: addDays(to, -6), to, days: 7};
    })
  };
}

// No estimated max for machines, cables, bands or assisted lifts, as on Training, Goals and records.
export function exerciseHistory(sessions, id) {
  const eligible = resistanceMetricsEligible(id);
  return sessions
    .filter(s => s.exercises.some(e => e.exerciseId === id))
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap(s => {
      const sets = s.exercises.filter(e => e.exerciseId === id).flatMap(loadSets);
      if (!sets.length) return [];
      const estimates = eligible ? sets.map(x => estimateMax(x.load, x.reps, x.rir)).filter(x => x !== null) : [];
      return [
        {
          date: s.date,
          top: Math.max(...sets.map(x => x.load)),
          max: estimates.length ? Math.max(...estimates) : null,
          volume: sets.reduce((a, x) => a + x.load * x.reps, 0),
          sets: sets.length
        }
      ];
    })
    .reduce((days, x) => {
      const d = days.at(-1);
      if (d?.date !== x.date) days.push(x);
      else
        Object.assign(d, {
          top: Math.max(d.top, x.top),
          max: d.max === null ? x.max : x.max === null ? d.max : Math.max(d.max, x.max),
          volume: d.volume + x.volume,
          sets: d.sets + x.sets
        });
      return days;
    }, []);
}

// Strength exercises with weighted sets in the journal, most-logged first.
export function loggedExercises(sessions) {
  const count = {};
  for (const s of sessions)
    for (const item of s.exercises) if (loadSets(item).length) count[item.exerciseId] = (count[item.exerciseId] || 0) + 1;
  return Object.keys(count)
    .filter(id => exerciseById(id))
    .sort((a, b) => count[b] - count[a] || exerciseById(a).name.localeCompare(exerciseById(b).name));
}

// Sets for a muscle between two dates, counted as muscleStats counts them.
export function muscleSets(sessions, id, from, to) {
  const s = muscleStats(sessions, exercises, groups, to, dayNumber(to) - dayNumber(from) + 1)[id];
  return s ? s.sets : 0;
}

// Sets per muscle over the last `days` days, most first, as bars that open the muscle in the atlas.
export function volumeBars(state, days = 7, limit = 20) {
  const stats = muscleStats(state.sessions, exercises, groups, TODAY(), days),
    max = Math.max(1, ...Object.values(stats).map(s => s.sets));
  if (!Object.values(stats).some(s => s.sets))
    return empty('No sets logged this week', 'Finish a workout to see sets per muscle group.', 'start-workout', 'Start workout');
  return (
    groups
      .map(g => ({...g, sets: stats[g.id].sets}))
      .filter(g => g.sets)
      .sort((a, b) => b.sets - a.sets)
      .slice(0, limit)
      .map(
        g =>
          `<div class="volume-row"><button class="text-link" style="text-align:left;text-decoration:none" data-action="atlas-group:${g.id}">${g.name}</button>` +
          `<div class="progress"><span style="width:${(g.sets / max) * 100}%"></span></div>` +
          `<span class="mono">${num(g.sets, 1)}</span></div>`
      )
      .join('') + '<p class="meta" style="margin:12px 0 0">A set counts as half for a muscle that only assists.</p>'
  );
}

// Axis labels show as many decimals as the step needs, so 84, 84.5, 85 never print as 84, 84, 85.
const stepDigits = step => [0, 1, 2, 3].find(d => Math.abs(step * 10 ** d - Math.round(step * 10 ** d)) < 1e-6) ?? 3;
const compact = (v, step = 1) => (Math.abs(v) >= 10000 ? num(v / 1000, 1) + 'k' : num(v, stepDigits(step)));
function niceTicks(lo, hi, count = 4) {
  if (lo === hi) {
    if (lo === 0) hi = 1;
    else {
      lo -= 1;
      hi += 1;
    }
  }
  const raw = (hi - lo) / count,
    mag = 10 ** Math.floor(Math.log10(raw)),
    step = [1, 2, 2.5, 5, 10].map(x => x * mag).find(x => x >= raw);
  const first = Math.floor(lo / step) * step,
    ticks = [];
  for (let v = first; v <= hi + step * 0.001; v += step) ticks.push(+v.toFixed(6));
  if (ticks.at(-1) < hi) ticks.push(+(ticks.at(-1) + step).toFixed(6));
  return ticks;
}
const shortDate = (d, long) =>
  formatDate(
    new Date(d + 'T12:00:00Z'),
    long ? {month: 'short', year: '2-digit', timeZone: 'UTC'} : {month: 'short', day: 'numeric', timeZone: 'UTC'}
  );
const fullDate = d =>
  formatDate(new Date(d + 'T12:00:00Z'), {weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'});

let chartCount = 0;
// series: [{label, kind:'line'|'dots'|'bar', cls, points:[{date,value,to?}], digits}]
export function timeChart(series, {from, to, unit = '', zero = false, band = null, height = null, title = 'Progress', bins = 'week'} = {}) {
  const live = series.filter(s => s.points.some(p => Number.isFinite(p.value)));
  // A period with only zeros (no workouts yet, say) gets the empty state rather than a flat line on a bare axis.
  if (!live.length || live.every(s => s.points.every(x => !Number.isFinite(x.value) || x.value === 0)))
    return empty('Nothing to chart yet', 'Log a few entries in this period and they will appear here.');
  const narrow = typeof window !== 'undefined' && window.innerWidth < 600,
    w = narrow ? 360 : 640,
    h = height || (narrow ? 240 : 250),
    p = {l: narrow ? 44 : 54, r: 12, t: 14, b: 30};
  const values = live.flatMap(s => s.points.map(x => x.value)).filter(Number.isFinite);
  if (band) values.push(...band.range);
  let lo = Math.min(...values),
    hi = Math.max(...values);
  if (zero || live.some(s => s.kind === 'bar')) lo = 0;
  else {
    const pad = (hi - lo || Math.abs(hi) * 0.05 || 1) * 0.12;
    lo -= pad;
    hi += pad;
  }
  const ticks = niceTicks(lo, hi, narrow ? 3 : 4);
  lo = ticks[0];
  hi = ticks.at(-1);
  const x0 = dayNumber(from),
    x1 = Math.max(dayNumber(to) + 1, x0 + 1),
    xx = d => p.l + ((dayNumber(d) - x0) / (x1 - x0)) * (w - p.l - p.r),
    yy = v => h - p.b - ((v - lo) / (hi - lo || 1)) * (h - p.t - p.b);
  const mid = d => xx(d) + (w - p.l - p.r) / (x1 - x0) / 2,
    id = 'pchart-' + ++chartCount;
  const bars = live.filter(s => s.kind === 'bar'),
    tracks = bars.length === 1 && bars[0].points.length <= 14,
    long = x1 - x0 > 200,
    tickCount = Math.min(x1 - x0, narrow ? 3 : 5),
    xticks = Array.from({length: tickCount}, (_, i) => addDays(from, Math.round(((x1 - x0 - 1) * i) / Math.max(1, tickCount - 1))));
  let out = ticks
    .map(
      v =>
        `<path class="gridline" d="M${p.l} ${yy(v)}H${w - p.r}"/><text x="${p.l - 6}" y="${yy(v) + 4}" text-anchor="end">${compact(v, ticks[1] - ticks[0])}</text>`
    )
    .join('');
  if (!tracks) {
    out += xticks.map((d, i) => {
      const anchor = tickCount === 1 ? 'middle' : i === 0 ? 'start' : i === tickCount - 1 ? 'end' : 'middle';
      return `<text class="axis-date" x="${mid(d)}" y="${h - 8}" text-anchor="${anchor}">${esc(shortDate(d, long))}</text>`;
    }).join('');
  }
  let fills = '';
  bars.forEach((s, k) => {
    for (const x of s.points) {
      const left = xx(x.date),
        right = xx(addDays(x.to || x.date, 1)),
        slot = (right - left) / bars.length,
        bw = Math.min(30, slot * (tracks ? 0.55 : 0.7)),
        cx = left + slot * (k + 0.5);
      if (tracks) {
        const label = x.to
          ? dateLabel(x.date, bins === 'month' ? {month: 'short'} : {day: 'numeric', month: 'numeric'})
          : dateLabel(x.date, {weekday: 'narrow'});
        out += `<rect class="track" x="${cx - bw / 2}" y="${p.t}" width="${bw}" height="${yy(0) - p.t}" rx="${bw / 2}"/>` +
          `<text class="bin-date" x="${cx}" y="${h - 8}" text-anchor="middle">${esc(label)}</text>`;
      }
      if (Number.isFinite(x.value)) fills += chartBar(cx, bw, yy(0), yy(x.value), s.cls);
    }
  });
  if (band)
    out += `<rect class="band" x="${p.l}" y="${yy(band.range[1])}" width="${w - p.l - p.r}" height="${Math.max(0, yy(band.range[0]) - yy(band.range[1]))}"/>`;
  out += fills;
  for (const s of live.filter(s => s.kind !== 'bar')) {
    const pts = s.points.filter(x => Number.isFinite(x.value));
    if (s.kind === 'line' && pts.length > 1)
      out += `<path class="line ${s.cls || ''}" d="${pts
        .map((x, i) => (i ? 'L' : 'M') + mid(x.date).toFixed(1) + ',' + yy(x.value).toFixed(1))
        .join('')}"/>`;
    if (s.kind === 'dots' || pts.length < 40 || pts.length === 1)
      out += pts
        .map(
          x =>
            `<circle class="dot ${s.cls || ''}" cx="${mid(x.date).toFixed(1)}" cy="${yy(x.value).toFixed(1)}" r="${s.kind === 'dots' ? 2.6 : 4.4}"/>`
        )
        .join('');
  }
  // One readout stop per date that has a value, used for tap, drag and arrow keys.
  const dates = [...new Set(live.flatMap(s => s.points.filter(x => Number.isFinite(x.value)).map(x => x.date)))].sort(),
    byDate = live.map(s => {
      const m = new Map();
      for (const x of s.points) if (!m.has(x.date)) m.set(x.date, x);
      return m;
    }),
    spans = new Map();
  for (const x of live.flatMap(s => s.points)) if (x.to && !spans.has(x.date)) spans.set(x.date, x);
  const stops = dates.map(d => {
    const parts = live
        .map((s, i) => {
          const pt = byDate[i].get(d);
          return pt && Number.isFinite(pt.value) ? s.label + ' ' + num(pt.value, s.digits ?? 1) + (unit ? ' ' + unit : '') : null;
        })
        .filter(Boolean),
      pt = spans.get(d);
    return {
      x: +(bars.length ? xx(d) + (xx(addDays(pt?.to || d, 1)) - xx(d)) / 2 : mid(d)).toFixed(1),
      t:
        (pt?.to
          ? bins === 'month'
            ? formatDate(new Date(d + 'T12:00:00Z'), {month: 'long', year: 'numeric', timeZone: 'UTC'})
            : 'Week of ' + shortDate(d) + ' to ' + shortDate(pt.to)
          : fullDate(d)) +
        ' · ' +
        parts.join(' · ')
    };
  });
  const legend =
    live.length > 1 || band
      ? `<div class="chart-legend">${live
          .map(s => `<span><i class="swatch ${s.cls || ''} ${s.kind}"></i>${esc(s.label)}</span>`)
          .join('')}${band ? `<span><i class="swatch band"></i>${esc(band.label)}</span>` : ''}</div>`
      : '';
  // The table reads dates as the readout does (a weekday and date, or the week or month a bar covers), never as ISO.
  const rows = dates
    .map(
      (d, k) =>
        `<tr><td>${esc(stops[k].t.split(' · ')[0])}</td>${live
          .map((s, i) => `<td>${num(byDate[i].get(d)?.value, s.digits ?? 1)}</td>`)
          .join('')}</tr>`
    )
    .join('');
  return (
    `<div class="chart-block pchart">${legend}${unit ? `<p class="chart-unit">${esc(unit)}</p>` : ''}<svg id="${id}" viewBox="0 0 ${w} ${h}" style="aspect-ratio:${w}/${h}" class="chart progress-chart" role="img" tabindex="0" aria-label="${esc(title)} from ${esc(fullDate(from))} to ${esc(fullDate(to))}. Use the arrow keys to read values, or open the data table." data-stops="${esc(JSON.stringify(stops))}" data-y="${p.t} ${h - p.b}">${out}<line class="cursor" visibility="hidden" x1="0" x2="0" y1="${p.t}" y2="${h - p.b}"/></svg>` +
    `<div class="chart-readout" aria-live="polite"></div><details class="chart-table"><summary>Data table</summary>` +
    `<div class="table-wrap"><table class="data-table"><thead><tr><th>Date</th>${live
      .map(s => `<th>${esc(s.label)}${unit ? ' · ' + esc(unit) : ''}</th>`)
      .join('')}</tr></thead><tbody>${rows}</tbody></table></div></details></div>`
  );
}

// The bodyweight chart, the same on Progress and Body: every weigh-in as a dot and the 7-day average as a line.
export function weightChart(C, from, to = TODAY()) {
  const all = C.state.weights.filter(w => w.date <= to).sort((a, b) => a.date.localeCompare(b.date)),
    points = list => list.filter(x => x.date >= from).map(x => ({date: x.date, value: C.displayWeight(x.kg ?? x.value)}));
  return timeChart(
    [
      {label: 'Weigh-in', kind: 'dots', cls: 'raw', points: points(all)},
      {label: '7-day average', kind: 'line', cls: 'weight', points: points(smoothWeight(all))}
    ],
    {from, to, unit: C.weightUnit(), title: 'Body weight'}
  );
}

if (typeof document !== 'undefined') {
  const show = (svg, i) => {
    const stops = JSON.parse(svg.dataset.stops || '[]');
    if (!stops.length) return;
    i = Math.max(0, Math.min(stops.length - 1, i));
    svg.dataset.at = i;
    const c = svg.querySelector('.cursor');
    c.removeAttribute('visibility');
    c.setAttribute('x1', stops[i].x);
    c.setAttribute('x2', stops[i].x);
    const r = svg.closest('.chart-block').querySelector('.chart-readout');
    r.textContent = stops[i].t;
    r.classList.add('active');
  };
  const near = (svg, e) => {
    const stops = JSON.parse(svg.dataset.stops || '[]'),
      matrix = svg.getScreenCTM(),
      x = (e.clientX - matrix.e) / matrix.a;
    let best = 0;
    stops.forEach((s, i) => {
      if (Math.abs(s.x - x) < Math.abs(stops[best].x - x)) best = i;
    });
    show(svg, best);
  };
  const pointer = e => {
    const svg = e.target.closest?.('.progress-chart');
    if (svg) near(svg, e);
  };
  document.addEventListener('pointermove', pointer);
  document.addEventListener('pointerdown', pointer);
  document.addEventListener('keydown', e => {
    const svg = e.target.closest?.('.progress-chart');
    if (!svg || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const n = JSON.parse(svg.dataset.stops || '[]').length,
      at = svg.dataset.at === undefined ? n : +svg.dataset.at;
    show(svg, e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : at + (e.key === 'ArrowLeft' ? -1 : 1));
  });
}

// Weekly streaks (Monday-start weeks with at least one workout). The current week still counts while it is in progress:
// a streak that reached last week is kept until this week ends without a workout.
const mondayOf = d => Math.round(dayNumber(d)) - ((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7);
export function weekStreaks(dates, today = TODAY()) {
  const weeks = new Set(dates.filter(d => d <= today).map(mondayOf)),
    sorted = [...weeks].sort((a, b) => a - b),
    now = mondayOf(today);
  let current = 0,
    w = weeks.has(now) ? now : now - 7;
  while (weeks.has(w)) {
    current++;
    w -= 7;
  }
  let longest = 0,
    run = 0;
  sorted.forEach((x, i) => {
    run = i && x - sorted[i - 1] === 7 ? run + 1 : 1;
    longest = Math.max(longest, run);
  });
  return {current, longest, thisWeek: weeks.has(now)};
}

// Training calendar: one square per day for the last `weeks` weeks (Monday at the top), shaded by sets that day.
// Days with only cardio get their own colour. Tap a square to read it; a workout day opens that workout.
export function calendarDays(state, end = TODAY(), weeks = 53) {
  const first = addDays(end, -((new Date(end + 'T12:00:00Z').getUTCDay() + 6) % 7) - 7 * (weeks - 1)),
    byDay = {};
  for (const s of state.sessions) {
    if (s.date < first || s.date > end) continue;
    const d = byDay[s.date] || (byDay[s.date] = {sets: 0, sessions: [], cardio: 0});
    d.sets += sessionSets(s);
    d.sessions.push(s);
  }
  for (const c of state.cardio || []) {
    if (c.date < first || c.date > end) continue;
    const d = byDay[c.date] || (byDay[c.date] = {sets: 0, sessions: [], cardio: 0});
    d.cardio += c.duration || 0;
  }
  const busy = Object.values(byDay)
      .map(d => d.sets)
      .filter(x => x > 0)
      .sort((a, b) => a - b),
    top = busy.length ? busy[Math.min(busy.length - 1, Math.floor(busy.length * 0.9))] : 1;
  const level = d =>
    !d
      ? 0
      : d.sessions.length
        ? d.sets > 0
          ? Math.max(1, Math.min(4, Math.ceil((d.sets / Math.max(1, top)) * 4)))
          : 1
        : d.cardio > 0
          ? 'c'
          : 0;
  return {
    first,
    days: Array.from({length: weeks * 7}, (_, i) => {
      const date = addDays(first, i),
        d = byDay[date];
      return {date, future: date > end, level: level(d), sets: d?.sets || 0, sessions: d?.sessions || [], cardio: d?.cardio || 0};
    })
  };
}

function calendarCard(C, end) {
  const narrow = typeof window !== 'undefined' && window.innerWidth < 600,
    weeks = narrow ? 26 : 53,
    {days} = calendarDays(C.state, end, weeks),
    cell = narrow ? 11 : 11,
    gap = narrow ? 3 : 2,
    step = cell + gap,
    left = 28,
    topPad = 16;
  const st = weekStreaks(
      C.state.sessions.map(s => s.date),
      end
    ),
    year = days.filter(d => d.sessions.length).length,
    last12 = C.state.sessions.filter(s => s.date > addDays(end, -84) && s.date <= end).length;
  const tip = d =>
    fullDate(d.date) +
    ' · ' +
    (d.sessions.length
      ? d.sessions.map(s => s.name).join(', ') + ' · ' + d.sets + (d.sets === 1 ? ' set' : ' sets')
      : d.cardio
        ? num(d.cardio) + ' min cardio'
        : 'Rest day');
  const rects = days
    .map((d, i) => {
      if (d.future) return '';
      const x = left + Math.floor(i / 7) * step,
        y = topPad + (i % 7) * step,
        action = d.sessions.length ? ` data-action="session:${esc(d.sessions[0].id)}"` : '';
      return (
        `<rect class="cal-day l${d.level}" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" data-chart-tip="${esc(tip(d))}"${action}>` +
        `<title>${esc(tip(d))}</title></rect>`
      );
    })
    .join('');
  const months = [];
  days.forEach((d, i) => {
    if (i % 7 === 0 && i / 7 < weeks - 2 && (i === 0 ? +d.date.slice(8) <= 7 : d.date.slice(5, 7) !== days[i - 7].date.slice(5, 7)))
      months.push(
        `<text x="${left + (i / 7) * step}" y="10">${new Date(d.date + 'T12:00:00Z').toLocaleDateString(undefined, {
          month: 'short',
          timeZone: 'UTC'
        })}</text>`
      );
  });
  const w = left + weeks * step,
    h = topPad + 7 * step;
  return (
    `<section class="card calendar-card"><div class="card-head"><h2>Training calendar</h2>` +
    `<span class="badge">${narrow ? 'Last 6 months' : 'Last 12 months'}</span></div>
<div class="row-stats streaks"><div><small>Current streak</small>` +
    `<strong>${st.current ? icon('flame') : ''}${st.current} ${st.current === 1 ? 'week' : 'weeks'}</strong></div><div>` +
    `<small>Longest streak</small><strong>${st.longest} ${st.longest === 1 ? 'week' : 'weeks'}</strong></div><div>` +
    `<small>Training days</small><strong>${year}</strong></div><div><small>Last 12 weeks</small>` +
    `<strong>${num(last12 / 12, 1)} a week</strong></div></div>
<div class="chart-block">` +
    `<svg class="calendar" viewBox="0 0 ${w} ${h}" style="aspect-ratio:${w}/${h}" role="img" aria-label="Training calendar: ${year} training days in the last ${weeks} weeks. Current streak ${st.current} weeks, longest ${st.longest}.">${months.join('')}${[
      'Mon',
      '',
      'Wed',
      '',
      'Fri',
      '',
      ''
    ]
      .map((t, i) => (t ? `<text x="0" y="${topPad + i * step + cell - 2}">${t}</text>` : ''))
      .join(
        ''
      )}${rects}</svg><div class="chart-readout" aria-live="polite">${narrow ? 'Tap' : 'Click'} a workout day to open it.</div></div>
<div class="chart-legend cal-legend">` +
    `<span>Fewer sets</span>${[1, 2, 3, 4]
      .map(l => `<i class="cal-day l${l}"></i>`)
      .join('')}<span>More</span><span><i class="cal-day lc"></i>Cardio only</span></div>
${st.current >= 1 && !st.thisWeek ? '<p class="meta">Train this week to keep your streak going.</p>' : ''}</section>`
  );
}

const perWeek = (v, unit) => {
  const t = num(v, 2);
  return t === '0' ? 'Steady' : (v > 0 ? '+' : '') + t + ' ' + unit + ' a week';
};
const change = (now, before, digits = 0) => {
  if (!before) return '';
  const p = num(((now - before) / before) * 100, digits);
  return p === '0' ? 'Same as the previous period' : (now > before ? '+' : '') + p + '% vs the previous period';
};
const diffText = (now, before) =>
  now === before ? (now ? 'Same as the previous period' : '') : (now > before ? '+' : '') + num(now - before) + ' vs the previous period';
const sum = (arr, f) => arr.reduce((a, x) => a + f(x), 0);

function progressMetrics(C, {sessions, days, previous, span, lift, volume, L, sets, weightChange, W}) {
  return `<div class="metrics">${metric(
    'Workouts',
    sessions.length,
    '',
    days ? diffText(sessions.length, previous.length) : num(sessions.length / Math.max(1, span / 7), 1) + ' a week on average',
    'training'
  )}${metric(
    'Weight lifted',
    num(lift(volume)),
    L,
    days ? change(volume, sum(previous, sessionVolume)) : 'every weighted set added up',
    'insights'
  )}${metric('Sets', num(sets), '', days ? change(sets, sum(previous, sessionSets)) : 'warm-ups not counted', 'plan')}${metric(
    'Weight change',
    weightChange === null ? '—' : (weightChange >= 0 ? '+' : '') + num(C.displayWeight(weightChange), 1),
    weightChange === null ? '' : W,
    weightChange === null ? 'Log weigh-ins to see this' : '7-day average, start to end of range',
    'body'
  )}</div>`;
}
function bodyWeightCard(C, {rate, W, from, end, calorieChart}) {
  return `<section class="card subsection"><div class="card-head"><h2>Body weight</h2>${
    rate ? `<span class="badge">${perWeek(C.displayWeight(rate.slope * 7), W)}</span>` : ''
  }</div>${weightChart(C, from, end)}${calorieChart}</section>`;
}
function weightLiftedCard(C, {per, list, lift, state, end, L, binUnit}) {
  return (
    `<section class="card subsection">` +
    `<h2>Weight lifted</h2><p class="meta">Weight × reps, added up ${per}.</p>${timeChart(
      [
        {
          label: 'Weight lifted',
          kind: 'bar',
          digits: 0,
          points: list.map(b => ({
            date: b.from,
            to: b.to,
            value: lift(
              sum(
                state.sessions.filter(s => s.date >= b.from && s.date <= b.to),
                sessionVolume
              )
            )
          }))
        }
      ],
      {from: list[0].from, to: end, unit: L, title: 'Weight lifted ' + per, bins: binUnit}
    )}</section>`
  );
}
function workoutsAndSetsCard(C, {per, list, state, end, binUnit}) {
  return (
    `<section class="card subsection"><h2>Workouts and sets</h2>` +
    `<p class="meta">Workouts ${per}.</p>${timeChart(
      [
        {
          label: 'Workouts',
          kind: 'bar',
          digits: 0,
          points: list.map(b => ({date: b.from, to: b.to, value: state.sessions.filter(s => s.date >= b.from && s.date <= b.to).length}))
        }
      ],
      {from: list[0].from, to: end, height: 170, title: 'Workouts ' + per, bins: binUnit}
    )}<h3 class="subsection">Sets ${per}</h3>${timeChart(
      [
        {
          label: 'Sets',
          kind: 'bar',
          digits: 0,
          points: list.map(b => ({
            date: b.from,
            to: b.to,
            value: sum(
              state.sessions.filter(s => s.date >= b.from && s.date <= b.to),
              sessionSets
            )
          }))
        }
      ],
      {from: list[0].from, to: end, height: 170, title: 'Sets ' + per, bins: binUnit}
    )}</section>`
  );
}
function eachExerciseCard(C, {logged, exId, best, lift, L, firstMax, lastMax, history, from, end}) {
  return (
    `<section class="card subsection">` +
    `<div class="card-head"><h2>Each exercise</h2></div>${
      logged.length
        ? `${select(
            'progress-exercise',
            'Exercise',
            exId,
            logged.map(id => [id, exerciseById(id).name])
          )}<div class="row-stats"><div><small>Heaviest set</small>` +
          `<strong>${best ? num(lift(best.top), 1) + ' ' + L : '—'}</strong></div><div><small>Best estimated max</small>` +
          `<strong>${best?.max ? num(lift(best.max), 1) + ' ' + L : '—'}</strong></div><div><small>Estimated max change</small>` +
          `<strong>${
            firstMax && lastMax && history.length > 1 ? (lastMax >= firstMax ? '+' : '') + num(lift(lastMax - firstMax), 1) + ' ' + L : '—'
          }</strong></div><div><small>Workouts</small><strong>${history.length}</strong></div></div>${
            history.length && !best.max ? '<p class="meta">An estimated max needs a set of 10 reps or fewer with free weights.</p>' : ''
          }${timeChart(
            [
              {label: 'Heaviest set', kind: 'line', points: history.map(x => ({date: x.date, value: lift(x.top)}))},
              {
                label: 'Estimated max',
                kind: 'line',
                cls: 'alt',
                points: history.map(x => ({date: x.date, value: x.max === null ? null : lift(x.max)}))
              }
            ],
            {from, to: end, unit: L, title: exerciseById(exId).name}
          )}<h3 class="subsection">Weight lifted each day</h3>${timeChart(
            [{label: 'Weight lifted', kind: 'line', digits: 0, points: history.map(x => ({date: x.date, value: lift(x.volume)}))}],
            {from, to: end, unit: L, zero: true, height: 180, title: exerciseById(exId).name + ' weight lifted'}
          )}`
        : empty('No weighted sets yet', 'Finish a workout with weights and each exercise gets its own chart here.')
    }</section>`
  );
}
function musclesCard(C, {state, binUnit, muscle, weekly, end, band}) {
  return (
    `<section class="card subsection">` +
    `<div class="card-head"><h2>Sets per muscle</h2>` +
    `<span class="meta">Last 7 days</span></div>${volumeBars(state, 7)}<div class="card-head subsection">` +
    `<h3>Week by week</h3>${binUnit === 'week' ? '' : '<span class="meta">Last 52 weeks</span>'}</div>${select(
      'progress-muscle',
      'Muscle group',
      muscle,
      groups.map(g => [g.id, g.name])
    )}${timeChart(
      [
        {
          label: 'Weekly sets',
          kind: 'bar',
          points: weekly.map(b => ({date: b.from, to: b.to, value: muscleSets(state.sessions, muscle, b.from, b.to)}))
        }
      ],
      {from: weekly[0].from, to: end, band, title: 'Weekly sets for ' + (groups.find(g => g.id === muscle)?.name || muscle)}
    )}</section>`
  );
}
export function progressView(C) {
  const {state} = C,
    end = TODAY(),
    days = C.ui.progressDays ?? 91,
    from = rangeStart(state, days, end),
    inRange = d => d >= from && d <= end;
  const sessions = state.sessions.filter(s => inRange(s.date)),
    span = dayNumber(end) - dayNumber(from) + 1,
    prevFrom = addDays(from, -span),
    previous = days ? state.sessions.filter(s => s.date >= prevFrom && s.date < from) : [];
  const {unit: binUnit, list} = bins(from, end),
    per = binUnit === 'week' ? 'per week' : 'per month',
    L = C.loadUnit(),
    W = C.weightUnit(),
    lift = v => C.displayLoad(v);
  const volume = sum(sessions, sessionVolume),
    sets = sum(sessions, sessionSets);
  // Bodyweight: every weigh-in plus a 7-day average, and a straight-line rate across the range.
  const weights = [...state.weights].filter(w => inRange(w.date)).sort((a, b) => a.date.localeCompare(b.date)),
    smooth = smoothWeight(state.weights.filter(w => w.date <= end)).filter(x => inRange(x.date));
  const rate =
    weights.length >= 5 && dayNumber(weights.at(-1).date) - dayNumber(weights[0].date) >= 14
      ? regression(weights.map(w => ({date: w.date, value: w.kg})))
      : null;
  const weightChange = smooth.length > 1 ? smooth.at(-1).value - smooth[0].value : null;
  // Exercises
  const logged = loggedExercises(state.sessions),
    exId = logged.includes(C.ui.progressExercise) ? C.ui.progressExercise : loggedExercises(sessions)[0] || logged[0],
    history = exId ? exerciseHistory(sessions, exId) : [];
  const best = history.length ? {top: Math.max(...history.map(x => x.top)), max: Math.max(...history.map(x => x.max ?? 0))} : null,
    firstMax = history.find(x => x.max !== null)?.max,
    lastMax = [...history].reverse().find(x => x.max !== null)?.max;
  // Muscles: the shaded band is the Plan page's weekly-set range for this experience level.
  const muscle = groups.some(g => g.id === C.ui.progressMuscle) ? C.ui.progressMuscle : 'chest',
    exp = volumeTargets[state.profile.experience] ? state.profile.experience : 'beginner',
    band = {
      range: volumeTargets[exp],
      label: volumeTargets[exp].join('–') + ' sets, a common range for ' + (exp === 'beginner' ? 'beginners' : exp + ' lifters')
    };
  // Calories under the weight chart, on the same dates: the average of the days marked complete in each week or month.
  const intake = dailyCalories(state.calories || [], state.calorieDays || [], end, span).filter(x => x.complete),
    eaten = list.map(b => {
      const d = intake.filter(x => x.date >= b.from && x.date <= b.to);
      return {date: b.from, to: b.to, value: d.length ? sum(d, x => x.value) / d.length : null};
    });
  const calorieChart = intake.length
    ? `<h3 class="subsection">Calories a day</h3><p class="meta">Average of your complete days, ${per}.</p>${timeChart(
        [{label: 'Calories a day', kind: 'bar', digits: 0, points: eaten}],
        {from: list[0].from, to: end, unit: 'kcal', height: 180, title: 'Calories a day, average ' + per, bins: binUnit}
      )}`
    : state.calories?.length
      ? '<h3 class="subsection">Calories a day</h3><p class="meta">Mark days complete on Calories to see them here.</p>'
      : '';
  const weekly = binUnit === 'week' ? list : bins(addDays(end, -363), end).list;
  return `<div class="page-head"><div><h1>Progress</h1>${(b => (b ? `<div class="recap-link">${b}</div>` : ''))(
    btn('Weekly report', 'weekly-report', 'small', 'plan') +
      (state.sessions.length > 1 ? btn('Compare workouts', 'compare-workouts', 'small', 'training') : '') +
      recapButton(C) +
      (C.askCoach?.(
        'Review my progress over the last 12 weeks: strength, body weight and training volume. What’s working, and what should I change?',
        'Ask the coach for a review',
        'small'
      ) || '')
  )}</div><div class="button-group time-range" role="group" aria-label="Time range">${RANGES.map(([n, label]) =>
    btn(label, 'progress-range:' + n, 'small nowrap ' + (days === n ? 'primary' : '')).replace(
      '<button ',
      '<button aria-pressed="' + (days === n) + '" '
    )
  ).join('')}</div></div>
${
  !state.sessions.length && !state.weights.length && !state.calories?.length && !state.cardio?.length
    ? empty('Nothing to chart yet', 'Log a workout, a weigh-in or calories and the charts appear here.')
    : `${progressMetrics(C, {sessions, days, previous, span, lift, volume, L, sets, weightChange, W})}
${calendarCard(C, end)}${bodyWeightCard(C, {rate, W, from, end, calorieChart})}
${weightLiftedCard(C, {per, list, lift, state, end, L, binUnit})}
${workoutsAndSetsCard(C, {per, list, state, end, binUnit})}
${eachExerciseCard(C, {logged, exId, best, lift, L, firstMax, lastMax, history, from, end})}
${musclesCard(C, {state, binUnit, muscle, weekly, end, band})}`
}`;
}

export function progressAction(a, id, C) {
  if (a === 'progress-range') {
    C.ui.progressDays = Number(id);
    return true;
  }
  return false;
}
