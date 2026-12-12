// Snap or describe a meal: the fast way to log food with the coach's connection. Photos and/or a few words go in one
// structured request (no journal, no chat history), the answer is validated and clamped (meal-estimate.js), and a review
// screen lets the person fix every item before anything is written. Logging goes through addCalorieEntry and saveFood, the
// calorie dialog's own rules. Photos live in memory only while the dialog's draft does, and are dropped on log, Start over or lock.
import {esc, icon, num, modal, toast, dateLabel, select, field} from './ui.js';
import {TODAY} from './store.js';
import * as ai from './ai.js';
import * as gpt from './chatgpt.js';
import {MACROS, MEALS, MEAL_NAMES, addCalorieEntry, saveFood} from './nutrition.js';
import {calorieDialog} from './nutrition-view.js';
import {nutrientText} from './nutrients.js';
import {
  systemFor,
  schemaFor,
  answerText,
  sourcesFrom,
  ESTIMATED,
  LIMITS,
  buildMessages,
  extractJSON,
  parseEstimate,
  scaled,
  setScale,
  setGrams,
  setValue,
  blankItem,
  totals,
  toEntries,
  toFood,
  forRefine,
  mealForHour,
  photoSize,
  streamedNames,
  mealName
} from './meal-estimate.js';

// The default model and effort are set in ai.js, defaults().
export const MEAL_MODELS = [
  ...ai.MODELS.map(m => [m.id, m.name + (m.id === ai.defaults().mealModel ? ' (default)' : '')]),
  ['coach', 'The coach’s model and effort']
];
export const mealModel = settings => {
  const s = ai.cleanSettings(settings);
  return s.mealModel === 'coach' ? {model: s.model, effort: s.effort} : {model: s.mealModel, effort: s.mealEffort};
};
const effortName = v => ai.EFFORTS.find(([id]) => id === v)?.[1] || (v ? v[0].toUpperCase() + v.slice(1) : 'Default');

// The model and effort selects for estimates, shared by Coach settings and this dialog. With "The coach’s model and effort" the
// effort select is off and shows the coach's level; data-own keeps the person's own choice for when they switch back.
// `id` starts the ids, so this dialog can open over Coach settings without its labels pointing at the form behind it.
const COACH_EFFORT = 'Same as the coach.';
export function mealFields(settings, modelLabel, effortLabel, id = 'f') {
  const s = ai.cleanSettings(settings),
    models = ai.modelsFor(s),
    options = gpt.plan(s)
      ? [...models.map(m => [m.id, m.name + (m.id === gpt.lightest(models) ? ' (default)' : '')]), MEAL_MODELS.at(-1)]
      : MEAL_MODELS,
    coach = s.mealModel === 'coach';
  return (
    select('mealModel', modelLabel, s.mealModel, options) +
    select('mealEffort', effortLabel, mealModel(s).effort, ai.effortsFor(s, mealModel(s).model), coach ? COACH_EFFORT : ' ')
      .replace('<small> ', '<small>')
      .replace('<select ', `<select data-own="${s.mealEffort}" aria-describedby="f-mealEffort-help"${coach ? ' disabled' : ''} `)
      .replace('<small>', '<small id="f-mealEffort-help">')
  ).replaceAll('"f-meal', `"${id}-meal`);
}
// After a change in either form. Returns the person's own effort choice, which the disabled select doesn't submit.
export function syncMealFields(form, coachEffort, s) {
  const e = form.querySelector('[name=mealEffort]'),
    coach = form.querySelector('[name=mealModel]').value === 'coach';
  if (!e.disabled) e.dataset.own = e.value;
  if (gpt.plan(s)) {
    const model = coach ? form.elements.model?.value || s.model : form.elements.mealModel.value;
    const options = ai.effortsFor(s, model);
    e.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
    if (!coach && !options.some(([v]) => v === e.dataset.own))
      e.dataset.own = ai.cleanSettings({...s, mealModel: model, mealEffort: e.dataset.own}).mealEffort;
  }
  e.disabled = coach;
  e.value = coach ? coachEffort : e.dataset.own;
  e.closest('.field').querySelector('small').textContent = coach ? COACH_EFFORT : '';
  return e.dataset.own;
}

const fresh = () => ({
  phase: 'input',
  photos: [],
  text: '',
  meal: '',
  date: '',
  error: null,
  est: null,
  items: [],
  name: '',
  nameEdited: false,
  correction: '',
  said: [],
  runs: [],
  separate: false,
  keepFood: false,
  live: null,
  from: ''
});
const S = {gen: 0, ...fresh()};
let ctx = null;
const plain = message => Object.assign(Error(message), {plain: true});
// Called from resetCoach (lock, passphrase change, journal reset): stops a request in flight and forgets photos and drafts.
export function resetMealAi() {
  S.gen++;
  S.live?.controller.abort();
  Object.assign(S, fresh());
}

