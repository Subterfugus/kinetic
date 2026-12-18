// Program screens: recommendation, the active program, starting a program workout, swapping and equipment changes.
import {exerciseById, groups, equipmentLabels, exercises} from './data.js';
import {
  rangeText as range,
  programs,
  programFit,
  programById,
  recommend,
  buildProgram,
  nextTarget,
  substitutes,
  lostMuscles,
  compensate,
  adaptItems,
  stalledLifts,
  programWeek,
  deloading,
  recoveryPlan,
  namesOf,
  regionalGaps,
  loadable,
  isCompound,
  available,
  MAJOR,
  repPreference,
  preferredReps,
  defaultReps
} from './programs.js';
import {itemFor, newSet, picker} from './training.js';
import {esc, btn, modal, num, toast, field, select} from './ui.js';
import {assisted} from './records.js';
import {TODAY, uid} from './store.js';
import {openFocus} from './focus.js';
import {holdBack, offerSteps, lastTime, onTraining} from './steps.js';
import {figure, muscleLoad} from './figure.js';

const MAIN_GROUPS = MAJOR;
const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1));
const lower = s => s.toLowerCase();
const loadText = (C, kg) => (Number.isFinite(kg) ? num(C.displayLoad(kg), 2) + ' ' + C.loadUnit() : '');
const equipmentNow = C => C.ui.equipmentToday || C.state.profile.equipment;
const built = (C, id = C.state.program?.templateId) =>
  buildProgram(id, C.state.profile, id === C.state.program?.templateId ? C.state.program.custom : null);
const name = id => exerciseById(id)?.name || id;
// A distinct accessible name for a button repeated on every row ("Preview Upper/Lower"); the visible word starts it.
const named = (html, label) => html.replace('<button ', '<button aria-label="' + esc(label) + '" ');

// The one equipment item that would unlock the most uncovered muscles.
function unlocks(uncovered, equipment) {
  const score = Object.keys(equipmentLabels)
    .filter(x => !equipment.includes(x))
    .map(x => ({
      x,
      n: new Set(
        exercises
          .filter(e => e.category === 'strength' && available(e, [...equipment, x]) && !available(e, equipment))
          .flatMap(e => e.primary.filter(g => uncovered.includes(g)))
      ).size
    }))
    .filter(s => s.n)
    .sort((a, b) => b.n - a.n);
  return score.slice(0, 2).map(s => lower(equipmentLabels[s.x]));
}
function adjustments(C, b) {
  const changes = b.days.flatMap(d => d.changes),
    swaps = [...new Map(changes.filter(c => c.to).map(c => [c.from + c.to, c])).values()],
    dropped = [...new Set(changes.filter(c => !c.to).map(c => c.from))],
    added = b.days.flatMap(d => d.added.map(a => ({...a, day: d.name}))),
    uncovered = [...new Set(b.days.flatMap(d => d.uncovered))].filter(g => MAJOR.includes(g) && !(b.volume[g] >= 4));
  if (!changes.length) return '';
  const fix = uncovered.length ? unlocks(uncovered, C.state.profile.equipment) : [];
  return (
    `<details class="notice adjust"${uncovered.length ? ' open' : ''}><summary>` +
    `<strong>Adjusted for your equipment</strong> · ${swaps.length} swap${swaps.length === 1 ? '' : 's'}${
      added.length ? ', ' + added.length + ' addition' + (added.length === 1 ? '' : 's') : ''
    }${uncovered.length ? ' · some muscles not covered' : ''}</summary><ul class="detail-list">${swaps
      .map(
        c =>
          `<li>${esc(name(c.from))} → <strong>${esc(name(c.to))}</strong>${
            c.tier === 'Closest match' ? '' : ' <span class="meta">· ' + esc(lower(c.tier)) + '</span>'
          }</li>`
      )
      .join('')}${dropped.map(id => `<li>${esc(name(id))}: nothing similar is possible with your equipment</li>`).join('')}${added
      .map(
        a =>
          `<li>${
            a.extended ? a.sets + ' more set' + (a.sets > 1 ? 's' : '') + ' of' : 'Added'
          } <strong>${esc(name(a.exerciseId))}</strong> on ${esc(a.day)} to cover ${esc(lower(namesOf([a.covers])[0]))}</li>`
      )
      .join('')}</ul>${
      uncovered.length
        ? `<p class="warn-text">Not covered: ${esc(lower(list(namesOf(uncovered))))}.${
            fix.length ? ' A ' + esc(fix.join(' or a ')) + ' would fix most of this.' : ''
          }</p>`
        : ''
    }<small>Equipment comes from Settings. Change it there and the program updates itself.</small></details>`
  );
}
// A workout starts at last time's load and offers the step up (steps.js), so a target that differs reads "last → next (suggested)".
const targetLoad = (C, id, t, deload) => {
  if (!Number.isFinite(t?.load)) return '';
  const prev = deload ? null : lastTime(C.state.sessions, id);
  return (assisted(id) ? 'Assistance ' : '') + (Number.isFinite(prev?.load) && Math.abs(prev.load - t.load) > 0.01
    ? loadText(C, prev.load) + ' → ' + loadText(C, t.load) + (t.reason === 'planned' ? '' : ' (suggested)')
    : loadText(C, t.load));
};
const targetFor = (C, slot, deload) =>
  nextTarget(slot, C.state.sessions, {units: C.state.profile.units, deload, recovery: C.state.program?.recovery, planned: C.state.nextLoads});
