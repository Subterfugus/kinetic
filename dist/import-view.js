// Settings → Import from another app (1.16): pick a file, see a preview, fix exercise names, merge, and undo the last import.
// The parsing and record rules are in importers.js. Name choices and the last import's ids are kept on this device under
// `import-memory` in the journal database (encrypted with the journal's key when the lock is on); they are not in backups.
import {getRecord, TODAY} from './store.js';
import {esc, num, modal, toast, dateLabel} from './ui.js';
import {exercises, exerciseById} from './data.js';
import {encryptState, decryptWithVault} from './vault.js';
import {noDangerousKeys} from './validation.js';
import {kgToLb} from './science.js';
import {
  FORMATS,
  MAX_CSV,
  decodeText,
  parseText,
  parseMany,
  zipCSVs,
  zipEntries,
  scanAppleHealth,
  matchNames,
  memoryKey,
  buildPlan,
  applyPlan,
  undoCounts,
  undoImport
} from './importers.js';

const KEY = 'import-memory',
  NAME_LIMIT = 2000,
  UNSAFE = ['__proto__', 'prototype', 'constructor'];
async function loadMemory(vault) {
  const raw = await getRecord('state', KEY);
  if (!raw?.encrypted) return raw;
  // A damaged, unreadable import history must not prevent restoring a good backup.
  return vault ? decryptWithVault(raw, vault).catch(() => null) : null;
}
// Imported ids can recur in another journal. Keep only the device's name choices when replacing the journal.
export async function importMemoryForRestore(previous, nextVault) {
  const memory = await loadMemory(previous || nextVault);
  if (!memory?.last) return;
  const choices = {map: memory.map, last: null};
  return nextVault ? encryptState(choices, nextVault) : choices;
}
async function readMemory(C) {
  const empty = {map: {}, last: null};
  try {
    const v = await loadMemory(C.vault);
    if (!v) return empty;
    noDangerousKeys(v);
    const map = {};
    if (v.map && typeof v.map === 'object' && !Array.isArray(v.map))
      for (const [k, x] of Object.entries(v.map))
        if (!UNSAFE.includes(k) && typeof x === 'string' && (x === 'skip' || exerciseById(x))) map[k] = x;
    const last = v.last?.ids && typeof v.last.at === 'string' && (v.last.generation ?? null) === C.generation ? v.last : null;
    return {map, last};
  } catch {
    return empty;
  }
}

const KINDS = [
  ['sessions', 'workout', 'workouts'],
  ['calories', 'calorie entry', 'calorie entries'],
  ['weights', 'weigh-in', 'weigh-ins'],
  ['bodyfat', 'body-fat reading', 'body-fat readings']
];
const countText = counts =>
  KINDS.filter(([k]) => counts[k])
    .map(([k, one, many]) => num(counts[k]) + ' ' + (counts[k] === 1 ? one : many))
    .join(', ') || 'nothing';
const fileSize = b => (b < 1048576 ? num(Math.max(1, b / 1024)) + ' KB' : num(b / 1048576, 1) + ' MB'),
  longDate = d => dateLabel(d, {day: 'numeric', month: 'short', year: 'numeric'});
