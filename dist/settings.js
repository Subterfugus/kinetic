import {initialState, TODAY, recordKeys, deleteRecord} from './store.js';
import {forgetPlan} from './ai.js';
import {equipmentLabels, exercises, exerciseById} from './data.js';
import {REP_PREFS} from './programs.js';
import {esc, btn, empty, field, select, num, modal, toast, dateLabel} from './ui.js';
import {createVault, encryptState} from './vault.js';
import {MAX_BACKUP, backupFields, readBackup, verifyBackup, recoveryPoints} from './backups.js';
export {MAX_BACKUP};
import {validateState, repairState} from './validation.js';
import {isNative, saveFile} from './native.js';
import {APP_VERSION, updateStatus, updateButtons} from './updates.js';
import {calorieTargetLine} from './journal.js';
import {recipeRows} from './recipes.js';
import {savedMealRows} from './meals.js';
import {dailySettings, dailyExports, dailyCSV} from './daily-view.js';
import {openImporter} from './import-view.js';
import {nutrientSettings} from './nutrients-view.js';
import {nutrientHeader, nutrientCells} from './nutrients.js';
import {widgetSetting, clearWidget} from './widget.js';
// Converted height and weight show to 1 decimal (176.4 lb, as the unit switch writes them, not 176.37). The exact stored
// value still saves when the box is left as it is (field keeps it in data-original-number).
const field1 = (...a) => {
  const v = a[2],
    h = field(...a);
  return Number.isFinite(v) ? h.replace(/ value="[^"]*"/, ` value="${Math.round(v * 10) / 10}"`) : h;
};
// Settings is six fold-outs, all closed at first so the page is a short list. The ones opened stay open through a redraw and close
// again on leaving the page. Profile fields sit in two of them, inside one form that saves on change (app.js, saveProfile).
const opened = new Set();
if (typeof document !== 'undefined') {
  document.addEventListener(
    'toggle',
    e => {
      if (e.target.matches?.('.settings-group')) opened[e.target.open ? 'add' : 'delete'](e.target.id);
    },
    true
  );
  addEventListener('hashchange', () => {
    if (location.hash !== '#settings') opened.clear();
  });
}
const group = (id, title, hint, body) =>
  `<details class="card settings-group" id="set-${id}"${opened.has('set-' + id) ? ' open' : ''}><summary>` +
  `<span class="settings-name"><h2>${title}</h2><span class="meta">${esc(hint)}</span></span></summary>` +
  `<div class="settings-body">${body}</div></details>`;
const saveLine = '<p class="meta save-status" data-profile-status role="status"></p><p class="error" role="alert"></p>';
// Opens Settings with one section unfolded (a button elsewhere, go-settings:<section>).
export function openSettings(id) {
  const show = () => {
    const el = document.querySelector('#set-' + id),
      d = el?.closest('details');
    if (!d) return;
    d.open = true;
    el.scrollIntoView({block: 'start'});
    d.querySelector('summary').focus({preventScroll: true});
  };
  if (location.hash === '#settings') show();
  else {
    addEventListener('hashchange', () => requestAnimationFrame(show), {once: true});
    location.hash = 'settings';
  }
}
const profileGroup = (C, p) =>
  group(
    'profile',
    'Your details',
    'Units, age, height, weight, goal',
    `<div class="form-grid">${field('name', 'Name · optional', p.name, 'text', 'maxlength="100"')}${select(
      'units',
      'Display units',
      p.units,
      [
        ['metric', 'Metric · kg / cm'],
        ['imperial', 'Imperial · lb / in']
      ]
    )}${field('age', 'Age (years) · optional', p.age, 'number', 'min="18" max="100" step="1"')}${field1(
      'height',
      'Height (' + C.lengthUnit() + ') · optional',
      C.displayLength(p.height),
      'number',
      'min="1" max="300" step="any"'
    )}${field1(
      'weight',
      'Body weight (' + C.weightUnit() + ') · optional',
      C.displayWeight(p.weight),
      'number',
      'min="1" max="1000" step="any"',
      'Used for calorie and protein estimates until you log a newer weigh-in.'
    )}${select(
      'sex',
      'Body for the calorie estimate',
      p.sex,
      [
        ['', 'Not set · use the average of both'],
        ['male', 'Male body'],
        ['female', 'Female body']
      ],
      'Only used to estimate calories.'
    )}${select(
      'activity',
      'How active you are on a typical day',
      String(p.activity),
      [
        ['1.2', 'Sitting or lying most of the day'],
        ['1.4', 'Desk job, little exercise'],
        ['1.6', 'Lightly active'],
        ['1.8', 'Active'],
        ['2', 'Very active']
      ],
      'Include your exercise.'
    )}${field(
      'measuredTdee',
      'Calories that keep your weight steady (kcal/day) · optional',
      p.measuredTdee,
      'number',
      'min="500" max="10000" step="1"',
      'Replaces the estimate when set.'
    )}${select('goal', 'Primary goal', p.goal, [
      ['maintenance', 'Weight maintenance'],
      ['fat-loss', 'Fat loss'],
      ['muscle-growth', 'Muscle growth / weight gain'],
      ['strength', 'Strength'],
      ['endurance', 'Endurance'],
      ['general', 'General fitness'],
      ['recomposition', 'Body recomposition'],
      ['mobility', 'Mobility']
    ])}<div class="field"><span>Target weight</span><p class="meta">${
      p.targetWeight ? num(C.displayWeight(p.targetWeight), 1) + ' ' + C.weightUnit() + '. ' : 'None set. '
    }Set it as a body-weight goal on the Goals page.</p>${btn(
      p.targetWeight ? 'Change on Goals' : 'Open Goals',
      'go-goals',
      'small'
    )}</div></div><p class="note-box" data-calorie-line>${esc(calorieTargetLine(C))}</p>${saveLine}`
  );
