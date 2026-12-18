import {loadState, loadJournal, saveState, getRecord, putRecord, recordKeys, isPoint, TODAY, uid} from './store.js';
import {clearMealUndos} from './meals-view.js';
import {
  esc,
  icon,
  btn,
  field,
  modal,
  toast,
  dismissToast,
  formData,
  fitCharts,
  describeFocus,
  refocus,
  validate,
  actionVerb
} from './ui.js';
import {groups, exercises, anatomySources} from './data.js';
import {kgToLb, lbToKg, cmToIn, inToCm, addDays, byDate, syncCalorieTarget} from './science.js';
import {validateState, validateDraft, repairState, noDangerousKeys} from './validation.js';
import {encryptState, decryptState, decryptWithVault, lockedWith} from './vault.js';
import {trainingView, trainingAction, trainingInput, startWorkout, withHistory, flushDraftSave} from './training.js';
import {overviewView, caloriesView, bodyView, cardioView, journalAction, calorieTargetLine} from './journal.js';
import {calorieDialog} from './nutrition-view.js';
import {exercisesView, anatomyView, mountAtlas, anatomyAction, anatomyInput} from './anatomy.js';
import {planView, planAction} from './planning.js';
import {progressView, progressAction, volumeBars} from './progress.js';
import {settingsView, openSettings, evidenceView, settingsAction, evidenceInput, download} from './settings.js';
import {importMemoryForRestore} from './import-view.js';
import {startTour} from './tour.js';
import {startSetup, isFreshJournal} from './setup.js';
import {quickLogButton, quickLog} from './quicklog.js';
import {buildFigureDefs} from './figure.js';
import {suggestAction} from './workouts.js';
import {programAction} from './program-view.js';
import {openFocus, closeFocus, refreshFocus} from './focus.js';
import {goalsView, goalAction, syncGoals, syncTargetWeight} from './goals.js';
import {photoAction} from './photos.js';
import {checkForUpdates, updateBanner, updateAction} from './updates.js';
import {isNative} from './native.js';
import {summaryAction} from './summary.js';
import {recapAction, forgetRecap} from './recap.js';
import {bindDaily} from './daily-view.js';
import {bindWidget, syncWidget} from './widget.js';
import {
  coachView,
  coachAction,
  bindCoach,
  resetCoach,
  warmCoach,
  aiFoodButton,
  askCoachButton,
  forgetCoachChats,
  weeklyCheckIn,
  afterRender as coachAfterRender
} from './coach.js';
let state,
  vault = null,
  envelope = null,
  lastGood,
  writeQueue = Promise.resolve(),
  restEnd = null,
  restFrom = null,
  restDone = false,
  restNote = null,
  audio = null,
  wake = null,
  waking = false,
  askedPersist = false;
const PREFS = 'kinetic-device-prefs',
  prefs = {
    autoRest: true,
    restSound: true,
    lastBackup: null,
    backupSnooze: null,
    tourSeen: false,
    focusAuto: true,
    bar: null,
    updateCheck: true,
    updateCheckedAt: null,
    updateLatest: null,
    updateDismissed: null
  };