const sortedLibrary = [...exercises].sort((a, b) => a.name.localeCompare(b.name));
const libraryOptions = sortedLibrary.map(e => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('');

// Step 1: the file.
export async function openImporter(C) {
  const generation = C.generation, mem = await readMemory(C);
  if (!C.state || C.generation !== generation) return;
  const still = mem.last ? undoCounts(C.state, mem.last) : null,
    remaining = still ? Object.values(still).reduce((a, b) => a + b, 0) : 0;
  let controller = null;
  const d = modal(
    'Import from another app',
    `<p class="note-box">Moving to Kinetic? Bring your history with you. You’ll see exactly what will be added before anything changes, and you can undo the import afterwards.</p>` +
      `<div class="field"><label for="import-file">Export file</label>` +
      `<input id="import-file" name="file" type="file" accept=".csv,.txt,.xml,.zip,text/csv,text/plain,text/xml,application/xml,application/zip" required>` +
      `<small>Strong, Hevy or MyFitnessPal CSV, a weigh-in CSV, or Apple Health’s export.zip</small></div>
<details class="fine import-help"><summary>Where to find your export</summary><dl><dt>Strong</dt>` +
      `<dd>Settings → Export Strong Data. Choose the .csv file.</dd><dt>Hevy</dt>` +
      `<dd>Profile → Settings → Export &amp; Import Data → Export Workouts.</dd><dt>MyFitnessPal</dt>` +
      `<dd>On the website: Reports → Export. Choose the emailed zip, or the Nutrition Summary CSV inside it.</dd>` +
      `<dt>Apple Health</dt><dd>Health → your picture → Export All Health Data. Choose export.zip (or the export.xml inside it). Weigh-ins and body-fat readings are imported.</dd>` +
      `<dt>Withings, Google Fit, a smart scale or a spreadsheet</dt>` +
      `<dd>Any CSV with a date column and a weight column. In Google Takeout, Fit’s file is “Daily activity metrics.csv”.</dd></dl></details>
<div class="import-progress" data-import-progress hidden>` +
      `<progress max="1" value="0"></progress><p class="meta" data-import-status role="status" aria-live="polite"></p>` +
      `<button type="button" class="btn small" data-import-stop>Stop reading</button></div>
${
  mem.last && remaining
    ? `<div class="notice import-last">` +
      `<p>Last import: <strong>${esc(mem.last.label)}</strong> on ${esc(longDate(mem.last.at.slice(0, 10)))}. ${esc(countText(still))} from it ${remaining === 1 ? 'is' : 'are'} still in your journal.</p>` +
      `<button type="button" class="btn small" data-import-undo>Undo that import</button></div>`
    : ''
}`,
    async (fd, form) => {
      const file = fd.get('file');
      if (!file || !file.size) throw Error('Choose an export file.');
      controller = new AbortController();
      const ctx = await readImport(C, file, d, controller.signal);
      if (!d.open || !form.isConnected || C.generation !== generation) return;
      ctx.mem = mem;
      showPreview(C, ctx);
    }
  );
  d.querySelector('[type=submit]').textContent = 'Preview';
  d.addEventListener('close', () => controller?.abort(), {once: true});
  d.querySelector('[data-import-stop]').onclick = () => controller?.abort();
  const undo = d.querySelector('[data-import-undo]');
  if (undo) undo.onclick = () => confirmUndo(C, mem);
}

// Reads the chosen file. CSVs are read whole (up to 50 MB); a zip is opened (Apple Health's export.xml is streamed, MyFitnessPal's CSVs read).
async function readImport(C, file, d, signal) {
  const head = new Uint8Array(await file.slice(0, 512).arrayBuffer()),
    start = new TextDecoder()
      .decode(head)
      .replace(/^\uFEFF/, '')
      .trimStart(),
    options = {profileUnit: C.state.profile.units};
  const zip = head[0] === 0x50 && head[1] === 0x4b,
    xml = /^<\?xml|^<!DOCTYPE HealthData|^<HealthData/.test(start);
  if (zip && !xml) {
    const entries = await zipEntries(file).catch(() => []);
    if (!entries.some(e => /(^|\/)export\.xml$/i.test(e.name))) {
      const files = await zipCSVs(file);
      if (!files.length) throw Error('This zip has no export Kinetic can read.');
      return {file, files, options, parsed: parseMany(files, options)};
    }
  }
  if (zip || xml) {
    const box = d.querySelector('[data-import-progress]'),
      bar = box.querySelector('progress'),
      status = box.querySelector('[data-import-status]');
    box.hidden = false;
    let shown = 0;
    const progress = (read, total, found) => {
      const now = performance.now();
      if (now - shown < 120 && read < total) return;
      shown = now;
      bar.max = total || 1;
      bar.value = read;
      status.textContent =
        'Reading ' + file.name + ' · ' + num(read / 1048576) + ' of ' + num(total / 1048576) + ' MB · ' + num(found) + ' readings found';
    };
    try {
      status.textContent = 'Opening ' + file.name + '…';
      const parsed = await scanAppleHealth(file, {onProgress: progress, signal});
      return {file, options, parsed};
    } catch (error) {
      if (error.name === 'AbortError') throw Error('Stopped. Nothing was imported.', {cause: error});
      throw error;
    } finally {
      box.hidden = true;
    }
  }
  if (file.size > MAX_CSV) throw Error('Choose a file under 50 MB. For a longer history, export a shorter date range.');
  const text = decodeText(await file.arrayBuffer());
  return {file, text, options, parsed: parseText(text, options)};
}

// What a re-read with other units or date order gives (CSV files only).
function reparse(ctx) {
  if (ctx.text) ctx.parsed = parseText(ctx.text, ctx.options);
  else if (ctx.files) ctx.parsed = parseMany(ctx.files, ctx.options);
}

// Step 2: the preview. Counts and the import button update as names, units and options change.
function showPreview(C, ctx) {
  const parsed = ctx.parsed;
  ctx.matches = parsed.workouts ? matchNames(parsed.workouts, ctx.mem.map) : {};
  ctx.choices = {
    map: Object.assign(Object.create(null), Object.fromEntries(Object.entries(ctx.matches).map(([n, m]) => [n, m.id]))),
    completeDays: true,
    skipLoggedDays: true
  };
  const names = Object.entries(ctx.matches),
    order = {unmatched: 0, likely: 1, remembered: 2, confident: 3},
    attention = names
      .filter(([, m]) => m.status === 'unmatched' || m.status === 'likely')
      .sort((a, b) => order[a[1].status] - order[b[1].status] || b[1].sets - a[1].sets),
    settled = names.filter(([, m]) => m.status === 'remembered' || m.status === 'confident').sort((a, b) => b[1].sets - a[1].sets);
  ctx.index = names.map(([n]) => n);
  const row = ([name, m]) => {
    const i = ctx.index.indexOf(name),
      sugg = m.suggestions.filter(s => s.score >= 0.35 && exerciseById(s.id)),
      badge = {
        unmatched: '<span class="import-flag">Not in the library</span>',
        likely: '<span class="import-flag">Check this match</span>',
        remembered: '<span class="pill">Your earlier choice</span>',
        confident: ''
      }[m.status];
    return (
      `<div class="import-map-row" data-status="${m.status}"><div class="import-map-name"><strong>${esc(name)}</strong>` +
      `<small>${num(m.sets)} ${m.sets === 1 ? 'set' : 'sets'} in ${num(m.workouts)} ${m.workouts === 1 ? 'workout' : 'workouts'} ${badge}</small></div>` +
      `<select data-import-map="${i}" aria-label="Kinetic exercise for ${esc(name)}">` +
      `<option value="skip">Don’t import (noted on the workout)</option>${
        sugg.length
          ? `<optgroup label="Closest matches">${sugg
              .map(s => `<option value="${esc(s.id)}">${esc(exerciseById(s.id).name)}</option>`)
              .join('')}</optgroup>`
          : ''
      }<optgroup label="All exercises">${libraryOptions}</optgroup></select></div>`
    );
  };
  const units = parsed.units && !parsed.units.known ? unitPicker(C, ctx) : '',
    dates = parsed.dates?.ambiguous
      ? `<div class="field import-ask"><label for="import-date-order">Dates like 03/04/2024 mean</label>` +
        `<select id="import-date-order" data-import-option="dateOrder"><option value="dmy">3 April 2024 (day first)</option>` +
        `<option value="mdy">March 4, 2024 (month first)</option></select>` +
        `<small>Every date in this file could be read either way. Check the date range above.</small></div>`
      : '';
  const body = `<p class="meta import-source">${esc(ctx.file.name)} · ${esc(
    sourceLabel(parsed).replace(/^./, c => c.toUpperCase())
  )} · ${esc(fileSize(ctx.file.size))}</p><div data-import-summary aria-live="polite"></div>${units}${dates}
${
  parsed.entries
    ? `<fieldset class="import-options"><legend>Calories</legend><label class="check">` +
      `<input type="checkbox" data-import-option="completeDays" checked>Count imported days in averages (marks them complete)</label>` +
      `<label class="check"><input type="checkbox" data-import-option="skipLoggedDays" checked>Skip days already logged in Kinetic</label></fieldset>`
    : ''
}
${
  names.length
    ? `<section class="import-names"><h3>Exercise names</h3><p class="meta">Each name from ${esc(
        FORMATS[parsed.workoutsKind || parsed.kind]?.split(' ')[0] || 'the file'
      )} is matched to an exercise in Kinetic’s library. Choices are remembered for your next import.</p>${
        attention.length
          ? `<div class="import-map" data-import-attention>${attention.map(row).join('')}</div>`
          : '<p class="note-box">Every name matched an exercise in the library.</p>'
      }${
        settled.length
          ? `<details class="import-settled"><summary>${num(settled.length)} matched automatically · review</summary>` +
            `<div class="import-map">${settled.map(row).join('')}</div></details>`
          : ''
      }</section>`
    : ''
}`;
  const d = modal('Check before importing', body, async () => {
    const plan = buildPlan(ctx.parsed, C.state, ctx.choices, TODAY()),
      added = plan.sessions.length + plan.calories.length + plan.weights.length + plan.bodyfat.length;
    if (!added) throw Error('There is nothing new to add from this file.');
    const undo = applyPlan(C.state, plan);
    const label = sourceLabel(ctx.parsed),
      counts = {sessions: plan.sessions.length, calories: plan.calories.length, weights: plan.weights.length, bodyfat: plan.bodyfat.length},
      map = {...ctx.mem.map};
    for (const [name, m] of Object.entries(ctx.matches)) {
      const chosen = ctx.choices.map[name],
        key = memoryKey(name);
      if (key && (m.status !== 'confident' || chosen !== m.id)) map[key] = chosen;
    }
    const keys = Object.keys(map);
    for (const k of keys.slice(0, Math.max(0, keys.length - NAME_LIMIT))) delete map[k];
    const mem = {map, last: {at: new Date().toISOString(), label, counts, generation: C.generation, ...undo}};
    await C.save('Import added', {point: 'import', importMemory: mem});
    if (C.state && C.generation === mem.last.generation) showResult(C, mem, plan);
  });
  ctx.index.forEach((name, i) => {
    const s = d.querySelector(`[data-import-map="${i}"]`);
    if (s) s.value = ctx.choices.map[name];
  });
  const order0 = d.querySelector('[data-import-option="dateOrder"]');
  if (order0) order0.value = ctx.options.dateOrder || parsed.dates.order;
  for (const k of ['weightUnit', 'distUnit']) {
    const s = d.querySelector(`[data-import-option="${k}"]`);
    if (s) s.value = ctx.options[k] || (k === 'weightUnit' ? parsed.units.weight : parsed.units.dist);
  }
  d.querySelector('form').addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.importMap !== undefined) {
      ctx.choices.map[ctx.index[+t.dataset.importMap]] = t.value;
      const f = t.closest('.import-map-row')?.querySelector('.import-flag');
      if (f) {
        f.textContent = t.value === 'skip' ? 'Won’t be imported' : 'Your choice';
        f.classList.add('chosen');
      }
    } else if (t.dataset.importOption) {
      const k = t.dataset.importOption;
      if (t.type === 'checkbox') ctx.choices[k] = t.checked;
      else {
        ctx.options[k] = t.value;
        try {
          reparse(ctx);
        } catch (error) {
          d.querySelector('.error').textContent = error.message;
          return;
        }
        const hint = d.querySelector('[data-unit-hint]');
        if (hint) hint.innerHTML = unitHint(C, ctx);
      }
    }
    summary(C, ctx, d);
  });
  summary(C, ctx, d);
}