const trainingGroup = p =>
  group(
    'training',
    'Training',
    'Experience, days, equipment, injuries',
    `<div class="form-grid">${select('experience', 'Training experience', p.experience, [
      ['beginner', 'Beginner'],
      ['intermediate', 'Intermediate'],
      ['advanced', 'Advanced']
    ])}${select(
      'repPreference',
      'Rep range preference',
      p.repPreference || 'balanced',
      REP_PREFS,
      'All build muscle about equally when sets are hard. Main lifts in strength programs stay heavy. You can change it for one exercise on its page.'
    )}${field('days', 'Available training days per week', p.days, 'number', 'required min="1" max="7" step="1"')}${field(
      'recoveryHours',
      'Rest before training a muscle again (hours)',
      p.recoveryHours,
      'number',
      'required min="24" max="168" step="1"',
      'Suggested workouts skip a muscle until then.'
    )}${field('hrmax', 'Known maximum heart rate (bpm) · optional', p.hrmax, 'number', 'min="80" max="250" step="1"')}${field(
      'activityGoal',
      'Weekly cardio goal (minutes)',
      p.activityGoal,
      'number',
      'required min="30" max="1000" step="1"'
    )}</div><fieldset><legend>Available equipment</legend><div class="form-grid check-grid">${Object.entries(equipmentLabels)
      .map(
        ([id, label]) =>
          `<label class="check"><input type="checkbox" name="equipment" value="${id}" ${p.equipment.includes(id) ? 'checked' : ''}>${label}</label>`
      )
      .join('')}</div></fieldset>${field(
      'limitations',
      'Injuries and limits · optional',
      p.limitations,
      'text',
      'maxlength="1000"',
      'Only the coach reads this. Programs and suggested workouts don’t avoid these, so swap what hurts.'
    )}${saveLine}`
  );
const trackingGroup = (C, p) =>
  group(
    'tracking',
    'What to track',
    'Water, fasting, nutrients, sleep and steps',
    `${dailySettings(C)}${nutrientSettings(C)}<section class="settings-part"><h3>Sleep, steps and recovery</h3>` +
      `<label class="check"><input type="checkbox" name="trackWellbeing" form="profile-form" ${p.trackWellbeing ? 'checked' : ''}>Show sleep, steps, and recovery logs</label></section>`
  );