try {
  Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS) || '{}'));
  const saved = Number(sessionStorage.getItem('kinetic-rest'));
  if (saved > Date.now()) restEnd = saved;
} catch {
  /* Device preferences are optional. */
}
function setPref(key, value) {
  prefs[key] = value;
  try {
    localStorage.setItem(PREFS, JSON.stringify(prefs));
  } catch {
    /* Preference stays in memory. */
  }
}
// The theme last used is also a device preference, so the loading and lock screens, where the journal isn't open, match it.
// The browser chrome takes the colour of the glow at the top of the page.
function applyTheme(theme) {
  const root = document.documentElement;
  if (root.dataset.theme !== theme) root.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(root).getPropertyValue('--hero').trim() || meta.content;
}
applyTheme(prefs.theme === 'light' ? 'light' : 'dark');
function setRest(end) {
  restEnd = end;
  restDone = false;
  if (end === null) {
    document.querySelector('.timer')?.remove();
    document.body.classList.remove('has-timer');
  }
  try {
    if (end === null) sessionStorage.removeItem('kinetic-rest');
    else {
      sessionStorage.setItem('kinetic-rest', String(end));
      if (prefs.restSound) {
        audio = audio || new (window.AudioContext || window.webkitAudioContext)();
        audio.resume?.();
      }
    }
  } catch {
    /* Timer still runs without storage or audio. */
  }
}
function restAlert() {
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    /* Optional. */
  }
  if (!prefs.restSound || !audio) return;
  try {
    const o = audio.createOscillator(),
      g = audio.createGain(),
      t = audio.currentTime;
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + 0.65);
  } catch {
    /* Optional. */
  }
}
function updateElapsed() {
  const els = document.querySelectorAll('[data-elapsed]');
  if (!els.length || !state?.draft?.startedAt) return;
  const m = Math.max(0, Math.floor((Date.now() - state.draft.startedAt) / 60000));
  els.forEach(el => {
    el.textContent = (m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min') + ' elapsed';
  });
}
async function syncWake() {
  if (waking || !navigator.wakeLock) return;
  const want = !!state?.draft && !state.draft.editingId && location.hash === '#training' && document.visibilityState === 'visible';
  waking = true;
  try {
    if (want && !wake) {
      wake = await navigator.wakeLock.request('screen');
      wake.addEventListener('release', () => {
        wake = null;
      });
    } else if (!want && wake) {
      const w = wake;
      wake = null;
      await w.release();
    }
  } catch {
    wake = null;
  } finally {
    waking = false;
  }
}
document.addEventListener('visibilitychange', () => {
  syncWake();
  if (document.visibilityState === 'visible') rollover();
});
// Presentation polish: a short entrance only when the page changes (render() also runs on every edit), and a scrolled tab
// strip keeps its active tab in view.
let shownPage = null;
function polishView(page) {
  const main = document.querySelector('#main');
  if (main && page !== shownPage) {
    main.classList.add('route-enter');
    shownPage = page;
  }
  fitCharts();
  document.querySelectorAll('.tabs').forEach(t => {
    const a = t.querySelector('.active');
    /* Only a strip that scrolls gets the edge fade. */ t.classList.toggle('overflows', t.scrollWidth > t.clientWidth);
    if (a && t.scrollWidth > t.clientWidth) {
      const left = a.offsetLeft - t.offsetLeft,
        right = left + a.offsetWidth;
      if (left < t.scrollLeft) t.scrollLeft = left - 12;
      else if (right > t.scrollLeft + t.clientWidth) t.scrollLeft = right - t.clientWidth + 30;
    }
  });
}
const nav = [
  ['overview', 'Today', ''],
  ['training', 'Training', ''],
  ['coach', 'Coach', ''],
  ['anatomy', 'Muscle atlas', ''],
  ['plan', 'Plan', ''],
  ['body', 'Body', 'Track'],
  ['calories', 'Calories', 'Track'],
  ['cardio', 'Cardio', 'Track'],
  ['progress', 'Progress', 'Track'],
  ['goals', 'Goals', 'Track'],
  ['exercises', 'Exercises', 'Library'],
  ['evidence', 'Sources', 'Library'],
  ['settings', 'Settings', '']
];
const C = {
  rev: 0,
  aiFoodButton,
  askCoach: askCoachButton,
  forgetCoachChats,
  weeklyCheckIn,
  get state() {
    return state;
  },
  get vault() {
    return vault;
  },
  get generation() {
    return generation;
  },
  ui: {},
  evidence: null,
  anatomyMap: null,
  svg: {},
  offlineStatus: 'Saving the app for offline use…',
  installPrompt: null,
  prefs,
  setPref,
  persisted: null,
  get restEnd() {
    return restEnd;
  },
  stopRest: () => {
    setRest(null);
    document.querySelector('.timer')?.remove();
  },
  startRest: seconds => {
    if (!prefs.autoRest || state.draft?.editingId) return;
    /* No rest after this set: the countdown of the set before is over too. */ if (!(seconds > 0)) setRest(null);
    else {
      restFrom = focusDescriptor(document.activeElement);
      setRest(Date.now() + seconds * 1000);
      restNote = 'start';
      renderTimer();
    }
  },
  recentExercise: () => {
    const strength = id => exercises.find(e => e.id === id)?.category === 'strength';
    return (
      [...state.sessions]
        .sort((a, b) => b.date.localeCompare(a.date))
        .flatMap(s => s.exercises.map(e => e.exerciseId))
        .find(strength) || exercises.find(e => e.category === 'strength').id
    );
  },
  distUnit: () => (state.profile.units === 'imperial' ? 'mi' : 'km'),
  displayDist: km => (state.profile.units === 'imperial' ? km / 1.609344 : km),
  parseDist: v => (state.profile.units === 'imperial' ? v * 1.609344 : v),
  backupNudge: () => {
    const n = state.sessions.length + state.weights.length + state.calories.length + state.cardio.length;
    if (n < 5) return '';
    const today = TODAY(),
      age = prefs.lastBackup ? Math.round((Date.parse(today) - Date.parse(prefs.lastBackup)) / 86400000) : null;
    if ((age !== null && age < 14) || (prefs.backupSnooze && prefs.backupSnooze > today)) return '';
    return (
      `<div class="live-banner"><span><strong>${
        age === null ? 'No backup from this device yet' : 'Last backup ' + age + ' days ago'
      }</strong> · your journal lives only ${isNative ? 'on this phone' : 'in this browser'}.</span>` +
      `<span class="button-group">${btn('Back up now', 'export-backup', 'small primary')}${btn('Later', 'snooze-backup', 'small')}</span></div>`
    );
  },
  render,
  save,
  persist,
  persistDraft,
  restore,
  changeVault,
  lock,
  validateDraft,
  prepareOffline,
  weightUnit: () => (state.profile.units === 'imperial' ? 'lb' : 'kg'),
  loadUnit: () => (state.profile.units === 'imperial' ? 'lb' : 'kg'),
  lengthUnit: () => (state.profile.units === 'imperial' ? 'in' : 'cm'),
  displayWeight: v => (v === null || v === undefined || v === '' ? null : state.profile.units === 'imperial' ? kgToLb(v) : v),
  parseWeight: v => (state.profile.units === 'imperial' ? lbToKg(v) : v),
  displayLoad: v => (v === null || v === undefined || v === '' ? '' : state.profile.units === 'imperial' ? kgToLb(v) : v),
  parseLoad: v => (state.profile.units === 'imperial' ? lbToKg(v) : v),
  displayLength: v => (v === null || v === undefined || v === '' ? null : state.profile.units === 'imperial' ? cmToIn(v) : v),
  parseLength: v => (state.profile.units === 'imperial' ? inToCm(v) : v),
  weightAt: date =>
    [...state.weights]
      .filter(x => x.date <= date)
      .sort(byDate)
      .at(-1)?.kg ||
    state.profile.weight ||
    null,
  sourceLinks: ids =>
    [...new Set(ids)]
      .map(id => {
        const s = C.evidence.sources.find(s => s.id === id);
        return s
          ? `<button class="text-link" data-action="source:${id}" title="${esc(s.title)}">${
              id.startsWith('anatomy_')
                ? 'Anatomy reference'
                : esc(
                    {
                      acsm2026: 'ACSM',
                      acsm2009: 'ACSM',
                      who2020: 'WHO',
                      aasm_sleep2015: 'AASM/SRS',
                      aha_hr2024: 'AHA',
                      cdc_intensity2025: 'CDC',
                      compendium_methods2024: 'Compendium',
                      lesuer1997: 'LeSuer',
                      iom2005: 'IOM',
                      dga2020: 'Dietary Guidelines',
                      dga2025: 'Dietary Guidelines',
                      efsa2015caffeine: 'EFSA'
                    }[id] || s.authors[0].split(' ').slice(-1)[0]
                  ) +
                  ' ' +
                  s.year
            }</button>`
          : '';
      })
      .join(' · '),
  // The button says what it does: a title starting Delete, Remove, Reset… gives that verb in the danger style, others say Confirm. opts as modal()'s.
  confirm: (title, description, onConfirm, opts = {}) => {
    const verb = actionVerb(title);
    return modal(title, `<p>${esc(description)}</p>`, onConfirm, {submit: verb || 'Confirm', danger: !!verb, ...opts});
  },
  volumeBars: (days, limit) => volumeBars(state, days, limit)
};
// After the first successful write, ask the browser once to keep the journal safe from automatic clean-up.
function askPersistence() {
  if (C.persisted === false && !askedPersist) {
    askedPersist = true;
    navigator.storage
      .persist()
      .then(v => {
        C.persisted = v;
      })
      .catch(() => {});
  }
}
let fullWrites = 0;
// The stored revision this tab last loaded or wrote, and how many times it has loaded the journal. A save goes through only if
// the journal still holds that revision (no other tab wrote since; see saveState) and no load replaced the copy being saved.
let knownRev = null,
  generation = null,
  loads = 0;
function loadedRev(rev, nextGeneration) {
  if (loads && generation !== nextGeneration) {
    // Undo callbacks and open workout controls belong to the replaced journal.
    lockCleanup();
    resetCoach();
    setRest(null);
    C.ui.equipmentToday = null;
  }
  generation = nextGeneration;
  knownRev = rev;
  loads++;
}
const unchangedSince = load => stored => load === loads && stored === knownRev;
// After a refused save the other tab's journal is loaded, so the next change is made on the latest records.
function conflicted(error) {
  if (!error?.conflict) return;
  syncFromStorage().then(ok => {
    if (ok === false)
      toast('This tab can’t open the journal saved in another tab, which may be running a newer version of Kinetic. Reload this page.');
  });
}
async function persist({point, importMemory} = {}) {
  if (!state) throw Error('Unlock the journal first.');
  if (restoring) await restoring.catch(() => {});
  const seq = ++fullWrites;
  C.rev++;
  syncTargetWeight(state, TODAY());
  syncCalorieTarget(state);
  const snapshot = validateState(structuredClone(state)),
    currentVault = vault,
    load = loads;
  const task = writeQueue
    .catch(() => {})
    .then(async () => {
      const data = currentVault ? await encryptState(snapshot, currentVault) : snapshot;
      const memory = currentVault && importMemory ? await encryptState(importMemory, currentVault) : importMemory;
      knownRev = await saveState(data, {check: unchangedSince(load), point, importMemory: memory});
      /* snapshot is a private validated copy that nothing mutates, so it is kept without another clone. */ lastGood = snapshot;
    });
  writeQueue = task;
  try {
    await task;
    announceSave();
    askPersistence();
  } catch (error) {
    const later = fullWrites !== seq;
    if (lastGood && !later) state = structuredClone(lastGood);
    conflicted(error);
    throw Object.assign(Error('The journal could not be saved. Your last saved records are preserved. ' + error.message, {cause: error}), {
      later
    });
  }
}
// A live workout edit (a typed number, a ticked set, a focus-mode dial) changes only the draft. Copying and re-checking the whole
// journal for it took ~200 ms per keystroke on a three-year journal at phone speed, so this saves the last checked journal with
// the current draft instead. The snapshot is taken when the write runs, after any full save queued before it, so it never writes
// an older journal over a newer one.
async function persistDraft() {
  if (!state) throw Error('Unlock the journal first.');
  if (restoring) await restoring.catch(() => {});
  if (!lastGood) return persist();
  C.rev++;
  const task = writeQueue
    .catch(() => {})
    .then(async () => {
      if (!state || !lastGood) return;
      const draft = state.draft === null ? null : structuredClone(state.draft);
      if (draft) {
        noDangerousKeys(draft);
        validateDraft(draft, {editing: true});
      }
      const snapshot = {...lastGood, draft},
        currentVault = vault;
      knownRev = await saveState(currentVault ? await encryptState(snapshot, currentVault) : snapshot, {check: unchangedSince(loads)});
      lastGood = snapshot;
    });
  writeQueue = task;
  try {
    await task;
    announceSave();
    askPersistence();
  } catch (error) {
    const later = writeQueue !== task;
    if (lastGood && !later) state = structuredClone(lastGood);
    conflicted(error);
    throw Object.assign(Error('The journal could not be saved. Your last saved records are preserved. ' + error.message, {cause: error}), {
      later
    });
  }
}
// An empty message saves without a toast, for changes the page already shows.
async function save(message = 'Saved', options) {
  try {
    await persist(options);
  } catch (error) {
    if (lastGood && !error.later) state = structuredClone(lastGood);
    throw error;
  }
  render();
  if (message) toast(message);
  else dismissToast();
  if (state.goals.length && !save.busy) {
    save.busy = true;
    try {
      await syncGoals(C);
    } catch {
      /* Goal check is optional. */
    } finally {
      save.busy = false;
    }
  }
}
// When the passphrase changes (set, changed, removed, or taken from a restored backup), the coach's settings and chats and the
// repair copies are re-encrypted before the page renders, so the coach never reads them with the wrong key.
// A save that starts during a restore waits for it, so it can't write the replaced journal over the restored one.
let restoring = null;
// Protect replacements too. A concurrent import must not leave new Undo metadata between reading the name mappings and committing.
async function restore(next, nextVault, options = {}) {
  restoring = restoreNow(next, nextVault, options);
  try {
    return await restoring;
  } catch (error) {
    conflicted(error);
    throw error;
  } finally {
    restoring = null;
  }
}
async function restoreNow(next, nextVault, {current = false, reset = false, point = 'restore'}) {
  const check = unchangedSince(loads),
    validated = validateState(next);
  syncTargetWeight(validated, TODAY());
  syncCalorieTarget(validated);
  await writeQueue.catch(() => {});
  const previous = vault,
    importMemory = current || reset ? undefined : await importMemoryForRestore(previous, nextVault);
  const rev = await saveState(nextVault ? await encryptState(validated, nextVault) : validated, {
    check, importMemory, replace: !current, reset, point: current || reset ? null : point
  });
  loadedRev(rev, current ? generation : rev);
  state = validated;
  vault = nextVault;
  lastGood = structuredClone(validated);
  if (previous !== nextVault) {
    resetCoach();
    const failed = await relockCopies(previous, nextVault);
    resetCoach();
    announceSave();
    render();
    return relockReport(failed, previous, nextVault);
  }
  announceSave();
  render();
  return true;
}
async function changeVault(nextVault) {
  return restore(state, nextVault, {current: true});
}
// Copies kept by a repair follow the journal's lock: turning the lock on, changing the passphrase or removing it re-saves them the same way, so none stays readable without the current passphrase.
async function relockCopies(previous, nextVault) {
  let keys;
  try {
    keys = (await recordKeys('state')).filter(isCopy);
  } catch {
    return ['the saved copies (they could not be listed)'];
  }
  const failed = new Set();
  for (const key of keys) {
    try {
      let raw = await getRecord('state', key);
      if (raw == null || (nextVault && lockedWith(raw, nextVault))) continue;
      if (raw.encrypted) {
        /* Only the passphrase being replaced can open it; a copy locked with an older one stays as it was. */ const plain = previous
          ? await decryptWithVault(raw, previous)
          : null;
        if (plain === null) continue;
        raw = plain;
      }
      await putRecord('state', key, nextVault ? await encryptState(raw, nextVault) : raw);
      /* Read back: a write that failed without an error still leaves the copy as it was. */ const back = await getRecord('state', key);
      if (nextVault ? !lockedWith(back, nextVault) : back?.encrypted) throw Error('Not rewritten.');
    } catch {
      failed.add(copyName(key));
    }
  }
  return [...failed];
}
const isCopy = k =>
  isPoint(k) ||
  String(k).startsWith('journal-before-repair-') ||
  k === 'ai-settings' ||
  k === 'ai-chats' ||
  String(k).startsWith('ai-chat-') ||
  k === 'import-memory';
const copyName = k =>
  k === 'ai-settings'
    ? 'coach settings (including the API key)'
    : k === 'ai-chats' || String(k).startsWith('ai-chat-')
      ? 'coach chats'
      : k === 'import-memory'
        ? 'import history'
        : isPoint(k) ? 'local recovery points' : 'a copy of the journal kept before a repair';
// The journal is already saved with the new lock; copies that could not follow it are named, the lock is not reported as done, and
// Try again re-saves them. Resolves true when every copy follows the lock.
async function relockReport(failed, previous, nextVault) {
  if (!failed.length) return true;
  const list = items => (items.length > 1 ? items.slice(0, -1).join(', ') + ' and ' + items.at(-1) : items[0]),
    note = items =>
      `<p class="notice warning" data-relock-failed>The journal itself is ${nextVault ? 'encrypted' : 'saved without encryption'}, but ${esc(list(items))} could not be ${
        nextVault
          ? 'encrypted. They are still stored on this device unencrypted, readable without the passphrase'
          : 're-saved. They are still locked with the old passphrase, so Kinetic can’t read them'
      }.</p>`,
    body = items => note(items) + `<p class="meta">This is usually a full or blocked browser storage. Free some space and try again.</p>`;
  const d = modal(
    nextVault ? 'Some data is still unencrypted' : 'Some data is still locked',
    body(failed),
    async () => {
      resetCoach();
      const again = await relockCopies(previous, nextVault);
      resetCoach();
      if (again.length) {
        d.querySelector('[data-relock-failed]').outerHTML = note(again);
        throw Error('Still not ' + (nextVault ? 'encrypted' : 're-saved') + ': ' + list(again) + '.');
      }
      toast(nextVault ? 'Passphrase lock on. Everything is encrypted.' : 'Passphrase lock removed');
    },
    {submit: 'Try again'}
  );
  return false;
}
async function lock() {
  await flushDraftSave();
  await persist();
  envelope = await getRecord('state', 'journal');
  closeFocus(false);
  state = null;
  vault = null;
  lastGood = null;
  setRest(null);
  document.querySelector('#modal').close();
  renderLocked();
}
// Everything that could show journal content over the lock screen goes: focus mode, the year recap and its slides, the dialog,
// the toast and its Undo.
function lockCleanup() {
  clearMealUndos();
  closeFocus(false);
  forgetRecap();
  dismissToast();
}
// The lock screen: the passphrase field has the focus, its button shows the work while the key is derived (about a second on a phone),
// and a wrong passphrase has its own message.
function renderLocked() {
  resetCoach();
  syncWidget(C);
  lockCleanup();
  document.querySelector('.timer')?.remove();
  {
    const m = document.querySelector('#modal');
    if (m.open) m.close();
    m.replaceChildren();
  }
  document.querySelector('#app').innerHTML =
    `<main class="locked card"><div class="brand" style="color:var(--ink);padding:0 0 24px">` +
    `<img src="/favicon.svg" alt="">kinetic</div><h1>Unlock journal</h1><form id="unlock-form" novalidate>${field(
      'passphrase',
      'Passphrase',
      '',
      'password',
      'required minlength="12" autocomplete="current-password"'
    )}<button class="btn primary" type="submit">Unlock journal</button>` +
    (`<p class="error" id="unlock-error" role="alert"></p></form>` + `<p class="meta">A forgotten passphrase can’t be reset.</p></main>`);
  const form = document.querySelector('#unlock-form'),
    box = form.querySelector('[name=passphrase]');
  box.focus();
  form.onsubmit = async e => {
    e.preventDefault();
    const b = form.querySelector('[type=submit]');
    if (b.disabled || !validate(form)) return;
    b.disabled = true;
    b.textContent = 'Unlocking…';
    form.setAttribute('aria-busy', 'true');
    try {
      const {journal: stored, rev, generation} = await loadJournal().catch(() => ({}));
      /* The pressed button was disabled, which drops its focus, so the opened page's heading takes it. */ const landed = () => {
        const h = document.querySelector('#main h1') || document.querySelector('#app h1');
        if (h) {
          h.tabIndex = -1;
          h.focus({preventScroll: true});
        }
      };
      if (stored && !stored.encrypted) {
        envelope = null;
        loadedRev(rev, generation);
        openJournal(stored, null);
        landed();
        return;
      }
      if (stored) envelope = stored;
      const result = await decryptState(envelope, formData(form).get('passphrase'), {journal: true});
      if (stored) loadedRev(rev, generation);
      openJournal(result.state, result.vault);
      landed();
    } catch (error) {
      form.querySelector('.error').textContent = error.message;
      box.focus();
      box.select();
    } finally {
      if (b.isConnected) {
        b.disabled = false;
        b.textContent = 'Unlock journal';
        form.removeAttribute('aria-busy');
      }
    }
  };
}
/* The day the page was drawn for: after midnight (or on return to an app left open overnight) the page is redrawn for the new day, unless a dialog is open or a field is being typed in. */
let renderedDay = null;
function rollover() {
  if (
    state &&
    renderedDay &&
    TODAY() !== renderedDay &&
    !document.querySelector('#modal')?.open &&
    !document.body.classList.contains('focus-open') &&
    !document.activeElement?.matches?.('input,textarea,select')
  )
    render();
}
function render() {
  const active = document.activeElement,
    focus = focusDescriptor(active),
    focusedAt = active && document.querySelector('#app')?.contains(active) ? describeFocus(active) : null;
  if (!state) {
    renderLocked();
    return;
  }
  renderedDay = TODAY();
  const asked = location.hash.slice(1) || 'overview',
    requested = asked === 'insights' ? 'progress' : asked,
    /* Insights became part of Progress; old links still open it. */ page = nav.some(([id]) => id === requested) ? requested : 'overview',
    view = {
      overview: overviewView,
      training: trainingView,
      exercises: exercisesView,
      anatomy: anatomyView,
      body: bodyView,
      calories: caloriesView,
      cardio: cardioView,
      plan: planView,
      coach: coachView,
      progress: progressView,
      goals: goalsView,
      evidence: evidenceView,
      settings: settingsView
    }[page];
  applyTheme(state.profile.theme);
  if (prefs.theme !== state.profile.theme) setPref('theme', state.profile.theme);
  document.title = 'Kinetic · ' + nav.find(([id]) => id === page)[1];
  document.querySelector('#app').innerHTML =
    `<div class="shell"><aside class="sidebar" id="journal-navigation">` +
    `<button class="btn ghost nav-close" data-action="close-menu" aria-label="Close navigation">${icon('close')}</button>` +
    `<div class="brand"><img src="/favicon.svg" alt="">kinetic</div>${
      state.draft && page === 'training'
        ? ''
        : `<button class="btn primary nav-quick" data-action="quick-log">${icon('plus')}Quick log</button>`
    }<nav class="nav" aria-label="Main navigation"><div class="nav-list">${nav
      .filter(([id]) => id !== 'settings')
      .map(
        ([id, title, group], i) =>
          (group !== nav[i - 1]?.[2] ? `<div class="nav-label">${group}</div>` : '') +
          `<a href="#${id}" class="${page === id ? 'active' : ''}" ${page === id ? 'aria-current="page"' : ''}>${icon(id)}${title}</a>`
      )
      .join('')}</div>` +
    `<div class="nav-footer"><a href="#settings" class="${page === 'settings' ? 'active' : ''}" ${page === 'settings' ? 'aria-current="page"' : ''}>${icon('settings')}Settings</a>` +
    `<button class="btn ghost small" data-action="theme">${icon(state.profile.theme === 'dark' ? 'sun' : 'moon')}${state.profile.theme === 'dark' ? 'Light mode' : 'Dark mode'}</button>${
      vault ? `<button class="btn ghost small" data-action="lock-journal">${icon('lock')}Lock</button>` : ''
    }${navigator.onLine ? '' : '<small>Offline</small>'}</div></nav></aside>` +
    `<div class="workspace">${navigator.onLine ? '' : '<header class="topbar"><span class="badge">Offline</span></header>'}` +
    `<main id="main" class="content" tabindex="-1">${page === 'overview' ? updateBanner(C) : ''}${safeView(view, page)}</main>` +
    `<nav class="tabbar" aria-label="Quick navigation">${[
      ['overview', 'Today'],
      ['training', 'Training'],
      ['coach', 'Coach'],
      ['calories', 'Calories']
    ]
      .map(
        ([id, title]) =>
          `<a href="#${id}" class="${page === id ? 'active' : ''}" ${page === id ? 'aria-current="page"' : ''}>${icon(id)}<span>${title}</span></a>`
      )
      .join(
        ''
      )}<button class="menu-toggle" data-action="menu" aria-controls="journal-navigation">${icon('more')}<span>More</span></button>${quickLogButton()}</nav></div></div>`;
  bindForms();
  syncNavigation();
  polishView(page);
  if (page === 'coach') coachAfterRender();
  else warmCoach(C);
  restoreFocus(focus, focusedAt);
  if (page === 'anatomy') mountAtlas(C).catch(e => toast(e.message));
  renderTimer();
  updateElapsed();
  syncWake();
  refreshFocus();
  syncWidget(C);
}
// The calorie dialog lives in nutrition-view.js; the quick log, the page buttons and the browser tool open it through here.
function caloriesDialog(id = '') {
  calorieDialog(C, id);
}
// Switching units in the profile form converts the weight and height already typed and relabels them, so the numbers saved are in the unit shown. Untouched values keep their exact stored figure.
function bindUnitSwitch(form) {
  const units = form?.querySelector('[name=units]');
  if (!units) return;
  let shown = units.value;
  units.addEventListener('change', () => {
    const to = units.value;
    if (to === shown) return;
    for (const name of ['weight', 'targetWeight', 'height']) {
      const input = form.querySelector(`[name=${name}]`);
      if (!input) continue;
      const length = name === 'height',
        fromImperial = shown === 'imperial',
        untouched = input.dataset.written !== undefined ? input.value === input.dataset.written : input.value === input.defaultValue;
      let metric =
        untouched && input.dataset.metric !== undefined
          ? Number(input.dataset.metric)
          : untouched && state.profile[name] !== null
            ? state.profile[name]
            : input.value !== '' && Number.isFinite(Number(input.value))
              ? fromImperial
                ? (length ? inToCm : lbToKg)(Number(input.value))
                : Number(input.value)
              : null;
      if (metric !== null) {
        const shownValue = to === 'imperial' ? (length ? cmToIn : kgToLb)(metric) : metric;
        input.value = String(Math.round(shownValue * 10) / 10);
        input.dataset.metric = String(metric);
        input.dataset.written = input.value;
      }
      input.removeAttribute('data-original-number');
      const label = form.querySelector(`label[for="${input.id}"]`);
      if (label)
        label.textContent = label.textContent.replace(
          /\((kg|cm|lb|in)\)/,
          m => ({'(kg)': '(lb)', '(cm)': '(in)', '(lb)': '(kg)', '(in)': '(cm)'})[m]
        );
    }
    shown = to;
  });
}
// Settings → Your details and Training save each field as soon as it changes (on leaving a text box, or picking an option), so switching pages never loses edits.
// It saves without re-rendering, which would move focus away from the field being tapped next.
function readProfile(form) {
  const fd = formData(form),
    next = {...state.profile};
  next.name = fd.get('name').trim();
  for (const k of ['age', 'measuredTdee', 'hrmax']) next[k] = fd.get(k) ? Number(fd.get(k)) : null;
  const imperial = fd.get('units') === 'imperial',
    metricOf = (k, fn) => {
      const input = form.querySelector(`[name=${k}]`);
      if (!fd.get(k)) return null;
      if (input?.dataset.written !== undefined && input.value === input.dataset.written) return Number(input.dataset.metric);
      return (imperial ? fn : Number)(Number(fd.get(k)));
    };
  next.height = metricOf('height', inToCm);
  next.weight = metricOf('weight', lbToKg);
  if (
    next.weight === null || state.profile.weight === null
      ? next.weight !== state.profile.weight
      : Math.abs(next.weight - state.profile.weight) > 0.01
  )
    next.weightDate = next.weight ? TODAY() : null;
  else next.weight = state.profile.weight;
  for (const k of ['activity', 'days', 'activityGoal', 'recoveryHours']) next[k] = Number(fd.get(k));
  for (const k of ['sex', 'units', 'goal', 'experience', 'repPreference']) next[k] = fd.get(k);
  next.equipment = [...new Set(['bodyweight', ...fd.getAll('equipment')])];
  next.trackWellbeing = fd.has('trackWellbeing');
  next.limitations = fd.get('limitations').trim();
  return next;
}
/* The message shows in the section the change was made in. */ async function saveProfile(form, from = null) {
  const section = from?.closest('.settings-group'),
    box = section?.querySelector('[data-profile-status]') ? section : form,
    status = box.querySelector('[data-profile-status]'),
    error = box.querySelector('.error'),
    old = state.profile;
  let next;
  try {
    next = readProfile(form);
  } catch (err) {
    error.textContent = err.message;
    return;
  }
  const keep = {...old};
  try {
    state.profile = next;
    await persist();
    error.textContent = '';
    if (next.units !== keep.units) {
      render();
      return;
    }
    const line = form.querySelector('[data-calorie-line]');
    if (line) line.textContent = calorieTargetLine(C);
    if (status) {
      status.textContent = 'Saved';
      clearTimeout(saveProfile.timer);
      saveProfile.timer = setTimeout(() => {
        status.textContent = '';
      }, 2500);
    }
  } catch (err) {
    /* A later queued save already carries this change and saved it. */ if (!err.later) state.profile = keep;
    error.textContent = err.message;
  }
}
function bindForms() {
  bindUnitSwitch(document.querySelector('#profile-form'));
  document.querySelector('#profile-form')?.addEventListener('submit', e => {
    e.preventDefault();
    saveProfile(e.target);
  });
  document.querySelector('#profile-form')?.addEventListener('change', e => saveProfile(e.currentTarget, e.target));
  /* This box belongs to the form but sits outside it. */ document
    .querySelector('[form=profile-form]')
    ?.addEventListener('change', e => saveProfile(e.target.form));
  document.querySelector('#schedule-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = formData(e.target),
      start = fd.get('start') || C.ui.scheduleStart || TODAY(),
      dates = Array.from({length: fd.has('repeat') ? 28 : 7}, (_, i) => addDays(start, i)),
      next = state.schedule.filter(x => !dates.includes(x.date));
    for (let i = 0; i < dates.length; i++) {
      const routineId = fd.get('day-' + addDays(start, i % 7));
      if (!routineId) continue;
      // Keep the link from a draft or completed session when only another day changed.
      const date = dates[i],
        existing = state.schedule.find(x => x.date === date && x.routineId === routineId);
      next.push(existing || {id: uid(), date, routineId});
    }
    try {
      const changed = state.schedule.length !== next.length || next.some(row => !state.schedule.includes(row));
      state.schedule = next;
      await save('Schedule saved', changed ? {point: 'schedule'} : undefined);
    } catch (err) {
      toast(err.message);
    }
  });
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-action]');
  if (!b || !state) return;
  const [a, ...rest] = b.dataset.action.split(':'),
    id = rest.join(':');
  try {
    if (a === 'menu') {
      const side = document.querySelector('.sidebar');
      side.classList.toggle('open');
      syncNavigation();
      if (side.classList.contains('open')) side.querySelector('.nav a[aria-current]')?.focus();
      else document.querySelector('.menu-toggle')?.focus();
      return;
    }
    if (a === 'close-menu') {
      closeNavigation();
      return;
    }
    if (a === 'theme') {
      state.profile.theme = state.profile.theme === 'light' ? 'dark' : 'light';
      await save('');
      return;
    }
    if (a === 'go-settings' && id) {
      openSettings(id);
      return;
    }
    if (a.startsWith('go-')) {
      location.hash = a.slice(3);
      return;
    }
    if (a === 'add-calories' || a === 'edit-calories') {
      caloriesDialog(a === 'edit-calories' ? id : '');
      return;
    }
    if (a === 'source') {
      sourceDialog(id);
      return;
    }
    if (a === 'timer') {
      restFrom = focusDescriptor(b);
      setRest(Date.now() + Number(id) * 1000);
      restNote = 'start';
      renderTimer();
      return;
    }
    if (a === 'timer-add') {
      if (restEnd !== null) {
        setRest(Math.max(Date.now(), restEnd) + Number(id) * 1000);
        restNote = 'extend';
        renderTimer();
      }
      return;
    }
    if (a === 'stop-timer') {
      const had = document.querySelector('.timer')?.contains(document.activeElement);
      setRest(null);
      document.querySelector('.timer')?.remove();
      document.body.classList.remove('has-timer');
      if (had) focusAfterTimer();
      return;
    }
    if (a === 'start-tour') {
      startTour(C);
      return;
    }
    if (updateAction(a, C)) return;
    if (summaryAction(a, id, C) || recapAction(a, id, C)) return;
    if (a === 'start-setup') {
      startSetup(C);
      return;
    }
    if (a === 'quick-log') {
      await quickLog(C, id);
      return;
    }
    if (a === 'focus-open') {
      openFocus(C);
      return;
    }
    if (a === 'snooze-backup') {
      setPref('backupSnooze', addDays(TODAY(), 7));
      render();
      return;
    }
    if (a === 'atlas-group') {
      C.ui.atlasMuscle = groups.find(g => g.id === id)?.muscleIds[0];
      C.ui.atlasOverlay = 'volume';
      document.querySelector('#modal').close();
      location.hash = 'anatomy';
      render();
      return;
    }
    if (a === 'add-exercise-workout') {
      if (!state.draft) await startWorkout(C);
      state.draft.exercises.push(withHistory(C, id));
      document.querySelector('#modal').close();
      location.hash = 'training';
      await save('');
      return;
    }
    if (a === 'atlas-week') {
      C.ui.atlasOverlay = 'volume';
      location.hash = 'anatomy';
      return;
    }
    if (await suggestAction(a, id, C)) return;
    if (await programAction(a, id, C)) return;
    if (await coachAction(a, id, C, b)) return;
    if (await goalAction(a, id, C)) return;
    if (await photoAction(a, id, C)) return;
    if (await trainingAction(a, id, C)) return;
    if (await journalAction(a, id, C)) return;
    if (await anatomyAction(a, id, C)) return;
    if (await planAction(a, id, C)) return;
    if (await settingsAction(a, id, C)) return;
    if (progressAction(a, id, C)) {
      render();
      return;
    }
  } catch (error) {
    toast(error.message);
  }
});
document.addEventListener('input', async e => {
  if (!state) return;
  try {
    if (anatomyInput(e, C) || evidenceInput(e, C)) return;
    if (e.target.matches('[data-draft-field],[data-item-field],[data-set-field]') && e.target.type !== 'checkbox')
      await trainingInput(e, C);
  } catch (err) {
    toast(err.message);
  }
});
document.addEventListener('change', async e => {
  if (!state) return;
  try {
    if (e.target.dataset.pref) {
      setPref(e.target.dataset.pref, e.target.checked);
      return;
    }
    if (anatomyInput(e, C)) return;
    if (await trainingInput(e, C)) return;
    const key = {
      'calorie-date': 'calorieDate',
      'measurement-metric': 'measurementMetric',
      'schedule-start': 'scheduleStart',
      'progress-exercise': 'progressExercise',
      'progress-muscle': 'progressMuscle'
    }[e.target.name];
    if (key) {
      C.ui[key] = e.target.value;
      render();
    }
  } catch (err) {
    toast(err.message);
  }
});
function sourceDialog(id) {
  const s = C.evidence.sources.find(s => s.id === id);
  if (!s) return;
  const d = modal(
    s.title,
    `<p class="meta">${s.year} · ${esc(s.type)}</p><span class="pill secondary">${esc(s.evidenceStrength)}</span>` +
      `<p class="note-box" style="margin-top:18px">${esc(s.summary)}</p><h3>What this supports</h3>` +
      `<ul class="detail-list">${s.supportedClaims.map(x => `<li>${esc(x)}</li>`).join('')}</ul><h3>Limitations</h3>` +
      `<ul class="detail-list">${s.limitations.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` +
      `<a href="${s.url}" target="_blank" rel="noopener">Open original source · requires internet</a>`,
    () => {}
  );
  d.querySelector('.modal-footer').remove();
}
// The timer is built once and only its text changes each second, so focus on its buttons survives the ticks.
// Screen readers hear it when it starts and when the rest is over, not every second.
function renderTimer() {
  let t = document.querySelector('.timer');
  if (restEnd === null || !state) {
    t?.remove();
    document.body.classList.remove('has-timer');
    return;
  }
  const over = Date.now() - restEnd;
  if (over > 20000) {
    const had = t?.contains(document.activeElement);
    setRest(null);
    t?.remove();
    document.body.classList.remove('has-timer');
    if (had) focusAfterTimer();
    return;
  }
  const seconds = Math.max(0, Math.ceil(-over / 1000));
  if (!seconds && !restDone) {
    restDone = true;
    if (over < 2000) restAlert();
  }
  if (!t) {
    t = document.createElement('div');
    t.className = 'timer';
    t.innerHTML =
      `<div role="timer"><span aria-hidden="true"><small></small><br><strong></strong></span></div>` +
      `<span class="sr-only" role="status"></span>` +
      `<button data-action="timer-add:30" aria-label="Add 30 seconds" class="timer-add">+30s</button>` +
      `<button data-action="stop-timer" aria-label="Dismiss timer">${icon('close')}</button>`;
    document.body.append(t);
    document.body.classList.add('has-timer');
  }
  const label = seconds ? 'Rest timer' : 'Rest complete',
    time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  t.querySelector('small').textContent = label;
  t.querySelector('strong').textContent = time;
  t.querySelector('[role=timer]').setAttribute('aria-label', seconds ? `Rest timer, ${time} left` : 'Rest complete');
  const status = t.querySelector('[role=status]'),
    spoken = seconds ? `Rest timer started, ${time}` : 'Rest complete';
  if (restNote && seconds) {
    status.dataset.phase = label;
    speak(status, restNote === 'extend' ? `Rest extended to ${time}` : spoken);
  } else if (status.dataset.phase !== label) {
    status.dataset.phase = label;
    speak(status, spoken);
  }
  restNote = null;
}
// The timer's current value is its label (role timer is not live, so it isn't read out each second); the status line speaks only
// when the rest starts or restarts, when +30 s extends it and when it is over. Clearing first lets the same words be spoken again.
function speak(status, text) {
  status.textContent = '';
  setTimeout(() => {
    if (status.isConnected) status.textContent = text;
  }, 50);
}
setInterval(() => {
  if (restEnd !== null) renderTimer();
  updateElapsed();
  rollover();
}, 1000);
async function prepareOffline(refresh = false) {
  if (isNative) {
    C.offlineStatus = 'The app works without internet.';
    return;
  }
  if (!('serviceWorker' in navigator)) {
    C.offlineStatus = 'This browser can’t open Kinetic without internet.';
    return;
  }
  try {
    const hadController = !!navigator.serviceWorker.controller,
      registration = await navigator.serviceWorker.register('/sw.js');
    if (hadController && !prepareOffline.watching) {
      prepareOffline.watching = true;
      navigator.serviceWorker.addEventListener('controllerchange', () =>
        toast('Kinetic was updated. Reload when convenient to use the new version.')
      );
    }
    await navigator.serviceWorker.ready;
    if (refresh) await registration.update();
    const keys = await caches.keys();
    C.offlineStatus = keys.some(k => k.startsWith('kinetic-shell-'))
      ? 'Ready to use without internet.'
      : 'Still saving the app for offline use. Keep this page open.';
  } catch {
    C.offlineStatus = 'This browser can’t open Kinetic without internet. Your records are still saved here.';
  }
  const el = document.querySelector('#offline-state');
  if (el) el.textContent = C.offlineStatus;
}
window.addEventListener('hashchange', () => {
  document.querySelector('#modal').close();
  if (location.hash !== '#training') closeFocus(false);
  render();
  document.querySelector('#main')?.focus({preventScroll: true});
  window.scrollTo(0, 0);
});
window.addEventListener('online', () => {
  if (state) render();
  checkForUpdates(C);
});
window.addEventListener('offline', () => {
  if (state) render();
});
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  C.installPrompt = e;
});
// Opens a journal read from storage or decrypted at unlock. A journal that fails validation is never half-loaded or overwritten:
// the recovery screen offers a download of exactly what is stored, and a repair that keeps every record that can be read.
// The app's look is dark first: a journal saved as light goes dark once (navyLook), and after that the Light mode switch decides.
function openJournal(raw, nextVault) {
  let next;
  try {
    next = validateState(raw);
  } catch (error) {
    renderRecovery(raw, nextVault, error);
    return false;
  }
  syncTargetWeight(next, TODAY());
  syncCalorieTarget(next);
  const light = !prefs.navyLook && next.profile.theme === 'light';
  if (light) next.profile.theme = 'dark';
  state = next;
  vault = nextVault;
  lastGood = structuredClone(next);
  render();
  if (light)
    persist().then(
      () => setPref('navyLook', true),
      () => {}
    );
  else if (!prefs.navyLook) setPref('navyLook', true);
  return true;
}
// A journal written by a newer Kinetic isn't repaired: that would drop whatever the newer version added. It waits for an update.
function renderRecovery(raw, nextVault, error) {
  state = null;
  let plan = null;
  const newer = typeof raw?.version === 'number' && raw.version > 1;
  if (newer) error = Error('This journal was saved by a newer version of Kinetic. Update the app to open it.');
  else
    try {
      plan = repairState(raw);
    } catch {
      /* Nothing salvageable; the download still works. */
    }
  const stored = nextVault ? envelope : raw;
  document.querySelector('.timer')?.remove();
  document.querySelector('#app').innerHTML =
    `<main class="locked card"><div class="brand" style="color:var(--ink);padding:0 0 24px">` +
    `<img src="/favicon.svg" alt="">kinetic</div><h1>Some saved records can’t be read</h1>` +
    `<p class="note-box">${esc(error.message)} Nothing has been changed or deleted.</p>` +
    `<p>First download a copy of the journal exactly as it is stored. It is a normal backup file, so a later version of Kinetic may be able to restore all of it.</p>` +
    `<div class="button-group"><button class="btn primary" type="button" data-recovery="download">Download a copy</button>${
      plan ? `<button class="btn" type="button" data-recovery="repair">Repair and open</button>` : ''
    }<button class="btn ghost" type="button" data-recovery="reload">Try again</button></div>${
      plan
        ? `<p class="meta" style="margin-top:16px">Repair keeps ${plan.kept} records and leaves out: ${esc(plan.dropped.join(', ') || 'nothing')}. The original stays on this device as well.</p>`
        : ''
    }<p class="error" role="alert"></p></main>`;
  const box = document.querySelector('#app');
  box.querySelectorAll('[data-recovery]').forEach(
    b =>
      (b.onclick = async () => {
        const out = box.querySelector('.error');
        b.disabled = true;
        try {
          if (b.dataset.recovery === 'reload') {
            location.reload();
            return;
          }
          if (b.dataset.recovery === 'download') {
            if (
              await download(
                'kinetic-unreadable-journal-' + TODAY() + '.json',
                JSON.stringify({format: 'kinetic-backup', version: 1, exportedAt: new Date().toISOString(), data: stored})
              )
            )
              toast('Copy saved');
            return;
          }
          await putRecord('state', 'journal-before-repair-' + Date.now(), stored);
          await restore(plan.state, nextVault, {point: null});
          toast(plan.dropped.length ? 'Journal repaired. Left out: ' + plan.dropped.join(', ') : 'Journal repaired');
        } catch (err) {
          out.textContent = err.message;
        } finally {
          b.disabled = false;
        }
      })
  );
}
// One broken page must not take the whole app down with it: navigation, Settings and backups keep working.
function safeView(view, page) {
  try {
    return view(C);
  } catch (error) {
    console.error(error);
    return (
      `<div class="page-head"><div><h1>This page couldn’t be shown</h1></div></div><section class="card">` +
      `<p class="note-box">${esc(error.message || String(error))}</p>` +
      `<p>Your records are safe. Other pages still work, and Settings can export a full backup.</p><div class="button-group">${
        page === 'overview' ? '' : btn('Go to Today', 'go-overview')
      }${page === 'settings' ? '' : btn('Open Settings', 'go-settings:backup')}</div></section>`
    );
  }
}
// Two tabs (or the app and a browser tab) on one journal: each save tells the other tabs, which reload it, so neither overwrites the other's records with an older copy.
const tabs = typeof BroadcastChannel === 'function' ? new BroadcastChannel('kinetic-journal') : null;
function announceSave() {
  syncWidget(C);
  try {
    tabs?.postMessage({type: 'saved', at: Date.now()});
  } catch {
    /* Other tabs reload on their next start. */
  }
}
// Loads the journal another tab saved. Resolves false when this tab can't read it: it keeps its copy, and its saves are refused until it reloads.
if (tabs)
  tabs.onmessage = e => {
    if (e.data?.type === 'saved') syncFromStorage();
  };
