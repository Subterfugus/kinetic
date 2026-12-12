// Extended nutrients (opt-in, Settings → What to track): sodium, sugars, added sugars, saturated fat and six micronutrients, stored
// as optional amounts on calorie entries, My foods and recipe ingredients. Pure: no DOM and no imports from validation.js, which
// imports the limits from here. Rules and sources: scientific-methodology.md, items 55 to 58.
import {addDays} from './science.js';

// The order is the order on screen, in the CSV and in the coach's digest. kind: 'limit' (stay under) or 'reach' (get at least).
export const NUTRIENT_INFO = {
  sodium: {name: 'Sodium', unit: 'mg', max: 50000, dp: 0, kind: 'limit', csv: 'sodium_mg', target: [200, 10000]},
  sugars: {name: 'Total sugars', unit: 'g', max: 2000, dp: 1, kind: 'limit', csv: 'sugars_g', target: [5, 500]},
  addedSugars: {name: 'Added sugars', unit: 'g', max: 2000, dp: 1, kind: 'limit', csv: 'added_sugars_g', target: [1, 500]},
  satFat: {name: 'Saturated fat', unit: 'g', max: 1000, dp: 1, kind: 'limit', csv: 'sat_fat_g', target: [1, 300]},
  potassium: {name: 'Potassium', unit: 'mg', max: 50000, dp: 0, kind: 'reach', csv: 'potassium_mg', target: [200, 10000]},
  calcium: {name: 'Calcium', unit: 'mg', max: 20000, dp: 0, kind: 'reach', csv: 'calcium_mg', target: [100, 5000]},
  iron: {name: 'Iron', unit: 'mg', max: 1000, dp: 1, kind: 'reach', csv: 'iron_mg', target: [1, 100]},
  vitD: {name: 'Vitamin D', unit: 'µg', max: 2500, dp: 1, kind: 'reach', csv: 'vitamin_d_ug', target: [1, 250]},
  vitC: {name: 'Vitamin C', unit: 'mg', max: 20000, dp: 1, kind: 'reach', csv: 'vitamin_c_mg', target: [5, 2000]},
  b12: {name: 'Vitamin B12', unit: 'µg', max: 10000, dp: 2, kind: 'reach', csv: 'vitamin_b12_ug', target: [0.5, 1000]}
};
export const NUTRIENTS = Object.keys(NUTRIENT_INFO),
  NUTRIENT_MAX = Object.fromEntries(NUTRIENTS.map(k => [k, NUTRIENT_INFO[k].max]));
const given = v => v !== null && v !== undefined && v !== '';
export const roundNutrient = (k, v) => {
  const f = 10 ** NUTRIENT_INFO[k].dp;
  return Math.round(v * f) / f;
};
// "1,840 mg", "2.4 µg".
export const nutrientText = (k, v) =>
  v === null || v === undefined
    ? '—'
    : roundNutrient(k, v).toLocaleString('en-US', {maximumFractionDigits: NUTRIENT_INFO[k].dp}) + ' ' + NUTRIENT_INFO[k].unit;
// The nutrients a record carries, as {key: amount}.
export const nutrientsOf = r => Object.fromEntries(NUTRIENTS.filter(k => given(r?.[k])).map(k => [k, r[k]]));
export const hasNutrients = r => NUTRIENTS.some(k => given(r?.[k]));

// Shape checks, used by validation.js. Each amount is absent/null or a number from 0 to its maximum. Thrown messages are plain.
const bad = m => {
  throw Error(m);
};
export function checkNutrients(r) {
  for (const k of NUTRIENTS) {
    const v = r[k];
    if (v === null || v === undefined) continue;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > NUTRIENT_MAX[k])
      bad(NUTRIENT_INFO[k].name + ' is outside the allowed range.');
  }
}
// trackNutrients is a switch; nutrientTargets holds the person's own limits and targets, which replace the reference values.
export function validateNutrientProfile(p) {
  if (typeof p.trackNutrients !== 'boolean') bad('Invalid nutrient tracking preference.');
  const t = p.nutrientTargets;
  if (!t || typeof t !== 'object' || Array.isArray(t)) bad('Invalid nutrient targets.');
  for (const [k, v] of Object.entries(t)) {
    if (!NUTRIENT_INFO[k]) bad('Unknown nutrient target.');
    if (v === null) continue;
    const [lo, hi] = NUTRIENT_INFO[k].target;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi)
      bad(NUTRIENT_INFO[k].name + ' target is outside the allowed range.');
  }
}

