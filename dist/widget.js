// The Android home-screen widget (android/: KineticWidget, WidgetStore, KineticNativePlugin). The journal lives in IndexedDB, which
// native code can't read, so this pushes a small summary of today through the plugin: after every save (announceSave in app.js), on
// every render (start, unlock, the midnight redraw), on resume and once a minute when the date has changed. Only changed summaries are
// sent. It also acts on the widget's taps (Today, + Food, + Water), which arrive as a pending action. In a browser every export is inert.
import {TODAY} from './store.js';
import {toast, num} from './ui.js';
import {dayWater, waterSizes, waterUnit, toShown, addWater} from './hydration.js';
import {isNative} from './native.js';
import {calorieDialog} from './nutrition-view.js';

const cap = globalThis.Capacitor;
const call = (method, options = {}) => cap.nativePromise('KineticNative', method, options);
export const WIDGET_ACTIONS = ['today', 'food', 'water'];

// What the widget may show for today. With the passphrase lock on (or the journal locked) it gets only the date and locked:true,
// unless this device opted in under Settings → Passphrase lock; nothing else leaves the WebView.
export function widgetSummary(state, today, {locked = false} = {}) {
  if (locked || !state) return {date: today, locked: true};
  const p = state.profile,
    day = state.calories.filter(c => c.date === today),
    sum = k => day.reduce((a, c) => a + (Number.isFinite(c[k]) ? c[k] : 0), 0);
  return {
    date: today,
    locked: false,
    kcal: Math.round(sum('kcal')),
    kcalTarget: Math.round(p.calorieTarget) || 0,
    protein: Math.round(sum('protein') * 10) / 10,
    proteinTarget: Math.round(p.proteinTarget) || 0,
    waterOn: !!p.trackWater,
    water: Math.round(dayWater(state, today)),
    waterTarget: (p.trackWater && p.waterTarget) || 0,
    units: p.units === 'imperial' ? 'imperial' : 'metric'
  };
}
// null: leave the widget as it is (opted in and the journal is locked now, so there is nothing newer to show).
export function widgetFor(C, today = TODAY()) {
  const optIn = !!C.prefs.widgetLocked;
  if (!C.state) return optIn ? null : widgetSummary(null, today);
  return widgetSummary(C.state, today, {locked: !!C.vault && !optIn});
}

let ready = false,
  timer = null,
  lastKey = null,
  pending = null;
function schedule(C) {
  if (!isNative || !ready || timer) return;
  timer = setTimeout(() => {
    timer = null;
    push(C);
  }, 0);
}
function push(C) {
  if (C.state && !C.vault && C.prefs.widgetLocked) C.setPref('widgetLocked', false);
  /* The opt-in ends with the lock, so turning a lock on again starts hidden. */ const s = widgetFor(C);
  if (!s) return;
  const key = JSON.stringify(s);
  if (key === lastKey) return;
  lastKey = key;
  call('updateWidget', s).catch(() => {
    if (lastKey === key) lastKey = null;
  });
}
// Called by app.js after each render, each locked screen and each successful save. A widget tap waiting for the journal runs now.
export function syncWidget(C) {
  if (!isNative) return;
  ready = true;
  schedule(C);
  if (pending && C.state) {
    const a = pending;
    pending = null;
    setTimeout(() => widgetAction(C, a));
  }
}
// Delete all: the widget forgets what it showed before the fresh journal's summary arrives.
export async function clearWidget() {
  if (!isNative) return;
  lastKey = null;
  try {
    await call('clearWidget');
  } catch {
    /* The next summary replaces it anyway. */
  }
}

const amount = (p, ml) => num(toShown(ml, p), p.units === 'imperial' ? 1 : 0) + ' ' + waterUnit(p);
// Today, the page the widget opens on. The app's hashchange handler closes dialogs and focus mode and redraws first; already on
// Today, an open dialog is closed the same way, so it can't cover the page or leave the toast's Undo unreachable behind it.
const showToday = () =>
  new Promise(resolve => {
    if ((location.hash.slice(1) || 'overview') === 'overview') {
      document.querySelector('#modal')?.close();
      resolve();
      return;
    }
    addEventListener('hashchange', () => setTimeout(resolve), {once: true});
    location.hash = 'overview';
  });
// + Water logs one glass straight away, with Undo in the toast; + Food opens Add calories (food search, barcode, My foods).
export async function widgetAction(C, a) {
  if (!C.state || !WIDGET_ACTIONS.includes(a)) return;
  try {
    await showToday();
    if (!C.state) return;
    if (a === 'food') {
      calorieDialog(C);
      return;
    }
    if (a === 'water' && C.state.profile.trackWater) {
      const p = C.state.profile,
        ml = waterSizes(p)[0].ml,
        label = amount(p, ml),
        e = addWater(C.state, ml, TODAY());
      await C.save('Water added · ' + label);
      // A failed Undo save puts the glass back (the last saved journal), so Undo is offered again, as for logged food.
      const undo = async () => {
        if (!C.state?.water.some(w => w.id === e.id)) return;
        C.state.water = C.state.water.filter(w => w.id !== e.id);
        try {
          await C.save('Undone · ' + label);
        } catch (err) {
          toast(err.message, undo);
        }
      };
      toast('Water added · ' + label, undo);
    }
  } catch (err) {
    toast(err.message);
  }
}
async function take(C) {
  let a;
  try {
    a = (await call('takeWidgetAction'))?.action;
  } catch {
    return;
  }
  if (!WIDGET_ACTIONS.includes(a)) return;
  if (C.state && ready) widgetAction(C, a);
  else pending = a;
}

// Settings → Passphrase lock, in the Android app with a passphrase: off by default, and it says what becomes readable.
export function widgetSetting(C) {
  if (!isNative || !C.vault) return '';
  return (
    `<div class="pref-row"><label class="check">` +
    `<input type="checkbox" data-widget-locked ${C.prefs.widgetLocked ? 'checked' : ''}>Show today’s totals on the home-screen widget</label></div>` +
    `<p class="meta">Off: while the lock is on, the widget only says the journal is locked. On: today’s calories, protein and water and their targets are kept unencrypted on this phone for the widget, and anyone who sees your home screen can read them, also while the journal is locked.</p>`
  );
}

// Registered once by app.js, before the journal loads.
export function bindWidget(C) {
  if (!isNative) return;
  cap.addListener?.('KineticNative', 'widgetAction', () => take(C));
  cap.addListener?.('KineticNative', 'resume', () => schedule(C));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') schedule(C);
  });
  document.addEventListener('change', e => {
    if (!e.target.matches?.('[data-widget-locked]')) return;
    C.setPref('widgetLocked', e.target.checked);
    schedule(C);
    toast(e.target.checked ? 'The widget shows today’s totals' : 'The widget shows “Journal locked”');
  });
  // The date in the summary changes at midnight, so an app left open sends the new day's totals within a minute.
  setInterval(() => schedule(C), 60000);
  take(C);
}