async function syncFromStorage() {
  await writeQueue.catch(() => {});
  let stored, rev, storedGeneration;
  try {
    ({journal: stored, rev, generation: storedGeneration} = await loadJournal());
  } catch {
    return;
  }
  if (!stored) return;
  if (stored.encrypted && !vault) {
    if (state || envelope !== stored) {
      envelope = stored;
      if (state) {
        closeFocus(false);
        state = null;
        lastGood = null;
        setRest(null);
        document.querySelector('#modal').close();
        renderLocked();
      }
    }
    return;
  }
  if (!state) return;
  try {
    let raw = stored,
      nextVault = vault;
    /* An open dialog may hold objects from the state being replaced, and saving it would write to a copy that is no longer the journal. */ const dialog =
      document.querySelector('#modal');
    if (dialog?.open) {
      dialog.close();
      toast('Kinetic was changed in another tab, so this dialog closed. Open it again to continue.');
    }
    if (stored.encrypted) {
      raw = await decryptWithVault(stored, vault);
      if (raw === null) {
        envelope = stored;
        closeFocus(false);
        state = null;
        vault = null;
        lastGood = null;
        setRest(null);
        document.querySelector('#modal').close();
        renderLocked();
        return;
      }
    } else nextVault = null;
    const next = validateState(raw);
    syncTargetWeight(next, TODAY());
    syncCalorieTarget(next);
    state = next;
    vault = nextVault;
    lastGood = structuredClone(next);
    loadedRev(rev, storedGeneration);
    render();
    return true;
  } catch {
    /* Keep this tab's copy. */ return false;
  }
}
if (document.modelContext?.registerTool) {
  try {
    const lifecycle = new AbortController();
    document.modelContext.registerTool(
      {
        name: 'start_kinetic_calorie_entry',
        title: 'Start a calorie entry',
        description: 'Open the manual calorie-entry dialog. Stages an entry; does not save calories.',
        inputSchema: {type: 'object', properties: {}, additionalProperties: false},
        annotations: {readOnlyHint: false},
        execute: async input => {
          if (input && Object.keys(input).length) throw Error('This tool takes no arguments.');
          if (!state) throw Error('Unlock the local journal first.');
          caloriesDialog();
          return {status: 'entry_dialog_open'};
        }
      },
      {signal: lifecycle.signal}
    );
    window.addEventListener('pagehide', () => lifecycle.abort(), {once: true});
  } catch {
    /* Optional proposed browser API. */
  }
}
// The skip link moves focus to the page content. Following its #main href would make the hash router open Today instead.
document.querySelector('a.skip')?.addEventListener('click', e => {
  const main = document.querySelector('#main');
  if (!main) return;
  e.preventDefault();
  main.focus();
});
// Registered before the boot sequence below, whose top-level awaits (storage, assets, offline caching) can take a while or never finish.
bindCoach(C);
bindDaily(C);
bindWidget(C);
matchMedia('(max-width:800px)').addEventListener('change', syncNavigation);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeNavigation();
});
document.addEventListener('click', e => {
  const side = document.querySelector('.sidebar');
  if (side?.classList.contains('open') && !side.contains(e.target) && !e.target.closest('.menu-toggle')) closeNavigation();
});
// The four assets load while IndexedDB opens, rather than after it. The extra catch only keeps a failed asset load from being reported
// as unhandled when loadState fails first; the error still reaches the catch below through the await.
try {
  const assetsLoading = Promise.all([
    fetch('/assets/evidence.json').then(r => {
      if (!r.ok) throw Error('Evidence asset unavailable');
      return r.json();
    }),
    fetch('/assets/muscle-map.json').then(r => r.json()),
    fetch('/assets/front.svg').then(r => r.text()),
    fetch('/assets/back.svg').then(r => r.text())
  ]);
  assetsLoading.catch(() => {});
  const loaded = await loadState();
  loadedRev(loaded.rev, loaded.generation);
  const assets = await assetsLoading;
  C.evidence = assets[0];
  C.evidence.sources.push(...anatomySources);
  C.anatomyMap = assets[1];
  C.svg.front = assets[2];
  C.svg.back = assets[3];
  try {
    buildFigureDefs(C);
  } catch {
    /* Figures fall back to empty outlines. */
  }
  if (loaded.locked) {
    envelope = loaded.envelope;
    renderLocked();
  } else if (openJournal(loaded.state, null) && !prefs.tourSeen) {
    if (isFreshJournal(state)) startSetup(C);
    else startTour(C);
  }
  try {
    C.persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : null;
  } catch {
    C.persisted = null;
  }
  checkForUpdates(C);
  await prepareOffline();
} catch (error) {
  document.querySelector('#app').innerHTML =
    `<main class="locked card"><h1>Journal unavailable</h1><p>${esc(
      globalThis.indexedDB ? error.message : 'This browser isn’t allowing Kinetic to store data on this device, as in some private windows.'
    )}</p>` +
    `<p class="note-box">Check that ${isNative ? 'the phone has free storage' : 'this browser allows local storage and the app files are available'}. Saved records have not been replaced.</p>` +
    `<button class="btn primary" type="button" data-boot-retry>Try again</button></main>`;
  /* A listener, not an inline onclick: the page's Content-Security-Policy blocks inline script. */ document
    .querySelector('[data-boot-retry]')
    .addEventListener('click', () => location.reload());
}

