import {groups, groupForMuscle, groupById, exercises, exerciseById, equipmentLabels, searchExercises} from './data.js';
import {muscleStats, dayNumber} from './science.js';
import {figure, exerciseLoad} from './figure.js';
import {esc, btn, empty, select, dateLabel, modal, num} from './ui.js';
import {TODAY} from './store.js';
import {substitutes, REP_PREFS, repPreference, preferredReps, defaultReps} from './programs.js';
export function exercisesView(C) {
  const f = C.ui.exerciseFilters || {},
    list = filterExercises(f);
  return (
    `<div class="page-head"><div><h1>Exercises</h1></div>${btn('Explore the atlas', 'go-anatomy')}</div><div class="filterbar">` +
    `<input class="search" type="search" name="exercise-query" placeholder="Search name, muscle or equipment" value="${esc(f.query || '')}" aria-label="Search exercises" autocomplete="off" enterkeyhint="search">${filterSelect(
      'muscle',
      'All muscle groups',
      groups.map(g => [g.id, g.name]),
      f.muscle
    )}${filterSelect('equipment', 'All equipment', Object.entries(equipmentLabels), f.equipment)}${filterSelect(
      'pattern',
      'All patterns',
      [...new Set(exercises.map(e => e.pattern))].map(p => [p, p.replaceAll('-', ' ')]),
      f.pattern
    )}${filterSelect(
      'difficulty',
      'All levels',
      ['beginner', 'intermediate', 'advanced'].map(s => [s, s]),
      f.difficulty
    )}${filterSelect(
      'objective',
      'All objectives',
      [
        ['strength', 'Strength'],
        ['hypertrophy', 'Muscle growth'],
        ['endurance', 'Endurance'],
        ['mobility', 'Mobility'],
        ['general', 'General fitness']
      ],
      f.objective
    )}</div><div id="exercise-results">${exerciseResults(list)}</div>`
  );
}
function filterSelect(key, label, options, value) {
  return `<select data-exercise-filter="${key}" aria-label="${label}"><option value="">${label}</option>${options
    .map(([id, n]) => `<option value="${id}" ${value === id ? 'selected' : ''}>${esc(n)}</option>`)
    .join('')}</select>`;
}
function filterExercises(f) {
  return searchExercises(exercises, f.query).filter(
    e =>
      (!f.muscle || e.primary.includes(f.muscle) || e.secondary.includes(f.muscle)) &&
      (!f.equipment || e.equipment.includes(f.equipment)) &&
      (!f.pattern || e.pattern === f.pattern) &&
      (!f.difficulty || e.difficulty === f.difficulty) &&
      (!f.objective || e.objectives.includes(f.objective))
  );
}
const exerciseResults = list =>
  `<p class="count">${list.length} ${list.length === 1 ? 'exercise' : 'exercises'}</p>${
    list.length
      ? `<div class="exercise-grid">${list
          .map(
            e =>
              `<button class="exercise-card" data-action="exercise:${e.id}">` +
              `<div class="type">${e.pattern.replaceAll('-', ' ')} · ${e.difficulty}</div><h2>${esc(e.name)}</h2>` +
              `<div class="pills">${e.primary
                .map(g => `<span class="pill">${groupById(g)?.name}</span>`)
                .join('')}</div><div class="meta">${e.equipment.map(id => equipmentLabels[id]).join(' · ')}</div></button>`
          )
          .join('')}</div>`
      : empty('No matching exercises', 'Try fewer filters or a broader search.')
  }`;