const backupGroup = C =>
  group(
    'backup',
    'Backup and import',
    'Last backup: ' + (C.prefs.lastBackup ? dateLabel(C.prefs.lastBackup) : 'never on this device'),
    `<p class="note-box">Every record and photo in one file. ${
      C.vault ? 'It opens with your passphrase.' : 'It is not encrypted, so keep it somewhere private.'
    }</p><div class="button-group">${btn(
      'Export full backup',
      'export-backup',
      'primary',
      'download'
    )}${btn('Verify backup', 'verify-backup')}${btn('Restore a backup', 'import-backup')}${btn('Recovery points', 'recovery-points')}</div><h3 class="subsection">Switching from another app</h3>` +
      `<p class="meta">Strong, Hevy, MyFitnessPal, Apple Health or a weigh-in spreadsheet. It adds to your records, and you can undo it.</p>${btn('Import from another app', 'import-apps', 'small')}<h3 class="subsection">Export as CSV</h3>` +
      `<div class="button-group">${[
        ['calories', 'Calories'],
        ['weights', 'Weight'],
        ['measurements', 'Measurements'],
        ['bodyfat', 'Body fat'],
        ['sessions', 'Workout sets'],
        ['routines', 'Routines'],
        ['cardio', 'Cardio'],
        ['wellbeing', 'Recovery logs'],
        ['goals', 'Goals'],
        ['recipes', 'Recipes'],
        ['meals', 'Saved meals'],
        ...dailyExports(C)
      ]
        .map(([id, label]) => btn(label, 'export-csv:' + id, 'small'))
        .join('')}</div>${C.vault ? '<p class="meta">CSV files are not encrypted.</p>' : ''}`
  );
const lockGroup = C =>
  group(
    'storage',
    'Passphrase lock',
    C.vault ? 'On' : 'Off',
    `${
      C.vault
        ? `<div class="button-group">${btn('Change passphrase', 'change-passphrase')}${btn('Remove lock', 'remove-lock')}</div>`
        : btn('Enable passphrase lock', 'enable-lock', '', 'lock')
    }${widgetSetting(C)}<p class="note-box">${isNative ? 'Uninstalling Kinetic' : 'Clearing browser data'} deletes your records, so keep a backup.${
      C.persisted === true
        ? ' This browser won’t clear them on its own.'
        : C.persisted === false
          ? ' This browser may also clear them if the device runs low on space.'
          : ''
    }</p>`
  );
const appGroup = C =>
  group(
    'app',
    'App and updates',
    'Version ' + APP_VERSION,
    `<section class="settings-part" id="set-updates"><h3>Updates</h3>` +
      `<p id="update-state" class="note-box">${updateStatus(C)}</p>` +
      `<div class="pref-row"><label class="check">` +
      `<input type="checkbox" data-pref="updateCheck" ${C.prefs.updateCheck ? 'checked' : ''}>Check for updates automatically</label></div>` +
      `<div class="button-group" id="update-buttons">${updateButtons(C)}</div></section>${
        isNative
          ? ''
          : `<section class="settings-part" id="set-offline"><h3>Offline</h3>` +
            `<p id="offline-state" class="note-box">${C.offlineStatus || 'Saving the app for offline use…'}</p>` +
            `<div class="button-group">${btn('Refresh offline files', 'refresh-offline')}${C.installPrompt ? btn('Install app', 'install-app') : ''}</div></section>`
      }<section class="settings-part">` +
      `<h3>Help</h3><div class="button-group">${btn('Take the welcome tour', 'start-tour', 'small')}${btn('Run first-time setup', 'start-setup', 'small')}${btn('Methods and sources', 'go-evidence', 'small')}</div></section>` +
      `<section class="settings-part"><h3>Start over</h3>${btn('Delete all journal records', 'reset-journal', 'danger')}</section>`
  );
