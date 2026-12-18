// Turns a coach reply into safe HTML: a small Markdown subset, [[source-id]] citations, and kinetic-* cards.
// Model output is untrusted text: everything is escaped first, every card's JSON is checked against a strict shape,
// and nothing here changes the journal (card buttons are handled by coach.js, after the person presses them).
import {esc, num, chart, dateLabel} from './ui.js';
import {figure, muscleLoad} from './figure.js';
import {exerciseById, groups, equipmentLabels} from './data.js';
import {resistanceMetricsEligible} from './science.js';
import {seriesFor, units, LOOKUP_KINDS, readChanges, reviewChange, undoProblem, undoChanges, CHANGE_LIMIT} from './coach-context.js';

const FENCE = /```(kinetic-[a-z]+)[^\n]*\n([\s\S]*?)(?:```|$)/g;
const TYPES = ['chart', 'muscles', 'workout', 'program', 'meals', 'targets', 'food', 'stats', 'goal', 'changes', 'lookup'];
const LOOKUPS = 4;
export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const CARDIO = ['Running', 'Walking', 'Cycling', 'Rowing', 'Swimming', 'Hiking', 'Other'];
import {MEAL_NAMES} from './nutrition.js';
const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];

// ---------- Parsing ----------
// Splits a reply into text and card parts. A card whose closing fence hasn't arrived yet (while streaming) is marked pending.
export function splitReply(text) {
  const parts = [];
  let last = 0,
    m;
  FENCE.lastIndex = 0;
  while ((m = FENCE.exec(text))) {
    if (m.index > last) parts.push({kind: 'text', text: text.slice(last, m.index)});
    const closed = text.slice(m.index, FENCE.lastIndex).trimEnd().endsWith('```') && FENCE.lastIndex - m.index > m[1].length + 6;
    parts.push({kind: 'card', type: m[1].slice(8), raw: m[2], pending: !closed});
    last = FENCE.lastIndex;
    if (m[0].length === 0) FENCE.lastIndex++;
  }
  if (last < text.length) parts.push({kind: 'text', text: text.slice(last)});
  return parts;
}
export const cards = text => splitReply(text).filter(p => p.kind === 'card' && !p.pending);

const n = (v, lo, hi) => {
  const x = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? x : null;
};
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T12:00:00Z'));
const macros = o => ({
  kcal: n(o.kcal, 0, 20000),
  protein: n(o.protein, 0, 1000),
  carbs: n(o.carbs, 0, 2000),
  fat: n(o.fat, 0, 1000),
  fiber: n(o.fiber, 0, 300)
});

function exerciseItem(e, warn) {
  const ex = exerciseById(e?.exerciseId);
  if (!ex) {
    warn.push('Left out an exercise not in the library' + (e?.exerciseId ? ': ' + str(e.exerciseId, 60) : '') + '.');
    return null;
  }
  const sets = Math.round(n(e.sets, 1, 20) ?? 3),
    range = Array.isArray(e.reps)
      ? e.reps
          .map(x => Math.round(n(x, 1, 100) ?? 0))
          .filter(Boolean)
          .slice(0, 2)
      : n(e.reps, 1, 100)
        ? [Math.round(e.reps), Math.round(e.reps)]
        : null;
  const timed = ex.tracking && ex.tracking !== 'reps-load',
    seconds = n(e.seconds, 1, 7200);
  // A repetition exercise always gets reps (a routine can't hold one without them); seconds only count for timed exercises.
  let reps = !timed && range?.length ? [Math.min(...range), Math.max(...range)] : null;
  if (!timed && !reps) {
    reps = [8, 12];
    warn.push(`No reps were given for ${ex.name}, so it shows 8–12.`);
  }
  return {
    exerciseId: ex.id,
    name: ex.name,
    sets,
    reps,
    seconds: timed ? Math.round(seconds ?? 30) : null,
    rir: n(e.rir, 0, 5),
    rest: n(e.rest, 0, 600) !== null ? Math.round(e.rest) : null,
    load: n(e.load, 0, 1000),
    note: str(e.note, 200),
    timed: !!timed
  };
}
function workout(o, warn) {
  const exercises = (Array.isArray(o?.exercises) ? o.exercises.slice(0, 20) : []).map(e => exerciseItem(e, warn)).filter(Boolean);
  if (!exercises.length) return null;
  return {name: str(o.name, 80) || 'Coach workout', notes: str(o.notes, 300), rest: Math.round(n(o.rest, 15, 600) ?? 120), exercises};
}

// Validates a card. Returns {type,data,warn} or {type,error}.
// Exercises that need equipment missing from the profile (bodyweight is always there), named once each with what they need.
function gearWarning(list, state) {
  const have = state?.profile?.equipment || [],
    miss = new Map();
  for (const e of list) {
    const ex = exerciseById(e.exerciseId);
    const need = ex?.equipment.filter(x => x !== 'bodyweight' && !have.includes(x)) || [];
    if (need.length) miss.set(ex.name, need.map(x => equipmentLabels[x] || x).join(' and '));
  }
  return miss.size
    ? `<p class="coach-card-warn">Needs equipment that isn’t in your Settings: ${[...miss]
        .map(([n, g]) => esc(n) + ' (' + esc(g) + ')')
        .join(
          ', '
        )}. Swap ${miss.size === 1 ? 'it' : 'them'} for an alternative on the exercise’s page, or add the equipment in Settings.</p>`
    : '';
}