function exerciseDialog(C, id) {
  const e = exerciseById(id);
  if (!e) return;
  const alts = substitutes(e, C.state.profile.equipment).slice(0, 6);
  const d = modal(
    e.name,
    `<div class="pills">${[
      e.pattern.replaceAll('-', ' '),
      e.difficulty,
      e.unilateral ? 'Unilateral · log both sides' : 'Bilateral / whole movement'
    ]
      .map(x => `<span class="pill secondary">${x}</span>`)
      .join('')}</div><div class="subsection"><h3>Muscle involvement</h3>${figure(exerciseLoad(e), {
      size: 'small',
      unit: 'role',
      caption: 'Dark: main muscles. Light: muscles that assist.'
    })}${[
      ['Main', e.primary],
      ['Assisting', e.secondary],
      ['Stabilizers', e.stabilizers]
    ]
      .map(([label, ids]) => `<p class="note-box"><strong>${label}:</strong> ${ids.map(g => groupById(g)?.name).join(', ') || 'None'}</p>`)
      .join('')}</div>${repPrefSection(C, e)}<h3>Setup & execution</h3>` +
      `<ol class="detail-list">${e.instructions.map(i => `<li>${esc(i)}</li>`).join('')}</ol><h3>Common errors</h3>` +
      `<ul class="detail-list">${e.errors.map(i => `<li>${esc(i)}</li>`).join('')}</ul><h3>Safety & range</h3>` +
      `<p class="note-box">${esc(e.safety)} ${esc(e.rom)}</p><h3>Substitutes</h3>` +
      `<p class="meta">Ranked by how closely they match, using only your equipment.</p>${
        alts.length
          ? alts
              .map(
                a =>
                  `<div class="row"><div><strong>${esc(a.exercise.name)}</strong><p>${esc(
                    [
                      alts.every(x => x.tier === alts[0].tier) ? '' : a.tier,
                      a.exercise.equipment.map(k => equipmentLabels[k] || k).join(', ')
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  )}</p></div>${btn('View', 'exercise:' + a.exercise.id, 'small', '', 'View ' + a.exercise.name)}</div>`
              )
              .join('')
          : empty('No substitute', 'Nothing similar is possible with your equipment.')
      }<div class="button-group subsection">${btn('View muscles', 'atlas-exercise:' + id)}${btn(
        'Add to workout',
        'add-exercise-workout:' + id,
        'primary'
      )}</div>${(b => (b ? `<div class="button-group">${b}</div>` : ''))(
        C.askCoach?.(
          `Help me with ${e.name}: how is my progress on it, what technique cues matter most, and which substitutes suit my equipment?`,
          'Ask the coach about this exercise'
        )
      )}${e.sourceIds.length ? `<p class="meta">Sources: ${C.sourceLinks(e.sourceIds)}</p>` : ''}`,
    () => {}
  );
  d.querySelector('.modal-footer').remove();
  d.querySelector('[name=repPref]')?.addEventListener('change', async ev => {
    const v = ev.target.value,
      p = C.state.profile,
      old = p.repPrefs || {},
      next = {...old};
    if (v) next[e.id] = v;
    else delete next[e.id];
    p.repPrefs = next;
    try {
      await C.save('');
    } catch {
      p.repPrefs = old;
      ev.target.value = old[e.id] || '';
      return;
    }
    const r = d.querySelector('[data-rep-range]');
    if (r) r.textContent = repRangeText(C, e);
  });
}
// Rep range for one exercise. Only loaded or bodyweight rep exercises have one.
const repRangeText = (C, e) => {
  const pref = repPreference(C.state.profile, e.id),
    r = preferredReps(e, defaultReps(e), pref);
  return (
    'Typical target: ' +
    (r[0] === r[1] ? r[0] : r[0] + '–' + r[1]) +
    ' reps per set' +
    (pref === 'lower' ? ', with a little more rest.' : '.') +
    (pref === 'lower' && !e.equipment.some(x => ['barbell', 'dumbbell', 'kettlebell', 'cable', 'machine'].includes(x))
      ? ' Use a harder version or add weight to stay in this range.'
      : '')
  );
};
function repPrefSection(C, e) {
  if (e.category !== 'strength' || e.tracking !== 'reps-load') return '';
  const p = C.state.profile,
    general = REP_PREFS.find(x => x[0] === (p.repPreference || 'balanced'))[1].split(' · ')[0],
    own = p.repPrefs?.[e.id] || '';
  return `<div class="subsection"><h3>Your rep range</h3>${select('repPref', 'Rep range for this exercise', own, [
    ['', 'Use my general setting · ' + general],
    ...REP_PREFS
  ])}<p class="meta" data-rep-range>${esc(repRangeText(C, e))}</p></div>`;
}
export function anatomyView(C) {
  const view = C.ui.atlasView === 'back' ? 'back' : 'front',
    overlay = C.ui.atlasOverlay || 'identify',
    exercise = C.ui.atlasExercise || 'bench-press',
    selected = C.ui.atlasMuscle || 'pectoralis-major',
    all = allMuscles(C);
  return (
    `<div class="page-head"><div><h1>Muscle atlas</h1></div></div><div class="anatomy-layout"><div>` +
    `<div class="card" style="padding:18px;margin-bottom:16px">` +
    `<div class="tabs" role="group" aria-label="Anatomical view" style="margin-bottom:16px">${[
      ['front', 'Front'],
      ['back', 'Back']
    ]
      .map(
        ([id, label]) =>
          `<button aria-pressed="${view === id}" class="${view === id ? 'active' : ''}" data-action="atlas-view:${id}">${label}</button>`
      )
      .join('')}</div><div class="form-grid">${select('atlas-overlay', 'Overlay', overlay, [
      ['identify', 'Identify muscles'],
      ['exercise', 'Exercise involvement'],
      ['volume', 'Sets · 7 days'],
      ['recent', 'Recent activity · 28 days'],
      ['frequency', 'Training days · 7 days'],
      ['recovery', 'Time since training']
    ])}${
      overlay === 'exercise'
        ? select(
            'atlas-exercise',
            'Exercise',
            exercise,
            exercises.map(e => [e.id, e.name])
          )
        : select(
            'atlas-muscle',
            'Select a muscle',
            selected,
            all.map(m => [m.id, m.name])
          )
    }</div></div>` +
    `<div class="anatomy-stage" id="anatomy-stage" tabindex="0" role="group" aria-label="Muscle figure" aria-describedby="anatomy-keys">` +
    `<div class="anatomy-model" id="anatomy-model"></div><div class="anatomy-caption">` +
    `<span class="touch-hint">Tap a muscle · pinch to zoom</span>` +
    `<span class="mouse-hint" id="anatomy-keys">Drag or use the arrow keys to move, + and − to zoom, 0 to reset</span></div>` +
    `<div class="anatomy-tools"><button type="button" class="btn small" data-action="atlas-zoom:-.2" aria-label="Zoom out">−</button>` +
    `<button type="button" class="btn small" data-action="atlas-zoom:.2" aria-label="Zoom in">+</button>${btn('Reset', 'atlas-reset', 'small')}</div></div>${(l =>
      l ? `<div class="legend">${l}</div>` : '')(legend(C, overlay))}</div>` +
    `<section class="card" id="muscle-panel"><div class="muscle-head">` +
    `<div id="muscle-name" aria-live="polite">${muscleName(C, selected)}</div><div class="muscle-steps">` +
    `<button type="button" class="btn small" data-action="atlas-step:-1" aria-label="Previous muscle">‹ Previous</button>` +
    `<button type="button" class="btn small" data-action="atlas-step:1" aria-label="Next muscle">Next ›</button></div></div>` +
    `<div id="muscle-detail">${muscleDetail(C, selected)}</div></section></div>`
  );
}
function allMuscles(C) {
  return [
    ...new Map(
      Object.values(C.anatomyMap.views)
        .flatMap(v => v.muscles)
        .map(m => [m.muscleId, {id: m.muscleId, name: m.name}])
    ).values()
  ].sort((a, b) => a.name.localeCompare(b.name));
}
// The selected muscle is named once, at the top of its card, which sits right under the figure on a phone. Previous and Next step
// to the neighbouring muscle (easier than tapping a thin one); they sit outside the part that is redrawn, so they keep the focus.
function muscleName(C, id) {
  const m = allMuscles(C).find(m => m.id === id),
    g = groupForMuscle(id);
  return `<h2>${esc(m?.name || id)}</h2><p class="meta">${g ? esc(g.name + '. ' + g.action) : 'Not counted in your sets.'}</p>`;
}
function muscleDetail(C, id) {
  const g = groupForMuscle(id);
  if (!g) return '';
  const week = muscleStats(C.state.sessions, exercises, groups, TODAY(), 7)[g.id],
    all = muscleStats(C.state.sessions, exercises, groups, TODAY(), 3650)[g.id],
    main = e => e.primary.includes(g.id);
  const row = (label, value) => '<div class="row"><span>' + label + '</span><strong>' + value + '</strong></div>',
    n = (v, one) => num(v, 1) + ' ' + one + (v === 1 ? '' : 's');
  const recent = all.history.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  return (
    row('Last 7 days', n(week.sets, 'set') + ' on ' + n(week.frequency, 'day')) +
    row('Last trained', all.last ? dateLabel(all.last) : 'Never') +
    '<h3 class="subsection">Exercises</h3>' +
    exercises
      .filter(e => main(e) || e.secondary.includes(g.id))
      .slice(0, 8)
      .map(
        e =>
          '<div class="row"><div><strong>' +
          esc(e.name) +
          '</strong><p>' +
          (main(e) ? 'Main muscle' : 'Assists') +
          ' · ' +
          e.equipment.map(x => equipmentLabels[x]).join(', ') +
          '</p></div>' +
          btn('View', 'exercise:' + e.id, 'small', '', 'View ' + e.name) +
          '</div>'
      )
      .join('') +
    (recent.length
      ? '<h3 class="subsection">Recent sets</h3>' +
        recent
          .map(
            x =>
              '<div class="row"><div><strong>' +
              esc(exerciseById(x.exerciseId)?.name) +
              '</strong><p>' +
              dateLabel(x.date) +
              ' · ' +
              n(x.role === 'primary' ? x.sets : x.sets / 2, 'set') +
              (x.role === 'primary' ? '' : ' (assisting in ' + x.sets + ')') +
              '</p></div>' +
              btn(
                'Session',
                'session:' + x.sessionId,
                'small',
                '',
                'Session: ' + (exerciseById(x.exerciseId)?.name || 'workout') + ', ' + dateLabel(x.date)
              ) +
              '</div>'
          )
          .join('')
      : '')
  );
}
export async function mountAtlas(C) {
  if ((location.hash.slice(1) || 'overview') !== 'anatomy') return;
  const model = document.querySelector('#anatomy-model'),
    view = C.svg[C.ui.atlasView] ? C.ui.atlasView : 'front';
  {
    model.innerHTML = C.svg[view];
    const svg = model.querySelector('svg');
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', view + ' superficial musculature');
    for (const m of C.anatomyMap.views[view].muscles) {
      const node = svg.querySelector('#' + m.pathId);
      if (!node) continue;
      node.dataset.muscle = m.muscleId;
      node.setAttribute('tabindex', '0');
      node.setAttribute('role', 'button');
      node.setAttribute('aria-label', m.name + ' · ' + m.side);
      node.style.fill = colorFor(C, m.muscleId);
    }
    addHitAreas(svg);
  }
  for (const el of model.querySelectorAll('[data-hit]'))
    el.addEventListener('click', () => {
      if (C.ui.dragged) return;
      selectMuscle(C, el.dataset.hit, true);
    });
  for (const el of model.querySelectorAll('[data-muscle]')) {
    el.addEventListener('click', () => {
      if (C.ui.dragged) return;
      selectMuscle(C, el.dataset.muscle, true);
    });
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectMuscle(C, el.dataset.muscle);
      }
    });
  }
  const stage = document.querySelector('#anatomy-stage'),
    pts = new Map();
  let pinch = null,
    lastTap = 0;
  const spot = e => {
      const r = stage.getBoundingClientRect();
      return {x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2};
    },
    gesture = () => {
      const [a, b] = [...pts.values()];
      return {d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2};
    };
  // One finger drags; two fingers pinch to zoom around the point between them; a double tap zooms in (or back out); ctrl + wheel (trackpad pinch) zooms on desktop.
  stage.onpointerdown = e => {
    if (e.target.closest('.anatomy-tools')) return;
    pts.set(e.pointerId, spot(e));
    if (pts.size === 1) {
      C.ui.dragged = false;
      const now = Date.now();
      if (e.pointerType === 'touch' && now - lastTap < 300) {
        lastTap = 0;
        const p = spot(e);
        zoomAt(C, (C.ui.zoom || 1) > 1.5 ? 1 : 2.5, p.x, p.y);
        if ((C.ui.zoom || 1) === 1) {
          C.ui.panX = 0;
          C.ui.panY = 0;
          transform(C);
        }
      } else lastTap = now;
    }
    if (pts.size === 2) {
      pinch = gesture();
      C.ui.dragged = true;
    }
  };
  stage.onpointermove = e => {
    const prev = pts.get(e.pointerId);
    if (!prev) return;
    const p = spot(e);
    pts.set(e.pointerId, p);
    if (pts.size >= 2 && pinch) {
      const g = gesture();
      C.ui.panX = (C.ui.panX || 0) + g.x - pinch.x;
      C.ui.panY = (C.ui.panY || 0) + g.y - pinch.y;
      zoomAt(C, (C.ui.zoom || 1) * Math.pow(g.d / Math.max(1, pinch.d), PINCH), g.x, g.y);
      pinch = g;
      return;
    }
    const dx = p.x - prev.x,
      dy = p.y - prev.y;
    if (C.ui.dragged || Math.abs(dx) + Math.abs(dy) > 3) {
      C.ui.dragged = true;
      C.ui.panX = (C.ui.panX || 0) + dx;
      C.ui.panY = (C.ui.panY || 0) + dy;
      transform(C);
    } else pts.set(e.pointerId, prev);
  };
  const end = e => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (!pts.size) setTimeout(() => (C.ui.dragged = false), 50);
  };
  stage.onpointerup = end;
  stage.onpointercancel = end;
  stage.onpointerleave = e => {
    if (e.pointerType === 'mouse') end(e);
  };
  // Keyboard, on the figure or a muscle in it: arrows move it, + and − zoom, 0 resets.
  stage.onkeydown = e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('.anatomy-tools')) return;
    const pan = {ArrowLeft: [-30, 0], ArrowRight: [30, 0], ArrowUp: [0, -30], ArrowDown: [0, 30]}[e.key],
      a = ['+', '=', '-'].includes(e.key) ? 'atlas-zoom' : e.key === '0' ? 'atlas-reset' : '';
    if (!pan && !a) return;
    e.preventDefault();
    if (pan) {
      C.ui.panX = (C.ui.panX || 0) + pan[0];
      C.ui.panY = (C.ui.panY || 0) + pan[1];
      transform(C);
    } else anatomyAction(a, e.key === '-' ? '-.2' : '.2', C);
  };
  stage.onwheel = e => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const p = spot(e);
    zoomAt(C, (C.ui.zoom || 1) * Math.exp(-e.deltaY * 0.01), p.x, p.y);
  };
  transform(C);
}
// Thin muscles (shins, calves, hamstrings) are only a few pixels wide on a phone. Each muscle gets an invisible copy with a
// wide outline underneath the artwork: a tap that lands on a muscle still picks that muscle, and a tap just beside a thin
// one picks it too. Non-muscle artwork ignores taps (CSS) so they reach these copies.
function addHitAreas(svg) {
  const layer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  layer.setAttribute('class', 'hit-layer');
  layer.setAttribute('aria-hidden', 'true');
  for (const node of svg.querySelectorAll('[data-muscle]')) {
    const hit = node.cloneNode(false);
    hit.removeAttribute('id');
    for (const a of ['data-muscle', 'tabindex', 'role', 'aria-label', 'style']) hit.removeAttribute(a);
    hit.dataset.hit = node.dataset.muscle;
    layer.append(hit);
  }
  svg.prepend(layer);
}
const ZOOM = [0.6, 4],
  PINCH = 0.6; // PINCH < 1 makes the figure grow more slowly than the fingers spread, so it is easier to stop at the size you want.