export function settingsView(C) {
  const p = C.state.profile;
  return (
    `<div class="page-head"><div><h1>Settings</h1><p class="meta">Changes save automatically.</p></div>${
      C.vault ? btn('Lock journal', 'lock-journal', '', 'lock') : ''
    }</div><div class="settings-list">` +
    `<form id="profile-form">${profileGroup(C, p)}${trainingGroup(p)}</form>${trackingGroup(C, p)}${backupGroup(C)}${lockGroup(C)}${appGroup(C)}</div>`
  );
}
export function evidenceView(C) {
  const filter = C.ui.evidenceQuery || '',
    sources = C.evidence.sources.filter(s =>
      (s.title + ' ' + s.authors + ' ' + s.id + ' ' + s.type).toLowerCase().includes(filter.toLowerCase())
    );
  return (
    `<div class="page-head"><div><h1>Sources</h1></div><span class="badge">Verified Oct 8, 2026</span></div>` +
    `<section class="card"><h2>How Kinetic calculates</h2><details class="chart-details"><summary>Show the methods</summary>` +
    `<div class="note-box"><p><strong>Weight:</strong> A trailing 7-calendar-day mean uses only available readings. The recent slope is ordinary least squares on raw weigh-ins by actual date. At least 5 readings spanning 14 days are required. A slope is not a body-fat change measurement.</p>` +
    `<p><strong>Energy:</strong> Mifflin–St Jeor predicts resting expenditure; activity multipliers are heuristics. The equations are for healthy adults aged 19–78, not for pregnancy or illness. Intake-based maintenance calibration requires 24 complete days and 8 weigh-ins spanning 21 days in a 28-day window and approximately stable weight (±0.1%/week). No energy-per-kilogram conversion is used to force an estimate while weight changes.</p>` +
    `<p><strong>Goal projections:</strong> A straight line through the last 12 weeks gives the recent pace, and a slowing curve through the whole history gives the later one. Both need at least 4 points over 3 weeks. Run times are compared with Riegel’s formula, which is unreliable past a half marathon.</p>` +
    `<p><strong>Strength:</strong> A completed strength set counts as 1 for each main muscle and as half for each muscle that assists. Warm-ups and stabilizers are not counted. One set can count for several muscles, so don’t add muscles together. Frequency is distinct training dates. Load-volume is external load × repetitions and is meaningful only under consistent exercise and load conventions.</p>` +
    `<p><strong>1RM:</strong> Epley = load × (1 + reps/30). Logged reps in reserve are added to the reps (an unrated set counts as 0), up to 10 in total, and sets of more than 10 reps aren’t used; the same estimate is used on Training, in Goals and in programs. Estimates and load suggestions are suppressed for assistance, bands, bodyweight, machines, cables and timed movements. This is an estimate and does not replace testing. Progression requires two comparable sessions consistently exceeding the displayed target with effort to spare; that confirmation is an app heuristic.</p>` +
    `<p><strong>Cardio:</strong> Tanaka HRmax = 208 − 0.7 × age. AHA percent bands use 50–70% for moderate and 70–85% for vigorous. These sources are combined transparently, and the result does not identify ventilatory or lactate thresholds. MET gross energy ≈ MET × kg × hours; net subtracts one standardized resting MET. Energy is never automatically added to the calorie target.</p>` +
    `<p><strong>Composition:</strong> Estimated fat mass = weight × body-fat fraction; non-fat mass = weight − fat mass. A weigh-in within 7 days is required. Measurement-method error carries into both estimates. No photo-based estimate is made.</p>` +
    `<p><strong>Atlas:</strong> Highlights are qualitative group relationships. Source segment names do not validate fiber isolation; missing geometry is not invented. A time-since-training tint is a heuristic, not measured recovery.</p></div></details></section>` +
    `<div class="field"><label for="evidence-search">Search references</label>` +
    `<input id="evidence-search" name="evidence-query" class="search" value="${esc(filter)}" placeholder="Equation, author, guideline, topic"></div>` +
    `<section class="card" id="evidence-results">${sourceResults(C, sources)}</section><section class="card subsection">` +
    `<h2>Asset licenses & provenance</h2>` +
    `<p class="note-box">Front/back anatomical geometry: “Human Anatomy Component System” by Ryan Graves, CC BY 4.0, attributed as in <a href="https://github.com/suryamolly/muscle_mapper/blob/main/CREDITS.md" target="_blank" rel="noopener">muscle_mapper’s source credits</a>. Source: <a href="https://www.figma.com/community/file/1320468164820924031" target="_blank" rel="noopener">Figma file</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0 license</a>. The geometry is unchanged; highlighting and normalized labels were added.</p>` +
    `<p class="note-box">Exercise library: written for Kinetic. <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener">free-exercise-db</a> (Unlicense) was consulted; none of its records or photos are imported.</p></section>`
  );
}
function sourceResults(C, sources) {
  return sources.length
    ? sources
        .map(
          s =>
            `<article class="reference" id="source-${s.id}"><div class="eyebrow">${s.year} · ${esc(s.type)}</div>` +
            `<h3 style="margin-top:8px">${esc(s.title)}</h3><p>${esc(s.authors.join(', '))}</p>` +
            `<span class="pill secondary">${esc(s.evidenceStrength)}</span><p style="margin-top:14px">${esc(s.summary)}</p>` +
            `<details class="chart-details"><summary>Supported claims & limitations</summary><h4>What this source supports</h4>` +
            `<ul>${s.supportedClaims.map(c => `<li>${esc(c)}</li>`).join('')}</ul><h4>Limits</h4>` +
            `<ul>${s.limitations.map(c => `<li>${esc(c)}</li>`).join('')}</ul></details><p style="margin-top:12px">` +
            `<a href="${esc(s.url)}" target="_blank" rel="noopener">Open original source</a>${s.doi ? ' · DOI ' + esc(s.doi) : ''}</p></article>`
        )
        .join('')
    : empty('No matching references', 'Try an author, formula, or topic.');
}
export function evidenceInput(e, C) {
  if (e.target.name === 'evidence-query') {
    C.ui.evidenceQuery = e.target.value;
    const q = e.target.value.toLowerCase();
    document.querySelector('#evidence-results').innerHTML = sourceResults(
      C,
      C.evidence.sources.filter(s => (s.title + ' ' + s.authors + ' ' + s.id + ' ' + s.type).toLowerCase().includes(q))
    );
    return true;
  }
  return false;
}
// Restore accepts files up to this size; export warns when a backup grows past it.
// Restore refuses files over this many bytes (File.size); an export is measured the same way, as UTF-8 bytes, not string length.
export const backupBytes = text => new Blob([text]).size;
export const restorable = bytes => bytes <= MAX_BACKUP;
export const tooLarge = bytes =>
  'This backup is ' +
  Math.ceil(bytes / 1048576) +
  ' MB, over the 200 MB that Restore accepts, so it can’t be restored and isn’t counted as a backup. Delete some older photos, then back up again.';
