// Today's local date as YYYY-MM-DD (what toLocaleDateString('en-CA') gives), without building a formatter on every call.
export const TODAY = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
export const uid = () => crypto.randomUUID();
export const initialState = () => ({
  version: 1,
  profile: {
    name: '',
    age: null,
    height: null,
    sex: '',
    weight: null,
    weightDate: null,
    activity: 1.4,
    measuredTdee: null,
    goal: 'maintenance',
    targetWeight: null,
    calorieTarget: null,
    calorieMode: 'auto',
    calorieModeChecked: true,
    goalWeightMoved: true,
    proteinTarget: null,
    carbTarget: null,
    fatTarget: null,
    fiberTarget: null,
    experience: 'beginner',
    days: 3,
    equipment: ['bodyweight', 'dumbbell'],
    theme: 'dark',
    units: 'metric',
    trackWellbeing: true,
    hrmax: null,
    activityGoal: 150,
    recoveryHours: 48,
    limitations: '',
    repPreference: 'balanced',
    repPrefs: {},
    trackWater: false,
    waterTarget: null,
    waterGlass: null,
    waterBottle: null,
    trackFasting: false,
    fastTarget: 16,
    trackNutrients: false,
    nutrientTargets: {}
  },
  calories: [],
  calorieDays: [],
  weights: [],
  measurements: [],
  bodyfat: [],
  photos: [],
  sessions: [],
  draft: null,
  routines: [],
  schedule: [],
  cardio: [],
  wellbeing: [],
  goals: [],
  foods: [],
  recipes: [],
  program: null,
  water: [],
  fasting: [],
  savedMeals: [],
  nextLoads: []
});
// One shared connection. The browser can close it (storage pressure, another tab upgrading, Android trimming a backgrounded WebView),
// so a closed connection is dropped and the next call opens a fresh one, and each request retries once on a connection that closed under it.
let db = null;
async function openDB() {
  if (db) return db;
  const opened = await new Promise((resolve, reject) => {
    const r = indexedDB.open('kinetic-journal', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('state')) d.createObjectStore('state');
      if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error || Error('The journal storage could not be opened.'));
  });
  opened.onclose = () => {
    if (db === opened) db = null;
  };
  opened.onversionchange = () => {
    opened.close();
    if (db === opened) db = null;
  };
  db = opened;
  return db;
}
const closedConnection = e => e?.name === 'InvalidStateError' || e?.name === 'TransactionInactiveError';
// work may return a promise; if it rejects, the transaction is aborted and nothing it wrote is kept.
async function withStore(store, mode, work) {
  for (let attempt = 0; ; attempt++) {
    const d = await openDB();
    try {
      return await new Promise((resolve, reject) => {
        const t = d.transaction(store, mode);
        let result, failed;
        Promise.resolve(work(t.objectStore(store))).then(
          v => {
            result = v;
          },
          e => {
            failed = e;
            try {
              t.abort();
            } catch {
              /* Already finished. */
            }
          }
        );
        t.oncomplete = () => (failed ? reject(failed) : resolve(result));
        t.onerror = () => reject(failed || t.error || Error('Storage request failed'));
        t.onabort = () => reject(failed || t.error || Error('Storage transaction aborted'));
      });
    } catch (e) {
      if (attempt === 0 && closedConnection(e)) {
        if (db === d) db = null;
        continue;
      }
      if (e?.name === 'QuotaExceededError')
        throw Error('This device is out of storage space for the journal. Delete an old recovery point or free device storage, then try again.', {
          cause: e
        });
      throw e;
    }
  }
}
export function getRecord(store, key) {
  return withStore(
    store,
    'readonly',
    s =>
      new Promise((resolve, reject) => {
        const r = s.get(key);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      })
  );
}
export function putRecord(store, key, value) {
  return withStore(store, 'readwrite', s => {
    s.put(value, key);
  });
}
export function deleteRecord(store, key) {
  return withStore(store, 'readwrite', s => {
    s.delete(key);
  });
}
export function recordKeys(store) {
  return withStore(
    store,
    'readonly',
    s =>
      new Promise((resolve, reject) => {
        const r = s.getAllKeys();
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      })
  );
}
// Every journal write also stores a new revision id under 'journal-rev', in the same transaction. Two tabs (or the app and a
// browser tab) share one journal: a tab passes `check`, which sees the stored revision inside the write's transaction, so a tab
// that hasn't yet loaded another tab's save is refused (ConflictError) instead of writing its older copy over the newer one.
// Journals saved before revisions existed have none (null).
const req = r =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
export function loadJournal() {
  return withStore('state', 'readonly', async s => {
    const [journal, rev] = await Promise.all([req(s.get('journal')), req(s.get('journal-rev'))]);
    return {journal, rev: rev?.id ?? null, generation: rev?.generation ?? null};
  });
}
export async function loadState() {
  const {journal: s, rev, generation} = await loadJournal();
  if (s?.encrypted) return {locked: true, envelope: s, rev, generation};
  return {state: s || initialState(), rev, generation};
}
const conflictError = () =>
  Object.assign(
    Error('Kinetic was changed in another tab, so this change wasn’t saved. The latest records are shown now; make the change again.'),
    {name: 'ConflictError', conflict: true}
  );
export const POINT_LIMIT = 3;
const prefix = 'journal-point:';
export const isPoint = key => typeof key === 'string' && key.startsWith(prefix);
// Copy the exact stored journal (including its encryption) in the transaction that replaces it.
// A failed write or quota error rolls back both the copy and any pruning.
async function checkpoint(s, reason, reset) {
  const keys = (await req(s.getAllKeys())).filter(isPoint);
  if (reset) {
    for (const key of keys) s.delete(key);
    return;
  }
  const before = await req(s.get('journal'));
  if (!before) return;
  const at = Math.max(Date.now(), Number(keys.at(-1)?.split(':')[1] || 0) + 1);
  while (keys.length >= POINT_LIMIT) s.delete(keys.shift());
  s.put(before, prefix + at + ':' + reason);
}
export function saveState(state, {check, importMemory, point, replace = false, reset = false} = {}) {
  const rev = uid();
  return withStore('state', 'readwrite', async s => {
    const previous = await req(s.get('journal-rev'));
    if (check && !check(previous?.id ?? null)) throw conflictError();
    if (point || reset) await checkpoint(s, point, reset);
    s.put(state, 'journal');
    // A generation spans normal saves, but a replacement invalidates Undo even in a sleeping tab.
    s.put({id: rev, generation: replace ? rev : (previous?.generation ?? null)}, 'journal-rev');
    // A restore and the removal of the previous journal's import Undo must succeed or fail together.
    if (reset) s.delete('import-memory');
    else if (importMemory !== undefined) s.put(importMemory, 'import-memory');
    return rev;
  });
}
