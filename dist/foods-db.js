// Food search: the offline USDA database (assets/foods.json, loaded the first time someone searches), My foods, recipes and
// recent entries, ranked together. Pure functions, no DOM, so ranking and scaling can be tested without a browser.
// The database and how it was built: asset-provenance.md, "Food database"; scientific-methodology.md, item 52.
import {scaleProduct, productFromOFF} from './barcode.js';
import {NUTRIENTS, nutrientsOf} from './nutrients.js';
import {recentEntries} from './nutrition.js';

const FOODS_URL = '/assets/foods.json',
  NUTRIENTS_URL = '/assets/foods-nutrients.json';
export const OZ = 28.349523125;

// Lower case, no accents, letters and digits only: "Crème brûlée" and "creme-brulee" match.
export const normalize = s =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
// English plurals to the singular, the same way for names and queries: berries → berry, tomatoes → tomato, peaches → peach.
export function stem(t) {
  if (t.length <= 3 || /(ss|us|is)$/.test(t)) return t;
  if (t.endsWith('ies') && t.length > 4) return t.slice(0, -3) + 'y';
  if (/(ches|shes|xes|sses|oes)$/.test(t)) return t.slice(0, -2);
  return t.endsWith('s') ? t.slice(0, -1) : t;
}
// A query word also matches these words. Spelling and British/American names both ways; one-way where a word means more than one thing.
const GROUPS = [
  ['yogurt', 'yoghurt'],
  ['zucchini', 'courgette'],
  ['eggplant', 'aubergine'],
  ['cilantro', 'coriander'],
  ['shrimp', 'prawn'],
  ['arugula', 'rocket'],
  ['chickpea', 'garbanzo'],
  ['oatmeal', 'porridge'],
  ['donut', 'doughnut'],
  ['omelet', 'omelette'],
  ['chili', 'chilli', 'chile'],
  ['ketchup', 'catsup'],
  ['whiskey', 'whisky'],
  ['beet', 'beetroot'],
  ['burger', 'hamburger'],
  ['fillet', 'filet'],
  ['ground', 'mince', 'minced'],
  ['skim', 'skimmed'],
  ['flavor', 'flavour'],
  ['color', 'colour'],
  ['center', 'centre']
];
const ONE_WAY = {
  coke: ['cola'],
  crisp: ['chip'],
  biscuit: ['cookie'],
  capsicum: ['pepper'],
  mayo: ['mayonnaise'],
  veggie: ['vegetable'],
  veg: ['vegetable'],
  bbq: ['barbecue'],
  spud: ['potato'],
  sultana: ['raisin'],
  wholemeal: ['whole'],
  icing: ['frosting'],
  jam: ['jelly', 'preserve'],
  treacle: ['molass'],
  cornflour: ['cornstarch'],
  swede: ['rutabaga']
};
const SYN = new Map();
for (const g of GROUPS) for (const w of g) SYN.set(w, g);
for (const [w, alts] of Object.entries(ONE_WAY)) SYN.set(w, [w, ...alts]);
const SUBSTITUTE = new Set(['imitation', 'mock', 'substitute', 'meatless', 'nonalcoholic', 'decaffeinated', 'free']);
const STOP = new Set(['and', 'or', 'with', 'of', 'a', 'an', 'the', 'in', 'on', 'to', 'for']);
// A leading amount typed with the food ("2 eggs", "150 g chicken", "1/2 avocado"): returns the amount, an optional g or oz
// unit, and the words to search for. A number that is part of a name ("2% milk", "7up") stays in the search.
const FRACTIONS = {'½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3};
export function splitAmount(query) {
  const q = String(query ?? ''),
    m = q.match(/^\s*(\d+(?:[.,]\d+)?|\d+\/\d+|[½¼¾⅓⅔])\s*(g|grams?|oz|ounces?)?\s+(?=\S)/i);
  if (!m) return {qty: null, unit: null, text: q};
  const text = q.slice(m[0].length);
  if (!/[a-z]{2}/i.test(normalize(text))) return {qty: null, unit: null, text: q};
  const v = m[1].includes('/')
    ? Number(m[1].split('/')[0]) / Number(m[1].split('/')[1])
    : (FRACTIONS[m[1]] ?? Number(m[1].replace(',', '.')));
  return {qty: Number.isFinite(v) && v > 0 ? v : null, unit: m[2] ? (/^g/i.test(m[2]) ? 'g' : 'oz') : null, text};
}
export const tokens = s => normalize(s).split(' ').filter(Boolean).map(stem);
// Query words with their alternatives. Short joining words are dropped unless they are all there is.
export function queryTokens(q) {
  const words = tokens(splitAmount(q).text),
    kept = words.filter(w => !STOP.has(w));
  return (kept.length ? kept : words).map(w => [...new Set([w, ...(SYN.get(w) || []).map(stem)])]);
}

// Damerau-Levenshtein distance, stopping early once it passes max.
export function editDistance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null,
    prev = Array.from({length: b.length + 1}, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      if (v < low) low = v;
    }
    if (low > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

// How well one query word (with its alternatives) matches one name word: 1 exact, 0.8 prefix, 0.6 one typo (two in long words), 0.45 a typo in a prefix.
export function wordMatch(alts, t, last = false) {
  let best = 0;
  for (const a of alts) {
    if (t === a) return 1;
    if (t.startsWith(a) && (a.length >= 2 || last)) best = Math.max(best, a.length >= 3 || last ? 0.8 : 0.5);
    if (a.length >= 4) {
      const max = a.length >= 7 ? 2 : 1;
      if (editDistance(a, t, max) <= max) best = Math.max(best, 0.6);
      else if (last && a.length >= 5 && t.length > a.length && editDistance(a, t.slice(0, a.length), 1) <= 1) best = Math.max(best, 0.45);
    }
  }
  return best;
}

// Scores one name against a query: every query word must match some word of the name. Words in the first part of the
// name (before the first comma) and a matching first word count extra; shorter names, and names whose first part has no
// words the query lacks, rank higher. 0 means no match.
export function nameScore(q, name, nameTokens = tokens(name), head = headLength(name)) {
  if (!q.length || !nameTokens.length) return 0;
  let s = 0,
    exact = 0;
  const used = new Set();
  for (let i = 0; i < q.length; i++) {
    let best = 0,
      at = -1;
    for (let j = 0; j < nameTokens.length; j++) {
      const m = wordMatch(q[i], nameTokens[j], i === q.length - 1);
      if (m > best) {
        best = m;
        at = j;
      }
    }
    if (!best) return 0;
    used.add(at);
    s += best * 10;
    if (best === 1) exact++;
    if (at < head) s += 3;
    if (i === 0 && at === 0) s += 6;
  }
  // Each word of the first part that the query did not ask for costs more than words after the comma: "Coffee" before "Coffee creamer".
  // Substitutes rank below the food itself unless asked for: "chicken" before "Chicken, meatless".
  let extra = 0;
  for (let j = 0; j < nameTokens.length; j++) if (!used.has(j)) extra += (j < head ? 1 : 0) + (SUBSTITUTE.has(nameTokens[j]) ? 2 : 0);
  return s + (exact === q.length ? 2 : 0) - nameTokens.length * 0.6 - extra * 2;
}
const headLength = name => tokens(String(name).split(',')[0]).length;

// Builds the search index from the asset's JSON: foods as objects, and each distinct name word with the foods that use it.
export function buildIndex(data) {
  if (!data || !Array.isArray(data.foods)) throw Error('The food database is damaged. Reload the app to fetch it again.');
  const foods = [],
    words = new Map();
  for (const row of data.foods) {
    const [name, kcal, protein, carbs, fat, fiber, prior, fdcId, portions] = row;
    if (typeof name !== 'string' || !Number.isFinite(kcal)) continue;
    const t = tokens(name),
      f = {
        name,
        kcal,
        protein,
        carbs,
        fat,
        fiber,
        prior: prior || 0,
        fdcId,
        portions: (portions || []).map(([label, grams]) => ({label, grams})),
        tokens: t,
        head: headLength(name),
        key: name.toLowerCase()
      };
    const i = foods.push(f) - 1;
    for (const w of new Set(t)) {
      let list = words.get(w);
      if (!list) words.set(w, (list = []));
      list.push(i);
    }
  }
  return {
    foods,
    words,
    vocab: [...words.keys()],
    cache: new Map(),
    meta: {source: data.source, license: data.license, datasets: data.datasets || [], id: data.id || null}
  };
}

// Extended nutrients (sodium, sugars, saturated fat and six micronutrients per 100 g) live in a second file, fetched only once
// someone has switched them on. Rows follow foods.json's order; the file names the food list it belongs to, and a file built for
// another list is ignored, so values never land on the wrong food. Sets the amounts on the index's foods; returns how many got any.
export function attachNutrients(index, data) {
  if (index.nutrients) return index.nutrients;
  if (
    !data ||
    !Array.isArray(data.rows) ||
    !Array.isArray(data.fields) ||
    !index.meta.id ||
    data.foods !== index.meta.id ||
    data.rows.length !== index.foods.length
  )
    return 0;
  const cols = data.fields.map(k => (NUTRIENTS.includes(k) ? k : null));
  let n = 0;
  data.rows.forEach((row, i) => {
    const f = index.foods[i];
    let any = false;
    (Array.isArray(row) ? row : []).forEach((v, j) => {
      const k = cols[j];
      if (k && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        f[k] = v;
        any = true;
      }
    });
    if (any) n++;
  });
  return (index.nutrients = n);
}
let nutrientsLoading = null;
// Fetches the nutrient file once and attaches it. A failed fetch leaves the foods without extended nutrients and can be retried.
export function loadNutrients(index, fetcher = fetch) {
  if (index.nutrients) return Promise.resolve(index);
  if (!nutrientsLoading)
    nutrientsLoading = (async () => {
      const res = await fetcher(NUTRIENTS_URL);
      if (!res.ok) throw Error(`The nutrient values could not be loaded (${res.status}).`);
      return res.json();
    })().catch(err => {
      nutrientsLoading = null;
      throw err;
    });
  return nutrientsLoading.then(data => {
    attachNutrients(index, data);
    return index;
  });
}

let loading = null;
// Fetches and indexes the database once per page. The service worker keeps it for offline use. A failed load can be retried.
export function loadFoods(fetcher = fetch) {
  if (!loading)
    loading = (async () => {
      let res;
      try {
        res = await fetcher(FOODS_URL);
      } catch (err) {
        throw Error('The food database could not be loaded. Open the app once while online so it can be saved for offline use.', {
          cause: err
        });
      }
      if (!res.ok) throw Error(`The food database could not be loaded (${res.status}).`);
      return buildIndex(await res.json());
    })().catch(err => {
      loading = null;
      throw err;
    });
  return loading;
}

// Database foods for a query, best first. boost: lower-case names logged recently, which rank above the rest.
export function searchIndex(index, query, {limit = 30, boost = new Set()} = {}) {
  const q = queryTokens(query);
  if (!q.length) return [];
  // Candidate words for each query word, remembered while the person keeps typing.
  const matches = q.map((alts, i) => {
    const k = alts.join('|') + (i === q.length - 1 ? '$' : '');
    let m = index.cache.get(k);
    if (!m) {
      m = [];
      const last = i === q.length - 1;
      for (const t of index.vocab) if (wordMatch(alts, t, last)) m.push(t);
      // A word the database has exactly (or a listed synonym of it) is not also read as a typo: "coke" finds cola, not cake.
      if (alts.some(a => index.words.has(a))) m = m.filter(t => wordMatch(alts, t, last) >= 0.8);
      if (index.cache.size > 500) index.cache.clear();
      index.cache.set(k, m);
    }
    return m;
  });
  // Foods that contain a candidate for every query word; start from the rarest query word.
  const order = matches.map((m, i) => [i, m.reduce((n, t) => n + index.words.get(t).length, 0)]).sort((a, b) => a[1] - b[1]);
  let ids = null;
  for (const [i] of order) {
    const set = new Set();
    for (const t of matches[i]) for (const id of index.words.get(t)) if (!ids || ids.has(id)) set.add(id);
    ids = set;
    if (!ids.size) return [];
  }
  const out = [];
  for (const id of ids) {
    const f = index.foods[id],
      s = nameScore(q, f.name, f.tokens, f.head);
    if (s > 0) out.push({food: f, score: s + f.prior * 1.5 + (boost.has(f.key) ? 12 : 0)});
  }
  return out.sort((a, b) => b.score - a.score || a.food.name.length - b.food.name.length).slice(0, limit);
}

// What an entry's description says was eaten, without the amount: "Banana, raw · 1 medium (118 g)" → "banana, raw".
export const baseName = d =>
  String(d || '')
    .replace(/ · .*$/, '')
    .replace(/ × [\d.,]+$/, '')
    .trim()
    .toLowerCase();

// Everything that matches, in the order a person most likely wants it: recipes and My foods, then recent entries, then the database.
// Recent entries are distinct descriptions from the last 300 entries; database foods logged recently rank first among the database.
export function searchAll(state, index, query, {limit = 25} = {}) {
  const q = queryTokens(query);
  if (!q.length) return {mine: [], recent: [], db: []};
  const rank = (list, name) =>
    list
      .map(x => ({x, s: nameScore(q, name(x))}))
      .filter(r => r.s > 0)
      .sort((a, b) => b.s - a.s)
      .map(r => r.x);
  const mine = [
    ...rank(state.recipes || [], r => r.name).map(recipe => ({type: 'recipe', recipe})),
    ...rank(state.foods || [], f => f.name).map(food => ({type: 'food', food}))
  ].slice(0, 8);
  const latest = recentEntries(state),
    saved = new Set((state.foods || []).map(f => f.name.toLowerCase())),
    distinct = latest.filter(c => !saved.has(baseName(c.description)));
  const recent = rank(distinct, c => c.description)
    .slice(0, 4)
    .map(entry => ({type: 'recent', entry}));
  const boost = new Set(latest.map(c => baseName(c.description)).filter(Boolean));
  const db = index ? searchIndex(index, query, {limit, boost}).map(r => ({type: 'usda', food: r.food, recent: boost.has(r.food.key)})) : [];
  return {mine, recent, db};
}

// The amounts a database food can be measured in: its household portions, then grams and ounces (ounces first for imperial units).
export function portionUnits(food, units = 'metric') {
  const g = {label: 'g', grams: 1, weight: true},
    oz = {label: 'oz', grams: OZ, weight: true};
  return [...food.portions.map(p => ({label: p.label, grams: p.grams})), ...(units === 'imperial' ? [oz, g] : [g, oz])];
}

// Per-100 g values scaled to grams, rounded like manual entry (whole kcal, grams to 0.1).
export const scaleFood = (food, grams) =>
  scaleProduct(
    {
      per100: {
        kcal: food.kcal,
        protein: food.protein ?? null,
        carbs: food.carbs ?? null,
        fat: food.fat ?? null,
        fiber: food.fiber ?? null,
        ...nutrientsOf(food)
      }
    },
    grams
  );
const fmt = n => String(Math.round(n * 100) / 100);
// "1 medium (118 g)", "2 × 1 cup, sliced (304 g)", "150 g", "5 oz".
export function amountText(unit, qty) {
  const grams = qty * unit.grams;
  if (unit.weight) return `${fmt(qty)} ${unit.label}`;
  return `${qty === 1 ? '' : fmt(qty) + ' × '}${unit.label} (${fmt(Math.round(grams * 10) / 10)} g)`;
}
// A calorie entry (no id or date) for an amount of a database food. Throws when the amount is not a positive number.
export function foodEntry(food, unit, qty) {
  const n = Number(qty);
  if (!Number.isFinite(n) || n <= 0) throw Error('Enter an amount above 0.');
  const grams = n * unit.grams;
  if (grams > 20000) throw Error('That is more than 20 kg. Check the amount.');
  const v = scaleFood(food, grams),
    e = {description: `${food.name} · ${amountText(unit, n)}`.slice(0, 160), kcal: v.kcal};
  for (const k of ['protein', 'carbs', 'fat', 'fiber']) if (v[k] !== null) e[k] = v[k];
  for (const k of NUTRIENTS) if (v[k] != null) e[k] = v[k];
  return {entry: e, grams};
}

// Branded products by name from Open Food Facts, only when the person asks for it. Sends the typed words and nothing else.
// Products go through the same checks as a barcode lookup (barcode.js); ones without calories are left out.
const OFF_SEARCH = 'https://world.openfoodfacts.org/cgi/search.pl',
  OFF_FIELDS = 'code,product_name,product_name_en,generic_name,brands,nutriments,serving_quantity,serving_size,quantity';
export const productsFromSearch = json =>
  (Array.isArray(json?.products) ? json.products : [])
    .map(p => productFromOFF({status: 1, product: p}))
    .filter(p => !p.error)
    .slice(0, 20);
export async function searchOnline(query, fetcher = fetch) {
  const q = String(query ?? '')
    .trim()
    .slice(0, 100);
  if (q.length < 2) throw Error('Type at least two letters to search online.');
  let res;
  try {
    res = await fetcher(
      `${OFF_SEARCH}?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=20&fields=${OFF_FIELDS}`,
      {signal: AbortSignal.timeout(12000)}
    );
  } catch (err) {
    throw Error(
      err?.name === 'TimeoutError'
        ? 'Open Food Facts did not answer. Try again, or use a food from the list.'
        : 'Could not reach Open Food Facts. Check the connection, or use a food from the list.',
      {cause: err}
    );
  }
  if (!res.ok) throw Error(`Open Food Facts answered with an error (${res.status}). Try again later.`);
  return productsFromSearch(await res.json());
}
