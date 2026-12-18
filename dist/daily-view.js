// Water and eating-window views, both opt-in (Settings → What to track): the Today cards, the Water and Fasting sheets and
// their edit dialogs, the Settings card, the Quick log entries, the CSV exports and the one-second fasting clock.
// The rules live in hydration.js and fasting.js. app.js calls bindDaily(C) once; its actions are water-* and fast-*.
import {TODAY} from './store.js';
import {esc, btn, field, select, num, modal, toast, chart, formatDate, dateLabel, icon} from './ui.js';
import {addDays} from './science.js';
import {
  waterUnit,
  toShown,
  fromShown,
  waterSizes,
  waterSuggestion,
  waterTarget,
  dayWater,
  dayEntries,
  waterSeries,
  waterStats,
  addWater,
  editWater,
  waterCSV,
  WATER_MAX,
  WATER_SIZE_RANGE,
  WATER_TARGET_RANGE
} from './hydration.js';
import {
  FAST_PRESETS,
  FAST_TARGET_RANGE,
  HOUR,
  presetLabel,
  localDate,
  toLocalInput,
  fromLocalInput,
  activeFast,
  fastHours,
  fastDone,
  byStart,
  fastStreak,
  fastStats,
  fastSeries,
  saveFast,
  startFast,
  endFast,
  fastingCSV
} from './fasting.js';

const dropIcon =
  '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3.5c3.3 4.2 6 7.6 6 10.8a6 6 0 0 1-12 0c0-3.2 2.7-6.6 6-10.8z" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const imp = C => C.state.profile.units === 'imperial';
