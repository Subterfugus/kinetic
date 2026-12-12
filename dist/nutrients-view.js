// Extended nutrients on screen (opt-in): the Settings switch, the optional fields in the calorie, food and recipe dialogs, and the
// collapsible Nutrients card on Calories. Calculations and reference values live in nutrients.js (items 55 to 58).
import {TODAY} from './store.js';
import {esc, field, num, dateLabel, toast, formData} from './ui.js';
import {
  NUTRIENTS,
  NUTRIENT_INFO,
  nutrientReference,
  dayNutrients,
  periodNutrients,
  nutrientStatus,
  nutrientText,
  hasNutrients,
  nutrientsOf
} from './nutrients.js';

export const tracking = state => !!state?.profile?.trackNutrients;
const label = k => `${NUTRIENT_INFO[k].name} (${NUTRIENT_INFO[k].unit})`;

// The optional fields, folded away under one summary so the dialog stays short. Only while tracking is on; open when the record has values.
// prefix and attrs let the recipe editor use detached inputs (its manual ingredient row isn't part of the dialog's form).
export function nutrientFields(state, r = {}, {prefix = '', attrs = ''} = {}) {
  if (!tracking(state)) return '';
  return `<details class="nutrient-row"${hasNutrients(r) ? ' open' : ''}><summary>More nutrients · optional</summary><div class="form-grid nutrient-grid">${NUTRIENTS.map(
    k => field(prefix + k, label(k), r?.[k] ?? '', 'number', `min="0" max="${NUTRIENT_INFO[k].max}" step="any" ${attrs}`)
  ).join('')}</div><p class="meta">Leave a box blank when the amount is unknown.</p></details>`;
}
// The nutrients to save from a submitted dialog: the fields when they are there, otherwise the record's own values, so editing
// an entry while tracking is off never drops what it had.
export const nutrientInput = (fd, record) =>
  fd.has(NUTRIENTS[0]) ? Object.fromEntries(NUTRIENTS.map(k => [k, fd.get(k)])) : nutrientsOf(record);
// Writes a picked food's nutrients into the fields (blank where it has none) and opens them when there are values.
export function fillNutrients(root, e, prefix = '') {
  let any = false;
  for (const k of NUTRIENTS) {
    const i = root.querySelector(`[name="${prefix + k}"]`);
    if (!i) return;
    i.value = e?.[k] ?? '';
    if (i.value !== '') any = true;
  }
  const box = root.querySelector('.nutrient-row');
  if (box && any) box.open = true;
}

// ---------- Settings ----------
export function nutrientSettings(C) {
  bind(C);
  const p = C.state.profile;
  return (
    `<section class="settings-part" id="set-nutrients"><h3>Nutrients</h3>` +
    `<p class="meta">Sodium, sugars, saturated fat, potassium, calcium, iron and vitamins C, D and B12.</p><label class="check">` +
    `<input type="checkbox" name="trackNutrients" data-nutrient-pref ${p.trackNutrients ? 'checked' : ''}>Track more nutrients</label>${
      p.trackNutrients
        ? `<p class="meta">Reference values use the age and body in Your details${
            p.sex && p.age
              ? ''
              : ` (${[!p.sex && 'no body chosen', !p.age && 'no age'].filter(Boolean).join(', ')}; some values then can’t be picked)`
          }.</p>`
        : ''
    }</section>`
  );
}

// ---------- Calories page ----------
const STATUS = {
  over: 'Over the limit',
  within: 'Under the limit for the day',
  reached: 'Reached',
  below: 'Below the reference for the day'
};
function meter(C, k, t) {
  const ref = nutrientReference(C.state.profile, k),
    v = t[k],
    rec = t.recorded[k],
    st = nutrientStatus(v, rec, t.entries, ref, t.complete),
    limit = ref.kind === 'limit';
  const coverage = rec < t.entries ? `Recorded for ${rec} of ${t.entries} entries, so the total may be higher.` : '';
  return (
    `<div class="nutrient-meter ${ref.kind}" data-nutrient="${k}"><div class="meter-head"><span>${NUTRIENT_INFO[k].name}</span>` +
    `<span class="mono">${v === null ? '—' : nutrientText(k, v)}${
      ref.value !== null ? ` <small>${limit ? 'limit' : ref.custom ? 'target' : esc(ref.label)} ${nutrientText(k, ref.value)}</small>` : ''
    }</span></div>${
      ref.value !== null
        ? `<div class="progress nutrient-bar ${ref.kind} ${st || ''}" aria-hidden="true"><span style="width:${Math.min(100, ((v || 0) / ref.value) * 100)}%"></span></div>`
        : ''
    }${
      coverage || (st && STATUS[st])
        ? `<p class="meta nutrient-note">${[st && STATUS[st], coverage].filter(Boolean).join('. ').replace(/\.\./g, '.')}</p>`
        : ''
    }</div>`
  );
}