// A form or import value as an amount, or undefined when blank. Throws a plain message when out of range.
export function nutrientValue(v, k) {
  if (!given(v)) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > NUTRIENT_MAX[k])
    throw Error(
      `Enter ${NUTRIENT_INFO[k].name.toLowerCase()} from 0 to ${NUTRIENT_MAX[k].toLocaleString('en-US')} ${NUTRIENT_INFO[k].unit}, or leave it blank.`
    );
  return roundNutrient(k, n);
}
// Copies the nutrients of `from` (loose input) onto `to`, cleaned, and returns `to`.
export function copyNutrients(to, from, scale = 1) {
  for (const k of NUTRIENTS) {
    const v = nutrientValue(from?.[k], k);
    if (v !== undefined) to[k] = Math.min(NUTRIENT_MAX[k], roundNutrient(k, v * scale));
  }
  return to;
}

// ---------- Reference values ----------
// National Academies Dietary Reference Intakes for adults by age band (14–18, 19–50, 51–70, 71+) and sex: [male, female] each.
// RDA for calcium, iron and vitamins C, D and B12; Adequate Intake for potassium. Sources: nasem2019 (potassium), iom2011 (calcium,
// vitamin D), iom2001 (iron), iom2000 (vitamin C), iom1998 (B12). Values checked against the Health Canada DRI tables.
const DRI = {
  potassium: {
    type: 'AI',
    bands: [
      [3000, 2300],
      [3400, 2600],
      [3400, 2600],
      [3400, 2600]
    ],
    sources: ['nasem2019']
  },
  calcium: {
    type: 'RDA',
    bands: [
      [1300, 1300],
      [1000, 1000],
      [1000, 1200],
      [1200, 1200]
    ],
    sources: ['iom2011']
  },
  iron: {
    type: 'RDA',
    bands: [
      [11, 15],
      [8, 18],
      [8, 8],
      [8, 8]
    ],
    sources: ['iom2001']
  },
  vitD: {
    type: 'RDA',
    bands: [
      [15, 15],
      [15, 15],
      [15, 15],
      [20, 20]
    ],
    sources: ['iom2011']
  },
  vitC: {
    type: 'RDA',
    bands: [
      [75, 65],
      [90, 75],
      [90, 75],
      [90, 75]
    ],
    sources: ['iom2000']
  },
  b12: {
    type: 'RDA',
    bands: [
      [2.4, 2.4],
      [2.4, 2.4],
      [2.4, 2.4],
      [2.4, 2.4]
    ],
    sources: ['iom1998']
  }
};
const BAND_NAMES = ['14–18', '19–50', '51–70', '71 and over'];
export const ageBand = age => (!Number.isFinite(age) ? 1 : age < 19 ? 0 : age <= 50 ? 1 : age <= 70 ? 2 : 3);
const LIMIT_SOURCES = {
  sodium: ['who2012sodium', 'nasem2019', 'dga2025'],
  addedSugars: ['who2015sugars', 'dga2020', 'dga2025'],
  satFat: ['who2023sfa', 'dga2025'],
  sugars: ['who2015sugars']
};