const itemRow = (C, i, target = null, deload = false) =>
  `<div class="row"><div><strong>${esc(name(i.exerciseId))}</strong>${target?.note ? `<p>${esc(target.note)}</p>` : ''}${
    i.from
      ? `<p class="meta">In place of ${esc(lower(name(i.from)))}</p>`
      : i.covers
        ? `<p class="meta">Added to cover ${esc(lower(namesOf([i.covers])[0]))}</p>`
        : ''
  }</div><span class="mono target">${target ? target.sets : i.sets} × ${range(i.reps)}${
    Number.isFinite(target?.load) ? ' · ' + targetLoad(C, i.exerciseId, target, deload) : ''
  }</span></div>`;
const dayBlock = (C, d) =>
  `<div class="program-day"><div class="program-day-head">` +
  `<h3>${esc(d.name)}</h3>${figure(muscleLoad(d.items), {size: 'tiny'})}</div>${d.items.map(i => itemRow(C, i)).join('')}</div>`;
function volumeBars(b) {
  const [lo, hi] = b.target,
    scale = 24,
    rows = MAIN_GROUPS.map(id => ({id, n: b.volume[id] || 0}));
  return (
    rows
      .map(
        r =>
          `<div class="volume-row"><span>${esc(groups.find(g => g.id === r.id).name)}</span>` +
          `<div class="progress band" style="--lo:${(lo / scale) * 100}%;--hi:${(hi / scale) * 100}%">` +
          `<span style="width:${Math.min(100, (r.n / scale) * 100)}%"></span></div><span class="mono">${num(r.n, 1)}</span></div>`
      )
      .join('') +
    `<p class="meta" style="margin:12px 0 0">Sets per week, counting half a set for muscles that assist. The shaded band is ${lo}–${hi}, a sensible range for your experience level.</p>`
  );
}
const about = () =>
  `<p class="meta">Add reps until every set reaches the top of the range, then add weight. Stop 1–3 reps before you can’t do another, and rest 2–3 minutes on big lifts.</p>`;

const sessionsText = n => n + (n === 1 ? ' session' : ' sessions');
const recoverySummary = r =>
  (r.after ? 'Starts after ' + sessionsText(r.after) + ' and lasts ' + sessionsText(r.sessions) : sessionsText(r.sessions) + ' left') +
  ' · ' + r.sets + '% of sets · ' + r.load + '% of load · ' + r.rir + '+ reps in reserve';