// 1,250 ml or 42.3 fl oz.
const amount = (C, ml) => num(toShown(ml, C.state.profile), imp(C) ? 1 : 0) + ' ' + waterUnit(C.state.profile);
const hm = h => {
  const m = Math.round(h * 60);
  return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + String(m % 60).padStart(2, '0') + ' min' : '');
};
const clock = ms => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(s / 3600) + ':' + String(Math.floor((s % 3600) / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
};
const time = ms => formatDate(new Date(ms), {hour: 'numeric', minute: '2-digit'});
// "8:30 PM" today, "Tue 8:30 PM" within the week, "Dec 2, 8:30 PM" before that.
const when = ms => {
  const d = localDate(ms),
    today = TODAY();
  if (d === today) return time(ms);
  const days = (Date.parse(today) - Date.parse(d)) / 86400000;
  return formatDate(
    new Date(ms),
    days < 7 && days > 0
      ? {weekday: 'short', hour: 'numeric', minute: '2-digit'}
      : {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}
  );
};
const sheetOpen = kind => document.querySelector('#modal')?.open && document.querySelector(`#modal [data-daily="${kind}"]`);
const caution =
  '<p class="notice daily-caution"><strong>Not for everyone.</strong> If you have diabetes (especially with insulin or other glucose-lowering medicines), are pregnant or breastfeeding, are under 18, or have had an eating disorder, talk to a doctor before fasting. Stop a fast if you feel faint, shaky or unwell.</p>';

// ---------- Today ----------
export function dailyCards(C) {
  const p = C.state.profile,
    cards = [p.trackWater && waterCard(C), p.trackFasting && fastCard(C)].filter(Boolean);
  return cards.length ? `<div class="grid ${cards.length > 1 ? 'equal' : ''} block daily-cards">${cards.join('')}</div>` : '';
}
function waterMeter(C, total, day = 'today') {
  const t = waterTarget(C.state.profile),
    pct = t ? Math.min(100, (total / t) * 100) : 0;
  return (
    `<div class="daily-figure"><span class="large-number mono">${num(toShown(total, C.state.profile), imp(C) ? 1 : 0)}<small> ${waterUnit(C.state.profile)}</small></span>` +
    `<span class="meta">${t ? (total >= t ? 'Target reached · ' : 'of ') + amount(C, t) : esc(day) + ' · no target set'}</span></div>${
      t
        ? `<div class="progress water ${total >= t ? 'met' : ''}" role="progressbar" aria-label="Water ${esc(day)} against your target" aria-valuemin="0" aria-valuemax="${Math.round(t)}" aria-valuenow="${Math.round(Math.min(total, t))}" aria-valuetext="${esc(amount(C, total) + ' of ' + amount(C, t))}">` +
          `<span style="width:${pct}%"></span></div>`
        : ''
    }`
  );
}
function waterButtons(C, sheet = false) {
  return `<div class="water-adds ${sheet ? 'sheet' : ''}">${waterSizes(C.state.profile)
    .map(
      s =>
        `<button type="button" class="btn" data-action="water-add:${s.key}" aria-label="Add a ${s.label.toLowerCase()}, ${esc(amount(C, s.ml))}">${icon('plus')}<span>${s.label}</span>` +
        `<small>${esc(amount(C, s.ml))}</small></button>`
    )
    .join('')}${
    sheet
      ? ''
      : `<button type="button" class="btn" data-action="water-open" aria-label="Add another amount">${dropIcon}<span>Other</span><small>any amount</small></button>`
  }</div>`;
}
function waterCard(C) {
  const today = TODAY(),
    total = dayWater(C.state, today),
    last = dayEntries(C.state, today).at(-1);
  return (
    `<section class="card daily-card water-card"><div class="card-head">` +
    `<h2>${dropIcon}Water</h2>${btn('History', 'water-open', 'small')}</div>${waterMeter(C, total)}${waterButtons(C)}<p class="meta daily-foot">${
      last
        ? `Last: ${esc(amount(C, last.ml))}${last.at ? ' at ' + time(last.at) : ''} · <button type="button" class="text-link" data-action="water-undo:${esc(last.id)}">Undo</button>`
        : waterTarget(C.state.profile)
          ? 'Nothing logged yet today.'
          : `<button type="button" class="text-link" data-action="water-target">Set a daily target</button>`
    }</p></section>`
  );
}
function fastStatus(C, {sheet = false} = {}) {
  const s = C.state,
    f = activeFast(s),
    now = Date.now();
  if (f) {
    const ms = now - f.start,
      goal = f.target * HOUR;
    return (
      `<div class="eyebrow">${esc(presetLabel(f.target))} fast · since ${esc(when(f.start))}</div>` +
      `<div class="fast-clock mono" role="timer" aria-label="Time fasted" data-fast-clock data-start="${f.start}" data-target="${f.target}">${clock(ms)}</div>` +
      `<div class="progress fast ${ms >= goal ? 'met' : ''}" aria-hidden="true">` +
      `<span data-fast-bar style="width:${Math.min(100, (ms / goal) * 100)}%"></span></div>` +
      `<p class="meta" data-fast-left>${fastLeft(f, now)}</p>` +
      `<div class="button-group">${btn('End fast', 'fast-end', 'primary')}${btn(sheet ? 'Edit' : 'Edit start', 'fast-edit:' + f.id)}</div>`
    );
  }
  const last = byStart(s).find(x => x.end != null),
    st = fastStreak(s, TODAY());
  return `<div class="eyebrow">Eating window · ${esc(presetLabel(s.profile.fastTarget))}</div><p class="daily-status">${
    last
      ? `<strong>Last fast ${esc(hm(fastHours(last)))}</strong>` +
        `<span class="meta"> · ended ${esc(when(last.end))}${fastDone(last) ? '' : ' · ended before its target'}</span>`
      : '<strong>No fasts logged yet</strong>'
  }</p>${
    st.current >= 2
      ? `<p class="meta">${icon('flame')}${st.current}-day streak${st.today ? '' : ' · reach today’s target to keep it'}</p>`
      : ''
  }<div class="button-group">${btn(
    'Start ' + presetLabel(s.profile.fastTarget) + ' fast',
    'fast-start',
    'primary',
    'time'
  )}${btn('Started earlier…', 'fast-add')}</div>`;
}
function fastLeft(f, now) {
  const left = f.start + f.target * HOUR - now;
  return left > 0
    ? `${hm(left / HOUR)} to go · target at ${esc(when(f.start + f.target * HOUR))}`
    : `Target reached at ${esc(when(f.start + f.target * HOUR))} · end it when you eat`;
}
function fastCard(C) {
  return (
    `<section class="card daily-card fast-card"><div class="card-head">` +
    `<h2>${icon('time')}Fasting</h2>${btn('History', 'fast-open', 'small')}</div>${fastStatus(C)}</section>`
  );
}
// The running clock: text, bar and "to go" line, once a second. Times come from the stored start, so a reload or a sleeping phone loses nothing.
function tick() {
  const now = Date.now();
  for (const el of document.querySelectorAll('[data-fast-clock]')) {
    const start = Number(el.dataset.start),
      target = Number(el.dataset.target),
      ms = now - start,
      box = el.parentElement;
    el.textContent = clock(ms);
    const bar = box.querySelector('[data-fast-bar]');
    if (bar) {
      bar.style.width = Math.min(100, (ms / (target * HOUR)) * 100) + '%';
      bar.parentElement.classList.toggle('met', ms >= target * HOUR);
    }
    const left = box.querySelector('[data-fast-left]');
    if (left) left.innerHTML = fastLeft({start, target}, now);
  }
}

// ---------- Water sheet ----------
async function logWater(C, ml, date) {
  const today = date === TODAY();
  addWater(C.state, ml, date, today ? Date.now() : null);
  await C.save('Water added · ' + amount(C, ml) + (today ? '' : ' on ' + dateLabel(date)));
}
export function waterDialog(C, focusAction = '', date = TODAY()) {
  const s = C.state,
    p = s.profile,
    today = TODAY(),
    isToday = date === today,
    day = isToday ? 'Today' : dateLabel(date, {weekday: 'short', month: 'short', day: 'numeric'}),
    total = dayWater(s, date),
    entries = dayEntries(s, date),
    series = waterSeries(s, today, 30),
    w7 = waterStats(s, today, 7),
    t = waterTarget(p),
    u = waterUnit(p);
  const d = modal(
    'Water',
    `<div data-daily="water" data-date="${esc(date)}"><div class="water-date">` +
      `<button type="button" class="btn" data-action="water-prev" aria-label="Previous day" ${date === '0001-01-01' ? 'disabled' : ''}>${icon('chevron')}</button>` +
      `<input class="search" type="date" name="date" value="${esc(date)}" required max="${today}" aria-label="Water date">` +
      `<button type="button" class="btn" data-action="water-next" aria-label="Next day" ${isToday ? 'disabled' : ''}>${icon('chevron')}</button>` +
      `${isToday ? '' : btn('Today', 'water-today', 'small')}</div>` +
      `${waterMeter(C, total, isToday ? 'today' : day)}${waterButtons(C, true)}${field(
        'amount',
        'Other amount (' + u + ')',
        '',
        'number',
        `min="${imp(C) ? 1 : 10}" max="${toShown(WATER_MAX, p)}" step="${imp(C) ? '0.1' : '1'}" enterkeyhint="done"`
      )}
 <h3 class="subsection">${esc(day)}</h3>${
   entries.length
     ? `<div class="daily-list">${entries
         .slice()
         .reverse()
         .map(w => {
           const label = amount(C, w.ml) + (w.at ? ' from ' + time(w.at) : '');
           return (
             `<div class="row"><div><strong>${esc(amount(C, w.ml))}</strong><p>${w.at ? time(w.at) : ''}</p></div>` +
             btn('Edit', 'water-edit:' + w.id, 'small', '', 'Edit ' + label) +
             btn('Remove', 'water-del:' + w.id, 'small ghost danger', '', 'Remove ' + label) +
             '</div>'
           );
         })
         .join('')}</div>`
     : `<p class="meta">Nothing logged ${isToday ? 'today' : 'on this day'}.</p>`
 }
 <h3 class="subsection">Last 30 days</h3>${
   series.length
     ? chart(
         series.map(x => ({date: x.date, value: toShown(x.value, p)})),
         {unit: u, bars: true, seriesLabel: 'Water'}
       )
     : '<p class="meta">Days you log water are charted here.</p>'
 }<p class="meta">${
   w7.days
     ? `The 7 days before today: ${w7.days} logged, ${esc(amount(C, w7.average))} a day on average${t ? ', ' + w7.atTarget + ' at target' : ''}.`
     : 'No water logged in the 7 days before today.'
 }</p>
 <div class="button-group subsection">${btn(
   t ? 'Target and glass sizes' : 'Set a target and glass sizes',
   'water-target',
   'small'
 )}</div><p class="meta">Counts drinks only, not the water in food. If a doctor gave you a fluid limit, follow it.</p></div>`,
    async fd => {
      const v = Number(fd.get('amount'));
      if (!fd.get('amount') || !(v > 0)) throw Error('Enter an amount, or tap a glass or bottle.');
      await logWater(C, fromShown(v, p), fd.get('date'));
      waterDialog(C, 'water-open', fd.get('date'));
    }
  );
  d.querySelector('[type=submit]').textContent = 'Add';
  const input = d.querySelector('[name=date]');
  input.onchange = () => {
    if (input.checkValidity() && input.value !== date) changeWaterDay(C, input.value, 'date');
  };
  if (focusAction === 'date') queueMicrotask(() => input.focus({preventScroll: true}));
  else refocus(d, focusAction || 'water-add:glass');
}
function changeWaterDay(C, date, focus) {
  const amount = document.querySelector('#modal [name=amount]').value;
  waterDialog(C, focus, date);
  document.querySelector('#modal [name=amount]').value = amount;
}
function waterEditDialog(C, w) {
  const p = C.state.profile,
    shown = toShown(w.ml, p),
    clockTime = w.at ? toLocalInput(w.at).slice(11) : '';
  modal(
    'Edit water',
    `<div class="form-grid">${field('date', 'Date', w.date, 'date', 'required max="' + TODAY() + '"')}${field(
      'time',
      'Time · optional',
      clockTime,
      'time'
    )}</div>${field(
      'amount',
      'Amount (' + waterUnit(p) + ')',
      shown,
      'number',
      `required min="${imp(C) ? 0.1 : 1}" max="${toShown(WATER_MAX, p)}" step="${imp(C) ? 0.1 : 1}"`
    )}`,
    async fd => {
      const date = fd.get('date'),
        time = fd.get('time'),
        n = Number(fd.get('amount')),
        ml = n === shown ? w.ml : fromShown(n, p),
        at = date === w.date && time === clockTime ? w.at : fromLocalInput(date + 'T' + time);
      if (time && (at == null || toLocalInput(at) !== date + 'T' + time)) throw Error('Choose a valid local time.');
      if (at > Date.now() && at !== w.at) throw Error('Choose a time that has already passed.');
      editWater(C.state, w.id, {date, ml, at});
      await C.save('Water updated');
      waterDialog(C, 'water-edit:' + w.id, date);
    }
  );
}
// modal() focuses the first field; on a phone that opens the keyboard. After a tap, focus goes back to the button that was used.
function refocus(d, action) {
  queueMicrotask(() => {
    const b =
      d.querySelector(`[data-action="${CSS.escape(action)}"]`) || d.querySelector('[data-action^="water-add"],[data-action^="fast-"]');
    b?.focus({preventScroll: true});
  });
}
function waterTargetDialog(C, backDate) {
  const p = C.state.profile,
    u = waterUnit(p),
    g = waterSuggestion(p),
    sizes = waterSizes(p),
    step = imp(C) ? '0.1' : '1',
    [slo, shi] = WATER_SIZE_RANGE.map(v => toShown(v, p)),
    [tlo, thi] = WATER_TARGET_RANGE.map(v => toShown(v, p));
  const d = modal(
    'Water target and sizes',
    `${field(
      'waterTarget',
      'Daily target for drinks (' + u + ') · optional',
      p.waterTarget ? toShown(p.waterTarget, p) : '',
      'number',
      `min="${tlo}" max="${thi}" step="${step}"`,
      'Leave blank for no target.'
    )}<p class="note-box">Suggested: <strong>${esc(amount(C, g.drinks))}</strong> of drinks a day for ${esc(g.basis)}. Drink more in heat or when you sweat a lot.</p>` +
      `<div class="button-group" style="margin:10px 0 16px">` +
      `<button type="button" class="btn small" data-use-suggestion>Use ${esc(amount(C, g.drinks))}</button></div>` +
      `<div class="form-grid">${field(
        'waterGlass',
        'Glass (' + u + ')',
        toShown(sizes[0].ml, p),
        'number',
        `required min="${slo}" max="${shi}" step="${step}"`
      )}${field(
        'waterBottle',
        'Bottle (' + u + ')',
        toShown(sizes[1].ml, p),
        'number',
        `required min="${slo}" max="${shi}" step="${step}"`
      )}</div>`,
    async fd => {
      const read = (k, [lo, hi], label, optional) => {
        const raw = fd.get(k);
        if (optional && !raw) return null;
        const ml = fromShown(Number(raw), p);
        if (!(ml >= lo && ml <= hi)) throw Error(label + ' must be between ' + amount(C, lo) + ' and ' + amount(C, hi) + '.');
        return ml;
      };
      const next = {
        waterTarget: read('waterTarget', WATER_TARGET_RANGE, 'The target', true),
        waterGlass: read('waterGlass', WATER_SIZE_RANGE, 'A glass'),
        waterBottle: read('waterBottle', WATER_SIZE_RANGE, 'A bottle')
      };
      Object.assign(C.state.profile, next);
      await C.save('Water settings saved');
      if (backDate) waterDialog(C, 'water-target', backDate);
    }
  );
  d.querySelector('[data-use-suggestion]').onclick = () => {
    const i = d.querySelector('[name=waterTarget]');
    i.value = String(toShown(g.drinks, p));
    i.focus();
  };
}

// ---------- Fasting sheet ----------
export function fastDialog(C, focusAction = '') {
  const s = C.state,
    p = s.profile,
    today = TODAY(),
    st = fastStreak(s, today),
    s28 = fastStats(s, today, 28),
    list = byStart(s),
    series = fastSeries(s, today, 30),
    custom = !FAST_PRESETS.some(([h]) => h === p.fastTarget);
  const d = modal(
    'Fasting',
    `<div data-daily="fast"><div class="fast-sheet-status">${fastStatus(C, {sheet: true})}</div>
 <h3 class="subsection">Fast length</h3>` +
      `<div class="tabs" role="group" aria-label="Fast length">${FAST_PRESETS.map(
        ([h, l]) =>
          `<button type="button" aria-pressed="${p.fastTarget === h}" class="${p.fastTarget === h ? 'active' : ''}" data-action="fast-preset:${h}">${l}</button>`
      ).join('')}<button type="button" aria-pressed="${custom}" class="${custom ? 'active' : ''}" data-action="fast-custom">${
        custom ? esc(presetLabel(p.fastTarget)) + ' · custom' : 'Custom'
      }</button></div>` +
      `<p class="meta">16:8 means 16 hours without food and an 8-hour eating window. A new length applies to the next fast you start.</p>
 <h3 class="subsection">History</h3>` +
      `<p class="meta">${
        s28.count
          ? `Last 28 days: ${s28.count} ${s28.count === 1 ? 'fast' : 'fasts'}, ${esc(hm(s28.average))} on average, ${s28.done} reached the target.`
          : 'No finished fasts in the last 28 days.'
      }${
        st.best
          ? st.current
            ? ` Streak: ${st.current} ${st.current === 1 ? 'day' : 'days'} in a row (best ${st.best}).`
            : ` No current streak (best ${st.best} ${st.best === 1 ? 'day' : 'days'}).`
          : ''
      }</p>
 ${
   list.length
     ? `<div class="daily-list">${list
         .slice(0, 30)
         .map(
           f =>
             `<div class="row"><div><strong>${
               f.end == null ? 'Running · ' + esc(hm(fastHours(f))) : esc(hm(fastHours(f)))
             }</strong><p>${esc(when(f.start))} → ${f.end == null ? 'now' : esc(when(f.end))} · target ${esc(presetLabel(f.target))}${
               f.end == null ? '' : fastDone(f) ? ' · reached' : ' · ended early'
             }${f.note ? ' · ' + esc(f.note) : ''}</p></div>${btn('Edit', 'fast-edit:' + f.id, 'small ghost').replace(
               '<button ',
               '<button aria-label="' + esc('Edit fast from ' + when(f.start)) + '" '
             )}</div>`
         )
         .join('')}</div>`
     : ''
 }
 <div class="button-group subsection">${btn('Add a past fast', 'fast-add', 'small', 'plus')}</div>
 ${
   series.length
     ? `<h3 class="subsection">Last 30 days</h3>${chart(series, {unit: 'h', bars: true, seriesLabel: 'Longest fast ending that day'})}`
     : ''
 }
 ${caution}<p class="meta">A fast counts for the day it ended. For weight loss it works no better than eating the same calories at any time of day.</p></div>`,
    () => {}
  );
  d.querySelector('.modal-footer').remove();
  refocus(d, focusAction || (activeFast(s) ? 'fast-end' : 'fast-start'));
}
function fastEditDialog(C, id = '') {
  const s = C.state,
    f = s.fasting.find(x => x.id === id),
    now = Date.now(),
    running = activeFast(s),
    fresh = !f,
    target = f?.target ?? s.profile.fastTarget,
    max = toLocalInput(now);
  const startValue = f ? toLocalInput(f.start) : toLocalInput(now - Math.min(12, target) * HOUR),
    endValue = f?.end != null ? toLocalInput(f.end) : '',
    canRun = !running || running.id === id,
    custom = !FAST_PRESETS.some(([h]) => h === target);
  const d = modal(
    fresh ? 'Add a fast' : 'Edit fast',
    `<div class="form-grid">${field(
      'start',
      'Last meal · fast started',
      startValue,
      'datetime-local',
      'required max="' + max + '"'
    )}${field(
      'end',
      'First meal · fast ended' + (canRun ? ' · blank if still fasting' : ''),
      endValue,
      'datetime-local',
      (canRun ? '' : 'required ') + 'max="' + max + '"'
    )}</div>${select('target', 'Target', custom ? 'custom' : String(target), [
      ...FAST_PRESETS.map(([h, l]) => [String(h), l + ' · ' + h + ' h fasting']),
      ['custom', 'Custom']
    ])}<div data-custom-hours ${custom ? '' : 'hidden'}>${field(
      'hours',
      'Custom target (hours)',
      target,
      'number',
      `min="${FAST_TARGET_RANGE[0]}" max="${FAST_TARGET_RANGE[1]}" step="0.5"`
    )}</div>${field('note', 'Note · optional', f?.note || '', 'text', 'maxlength="300"')}${
      fresh ? '' : `<div class="button-group">${btn('Delete this fast', 'fast-del:' + f.id, 'small danger')}</div>`
    }`,
    async fd => {
      // The controls show minutes. Preserve the exact instant for each unchanged endpoint.
      const start = f && fd.get('start') === startValue ? f.start : fromLocalInput(fd.get('start')),
        end = f && fd.get('end') === endValue ? (f.end ?? null) : fromLocalInput(fd.get('end'));
      if (start === null) throw Error('Enter when the fast started.');
      if (fd.get('end') && end === null) throw Error('Enter a valid end time, or leave it blank.');
      if (end === null && !canRun) throw Error('Another fast is running. Enter when this one ended.');
      const t = fd.get('target') === 'custom' ? Number(fd.get('hours')) : Number(fd.get('target'));
      saveFast(C.state, {id: f?.id, start, end, target: t, note: fd.get('note')}, Date.now());
      await C.save(fresh ? 'Fast added' : 'Fast updated');
      fastDialog(C, 'fast-open');
    }
  );
  const sel = d.querySelector('[name=target]'),
    box = d.querySelector('[data-custom-hours]');
  sel.onchange = () => {
    box.hidden = sel.value !== 'custom';
    d.querySelector('[name=hours]').required = sel.value === 'custom';
  };
}
function customFastDialog(C) {
  const p = C.state.profile;
  modal(
    'Custom fast length',
    `${field(
      'hours',
      'Hours without food',
      p.fastTarget,
      'number',
      `required min="${FAST_TARGET_RANGE[0]}" max="${FAST_TARGET_RANGE[1]}" step="0.5"`,
      'From ' +
        FAST_TARGET_RANGE[0] +
        ' to ' +
        FAST_TARGET_RANGE[1] +
        ' hours. Fasts longer than a day are not something to try without medical advice.'
    )}`,
    async fd => {
      const h = Number(fd.get('hours'));
      if (!(h >= FAST_TARGET_RANGE[0] && h <= FAST_TARGET_RANGE[1]))
        throw Error('Choose between ' + FAST_TARGET_RANGE[0] + ' and ' + FAST_TARGET_RANGE[1] + ' hours.');
      await setTarget(C, h);
      fastDialog(C, 'fast-custom');
    }
  );
}
async function setTarget(C, h) {
  C.state.profile.fastTarget = h;
  await C.save('Fast length: ' + presetLabel(h));
}

// ---------- Settings, Quick log, CSV ----------
export function dailySettings(C) {
  const p = C.state.profile;
  return (
    `<section class="settings-part" id="set-daily"><h3>Water and fasting</h3>` +
    `<p class="meta">Each adds a card on Today and a button in Quick log.</p><div class="daily-prefs"><label class="check">` +
    `<input type="checkbox" name="trackWater" data-daily-pref="trackWater" ${p.trackWater ? 'checked' : ''}>Track water</label>` +
    `<label class="check"><input type="checkbox" name="trackFasting" data-daily-pref="trackFasting" ${p.trackFasting ? 'checked' : ''}>Show the fasting timer (eating window)</label></div>${
      p.trackWater || p.trackFasting
        ? `<div class="button-group">${p.trackWater ? btn('Water target and sizes', 'water-target', 'small') : ''}${
            p.trackFasting ? btn('Fasting length and history', 'fast-open', 'small') : ''
          }</div>`
        : ''
    }${p.trackFasting ? caution : ''}</section>`
  );
}
export const dailyQuickItems = [
  ['water', 'Water', 'drop', 'A glass, a bottle or any amount'],
  ['fast', 'Fasting', 'time', 'Start or end a fast']
];
export const quickIcon = ico => (ico === 'drop' ? dropIcon : icon(ico));
export const dailyExports = C =>
  [
    ['water', 'Water', C.state.profile.trackWater || C.state.water.length],
    ['fasting', 'Fasting', C.state.profile.trackFasting || C.state.fasting.length]
  ]
    .filter(x => x[2])
    .map(([id, l]) => [id, l]);
export const dailyCSV = (C, type) => (type === 'water' ? waterCSV(C.state) : type === 'fasting' ? fastingCSV(C.state) : null);

// ---------- Actions ----------
// A save re-renders Today, which replaces the card and drops keyboard focus: it moves to the first control that matches, in
// order (the same button again, or the one that took its place, End fast for Start fast). Only when focus was actually lost.
function refocusPage(...selectors) {
  const a = document.activeElement;
  if (a && a !== document.body) return;
  for (const sel of selectors) {
    const t = document.querySelector('#main ' + sel);
    if (t) {
      t.focus({preventScroll: true});
      return;
    }
  }
}
async function action(a, id, C, b) {
  const s = C.state,
    page = !b?.closest('#modal');
  if (a === 'water-open') {
    waterDialog(C);
    return;
  }
  if (a === 'water-prev' || a === 'water-next' || a === 'water-today') {
    const date = sheetOpen('water').dataset.date,
      day = a === 'water-today' ? TODAY() : addDays(date, a === 'water-prev' ? -1 : 1);
    changeWaterDay(C, day, day === TODAY() ? 'water-prev' : a);
    return;
  }
  if (a === 'water-target') {
    waterTargetDialog(C, sheetOpen('water')?.dataset?.date);
    return;
  }
  if (a === 'water-edit') {
    const w = s.water.find(x => x.id === id);
    if (w) waterEditDialog(C, w);
    return;
  }
  if (a === 'water-add') {
    const size = waterSizes(s.profile).find(x => x.key === id);
    if (!size) return;
    const input = b.closest('[data-daily="water"]')?.querySelector('[name=date]');
    if (input && !input.reportValidity()) return;
    const day = input?.value || TODAY();
    await logWater(C, size.ml, day);
    if (sheetOpen('water')) waterDialog(C, 'water-add:' + id, day);
    else if (page) refocusPage(`[data-action="water-add:${CSS.escape(id)}"]`);
    return;
  }
  if (a === 'water-undo' || a === 'water-del') {
    const w = s.water.find(x => x.id === id);
    if (!w) return;
    s.water = s.water.filter(x => x.id !== id);
    await C.save((a === 'water-undo' ? 'Undone · ' : 'Removed · ') + amount(C, w.ml));
    if (sheetOpen('water')) waterDialog(C, 'water-open', w.date);
    else if (page) refocusPage('[data-action^="water-undo:"]', '[data-action^="water-add:"]');
    return;
  }
  if (a === 'fast-open') {
    fastDialog(C);
    return;
  }
  if (a === 'fast-start') {
    startFast(s, s.profile.fastTarget);
    await C.save('Fast started · ' + presetLabel(s.profile.fastTarget));
    if (sheetOpen('fast')) fastDialog(C, 'fast-end');
    else if (page) refocusPage('[data-action="fast-end"]');
    return;
  }
  if (a === 'fast-end') {
    const was = {...activeFast(s)},
      done = endFast(s),
      msg = done
        ? 'Fast ended · ' + hm(fastHours(done)) + (fastDone(done) ? ' · target reached' : '')
        : 'Fast removed: it was under a minute';
    await C.save(msg);
    if (sheetOpen('fast')) fastDialog(C, 'fast-start');
    else if (page) refocusPage('[data-action="fast-start"]');
    // A fast under a minute is deleted rather than kept, so it is offered back (still running, as it was). In the Fasting dialog the
    // offer sits in the dialog, since its modal makes the toast unreachable; on the page it is the toast's Undo.
    if (!done) {
      const restore = async () => {
        if (activeFast(C.state)) throw Error('Another fast is running, so this one can’t be put back.');
        C.state.fasting.push(was);
        await C.save('Fast restored');
        if (sheetOpen('fast')) fastDialog(C, 'fast-end');
      };
      const box = sheetOpen('fast') && document.querySelector('#modal .fast-sheet-status');
      if (box) {
        box.insertAdjacentHTML(
          'afterbegin',
          `<p class="notice fast-removed" role="status"><span>${esc(msg)}.</span> <button type="button" class="btn small" data-fast-restore>Undo</button></p>`
        );
        const undo = box.querySelector('[data-fast-restore]');
        undo.addEventListener('click', async () => {
          undo.disabled = true;
          try {
            await restore();
          } catch (err) {
            undo.disabled = false;
            undo.closest('.fast-removed').querySelector('span').textContent = err.message;
            undo.focus();
          }
        });
        /* After the dialog's own refocus, which runs as a microtask too. */ queueMicrotask(() => undo.focus({preventScroll: true}));
      } else
        toast(msg, async () => {
          try {
            await restore();
          } catch (err) {
            toast(err.message);
          }
        });
    }
    return;
  }
  if (a === 'fast-add') {
    fastEditDialog(C);
    return;
  }
  if (a === 'fast-edit') {
    fastEditDialog(C, id);
    return;
  }
  if (a === 'fast-del') {
    const f = s.fasting.find(x => x.id === id);
    if (!f) return;
    C.confirm('Delete this fast?', `${hm(fastHours(f))} from ${when(f.start)}. This can’t be undone.`, async () => {
      C.state.fasting = C.state.fasting.filter(x => x.id !== id);
      await C.save('Fast deleted');
      fastDialog(C, 'fast-open');
    });
    return;
  }
  if (a === 'fast-preset') {
    await setTarget(C, Number(id));
    if (sheetOpen('fast')) fastDialog(C, 'fast-preset:' + id);
    return;
  }
  if (a === 'fast-custom') {
    customFastDialog(C);
    return;
  }
}
// Registered once by app.js. Clicks on water-* and fast-* actions, the two Settings switches, and the fasting clock.
export function bindDaily(C) {
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-action]');
    if (!b || !C.state) return;
    const [a, ...rest] = b.dataset.action.split(':');
    if (!/^(water|fast)-/.test(a)) return;
    try {
      await action(a, rest.join(':'), C, b);
    } catch (err) {
      toast(err.message);
    }
  });
  document.addEventListener('change', async e => {
    const k = e.target.dataset?.dailyPref;
    if (!k || !C.state) return;
    C.state.profile[k] = e.target.checked;
    try {
      await C.save((k === 'trackWater' ? 'Water tracking ' : 'Fasting timer ') + (e.target.checked ? 'on' : 'off'));
    } catch (err) {
      e.target.checked = !!C.state?.profile[k];
      toast(err.message);
    }
  });
  setInterval(tick, 1000);
}