// Opens the dialog. `settings` are the coach's (already loaded and ready); onSettings saves a changed model or effort.
// A draft or an unlogged estimate from earlier in this session comes back as it was.
// date: the day food goes to where it was opened; a draft keeps a date changed in this dialog until it is opened for another day.
// meal: one already chosen there, which wins over the guess by the hour.
export function openMealAi(C, {settings, onSettings, date = '', meal = '', text = ''} = {}) {
  ctx = {C, settings, onSettings};
  const blank = S.phase === 'input' && !S.photos.length && !S.text.trim() && !S.error;
  if (blank) {
    S.meal = mealForHour(new Date().getHours());
    S.text = String(text || '').slice(0, LIMITS.text);
  }
  if (S.phase === 'input') {
    if (MEALS.includes(meal)) S.meal = meal;
    if (date && (blank || date !== S.from)) S.date = date;
    S.from = date;
  }
  if (!S.date || S.date > TODAY()) S.date = TODAY();
  const d = modal('Snap or describe a meal', '', () => {}),
    form = d.querySelector('form');
  form.classList.add('meal-ai');
  form.noValidate = true;
  form.onsubmit = e => {
    e.preventDefault();
    if (S.phase === 'input') estimate(form);
    else if (S.phase === 'review') logMeal(form);
  };
  // Closing the dialog stops an estimate in progress; what was typed and the photos stay for next time.
  const closed = d.onclose;
  d.onclose = () => {
    if (S.live?.form === form) S.live.controller.abort();
    closed?.call(d);
  };
  form.addEventListener('click', e => click(e, form));
  form.addEventListener('input', e => input(e, form));
  form.addEventListener('change', e => change(e, form));
  form.addEventListener('paste', e => {
    const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
    if (files.length && S.phase === 'input') {
      e.preventDefault();
      addPhotos(form, files);
    }
  });
  if (S.live) S.live.form = form;
  paint(form);
  // After modal()'s own first-field focus: on a phone the photo buttons, not the keyboard; the totals when reviewing.
  queueMicrotask(() => {
    const q =
      S.phase === 'review'
        ? '.meal-ai-total'
        : S.phase === 'busy'
          ? '[data-m=stop]'
          : S.photos.length || coarse()
            ? '[data-m=camera],[data-m=files],textarea'
            : 'textarea';
    form.querySelector(q)?.focus({preventScroll: true});
  });
  return d;
}

// When the answer had no name for the meal, the description follows the items as they are edited, until the person types their own.
const autoName = () => {
  if (S.est && !S.est.named && !S.nameEdited) S.name = mealName(S.items);
};

// ---------- Rendering ----------
const coarse = () => matchMedia('(pointer:coarse)').matches;
const imperial = () => ctx?.C.state.profile.units === 'imperial';
const macroLine = x =>
  MACROS.filter(k => x[k] !== null && x[k] !== undefined)
    .map(k => `${num(x[k], x[k] < 10 ? 1 : 0)} g ${k}`)
    .join(' · ');
const CONF = {low: 'Low confidence', medium: 'Medium confidence', high: 'High confidence'};
// Three decimals below 10 cents.
const money = c => (c == null ? '' : '$' + (c < 0.1 ? c.toFixed(3) : c.toFixed(2)));
const modelName = id => ai.modelsFor(ctx.settings).find(m => m.id === id)?.name || id;
const thumbs = (remove = true) =>
  S.photos.length
    ? `<div class="meal-ai-photos${remove ? '' : ' small'}">${S.photos
        .map(
          (src, i) =>
            `<figure class="meal-ai-thumb"><img src="${src}" alt="Meal photo ${i + 1}">${
              remove
                ? `<button type="button" class="btn ghost small" data-m="unphoto:${i}" aria-label="Remove photo ${i + 1}">${icon('close')}</button>`
                : ''
            }</figure>`
        )
        .join('')}</div>`
    : '';
const errorBox = () =>
  S.error
    ? `<div class="meal-ai-alert${S.error.notice ? ' notice' : ''}" role="alert"><p>${esc(S.error.message)}</p>${
        (S.error.limit ? gpt.usageLink(true) : '') +
        (S.phase === 'input' && !S.error.input ? `<button type="button" class="btn small" data-m="hand">Enter it by hand</button>` : '')
      }</div>`
    : '';