// The reference for one nutrient: {kind, value (or null), label, why, sources, custom}. The person's own number comes first.
// Sodium: WHO's under 2,000 mg. Added sugars and saturated fat: under 10% of the calorie target (4 and 9 kcal per gram). Total
// sugars: no reference (guidelines limit free or added sugars, not the sugars in fruit and milk). Micronutrients: the DRI for the
// age and body in Settings; without a body, nutrients whose values differ by sex give no reference, and without an age the 19–50 band.
export function nutrientReference(profile, k) {
  const info = NUTRIENT_INFO[k],
    own = profile?.nutrientTargets?.[k],
    kcal = profile?.calorieTarget;
  if (Number.isFinite(own) && own > 0)
    return {
      kind: info.kind,
      value: own,
      label: info.kind === 'limit' ? 'your limit' : 'your target',
      why: 'Your own number, set on this page.',
      sources: [],
      custom: true
    };
  if (k === 'sodium')
    return {
      kind: 'limit',
      value: 2000,
      label: 'WHO limit',
      why: 'WHO advises adults to eat less than 2,000 mg of sodium (5 g of salt) a day. US guidelines and the National Academies use 2,300 mg; people who sweat a lot in training may need more.',
      sources: LIMIT_SOURCES.sodium
    };
  if (k === 'sugars')
    return {
      kind: 'limit',
      value: null,
      label: 'no reference',
      why: 'Guidelines limit free or added sugars, not the natural sugars in fruit, vegetables and milk, so total sugars have no reference value.',
      sources: LIMIT_SOURCES.sugars
    };
  if (k === 'addedSugars' || k === 'satFat') {
    const per = k === 'satFat' ? 9 : 4,
      value = Number.isFinite(kcal) && kcal > 0 ? Math.round((kcal * 0.1) / per) : null;
    return {
      kind: 'limit',
      value,
      label: '10% of energy',
      why:
        value === null
          ? 'Needs a daily calorie target.'
          : k === 'satFat'
            ? `Under 10% of your ${kcal.toLocaleString('en-US')} kcal target (9 kcal per gram), as WHO and the US Dietary Guidelines advise.`
            : `Under 10% of your ${kcal.toLocaleString('en-US')} kcal target (4 kcal per gram). WHO's limit is for free sugars (added sugars plus those in honey, syrups and juice); the US guidelines use added sugars.`,
      sources: LIMIT_SOURCES[k]
    };
  }
  const d = DRI[k],
    b = ageBand(profile?.age),
    [m, f] = d.bands[b],
    sex = profile?.sex,
    ageNote = Number.isFinite(profile?.age) ? '' : ' Add your age in Settings for your age group; this is for ages 19–50.';
  if (sex !== 'male' && sex !== 'female' && m !== f)
    return {
      kind: 'reach',
      value: null,
      label: d.type,
      why: `${d.type}: ${num(m)} ${info.unit} for a male body and ${num(f)} ${info.unit} for a female body, ages ${BAND_NAMES[b]}. Choose the body in Settings to use one.${ageNote}`,
      sources: d.sources
    };
  return {
    kind: 'reach',
    value: sex === 'female' ? f : m,
    label: d.type,
    why: `${d.type === 'AI' ? 'Adequate Intake' : 'Recommended Dietary Allowance'} for ${
      sex === 'female' ? 'women' : sex === 'male' ? 'men' : 'adults'
    } aged ${BAND_NAMES[b]} (US and Canadian reference intakes).${ageNote}${
      k === 'vitC'
        ? ' Smokers need 35 mg more.'
        : k === 'iron'
          ? ' Vegetarians need about 1.8 times as much, because iron from plants is absorbed less well.'
          : k === 'b12'
            ? ' Over 50, mostly from fortified foods or a supplement.'
            : ''
    }`,
    sources: d.sources
  };
}
const num = v => v.toLocaleString('en-US');