// A reply is written in the units the person had when they asked. If they switch units later, the card's loads, goal
// weights and run distances are converted, so a 100 kg goal stays 100 kg (220.5 lb) instead of becoming 100 lb.
export function convertCard(parsed, from, to) {
  if (!from || !to || from === to || parsed.error || !parsed.data) return parsed;
  // Not rounded here: cards round for display, and a rounded value converted back would drift (100 kg → 220.5 lb → 100.02 kg).
  const toMetric = from === 'imperial',
    LB = 0.45359237,
    w = v => (v == null ? v : toMetric ? v * LB : v / LB),
    km = v => (v == null ? v : toMetric ? v * 1.609344 : v / 1.609344);
  const data = structuredClone(parsed.data),
    loads = list => {
      for (const e of list || []) if (e.load != null) e.load = w(e.load);
    };
  if (parsed.type === 'workout') loads(data.exercises);
  else if (parsed.type === 'program') for (const s of data.sessions || []) loads(s.exercises);
  else if (parsed.type === 'goal') {
    if (data.type === 'lift' || data.type === 'weight') data.target = w(data.target);
    else if (data.type === 'run') data.distance = km(data.distance);
  } else return parsed;
  return {...parsed, data};
}

export function parseCard(card, units = {}) {
  const parsed = convertCard(parseCardData(card), units.from, units.to);
  // Changes keep the numbers as written, with the units they were written in; coach-context.js converts them.
  return parsed.type === 'changes' && parsed.data ? {...parsed, data: {...parsed.data, units: units.from || null}} : parsed;
}
function parseCardData(card) {
  const warn = [];
  let o;
  if (!TYPES.includes(card.type)) return {type: card.type, error: 'Unknown card type.'};
  try {
    o = JSON.parse(card.raw);
  } catch {
    return {type: card.type, error: 'This card’s data was malformed, so it can’t be shown.'};
  }
  if (!o || typeof o !== 'object' || Array.isArray(o))
    return {type: card.type, error: 'This card’s data was malformed, so it can’t be shown.'};
  const title = str(o.title, 100);
  switch (card.type) {
    case 'chart': {
      if (Array.isArray(o.bars)) {
        const bars = o.bars
          .slice(0, 16)
          .map(b => ({label: str(b?.label, 40), value: n(b?.value, -1e6, 1e6), target: n(b?.target, -1e6, 1e6)}))
          .filter(b => b.label && b.value !== null);
        return bars.length
          ? {type: 'bars', data: {title, unit: str(o.unit, 12), bars}, warn}
          : {type: 'chart', error: 'The chart had no values.'};
      }
      const series = (Array.isArray(o.series) ? o.series : [])
        .slice(0, 2)
        .map(s =>
          s?.source
            ? {source: str(s.source, 60), label: str(s.label, 60)}
            : Array.isArray(s?.data)
              ? {
                  label: str(s.label, 60) || 'Series',
                  unit: str(s.unit || o.unit, 12),
                  points: s.data
                    .slice(0, 400)
                    .filter(p => isDate(p?.date) && n(p?.value, -1e7, 1e7) !== null)
                    .map(p => ({date: p.date, value: Number(p.value)}))
                }
              : null
        )
        .filter(Boolean);
      if (!series.length) return {type: 'chart', error: 'The chart had no data series.'};
      return {
        type: 'chart',
        data: {
          title,
          series,
          range: ['4w', '12w', '26w', '1y', 'all'].includes(o.range) ? o.range : '12w',
          bars: o.kind === 'bar',
          unit: str(o.unit, 12)
        },
        warn
      };
    }
    case 'muscles': {
      let load = {};
      if (o.load && typeof o.load === 'object')
        for (const [k, v] of Object.entries(o.load)) {
          const g = groups.find(g => g.id === k),
            x = n(v, 0, 100);
          if (g && x !== null && (x > 0 || o.unit !== 'emphasis')) load[g.id] = x;
          else if (!g) warn.push('Ignored an unknown muscle group: ' + str(k, 40) + '.');
        }
      else if (Array.isArray(o.exercises))
        load = muscleLoad(
          o.exercises
            .slice(0, 40)
            .map(e => ({exerciseId: exerciseById(e?.exerciseId)?.id, sets: n(e?.sets, 0, 50) ?? 1}))
            .filter(e => e.exerciseId)
        );
      if (!Object.values(load).some(v => v > 0)) return {type: 'muscles', error: 'The muscle map had no muscles.'};
      return {type: 'muscles', data: {title, load, emphasis: o.unit === 'emphasis'}, warn};
    }
    case 'workout': {
      const w = workout(o, warn);
      return w ? {type: 'workout', data: w, warn} : {type: 'workout', error: 'The workout had no exercises from the library.'};
    }
    case 'program': {
      const sessions = (Array.isArray(o.sessions) ? o.sessions.slice(0, 7) : [])
        .map(s => {
          const w = workout(s, warn);
          if (w) {
            const d = String(s.day || '')
              .trim()
              .slice(0, 3)
              .toLowerCase();
            w.day = DAYS.includes(d) ? d : null;
          }
          return w;
        })
        .filter(Boolean);
      if (!sessions.length) return {type: 'program', error: 'The program had no usable sessions.'};
      return {
        type: 'program',
        data: {
          name: str(o.name, 80) || 'Coach program',
          weeks: n(o.weeks, 1, 52),
          daysPerWeek: n(o.daysPerWeek, 1, 7),
          notes: str(o.notes, 600),
          sessions
        },
        warn
      };
    }
    case 'meals': {
      const meal = m => {
        const x = {
          meal: MEALS.includes(m?.meal) ? m.meal : '',
          name: str(m?.name, 100),
          items: (Array.isArray(m?.items) ? m.items : [])
            .slice(0, 12)
            .map(i => str(i, 120))
            .filter(Boolean),
          ...macros(m || {})
        };
        if (!x.name || x.kcal === null) return null;
        if (x.protein !== null && x.carbs !== null && x.fat !== null) {
          const est = 4 * x.protein + 4 * x.carbs + 9 * x.fat;
          x.mismatch = x.kcal > 0 && Math.abs(est - x.kcal) / x.kcal > 0.15 ? Math.round(est) : null;
        }
        return x;
      };
      const days = (Array.isArray(o.days) ? o.days.slice(0, 7) : [])
        .map(d => ({label: str(d?.label, 60), meals: (Array.isArray(d?.meals) ? d.meals.slice(0, 8) : []).map(meal).filter(Boolean)}))
        .filter(d => d.meals.length);
      if (!days.length) return {type: 'meals', error: 'The meal plan had no meals.'};
      const targets = o.targets && typeof o.targets === 'object' ? macros(o.targets) : null,
        key = targets?.kcal != null ? 'kcal' : targets?.protein != null ? 'protein' : null;
      // "Use these targets" sets the whole day's targets, so it is offered only when each day of the plan adds up to them (within 15%); a plan for the rest of a day doesn't.
      const fullDay =
        !!key &&
        targets[key] > 0 &&
        days.every(d => Math.abs(d.meals.reduce((t, m) => t + (m[key] ?? 0), 0) - targets[key]) / targets[key] <= 0.15);
      return {type: 'meals', data: {title, targets, days, fullDay}, warn};
    }
    // Chats from before 1.19 hold a card of its own for targets: it works as a change to them.
    case 'targets': {
      const c = readChanges({changes: [{...macros(o), type: 'targets', why: str(o.why, 600)}]});
      return c.changes[0].error || !['kcal', 'protein', 'carbs', 'fat', 'fiber'].some(k => c.changes[0][k] !== undefined)
        ? {type: 'targets', error: 'No targets were given.'}
        : {type: 'changes', data: {...c, old: true}, warn};
    }
    case 'changes': {
      const c = readChanges(o);
      if (!c) return {type: 'changes', error: 'No changes were given.'};
      if (c.extra) warn.push(`Only the first ${CHANGE_LIMIT} changes are shown.`);
      return {type: 'changes', data: c, warn};
    }
    case 'lookup': {
      const requests = (Array.isArray(o.requests) ? o.requests.slice(0, LOOKUPS) : [])
        .map(r => ({
          what: Object.hasOwn(LOOKUP_KINDS, String(r?.what)) ? String(r.what) : '',
          exerciseId: exerciseById(r?.exerciseId)?.id || '',
          from: isDate(r?.from) ? r.from : '',
          to: isDate(r?.to) ? r.to : ''
        }))
        .filter(r => r.what && (r.what !== 'lift' || r.exerciseId));
      return requests.length ? {type: 'lookup', data: {requests}, warn} : {type: 'lookup', error: 'The coach asked for records Kinetic can’t look up.'};
    }
    case 'food': {
      const f = {
        name: str(o.name, 100) || 'Meal',
        meal: MEALS.includes(o.meal) ? o.meal : '',
        ...macros(o),
        low: n(o.low, 0, 20000),
        high: n(o.high, 0, 20000),
        confidence: ['low', 'medium', 'high'].includes(o.confidence) ? o.confidence : 'low',
        notes: str(o.notes, 400),
        items: (Array.isArray(o.items) ? o.items.slice(0, 15) : [])
          .map(i => ({name: str(i?.name, 80), portion: str(i?.portion, 80), ...macros(i || {})}))
          .filter(i => i.name)
      };
      if (f.kcal === null) return {type: 'food', error: 'The estimate had no calories.'};
      if (f.low !== null && f.high !== null && !(f.low <= f.kcal && f.kcal <= f.high)) {
        f.low = Math.min(f.low, f.kcal);
        f.high = Math.max(f.high, f.kcal);
      }
      // Unless the food is packaged or weighed (high confidence), the range is at least as wide as photo estimates' typical error:
      // about 36% on average, with portions more often under- than overestimated (fridolfsson2025), so 35% below to 50% above.
      if (f.confidence !== 'high') {
        f.low = Math.min(f.low ?? Infinity, Math.round(f.kcal * 0.65));
        f.high = Math.max(f.high ?? 0, Math.round(f.kcal * 1.5));
      }
      return {type: 'food', data: f, warn};
    }
    case 'goal': {
      const type = ['lift', 'weight', 'run', 'habit'].includes(o.type) ? o.type : null;
      if (!type) return {type: 'goal', error: 'That goal type isn’t one Kinetic tracks.'};
      const d = {type, deadline: isDate(o.deadline) ? o.deadline : null, note: str(o.note, 300), why: str(o.why, 600)};
      if (type === 'lift') {
        const e = exerciseById(o.exerciseId);
        if (!e || !resistanceMetricsEligible(e.id))
          return {type: 'goal', error: 'Lift goals need a barbell, dumbbell or similar loaded exercise from the library.'};
        d.exerciseId = e.id;
        d.reps = Number.isInteger(o.reps) && o.reps >= 1 && o.reps <= 10 ? o.reps : 1;
        d.target = n(o.target, 0.1, 2200);
      } else if (type === 'weight') d.target = n(o.target, 25, 900);
      else if (type === 'run') {
        d.activity = CARDIO.includes(o.activity) ? o.activity : 'Running';
        d.distance = n(o.distance, 0.1, 1000);
        d.target = typeof o.target === 'string' && /^\d{1,4}(:[0-5]\d)?$/.test(o.target.trim()) ? o.target.trim() : n(o.target, 0.1, 6000);
      } else d.target = Number.isInteger(o.target) && o.target >= 1 && o.target <= 14 ? o.target : null;
      if (d.target === null || (type === 'run' && d.distance === null)) return {type: 'goal', error: 'The goal has no usable target.'};
      return {type: 'goal', data: d, warn};
    }
    case 'stats': {
      const tiles = (Array.isArray(o.tiles) ? o.tiles.slice(0, 4) : [])
        .map(t => ({label: str(t?.label, 40), value: str(String(t?.value ?? ''), 30), note: str(t?.note, 60)}))
        .filter(t => t.label && t.value);
      return tiles.length ? {type: 'stats', data: {tiles}, warn} : {type: 'stats', error: 'No figures were given.'};
    }
  }
  return {type: card.type, error: 'Unknown card type.'};
}