function inputHTML() {
  const s = ctx.settings,
    room = LIMITS.photos - S.photos.length;
  return (
    `<p class="meta meal-ai-lede">Take a photo, describe what you ate, or both. You check every number before anything is logged.</p>
 ${thumbs()}
 ${
   room > 0
     ? `<div class="meal-ai-add">${
         coarse()
           ? `<button type="button" class="btn" data-m="camera">${icon('camera')}${S.photos.length ? 'Another photo' : 'Take a photo'}</button>`
           : ''
       }<button type="button" class="btn" data-m="files">${icon(coarse() ? 'plus' : 'camera')}${
         coarse() ? 'From gallery' : S.photos.length ? 'Add another photo' : 'Add photos'
       }</button></div>`
     : `<p class="meta">Up to ${LIMITS.photos} photos.</p>`
 }
 <input type="file" accept="image/*" capture="environment" id="meal-ai-camera" hidden>` +
    `<input type="file" accept="image/*" multiple id="meal-ai-files" hidden>
 <div class="field"><label for="meal-ai-text">What did you eat?${S.photos.length ? ' · optional' : ''}</label>` +
    `<textarea id="meal-ai-text" name="text" rows="3" maxlength="${LIMITS.text}" placeholder="2 eggs, toast with butter, flat white" enterkeyhint="go">${esc(S.text)}</textarea></div>
 <div class="form-grid">${select('meal', 'Meal', S.meal, [['', 'Not set'], ...MEALS.map(m => [m, MEAL_NAMES[m]])])}${field(
   'mealDate',
   'Date',
   S.date,
   'date',
   'max="' + TODAY() + '"'
 )}</div>
 ${errorBox()}
 <details class="fine meal-ai-about">` +
    `<summary>Model, effort and privacy</summary><div class="form-grid">${mealFields(
      s,
      'Model for estimates',
      'Effort for estimates',
      'meal-ai'
    )}</div><p class="meal-ai-uses">${esc(usesText(s))}</p>` +
    (gpt.plan(s)
      ? gpt.planLabel +
        '<p>Photos and text go to OpenAI. Photos aren’t kept after you log the meal. Naming a product can add a web search.</p></details>'
      : `<p>Photos and text go to Anthropic. Photos aren’t kept after you log the meal. Naming a product can add a web search, about 1 cent.</p></details>`)
  );
}
const usesText = s => {
  const {model, effort} = mealModel(s);
  return (
    `Uses ${modelName(model)} at ${effortName(effort)} effort${s.mealModel === 'coach' ? ', from Coach settings' : ''}.` +
    (gpt.plan(s) ? '' : ' Higher effort is slower and costs more.')
  );
};
function busyHTML() {
  const l = S.live,
    names = streamedNames(l.text),
    {model, effort} = mealModel(ctx.settings);
  return (
    `${thumbs(false)}<div class="meal-ai-busy" aria-busy="true"><div class="meal-ai-progress">` +
    `<span class="meal-ai-spinner" aria-hidden="true"></span><strong class="meal-ai-doing">${doingText(l)}</strong>` +
    `<span class="meta meal-ai-secs">${secs(l.started)}</span></div><p class="meta meal-ai-query">${queryText(l)}</p>` +
    `<ul class="meal-ai-found" aria-label="Foods found so far">${foundHTML(names)}</ul>` +
    `<p class="meta meal-ai-wait">${waitText(l, names)}</p>` +
    `<p class="meta">${esc(modelName(model))}, ${esc(effortName(effort))} effort. Stop or close to cancel; nothing is logged until you review it.</p></div>`
  );
}
const doingText = l =>
  l.searching !== null
    ? 'Searching the web…'
    : l.searched
      ? 'Working out the numbers…'
      : l.refine
        ? 'Re-estimating with your correction…'
        : S.photos.length
          ? 'Looking at your meal…'
          : 'Reading your description…';
const queryText = l => (l.searching ? '“' + esc(l.searching.slice(0, 120)) + '”' : '');
const duration = s => (s < 60 ? s + ' s' : `${Math.floor(s / 60)} min ${s % 60} s`);
const elapsed = t => Math.round((Date.now() - t) / 1000),
  secs = t => {
    const s = elapsed(t);
    return s >= 1 ? duration(s) : '';
  };
// Claude thinks before it writes, and at high effort that can be a long time with nothing to show but the clock.
const waitText = (l, names) =>
  names.length || l.searching !== null || elapsed(l.started) < 8
    ? ''
    : 'Still waiting for ' + ai.providerName(ctx.settings) + '. Foods appear here as soon as it starts writing.';
const foundHTML = names => names.map(n => `<li>${icon('check')}${esc(n)}</li>`).join('');

