import {validateState} from './validation.js';
import {dateLabel} from './ui.js';

// ---------- Patches ----------
// {list, id, before, after, at}: one record of a collection (before or after is null when it is added or deleted).
// {path, before, after}: one value inside the profile or program. {days, food}: days that stop being marked complete, with a hash of
// the food each one held; it comes before the food it belongs to, so an undo has put that back by the time it looks at the day.
export const canon = v =>
  Array.isArray(v)
    ? '[' + v.map(canon).join() + ']'
    : v && typeof v === 'object'
      ? '{' +
        Object.keys(v)
          .filter(k => v[k] !== null && v[k] !== undefined && v[k] !== '')
          .sort()
          .map(k => JSON.stringify(k) + ':' + canon(v[k]))
          .join() +
        '}'
      : JSON.stringify(v ?? null);
// The app marks a goal reached by itself, which is not an edit of it.
export const same = (list, a, b) => {
  const strip = g => (list === 'goals' && g ? {...g, achieved: null} : g);
  return canon(strip(a)) === canon(strip(b));
};
const at = (state, path) => path.reduce((v, k) => v?.[k], state);
function put(obj, [k, ...rest], value) {
  const copy = {...obj},
    v = rest.length ? put(copy[k], rest, value) : value;
  if (v === null && rest.length === 0 && k !== 'program' && /^\d+$/.test(k)) delete copy[k];
  else copy[k] = v;
  return copy;
}
// Replaces records instead of editing them, so a copy of the state that shares its records stays as it was.
export function applyPatches(state, patches, back = false) {
  for (const p of back ? [...patches].reverse() : patches) {
    const before = back ? p.after : p.before,
      after = back ? p.before : p.after;
    if (p.list) {
      const list = state[p.list];
      if (before && after) state[p.list] = list.map(r => (r.id === p.id ? structuredClone(after) : r));
      else if (after) {
        const next = [...list];
        next.splice(Math.min(p.at ?? next.length, next.length), 0, structuredClone(after));
        state[p.list] = next;
      } else state[p.list] = list.filter(r => r.id !== p.id);
    } else if (p.path) {
      Object.assign(state, put(state, p.path, structuredClone(after)));
      // The last changed session put back: the program has no changes of its own again.
      if (p.path[1] === 'custom' && !Object.keys(state.program.custom).length) delete state.program.custom;
    }
    // Undone: the day is complete again only with the food it had when it was marked.
    else if (p.days)
      state.calorieDays = back
        ? [...new Set([...state.calorieDays, ...p.days.filter(d => p.food?.[d] === foodHash(state, d))])]
        : state.calorieDays.filter(d => !p.days.includes(d));
  }
}
// Everything a change touched is still as it left it.
const untouched = (state, patches) =>
  patches.every((p, i) => {
    // The same record patched again later in this change: only its last state counts.
    if (p.days || patches.slice(i + 1).some(x => (p.list ? x.list === p.list && x.id === p.id : x.path && canon(x.path) === canon(p.path))))
      return true;
    return p.list ? same(p.list, state[p.list].find(r => r.id === p.id) || null, p.after) : canon(at(state, p.path)) === canon(p.after);
  });

export const foodHash = (state, date) => hash(canon(state.calories.filter(c => c.date === date).sort((a, b) => (a.id < b.id ? -1 : 1))));
export function hash(text) {
  let a = 0xdeadbeef,
    b = 0x41c6ce57;
  for (const ch of text) {
    const k = ch.codePointAt(0);
    a = Math.imul(a ^ k, 2654435761);
    b = Math.imul(b ^ k, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(36) + (a >>> 0).toString(36);
}

// The journal with one applied change put back, or an error that says why it can't be. The journal passed in stays as it was.
function reverted(state, patches) {
  if (!untouched(state, patches)) throw Error('It was changed again since.');
  const next = {...state},
    rows = patches.filter(p => p.list && p.before);
  applyPatches(next, patches, true);
  // The calendar and the weigh-ins hold one record a day, and the day may have been filled since.
  for (const [list, what] of [
    ['schedule', 'session'],
    ['weights', 'weigh-in']
  ])
    for (const {before} of rows.filter(p => p.list === list))
      if (next[list].some(r => r.date === before.date && !rows.some(p => p.list === list && p.id === r.id)))
        throw Error(`${dateLabel(before.date, {weekday: 'short', month: 'short', day: 'numeric'})} has another ${what} now.`);
  if (next.schedule.some(x => !next.routines.some(r => r.id === x.routineId))) throw Error('Its routine was deleted since.');
  // Records it didn't touch can't have become invalid, and checking years of them each time a card is drawn is slow.
  const check = {...next, draft: null};
  for (const k of Object.keys(check))
    if (Array.isArray(check[k]) && !['routines', 'schedule'].includes(k) && !patches.some(p => p.list === k)) check[k] = [];
  validateState(check);
  return next;
}
// Why an applied change can't be undone, or '' when it can.
export function undoProblem(state, patches) {
  try {
    reverted(state, patches);
    return '';
  } catch (error) {
    return error.message;
  }
}
export const canUndo = (state, patches) => !undoProblem(state, patches);
// Puts back applied changes ([{index, patches}]) one by one in the order given. One that can't be undone is left as it is and the rest
// still go back. Returns {done: [index], failed: [{index, message}]}. The caller saves.
export function undoChanges(state, items) {
  const done = [],
    failed = [];
  let trial = {...state};
  for (const {index, patches} of items)
    try {
      trial = reverted(trial, patches);
      done.push(index);
    } catch (error) {
      failed.push({index, message: error.message});
    }
  Object.assign(state, trial);
  return {done, failed};
}