function focusDescriptor(el) {
  if (!el || document.querySelector('#modal').contains(el)) return null;
  if (el.dataset.action)
    return '[data-action="' + CSS.escape(el.dataset.action) + '"]' + (el.name ? ',[name="' + CSS.escape(el.name) + '"]' : '');
  if (el.name) return '[name="' + CSS.escape(el.name) + '"]';
  if (el.dataset.setField) {
    const row = el.closest('[data-set]');
    return '[data-set="' + CSS.escape(row.dataset.set) + '"] [data-set-field="' + el.dataset.setField + '"]';
  }
  return el.id ? '#' + CSS.escape(el.id) : null;
}
// The first match that is shown: on a phone the sidebar's Quick log button (hidden) comes before the one in the bottom bar.
// When the control is gone (Start workout once started, a deleted row), refocus() falls back to a related control in its card, the
// next row of its list, the card's heading or the page's h1, so the focus never drops to <body>. Only focus that was in the redrawn
// #app counts: a toast or timer button keeps its focus through a render.
function restoreFocus(selector, at) {
  if (selector) {
    const next = [...document.querySelectorAll(selector)].find(el => el.getClientRects().length && !el.closest('[inert]'));
    if (next) {
      const d = next.closest('details');
      if (d && !d.open) d.open = true;
      next.focus({preventScroll: true});
      return;
    }
  }
  if (at && (!document.activeElement || document.activeElement === document.body)) refocus(at);
}
// The rest timer closed while it had the focus: back to the control that started the rest, else the first unfinished set, else the page heading.
function focusAfterTimer() {
  const back = restFrom && [...document.querySelectorAll(restFrom)].find(el => el.getClientRects().length && !el.closest('[inert]')),
    set = [...document.querySelectorAll('#main [data-set]')].find(
      row => row.getClientRects().length && !row.querySelector('[data-set-field="done"]')?.checked
    ),
    target =
      back || set?.querySelector('input:not([type=checkbox]),select') || set?.querySelector('input') || document.querySelector('#main h1');
  if (!target) return;
  if (!target.matches('button,a[href],input,select,textarea,[tabindex]')) target.tabIndex = -1;
  target.focus({preventScroll: true});
}
function syncNavigation() {
  const side = document.querySelector('.sidebar'),
    workspace = document.querySelector('.workspace'),
    button = document.querySelector('.menu-toggle');
  if (!side) return;
  const mobile = matchMedia('(max-width:800px)').matches,
    open = mobile && side.classList.contains('open');
  side.inert = mobile && !open;
  if (workspace) workspace.inert = open;
  button?.setAttribute('aria-expanded', String(open));
}
function closeNavigation() {
  const side = document.querySelector('.sidebar');
  if (side?.classList.contains('open')) {
    side.classList.remove('open');
    syncNavigation();
    document.querySelector('.menu-toggle')?.focus({preventScroll: true});
  }
}