function itemHTML(it, i) {
  const x = scaled(it),
    v = Math.log2(it.scale || 1).toFixed(2),
    label = esc(it.name || 'New item');
  return (
    `<li class="meal-ai-item${it.warn ? ' warn' : ''}" data-item="${i}">
  <div class="meal-ai-item-head"><label class="sr-only" for="meal-ai-name-${i}">Item ${i + 1} name</label>` +
    `<input id="meal-ai-name-${i}" class="meal-ai-name" data-f="name" value="${esc(it.name)}" maxlength="${LIMITS.name}" placeholder="Food name" autocomplete="off">` +
    `<button type="button" class="btn ghost small" data-m="remove:${i}" aria-label="Remove ${label}">${icon('close')}</button></div>
  ${
    it.portion || !it.added
      ? `<p class="meta meal-ai-portion">${esc(it.portion)}${
          it.added ? '' : `${it.portion ? ' · ' : ''}${CONF[it.confidence].toLowerCase()}`
        }</p>`
      : ''
  }
  ${
    it.added
      ? ''
      : `<div class="meal-ai-amount"><label for="meal-ai-scale-${i}">Amount</label>` +
        `<output for="meal-ai-scale-${i}">${esc(amountText(it, false))}</output>` +
        `<input id="meal-ai-scale-${i}" type="range" data-f="scale" min="-2" max="2" step="0.05" value="${v}" aria-valuetext="${esc(amountText(it))}">${
          it.grams
            ? `<label class="meal-ai-grams"><span class="sr-only">Weight of ${label} in ${imperial() ? 'ounces' : 'grams'}</span>` +
              `<input type="number" data-f="grams" inputmode="decimal" min="0" step="any" value="${weightValue(x.grams)}">` +
              `<span>${imperial() ? 'oz' : 'g'}</span></label>`
            : ''
        }</div>`
  }
  <p class="meal-ai-numbers">${numbersHTML(it)}</p>
  ${it.warn ? `<p class="meal-ai-warn">${esc(it.warn)} Check the numbers.</p>` : ''}
  <details class="meal-ai-edit"${it.added ? ' open' : ''}><summary>Edit numbers</summary><div class="meal-ai-edit-grid">${[
    'kcal',
    ...MACROS
  ]
    .map(
      k =>
        `<label>${
          k === 'kcal' ? 'kcal' : k[0].toUpperCase() + k.slice(1) + ' (g)'
        }<input type="number" data-f="${k}" inputmode="decimal" min="0" step="any" value="${x[k] ?? ''}"></label>`
    )
    .join('')}</div></details>
 </li>`
  );
}
const weightValue = g => (g == null ? '' : imperial() ? Math.round((g / 28.3495) * 10) / 10 : g);
// The slider's spoken value includes the weight; the visible one doesn't, since the weight field sits beside it.
const amountText = (it, weight = true) => {
  const x = scaled(it),
    s = it.scale || 1;
  return (
    (s === 1 ? 'As estimated' : '×' + Math.round(s * 100) / 100) +
    (weight && x.grams ? ` · ${imperial() ? num(x.grams / 28.3495, 1) + ' oz' : num(x.grams) + ' g'}` : '')
  );
};
const numbersHTML = it => {
  const x = scaled(it);
  return `<strong>${num(x.kcal)} kcal</strong>${
    it.added || x.low === x.high ? '' : ` <span class="meta">${num(x.low)}–${num(x.high)}</span>`
  }${macroLine(x) ? ` · ${macroLine(x)}` : ''}`;
};
function totalHTML() {
  const t = totals(S.items);
  return `<div class="meal-ai-kcal"><span class="mono">${num(t.kcal)}</span> kcal</div><p class="meal-ai-range">Likely ${num(t.low)}–${num(t.high)} kcal${
    S.est ? ` · <span class="pill">${CONF[S.est.confidence]}</span>` : ''
  }</p>${macroLine(t) ? `<p class="meal-ai-macros">${macroLine(t)}</p>` : ''}${
    t.partial.length
      ? `<p class="meta">Some items have no ${t.partial.join(' or ')} amount, so ${t.partial.length > 1 ? 'those totals' : 'that total'} may be low.</p>`
      : ''
  }${estimatedHTML(t)}`;
}
// Sodium, sugars and saturated fat, when extended nutrients are on: labelled as estimates, with how many items have one.
function estimatedHTML(t) {
  const ks = Object.values(ESTIMATED).filter(k => t[k] != null);
  if (!ks.length) return '';
  const n = S.items.filter(i => i.name || i.kcal).length;
  return `<p class="meta meal-ai-nutrients">Estimated ${ks
    .map(
      k =>
        ({sodium: 'sodium', sugars: 'sugars', satFat: 'saturated fat'})[k] +
        ' ' +
        nutrientText(k, t[k]) +
        (t.counted[k] < n ? ` (${t.counted[k]} of ${n} items)` : '')
    )
    .join(' · ')}. Rough guesses from typical recipes; edit the entry if you know better.</p>`;
}
const sourcesHTML = list =>
  list?.length
    ? `<p class="meta meal-ai-sources">Figures from ${list
        .map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.site)}</a>`)
        .join(', ')}</p>`
    : '';
function reviewHTML() {
  autoName();
  const e = S.est,
    run = S.runs.at(-1),
    spent = S.runs.reduce((a, r) => a + (r.cost || 0), 0);
  return (
    `${thumbs(false)}<section class="meal-ai-total" tabindex="-1" aria-label="Estimate">${totalHTML()}</section>
 ${e.note ? `<p class="meta meal-ai-note">${esc(e.note)}</p>` : ''}
 ${sourcesHTML(e.sources)}
 <ul class="meal-ai-items" aria-label="Items">${S.items.map(itemHTML).join('')}</ul>
 <button type="button" class="btn small" data-m="add">${icon('plus')}Add an item</button>
 ${
   e.assumptions.length
     ? `<div class="meal-ai-notes"><h3>Assumed</h3><ul>${e.assumptions.map(a => `<li>${esc(a)}</li>`).join('')}</ul></div>`
     : ''
 }
 <div class="meal-ai-refine">${
   e.questions.length
     ? `<h3>${ai.providerName(ctx.settings)} asks</h3><div class="meal-ai-questions">${e.questions
         .map((q, i) => `<button type="button" class="btn small ghost" data-m="ask:${i}">${esc(q)}</button>`)
         .join('')}</div>`
     : ''
 }${
   S.said.length ? `<p class="meta">You said: ${S.said.map(s => '“' + esc(s) + '”').join(' · ')}</p>` : ''
 }<div class="field"><label for="meal-ai-correction">Correct or answer</label>` +
    `<textarea id="meal-ai-correction" name="correction" rows="2" maxlength="${LIMITS.correction}" placeholder="It was 2 slices, no butter">${esc(S.correction)}</textarea></div>` +
    `<button type="button" class="btn" data-m="refine">Re-estimate</button></div>
 ${errorBox()}
 <fieldset class="meal-ai-log"><legend>Log it</legend><div class="form-grid">${select('meal', 'Meal', S.meal, [
   ['', 'Not set'],
   ...MEALS.map(m => [m, MEAL_NAMES[m]])
 ])}${field('mealDate', 'Date', S.date, 'date', 'max="' + TODAY() + '"')}</div>${field(
   'mealName',
   'Description',
   S.name,
   'text',
   'maxlength="160"'
 )}<label class="check">` +
    `<input type="checkbox" name="separate"${S.separate ? ' checked' : ''}> Log each item as its own entry</label>` +
    `<label class="check"><input type="checkbox" name="keepFood"${S.keepFood ? ' checked' : ''}> Save to My foods as one meal</label></fieldset>
 <p class="meta meal-ai-honest">An estimate, not a measurement. In studies, AI estimates from a single photo were off by about a third on average and ran low on large portions (Fridolfsson 2025; O’Hara 2025). Weighing is more accurate; adjust the amounts before logging.</p>
 ${
   run
     ? `<p class="meta meal-ai-cost">${esc(modelName(run.model))}${run.cost != null ? ' · ' + money(run.cost) : ''}${
         run.searches ? ` with ${run.searches} web search${run.searches > 1 ? 'es' : ''}` : ''
       } · ${duration(run.secs)}${S.runs.length > 1 && run.cost != null ? ` · ${money(spent)} in all` : ''}</p>${gpt.plan(ctx.settings) ? gpt.planLabel : ''}`
     : ''
 }`
  );
}
function footer() {
  if (S.phase === 'busy')
    return `<button type="button" class="btn" data-m="stop">${icon('stop')}Stop</button><button class="btn primary" type="submit" disabled>Estimating…</button>`;
  if (S.phase === 'review')
    return (
      `<button type="button" class="btn ghost" data-m="again">Start over</button>` +
      `<button class="btn primary" type="submit">${icon('check')}Log ${num(totals(S.items).kcal)} kcal</button>`
    );
  return `<button type="button" class="btn" data-close>Cancel</button><button class="btn primary" type="submit">${icon('send')}Estimate</button>`;
}
function paint(form) {
  if (!ctx) return;
  form.innerHTML = `${
    S.phase === 'busy' ? busyHTML() : S.phase === 'review' ? reviewHTML() : inputHTML()
  }<p class="error" role="alert"></p><p class="sr-only" role="status" id="meal-ai-status"></p><div class="modal-footer">${footer()}</div>`;
  form.querySelectorAll('[data-close]').forEach(b => (b.onclick = () => document.querySelector('#modal').close()));
}
// Live parts only, so typing and focus aren't disturbed: the elapsed time and the foods found so far.
let frame = 0;
function progress() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    const form = S.live?.form;
    if (!form?.isConnected) return;
    const s = form.querySelector('.meal-ai-secs'),
      f = form.querySelector('.meal-ai-found'),
      w = form.querySelector('.meal-ai-wait'),
      q = form.querySelector('.meal-ai-query'),
      h = form.querySelector('.meal-ai-doing'),
      names = streamedNames(S.live.text);
    if (s) s.textContent = secs(S.live.started);
    if (q) q.innerHTML = queryText(S.live);
    if (h) {
      const t = doingText(S.live);
      if (h.textContent !== t) {
        h.textContent = t;
        status(form, t);
      }
    }
    if (w) {
      const t = waitText(S.live, names);
      if (w.textContent !== t) {
        w.textContent = t;
        if (t) status(form, t);
      }
    }
    if (f) {
      if (names.length !== f.children.length) f.innerHTML = foundHTML(names);
    }
  });
}
// After an edit: the item's figures, the totals and the Log button, leaving the field being typed in alone.
function refresh(form, i, src) {
  const it = S.items[i],
    li = form.querySelector(`[data-item="${i}"]`);
  if (it && li) {
    const x = scaled(it);
    li.querySelector('.meal-ai-numbers').innerHTML = numbersHTML(it);
    const r = li.querySelector('[data-f=scale]'),
      o = li.querySelector('output');
    if (r) {
      if (r !== src) r.value = Math.log2(it.scale || 1).toFixed(2);
      r.setAttribute('aria-valuetext', amountText(it));
    }
    if (o) o.textContent = amountText(it, false);
    const g = li.querySelector('[data-f=grams]');
    if (g && g !== src) g.value = weightValue(x.grams);
    if (src?.dataset.f === 'scale' || src?.dataset.f === 'grams')
      for (const k of ['kcal', ...MACROS]) {
        const el = li.querySelector(`[data-f=${k}]`);
        if (el) el.value = x[k] ?? '';
      }
  }
  form.querySelector('.meal-ai-total').innerHTML = totalHTML();
  const b = form.querySelector('.modal-footer [type=submit]');
  if (b && S.phase === 'review') b.innerHTML = `${icon('check')}Log ${num(totals(S.items).kcal)} kcal`;
}

// ---------- Events ----------
function input(e, form) {
  const t = e.target,
    f = t.dataset.f,
    li = t.closest('[data-item]');
  if (li && f) {
    const i = Number(li.dataset.item),
      it = S.items[i];
    if (!it) return;
    if (f === 'name') {
      it.name = t.value.slice(0, LIMITS.name);
      li.querySelector('[data-m^=remove]')?.setAttribute('aria-label', 'Remove ' + (it.name || 'new item'));
      const before = S.name;
      autoName();
      const d = form.querySelector('[name=mealName]');
      if (d && S.name !== before) d.value = S.name;
      return;
    }
    if (f === 'scale') setScale(it, 2 ** Number(t.value));
    else if (f === 'grams') {
      const n = Number(t.value);
      if (t.value !== '' && n > 0) setGrams(it, imperial() ? n * 28.3495 : n);
    } else {
      setValue(it, f, t.value);
      it.edited = true;
    }
    refresh(form, i, t);
    return;
  }
  if (t.name === 'text') S.text = t.value;
  else if (t.name === 'correction') S.correction = t.value;
  else if (t.name === 'mealName') {
    S.name = t.value;
    S.nameEdited = true;
  }
}
function change(e, form) {
  const t = e.target;
  if (t.name === 'meal') S.meal = MEALS.includes(t.value) ? t.value : '';
  else if (t.name === 'mealDate') S.date = t.value;
  else if (t.name === 'separate') S.separate = t.checked;
  else if (t.name === 'keepFood') S.keepFood = t.checked;
  else if (t.name === 'mealModel' || t.name === 'mealEffort') {
    const mealEffort = syncMealFields(form, ctx.settings.effort, ctx.settings),
      next = {...ctx.settings, mealModel: form.querySelector('[name=mealModel]').value, mealEffort};
    ctx.settings = next;
    Promise.resolve(ctx.onSettings?.(next)).catch(err => toast('The choice couldn’t be saved: ' + err.message));
    form.querySelector('.meal-ai-uses').textContent = usesText(next);
  } else if (t.id === 'meal-ai-camera' || t.id === 'meal-ai-files') {
    const files = [...t.files];
    t.value = '';
    if (files.length) addPhotos(form, files);
  } else if (t.dataset.f === 'grams' || MACROS.includes(t.dataset.f) || t.dataset.f === 'kcal') {
    const li = t.closest('[data-item]');
    if (li) refresh(form, Number(li.dataset.item));
  }
}
function click(e, form) {
  const b = e.target.closest('[data-m]');
  if (!b || !form.contains(b)) return;
  const [m, arg] = b.dataset.m.split(':'),
    i = Number(arg);
  if (m === 'camera' || m === 'files') {
    form.querySelector('#meal-ai-' + m)?.click();
    return;
  }
  if (m === 'unphoto') {
    S.photos.splice(i, 1);
    S.error = null;
    paint(form);
    form.querySelector('[data-m=camera],[data-m=files]')?.focus();
    return;
  }
  if (m === 'stop') {
    S.live?.controller.abort();
    return;
  }
  if (m === 'refine') {
    estimate(form, true);
    return;
  }
  if (m === 'hand') {
    const text = S.text.trim(),
      {date, meal} = S;
    document.querySelector('#modal').close();
    const d = calorieDialog(ctx.C, '', date, meal);
    const desc = d.querySelector('[name=description]');
    if (desc && text) desc.value = text.slice(0, 160);
    return;
  }
  if (m === 'again') {
    const keep = {meal: S.meal, date: S.date};
    Object.assign(S, fresh(), keep);
    paint(form);
    form.querySelector('[data-m=camera],[data-m=files]')?.focus();
    return;
  }
  if (m === 'ask') {
    const q = S.est?.questions[i];
    const ta = form.querySelector('#meal-ai-correction');
    if (q && ta) {
      S.correction = (S.correction.trim() ? S.correction.trim() + ' ' : '') + q + ' ';
      ta.value = S.correction;
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
    }
    return;
  }
  if (m === 'remove') {
    const name = S.items[i]?.name;
    S.items.splice(i, 1);
    paint(form);
    (form.querySelectorAll('.meal-ai-name')[Math.min(i, S.items.length - 1)] || form.querySelector('[data-m=add]'))?.focus();
    status(form, (name || 'Item') + ' removed.');
    return;
  }
  if (m === 'add') {
    S.items.push(blankItem());
    paint(form);
    const all = form.querySelectorAll('.meal-ai-name');
    all[all.length - 1]?.focus();
    return;
  }
}
const status = (form, text) => {
  const s = form.querySelector('#meal-ai-status');
  if (s)
    setTimeout(() => {
      s.textContent = text;
    }, 50);
};

// Photos are scaled to at most 1280 px and about 1,600 image tokens (photoSize) and re-encoded as JPEG, which also drops
// location and camera metadata. They stay in memory as data URLs.
async function readPhoto(file) {
  if (file.type && !/^image\//.test(file.type)) throw Error('That file isn’t an image.');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error('That photo couldn’t be read. Try a JPEG or PNG.');
  });
  const {width, height} = photoSize(bitmap.width, bitmap.height),
    c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  c.getContext('2d').drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  return c.toDataURL('image/jpeg', 0.85);
}
async function addPhotos(form, files) {
  const room = Math.max(0, LIMITS.photos - S.photos.length),
    gen = S.gen;
  if (files.length > room) toast(`Up to ${LIMITS.photos} photos per meal.`);
  S.error = null;
  for (const f of files.slice(0, room)) {
    try {
      const src = await readPhoto(f);
      if (S.gen !== gen) return;
      S.photos.push(src);
    } catch (e) {
      S.error = {message: e.message};
    }
  }
  if (S.phase === 'input' && form.isConnected) paint(form);
  if (form.isConnected)
    form.querySelector(S.photos.length < LIMITS.photos ? '[data-m=camera],[data-m=files]' : 'textarea')?.focus({preventScroll: true});
}

// ---------- Estimating ----------
async function estimate(form, refine = false) {
  if (S.live || !ctx) return;
  const C = ctx.C,
    s = ctx.settings;
  S.error = null;
  if (!refine && !S.photos.length && !S.text.trim()) {
    S.error = {message: 'Add a photo or describe what you ate.', input: true};
    paint(form);
    form.querySelector('textarea')?.focus();
    return;
  }
  if (refine && !S.correction.trim()) {
    S.error = {message: 'Type a correction or an answer first, then Re-estimate.', input: true};
    paint(form);
    form.querySelector('#meal-ai-correction')?.focus();
    return;
  }
  if (navigator.onLine === false && s.provider !== 'local') {
    S.error = {message: 'You’re offline. Estimating a meal needs a connection; you can still enter it by hand.'};
    paint(form);
    return;
  }
  const {model, effort} = mealModel(s),
    gen = S.gen,
    back = S.phase,
    controller = new AbortController(),
    nutrients = !!C.state.profile.trackNutrients;
  const messages = buildMessages({
    photos: S.photos,
    text: S.text,
    meal: S.meal,
    units: C.state.profile.units,
    nutrients,
    ...(refine ? {previous: forRefine(S.est, S.items), correction: S.correction} : {})
  });
  const live = (S.live = {controller, text: '', searching: null, searched: 0, started: Date.now(), refine, form});
  S.phase = 'busy';
  paint(form);
  form.querySelector('[data-m=stop]')?.focus({preventScroll: true});
  const tick = setInterval(progress, 1000);
  let ok = false;
  try {
    const msg = await ai.structuredReply(s, {
      model,
      effort,
      system: systemFor(),
      schema: schemaFor(nutrients),
      messages,
      signal: controller.signal,
      search: {uses: LIMITS.searches, system: systemFor(true), schema: schemaFor(nutrients, true)},
      onText: d => {
        live.text += d;
        progress();
      },
      // Text written before a search is not the answer, so the foods found so far start again after it.
      onSearch: query => {
        live.text = '';
        live.searching = query;
        if (query !== null) live.searched++;
        progress();
      }
    });
    if (S.gen !== gen) return;
    if (msg.stop_reason === 'refusal')
      throw plain(ai.providerName(s) + ' declined to estimate this. Try another photo, or describe the meal in words.');
    if (msg.stop_reason === 'max_tokens' || msg.stop_reason === 'model_context_window_exceeded')
      throw plain(ai.providerName(s) + ' ran out of room before it finished the estimate. Try again with a lower effort or fewer photos.');
    const raw = extractJSON(answerText(msg.content));
    if (!raw) throw plain('The estimate came back in a form Kinetic can’t read. Try again.');
    let est;
    try {
      est = parseEstimate(raw);
    } catch (e) {
      throw plain(e.message);
    }
    est.sources = sourcesFrom(msg.content, raw.sources, refine ? S.est.sources : []);
    const parts = [msg.usage, ...msg.paused].map(u => ai.cost(msg.model || model, u)),
      searches = msg.content.filter(b => b.type === 'web_search_tool_result' && Array.isArray(b.content)).length;
    S.runs.push({
      model: msg.model || model,
      searches,
      cost: parts.includes(null) ? null : parts.reduce((a, b) => a + b, 0),
      secs: Math.max(1, Math.round((Date.now() - live.started) / 1000))
    });
    if (!est.food) {
      S.phase = back;
      S.error = {message: est.note, notice: true};
      return;
    }
    if (refine) {
      S.said.push(S.correction.trim());
      S.correction = '';
    }
    // A re-estimate keeps the person's own wording for the meal unless they never changed it.
    if (!refine) S.nameEdited = false;
    if (!S.nameEdited) S.name = est.name;
    Object.assign(S, {est, items: est.items, phase: 'review'});
    ok = true;
  } catch (error) {
    if (S.gen !== gen) return;
    const d = error.plain ? {message: error.message} : await ai.describeError(error, {...s, model});
    S.phase = back;
    S.error = d.stopped ? null : d;
  } finally {
    clearInterval(tick);
    // The dialog may have been closed and opened again meanwhile: live.form is the one showing now.
    if (S.gen === gen && S.live === live) {
      S.live = null;
      form = live.form;
      const shown = document.querySelector('#modal')?.contains(form);
      if (shown) {
        paint(form);
        form.closest('dialog').scrollTop = 0;
        if (ok) {
          form.querySelector('.meal-ai-total')?.focus({preventScroll: true});
          const t = totals(S.items);
          status(form, `Estimate ready: about ${num(t.kcal)} kcal in ${S.items.length} ${S.items.length === 1 ? 'item' : 'items'}.`);
        } else (form.querySelector('.meal-ai-alert') || form.querySelector('textarea'))?.focus?.({preventScroll: true});
      } else if (ok) toast('Your meal estimate is ready. Open Estimate a meal to review it.');
    }
  }
}

// ---------- Logging ----------
async function logMeal(form) {
  if (form.dataset.busy || !ctx) return;
  const C = ctx.C,
    error = form.querySelector('.error'),
    b = form.querySelector('.modal-footer [type=submit]');
  error.textContent = '';
  let entries,
    food = null;
  autoName();
  try {
    entries = toEntries(S.items, {date: S.date, meal: S.meal, name: S.name, separate: S.separate});
    if (S.keepFood) food = toFood(S.items, S.name, C.state.foods);
  } catch (e) {
    error.textContent = e.message;
    error.scrollIntoView?.({block: 'nearest'});
    return;
  }
  form.dataset.busy = '1';
  if (b) b.disabled = true;
  try {
    // Read now: a failed save replaces C.state with the last good journal while the dialog stays open.
    const s = C.state;
    if (food) saveFood(s, food);
    for (const e of entries) addCalorieEntry(s, e);
    const kcal = entries.reduce((a, e) => a + e.kcal, 0),
      when = S.date === TODAY() ? 'today' : 'on ' + dateLabel(S.date);
    await C.save(
      `Logged ${num(kcal)} kcal${S.meal ? ' for ' + MEAL_NAMES[S.meal].toLowerCase() : ''} ${when}${food ? ' and saved to My foods' : ''}`
    );
    Object.assign(S, fresh());
    if (document.querySelector('#modal')?.contains(form)) document.querySelector('#modal').close();
  } catch (e) {
    if (form.isConnected) error.textContent = e.message;
    else toast(e.message);
  } finally {
    delete form.dataset.busy;
    if (b) b.disabled = false;
  }
}
