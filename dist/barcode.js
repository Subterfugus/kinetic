// Barcode lookup for the calorie dialog: the number goes to Open Food Facts (an open database filled in by volunteers
// from package labels), and the label's per-100 g values are scaled to the amount eaten. Only the number is sent.
// Parsing and checks are pure functions so they can be tested without a network or a DOM.
import {esc, num} from './ui.js';
import {NUTRIENTS, NUTRIENT_INFO, roundNutrient, nutrientText} from './nutrients.js';

const API = 'https://world.openfoodfacts.org/api/v2/product/';
const FIELDS = 'product_name,product_name_en,generic_name,brands,nutriments,serving_quantity,serving_size,quantity';
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

// EAN-8, UPC-E (8), UPC-A (12), EAN-13 and GTIN-14. UPC-E's check digit belongs to its expanded UPC-A form, so 8-digit
// codes are accepted without the check; the longer ones must pass the GS1 mod-10 check.
export function cleanBarcode(text) {
  const code = String(text ?? '').replace(/[\s-]/g, '');
  if (!/^\d+$/.test(code) || ![8, 12, 13, 14].includes(code.length)) return null;
  if (code.length === 8) return code;
  const digits = [...code].map(Number),
    check = digits.pop();
  const sum = digits.reverse().reduce((t, d, i) => t + d * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === check ? code : null;
}

// An empty string (some entries have one) is a missing value, not 0.
const number = v => {
  const n = typeof v === 'string' ? (v.trim() ? Number(v.replace(',', '.')) : NaN) : v;
  return Number.isFinite(n) && n >= 0 ? n : null;
};

// Turns an Open Food Facts product into per-100 g (or ml) values, with warnings for labels that don't add up.
export function productFromOFF(data) {
  const p = data?.product;
  if (data?.status === 0 || !p) return {error: 'Not found on Open Food Facts. Enter the values from the label.'};
  const n = p.nutriments || {};
  const kj = number(n['energy-kj_100g']) ?? (n.energy_unit === 'kcal' ? null : number(n.energy_100g));
  // A kcal value of 0 beside a positive kJ value is a gap in the entry, not a calorie-free food.
  const given = number(n['energy-kcal_100g']),
    kcal = given === null || (given === 0 && kj > 0) ? (kj === null ? given : kj / 4.184) : given;
  const name = String(p.product_name || p.product_name_en || p.generic_name || '').trim() || 'Unnamed product';
  const brand = String(p.brands || '')
    .split(',')[0]
    .trim();
  if (kcal === null) {
    // Some entries give values per serving only; without the serving's weight there is nothing to scale from.
    const kjServing = number(n['energy-kj_serving']),
      perServing = number(n['energy-kcal_serving']) ?? (kjServing === null ? null : kjServing / 4.184),
      size = String(p.serving_size || '').trim();
    return {
      error:
        perServing === null
          ? `${name} has no calorie values on Open Food Facts. Enter them from the label.`
          : `${name} lists calories only per serving on Open Food Facts (${num(perServing)} kcal ${size ? 'for ' + size : 'a serving'}), without the serving’s weight, so the amount can’t be scaled. Enter the values from the label.`
    };
  }
  const per100 = {
    kcal,
    protein: number(n.proteins_100g),
    carbs: number(n.carbohydrates_100g),
    fat: number(n.fat_100g),
    fiber: number(n.fiber_100g),
    ...Object.fromEntries(Object.entries(extendedPer100(n)).filter(([, v]) => v !== null))
  };
  const liquid =
    /\d\s*(ml|cl|dl|l)\b/i.test(`${p.quantity || ''} ${p.serving_size || ''}`) && !/\d\s*(g|kg)\b/i.test(String(p.serving_size || ''));
  const serving = number(p.serving_quantity);
  const warnings = [];
  // Fiber is left out of the total because US labels count it inside carbohydrate.
  const grams = ['protein', 'carbs', 'fat'].reduce((t, k) => t + (per100[k] || 0), 0);
  if (kcal > 900 || ['protein', 'carbs', 'fat', 'fiber'].some(k => per100[k] > 100) || grams > 105)
    warnings.push('Some values are impossible for 100 g (over 900 kcal or over 100 g of nutrients), so the entry is probably wrong.');
  else if (per100.protein !== null && per100.carbs !== null && per100.fat !== null) {
    // Atwater factors (4/4/9 kcal per g, alcohol 7 kcal per g at 0.789 g per ml of ethanol, given as % vol); fiber, polyols and
    // rounding explain smaller gaps, so only a large one is flagged. Under 40 kcal the relative gap is noisy, so a low label is
    // flagged only when the macros give at least 40 kcal and twice the label (a 0 typed for a real food).
    const alcohol = number(n.alcohol_100g) ?? 0,
      est = 4 * per100.protein + 4 * per100.carbs + 9 * per100.fat + 7 * 0.789 * alcohol;
    if (kcal >= 40 ? Math.abs(est - kcal) / kcal > 0.25 : est >= 40 && est > 2 * kcal)
      warnings.push(`The macros add up to about ${num(est)} kcal per 100 ${liquid ? 'ml' : 'g'}, not ${num(kcal)}. Check the package.`);
  }
  // Extended values are present only when the label has them; a part can't outweigh the whole it belongs to.
  const has = k => per100[k] !== null && per100[k] !== undefined,
    odd = [
      per100.sodium > 39300 && 'more sodium than pure salt holds',
      has('sugars') && has('carbs') && per100.sugars > per100.carbs + 0.5 && 'more sugars than carbohydrate',
      has('addedSugars') && has('sugars') && per100.addedSugars > per100.sugars + 0.5 && 'more added sugars than total sugars',
      has('satFat') && has('fat') && per100.satFat > per100.fat + 0.5 && 'more saturated fat than fat'
    ].filter(Boolean);
  if (odd.length) warnings.push(`The label shows ${odd.join(', ')}, which can’t be right. Check the package.`);
  if (per100.protein === null) warnings.push('No protein value on this entry.');
  return {name, brand, per100, unit: liquid ? 'ml' : 'g', serving: serving && serving > 0 && serving <= 5000 ? serving : null, warnings};
}

// Extended nutrients from Open Food Facts. Every <nutrient>_100g value there is in grams whatever unit the label used (calcium
// 0.12 means 120 mg), so minerals and vitamin C become mg and vitamins D and B12 µg. Sodium comes from salt ÷ 2.5 when only salt
// is given (EU labels show salt). Missing or empty values stay null (unknown), as for the macros.
export function extendedPer100(n) {
  const g = k => number(n[k + '_100g']),
    x = (v, f) => (v === null ? null : v * f),
    salt = g('salt'),
    sodium = g('sodium') ?? (salt === null ? null : salt / 2.5);
  return {
    sodium: x(sodium, 1000),
    sugars: g('sugars'),
    addedSugars: g('added-sugars'),
    satFat: g('saturated-fat'),
    potassium: x(g('potassium'), 1000),
    calcium: x(g('calcium'), 1000),
    iron: x(g('iron'), 1000),
    vitD: x(g('vitamin-d'), 1e6),
    vitC: x(g('vitamin-c'), 1000),
    b12: x(g('vitamin-b12'), 1e6)
  };
}

// Scales per-100 values to an amount, rounded like manual entry: whole kcal, one decimal for grams. Extended nutrients the
// product has are added, each rounded to its own precision (whole mg of sodium, 0.01 µg of B12).
export function scaleProduct(product, amount) {
  const f = amount / 100,
    r1 = v => (v === null ? null : Math.round(v * f * 10) / 10);
  const out = {
    kcal: Math.round(product.per100.kcal * f),
    protein: r1(product.per100.protein),
    carbs: r1(product.per100.carbs),
    fat: r1(product.per100.fat),
    fiber: r1(product.per100.fiber)
  };
  for (const k of NUTRIENTS) {
    const v = product.per100[k];
    if (v !== null && v !== undefined) out[k] = roundNutrient(k, v * f);
  }
  return out;
}

export async function lookupBarcode(code, fetcher = fetch) {
  let res;
  try {
    res = await fetcher(API + code + '.json?fields=' + FIELDS, {signal: AbortSignal.timeout(12000)});
  } catch (err) {
    throw Error(
      err?.name === 'TimeoutError'
        ? 'Open Food Facts did not answer. Try again or enter the values from the label.'
        : 'Could not reach Open Food Facts. Check the connection or enter the values from the label.',
      {cause: err}
    );
  }
  if (res.status === 404) return productFromOFF({status: 0});
  if (!res.ok) throw Error(`Open Food Facts answered with an error (${res.status}). Try again later.`);
  return productFromOFF(await res.json());
}

const canScan = () => typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;

export const barcodePanel = () =>
  `<details class="barcode-panel"><summary>Look up a barcode</summary><div class="barcode-find"><div class="field">` +
  `<label for="barcode">Barcode number</label>` +
  `<input id="barcode" name="barcode" form="barcode-none" inputmode="numeric" autocomplete="off" maxlength="18" placeholder="8–13 digits"></div>` +
  `<div class="button-group">${
    canScan() ? '<button type="button" class="btn small" data-barcode-scan>Scan</button>' : ''
  }<button type="button" class="btn small" data-barcode-find>Look up</button></div></div>` +
  `<video class="barcode-video" playsinline muted hidden></video><div class="barcode-result" aria-live="polite"></div>` +
  `<p class="meta">Data © Open Food Facts contributors (ODbL).</p></details>`;

// Wires the panel inside the calorie dialog. fill(entry) writes kcal, macros and description into the form. Returns check(), which
// throws while the form holds a product whose amount is empty or out of range (the fields still show the last valid amount), and
// clear(), for when another food has filled the form.
export function bindBarcode(d, fill) {
  const panel = d.querySelector('.barcode-panel');
  if (!panel) return {check() {}, clear() {}};
  const input = panel.querySelector('[name=barcode]'),
    out = panel.querySelector('.barcode-result'),
    video = panel.querySelector('video');
  let stream = null,
    product = null,
    run = 0,
    seq = 0;
  const stop = () => {
    run++;
    stream?.getTracks().forEach(t => t.stop());
    stream = null;
    video.hidden = true;
    video.srcObject = null;
  };
  d.addEventListener('close', stop, {once: true});
  // Android's back button stops the camera first and leaves the form open (native.js).
  video.addEventListener('stopscan', () => {
    stop();
    panel.querySelector('[data-barcode-scan]').textContent = 'Scan';
  });
  const okAmount = n => n > 0 && n <= 20000,
    box = () => out.querySelector('[name=barcodeAmount]'),
    mark = bad => {
      if (bad) box()?.setAttribute('aria-invalid', 'true');
      else box()?.removeAttribute('aria-invalid');
    };
  let inUse = false;
  const apply = amount => {
    if (!product) return;
    inUse = true;
    mark(!okAmount(amount));
    if (!okAmount(amount)) {
      out.querySelector('.barcode-total').textContent = 'Enter an amount above 0, up to 20,000.';
      return;
    }
    const v = scaleProduct(product, amount);
    fill({
      ...v,
      description: `${product.name}${product.brand ? ' (' + product.brand + ')' : ''} · ${num(amount, 1)} ${product.unit}`.slice(0, 160)
    });
    out.querySelector('.barcode-total').textContent =
      v.kcal < 1
        ? 'Under 1 kcal, so there is nothing to log.'
        : `${num(v.kcal)} kcal for ${num(amount, 1)} ${product.unit}, filled in below.`;
  };
  const show = p => {
    if (p.error) {
      product = null;
      inUse = false;
      out.innerHTML = `<p class="barcode-error" role="alert">${esc(p.error)}</p>`;
      return;
    }
    product = p;
    const per = p.per100,
      u = p.unit,
      start = p.serving || 100;
    const facts = [
      `${num(per.kcal)} kcal`,
      ...['protein', 'carbs', 'fat', 'fiber'].filter(k => per[k] !== null).map(k => `${num(per[k], 1)} g ${k}`)
    ].join(' · ');
    // Extended nutrients only when the dialog has their fields (tracking is on).
    const more = d.querySelector('.nutrient-row')
      ? NUTRIENTS.filter(k => per[k] != null)
          .map(k => `${NUTRIENT_INFO[k].name.toLowerCase()} ${nutrientText(k, per[k])}`)
          .join(' · ')
      : '';
    out.innerHTML =
      `<p><strong>${esc(p.name)}</strong>${p.brand ? ` · ${esc(p.brand)}` : ''}</p><p class="meta">Per 100 ${u}: ${facts}</p>${
        more ? `<p class="meta barcode-more">Also: ${esc(more)}</p>` : ''
      }${p.warnings
        .map(w => `<p class="notice warning barcode-warning">${esc(w)}</p>`)
        .join('')}<div class="barcode-amount"><div class="field"><label for="barcode-amount">Amount eaten (${u})</label>` +
      `<input id="barcode-amount" name="barcodeAmount" form="barcode-none" type="number" min="0" step="any" inputmode="decimal" value="${start}"></div>${
        p.serving ? `<button type="button" class="btn small" data-amount="${p.serving}">1 serving · ${num(p.serving, 1)} ${u}</button>` : ''
      }<button type="button" class="btn small" data-amount="100">100 ${u}</button></div><p class="meta barcode-total"></p>`;
    const amount = out.querySelector('[name=barcodeAmount]');
    amount.addEventListener('input', () => apply(Number(amount.value)));
    out.querySelectorAll('[data-amount]').forEach(
      b =>
        (b.onclick = () => {
          amount.value = b.dataset.amount;
          apply(Number(b.dataset.amount));
        })
    );
    apply(start);
  };
  const find = async () => {
    const code = cleanBarcode(input.value),
      mine = ++seq;
    if (!code) {
      product = null;
      inUse = false;
      out.innerHTML = '<p class="barcode-error" role="alert">That is not a valid barcode. Type the 8, 12 or 13 digits under the bars.</p>';
      return;
    }
    out.innerHTML = '<p class="meta">Looking up…</p>';
    try {
      const p = await lookupBarcode(code);
      if (mine === seq) show(p);
    } catch (err) {
      if (mine !== seq) return;
      product = null;
      inUse = false;
      out.innerHTML = `<p class="barcode-error" role="alert">${esc(err.message)}</p>`;
    }
  };
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      find();
    }
  });
  panel.querySelector('[data-barcode-find]').onclick = find;
  const scan = panel.querySelector('[data-barcode-scan]');
  if (scan)
    scan.onclick = async () => {
      if (stream) {
        stop();
        scan.textContent = 'Scan';
        return;
      }
      const mine = ++run;
      try {
        stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment'}, audio: false});
        if (mine !== run || !d.open) {
          stop();
          return;
        }
        video.srcObject = stream;
        video.hidden = false;
        await video.play();
        scan.textContent = 'Stop';
        /* The preview opens below the button, often behind the dialog's Save bar. */ video.scrollIntoView({block: 'center'});
        const detector = new window.BarcodeDetector({formats: FORMATS});
        const live = () => mine === run && video.isConnected && d.open;
        while (live()) {
          const codes = await detector.detect(video).catch(() => []);
          const hit = codes.map(c => cleanBarcode(c.rawValue)).find(Boolean);
          if (hit) {
            input.value = hit;
            stop();
            scan.textContent = 'Scan';
            find();
            return;
          }
          await new Promise(r => {
            setTimeout(r, 200);
          });
        }
        if (mine === run) stop();
      } catch (err) {
        if (mine !== run) return;
        stop();
        scan.textContent = 'Scan';
        out.innerHTML = `<p class="barcode-error" role="alert">${esc(
          err?.name === 'NotAllowedError'
            ? 'Camera permission was denied. Type the number instead.'
            : 'The camera could not start. Type the number instead.'
        )}</p>`;
      }
    };
  return {
    check() {
      if (!inUse || okAmount(Number(box().value))) return;
      panel.open = true;
      mark(true);
      box().focus();
      throw Error('Amount eaten: enter a number above 0, up to 20,000.');
    },
    clear() {
      inUse = false;
      mark(false);
    }
  };
}