// The card: the selected day's totals against labelled references (limits for sodium, sugars and saturated fat; intakes to reach
// for the micronutrients), what each total covers, 7-day averages from complete days only, and the person's own numbers.
export function nutrientsCard(C, day) {
  const s = C.state;
  if (!tracking(s)) return '';
  bind(C);
  const p = s.profile,
    t = dayNutrients(s, day),
    w = periodNutrients(s, day, 7),
    any = NUTRIENTS.filter(k => t[k] !== null),
    when = day === TODAY() ? 'today' : dateLabel(day);
  const head = !t.entries
    ? `Nothing logged ${when === 'today' ? 'today' : 'on ' + when}`
    : any.length
      ? any
          .slice(0, 2)
          .map(k => `${NUTRIENT_INFO[k].name} ${nutrientText(k, t[k])}`)
          .join(' · ') + (any.length > 2 ? ` · ${any.length - 2} more` : '')
      : 'No nutrient amounts on these entries';
  const avg = k => {
    const x = w[k];
    return (
      `<div class="row"><span>${NUTRIENT_INFO[k].name}</span>` +
      `<strong>${nutrientText(k, x.average)} <small>${x.days} ${x.days === 1 ? 'day' : 'days'}</small></strong></div>`
    );
  };
  // Only nutrients with a value get a meter or an average row; the rest are named in one line, so the card stays short.
  const names = ks =>
      ks
        .map((k, i) =>
          i ? NUTRIENT_INFO[k].name.toLowerCase().replace(/vitamin (\w+)/, (m, x) => 'vitamin ' + x.toUpperCase()) : NUTRIENT_INFO[k].name
        )
        .join(', '),
    none = NUTRIENTS.filter(k => t[k] === null),
    avgs = NUTRIENTS.filter(k => w[k].days),
    noAvg = NUTRIENTS.filter(k => !w[k].days);
  const refs = NUTRIENTS.map(k => [k, nutrientReference(p, k)]);
  return (
    `<section class="card nutrients-card" id="nutrients"><details id="nutrients-details"${C.ui.nutrientsOpen ? ' open' : ''}>` +
    `<summary><h2>Nutrients</h2><span class="meta">${esc(head)}</span></summary>
<p class="meta">${when === 'today' ? 'Today' : dateLabel(day)} · ${t.entries} ${t.entries === 1 ? 'entry' : 'entries'}${t.complete ? ', marked complete' : ''}.</p>
${any.length ? `<div class="nutrient-meters">${any.map(k => meter(C, k, t)).join('')}</div>` : ''}${
      t.entries && none.length ? `<p class="meta nutrient-none">Not recorded on any entry: ${esc(names(none))}.</p>` : ''
    }
<h3 class="subsection">Average per day, complete days</h3>` +
    `<p class="meta">Last 7 days to ${when}: ${w.complete} ${w.complete === 1 ? 'day' : 'days'} marked complete.</p>${
      w.complete
        ? avgs.map(avg).join('') + (noAvg.length ? `<p class="meta nutrient-none">No complete day yet for: ${esc(names(noAvg))}.</p>` : '')
        : '<p class="meta">Mark a day complete once everything is logged to see an average.</p>'
    }
<details class="fine">` +
    `<summary>Your own limits and targets</summary><form id="nutrient-target-form">` +
    `<div class="form-grid nutrient-grid">${NUTRIENTS.map(k => {
      const [lo, hi] = NUTRIENT_INFO[k].target,
        r = refs.find(x => x[0] === k)[1],
        own = p.nutrientTargets?.[k];
      return field(
        k + '-ntarget',
        `${NUTRIENT_INFO[k].name} ${NUTRIENT_INFO[k].kind === 'limit' ? 'limit' : 'target'} (${NUTRIENT_INFO[k].unit})`,
        own ?? '',
        'number',
        `min="${lo}" max="${hi}" step="any"${!r.custom && r.value !== null ? ` placeholder="${r.value}"` : ''}`
      );
    }).join('')}</div><p class="meta">Leave a box empty to use the reference value.</p><div class="button-group">` +
    `<button class="btn small" type="submit">Save limits and targets</button></div></form></details></details></section>`
  );
}

// One listener each for the Settings switch, the targets form and the card's open state, with the context from the last render.
let ctx = null;
function bind(C) {
  const first = !ctx;
  ctx = C;
  if (!first) return;
  document.addEventListener('change', async e => {
    if (!e.target.matches?.('[data-nutrient-pref]') || !ctx.state) return;
    ctx.state.profile.trackNutrients = e.target.checked;
    try {
      await ctx.save('Nutrient tracking ' + (e.target.checked ? 'on' : 'off'));
    } catch (err) {
      e.target.checked = !!ctx.state?.profile.trackNutrients;
      toast(err.message);
    }
  });
  document.addEventListener('submit', async e => {
    if (e.target.id !== 'nutrient-target-form' || !ctx.state) return;
    e.preventDefault();
    const fd = formData(e.target),
      next = {};
    try {
      for (const k of NUTRIENTS) {
        const v = fd.get(k + '-ntarget');
        if (v === '' || v === null) continue;
        const n = Number(v),
          [lo, hi] = NUTRIENT_INFO[k].target;
        if (!Number.isFinite(n) || n < lo || n > hi)
          throw Error(
            `Enter a ${NUTRIENT_INFO[k].name.toLowerCase()} ${NUTRIENT_INFO[k].kind === 'limit' ? 'limit' : 'target'} from ${num(lo, 2)} to ${num(hi)} ${NUTRIENT_INFO[k].unit}, or leave it empty.`
          );
        next[k] = n;
      }
      ctx.state.profile.nutrientTargets = next;
      await ctx.save('Nutrient limits and targets saved');
    } catch (err) {
      toast(err.message);
    }
  });
  document.addEventListener(
    'toggle',
    e => {
      if (e.target.id === 'nutrients-details' && ctx.ui) ctx.ui.nutrientsOpen = e.target.open;
    },
    true
  );
}