function recoveryDialog(C) {
  const p = C.state.program,
    week = programById(p.templateId).perWeek,
    current = recoveryPlan(p),
    plan = current || {after: 0, sessions: week, sets: 50, load: 100, rir: 3},
    percent = (key, label, options) => select(key, label, plan[key], options.map(n => [n, n + '%']));
  const dialog = modal(
    'Plan a recovery week',
    '<p>Only completed program sessions count. Your open workout stays as it is.</p>' +
      '<div class="form-grid">' +
      field('after', 'Start after (sessions)', plan.after, 'number', 'required min="0" max="1000" step="1"', 'Use 0 to start now.') +
      field('sessions', 'Recovery sessions', plan.sessions, 'number', 'required min="1" max="100" step="1"', 'One program week is ' + sessionsText(week) + '.') +
      '</div>' +
      '<button type="button" class="btn small" data-postpone>Postpone by one week</button>' +
      '<div class="form-grid recovery-dose">' +
      percent('sets', 'Usual sets', [25, 50, 75, 100]) +
      percent('load', 'Usual load', [50, 60, 70, 75, 80, 85, 90, 95, 100]) +
      select('rir', 'Minimum reps in reserve', plan.rir, [2, 3, 4, 5, 6, 7, 8, 9, 10]) + '</div>' +
      '<p class="meta">Sets round up. Loads use the nearest equipment increment. Machine assistance stays the same.</p>' +
      '<p class="notice recovery-summary" role="status"></p>',
    async fd => {
      const program = C.state.program;
      if (program?.templateId !== p.templateId || program.startedAt !== p.startedAt) throw Error('Open the current program to plan recovery.');
      const start = program.completed + Number(fd.get('after'));
      program.deloadUntil = start + Number(fd.get('sessions'));
      program.recovery = {start, sets: Number(fd.get('sets')), load: Number(fd.get('load')), rir: Number(fd.get('rir'))};
      await C.save('Recovery plan saved');
    },
    {submit: 'Save plan', focus: '#modal-title'}
  );
  const form = dialog.querySelector('form'),
    after = form.elements.after,
    update = () => {
      const r = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, Number(v)]));
      form.querySelector('.recovery-summary').textContent = form.checkValidity() ? recoverySummary(r) : 'Check the number of sessions.';
      form.querySelector('[data-postpone]').disabled = !after.validity.valid || r.after + week > Number(after.max);
    };
  form.querySelector('[data-postpone]').onclick = () => {
    after.valueAsNumber += week;
    update();
  };
  form.addEventListener('input', update);
  update();
}