// A reason for leaving records out, written for several, made singular for one: "days that already have a weigh-in" → "day that already has a weigh-in".
export const one = why =>
  why
    .replace(/^((?:extra |calorie |body-fat )?)([a-z-]+?)(ies|s)(?= )/, (m, a, w, e) => a + w + (e === 'ies' ? 'y' : ''))
    .replace(' that already have ', ' that already has ')
    .replace(' on days you ', ' on a day you ');
function sourceLabel(p) {
  const parts = [
    p.workouts && FORMATS[p.workoutsKind || p.kind],
    p.entries && FORMATS.mfp,
    p.weights && (p.kind === 'apple' ? FORMATS.apple : 'weigh-ins')
  ].filter(Boolean);
  return [...new Set(parts)].join(' and ') || FORMATS[p.kind];
}

// Weights in Strong's newer export (and some spreadsheets) carry no unit: ask, with the file's own numbers to decide by.
function unitPicker(C, ctx) {
  const p = ctx.parsed,
    dist = p.workouts?.some(w => w.exercises.some(e => e.sets.some(s => s.metres > 0))) && !p.units.distKnown;
  return (
    `<div class="field import-ask"><label for="import-weight-unit">Weights in this file are in</label>` +
    `<select id="import-weight-unit" data-import-option="weightUnit"><option value="kg">Kilograms (kg)</option>` +
    `<option value="lb">Pounds (lb)</option></select>` +
    `<small data-unit-hint>${unitHint(C, ctx)}</small></div>${
      dist
        ? `<div class="field import-ask"><label for="import-dist-unit">Distances in this file are in</label>` +
          `<select id="import-dist-unit" data-import-option="distUnit"><option value="km">Kilometres</option>` +
          `<option value="mi">Miles</option></select></div>`
        : ''
    }`
  );
}
function unitHint(C, ctx) {
  const p = ctx.parsed,
    unit = p.units.weight,
    raw = kg => (unit === 'lb' ? kgToLb(kg) : kg);
  if (p.workouts) {
    let best = null;
    for (const w of p.workouts)
      for (const e of w.exercises) for (const s of e.sets) if (s.kg > 0 && !(best && best.kg >= s.kg)) best = {...s, name: e.name};
    return best
      ? `The file doesn’t say. Its heaviest set is ${esc(best.name)}: ${num(raw(best.kg), 1)} × ${num(best.reps || 0)}. Choose the unit Strong was set to when you exported.`
      : 'The file doesn’t say which unit it uses.';
  }
  return p.units.median
    ? `The file doesn’t say. Its middle reading is ${num(p.units.median, 1)}: that is ${num(p.units.median, 1)} kg, or ${num(p.units.median * 0.45359237, 1)} kg if it is in pounds.`
    : 'The file doesn’t say which unit it uses.';
}

