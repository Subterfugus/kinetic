// Import from other apps (1.16): Strong and Hevy workout CSVs, the MyFitnessPal nutrition CSV, weigh-in CSVs (Withings, Google Fit,
// spreadsheets) and Apple Health's export.xml or export.zip. Pure: no DOM and no storage. import-view.js draws the dialogs.
// Files are untrusted: every record is rebuilt field by field with the journal's own rules and checked by validation.js before it is
// offered. Imports only add: ids are hashes of the source record, so importing the same file again adds nothing.
import {exercises, exerciseById, searchExercises} from './data.js';
import {validDate, validateDraft, noDangerousKeys} from './validation.js';
import {cleanEntry} from './nutrition.js';
import {lbToKg} from './science.js';
import {TODAY} from './store.js';

export const MAX_CSV = 50 * 1024 * 1024,
  MAX_ROWS = 500000;
const LIMIT = 100000,
  round = (n, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

// ---------- Text, CSV, numbers and dates ----------

// Bytes to text: UTF-8 (BOM or not), UTF-16 with a BOM (Excel's "Unicode text"), and Windows-1252 for older spreadsheet exports.
export function decodeText(buffer) {
  const b = new Uint8Array(buffer);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try {
    return new TextDecoder('utf-8', {fatal: true}).decode(b);
  } catch {
    return new TextDecoder('windows-1252').decode(b);
  }
}
// The delimiter is the one of , ; or tab that appears most often outside quotes on the header line (Strong on Android writes ;).
function sniffDelimiter(text) {
  const counts = {',': 0, ';': 0, '\t': 0};
  let q = false;
  for (let i = 0; i < text.length && i < 20000; i++) {
    const c = text[i];
    if (c === '"') q = !q;
    else if (!q && (c === '\n' || c === '\r')) break;
    else if (!q && c in counts) counts[c]++;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][1] ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] : ',';
}
// RFC 4180 with the usual exceptions: a BOM, CRLF, LF or CR line ends, "" inside quotes, line breaks inside quoted cells, blank lines.
export function parseCSV(text, delimiter) {
  text = String(text).replace(/^\uFEFF/, '');
  const d = delimiter || sniffDelimiter(text),
    rows = [],
    n = text.length;
  let row = [],
    cell = '',
    q = false,
    start = true;
  for (let i = 0; i < n; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += c;
      continue;
    }
    if (c === '"' && start) {
      q = true;
      start = false;
      continue;
    }
    if (c === d) {
      row.push(cell);
      cell = '';
      start = true;
      continue;
    }
    if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      start = true;
      if (row.some(x => x.trim() !== '')) rows.push(row);
      if (rows.length > MAX_ROWS)
        throw Error('This file has more than ' + MAX_ROWS.toLocaleString('en-US') + ' rows. Export a shorter date range.');
      row = [];
      continue;
    }
    cell += c;
    start = false;
  }
  row.push(cell);
  if (row.some(x => x.trim() !== '')) rows.push(row);
  return {rows, delimiter: d};
}
// Numbers as apps and spreadsheets write them: 80.5, 80,5, 1,234.5, 1.234,5, 1 234, 1'234. A single comma is a decimal comma, except in
// whole-number columns (calories, reps) where 1,234 is a thousands separator.
export function parseNumber(v, {int = false} = {}) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v)
    .trim()
    .replace(/[\s\u00a0\u202f']/g, '')
    .replace(/^\+/, '');
  if (!s || s === '-' || s === '—') return null;
  const comma = s.lastIndexOf(','),
    dot = s.lastIndexOf('.');
  if (comma > -1 && dot > -1) s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (comma > -1)
    s =
      /^-?\d{1,3}(,\d{3})+$/.test(s) && (int || s.match(/,/g).length > 1)
        ? s.replace(/,/g, '')
        : s.match(/,/g).length === 1
          ? s.replace(',', '.')
          : 'x';
  if (!/^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
// A number with an optional unit after it: "80.4 kg", "177lb", "12 st".
function parseQuantity(v) {
  const m = String(v ?? '')
    .trim()
    .match(/^([-+\d.,\s'\u00a0\u202f]+?)\s*(kg|kgs|kilograms?|lbs?|pounds?|st|g|%)?$/i);
  if (!m) return null;
  const n = parseNumber(m[1]);
  if (n === null) return null;
  const u = (m[2] || '').toLowerCase();
  return {
    n,
    unit: u.startsWith('k')
      ? 'kg'
      : u.startsWith('l') || u.startsWith('p')
        ? 'lb'
        : u === 'st'
          ? 'st'
          : u === 'g'
            ? 'g'
            : u === '%'
              ? '%'
              : ''
  };
}
const strip = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Month names and abbreviations in the languages these apps export in (English, German, French, Spanish, Italian, Portuguese, Dutch).
const MONTHS = [
  ['jan', 'gen', 'ene', 'jän'],
  ['feb', 'fev'],
  ['mar', 'maa', 'mrt'],
  ['apr', 'avr', 'abr'],
  ['may', 'mai', 'mag', 'mei'],
  ['jun', 'juin', 'giu'],
  ['jul', 'juil', 'lug'],
  ['aug', 'ago', 'aou'],
  ['sep', 'set'],
  ['oct', 'okt', 'ott', 'out'],
  ['nov'],
  ['dec', 'dez', 'dic']
];
function monthOf(word) {
  const w = strip(word).replace(/\./g, '');
  if (w.length < 3) return 0;
  if (w.startsWith('juin')) return 6;
  if (w.startsWith('juil')) return 7;
  for (let i = 0; i < 12; i++) if (MONTHS[i].some(p => w.startsWith(strip(p)))) return i + 1;
  return 0;
}
const pad = n => String(n).padStart(2, '0');
function dateFrom(y, m, d, h = 0, mi = 0, s = 0) {
  if (y < 100) y += 2000;
  const date = y + '-' + pad(m) + '-' + pad(d);
  if (!validDate(date) || y < 1970 || h > 23 || mi > 59 || s > 60) return null;
  return {date, time: pad(h) + ':' + pad(mi), ms: new Date(y, m - 1, d, h, mi, s).getTime()};
}
// Dates and times as written, in the local time they were logged in (a trailing time zone is ignored, as the apps show it).
// order is 'dmy' or 'mdy' for numeric dates like 03/04/2024; detectOrder() works it out from a whole column.
const TIME = /(\d{1,2})[:h.](\d{2})(?:[:.](\d{2}))?(?:[.,]\d+)?\s*(?:([ap])\.?\s?m\b\.?)?/i;
function timeOf(str) {
  const t = String(str).match(TIME);
  if (!t) return [0, 0, 0];
  let h = +t[1];
  if (t[4]) {
    if (h > 12 || h < 1) return null;
    h = (h % 12) + (t[4].toLowerCase() === 'p' ? 12 : 0);
  }
  return [h, +t[2], +(t[3] || 0)];
}
export function parseDateTime(v, order = 'dmy') {
  const s = String(v ?? '').trim();
  if (!s || s.length > 80) return null;
  if (/^\d{10}(\d{3})?$/.test(s)) {
    const d = new Date(s.length === 13 ? +s : +s * 1000);
    return dateFrom(d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes());
  }
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/);
  if (m) {
    const t = timeOf(s.slice(m[0].length));
    return t && dateFrom(+m[1], +m[2], +m[3], ...t);
  }
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})(?!\d)/);
  if (m) {
    const t = timeOf(s.slice(m[0].length));
    if (!t) return null;
    const a = +m[1],
      b = +m[2];
    return order === 'mdy' ? dateFrom(+m[3], a, b, ...t) : dateFrom(+m[3], b, a, ...t);
  }
  const tm = s.match(TIME),
    t = timeOf(s);
  if (!t) return null;
  const words = (tm ? s.slice(0, tm.index) + ' ' + s.slice(tm.index + tm[0].length) : s).split(/[\s,]+/).filter(Boolean);
  let month = 0,
    year = 0,
    day = 0;
  for (const w of words) {
    if (/^\d{4}$/.test(w)) year = +w;
    else if (/^\d{1,2}(\.|st|nd|rd|th)?$/i.test(w) && !day) day = parseInt(w);
    else if (!month && /[a-z\u00c0-\u024f]/i.test(w)) month = monthOf(w);
  }
  return month && year && day ? dateFrom(year, month, day, ...t) : null;
}
// Day-first or month-first, from the numeric dates in a column: a first part over 12 means day-first, a second part over 12 month-first.
// Returns {order, ambiguous} where ambiguous means no date decided it (every day was 12 or less).
export function detectOrder(values, fallback = 'dmy') {
  let dmy = 0,
    mdy = 0,
    numeric = 0;
  for (const v of values) {
    const m = String(v ?? '')
      .trim()
      .match(/^(\d{1,2})[./-](\d{1,2})[./-]\d{2,4}/);
    if (!m) continue;
    numeric++;
    if (+m[1] > 12) dmy++;
    if (+m[2] > 12) mdy++;
  }
  return {order: dmy >= mdy ? (dmy ? 'dmy' : mdy ? 'mdy' : fallback) : 'mdy', ambiguous: numeric > 0 && !dmy && !mdy};
}
// "1h 5m", "45m", "1:02:00", "3720" (seconds), "62 min" to minutes.
export function parseDuration(v) {
  const s = String(v ?? '')
    .trim()
    .toLowerCase();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return +s / 60;
  let m = s.match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
  if (m) return m[3] !== undefined ? +m[1] * 60 + +m[2] + +m[3] / 60 : +m[1] + +m[2] / 60;
  let total = 0,
    found = false;
  for (const [, n, u] of s.matchAll(/(\d+(?:[.,]\d+)?)\s*(h|hr|hrs|hours?|m|min|mins|minutes?|s|sec|secs|seconds?)\b/g)) {
    found = true;
    const x = parseNumber(n);
    total += u.startsWith('h') ? x * 60 : u.startsWith('s') ? x / 60 : x;
  }
  return found ? total : null;
}
// A stable, short id from text: two 32-bit FNV-style hashes in base 36. Only letters and digits, so it passes the journal's id rule.
export function hashId(s) {
  let a = 0x811c9dc5,
    b = 0x9747b28c;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b ^ c, 0x5bd1e995);
    b ^= b >>> 13;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
const norm = h => strip(h).replace(/\s+/g, ' ').trim();
function columns(header) {
  const h = header.map(norm);
  return {
    h,
    find: (...tests) => {
      for (const t of tests) {
        const i = h.findIndex(x => (typeof t === 'string' ? x === t : t.test(x)));
        if (i > -1) return i;
      }
      return -1;
    }
  };
}

// ---------- Detection ----------

export const FORMATS = {
  strong: 'Strong workouts',
  hevy: 'Hevy workouts',
  mfp: 'MyFitnessPal nutrition',
  weights: 'Weigh-ins',
  apple: 'Apple Health'
};
// Works out a CSV's format from its header row. Returns a FORMATS key or null.
export function detectCSV(header) {
  const {h} = columns(header),
    has = x => h.includes(x);
  if (has('exercise_title') && has('start_time')) return 'hevy';
  if (has('exercise name') && (has('set order') || has('workout name'))) return 'strong';
  if (has('date') && has('meal') && has('calories')) return 'mfp';
  if (weightColumns(header).weight > -1 && weightColumns(header).date > -1) return 'weights';
  return null;
}

// ---------- Workouts: Strong and Hevy ----------

// No prototype, so a name such as "constructor" is not found by the lookup.
const KIND = {
  __proto__: null,
  w: 'warmup',
  warmup: 'warmup',
  'warm up': 'warmup',
  'warm-up': 'warmup',
  d: 'drop',
  dropset: 'drop',
  'drop set': 'drop',
  drop: 'drop',
  f: 'failure',
  failure: 'failure',
  normal: 'normal'
};
const unitOf = (header, fallback) =>
  /\((kg|kgs)\)|_kg$|\bkg\b/.test(header) ? 'kg' : /\((lb|lbs)\)|_lbs?$|\blbs?\b/.test(header) ? 'lb' : fallback;
const distOf = (header, fallback) =>
  /\(m\)|_m$|meters|metres/.test(header) ? 'm' : /\(km\)|_km$/.test(header) ? 'km' : /\(mi\)|_miles?$|miles/.test(header) ? 'mi' : fallback;
const distWord = (w, fallback) => {
  w = norm(w);
  return /^(m|meters?|metres?)$/.test(w) ? 'm' : /^(km|kilomet)/.test(w) ? 'km' : /^(mi|miles?)$/.test(w) ? 'mi' : fallback;
};
const toKg = (n, unit) => (unit === 'lb' ? lbToKg(n) : n),
  toMetres = (n, unit) => (unit === 'm' ? n : unit === 'mi' ? n * 1609.344 : n * 1000);

// Strong: one row per set, comma- or semicolon-separated (Android writes ;). Columns: Date, Workout Name, Duration (or Workout Duration),
// Exercise Name, Set Order (1, 2…, W warm-up, D drop, F failure; "Rest Timer" and "Note" rows), Weight (+ Weight Unit in older exports),
// Reps, Distance (+ Distance Unit), Seconds, Notes, Workout Notes, RPE. Newer exports have no unit column: weights are in the units the
// app was set to, so options.weightUnit says which (the preview asks when the file doesn't).
function parseStrong(rows, options = {}) {
  const header = rows[0],
    {h, find} = columns(header),
    c = {
      date: find('date'),
      name: find('workout name'),
      duration: find('duration', 'workout duration', 'duration (sec)', /^duration/),
      exercise: find('exercise name'),
      order: find('set order'),
      weight: find('weight', /^weight \(/),
      wunit: find('weight unit'),
      reps: find('reps'),
      rpe: find('rpe'),
      distance: find('distance', /^distance \(/),
      dunit: find('distance unit'),
      seconds: find('seconds'),
      notes: find('notes'),
      wnotes: find('workout notes')
    };
  if (c.date < 0 || c.exercise < 0) throw Error('This Strong file has no Date or Exercise Name column.');
  const headerUnit = c.weight > -1 ? unitOf(h[c.weight], '') : '',
    known = c.wunit > -1 || !!headerUnit,
    weightUnit = headerUnit || options.weightUnit || (options.profileUnit === 'imperial' ? 'lb' : 'kg'),
    headerDist = c.distance > -1 ? distOf(h[c.distance], '') : '',
    distUnit = headerDist || options.distUnit || (weightUnit === 'lb' ? 'mi' : 'km');
  const {order, ambiguous} = detectOrder(
    rows.slice(1).map(r => r[c.date]),
    options.dateOrder
  );
  const problems = [],
    byKey = new Map();
  rows.slice(1).forEach((r, i) => {
    const line = i + 2,
      cell = k => (c[k] > -1 ? String(r[c[k]] ?? '').trim() : '');
    const when = parseDateTime(cell('date'), options.dateOrder || order);
    if (!when) {
      problems.push({line, reason: 'unreadable date “' + cell('date').slice(0, 30) + '”'});
      return;
    }
    const so = cell('order').toLowerCase(),
      key = cell('date') + '|' + cell('name');
    let w = byKey.get(key);
    if (!w) {
      w = {
        key,
        name: cell('name'),
        when,
        duration: c.duration > -1 ? parseDuration(cell('duration')) : null,
        notes: cell('wnotes'),
        exercises: []
      };
      byKey.set(key, w);
    }
    const exName = cell('exercise');
    if (!exName) {
      problems.push({line, reason: 'no exercise name'});
      return;
    }
    let ex = w.exercises.at(-1);
    if (!ex || ex.name !== exName) {
      ex = {name: exName, notes: [], superset: '', sets: []};
      w.exercises.push(ex);
    }
    if (so === 'note') {
      if (cell('notes')) ex.notes.push(cell('notes'));
      return;
    }
    if (so.startsWith('rest')) return;
    const kind = /^\d+$/.test(so) || !so ? 'normal' : KIND[so] || 'normal',
      wu = c.wunit > -1 ? (/lb/i.test(cell('wunit')) ? 'lb' : 'kg') : weightUnit,
      du = c.dunit > -1 ? distWord(cell('dunit'), distUnit) : distUnit;
    const kg = parseNumber(cell('weight')),
      dist = parseNumber(cell('distance'));
    ex.sets.push({
      kind,
      kg: kg === null ? null : toKg(kg, wu),
      reps: parseNumber(cell('reps'), {int: true}),
      seconds: parseNumber(cell('seconds')),
      metres: dist === null ? null : toMetres(dist, du),
      rpe: parseNumber(cell('rpe')),
      line
    });
    if (cell('notes') && !ex.notes.includes(cell('notes'))) ex.notes.push(cell('notes'));
  });
  return {
    kind: 'strong',
    workouts: [...byKey.values()],
    problems,
    units: {weight: weightUnit, known, dist: distUnit, distKnown: c.dunit > -1 || !!headerDist},
    dates: {order: options.dateOrder || order, ambiguous}
  };
}

// Hevy: one row per set. Columns: title, start_time, end_time, description, exercise_title, superset_id, exercise_notes, set_index, set_type
// (normal, warmup, dropset, failure), weight_kg or weight_lbs, reps, distance_km or distance_miles, duration_seconds, rpe. Times are written
// like "15 Jan 2024, 18:02" (or "Jan 15, 2024, 6:02 PM"), with month names in the app's language.
function parseHevy(rows, options = {}) {
  const header = rows[0],
    {h, find} = columns(header),
    c = {
      title: find('title'),
      start: find('start_time'),
      end: find('end_time'),
      description: find('description'),
      exercise: find('exercise_title'),
      superset: find('superset_id'),
      exNotes: find('exercise_notes'),
      type: find('set_type'),
      weight: find('weight_kg', 'weight_lbs', 'weight_lb', /^weight/),
      reps: find('reps'),
      distance: find('distance_km', 'distance_miles', 'distance_meters', 'distance_m', /^distance/),
      seconds: find('duration_seconds', /^duration/),
      rpe: find('rpe')
    };
  if (c.start < 0 || c.exercise < 0) throw Error('This Hevy file has no start_time or exercise_title column.');
  const weightUnit = c.weight > -1 ? unitOf(h[c.weight], 'kg') : 'kg',
    distUnit = c.distance > -1 ? distOf(h[c.distance], 'km') : 'km',
    {order} = detectOrder(
      rows.slice(1).map(r => r[c.start]),
      options.dateOrder
    );
  const problems = [],
    byKey = new Map();
  rows.slice(1).forEach((r, i) => {
    const line = i + 2,
      cell = k => (c[k] > -1 ? String(r[c[k]] ?? '').trim() : '');
    const when = parseDateTime(cell('start'), options.dateOrder || order);
    if (!when) {
      problems.push({line, reason: 'unreadable start time “' + cell('start').slice(0, 30) + '”'});
      return;
    }
    const key = cell('start') + '|' + cell('title');
    let w = byKey.get(key);
    if (!w) {
      const end = parseDateTime(cell('end'), options.dateOrder || order),
        minutes = end ? (end.ms - when.ms) / 60000 : null;
      w = {
        key,
        name: cell('title'),
        when,
        duration: minutes > 0 && minutes < 1440 ? minutes : null,
        notes: cell('description'),
        exercises: [],
        supersets: new Map()
      };
      byKey.set(key, w);
    }
    const exName = cell('exercise');
    if (!exName) {
      problems.push({line, reason: 'no exercise title'});
      return;
    }
    let ex = w.exercises.at(-1);
    if (!ex || ex.name !== exName) {
      const sid = cell('superset');
      let label = '';
      if (sid !== '') {
        if (!w.supersets.has(sid)) w.supersets.set(sid, String.fromCharCode(65 + (w.supersets.size % 26)));
        label = w.supersets.get(sid);
      }
      ex = {name: exName, notes: cell('exNotes') ? [cell('exNotes')] : [], superset: label, sets: []};
      w.exercises.push(ex);
    }
    const kg = parseNumber(cell('weight')),
      dist = parseNumber(cell('distance'));
    ex.sets.push({
      kind: KIND[cell('type').toLowerCase()] || 'normal',
      kg: kg === null ? null : toKg(kg, weightUnit),
      reps: parseNumber(cell('reps'), {int: true}),
      seconds: parseNumber(cell('seconds')),
      metres: dist === null ? null : toMetres(dist, distUnit),
      rpe: parseNumber(cell('rpe')),
      line
    });
  });
  for (const w of byKey.values()) delete w.supersets;
  return {
    kind: 'hevy',
    workouts: [...byKey.values()],
    problems,
    units: {weight: weightUnit, known: true, dist: distUnit, distKnown: true},
    dates: {order, ambiguous: false}
  };
}

// ---------- Exercise names ----------

// Names from other apps put equipment in brackets ("Bench Press (Dumbbell)"); these words pick the equipment and are left out of the name match.
// No prototype, so a name such as "constructor" is not found by the lookup.
const EQUIPMENT = {
  __proto__: null,
  barbell: 'barbell',
  bb: 'barbell',
  ez: 'barbell',
  ezbar: 'barbell',
  olympic: 'barbell',
  trap: 'barbell',
  hex: 'barbell',
  dumbbell: 'dumbbell',
  db: 'dumbbell',
  kettlebell: 'kettlebell',
  kb: 'kettlebell',
  cable: 'cable',
  rope: 'cable',
  pulley: 'cable',
  machine: 'machine',
  smith: 'machine',
  lever: 'machine',
  selectorized: 'machine',
  hammer_strength: 'machine',
  band: 'band',
  banded: 'band',
  resistance: 'band',
  bodyweight: 'bodyweight',
  bw: 'bodyweight'
};
const FILLER = new Set([
  'the',
  'a',
  'an',
  'with',
  'on',
  'of',
  'and',
  'to',
  'in',
  'bar',
  'grip',
  'v',
  'wide',
  'medium',
  'handle',
  'attachment',
  'plate',
  'loaded',
  'station',
  'variation',
  'version',
  'alternating',
  'alternate',
  'weighted',
  'straight_bar',
  'exercise',
  'movement'
]);
// Phrases rewritten before matching, so each app's spelling meets the library's.
const PHRASES = [
  [/\bpull[\s-]?ups?\b|\bpullups?\b/g, 'pull up'],
  [/\bchin[\s-]?ups?\b/g, 'chin up'],
  [/\b(push|press)[\s-]?ups?\b/g, 'push up'],
  [/\bsit[\s-]?ups?\b/g, 'sit up'],
  [/\bstep[\s-]?ups?\b/g, 'step up'],
  [/\bpull[\s-]downs?\b/g, 'pulldown'],
  [/\bpush[\s-]downs?\b/g, 'pushdown'],
  [/\bmilitary press\b|\bohp\b/g, 'overhead press'],
  [/\bstiff[\s-]?legg?(ed)? deadlifts?\b|\bsldl\b|\brdl\b/g, 'romanian deadlift'],
  [/\bskull[\s-]?crushers?\b/g, 'skull crusher'],
  [/\bbutterfly\b|\bpec[\s-]?dec[k]?\b/g, 'pec deck'],
  [/\b(back )?hyper[\s-]?extensions?\b|\b45 degree back extension\b/g, 'back extension'],
  [/\babductors?\b/g, 'hip abduction'],
  [/\badductors?\b/g, 'hip adduction'],
  [/\btreadmill\b|\bjog(ging)?\b|\brun\b/g, 'running'],
  [/\b(stationary |spin |exercise )?bike\b|\bspinning\b|\bcycle\b/g, 'cycling'],
  [/\browing machine\b|\brower\b|\b(ergometer|erg)\b/g, 'rowing'],
  [/\bwalk\b/g, 'walking'],
  [/\bswim\b/g, 'swimming'],
  [/\bfarmers?'?s? (walk|carry)\b/g, 'farmer carry'],
  [/\bbent[\s-]over\b/g, 'bent over'],
  [/\bsmith machine\b/g, 'smith'],
  [/\bhammer strength\b/g, 'hammer_strength'],
  [/\bstraight bar\b/g, 'straight_bar'],
  [/\bez[\s-]bar\b/g, 'ez'],
  [/\btrap[\s-]bar\b|\bhex[\s-]bar\b/g, 'trap'],
  [/\bone[\s-]arm\b|\bsingle[\s-]arm\b/g, 'single arm'],
  [/\bone[\s-]leg\b|\bsingle[\s-]leg\b/g, 'single leg'],
  [/\bflyes?\b|\bflys\b|\bflies\b/g, 'fly'],
  [/\bcrossovers?\b/g, 'crossover fly'],
  [/\bbody[\s-]weight\b/g, 'bodyweight'],
  [/\bdumbbells\b/g, 'dumbbell'],
  [/\bt[\s-]bar\b/g, 'tbar']
];
const stem = t =>
  t.length <= 3
    ? t
    : t.endsWith('ies')
      ? t.slice(0, -3) + 'y'
      : /(ch|sh|ss|x)es$/.test(t)
        ? t.slice(0, -2)
        : t.endsWith('ss')
          ? t
          : t.endsWith('s')
            ? t.slice(0, -1)
            : t;
// Splits a name into the words that matter and the equipment it names.
function nameParts(name) {
  let s = strip(name)
    .replace(/[’'`]/g, '')
    .replace(/[()[\]{}_/,:+&-]/g, ' ');
  for (const [re, to] of PHRASES) s = s.replace(re, to);
  const words = s.split(/\s+/).filter(Boolean),
    equipment = new Set(),
    core = [];
  for (const w of words) {
    if (EQUIPMENT[w]) {
      equipment.add(EQUIPMENT[w]);
      continue;
    }
    if (FILLER.has(w)) continue;
    const t = stem(w);
    if (!core.includes(t)) core.push(t);
  }
  return {core, equipment: [...equipment]};
}
const MAIN_EQUIPMENT = ['barbell', 'dumbbell', 'kettlebell', 'cable', 'machine', 'band', 'bodyweight'];
const library = exercises.map((e, index) => ({
  e,
  index,
  names: [e.name, ...e.aliases].map(nameParts),
  equipment: e.equipment.filter(x => MAIN_EQUIPMENT.includes(x))
}));
// A few common names whose best match a word count can't settle (Strong's and Hevy's spellings).
// No prototype, so a name such as "constructor" is not found by the lookup.
const CURATED = {
  __proto__: null,
  'squat|barbell': 'barbell-squat',
  'squat|': 'barbell-squat',
  'back squat|': 'barbell-squat',
  'squat|dumbbell': 'dumbbell-squat',
  'squat|machine': 'smith-squat',
  'squat|bodyweight': 'bodyweight-squat',
  'squat|kettlebell': 'kettlebell-goblet-squat',
  'deadlift|': 'deadlift',
  'deadlift|barbell': 'deadlift',
  'lunge|': 'reverse-lunge',
  'lunge|bodyweight': 'reverse-lunge',
  'lunge|dumbbell': 'dumbbell-reverse-lunge',
  'lunge|barbell': 'barbell-split-squat',
  'walking lunge|': 'walking-lunge',
  'calf raise|': 'standing-calf-raise',
  'standing calf raise|': 'standing-calf-raise',
  'calf raise|machine': 'standing-calf-machine',
  'standing calf raise|machine': 'standing-calf-machine',
  'seated calf raise|': 'seated-calf-raise',
  'leg curl|': 'leg-curl',
  'leg curl|machine': 'leg-curl',
  'row|barbell': 'barbell-row',
  'row|dumbbell': 'dumbbell-row',
  'row|cable': 'cable-row',
  'seated row|': 'cable-row',
  'seated row|cable': 'cable-row',
  'seated row|machine': 'machine-row',
  'bicep curl|': 'dumbbell-curl',
  'curl|': 'dumbbell-curl',
  'bicep curl|barbell': 'barbell-curl',
  'bicep curl|cable': 'cable-curl',
  'bicep curl|machine': 'machine-curl',
  'tricep pushdown|': 'triceps-pushdown',
  'tricep pushdown|cable': 'triceps-pushdown',
  'tricep rope pushdown|': 'triceps-pushdown',
  'tricep rope pushdown|cable': 'triceps-pushdown',
  'tricep extension|dumbbell': 'overhead-triceps',
  'tricep extension|cable': 'cable-overhead-triceps',
  'tricep extension|': 'overhead-triceps',
  'tricep extension|barbell': 'skull-crusher',
  'overhead tricep extension|': 'overhead-triceps',
  'shoulder press|': 'dumbbell-shoulder-press',
  'shoulder press|dumbbell': 'dumbbell-shoulder-press',
  'seated shoulder press|dumbbell': 'dumbbell-shoulder-press',
  'overhead press|': 'overhead-press',
  'overhead press|dumbbell': 'standing-dumbbell-press',
  'seated overhead press|dumbbell': 'dumbbell-shoulder-press',
  'shoulder press|machine': 'machine-shoulder-press',
  'chest press|': 'machine-chest-press',
  'chest fly|': 'dumbbell-fly',
  'chest fly|dumbbell': 'dumbbell-fly',
  'chest fly|cable': 'cable-fly',
  'chest fly|machine': 'pec-deck',
  'cable fly|': 'cable-fly',
  'crossover fly|': 'cable-fly',
  'crossover fly|cable': 'cable-fly',
  'fly|cable': 'cable-fly',
  'fly|dumbbell': 'dumbbell-fly',
  'reverse fly|': 'rear-delt-fly',
  'reverse fly|dumbbell': 'rear-delt-fly',
  'reverse fly|cable': 'cable-rear-delt-fly',
  'reverse fly|machine': 'reverse-pec-deck',
  'rear delt reverse fly|dumbbell': 'rear-delt-fly',
  'rear delt fly|machine': 'reverse-pec-deck',
  'lateral raise|': 'lateral-raise',
  'lateral raise|cable': 'cable-lateral-raise',
  'lateral raise|machine': 'machine-lateral-raise',
  'shrug|': 'shrug',
  'shrug|barbell': 'barbell-shrug',
  'hip thrust|': 'hip-thrust',
  'hip thrust|dumbbell': 'dumbbell-hip-thrust',
  'leg press|': 'leg-press',
  'leg press|machine': 'leg-press',
  'incline bench press|': 'incline-bench-press',
  'incline bench press|dumbbell': 'incline-dumbbell-press',
  'incline press|dumbbell': 'incline-dumbbell-press',
  'bench press|': 'bench-press',
  'bench press|barbell': 'bench-press',
  'bench press|dumbbell': 'dumbbell-bench',
  'bench press|machine': 'machine-chest-press',
  'bench press|cable': 'cable-chest-press',
  'pull up|': 'pull-up',
  'pull up assisted|': 'assisted-pull-up-machine',
  'pull up assisted|machine': 'assisted-pull-up-machine',
  'pull up assisted|band': 'assisted-pull-up',
  'assisted pull up|': 'assisted-pull-up-machine',
  'assisted pull up|machine': 'assisted-pull-up-machine',
  'assisted pull up|band': 'assisted-pull-up',
  'pull up|band': 'assisted-pull-up',
  'chin up|': 'chin-up',
  'lat pulldown|': 'lat-pulldown',
  'lat pulldown|cable': 'lat-pulldown',
  'lat pulldown|machine': 'lat-pulldown',
  'face pull|': 'face-pull',
  'face pull|cable': 'face-pull',
  'preacher curl|': 'dumbbell-preacher-curl',
  'preacher curl|machine': 'machine-curl',
  'hammer curl|': 'hammer-curl',
  'hammer curl|cable': 'cable-hammer-curl',
  'good morning|': 'good-morning',
  'plank|': 'plank',
  'crunch|': 'crunch',
  'crunch|cable': 'cable-crunch',
  'crunch|machine': 'machine-crunch',
  'running|': 'running',
  'cycling|': 'cycling',
  'rowing|': 'rowing',
  'rowing|machine': 'rowing',
  'cycling|machine': 'cycling',
  'running|machine': 'running',
  'walking|': 'walking',
  'swimming|': 'swimming',
  'farmer carry|': 'farmer-carry',
  'farmer carry|kettlebell': 'kettlebell-carry',
  'back extension|': 'back-extension',
  'hip abduction|': 'machine-hip-abduction',
  'hip abduction|machine': 'machine-hip-abduction',
  'hip adduction|': 'machine-hip-adduction',
  'hip adduction|machine': 'machine-hip-adduction',
  'leg extension|': 'leg-extension',
  'leg extension|machine': 'leg-extension',
  'romanian deadlift|': 'romanian-deadlift',
  'push up|': 'push-up',
  'skull crusher|': 'skull-crusher',
  'skull crusher|dumbbell': 'dumbbell-skull-crusher',
  'upright row|': 'dumbbell-upright-row',
  'arnold press|': 'arnold-press',
  'goblet squat|': 'goblet-squat',
  'goblet squat|kettlebell': 'kettlebell-goblet-squat',
  'bulgarian split squat|': 'bulgarian-split-squat',
  'split squat|': 'split-squat',
  'hack squat|': 'hack-squat',
  'hack squat|machine': 'hack-squat',
  'front squat|': 'front-squat',
  'kettlebell swing|': 'kettlebell-swing',
  'swing|kettlebell': 'kettlebell-swing',
  'sit up|': 'sit-up',
  'hanging leg raise|': 'hanging-leg-raise',
  'hanging knee raise|': 'hanging-knee-raise',
  'leg raise|': 'lying-leg-raise',
  'bent over row|': 'barbell-row',
  'bent over row|barbell': 'barbell-row',
  'bent over row|dumbbell': 'bent-over-dumbbell-row',
  'bent over single arm row|dumbbell': 'dumbbell-row',
  'single arm row|dumbbell': 'dumbbell-row',
  'pendlay row|': 'pendlay-row',
  'glute bridge|': 'glute-bridge',
  'dead bug|': 'dead-bug',
  'bird dog|': 'bird-dog',
  'pallof press|': 'pallof-press',
  'nordic curl|': 'nordic-curl',
  'nordic hamstring curl|': 'nordic-curl',
  'lying leg curl|': 'lying-leg-curl',
  'lying leg curl|machine': 'lying-leg-curl',
  'seated leg curl|': 'leg-curl',
  'seated leg curl|machine': 'leg-curl',
  'concentration curl|': 'concentration-curl',
  'concentration curl|dumbbell': 'concentration-curl',
  'wrist curl|': 'wrist-curl',
  'straight arm pulldown|': 'straight-arm-pulldown',
  'straight arm pulldown|cable': 'straight-arm-pulldown',
  'pullover|': 'dumbbell-pullover',
  'pullover|dumbbell': 'dumbbell-pullover',
  'incline curl|dumbbell': 'incline-dumbbell-curl',
  'reverse curl|': 'reverse-curl',
  'close grip bench press|': 'close-grip-bench',
  'close grip bench press|barbell': 'close-grip-bench',
  'close bench press|barbell': 'close-grip-bench',
  'close bench press|': 'close-grip-bench',
  'tricep kickback|': 'dumbbell-kickback',
  'tricep kickback|dumbbell': 'dumbbell-kickback',
  'kickback|dumbbell': 'dumbbell-kickback',
  'glute kickback|cable': 'cable-glute-kickback',
  'bench dip|': 'bench-dip',
  'side plank|': 'side-plank',
  'hollow hold|': 'hollow-hold',
  'hollow body hold|': 'hollow-hold',
  'reverse crunch|': 'reverse-crunch',
  'woodchop|cable': 'cable-woodchop',
  'single leg romanian deadlift|': 'single-leg-rdl',
  'single leg romanian deadlift|dumbbell': 'single-leg-rdl',
  'romanian deadlift|dumbbell': 'dumbbell-rdl',
  'romanian deadlift|kettlebell': 'kettlebell-rdl',
  'deadlift|dumbbell': 'dumbbell-deadlift',
  'deadlift|kettlebell': 'kettlebell-deadlift',
  'overhead press|machine': 'machine-shoulder-press',
  'overhead press|kettlebell': 'kettlebell-press',
  'press|kettlebell': 'kettlebell-press',
  'landmine press|': 'landmine-press',
  'step up|': 'step-up',
  'step up|bodyweight': 'bodyweight-step-up',
  'incline press|machine': 'machine-incline-press',
  'incline chest press|machine': 'machine-incline-press',
  'chest press|machine': 'machine-chest-press',
  'pec deck|': 'pec-deck',
  'pec deck|machine': 'pec-deck',
  'reverse pec deck|': 'reverse-pec-deck',
  'calf press|': 'calf-press',
  'calf press|machine': 'calf-press',
  'calf raise|dumbbell': 'dumbbell-calf-raise',
  'glute ham raise|': 'nordic-curl',
  'inverted row|': 'inverted-row',
  'tbar row|': 'barbell-row',
  'row|machine': 'machine-row',
  'chest supported row|dumbbell': 'chest-supported-row',
  'chest supported row|': 'chest-supported-row'
};
// Share of the name's words found (weighted most), plus share of the library name covered. A name with a word the library name lacks
// ("Decline", "Sumo") scores lower and is never a confident match, so the preview asks about it.
function tokenScore(q, n) {
  if (!q.length || !n.length) return [0, false];
  let hit = 0;
  for (const w of q) if (n.some(t => t === w || (w.length >= 5 && t.length >= 5 && oneOff(w, t)))) hit++;
  const s = (hit / q.length) * 0.65 + (hit / n.length) * 0.35;
  return hit === q.length ? [s, true] : [s * 0.8, false];
}
function oneOff(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0,
    j = 0,
    edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}
// Ranks the library for a name from another app. Returns [{id, score}] best first; a score of 0.8 or more is a confident match.
export function rankExercises(name, limit = 3) {
  const q = nameParts(name),
    eq = q.equipment,
    key = q.core.join(' '),
    curated =
      CURATED[key + '|' + (eq.find(x => x !== 'bodyweight') || eq[0] || '')] ||
      CURATED[key + '|' + (eq[0] || '')] ||
      (eq.length === 1 ? null : CURATED[key + '|']);
  const scored = library.map(x => {
    let best = 0,
      full = false;
    for (const n of x.names) {
      const [s, all] = n.core.join(' ') === key ? [1, true] : tokenScore(q.core, n.core);
      if (s > best) {
        best = s;
        full = all;
      }
    }
    if (eq.length) best += eq.some(e => x.equipment.includes(e)) ? 0.2 : x.equipment.length ? -0.25 : 0;
    else if (x.names[0].equipment.length) best -= 0.03;
    if (!full) best = Math.min(best, 0.75);
    if (x.e.id === curated) best = Math.max(best, 1.3);
    return {id: x.e.id, score: best, index: x.index};
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  let out = scored.filter(x => x.score > 0).slice(0, limit);
  // Nothing shares a word: fall back to the app's own search (it knows typos and muscle names) for suggestions only.
  if (!out.length || out[0].score < 0.3) {
    const found = searchExercises(exercises, q.core.join(' '))
      .slice(0, limit)
      .map(e => ({id: e.id, score: 0.3}));
    out = [...out, ...found]
      .filter((x, i, a) => a.findIndex(y => y.id === x.id) === i)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }
  return out.map(({id, score}) => ({id, score: round(Math.min(score, 1.3), 2)}));
}
export const CONFIDENT = 0.8,
  LIKELY = 0.55;
// The starting choice for each name: a remembered choice first, then a confident or likely match; anything weaker starts as skipped.
// Returns {name: {id, status, suggestions, sets, workouts}} where status is remembered, confident, likely or unmatched.
export function matchNames(workouts, remembered = {}) {
  const out = Object.create(null);
  for (const w of workouts) {
    const seen = new Set();
    for (const ex of w.exercises) {
      const m = out[ex.name] || (out[ex.name] = {sets: 0, workouts: 0});
      m.sets += ex.sets.length;
      if (!seen.has(ex.name)) {
        m.workouts++;
        seen.add(ex.name);
      }
    }
  }
  for (const [name, m] of Object.entries(out)) {
    const suggestions = rankExercises(name),
      key = memoryKey(name),
      r = key && Object.hasOwn(remembered, key) ? remembered[key] : undefined;
    m.suggestions = suggestions;
    if (r === 'skip' || (r && exerciseById(r))) {
      m.id = r;
      m.status = 'remembered';
    } else {
      const top = suggestions[0];
      m.id = top && top.score >= LIKELY ? top.id : 'skip';
      m.status = top && top.score >= CONFIDENT ? 'confident' : top && top.score >= LIKELY ? 'likely' : 'unmatched';
    }
  }
  return out;
}
// A remembered name's key. Names that are object property names (__proto__, constructor) are never remembered.
export const memoryKey = name => {
  const k = strip(name).replace(/\s+/g, ' ').trim().slice(0, 120);
  return ['__proto__', 'prototype', 'constructor'].includes(k) ? null : k;
};

// ---------- Nutrition: MyFitnessPal ----------

// MyFitnessPal's Nutrition export (Reports → Export): one row per meal per day. Columns: Date, Meal, Calories, Fat (g), Saturated Fat,
// Polyunsaturated Fat, Monounsaturated Fat, Trans Fat, Cholesterol, Sodium (mg), Potassium, Carbohydrates (g), Fiber, Sugar,
// Protein (g), Vitamin A, Vitamin C, Calcium, Iron, Note. Older exports add a Food column with one row per food; both are read.
// Sodium and potassium (mg), sugar and saturated fat (g) are read as extended nutrients. Vitamin A, Vitamin C, Calcium and Iron are
// left out: MyFitnessPal exports them as percentages of a Daily Value whose reference amount has changed over the years.
function parseMFP(rows, options = {}) {
  const {find} = columns(rows[0]),
    c = {
      date: find('date'),
      meal: find('meal'),
      food: find('food', 'food name', 'name'),
      kcal: find('calories', 'calories (kcal)', 'energy (kcal)'),
      fat: find('fat (g)', 'fat', 'total fat (g)'),
      carbs: find('carbohydrates (g)', 'carbohydrates', 'carbs (g)', 'carbs'),
      protein: find('protein (g)', 'protein'),
      fiber: find('fiber', 'fiber (g)', 'fibre', 'fibre (g)'),
      sodium: find('sodium (mg)', 'sodium'),
      potassium: find('potassium (mg)', 'potassium'),
      sugars: find('sugar', 'sugars', 'sugar (g)', 'sugars (g)'),
      satFat: find('saturated fat', 'saturated fat (g)'),
      note: find('note', 'notes')
    };
  if (c.date < 0 || c.kcal < 0) throw Error('This MyFitnessPal file has no Date or Calories column.');
  const {order, ambiguous} = detectOrder(
      rows.slice(1).map(r => r[c.date]),
      options.dateOrder
    ),
    problems = [],
    entries = [],
    seen = new Map();
  rows.slice(1).forEach((r, i) => {
    const line = i + 2,
      cell = k => (c[k] > -1 ? String(r[c[k]] ?? '').trim() : '');
    const when = parseDateTime(cell('date'), options.dateOrder || order);
    if (!when) {
      problems.push({line, reason: 'unreadable date “' + cell('date').slice(0, 30) + '”'});
      return;
    }
    const mealText = cell('meal'),
      lower = mealText.toLowerCase();
    if (/^totals?$/.test(lower) || /^totals?$/i.test(cell('food'))) return;
    const kcal = parseNumber(cell('kcal'), {int: true});
    if (!(kcal >= 0.5)) {
      if (kcal === null) problems.push({line, reason: 'no calories'});
      return;
    }
    const meal = /^breakfast|^fr[uü]hst|^petit|^desayuno|^colazione/.test(strip(lower))
      ? 'breakfast'
      : /^lunch|^mittag|^dejeuner|^almuerzo|^comida|^pranzo/.test(strip(lower))
        ? 'lunch'
        : /^dinner|^supper|^abend|^diner|^cena/.test(strip(lower))
          ? 'dinner'
          : /^snack|^zwischen|^collation|^merienda|^spuntino/.test(strip(lower))
            ? 'snack'
            : '';
    const food = cell('food'),
      base = when.date + '|' + lower + '|' + food,
      n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    entries.push({
      key: base + '|' + n,
      date: when.date,
      meal,
      mealLabel: mealText,
      description: food || (mealText || 'Food') + ' · MyFitnessPal',
      note: cell('note'),
      kcal,
      protein: parseNumber(cell('protein')),
      carbs: parseNumber(cell('carbs')),
      fat: parseNumber(cell('fat')),
      fiber: parseNumber(cell('fiber')),
      sodium: parseNumber(cell('sodium'), {int: true}),
      potassium: parseNumber(cell('potassium'), {int: true}),
      sugars: parseNumber(cell('sugars')),
      satFat: parseNumber(cell('satFat')),
      line
    });
  });
  return {kind: 'mfp', entries, problems, dates: {order, ambiguous}};
}

// ---------- Weigh-ins: CSV and Apple Health ----------

// Finds the date, weight and body-fat columns of a weigh-in spreadsheet (Withings, Google Fit's daily metrics, Fitbit, Garmin, a scale app).
function weightColumns(header) {
  const h = header.map(norm),
    bad = /lean|muscle|bone|water|hydration|target|goal|bmi|max|min|change|diff|delta|fat mass|fat-free|visceral/;
  const date = h.findIndex(
      x =>
        /^(date|day|time|timestamp|datetime|date ?time|start ?time|measured|datum|fecha|data|dato|date et heure)\b/.test(x) ||
        /\bdate\b/.test(x)
    ),
    weightScore = x =>
      bad.test(x)
        ? 0
        : /^(average weight|weight \(kg\)|weight \(lbs?\)|weight|body ?weight|body mass|weight_kg|weight_lb|weight_lbs)$/.test(x)
          ? 3
          : /weight|body mass|gewicht|poids|peso|vekt|vikt|massa/.test(x)
            ? 2
            : /^(kg|lbs?)$/.test(x)
              ? 1
              : 0,
    scores = h.map(weightScore),
    best = Math.max(0, ...scores),
    weight = best ? scores.indexOf(best) : -1,
    fat = h.findIndex(
      x =>
        /fat|fett|graisse|grasa|grasso|vet\b/.test(x) &&
        (/%|percent|ratio|pct|anteil/.test(x) || /^(body ?fat|fat)$/.test(x)) &&
        !/mass|weight|\(kg\)|\(lbs?\)/.test(x)
    ),
    fatMass = h.findIndex(x => /fat mass/.test(x) && !/free/.test(x));
  return {date, weight, fat, fatMass};
}
function parseWeights(rows, options = {}) {
  const header = rows[0],
    h = header.map(norm),
    c = weightColumns(header);
  if (c.date < 0 || c.weight < 0) throw Error('This file has no date or weight column.');
  const headerUnit = unitOf(h[c.weight], ''),
    values = rows
      .slice(1)
      .map(r => parseQuantity(r[c.weight]))
      .filter(Boolean),
    cellUnit = values.find(v => v.unit && v.unit !== '%')?.unit || '',
    sorted = values.map(v => v.n).sort((a, b) => a - b),
    median = sorted[sorted.length >> 1] || 0,
    guess = median >= 150 ? 'lb' : median && median < 70 ? 'kg' : options.profileUnit === 'imperial' ? 'lb' : 'kg',
    known = !!(headerUnit || cellUnit),
    unit = headerUnit || cellUnit || options.weightUnit || guess,
    fatMassUnit = c.fatMass > -1 ? unitOf(h[c.fatMass], unit) : unit;
  const {order, ambiguous} = detectOrder(
      rows.slice(1).map(r => r[c.date]),
      options.dateOrder
    ),
    problems = [],
    weights = [],
    fats = [];
  rows.slice(1).forEach((r, i) => {
    const line = i + 2,
      when = parseDateTime(r[c.date], options.dateOrder || order);
    if (!when) {
      if (String(r[c.date] ?? '').trim()) problems.push({line, reason: 'unreadable date “' + String(r[c.date]).trim().slice(0, 30) + '”'});
      return;
    }
    const q = parseQuantity(r[c.weight]);
    let kg = null;
    if (q) {
      const u = q.unit && q.unit !== '%' ? q.unit : unit;
      kg = u === 'lb' ? lbToKg(q.n) : u === 'st' ? q.n * 6.35029318 : u === 'g' ? q.n / 1000 : q.n;
      weights.push({date: when.date, t: when.ms, kg, line});
    }
    let pct = null;
    if (c.fat > -1) {
      const f = parseQuantity(r[c.fat]);
      if (f) pct = f.n <= 1 && f.n > 0 ? f.n * 100 : f.n;
    } else if (c.fatMass > -1 && kg) {
      const f = parseQuantity(r[c.fatMass]);
      if (f && f.n > 0) pct = (toKg(f.n, f.unit && f.unit !== '%' ? f.unit : fatMassUnit) / kg) * 100;
    }
    if (pct !== null) fats.push({date: when.date, t: when.ms, pct, line});
  });
  return {kind: 'weights', weights, fats, problems, units: {weight: unit, known, guess, median}, dates: {order, ambiguous}};
}

// Apple Health: Settings → Health → Export All Health Data gives export.zip, holding apple_health_export/export.xml. The XML is often
// hundreds of megabytes, so it is streamed in chunks and only BodyMass and BodyFatPercentage records are read; nothing else is kept.
// source is a File or Blob (export.xml or export.zip). onProgress(readBytes, totalBytes, found) is called after each chunk; signal cancels.
export async function scanAppleHealth(source, {onProgress = () => {}, signal} = {}) {
  const head = new Uint8Array(await source.slice(0, 4).arrayBuffer());
  let entry = null;
  if (head[0] === 0x50 && head[1] === 0x4b) {
    entry = (await zipEntries(source)).find(e => /(^|\/)export\.xml$/i.test(e.name));
    if (!entry) throw Error('This zip has no export.xml. Choose the export.zip that the Health app made.');
  }
  const bytes = entry ? await entry.blob() : source,
    total = bytes.size;
  let read = 0;
  const counter = new TransformStream({
    transform(chunk, ctl) {
      read += chunk.byteLength;
      ctl.enqueue(chunk);
    }
  });
  let stream = bytes.stream().pipeThrough(counter);
  if (entry?.method === 8) {
    if (typeof DecompressionStream !== 'function')
      throw Error('This browser can’t open zip files. Unzip export.zip and choose the export.xml inside it.');
    stream = stream.pipeThrough(new DecompressionStream('deflate-raw'));
  } else if (entry && entry.method !== 0)
    throw Error('This zip uses a compression method Kinetic can’t read. Unzip it and choose export.xml.');
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader(),
    weights = [],
    fats = [],
    sources = new Set();
  let carry = '',
    prologue = '',
    ok = false,
    records = 0;
  const take = tag => {
    if (!tag.startsWith('<Record')) return;
    const a = {};
    for (const [, k, v] of tag.matchAll(/\s([A-Za-z]+)="([^"]*)"/g))
      a[k] = v.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, e) => ({amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'"})[e]);
    const when = parseDateTime(a.startDate || a.creationDate),
      value = parseNumber(a.value);
    if (!when || value === null) return;
    records++;
    if (a.sourceName) sources.add(a.sourceName.slice(0, 60));
    if (a.type === 'HKQuantityTypeIdentifierBodyMass') {
      const u = (a.unit || 'kg').toLowerCase(),
        kg = u === 'lb' ? lbToKg(value) : u === 'st' ? value * 6.35029318 : u === 'g' ? value / 1000 : value;
      weights.push({date: when.date, t: when.ms, kg, source: a.sourceName || ''});
    } else if (a.type === 'HKQuantityTypeIdentifierBodyFatPercentage')
      fats.push({date: when.date, t: when.ms, pct: a.unit === '%' && value <= 1 ? value * 100 : value, source: a.sourceName || ''});
  };
  const re = /Identifier(BodyMass|BodyFatPercentage)"/g;
  try {
    for (;;) {
      if (signal?.aborted) throw Object.assign(Error('Import cancelled.'), {name: 'AbortError'});
      const {value, done} = await reader.read();
      if (done) break;
      let text = carry + value;
      if (!ok) {
        prologue += value.slice(0, 400000 - prologue.length);
        ok = /<!DOCTYPE HealthData|<HealthData\b/.test(prologue);
        if (!ok && prologue.length >= 400000) throw Error('This XML file isn’t an Apple Health export.');
      }
      re.lastIndex = 0;
      let m,
        last = 0,
        cut = -1;
      while ((m = re.exec(text))) {
        const start = text.lastIndexOf('<', m.index),
          end = text.indexOf('>', m.index);
        if (end === -1) {
          cut = start;
          break;
        }
        take(text.slice(start, end));
        last = end + 1;
        re.lastIndex = end + 1;
      }
      carry = cut > -1 ? text.slice(cut) : text.slice(Math.max(last, text.length - 256));
      if (carry.length > 1e6) carry = carry.slice(-256);
      onProgress(read, total, weights.length + fats.length);
    }
    if (!ok) throw Error('This XML file isn’t an Apple Health export.');
  } catch (error) {
    reader.cancel().catch(() => {});
    throw error;
  }
  return {
    kind: 'apple',
    weights,
    fats,
    problems: [],
    records,
    sources: [...sources].slice(0, 8),
    units: {weight: 'kg', known: true},
    dates: {ambiguous: false}
  };
}

// Lists a zip's files from its central directory (Zip64 offsets included) without reading the rest. Each entry has
// {name, method, size, blob()} where blob() gives the compressed bytes. Only the directory and local headers are read.
export async function zipEntries(file) {
  const size = file.size,
    tailLen = Math.min(size, 65557),
    tail = new DataView(await file.slice(size - tailLen).arrayBuffer()),
    broken = () => Error('This zip file is damaged or incomplete.');
  let eocd = -1;
  for (let i = tailLen - 22; i >= 0; i--)
    if (tail.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw broken();
  let cdSize = tail.getUint32(eocd + 12, true),
    cdOffset = tail.getUint32(eocd + 16, true);
  if (cdOffset === 0xffffffff || cdSize === 0xffffffff) {
    const loc = eocd - 20;
    if (loc < 0 || tail.getUint32(loc, true) !== 0x07064b50) throw broken();
    const off = Number(tail.getBigUint64(loc + 8, true)),
      z = new DataView(await file.slice(off, off + 56).arrayBuffer());
    if (z.byteLength < 56 || z.getUint32(0, true) !== 0x06064b50) throw broken();
    cdSize = Number(z.getBigUint64(40, true));
    cdOffset = Number(z.getBigUint64(48, true));
  }
  if (cdSize > 256 * 1024 * 1024 || cdOffset + cdSize > size) throw broken();
  const cd = new DataView(await file.slice(cdOffset, cdOffset + cdSize).arrayBuffer()),
    dec = new TextDecoder(),
    out = [];
  for (let p = 0; p + 46 <= cd.byteLength && cd.getUint32(p, true) === 0x02014b50 && out.length < 100000;) {
    const method = cd.getUint16(p + 10, true),
      comp = cd.getUint32(p + 20, true),
      uncomp = cd.getUint32(p + 24, true),
      nameLen = cd.getUint16(p + 28, true),
      extraLen = cd.getUint16(p + 30, true),
      commentLen = cd.getUint16(p + 32, true);
    let local = cd.getUint32(p + 42, true),
      compSize = comp,
      fullSize = uncomp;
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen));
    if (comp === 0xffffffff || uncomp === 0xffffffff || local === 0xffffffff) {
      for (let e = p + 46 + nameLen, end = e + extraLen; e + 4 <= end;) {
        const id = cd.getUint16(e, true),
          len = cd.getUint16(e + 2, true);
        if (id === 1) {
          let q = e + 4;
          if (uncomp === 0xffffffff) {
            fullSize = Number(cd.getBigUint64(q, true));
            q += 8;
          }
          if (comp === 0xffffffff) {
            compSize = Number(cd.getBigUint64(q, true));
            q += 8;
          }
          if (local === 0xffffffff) local = Number(cd.getBigUint64(q, true));
        }
        e += 4 + len;
      }
    }
    out.push({
      name,
      method,
      size: fullSize,
      blob: async () => {
        const lh = new DataView(await file.slice(local, local + 30).arrayBuffer());
        if (lh.byteLength < 30 || lh.getUint32(0, true) !== 0x04034b50) throw broken();
        const start = local + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
        return file.slice(start, start + compSize);
      }
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}
// A zip entry's bytes as a stream, decompressed (stored and deflated entries only).
async function zipStream(entry) {
  if (entry.method !== 8 && entry.method !== 0)
    throw Error('This zip uses a compression method Kinetic can’t read. Unzip it and choose the file inside.');
  const raw = (await entry.blob()).stream();
  if (entry.method === 0) return raw;
  if (typeof DecompressionStream !== 'function') throw Error('This browser can’t open zip files. Unzip it and choose the file inside.');
  return raw.pipeThrough(new DecompressionStream('deflate-raw'));
}
// The CSV files in a zip (MyFitnessPal emails one with a nutrition, an exercise and a measurement CSV), as {name, text}.
export async function zipCSVs(file) {
  const entries = (await zipEntries(file)).filter(e => /\.(csv|txt)$/i.test(e.name) && !/(^|\/)(__macosx|\.)/i.test(e.name)).slice(0, 20),
    out = [];
  for (const e of entries) {
    if (e.size > MAX_CSV) throw Error(e.name + ' is over 50 MB. Export a shorter date range.');
    const reader = (await zipStream(e)).getReader(),
      parts = [];
    let total = 0;
    for (;;) {
      const {value, done} = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_CSV) {
        reader.cancel().catch(() => {});
        throw Error(e.name + ' is over 50 MB. Export a shorter date range.');
      }
      parts.push(value);
    }
    const bytes = new Uint8Array(total);
    let at = 0;
    for (const p of parts) {
      bytes.set(p, at);
      at += p.byteLength;
    }
    out.push({name: e.name.split('/').pop(), text: decodeText(bytes)});
  }
  return out;
}

// ---------- Reading a file ----------

// Reads a CSV file into a parsed import. text is kept so the preview can read it again with other units or date order.
export function parseText(text, options = {}) {
  text = String(text).replace(/^\uFEFF/, '');
  const trimmed = text.trimStart();
  if (trimmed.startsWith('{')) {
    let json = null;
    try {
      json = JSON.parse(trimmed);
    } catch {
      /* Not JSON. */
    }
    if (json?.format === 'kinetic-backup')
      throw Error('This is a Kinetic backup. Open Settings → Backup and import and tap Restore a backup instead.');
    throw Error('This file isn’t a CSV export Kinetic can read.');
  }
  if (trimmed.startsWith('<')) throw Error('This looks like an XML file. Only Apple Health’s export.xml is supported.');
  const {rows} = parseCSV(text);
  if (rows.length < 2) throw Error('This file has no rows to import.');
  const format = detectCSV(rows[0]);
  if (!format)
    throw Error(
      'Kinetic doesn’t recognise this file. It reads Strong and Hevy workout CSVs, MyFitnessPal’s nutrition CSV, a CSV with date and weight columns, and Apple Health’s export.'
    );
  const parsed =
    format === 'strong'
      ? parseStrong(rows, options)
      : format === 'hevy'
        ? parseHevy(rows, options)
        : format === 'mfp'
          ? parseMFP(rows, options)
          : parseWeights(rows, options);
  parsed.rows = rows.length - 1;
  return parsed;
}

// Several files read together (a zip from MyFitnessPal holds nutrition and weigh-ins): workouts, calorie entries and weigh-ins
// each come from the first file that has them. Files that aren't recognised are listed in `ignored`.
export function parseMany(files, options = {}) {
  const parsed = [],
    ignored = [];
  for (const f of files) {
    try {
      const p = parseText(f.text, options);
      p.file = f.name;
      parsed.push(p);
    } catch {
      ignored.push(f.name);
    }
  }
  if (!parsed.length) throw Error('None of the files in this zip is an export Kinetic can read.');
  const out = {...parsed[0], ignored, files: parsed.map(p => p.file)};
  for (const p of parsed.slice(1)) {
    if (p.workouts && !out.workouts) Object.assign(out, {workouts: p.workouts, units: p.units, workoutsKind: p.kind});
    if (p.entries && !out.entries) out.entries = p.entries;
    if (p.weights && !out.weights) {
      Object.assign(out, {weights: p.weights, fats: p.fats, weightsKind: p.kind});
      if (!out.units) out.units = p.units;
    }
    out.problems = [...out.problems, ...p.problems];
    out.rows += p.rows;
    if (p.dates?.ambiguous) out.dates = {...p.dates};
  }
  return out;
}

// ---------- Building records ----------

const clean = (s, max) =>
  [...String(s ?? '')]
    .filter(c => c >= '\u0020' || c === '\n' || c === '\t')
    .join('')
    .trim()
    .slice(0, max);
const PREFIX = {strong: 'imp-strong-', hevy: 'imp-hevy-', mfp: 'imp-mfp-', weights: 'imp-csv-', apple: 'imp-apple-'};

// One set in the journal's shape, or null when it has nothing a completed set needs (reps, time or distance) or is out of range.
function setRecord(s, id, why) {
  const reps = s.reps === null ? 0 : Math.round(s.reps),
    seconds = s.seconds > 0 ? Math.round(s.seconds) : 0,
    metres = s.metres > 0 ? round(s.metres, 1) : 0,
    kg = s.kg > 0 ? round(s.kg) : null;
  if (kg !== null && kg > 1000) {
    why.push('a weight over 1,000 kg');
    return null;
  }
  if (reps < 0 || reps > 1000 || seconds > 86400 || metres > 100000) {
    why.push('a number out of range');
    return null;
  }
  if (!(reps > 0 || seconds > 0 || metres > 0)) {
    why.push('no reps, time or distance');
    return null;
  }
  const rpe = s.rpe >= 1 && s.rpe <= 10 ? round(s.rpe, 1) : null,
    rir = s.kind === 'failure' && (rpe === null || rpe >= 9.5) ? 0 : null;
  return {id, reps, load: kg, duration: seconds, distance: metres, resistance: '', rpe, rir, warmup: s.kind === 'warmup', done: true};
}
// Builds what an import would add, without changing the journal. choices: {map: {name: exerciseId|'skip'}, completeDays, skipLoggedDays}.
// Returns {sessions, calories, weights, bodyfat, days, skipped: {reason: count}, problems, range: [first, last], sets}.
export function buildPlan(parsed, state, choices = {}, today = TODAY()) {
  const plan = {
      sessions: [],
      calories: [],
      weights: [],
      bodyfat: [],
      days: [],
      skipped: Object.create(null),
      problems: [...(parsed.problems || [])],
      range: null,
      sets: 0,
      skippedNames: Object.create(null)
    },
    skip = (reason, n = 1) => {
      plan.skipped[reason] = (plan.skipped[reason] || 0) + n;
    },
    span = d => {
      if (!plan.range) plan.range = [d, d];
      else {
        if (d < plan.range[0]) plan.range[0] = d;
        if (d > plan.range[1]) plan.range[1] = d;
      }
    },
    wk = parsed.workoutsKind || parsed.kind,
    bk = parsed.weightsKind || parsed.kind;
  if (parsed.workouts) {
    const ids = new Set(state.sessions.map(s => s.id)),
      starts = new Map();
    for (const s of state.sessions) {
      if (!starts.has(s.date)) starts.set(s.date, []);
      starts.get(s.date).push(s.startedAt);
    }
    const map = choices.map || {},
      chosen = name => (Object.hasOwn(map, name) ? map[name] : null),
      label = FORMATS[wk].split(' ')[0];
    for (const w of parsed.workouts) {
      const id = PREFIX[wk] + hashId(wk + '|' + w.key);
      if (w.when.date > today) {
        skip('workouts dated in the future');
        continue;
      }
      if (ids.has(id)) {
        skip('workouts already in your journal');
        continue;
      }
      if ((starts.get(w.when.date) || []).some(t => Math.abs((t || 0) - w.when.ms) < 120000)) {
        skip('workouts already in your journal');
        continue;
      }
      const items = [],
        left = [],
        why = [];
      w.exercises.forEach((ex, i) => {
        const target = chosen(ex.name);
        if (!target || target === 'skip' || !exerciseById(target)) {
          left.push(ex.name + ' (' + ex.sets.length + (ex.sets.length === 1 ? ' set)' : ' sets)'));
          plan.skippedNames[ex.name] = (plan.skippedNames[ex.name] || 0) + ex.sets.length;
          return;
        }
        const sets = [];
        ex.sets.forEach((s, j) => {
          const r = setRecord(s, id + '-' + i + '-' + j, why);
          if (r) sets.push(r);
        });
        if (!sets.length) return;
        if (sets.length > 100) {
          skip('sets over 100 in one exercise', sets.length - 100);
          sets.length = 100;
        }
        const marks = ex.sets.map((s, j) => (s.kind === 'drop' ? j + 1 : 0)).filter(Boolean),
          notes = [...ex.notes, marks.length ? 'Drop sets: ' + marks.join(', ') : ''].filter(Boolean).join(' · ');
        const timed = exerciseById(target).tracking !== 'reps-load';
        items.push({
          id: id + '-' + i,
          exerciseId: target,
          sets,
          targetReps: timed ? 0 : Math.max(0, ...sets.filter(x => !x.warmup).map(x => x.reps)),
          targetDuration: timed ? Math.max(30, ...sets.map(x => x.duration)) || 30 : null,
          superset: clean(ex.superset, 30),
          notes: clean(notes, 500)
        });
      });
      if (why.length) skip('sets with ' + [...new Set(why)].join(' or '), why.length);
      if (!items.length) {
        skip('workouts with no exercise to import');
        continue;
      }
      if (items.length > 100) {
        skip('exercises over 100 in one workout', items.length - 100);
        items.length = 100;
      }
      const notes = [w.notes, 'Imported from ' + label + '.', left.length ? 'Not imported: ' + left.join(', ') + '.' : '']
          .filter(Boolean)
          .join('\n'),
        session = {
          id,
          name: clean(w.name, 100) || 'Imported workout',
          date: w.when.date,
          startedAt: w.when.ms,
          notes: clean(notes, 1000),
          restSeconds: 120,
          exercises: items
        };
      if (w.duration > 0 && w.duration < 1440) session.durationMinutes = Math.max(1, Math.round(w.duration));
      try {
        noDangerousKeys(session);
        validateDraft(session);
      } catch (error) {
        skip('workouts that failed checks');
        plan.problems.push({line: w.exercises[0]?.sets[0]?.line || 0, reason: error.message});
        continue;
      }
      ids.add(id);
      plan.sessions.push(session);
      plan.sets += items.reduce((a, x) => a + x.sets.length, 0);
      span(session.date);
    }
  }
  if (parsed.entries) {
    const ids = new Set(state.calories.map(c => c.id)),
      logged = new Set(state.calories.map(c => c.date)),
      days = new Set(state.calorieDays);
    for (const e of parsed.entries) {
      const id = PREFIX.mfp + hashId('mfp|' + e.key);
      if (ids.has(id)) {
        skip('calorie entries already in your journal');
        continue;
      }
      if (e.date > today) {
        skip('calorie entries dated in the future');
        continue;
      }
      if (choices.skipLoggedDays !== false && logged.has(e.date)) {
        skip('calorie entries on days you already logged in Kinetic');
        continue;
      }
      const macro = (v, max) => (v === null || v < 0 ? undefined : v > max ? undefined : v);
      let entry;
      try {
        entry = cleanEntry({
          date: e.date,
          description: clean(e.description, 160),
          kcal: e.kcal,
          protein: macro(e.protein, 1000),
          carbs: macro(e.carbs, 2000),
          fat: macro(e.fat, 1000),
          fiber: macro(e.fiber, 300),
          sodium: macro(e.sodium, 50000),
          potassium: macro(e.potassium, 50000),
          sugars: macro(e.sugars, 2000),
          satFat: macro(e.satFat, 1000),
          meal: e.meal || undefined
        });
      } catch (error) {
        skip('calorie entries that failed checks');
        plan.problems.push({line: e.line, reason: error.message});
        continue;
      }
      ids.add(id);
      plan.calories.push({id, ...entry});
      span(e.date);
    }
    if (choices.completeDays !== false)
      for (const d of new Set(plan.calories.map(c => c.date))) if (!logged.has(d) && !days.has(d)) plan.days.push(d);
  }
  if (parsed.weights) {
    const byDate = new Map(),
      have = new Set(state.weights.map(w => w.date)),
      weightIds = new Set(state.weights.map(w => w.id)),
      label = bk === 'apple' ? 'Apple Health' : 'a weigh-in file';
    for (const w of parsed.weights) {
      const prev = byDate.get(w.date);
      if (!prev || w.t < prev.t) {
        if (prev) skip('extra weigh-ins on the same day (the first of the day is kept)');
        byDate.set(w.date, w);
      } else skip('extra weigh-ins on the same day (the first of the day is kept)');
    }
    for (const w of [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))) {
      const kg = round(w.kg, 3);
      if (w.date > today) {
        skip('weigh-ins dated in the future');
        continue;
      }
      if (have.has(w.date)) {
        skip('days that already have a weigh-in');
        continue;
      }
      if (!(kg >= 25 && kg <= 400)) {
        skip('weigh-ins outside 25–400 kg');
        continue;
      }
      // Editing an imported reading's date keeps its original source id. Re-import must respect the correction.
      const id = PREFIX[bk] + 'w-' + hashId(bk + '|w|' + w.date);
      if (weightIds.has(id)) {
        skip('weigh-ins already in your journal');
        continue;
      }
      weightIds.add(id);
      plan.weights.push({
        id,
        date: w.date,
        kg,
        note: clean('Imported from ' + label + (w.source ? ' · ' + w.source : ''), 300)
      });
      span(w.date);
    }
    const fatDates = new Map(),
      fatIds = new Set(state.bodyfat.map(b => b.id)),
      haveFat = new Set(state.bodyfat.map(b => b.date));
    for (const f of parsed.fats || []) {
      const prev = fatDates.get(f.date);
      if (!prev || f.t < prev.t) fatDates.set(f.date, f);
    }
    for (const f of [...fatDates.values()].sort((a, b) => a.date.localeCompare(b.date))) {
      const pct = round(f.pct, 1);
      if (f.date > today) continue;
      if (haveFat.has(f.date)) {
        skip('days that already have a body-fat reading');
        continue;
      }
      if (!(pct >= 1 && pct <= 74)) {
        skip('body-fat readings outside 1–74%');
        continue;
      }
      const id = PREFIX[bk] + 'bf-' + hashId(bk + '|bf|' + f.date);
      if (fatIds.has(id)) {
        skip('body-fat readings already in your journal');
        continue;
      }
      fatIds.add(id);
      plan.bodyfat.push({
        id,
        date: f.date,
        percentage: pct,
        uncertainty: null,
        method: bk === 'apple' ? 'Other / manual' : 'Bioimpedance scale',
        note: clean('Imported from ' + label + (f.source ? ' · ' + f.source : ''), 500)
      });
      span(f.date);
    }
  }
  return plan;
}
// Adds a plan's records to the journal (in place) and returns what an undo needs: the ids added and the days marked complete.
export function applyPlan(state, plan) {
  for (const [k, list] of [
    ['sessions', plan.sessions],
    ['calories', plan.calories],
    ['weights', plan.weights],
    ['bodyfat', plan.bodyfat]
  ])
    if (state[k].length + list.length > LIMIT)
      throw Error('The journal holds at most ' + LIMIT.toLocaleString('en-US') + ' ' + k + ' records. Import a shorter date range.');
  state.sessions = [...state.sessions, ...plan.sessions];
  state.calories = [...state.calories, ...plan.calories];
  state.weights = [...state.weights, ...plan.weights];
  state.bodyfat = [...state.bodyfat, ...plan.bodyfat];
  state.calorieDays = [...state.calorieDays, ...plan.days];
  return {
    ids: {
      sessions: plan.sessions.map(x => x.id),
      calories: plan.calories.map(x => x.id),
      weights: plan.weights.map(x => x.id),
      bodyfat: plan.bodyfat.map(x => x.id)
    },
    days: [...plan.days]
  };
}
// How many of an import's records are still in the journal (an undo removes exactly these).
export function undoCounts(state, last) {
  const out = {};
  for (const k of ['sessions', 'calories', 'weights', 'bodyfat']) {
    const ids = new Set(last?.ids?.[k] || []);
    out[k] = ids.size ? state[k].filter(r => ids.has(r.id)).length : 0;
  }
  return out;
}
// Removes an import's records (in place), including any edits made to them since, and un-marks the days it marked complete.
export function undoImport(state, last) {
  const counts = undoCounts(state, last);
  for (const k of ['sessions', 'calories', 'weights', 'bodyfat']) {
    const ids = new Set(last?.ids?.[k] || []);
    if (ids.size) state[k] = state[k].filter(r => !ids.has(r.id));
  }
  const days = new Set(last?.days || []);
  if (days.size) state.calorieDays = state.calorieDays.filter(d => !days.has(d));
  return counts;
}
