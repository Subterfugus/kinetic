// Water (opt-in, Settings → What to track). Pure rules for the hydration log: no DOM. daily-view.js draws it.
// Entries are {id, date, ml, at}: millilitres, local date, and time in ms (null for a past drink without a time).
// Amounts are kept in ml and shown in ml or US fluid ounces. Item 50 in scientific-methodology.md.
import {addDays} from './science.js';

const FL_OZ = 29.5735;
export const WATER_MAX = 5000;
const imperial = p => p.units === 'imperial';
export const waterUnit = p => (imperial(p) ? 'fl oz' : 'ml');
// Shown amount for ml: whole ml, or fluid ounces to one decimal.
export const toShown = (ml, p) => (imperial(p) ? Math.round((ml / FL_OZ) * 10) / 10 : Math.round(ml));
export const fromShown = (v, p) => Math.round(imperial(p) ? v * FL_OZ : v);
// One-tap sizes. The defaults are a 250 ml glass and a 500 ml bottle, or 8 and 16.9 fl oz (the common US half-litre bottle).
export function waterSizes(p) {
  const glass = p.waterGlass || (imperial(p) ? Math.round(8 * FL_OZ) : 250),
    bottle = p.waterBottle || 500;
  return [
    {key: 'glass', label: 'Glass', ml: glass},
    {key: 'bottle', label: 'Bottle', ml: bottle}
  ];
}
// The suggested daily target for drinks: EFSA's adequate intake of total water (2.0 L women, 2.5 L men, their average when no body
// is chosen) less the share food usually supplies (about 20% in the US survey data behind the National Academies values), rounded to 50 ml.
export function waterSuggestion(p) {
  const total = p.sex === 'female' ? 2000 : p.sex === 'male' ? 2500 : 2250;
  return {
    total,
    drinks: Math.round((total * 0.8) / 50) * 50,
    basis: p.sex === 'female' ? 'women' : p.sex === 'male' ? 'men' : 'the average of women and men'
  };
}
export const waterTarget = p => p.waterTarget || null;
// Total ml per date, for every logged date.
function waterByDay(state) {
  const m = new Map();
  for (const w of state.water || []) m.set(w.date, (m.get(w.date) || 0) + w.ml);
  return m;
}
export const dayWater = (state, date) => (state.water || []).reduce((a, w) => (w.date === date ? a + w.ml : a), 0);
export const dayEntries = (state, date) => (state.water || []).filter(w => w.date === date).sort((a, b) => (a.at || 0) - (b.at || 0));
// Logged days in the `days` days ending on `end`, oldest first. Days with nothing logged are left out (no record, not zero).
export function waterSeries(state, end, days = 30) {
  const by = waterByDay(state),
    from = addDays(end, -days + 1);
  return [...by]
    .filter(([d]) => d >= from && d <= end)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, ml]) => ({date, value: ml}));
}
// Average over the logged days of the `days` days before `today` (today is still being logged), and how many met the target.
export function waterStats(state, today, days = 7) {
  const by = waterByDay(state),
    t = waterTarget(state.profile),
    list = [];
  for (let i = 1; i <= days; i++) {
    const d = addDays(today, -i);
    if (by.has(d)) list.push(by.get(d));
  }
  return {
    days: list.length,
    average: list.length ? list.reduce((a, b) => a + b, 0) / list.length : null,
    atTarget: t ? list.filter(v => v >= t).length : null
  };
}
export function addWater(state, ml, date, at = Date.now(), id = crypto.randomUUID()) {
  const e = {id, date, ml: Math.round(ml), at};
  validateWater(e);
  state.water = [...(state.water || []), e];
  return e;
}
export function editWater(state, id, {ml, date, at}) {
  const old = state.water.find(w => w.id === id);
  if (!old) throw Error('This water entry is no longer in the journal.');
  const next = {...old, ml, date, at};
  validateWater(next);
  state.water = state.water.map(w => (w === old ? next : w));
  return next;
}
export function validateWater(w) {
  if (typeof w.ml !== 'number' || !Number.isFinite(w.ml) || w.ml < 1 || w.ml > WATER_MAX)
    throw Error('Enter an amount of water between 1 and ' + WATER_MAX + ' ml.');
  if (w.at !== undefined && w.at !== null && (typeof w.at !== 'number' || !Number.isFinite(w.at) || w.at < 0 || w.at > 8.64e15))
    throw Error('Invalid water entry time.');
}
export const WATER_SIZE_RANGE = [30, 3000],
  WATER_TARGET_RANGE = [250, 10000];
export function validateWaterProfile(p) {
  if (typeof p.trackWater !== 'boolean') throw Error('Invalid water tracking preference.');
  for (const [k, [lo, hi]] of [
    ['waterTarget', WATER_TARGET_RANGE],
    ['waterGlass', WATER_SIZE_RANGE],
    ['waterBottle', WATER_SIZE_RANGE]
  ]) {
    const v = p[k];
    if (v !== null && v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi))
      throw Error('A water setting is outside the allowed range.');
  }
}
// Readable CSV rows (ml, local time of entry).
const clock = ms => {
  const d = new Date(ms);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};
export const waterCSV = state => [
  ['date', 'time', 'amount_ml'],
  ...[...(state.water || [])]
    .sort((a, b) => a.date.localeCompare(b.date) || (a.at || 0) - (b.at || 0))
    .map(w => [w.date, w.at ? clock(w.at) : '', w.ml])
];
// For the coach's journal digest: deterministic for a given journal and date, in their units.
export function waterContext(state, today) {
  const p = state.profile,
    list = state.water || [];
  if (!list.length && !p.trackWater) return '';
  const u = waterUnit(p),
    show = ml => toShown(ml, p) + ' ' + u,
    by = waterByDay(state),
    t = waterTarget(p),
    out = [];
  out.push(
    `Water tracking is ${p.trackWater ? 'on' : 'off'}. Drinks only; food also supplies water. Target: ${t ? show(t) + ' a day (set by them)' : 'none set'}.`
  );
  if (!list.length) {
    out.push('No water logged.');
    return out.join('\n');
  }
  const w7 = waterStats(state, today, 7),
    w28 = waterStats(state, today, 28);
  out.push(
    `${list.length} entries over ${by.size} days. Today so far: ${show(by.get(today) || 0)}. The 7 days before today: ${w7.days} days logged${
      w7.average != null ? ', average ' + show(w7.average) + ' per logged day, total ' + show(w7.average * w7.days) : ''
    }${t && w7.days ? ', ' + w7.atTarget + ' at target' : ''}. 28 days before today: ${w28.days} days logged${w28.average != null ? ', average ' + show(w28.average) : ''}.`
  );
  const recent = [...by].filter(([d]) => d >= addDays(today, -13) && d <= today).sort(([a], [b]) => a.localeCompare(b));
  out.push(`Last 14 days (date: total): ${recent.map(([d, ml]) => d + ': ' + show(ml)).join('; ') || 'none'}.`);
  return out.join('\n');
}