export function programSection(C) {
  const p = C.state.program,
    profile = C.state.profile;
  if (profile.goal === 'mobility' && !p) return '';
  if (!p) {
    const rec = recommend(profile),
      b = built(C, rec.id),
      t = b.template;
    return (
      `<section class="card program"><div class="card-head"><div><div class="eyebrow">Recommended program</div><h2>${esc(t.name)}</h2></div>${btn(
        'Start this program',
        'program-start:' + t.id,
        'primary'
      )}</div>` +
      `<p>${esc(t.summary)} ${esc(rec.reason)}</p>${adjustments(C, b)}<div class="program-days">${b.days.map(d => dayBlock(C, d)).join('')}</div>` +
      `<details class="fine"><summary>Other programs</summary>` +
      `<div>${programs
        .filter(x => x.id !== t.id)
        .map(
          x =>
            `<div class="row"><div><strong>${esc(x.name)}</strong><p>${esc(x.level)} · ${esc(x.summary)}</p></div><div class="row-actions">${named(
              btn('Preview', 'program-preview:' + x.id, 'small'),
              'Preview ' + x.name
            )}</div></div>`
        )
        .join('')}</div></details>${about(C)}</section>`
    );
  }
  const b = built(C),
    t = b.template,
    d = b.days[p.next],
    deload = deloading(p),
    recovery = recoveryPlan(p),
    week = programWeek(p),
    inWeek = p.completed % t.perWeek,
    stuck = recovery ? [] : stalledLifts(b, C.state.sessions),
    gaps = regionalGaps(b.days.flatMap(x => x.items));
  return (
    `<section class="card program"><div class="card-head"><div><div class="eyebrow">Your program</div><h2>${esc(t.name)}</h2>` +
    `<p class="meta" style="margin:5px 0 0">Week ${week} · session ${inWeek + 1} of ${t.perWeek}${deload ? ' · <span class="badge">Recovery week</span>' : ''}</p></div>${
      C.state.draft ? btn('Continue workout', 'go-training', 'primary') : btn('Start ' + d.name, 'program-workout', 'primary', 'plus')
    }</div>${
      stuck.length >= 2
        ? `<div class="notice warning"><strong>Progress has stalled</strong>` +
          `<p>${esc(list(stuck.slice(0, 3).map(name)))} ${stuck.length > 1 ? 'have' : 'has'} not improved in three sessions. Try a lighter week: the same weights, half the sets.</p>${btn('Start a recovery week', 'program-deload', 'small')}</div>`
        : ''
    }${recovery ? `<div class="notice recovery-summary"><strong>${deload ? 'Recovery in progress' : 'Recovery scheduled'}</strong><p>${recoverySummary(recovery)}</p></div>` : ''}<h3 class="subsection">Next: ${esc(d.name)}</h3>${d.items
      .map(i => itemRow(C, i, targetFor(C, i, deload), deload))
      .join('')}<div class="button-group" style="margin-top:16px">${btn('Skip this session', 'program-skip', 'small')}${btn(
      deload ? 'End recovery week' : recovery ? 'Cancel recovery' : 'Recovery week',
      'program-deload',
      'small'
    ).replace(
      '<button ',
      '<button aria-pressed="' + deload + '" '
    )}${btn(recovery ? 'Edit recovery plan' : 'Recovery options', 'program-recovery-options', 'small', 'plan')}${btn('Change program', 'program-change', 'small')}${btn('End program', 'program-end', 'small danger')}</div>${adjustments(C, b)}${
      gaps.length
        ? `<div class="notice"><strong>Worth knowing</strong><ul class="detail-list">${gaps.map(g => `<li>${esc(g)}</li>`).join('')}</ul></div>`
        : ''
    }<details class="fine">` +
    `<summary>Weekly sets per muscle</summary><div>${volumeBars(b)}</div></details><details class="fine">` +
    `<summary>All sessions</summary>` +
    `<div class="program-days">${b.days.map(x => dayBlock(C, x)).join('')}</div></details>${about(C)}</section>`
  );
}
// One line on Today and Training while no program is running: which one fits, with its sessions one tap away.
export function programPrompt(C) {
  const s = C.state;
  if (s.program || s.draft || s.profile.goal === 'mobility') return '';
  const rec = recommend(s.profile),
    t = programById(rec.id);
  return `<section class="card program-prompt"><div class="card-head"><div><div class="eyebrow">Recommended program</div><h2>${esc(t.name)}</h2></div>${named(
    btn('Preview', 'program-preview:' + t.id),
    'Preview ' + t.name
  )}</div><p>${esc(rec.reason)}</p></section>`;
}
// The program's next session, for the next-workout card (workouts.js).
export function programNext(C) {
  const p = C.state.program;
  if (!p || C.state.draft) return null;
  const d = built(C).days[p.next],
    deload = deloading(p);
  return {
    label: 'Week ' + programWeek(p) + (deload ? ' · recovery week' : ''),
    name: d.name,
    action: 'program-workout',
    items: d.items.map(i => {
      const t = targetFor(C, i, deload);
      return {
        exerciseId: i.exerciseId,
        sets: t.sets,
        text: t.sets + ' × ' + range(i.reps) + (Number.isFinite(t.load) ? ' · ' + targetLoad(C, i.exerciseId, t, deload) : '')
      };
    })
  };
}
export function itemFromSlot(C, s, deload = !!C.state.draft?.program?.deload) {
  // A replacement inherits the current number of working sets. Recovery has already reduced them once.
  const t = targetFor(C, s, deload),
    item = itemFor(s.exerciseId, s.ref ? s.sets : t.sets, t.reps);
  item.sets.forEach(x => {
    x.load = t.load;
  });
  return Object.assign(item, {
    range: t.range,
    targetLoad: t.load,
    targetRir: t.rir,
    rest: s.rest,
    ...(s.covers && {covers: s.covers}),
    why: s.covers ? 'Added to cover ' + lower(namesOf([s.covers])[0]) + '.' : t.note
  });
}
async function startProgramWorkout(C) {
  if (C.state.draft) {
    location.hash = 'training';
    toast('Your unfinished workout is ready');
    return;
  }
  const p = C.state.program,
    d = built(C).days[p.next],
    deload = deloading(p);
  C.state.draft = {
    id: uid(),
    name: d.name + (deload ? ' · recovery' : ''),
    date: TODAY(),
    startedAt: Date.now(),
    exercises: d.items.map(s => (deload ? itemFromSlot(C, s, true) : holdBack(C, itemFromSlot(C, s, false)))),
    notes: '',
    restSeconds: 150,
    program: {templateId: p.templateId, day: p.next, week: programWeek(p), deload}
  };
  C.ui.equipmentToday = null;
  await C.save('');
  onTraining(() => {
    if (C.prefs.focusAuto) openFocus(C);
    offerSteps(C);
  });
}
// Warm-up sets aren't working sets: they don't carry over to a swapped exercise or count toward compensation.
const workCount = item => Math.max(1, item.sets.filter(s => !s.warmup).length);
// Adds working sets until the exercise has n, copying the last working set (not a warm-up). Returns how many were added.
const extendTo = (item, n) => {
  const extra = n - workCount(item),
    last = item.sets.filter(s => !s.warmup).at(-1) || item.sets.at(-1);
  for (let i = 0; i < extra; i++) item.sets.push({...newSet(last?.reps || 0, last?.load ?? null)});
  return Math.max(0, extra);
};
const slotOf = item => {
  const e = exerciseById(item.exerciseId),
    compound = isCompound(e);
  return {
    exerciseId: item.exerciseId,
    sets: workCount(item),
    reps: item.range || [item.targetReps || 10, item.targetReps || 10],
    rir: item.targetRir ?? (compound ? 2 : 1),
    rest: item.rest || (compound ? 150 : 90),
    main: false
  };
};
// Where every exercise rests for the workout's own time (nobody gave one its own, or the person just set it), an added one does too.
const ownRest = C => C.state.draft.exercises.some(e => e.rest);
const itemLike = (C, slot, own) => {
  const item = itemFromSlot(C, slot);
  if (!own) delete item.rest;
  return item;
};
// Apply the result of compensate() to the unfinished workout.
function applyCompensation(C, pseudo) {
  const notes = [],
    own = ownRest(C);
  for (const x of pseudo) {
    if (x.ref) {
      const extra = extendTo(x.ref, x.sets);
      if (extra > 0) {
        notes.push(extra + ' more set' + (extra > 1 ? 's' : '') + ' of ' + name(x.exerciseId));
      }
    } else {
      C.state.draft.exercises.push(itemLike(C, x, own));
      notes.push(x.sets + ' sets of ' + name(x.exerciseId));
    }
  }
  return notes;
}
async function swap(C, item, toId) {
  // Sets already done stay logged under the original exercise; only the remaining sets move to the replacement.
  if (item.sets.some(x => x.done)) {
    const rest = item.sets.filter(x => !x.done);
    if (!rest.length) throw Error('Every set of this exercise is already done.');
    const copy = {...item, id: uid(), sets: rest, notes: '', superset: item.superset || ''};
    item.sets = item.sets.filter(x => x.done);
    C.state.draft.exercises.splice(C.state.draft.exercises.indexOf(item) + 1, 0, copy);
    item = copy;
  }
  const d = C.state.draft,
    fromId = item.exerciseId,
    sets = workCount(item),
    lost = lostMuscles(fromId, toId, sets),
    s = slotOf(item),
    to = exerciseById(toId);
  if (to.tracking !== 'reps-load') {
    const fresh = itemFor(toId, sets);
    Object.assign(item, {
      exerciseId: toId,
      sets: fresh.sets,
      targetReps: 0,
      targetDuration: fresh.targetDuration,
      range: null,
      targetLoad: null,
      why: ''
    });
  } else {
    const pref = repPreference(C.state.profile, toId),
      carried = item.range ? (loadable(to) ? s.reps : [s.reps[0], Math.max(s.reps[1], 20)]) : s.reps,
      reps =
        pref !== 'balanced'
          ? preferredReps(to, carried, pref)
          : item.range && repPreference(C.state.profile, fromId) !== 'balanced'
            ? defaultReps(to)
            : carried,
      fresh = itemFromSlot(C, {...s, exerciseId: toId, reps, ref: item});
    Object.assign(item, {
      exerciseId: toId,
      sets: fresh.sets,
      targetReps: fresh.targetReps,
      targetDuration: null,
      why: fresh.why,
      targetLoad: fresh.targetLoad,
      range: item.range ? fresh.range : null
    });
  }
  const pseudo = d.exercises.map(e => ({exerciseId: e.exerciseId, sets: workCount(e), ref: e, main: false})),
    {uncovered} = compensate(lost, pseudo, equipmentNow(C), C.state.profile),
    notes = applyCompensation(C, pseudo);
  await C.save(
    notes.length
      ? 'Swapped. Added ' + list(notes) + ' so the same muscles are trained.'
      : uncovered.length
        ? 'Swapped. ' + list(namesOf(uncovered)) + ' will get less work today.'
        : ''
  );
}
const TIER_HELP = {
  'Closest match': 'same muscles, same kind of movement',
  'Similar movement': 'same kind of movement, slightly different muscle focus',
  'Same muscle, different movement': 'works the same main muscle in a different way'
};
function swapDialog(C, itemId) {
  const item = C.state.draft.exercises.find(e => e.id === itemId),
    e = exerciseById(item.exerciseId),
    equipment = equipmentNow(C),
    options = substitutes(e, equipment, {exclude: C.state.draft.exercises.map(x => x.exerciseId)}).slice(0, 8);
  const d = modal(
    'Swap ' + e.name,
    `${
      options.length
        ? options
            .map(
              o =>
                `<div class="row"><div><strong>${esc(o.exercise.name)}</strong><p>${esc(o.tier)}: ${esc(TIER_HELP[o.tier] || '')} · ${o.exercise.equipment
                  .map(x => equipmentLabels[x])
                  .join(', ')}</p>${
                  o.lost.length
                    ? `<p class="meta">Less work for ${esc(lower(list(namesOf(o.lost))))}; sets are added elsewhere to make up for it.</p>`
                    : ''
                }${
                  o.regional ? `<p class="meta">Trains a different part of the muscle.</p>` : ''
                }</div><button type="button" class="btn small primary" data-swap="${o.exercise.id}" aria-label="Use ${esc(o.exercise.name)}">Use</button></div>`
            )
            .join('')
        : '<p class="note-box">Nothing similar is possible with your equipment.</p>'
    }<div class="button-group" style="margin-top:16px"><button type="button" class="btn small" data-browse>Browse all exercises</button></div>`,
    () => {}
  );
  d.querySelector('.modal-footer').remove();
  // Looked up on each click: a failed save replaces the journal (and its draft) with the last good copy.
  const current = () => {
    const x = C.state.draft?.exercises.find(e => e.id === itemId);
    if (!x) throw Error('That exercise is no longer in the workout.');
    return x;
  };
  d.querySelectorAll('[data-swap]').forEach(
    b =>
      (b.onclick = async () => {
        try {
          await swap(C, current(), b.dataset.swap);
          d.close();
        } catch (err) {
          toast(err.message);
        }
      })
  );
  d.querySelector('[data-browse]').onclick = () =>
    picker(
      C,
      async id => {
        try {
          await swap(C, current(), id);
        } catch (err) {
          toast(err.message);
        }
      },
      exercises.filter(x => x.category === e.category && x.id !== e.id)
    );
}
// Build on a private copy so previewing and backing out never add sets to the live workout.
export function equipmentProposal(C, equipment) {
  const source = structuredClone(C.state.draft.exercises),
    pending = source.filter(e => !e.sets.some(s => s.done)),
    slots = pending.filter(e => exerciseById(e.exerciseId).tracking === 'reps-load').map(e => ({...slotOf(e), ref: e})),
    result = adaptItems(slots, equipment, C.state.profile),
    replacements = new Map(result.items.filter(i => i.ref).map(i => [i.ref, i])),
    own = ownRest(C),
    exercises = [],
    changes = [];
  for (const item of source) {
    const ex = exerciseById(item.exerciseId),
      slot = replacements.get(item);
    if (item.sets.some(s => s.done) || (ex.tracking !== 'reps-load' && available(ex, equipment))) {
      exercises.push(item);
    } else if (!slot) {
      changes.push({before: item});
    } else if (item.exerciseId === slot.exerciseId) {
      const before = structuredClone(item);
      if (extendTo(item, slot.sets)) changes.push({before, after: item});
      exercises.push(item);
    } else {
      const fresh = itemLike(C, slot, own);
      if (!item.range) fresh.range = null;
      fresh.notes = item.notes;
      fresh.superset = item.superset;
      if (item.rest == null) delete fresh.rest;
      else fresh.rest = item.rest;
      exercises.push(fresh);
      changes.push({before: item, after: fresh});
    }
  }
  for (const slot of result.items.filter(i => !i.ref)) {
    const fresh = itemLike(C, slot, own);
    exercises.push(fresh);
    changes.push({after: fresh});
  }
  return {exercises, changes, uncovered: result.uncovered};
}
function doseLine(C, item) {
  const work = item.sets.filter(s => !s.warmup),
    weights = [...new Set(work.map(s => s.load).filter(Number.isFinite))],
    target = item.range ? range(item.range) + ' reps' : item.targetDuration ? item.targetDuration + ' s' : item.targetReps + ' reps';
  return [
    work.length + ' × ' + target,
    weights.length ? weights.map(kg => loadText(C, kg)).join(', ') + (assisted(item.exerciseId) ? ' assistance' : '') : '',
    Number.isInteger(item.targetRir) ? item.targetRir + ' RIR' : '',
    Number.isFinite(item.rest) ? item.rest + ' s rest' : ''
  ].filter(Boolean).join(' · ');
}
function previewEquipment(C, equipment) {
  const d = C.state.draft,
    beforeJson = JSON.stringify(d.exercises),
    {exercises, changes, uncovered} = equipmentProposal(C, equipment);
  if (!changes.length) {
    C.ui.equipmentToday = equipment;
    toast('Nothing needed changing');
    return;
  }
  const row = (label, item) => item
    ? `<div><small>${label}</small><div><strong>${esc(name(item.exerciseId))}</strong><p>${esc(doseLine(C, item))}</p></div></div>`
    : '',
    html = changes.map(({before, after}) => {
      const losesEdits = before && before.exerciseId !== after?.exerciseId && before.sets.some(s => s.edited || s.warmup);
      return '<section class="equipment-change">' +
        row(after ? 'Before' : 'Remove', before) + row(before ? 'After' : 'Add', after) +
        (losesEdits ? '<p class="warn-text">Warm-ups and unticked entries for this exercise will be removed.</p>' : '') +
        (after?.covers ? '<p>Added for ' + esc(lower(namesOf([after.covers])[0])) + '.</p>' : '') + '</section>';
    }).join('');
  const dialog = modal(
    'Preview workout changes',
    '<p>Only exercises you haven’t started can change. Swaps keep your notes and superset labels.</p>' +
      html +
      (uncovered.length ? `<p class="warn-text">Less work today for ${esc(lower(list(namesOf(uncovered))))}.</p>` : ''),
    async () => {
      const now = C.state.draft;
      if (now?.id !== d.id || JSON.stringify(now.exercises) !== beforeJson) throw Error('The workout has changed. Preview it again.');
      now.exercises = exercises;
      try {
        await C.save('Workout adjusted');
        C.ui.equipmentToday = equipment;
      } catch (error) {
        if (C.state.draft === now) now.exercises = JSON.parse(beforeJson);
        throw error;
      }
    },
    {submit: 'Apply changes', focus: '#modal-title'}
  );
  const back = dialog.querySelector('.modal-footer [data-close]');
  back.textContent = 'Go back';
  back.onclick = () => equipmentDialog(C, equipment);
}
function equipmentDialog(C, now = equipmentNow(C)) {
  const owned = C.state.profile.equipment.filter(x => x !== 'bodyweight');
  if (!owned.length) throw Error('Your equipment list only has bodyweight. Add equipment in Settings first.');
  modal(
    'Equipment today',
    `<p>Untick anything you can’t use today. Review any changes before applying them to your workout.</p><div class="form-grid check-grid">${owned
      .map(
        x =>
          `<label class="check"><input type="checkbox" name="eq" value="${x}" ${now.includes(x) ? 'checked' : ''}>${esc(equipmentLabels[x])}</label>`
      )
      .join('')}</div>`,
    fd => previewEquipment(C, ['bodyweight', ...fd.getAll('eq')]),
    {submit: 'Preview changes', focus: 'input[name="eq"]'}
  );
}
let deloadSaving = false;
export async function programAction(a, id, C) {
  const s = C.state;
  if (a === 'program-start') {
    /* C.state is read when the save runs: a failed save replaces it, and a retry must change the live journal. The dialog closes only once saved, so a failure shows. */ const begin =
      async () => {
        const replacing = !!C.state.program;
        C.state.program = {templateId: id, startedAt: TODAY(), next: 0, completed: 0, deloadUntil: null};
        await C.save('', replacing ? {point: 'program'} : undefined);
        document.querySelector('#modal').close();
      };
    if (!programById(id)) return true;
    if (s.program) C.confirm('Switch to ' + programById(id).name + '?', 'Your week count starts again. Workout history is kept.', begin);
    else await begin();
    return true;
  }
  if (a === 'program-preview') {
    const b = built(C, id),
      rec = recommend(s.profile),
      d = modal(
        b.template.name,
        `<p>${esc(b.template.summary)} ${esc(
          rec.id === id ? rec.reason : programFit(b.template, s.profile.days)
        )}</p>${adjustments(C, b)}<div class="program-days">${b.days.map(x => dayBlock(C, x)).join('')}</div>` +
          `<details class="fine"><summary>Weekly sets per muscle</summary><div>${volumeBars(b)}</div></details>`,
        () => {}
      );
    d.querySelector('.modal-footer').innerHTML =
      `<button type="button" class="btn" data-close>Close</button>${btn('Start this program', 'program-start:' + id, 'primary')}`;
    d.querySelector('.modal-footer [data-close]').onclick = () => d.close();
    return true;
  }
  if (a === 'program-change') {
    const d = modal(
      'Change program',
      programs
        .map(
          x =>
            `<div class="row"><div><strong>${esc(x.name)}</strong>${
              x.id === recommend(s.profile).id ? ' <span class="badge">Recommended</span>' : ''
            }<p>${esc(x.level)} · ${esc(x.summary)}</p></div><div class="row-actions">${named(
              btn('Preview', 'program-preview:' + x.id, 'small'),
              'Preview ' + x.name
            )}</div></div>`
        )
        .join(''),
      () => {}
    );
    d.querySelector('.modal-footer').remove();
    return true;
  }
  if (!s.program && a.startsWith('program-')) return true;
  if (a === 'program-workout') {
    await startProgramWorkout(C);
    return true;
  }
  if (a === 'program-skip') {
    const days = built(C).days,
      next = (s.program.next + 1) % days.length;
    C.confirm(
      'Skip ' + days[s.program.next].name + '?',
      'Your program moves on to ' + days[next].name + '. Nothing is saved to your history for the skipped session.',
      async () => {
        if (!C.state.program) return;
        C.state.program.next = next;
        await C.save('');
      }
    );
    return true;
  }
  if (a === 'program-recovery-options') {
    recoveryDialog(C);
    return true;
  }
  if (a === 'program-deload') {
    /* One toggle per press: a second click while saving would undo the first. */ if (deloadSaving) return true;
    deloadSaving = true;
    try {
      const on = recoveryPlan(s.program);
      delete s.program.recovery;
      s.program.deloadUntil = on ? null : s.program.completed + programById(s.program.templateId).perWeek;
      await C.save('');
    } finally {
      deloadSaving = false;
    }
    return true;
  }
  if (a === 'program-end') {
    C.confirm('End this program?', 'Workout history is kept. You can start a program again at any time.', async () => {
      C.state.program = null;
      await C.save('', {point: 'program'});
    });
    return true;
  }
  if (a === 'swap-exercise') {
    swapDialog(C, id);
    return true;
  }
  if (a === 'equipment-today') {
    if (!s.draft) return true;
    equipmentDialog(C);
    return true;
  }
  return false;
}