function summary(C, ctx, d) {
  const box = d.querySelector('[data-import-summary]');
  let plan;
  try {
    plan = buildPlan(ctx.parsed, C.state, ctx.choices, TODAY());
  } catch (error) {
    box.innerHTML = `<p class="notice warning">${esc(error.message)}</p>`;
    return;
  }
  ctx.plan = plan;
  const days = new Set(plan.calories.map(c => c.date)).size,
    tiles = [
      plan.sessions.length || ctx.parsed.workouts ? ['Workouts', plan.sessions.length, num(plan.sets) + ' sets'] : null,
      plan.calories.length || ctx.parsed.entries
        ? ['Calorie entries', plan.calories.length, num(days) + (days === 1 ? ' day' : ' days')]
        : null,
      plan.weights.length || ctx.parsed.weights
        ? ['Weigh-ins', plan.weights.length, plan.weights.length ? latestWeight(C, plan) : '']
        : null,
      plan.bodyfat.length ? ['Body fat', plan.bodyfat.length, 'readings'] : null
    ].filter(Boolean);
  const skipped = Object.entries(plan.skipped),
    unnamed = Object.entries(plan.skippedNames),
    problems = plan.problems;
  box.innerHTML = `<h3 class="import-h">Will be added</h3><div class="import-stats">${tiles
    .map(
      ([label, n, sub]) =>
        `<div class="import-stat"><strong>${num(n)}</strong><span>${label}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`
    )
    .join('')}</div>${plan.range ? `<p class="meta">${esc(longDate(plan.range[0]))} to ${esc(longDate(plan.range[1]))}</p>` : ''}${
    ctx.parsed.sources?.length ? `<p class="meta">Recorded by ${esc(ctx.parsed.sources.join(', '))}.</p>` : ''
  }
${
  skipped.length || unnamed.length || problems.length
    ? `<h3 class="import-h">Left out</h3><ul class="import-skips">${skipped
        .map(([why, n]) => `<li><strong>${num(n)}</strong> ${esc(n === 1 ? one(why) : why)}</li>`)
        .join('')}${
        unnamed.length
          ? `<li><strong>${num(unnamed.reduce((a, [, n]) => a + n, 0))}</strong> ${
              unnamed.reduce((a, [, n]) => a + n, 0) === 1 ? 'set' : 'sets'
            } of ${unnamed.length === 1 ? 'an exercise' : 'exercises'} you chose not to import (${esc(
              unnamed
                .slice(0, 4)
                .map(([n]) => n)
                .join(', ')
            )}${unnamed.length > 4 ? ' and ' + num(unnamed.length - 4) + ' more' : ''}). Each workout notes them.</li>`
          : ''
      }${
        problems.length
          ? `<li><strong>${num(problems.length)}</strong> ${problems.length === 1 ? 'row' : 'rows'} that couldn’t be read<details class="fine">` +
            `<summary>Show</summary><ul>${problems
              .slice(0, 8)
              .map(x => `<li>${x.line ? 'Line ' + num(x.line) + ': ' : ''}${esc(x.reason)}</li>`)
              .join('')}${problems.length > 8 ? `<li>and ${num(problems.length - 8)} more</li>` : ''}</ul></details></li>`
          : ''
      }</ul>`
    : ''
}
${ctx.parsed.ignored?.length ? `<p class="meta">Not read from the zip: ${esc(ctx.parsed.ignored.join(', '))}.</p>` : ''}`;
  const total = plan.sessions.length + plan.calories.length + plan.weights.length + plan.bodyfat.length,
    submit = d.querySelector('[type=submit]');
  submit.textContent = total
    ? 'Import ' +
      countText({
        sessions: plan.sessions.length,
        calories: plan.calories.length,
        weights: plan.weights.length,
        bodyfat: plan.bodyfat.length
      })
    : 'Nothing to import';
  submit.disabled = !total;
}
function latestWeight(C, plan) {
  const w = plan.weights.at(-1);
  return 'latest ' + num(C.displayWeight(w.kg), 1) + ' ' + C.weightUnit();
}