// ---------- Markdown ----------
// Citations, code spans and links are set aside first and put back last, so a [[source-id]] inside a link or code can't
// break the markup, ** or ` inside a code span or a link's address stays as typed, and emphasis can't cross a link's edge.
const emphasis = s =>
  s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
function inline(s, cite) {
  const refs = [],
    held = [],
    hold = html => `\uE001${held.push(html) - 1}\uE001`;
  // Model text can't bring its own placeholders.
  let html = emphasis(
    esc(String(s).replace(/[\uE000\uE001]/g, ''))
      .replace(/\[\[([a-z0-9_-]{2,60})\]\]/gi, (_, id) => {
        refs.push(id);
        return `\uE000${refs.length - 1}\uE000`;
      })
      .replace(/`([^`\n]+)`/g, (_, code) => hold(`<code>${code}</code>`))
      .replace(/\[([^\]\n]+)\]\((https:\/\/[^)\s]+)\)/g, (_, t, u) =>
        hold(`<a href="${u}" target="_blank" rel="noopener noreferrer">${emphasis(t)}</a>`)
      )
  );
  while (/\uE001\d+\uE001/.test(html)) html = html.replace(/\uE001(\d+)\uE001/g, (_, i) => held[+i]);
  return html.replace(/\uE000(\d+)\uE000/g, (_, i, at, all) => {
    const b = all.slice(0, at),
      open = (t, c) => b.lastIndexOf('<' + t) > b.lastIndexOf('</' + c + '>');
    return /<[^>]*$/.test(b) || open('a ', 'a') || open('code>', 'code') ? '' : cite(refs[+i]) || '';
  });
}
export function markdown(src, cite = id => '') {
  const lines = src.replace(/\r/g, '').split('\n'),
    out = [];
  let i = 0;
  const para = [];
  const flush = () => {
    if (para.length) {
      out.push('<p>' + para.map(l => inline(l, cite)).join('<br>') + '</p>');
      para.length = 0;
    }
  };
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      flush();
      const code = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]);
      i++;
      out.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>');
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      flush();
      out.push(`<h${Math.min(5, h[1].length + 2)}>${inline(h[2], cite)}</h${Math.min(5, h[1].length + 2)}>`);
      i++;
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] || '')) {
      flush();
      const row = l =>
        l
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')
          .map(c => c.trim());
      const head = row(line);
      i += 2;
      const body = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) body.push(row(lines[i++]));
      out.push(
        `<div class="table-wrap"><table><thead><tr>${head.map(c => `<th>${inline(c, cite)}</th>`).join('')}</tr></thead><tbody>${body
          .map(r => `<tr>${r.map(c => `<td>${inline(c, cite)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table></div>`
      );
      continue;
    }
    const li = line.match(/^\s*([-*•]|\d+[.)])\s+(.*)$/);
    if (li) {
      flush();
      const ordered = /\d/.test(li[1]),
        items = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)([-*•]|\d+[.)])\s+(.*)$/);
        if (!m) {
          if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) {
            items[items.length - 1].text += ' ' + lines[i].trim();
            i++;
            continue;
          }
          break;
        }
        items.push({sub: m[1].length >= 2, text: m[3]});
        i++;
      }
      let html = '',
        open = false;
      for (const it of items) {
        if (it.sub && !open) {
          html = html.replace(/<\/li>$/, '') + '<ul>';
          open = true;
        } else if (!it.sub && open) {
          html += '</ul></li>';
          open = false;
        }
        html += `<li>${inline(it.text, cite)}</li>`;
      }
      if (open) html += '</ul></li>';
      out.push(ordered ? `<ol>${html}</ol>` : `<ul>${html}</ul>`);
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      flush();
      const q = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push('<blockquote>' + q.map(l => inline(l, cite)).join('<br>') + '</blockquote>');
      continue;
    }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) {
      flush();
      out.push('<hr>');
      i++;
      continue;
    }
    if (!line.trim()) {
      flush();
      i++;
      continue;
    }
    para.push(line);
    i++;
  }
  flush();
  return out.join('');
}

// ---------- Card HTML ----------
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// A program can go on the calendar when every session names a different weekday.
export const schedulable = d => d.sessions.every(w => w.day) && new Set(d.sessions.map(w => w.day)).size === d.sessions.length;
const act = (ref, action, label, cls = '') =>
  `<button type="button" class="btn small ${cls}" data-action="coach-card:${ref}:${action}">${label}</button>`;
const macroLine = x =>
  [
    x.kcal !== null && `${num(x.kcal, 0)} kcal`,
    x.protein !== null && `P ${num(x.protein, 0)} g`,
    x.carbs !== null && `C ${num(x.carbs, 0)} g`,
    x.fat !== null && `F ${num(x.fat, 0)} g`,
    x.fiber !== null && `fiber ${num(x.fiber, 0)} g`
  ]
    .filter(Boolean)
    .join(' · ');
const repsText = (e, u) =>
  e.timed || e.seconds
    ? `${e.sets} × ${e.seconds}s`
    : `${e.sets} × ${e.reps ? (e.reps[0] === e.reps[1] ? e.reps[0] : e.reps[0] + '–' + e.reps[1]) : '?'}` +
      (e.load !== null ? ` @ ${num(e.load, 1)} ${u.w}` : '');
// 75 s reads as 1:15 min, not 1.3 min.
const restText = s => (s >= 60 ? (s % 60 ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : s / 60) + ' min' : s + ' s');
function exerciseTable(w, u, cite) {
  return `<ol class="coach-exercises">${w.exercises
    .map(
      e =>
        `<li><span class="coach-ex-name">${esc(e.name)}</span><span class="coach-ex-dose">${repsText(e, u)}${
          e.rir !== null ? ` · stop ${num(e.rir, 0)} ${e.rir === 1 ? 'rep' : 'reps'} short` : ''
        }${e.rest !== null ? ` · rest ${restText(e.rest)}` : ''}</span>${
          e.note ? `<span class="coach-ex-note">${inline(e.note, cite)}</span>` : ''
        }</li>`
    )
    .join('')}</ol>`;
}
const weeklyLoad = sessions => muscleLoad(sessions.flatMap(w => w.exercises.map(e => ({exerciseId: e.exerciseId, sets: e.sets}))));

// Changes to existing records: each one says what it is now and what it would become, and waits for approval.
// applied holds what was decided, by change number (c0, c1…), and the fingerprints of records that an approval here moved on.
export const changeBasis = (basis, applied) => i => (applied.basis && i in applied.basis.map ? applied.basis.map[i] : basis?.[i]);
// The applied changes of a card with what each needs to be undone, newest first, so two changes to one record come off in the order
// they went on.
const sameJournal = (decision, generation) => (decision.generation ?? null) === (generation ?? null);
export const undoOrder = (applied, generation) =>
  Object.entries(applied)
    .filter(([k, x]) => /^c\d+$/.test(k) && x?.status === 'applied' && x.undo && sameJournal(x, generation))
    .map(([k, x]) => ({index: Number(k.slice(1)), at: x.at, patches: x.undo}))
    .sort((a, b) => b.at - a.at || b.index - a.index);
function changesCard(d, ref, {state, today, applied, cite, basis, generation}) {
  const ctx = {
      today,
      units: d.units || state.profile.units,
      show: state.profile.units,
      recovery: d.changes.some((c, i) => c.type === 'program-recovery' && c.on && applied['c' + i]?.status !== 'declined')
    },
    known = changeBasis(basis, applied);
  const rows = d.changes.map((c, i) => {
    const was = applied['c' + i] || (d.old && applied.targets ? {status: 'applied', kind: 'Daily targets', title: '', lines: [], notes: []} : null);
    if (was?.status === 'applied') {
      const problem = !sameJournal(was, generation) ? 'The journal was replaced.' : was.undo ? undoProblem(state, was.undo) : '';
      return {i, c, status: 'applied', plan: was, undo: !!was.undo && !problem, problem};
    }
    const r = reviewChange(state, c, known(i), ctx);
    return {i, c, ...r, status: was?.status === 'declined' && r.status === 'ready' ? 'declined' : r.status};
  });
  const open = rows.filter(r => r.status === 'ready'),
    // Counted the way Undo all works, newest first: one change can be in the way of another until it is undone itself.
    applies = undoOrder(applied, generation),
    undoable = applies.length > 1 ? undoChanges({...state}, applies).done.length : 0,
    one = rows.length === 1,
    press = (action, label, name, cls) =>
      `<button type="button" class="btn small ${cls}" data-action="coach-card:${ref}:${action}" aria-label="${esc(label + ': ' + name)}">${label}</button>`;
  const row = ({i, c, status, plan, undo, problem}) => {
    const title = plan.title || plan.kind || 'Change',
      end = {
        ready: () => `${press('ok-' + i, 'Approve', title, one ? 'primary' : '')}${press('no-' + i, 'Decline', title, 'ghost')}`,
        applied: () => `<span class="coach-done">Applied</span>${undo ? press('undo-' + i, 'Undo', title, 'ghost') : ''}${problem ? `<span class="coach-stale">Can’t be undone. ${esc(problem)}</span>` : ''}`,
        declined: () => `<span class="meta">Declined</span>${press('undo-' + i, 'Undo', title, 'ghost')}`,
        same: () => '<span class="meta">Already like this</span>',
        stale: () => '<span class="coach-stale">Out of date: your journal has changed here since this was written. Ask again for a new version.</span>',
        refused: () => `<span class="coach-stale">Can’t be applied. ${esc(plan.error || '')}</span>`
      }[status]();
    return `<li class="coach-change is-${status}"><div class="coach-change-head">${plan.title ? `<span class="coach-card-kind">${esc(plan.kind)}</span>` : ''}<h3>${esc(title)}</h3></div>${
      plan.lines?.length && status !== 'stale'
        ? `<ul class="coach-change-lines">${plan.lines
            .map(
              l =>
                `<li>${l.label ? `<span class="coach-change-label">${esc(l.label)}</span> ` : ''}<span class="coach-change-from">${esc(l.from)}</span> <span aria-hidden="true">→</span><span class="sr-only"> becomes </span> <strong>${esc(l.to)}</strong></li>`
            )
            .join('')}</ul>`
        : ''
    }${c.why ? `<p class="coach-change-why">${inline(c.why, cite)}</p>` : ''}${
      status === 'ready' && plan.notes?.length ? `<p class="meta">${plan.notes.map(esc).join(' ')}</p>` : ''
    }<div class="button-group">${end}</div></li>`;
  };
  return {
    html: `<ul class="coach-change-list">${rows.map(row).join('')}</ul>`,
    foot:
      open.length > 1 || undoable > 1
        ? `<div class="button-group coach-change-all">${
            open.length > 1 ? act(ref, 'ok-all', `Approve all ${open.length}`, 'primary') + act(ref, 'no-all', 'Decline all', 'ghost') : ''
          }${undoable > 1 ? act(ref, 'undo-all', `Undo all ${undoable}`, 'ghost') : ''}</div>`
        : ''
  };
}
// The line a lookup card becomes, by what happened to it: the app answered it, is about to, had answered too many for this question, or
// the reply that asked never got that far.
const LOOKUP_LINES = {done: 'Looked up', now: 'Looking up', limit: 'Lookup limit reached. Not looked up', none: 'Not looked up'};
// "Barbell bench press since 1 Jan", for that line.
const lookupText = r =>
  (r.what === 'lift' ? exerciseById(r.exerciseId).name : LOOKUP_KINDS[r.what]) +
  (r.from ? ` from ${dateLabel(r.from, {month: 'short', day: 'numeric', year: 'numeric'})}` : '') +
  (r.to ? ` to ${dateLabel(r.to, {month: 'short', day: 'numeric', year: 'numeric'})}` : '');

export function renderCard(parsed, ref, {state, today, applied = {}, cite = () => '', basis, lookup = 'done', generation}) {
  const head = (label, title) =>
    `<header class="coach-card-head"><span class="coach-card-kind">${label}</span>${title ? `<h2>${esc(title)}</h2>` : ''}</header>`;
  const warn = parsed.warn?.length ? `<p class="coach-card-warn">${parsed.warn.map(esc).join(' ')}</p>` : '';
  const done = key => (applied[key] ? `<span class="coach-done">${esc(applied[key])}</span>` : '');
  // A button that writes to the journal turns into its result once used, so a second tap can't log or save it twice.
  const once = (key, label, cls) => (applied[key] ? done(key) : act(ref, key, label, cls));
  if (parsed.error) return `<div class="coach-card coach-card-error">${head('Card')}<p>${esc(parsed.error)}</p></div>`;
  const d = parsed.data,
    u = units(state);
  switch (parsed.type) {
    case 'chart': {
      const resolve = s => {
        if (!s.source) return s;
        const series = seriesFor(state, s.source, d.range, today);
        if (!series) return null;
        if (['bodyweight', 'bodyweight-trend', 'fiber'].includes(s.source)) series.color = 'var(--green)';
        if (['protein', 'carbs', 'fat'].includes(s.source)) series.color = `var(--${s.source})`;
        return series;
      };
      const resolved = d.series.map(resolve).filter(Boolean),
        main = resolved[0],
        second = resolved[1];
      if (!main || !main.points.length)
        return `<div class="coach-card">${head('Chart', d.title)}<p class="meta">No records for ${esc(main?.label || d.series[0].source || 'this chart')} in this range yet.</p>${warn}</div>`;
      // One axis can't hold two units (kg and kcal), so series with different units get a chart each.
      const unitOf = x => x.unit || d.unit || '',
        split = second && second.points?.length && unitOf(second) !== unitOf(main);
      const span = split ? [main, second].flatMap(x => x.points.map(p => p.date)).sort() : null,
        domain = span ? [span[0], span.at(-1)] : null;
      const body = split
        ? [main, second]
            .map(
              x =>
                `<h5>${esc(x.label)}${unitOf(x) ? ' · ' + esc(unitOf(x)) : ''}</h5>${chart(x.points, {
                  unit: unitOf(x),
                  color: x.color,
                  seriesLabel: x.label,
                  bars: d.bars || ['kcal', 'g'].includes(unitOf(x)),
                  height: 150,
                  domain
                })}`
            )
            .join('')
        : chart(main.points, {
            unit: unitOf(main),
            color: main.color,
            secondary: second?.points || null,
            secondaryColor: second?.color !== main.color ? second?.color : null,
            seriesLabel: main.label,
            secondaryLabel: second?.label || '',
            bars: d.bars,
            height: 210
          });
      return `<div class="coach-card">${head('Chart', d.title || main.label)}${body}<p class="meta">${
        d.series.some(s => s.source) ? 'From your journal' : 'Illustration from the coach, not your records'
      }${d.series.some(s => s.source) && d.series.some(s => !s.source) ? '; the second series is the coach’s' : ''}.</p>${warn}</div>`;
    }
    case 'bars': {
      const max = Math.max(1, ...d.bars.flatMap(b => [Math.abs(b.value), Math.abs(b.target ?? 0)]));
      return `<div class="coach-card">${head('Comparison', d.title)}<div class="coach-bars">${d.bars
        .map(
          b =>
            `<div class="coach-bar"><span class="coach-bar-label">${esc(b.label)}</span><span class="coach-bar-track">` +
            `<i style="width:${Math.max(1, (Math.abs(b.value) / max) * 100).toFixed(1)}%"></i>${
              b.target !== null
                ? `<b style="left:${((Math.abs(b.target) / max) * 100).toFixed(1)}%" title="Target ${num(b.target, 1)}"></b>`
                : ''
            }</span><span class="coach-bar-value">${num(b.value, 1)}${d.unit ? ' ' + esc(d.unit) : ''}${
              b.target !== null ? ` <small>/ ${num(b.target, 1)}</small>` : ''
            }</span></div>`
        )
        .join('')}</div><p class="meta">Figures from the coach, not read from your records.</p>${warn}</div>`;
    }
    case 'muscles':
      return `<div class="coach-card">${head('Muscle map', d.title)}${figure(d.load, {
        unit: d.emphasis ? 'emphasis' : 'sets',
        max: d.emphasis ? 1 : null,
        size: 'small'
      })}<ul class="coach-chips">${Object.entries(d.load)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 20)
        .map(([k, v]) => `<li>${esc(groups.find(g => g.id === k)?.name || k)}${d.emphasis ? '' : ' ' + num(v, 1)}</li>`)
        .join('')}</ul>${warn}</div>`;
    case 'workout':
      return `<div class="coach-card">${head('Workout', d.name)}${d.notes ? `<p>${inline(d.notes, cite)}</p>` : ''}<div class="coach-split">${exerciseTable(d, u, cite)}${figure(weeklyLoad([d]), {size: 'small'})}</div>${gearWarning(d.exercises, state)}${warn}<div class="button-group">${act(ref, 'start', 'Start this workout', 'primary')}${once('routine', 'Save as routine')}${done('start')}</div></div>`;
    case 'program':
      return `<div class="coach-card">${head('Program', d.name)}<p class="meta">${[
        d.weeks && d.weeks + ' weeks',
        d.daysPerWeek && d.daysPerWeek + ' days a week',
        d.sessions.length + ' sessions'
      ]
        .filter(Boolean)
        .join(' · ')}</p>${d.notes ? `<p>${inline(d.notes, cite)}</p>` : ''}${d.sessions
        .map(
          (w, i) =>
            `<details class="coach-session"${i ? '' : ' open'}>` +
            `<summary>${esc(w.name)} <span class="meta">${w.day ? DAY_NAMES[DAYS.indexOf(w.day)] + ' · ' : ''}${w.exercises.length} ${w.exercises.length === 1 ? 'exercise' : 'exercises'}</span></summary>${exerciseTable(w, u, cite)}</details>`
        )
        .join('')}<h5>Sets per week if each session runs once a week</h5>${figure(weeklyLoad(d.sessions), {size: 'small'})}${gearWarning(
        d.sessions.flatMap(w => w.exercises),
        state
      )}${warn}<div class="button-group">${once('routines', 'Save ' + d.sessions.length + ' sessions as routines', 'primary')}${
        schedulable(d) ? once('schedule', 'Schedule the next 4 weeks') : ''
      }</div></div>`;
    case 'meals':
      return `<div class="coach-card">${head('Meal plan', d.title)}${
        d.targets ? `<p class="coach-targets">${macroLine(d.targets)}</p>` : ''
      }${d.days
        .map((day, di) => {
          const tot = day.meals.reduce(
            (a, m) => {
              for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fiber'])
                a[k] = m[k] === null || a[k] === null ? (k === 'kcal' ? a[k] + (m[k] ?? 0) : null) : a[k] + m[k];
              return a;
            },
            {kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0}
          );
          return `<section class="coach-day">${
            d.days.length > 1 || day.label ? `<h5>${esc(day.label || 'Day ' + (di + 1))}</h5>` : ''
          }<ul class="coach-meals">${day.meals
            .map(
              (m, mi) =>
                `<li><div><strong>${esc(m.name)}</strong>${m.meal ? ` <span class="pill">${m.meal}</span>` : ''}${
                  m.items.length ? `<span class="meta">${m.items.map(esc).join(', ')}</span>` : ''
                }<span class="coach-macros">${macroLine(m)}</span>${
                  m.mismatch
                    ? `<span class="coach-card-warn">The macros add up to about ${num(m.mismatch, 0)} kcal, not ${num(m.kcal, 0)}. Check before logging.</span>`
                    : ''
                }</div><div class="coach-meal-actions">${once(`log-${di}-${mi}`, 'Log today')}${once(`food-${di}-${mi}`, 'Save food', 'ghost')}</div></li>`
            )
            .join('')}</ul><p class="coach-total">Day total: ${macroLine(tot)}</p></section>`;
        })
        .join('')}${warn}${
        d.targets
          ? d.fullDay
            ? `<div class="button-group">${once('targets', 'Use these targets')}</div>`
            : '<p class="meta">These targets cover the meals shown, not a whole day, so they aren’t offered as daily targets.</p>'
          : ''
      }</div>`;
    case 'changes': {
      const c = changesCard(d, ref, {state, today, applied, cite, basis, generation});
      return `<div class="coach-card coach-changes">${head('Suggested changes', d.title)}${c.html}${warn}${c.foot}</div>`;
    }
    case 'lookup':
      return `<p class="coach-lookup">${LOOKUP_LINES[lookup]}: ${esc(d.requests.map(lookupText).join('; '))}</p>`;
    case 'food': {
      const f = d,
        logged = applied.log;
      return (
        `<div class="coach-card coach-food">${head('Meal estimate', f.name)}${
          f.items.length
            ? `<ul class="coach-food-items">${f.items
                .map(
                  i =>
                    `<li><span>${esc(i.name)}${
                      i.portion ? ` <span class="meta">${esc(i.portion)}</span>` : ''
                    }</span><span>${i.kcal !== null ? num(i.kcal, 0) + ' kcal' : ''}</span></li>`
                )
                .join('')}</ul>`
            : ''
        }
    <p class="coach-range">` +
        `<strong>${num(f.kcal, 0)} kcal</strong>${
          f.low !== null && f.high !== null ? ` <span class="meta">likely ${num(f.low, 0)}–${num(f.high, 0)}</span>` : ''
        } <span class="pill ${f.confidence === 'high' ? '' : 'secondary'}">${f.confidence} confidence</span></p>${
          f.notes ? `<p class="meta">${inline(f.notes, cite)}</p>` : ''
        }${warn}
    ${
      logged
        ? `<p>${done('log')}</p>`
        : `<div class="coach-food-form" data-food-form="${esc(ref)}">` +
          `<label>Name<input name="name" maxlength="100" value="${esc(f.name)}"></label>` +
          `<label>Calories (kcal)<input name="kcal" type="number" inputmode="numeric" min="1" max="20000" value="${Math.round(f.kcal)}"></label>` +
          `<label>Protein (g)<input name="protein" type="number" inputmode="decimal" min="0" max="1000" step="any" value="${f.protein ?? ''}"></label>` +
          `<label>Carbs (g)<input name="carbs" type="number" inputmode="decimal" min="0" max="2000" step="any" value="${f.carbs ?? ''}"></label>` +
          `<label>Fat (g)<input name="fat" type="number" inputmode="decimal" min="0" max="1000" step="any" value="${f.fat ?? ''}"></label>` +
          `<label>Fiber (g)<input name="fiber" type="number" inputmode="decimal" min="0" max="300" step="any" value="${f.fiber ?? ''}"></label>` +
          `<label>Meal<select name="meal"><option value="">Not set</option>${MEALS.map(
            m => `<option value="${m}"${m === f.meal ? ' selected' : ''}>${MEAL_NAMES[m]}</option>`
          ).join('')}</select></label><label>Date<input name="date" type="date" value="${today}" max="${today}"></label></div>` +
          `<p class="meta">Check the numbers. A photo can’t show oil, sauces or what’s underneath. In tests, AI estimates from one photo were off by about a third on average and ran low on large portions${(r =>
            r ? ` (${r})` : '')(
            [cite('fridolfsson2025'), cite('ohara2025')].filter(Boolean).join(' · ')
          )}. Weighing is more accurate.</p><div class="button-group">${act(ref, 'log', 'Log this meal', 'primary')}</div>`
    }</div>`
      );
    }
    case 'goal': {
      const what =
        d.type === 'lift'
          ? `${exerciseById(d.exerciseId).name}: ${num(d.target, 1)} ${u.w} × ${d.reps}`
          : d.type === 'weight'
            ? `Body weight ${num(d.target, 1)} ${u.w}`
            : d.type === 'run'
              ? `${d.activity} ${num(d.distance, 1)} ${u.d} in ${typeof d.target === 'string' ? d.target : num(d.target, 1) + ' min'}`
              : `${d.target} workouts a week`;
      return `<div class="coach-card">${head('Goal', what)}${
        d.deadline ? `<p class="meta">By ${esc(d.deadline)}</p>` : ''
      }${d.why ? `<p>${inline(d.why, cite)}</p>` : ''}${warn}<div class="button-group">${once('goal', 'Add to Goals', 'primary')}</div></div>`;
    }
    case 'stats':
      return `<div class="coach-card"><div class="coach-tiles">${d.tiles
        .map(
          t =>
            `<div class="coach-tile"><span>${esc(t.label)}</span><strong>${esc(t.value)}</strong>${t.note ? `<small>${esc(t.note)}</small>` : ''}</div>`
        )
        .join(
          ''
        )}</div><p class="meta">Figures from the coach, worked out from your journal. Check them against your records.</p>${warn}</div>`;
  }
  return '';
}

// Full reply → HTML. `ref` prefixes each card's id so card buttons can find it again: `${messageId}:${cardIndex}`.
// basis: for each card by its index, the fingerprints of the records its changes were written from.
export function renderReply(text, {messageId, state, today, cite, applied = {}, streaming = false, units = null, basis = null, lookup, generation}) {
  let index = 0;
  return splitReply(text)
    .map(p => {
      if (p.kind === 'text') return markdown(streaming ? p.text.replace(/`{1,3}[a-z-]*$/, '') : p.text, cite);
      const n = index++,
        ref = messageId + ':' + n;
      if (p.pending)
        return `<div class="coach-card coach-card-pending" aria-busy="true"><span class="coach-card-kind">${
          {
            chart: 'Chart',
            muscles: 'Muscle map',
            workout: 'Workout',
            program: 'Program',
            meals: 'Meal plan',
            targets: 'Targets',
            food: 'Meal estimate',
            stats: 'Figures',
            goal: 'Goal',
            changes: 'Suggested changes',
            lookup: 'Looking up your records'
          }[p.type] || 'Card'
        }</span><p class="meta">${streaming ? 'Preparing…' : 'This card was cut off before it finished.'}</p></div>`;
      // While the reply streams, a finished card is shown but inert: it isn't in the chat yet, so its buttons couldn't act, and
      // each repaint would wipe what was typed into its form.
      try {
        const html = renderCard(parseCard(p, {from: units, to: state?.profile?.units}), ref, {
          state,
          today,
          cite,
          applied: applied[ref] || {},
          generation,
          basis: streaming ? undefined : basis?.[n],
          lookup
        });
        return streaming ? html.replace(/^<div /, '<div inert ') : html;
      } catch (error) {
        return `<div class="coach-card coach-card-error"><p>This card couldn’t be shown: ${esc(error.message)}</p></div>`;
      }
    })
    .join('');
}