// Zooms so the point (x, y), measured from the stage centre, stays under the finger or cursor.
function zoomAt(C, next, x, y) {
  const z = C.ui.zoom || 1,
    n = Math.min(ZOOM[1], Math.max(ZOOM[0], next)),
    k = n / z;
  C.ui.panX = x - k * (x - (C.ui.panX || 0));
  C.ui.panY = y - k * (y - (C.ui.panY || 0));
  C.ui.zoom = n;
  transform(C);
}
// At normal size a vertical swipe still scrolls the page; once zoomed in, one finger moves the figure instead.
function transform(C) {
  const el = document.querySelector('#anatomy-model');
  if (el) el.style.transform = `translate(${C.ui.panX || 0}px,${C.ui.panY || 0}px) scale(${C.ui.zoom || 1})`;
  const stage = document.querySelector('#anatomy-stage');
  if (stage) stage.style.touchAction = (C.ui.zoom || 1) > 1 ? 'none' : 'pan-y';
}
function colorFor(C, id) {
  const g = groupForMuscle(id),
    overlay = C.ui.atlasOverlay || 'identify',
    selected = C.ui.atlasMuscle || 'pectoralis-major';
  if (overlay === 'identify') return id === selected ? '#d9480f' : '#c4bfb5';
  if (!g) return '#dcd8d0';
  if (overlay === 'exercise') {
    const e = exerciseById(C.ui.atlasExercise || 'bench-press');
    return e.primary.includes(g.id) ? '#d9480f' : e.secondary.includes(g.id) ? '#f2a47f' : '#dcd8d0';
  }
  const stats = muscleStats(C.state.sessions, exercises, groups, TODAY(), overlay === 'recent' || overlay === 'recovery' ? 3650 : 7),
    s = stats[g.id];
  if (overlay === 'volume') return tint(s.sets / 12);
  if (overlay === 'frequency') return tint(s.frequency / 4);
  if (overlay === 'recent') return s.last ? tint(Math.max(0, 1 - (dayNumber(TODAY()) - dayNumber(s.last)) / 28)) : '#dcd8d0';
  if (overlay === 'recovery')
    return s.last
      ? tint(Math.max(0, 1 - ((dayNumber(TODAY()) - dayNumber(s.last)) * 24) / (C.state.profile.recoveryHours || 48)))
      : '#dcd8d0';
  return '#dcd8d0';
}
// Legend swatches use the same colours colorFor paints, worded for each overlay.
function legend(C, overlay) {
  const sw = (c, t) => `<span><i class="swatch" style="background:${c}"></i>${esc(t)}</span>`,
    none = sw(NONE, 'No record');
  if (overlay === 'exercise') return sw('#d9480f', 'Main muscle') + sw('#f2a47f', 'Assists');
  if (overlay === 'identify') return '';
  if (overlay === 'volume') return sw(tint(0), '0 sets') + sw(tint(0.5), '6') + sw(tint(1), '12+ sets');
  if (overlay === 'frequency') return sw(tint(0), '0 days') + sw(tint(0.5), '2') + sw(tint(1), '4+ training days');
  if (overlay === 'recent') return none + sw(tint(0), '28+ days ago') + sw(tint(0.5), '2 weeks ago') + sw(tint(1), 'Today');
  const h = C.state.profile.recoveryHours || 48;
  return none + sw(tint(0), h + ' h or more ago') + sw(tint(1), 'Just trained');
}
const NONE = '#dcd8d0',
  tint = x => {
    x = Math.max(0, Math.min(1, x));
    return `rgb(${Math.round(209 + (23 - 209) * x)},${Math.round(216 + (85 - 216) * x)},${Math.round(228 + (232 - 228) * x)})`;
  };