// Resolves false when the Android app's save picker was cancelled; browsers always download.
export async function download(name, data, type = 'application/json') {
  if (isNative) return saveFile(name, data, type);
  const url = URL.createObjectURL(new Blob([data], {type})),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}
function lockDialog(C, change = false) {
  modal(
    change ? 'Change passphrase' : 'Set a passphrase lock',
    `${field('passphrase', 'Passphrase', '', 'password', 'required minlength="12" autocomplete="new-password"')}${field(
      'confirm',
      'Confirm passphrase',
      '',
      'password',
      'required minlength="12" autocomplete="new-password"'
    )}<p class="notice">Keep the passphrase somewhere safe; it cannot be recovered. Existing backups keep the passphrase they were made with.</p>`,
    async fd => {
      const pass = fd.get('passphrase');
      if (pass !== fd.get('confirm')) throw Error('The passphrases do not match.');
      const vault = await createVault(pass);
      if (await C.changeVault(vault)) toast('Passphrase lock on');
    }
  );
}
export async function settingsAction(a, id, C) {
  if (a === 'enable-lock' || a === 'change-passphrase') {
    lockDialog(C, a === 'change-passphrase');
    return true;
  }
  if (a === 'lock-journal') {
    await C.lock();
    return true;
  }
  if (a === 'remove-lock') {
    C.confirm(
      'Remove the passphrase lock?',
      'The journal will be stored unencrypted on this device. Encrypted backups keep their passphrase.',
      async () => {
        if (await C.changeVault(null)) toast('Passphrase lock removed');
      }
    );
    return true;
  }
  if (a === 'verify-backup' || a === 'recovery-points') {
    if (a === 'verify-backup') verifyBackup();
    else await recoveryPoints(C);
    return true;
  }
  if (a === 'export-backup') {
    const data = C.vault ? await encryptState(C.state, C.vault) : C.state;
    const text = JSON.stringify({format: 'kinetic-backup', version: 1, exportedAt: new Date().toISOString(), data}),
      bytes = backupBytes(text);
    /* The file is still saved (it holds every record), but only one Restore accepts counts as the last backup. */ if (
      !(await download('kinetic-backup-' + TODAY() + '.json', text))
    )
      return true;
    if (!restorable(bytes)) {
      toast(tooLarge(bytes));
      return true;
    }
    C.setPref('lastBackup', TODAY());
    C.render();
    toast(isNative ? 'Backup saved' : 'Backup downloaded');
    return true;
  }
  if (a === 'import-backup') {
    const d = modal(
      'Restore a full backup',
      backupFields(true) + '<label class="check"><input type="checkbox" name="confirm" required>I understand this replaces the current journal.</label>',
      async (fd, form) => {
        const {state: imported, vault: fromFile} = await readBackup(fd);
        if (!form.isConnected || !d.open) return;
        const vault = C.vault || fromFile || null,
          adopted = !C.vault && !!fromFile;
        let validated;
        try {
          validated = validateState(imported);
        } catch (error) {
          /* A backup from a newer version is refused, not cut down to what this version reads. */ if (imported?.version !== 1) throw error;
          const plan = repairState(imported);
          if (!plan.kept && !plan.state.draft) throw error;
          d.close();
          C.confirm(
            'Restore the readable part of this backup?',
            'This backup has records this version of Kinetic can’t read (' +
              error.message +
              '). Left out: ' +
              plan.dropped.join(', ') +
              '. Everything else (' +
              plan.kept +
              ' records) will replace the current journal.',
            async () => {
              await C.restore(plan.state, vault);
              toast(adopted ? 'Backup partly restored. The journal is now locked with the backup’s passphrase.' : 'Backup partly restored');
            }
          );
          return;
        }
        await C.restore(validated, vault);
        toast(
          adopted
            ? 'Backup restored. The journal is now locked with the backup’s passphrase.'
            : C.vault && fromFile
              ? 'Backup restored and locked with your current passphrase'
              : 'Backup restored'
        );
      }
    );
    d.querySelector('[type=submit]').textContent = 'Restore';
    return true;
  }
  if (a === 'import-apps') {
    await openImporter(C);
    return true;
  }
  if (a === 'export-csv') {
    await exportCSV(C, id);
    return true;
  }
  if (a === 'refresh-offline') {
    await C.prepareOffline(true);
    toast(C.offlineStatus);
    C.render();
    return true;
  }
  if (a === 'install-app') {
    await C.installPrompt.prompt();
    C.installPrompt = null;
    C.render();
    return true;
  }
  if (a === 'reset-journal') {
    modal(
      'Delete this device’s journal',
      `${field(
        'confirm',
        'Type DELETE to confirm',
        '',
        'text',
        'required autocomplete="off"'
      )}<p class="notice warning">This deletes every record and photo on this device, local recovery points, coach chats and any ChatGPT sign-in. Only a downloaded backup can bring the records back. The passphrase lock and the coach’s API key stay as they are.</p>`,
      async fd => {
        if (fd.get('confirm') !== 'DELETE') throw Error('Type DELETE exactly.');
        await forgetPlan(C.vault);
        await C.forgetCoachChats?.();
        /* Copies kept before a repair are whole journals, photos included. */ for (const k of await recordKeys(
          'state'
        ))
          if (String(k).startsWith('journal-before-repair-')) await deleteRecord('state', k);
        await clearWidget();
        await C.restore(initialState(), C.vault, {reset: true});
        C.stopRest();
        toast('Journal reset');
      },
      {submit: 'Delete everything'}
    );
    return true;
  }
  return false;
}
function logRows(s, type) {
  if (type === 'measurements')
    return [
      ['date', 'waist_cm', 'hips_cm', 'chest_cm', 'arm_cm', 'thigh_cm', 'neck_cm', 'note'],
      ...s.measurements.map(m => [m.date, m.waist, m.hips, m.chest, m.arm, m.thigh, m.neck, m.note])
    ];
  if (type === 'bodyfat')
    return [
      ['date', 'body_fat_percent', 'uncertainty_percentage_points', 'method', 'note'],
      ...s.bodyfat.map(b => [b.date, b.percentage, b.uncertainty, b.method, b.note])
    ];
  if (type === 'wellbeing')
    return [
      ['date', 'sleep_hours', 'steps', 'energy_1_to_5', 'soreness_1_to_5', 'recovery_1_to_5', 'note'],
      ...s.wellbeing.map(w => [w.date, w.sleep, w.steps, w.energy, w.soreness, w.recovery, w.note])
    ];
  if (type === 'goals') {
    const units = {weight: 'kg', lift: 'kg', run: 'minutes', habit: 'workouts per week'};
    return [
      [
        'date',
        'type',
        'exercise_id',
        'exercise',
        'reps',
        'activity',
        'distance_km',
        'start',
        'start_unit',
        'target',
        'target_unit',
        'deadline',
        'achieved',
        'note'
      ],
      ...s.goals.map(g => [
        g.date,
        g.type,
        g.exerciseId,
        exerciseById(g.exerciseId)?.name,
        g.reps,
        g.activity,
        g.distance,
        g.start,
        g.start == null ? '' : g.type === 'lift' ? 'estimated 1RM kg' : units[g.type],
        g.target,
        units[g.type],
        g.deadline,
        g.achieved,
        g.note
      ])
    ];
  }
  if (type === 'routines')
    return [
      [
        'routine_id',
        'routine',
        'routine_notes',
        'default_rest_sec',
        'order',
        'exercise_id',
        'exercise',
        'sets',
        'reps',
        'min_reps',
        'max_reps',
        'duration_sec',
        'load_kg',
        'RIR',
        'rest_sec',
        'note'
      ],
      ...s.routines.flatMap(r =>
        r.exercises.map((e, i) => [
          r.id,
          r.name,
          r.notes,
          r.restSeconds,
          i + 1,
          e.exerciseId,
          exerciseById(e.exerciseId)?.name,
          e.sets,
          e.reps,
          e.range?.[0],
          e.range?.[1],
          e.duration,
          e.load,
          e.rir,
          e.rest,
          e.note
        ])
      )
    ];
}
async function exportCSV(C, type) {
  const cell = v => {
      let s = String(v ?? '');
      if (/^[=+@\-\t\r]/.test(s) && !/^-\d+(\.\d+)?$/.test(s)) s = "'" + s;
      return '"' + s.replaceAll('"', '""') + '"';
    },
    rows =
      dailyCSV(C, type) ||
      logRows(C.state, type) ||
      (type === 'recipes'
        ? recipeRows(C.state)
        : type === 'meals'
          ? savedMealRows(C.state)
          : type === 'calories'
            ? [
                ['date', 'description', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'meal', 'day_complete', ...nutrientHeader()],
                ...C.state.calories.map(x => [
                  x.date,
                  x.description,
                  x.kcal,
                  x.protein,
                  x.carbs,
                  x.fat,
                  x.fiber,
                  x.meal,
                  C.state.calorieDays.includes(x.date),
                  ...nutrientCells(x)
                ])
              ]
            : type === 'weights'
              ? [['date', 'weight_kg', 'note'], ...C.state.weights.map(x => [x.date, x.kg, x.note])]
              : type === 'cardio'
                ? [
                    ['date', 'activity', 'duration_min', 'distance_km', 'intensity', 'average_hr', 'met', 'note'],
                    ...C.state.cardio.map(x => [x.date, x.type, x.duration, x.distance, x.intensity, x.hr, x.met, x.note])
                  ]
                : [
                    [
                      'date',
                      'session',
                      'exercise_id',
                      'exercise',
                      'set',
                      'load_kg',
                      'reps',
                      'duration_sec',
                      'distance_m',
                      'RPE',
                      'RIR',
                      'warmup',
                      'complete',
                      'group',
                      'note'
                    ],
                    ...C.state.sessions.flatMap(s =>
                      s.exercises.flatMap(e =>
                        e.sets.map((x, i) => [
                          s.date,
                          s.name,
                          e.exerciseId,
                          exercises.find(ex => ex.id === e.exerciseId)?.name,
                          i + 1,
                          x.load,
                          x.reps,
                          x.duration,
                          x.distance,
                          x.rpe,
                          x.rir,
                          x.warmup,
                          x.done,
                          e.superset,
                          e.notes
                        ])
                      )
                    )
                  ]);
  if (
    await download(
      'kinetic-' + type + '-' + TODAY() + '.csv',
      '\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n'),
      'text/csv;charset=utf-8'
    )
  )
    toast(isNative ? 'Readable CSV saved' : 'Readable CSV downloaded');
}