// ---------- Totals ----------
// One day: each nutrient's total over the entries that recorded it (null when none did), with how many did. A total is complete
// for a nutrient only when every entry recorded it; otherwise it is a lower bound.
export function dayNutrients(state, date) {
  const list = (state.calories || []).filter(c => c.date === date),
    out = {entries: list.length, complete: (state.calorieDays || []).includes(date), recorded: {}};
  for (const k of NUTRIENTS) {
    const has = list.filter(c => given(c[k]));
    out.recorded[k] = has.length;
    out[k] = has.length
      ? roundNutrient(
          k,
          has.reduce((a, c) => a + c[k], 0)
        )
      : null;
  }
  return out;
}
// What a total can honestly say against its reference: over a limit or a target reached holds even for a partial total
// (it is at least that much); under a limit or short of a target is only known when the day is marked complete and every
// entry recorded the nutrient. Otherwise 'so-far'.
export function nutrientStatus(total, recorded, entries, ref, dayComplete = true) {
  if (total === null || !ref || ref.value === null) return null;
  const whole = dayComplete && entries > 0 && recorded === entries;
  if (ref.kind === 'limit') return total > ref.value ? 'over' : whole ? 'within' : 'so-far';
  return total >= ref.value ? 'reached' : whole ? 'below' : 'so-far';
}
// Averages over the days in [end-days+1, end] that are marked complete and on which every entry recorded the nutrient, as the
// calorie averages use complete days only. Days marked complete but missing the nutrient on an entry are counted in `missing`.
export function periodNutrients(state, end, days = 7) {
  const marked = new Set(state.calorieDays || []),
    list = Array.from({length: days}, (_, i) => addDays(end, -i))
      .filter(d => marked.has(d))
      .map(d => dayNutrients(state, d))
      .filter(x => x.entries),
    out = {complete: list.length};
  for (const k of NUTRIENTS) {
    const ok = list.filter(x => x.recorded[k] === x.entries);
    out[k] = {
      days: ok.length,
      missing: list.length - ok.length,
      average: ok.length ? roundNutrient(k, ok.reduce((a, x) => a + x[k], 0) / ok.length) : null
    };
  }
  return out;
}

// ---------- Coach ----------
// A compact digest section: whether tracking is on, the references in use, 7-day averages on complete days before today, and
// today's totals with their coverage. Empty when tracking is off and no entry carries a nutrient.
export function nutrientContext(state, today) {
  const p = state.profile;
  if (!p.trackNutrients && !(state.calories || []).some(hasNutrients)) return '';
  const refs = NUTRIENTS.map(k => [k, nutrientReference(p, k)])
    .filter(([, r]) => r.value !== null)
    .map(
      ([k, r]) =>
        `${NUTRIENT_INFO[k].name.toLowerCase()} ${r.kind === 'limit' ? 'under' : 'at least'} ${nutrientText(k, r.value)} (${r.custom ? 'set by them' : r.label})`
    );
  const w = periodNutrients(state, addDays(today, -1), 7),
    t = dayNutrients(state, today);
  const avg = NUTRIENTS.filter(k => w[k].days).map(
    k => `${NUTRIENT_INFO[k].name.toLowerCase()} ${nutrientText(k, w[k].average)} (${w[k].days} d)`
  );
  const now = NUTRIENTS.filter(k => t[k] !== null).map(
    k =>
      `${NUTRIENT_INFO[k].name.toLowerCase()} ${nutrientText(k, t[k])}${
        t.recorded[k] < t.entries ? ` (on ${t.recorded[k]} of ${t.entries} entries)` : ''
      }`
  );
  return [
    `Extended nutrient tracking is ${p.trackNutrients ? 'on' : 'off'}. A total counts only entries that recorded the nutrient; a day counts toward an average only when marked complete with the nutrient on every entry.`,
    `Reference values in use: ${refs.join('; ') || 'none'}.`,
    `7 days before today, complete days only: ${avg.join('; ') || 'no complete days with these nutrients'}.`,
    now.length ? `Today so far: ${now.join('; ')}.` : ''
  ]
    .filter(Boolean)
    .join('\n');
}

// ---------- CSV ----------
export const nutrientHeader = () => NUTRIENTS.map(k => NUTRIENT_INFO[k].csv);
export const nutrientCells = r => NUTRIENTS.map(k => r?.[k]);