function selectMuscle(C, id, tapped = false) {
  C.ui.atlasMuscle = id;
  const name = document.querySelector('#muscle-name');
  name.innerHTML = muscleName(C, id);
  document.querySelector('#muscle-detail').innerHTML = muscleDetail(C, id);
  /* On a phone a tap brings the name under the figure into view, above the tab bar. */ if (
    tapped &&
    matchMedia('(max-width:800px)').matches
  ) {
    const r = name.getBoundingClientRect(),
      bar = document.querySelector('.tabbar')?.getBoundingClientRect().top || innerHeight;
    if (r.bottom > bar)
      scrollBy({top: r.bottom - bar + 12, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth'});
  }
  const select = document.querySelector('[name=atlas-muscle]');
  if (select) select.value = id;
  document.querySelectorAll('#anatomy-model [data-muscle]').forEach(n => {
    if (n.tagName.toLowerCase() !== 'button') n.style.fill = colorFor(C, n.dataset.muscle);
  });
}
export async function anatomyAction(a, id, C) {
  if (a === 'exercise') {
    exerciseDialog(C, id);
    return true;
  }
  if (a === 'atlas-exercise') {
    C.ui.atlasExercise = id;
    C.ui.atlasOverlay = 'exercise';
    C.ui.atlasMuscle = groupById(exerciseById(id).primary[0])?.muscleIds[0] || 'pectoralis-major';
    document.querySelector('#modal').close();
    location.hash = 'anatomy';
    C.render();
    return true;
  }
  if (a === 'atlas-view') {
    C.ui.atlasView = id;
    C.ui.zoom = 1;
    C.ui.panX = 0;
    C.ui.panY = 0;
    C.render();
    return true;
  }
  if (a === 'atlas-zoom') {
    zoomAt(C, (C.ui.zoom || 1) + Number(id) * ((C.ui.zoom || 1) > 1.5 ? 2 : 1), 0, 0);
    return true;
  }
  if (a === 'atlas-step') {
    const view = C.ui.atlasView === 'back' ? 'back' : 'front',
      list = [...new Map(C.anatomyMap.views[view].muscles.map(m => [m.muscleId, {id: m.muscleId, name: m.name}])).values()].sort((a, b) =>
        a.name.localeCompare(b.name)
      ),
      found = list.findIndex(m => m.id === (C.ui.atlasMuscle || 'pectoralis-major')),
      /* A muscle not on this side: Next starts at the first in the list, Previous at the last. */ i =
        found < 0 ? (Number(id) > 0 ? -1 : list.length) : found;
    selectMuscle(C, list[(i + Number(id) + list.length) % list.length].id);
    return true;
  }
  if (a === 'atlas-reset') {
    C.ui.zoom = 1;
    C.ui.panX = 0;
    C.ui.panY = 0;
    transform(C);
    return true;
  }
  return false;
}
// The search box re-renders on input only: its change event fires on blur, when a click on a result card is already under way,
// and rebuilding #exercise-results then would swallow that first click.
export function anatomyInput(e, C) {
  const el = e.target;
  if (el.name === 'exercise-query' && e.type === 'change') return true;
  if (el.name === 'exercise-query' || el.dataset.exerciseFilter) {
    C.ui.exerciseFilters ||= {};
    C.ui.exerciseFilters[el.name === 'exercise-query' ? 'query' : el.dataset.exerciseFilter] = el.value;
    document.querySelector('#exercise-results').innerHTML = exerciseResults(filterExercises(C.ui.exerciseFilters));
    return true;
  }
  if (el.name === 'atlas-overlay') {
    C.ui.atlasOverlay = el.value;
    C.render();
    return true;
  }
  if (el.name === 'atlas-exercise') {
    C.ui.atlasExercise = el.value;
    C.render();
    return true;
  }
  if (el.name === 'atlas-muscle') {
    selectMuscle(C, el.value);
    return true;
  }
  return false;
}