// Step 3: what was added, with an undo.
function showResult(C, mem, plan) {
  const counts = mem.last.counts,
    left = Object.entries(plan.skipped).reduce((a, [, n]) => a + n, 0);
  const d = modal(
    'Import finished',
    `<p class="import-done"><strong>Added ${esc(countText(counts))}</strong>${
      plan.range ? ' from ' + esc(longDate(plan.range[0])) + ' to ' + esc(longDate(plan.range[1])) : ''
    }.</p>${
      left || Object.keys(plan.skippedNames).length
        ? `<p class="note-box">${
            left
              ? num(left) + ' ' + (left === 1 ? 'item was' : 'items were') + ' left out (duplicates, future dates or unreadable rows). '
              : ''
          }${Object.keys(plan.skippedNames).length ? 'Exercises you didn’t import are noted on each workout.' : ''}</p>`
        : ''
    }${
      plan.days.length
        ? `<p class="note-box">${num(plan.days.length)} imported ${plan.days.length === 1 ? 'day is' : 'days are'} marked complete, so ${plan.days.length === 1 ? 'it counts' : 'they count'} in calorie averages.</p>`
        : ''
    }<p class="note-box">Changed your mind? Undo removes exactly what this import added, including any edits made to those records since.</p>`,
    () => {}
  );
  const submit = d.querySelector('[type=submit]');
  submit.textContent = 'Done';
  const cancel = d.querySelector('.modal-footer [data-close]');
  cancel.textContent = 'Undo this import';
  cancel.removeAttribute('data-close');
  cancel.onclick = () => confirmUndo(C, mem);
}

async function confirmUndo(C, mem) {
  const counts = undoCounts(C.state, mem.last);
  if (!Object.values(counts).some(Boolean)) {
    toast('Nothing from that import is left to remove');
    return;
  }
  const d = modal(
    'Undo the last import?',
    `<p>This removes ${esc(countText(counts))} added by the ${esc(mem.last.label)} import on ${esc(longDate(mem.last.at.slice(0, 10)))}, including any changes made to them since. Everything else stays as it is.</p>`,
    async () => {
      if ((mem.last.generation ?? null) !== C.generation) throw Error('The journal was replaced.');
      undoImport(C.state, mem.last);
      await C.save('Import undone', {importMemory: {map: mem.map, last: null}});
    }
  );
  const b = d.querySelector('[type=submit]');
  b.textContent = 'Remove';
  b.classList.add('danger');
}
