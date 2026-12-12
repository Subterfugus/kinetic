export const esc = v =>
  String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
const paths = {
  coach: 'M4 5h16v11H10l-4 4v-4H4zM8 9.5h8M8 12.5h5',
  camera: 'M4 8h3.2l1.8-3h6l1.8 3H20v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  send: 'M12 19V5M6 11l6-6 6 6',
  stop: 'M7 7h10v10H7z',
  overview: 'M4 10.5L12 4l8 6.5V20h-5v-6H9v6H4z',
  training: 'M4 8v8m3-10v12m10-12v12m3-10v8M7 12h10',
  exercises: 'M4 4h16v16H4zM8 8h8M8 12h8M8 16h4',
  anatomy: 'M12 3a2 2 0 1 0 0 4a2 2 0 1 0 0-4M5 10l7-2l7 2M12 8v6m0 0l-4 7m4-7l4 7',
  body: 'M5 5h14v16H5zM9 5V3h6v2m-6 5h6',
  calories: 'M8 3h8v4l4 5v9H4v-9l4-5V3m0 4h8M8 15h8',
  cardio: 'M3 12h4l3-7l4 14l3-7h4',
  plan: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2',
  insights: 'M4 20V10m8 10V4m8 16v-7M2 20h20',
  progress: 'M3 17l6-6l4 4l8-8M15 7h6v6',
  evidence: 'M3 4h7l2 2l2-2h7v16h-7l-2 2l-2-2H3V4m9 2v16',
  goals: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 12h.01',
  settings: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M9 3h6l1 3l3 1l2 5l-2 5l-3 1l-1 3H9l-1-3l-3-1l-2-5l2-5l3-1z',
  plus: 'M12 5v14M5 12h14',
  chevron: 'M9 5l7 7l-7 7',
  more: 'M5 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4M12 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4M19 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4',
  close: 'M6 6l12 12M18 6L6 18',
  menu: 'M4 6h16M4 12h16M4 18h16',
  moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10',
  sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12l1 1M5 19l1-1M18 6l1-1',
  weight: 'M6 8h12l3 13H3L6 8m3 0V6a3 3 0 0 1 6 0v2',
  check: 'M5 12l4 4L19 6',
  time: 'M12 8v4l3 2M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18',
  download: 'M12 3v12m-5-5l5 5l5-5M4 17v4h16v-4',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5z',
  search: 'M10 3a7 7 0 1 0 0 14a7 7 0 1 0 0-14m5 12l6 6',
  trophy: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4M7 6H4v1a4 4 0 0 0 3.5 4M17 6h3v1a4 4 0 0 1-3.5 4',
  flame: 'M12 3c.5 3.5 5 5.5 5 10.5a5 5 0 0 1-10 0c0-2.5 1.5-3.8 2-6c1 1 1.8 2 3 2.3C12.3 7.5 12 5 12 3'
};
export const icon = (n, cls = '') =>
  `<svg class="icon${cls ? ' ' + cls : ''}" aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[n] || paths.check}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
// aria: a string becomes the aria-label (a terse "Edit" in a list row can say what it edits); {aria,pressed} also makes the button a toggle with aria-pressed.
export const btn = (label, action, cls = '', ico = '', aria = '') => {
  const o = typeof aria === 'string' ? {aria} : aria || {};
  return `<button type="button" class="btn ${cls}" data-action="${esc(action)}"${o.aria ? ` aria-label="${esc(o.aria)}"` : ''}${
    o.pressed === undefined || o.pressed === null ? '' : ` aria-pressed="${o.pressed ? 'true' : 'false'}"`
  }>${ico ? icon(ico) : ''}${esc(label)}</button>`;
};
export const empty = (title, description, action = '', label = '') =>
  `<div class="empty"><strong>${esc(title)}</strong><p>${esc(description)}</p>${action ? btn(label, action, 'small') : ''}</div>`;
// A password field gets a Show/Hide button, and one that sets a new passphrase says its minimum length up front instead of only after a refused submit.
export const field = (name, label, value = '', type = 'text', attrs = '', help = '') => {
  const original = typeof value === 'number' ? String(value) : null,
    display = type === 'number' && Number.isFinite(value) ? String(Number(value.toFixed(2))) : value,
    secret = type === 'password',
    min = secret && !help && !/confirm/i.test(name) && /autocomplete="new-password"/.test(attrs) && /minlength="(\d+)"/.exec(attrs);
  if (min) help = 'At least ' + min[1] + ' characters.';
  const input = `<input id="f-${name}" name="${name}" type="${type}" value="${esc(display ?? '')}" ${
    type === 'number' && original !== null ? 'data-original-number="' + original + '"' : ''
  } ${help ? 'aria-describedby="help-' + name + '"' : ''} ${type === 'number' ? 'inputmode="decimal"' : ''} ${attrs}>`;
  return `<div class="field"><label for="f-${name}">${esc(label)}</label>${
    secret
      ? `<div class="pass-wrap" style="display:flex;gap:8px;align-items:center">${input}<button type="button" class="btn small" data-pass-toggle>Show</button></div>`
      : input
  }${help ? '<small id="help-' + name + '">' + esc(help) + '</small>' : ''}</div>`;
};
export function formData(form) {
  const data = new FormData(form);
  form.querySelectorAll('[data-original-number]').forEach(input => {
    if (input.value === input.defaultValue) data.set(input.name, input.dataset.originalNumber);
  });
  return data;
}
// A saved value missing from the list (an imported activity type, an unusual activity factor) is kept as an extra option, so saving the form never quietly swaps it for the first choice.
export const select = (name, label, value, options, help = '') => {
  const has = options.some(o => (Array.isArray(o) ? o[0] : o) === value);
  if (!has && typeof value === 'string' && value !== '') options = [...options, [value, value]];
  return `<div class="field"><label for="f-${name}">${esc(label)}</label><select id="f-${name}" name="${name}">${options
    .map(
      o =>
        `<option value="${esc(Array.isArray(o) ? o[0] : o)}" ${value === (Array.isArray(o) ? o[0] : o) ? 'selected' : ''}>${esc(Array.isArray(o) ? o[1] : o)}</option>`
    )
    .join('')}</select>${help ? `<small>${help}</small>` : ''}</div>`;
};
// Intl formatters are expensive to build, and long histories format thousands of values, so each is built once.
const numberFormats = new Map(),
  dateFormats = new Map();
const numberFormat = d => {
  let f = numberFormats.get(d);
  if (!f) {
    f = new Intl.NumberFormat(undefined, {maximumFractionDigits: d});
    numberFormats.set(d, f);
  }
  return f;
};
let zoneOffset = null;
// A formatter keeps the time zone it was built in, so the cache starts over when the device's offset changes (travel, daylight saving).
const dateFormat = options => {
  const offset = new Date().getTimezoneOffset();
  if (offset !== zoneOffset) {
    dateFormats.clear();
    zoneOffset = offset;
  }
  const key = JSON.stringify(options);
  let f = dateFormats.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(undefined, options);
    dateFormats.set(key, f);
  }
  return f;
};
// Same output as Date#toLocaleDateString for date-only options, including 'Invalid Date' for an unparseable value.
export const formatDate = (date, options) => (Number.isNaN(date.getTime()) ? 'Invalid Date' : dateFormat(options).format(date));
// Negative numbers get a true minus sign, and a value that rounds to zero never shows as "-0".
export const num = (v, d = 0) => {
  if (!Number.isFinite(Number(v)) || v === null || v === '') return '—';
  const n = Number(v),
    s = numberFormat(d).format(Math.abs(n) < 0.5 / 10 ** d ? 0 : n);
  return s.replace(/^-/, '\u2212');
}; // Values that round to zero are formatted as 0, so no locale shows "−0" (some already use U+2212 or a direction mark).
export const dateLabel = (s, options = {month: 'short', day: 'numeric'}) => formatDate(new Date(s + 'T12:00:00'), options);
// href: the card opens that page. The title is the link and its ::after covers the card, so the whole card is clickable
// while the link's name stays the short title. A chevron at its right says the card opens a page.
export const metric = (title, value, unit, foot, ico, href) =>
  `<div class="card metric${href ? ' has-link' : ''}"><div class="metric-title">${
    href ? `<a class="metric-link" href="${esc(href)}">${esc(title)}</a>` : esc(title)
  }${icon(href ? 'chevron' : ico)}</div><div class="metric-value mono">${value}${
    String(value).trim() === '—' ? '' : `<span>${esc(unit)}</span>`
  }</div><div class="metric-foot">${esc(foot)}</div></div>`;
// A toast can carry one action button for 8 s (held while pointed at or focused): {action,label} routes through the app's
// data-action handlers; a function is an Undo callback. The label is drawn by CSS (data-label), so toast text stays exact.
// A callback's toast stays while it runs, like a data-action's, so the message it shows replaces it. Hiding fades the toast out
// as it is (has-action stays until the next toast), and a toast that replaces one whose button had the keyboard focus passes
// the focus on: to its own button (a failed Undo offered again), else to the page.
export function toast(message, action = null) {
  const t = document.querySelector('#toast'),
    held = t.contains(document.activeElement),
    hide = ms => {
      clearTimeout(toast.timer);
      toast.timer = setTimeout(() => t.classList.remove('show'), ms);
    };
  t.textContent = message;
  t.classList.toggle('has-action', !!action);
  if (action) {
    const b = document.createElement('button'),
      label = typeof action === 'function' ? 'Undo' : action.label;
    b.type = 'button';
    b.className = 'toast-action';
    b.dataset.label = label;
    b.setAttribute('aria-label', label);
    if (typeof action === 'function')
      b.addEventListener(
        'click',
        async () => {
          clearTimeout(toast.timer);
          const focused = document.activeElement === b;
          try {
            await action();
          } finally {
            if (t.contains(b)) {
              t.classList.remove('show');
              if (focused) document.querySelector('#main')?.focus({preventScroll: true});
            }
          }
        },
        {once: true}
      );
    else b.dataset.action = action.action;
    t.append(b);
    if (!t.dataset.hold) {
      t.dataset.hold = '1';
      const stay = () => clearTimeout(toast.timer),
        go = () => {
          if (t.classList.contains('has-action')) hide(4000);
        };
      t.addEventListener('pointerenter', stay);
      t.addEventListener('focusin', stay);
      t.addEventListener('pointerleave', go);
      t.addEventListener('focusout', go);
    }
  }
  t.classList.add('show');
  hide(action ? 8000 : 4000);
  if (held) (t.querySelector('.toast-action') || document.querySelector('#main'))?.focus({preventScroll: true});
}
// field() names ids after the field, so a dialog can repeat an id from the page behind it (Quick log weight over Settings, for example),
// and its labels would then point at the page's input. Ids in the dialog that also exist outside it get a suffix, and their labels
// and aria references (a field's help text, a toggle's aria-controls) follow.
function uniqueIds(d) {
  for (const el of d.querySelectorAll('[id]')) {
    const id = el.id;
    if (id === 'modal-title' || id === 'modal-error' || ![...document.querySelectorAll('#' + CSS.escape(id))].some(x => !d.contains(x)))
      continue;
    const next = id + '-dialog';
    el.id = next;
    for (const l of d.querySelectorAll('label[for="' + CSS.escape(id) + '"]')) l.htmlFor = next;
    for (const attr of ['aria-describedby', 'aria-controls', 'aria-labelledby'])
      for (const x of d.querySelectorAll('[' + attr + ']')) {
        const ids = x.getAttribute(attr).split(/\s+/);
        if (ids.includes(id)) x.setAttribute(attr, ids.map(i => (i === id ? next : i)).join(' '));
      }
  }
}
// ---------- Focus that survives a redraw ----------
// Pages and dialogs are redrawn with innerHTML, which drops the focused control and leaves the focus on <body>. describeFocus()
// notes where a control sits (its action, the repeated row it is in and that row's place in its list, its card or section), so
// refocus() can move the focus to the closest thing that still exists: the same control; after a delete the next row's
// equivalent control, else the previous row's; a related control in the same card (End fast after Start fast); that card's
// heading; the page's h1 (or the dialog's title).
const VERBS = new Set([
    'start',
    'end',
    'stop',
    'finish',
    'open',
    'close',
    'show',
    'hide',
    'add',
    'remove',
    'delete',
    'del',
    'next',
    'prev',
    'previous',
    'edit',
    'save',
    'cancel',
    'lock',
    'unlock',
    'toggle',
    'more',
    'less',
    'step',
    'undo',
    'resume',
    'pause',
    'set',
    'clear',
    'reset',
    'log'
  ]),
  OPPOSITE = {
    start: ['end', 'stop', 'finish'],
    end: ['start'],
    stop: ['start'],
    finish: ['start'],
    open: ['close'],
    close: ['open'],
    show: ['hide'],
    hide: ['show'],
    add: ['remove', 'delete'],
    remove: ['add'],
    delete: ['add'],
    next: ['prev', 'previous'],
    prev: ['next'],
    previous: ['next'],
    lock: ['unlock'],
    unlock: ['lock'],
    more: ['less'],
    less: ['more'],
    pause: ['resume'],
    resume: ['pause']
  };
const SECTION = '.card,section,fieldset,details,[role=region],.modal-body,dialog',
  FOCUSABLE = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[tabindex]';
const sigOf = el => el.tagName + '.' + (el.classList[0] || ''),
  prefixOf = a => String(a || '').split(':')[0],
  wordsOf = a => prefixOf(a).split('-'),
  nounOf = a =>
    wordsOf(a)
      .filter(w => !VERBS.has(w))
      .join('-');
const pathOf = el => {
  const p = [];
  for (; el && el.parentElement && el !== document.body; el = el.parentElement)
    p.unshift(Array.prototype.indexOf.call(el.parentElement.children, el));
  return p;
};
const atPath = p => {
  let el = document.body;
  for (const i of p) {
    el = el.children[i];
    if (!el) return null;
  }
  return el;
};
const shown = el => !!el && el.isConnected && el.getClientRects().length > 0 && !el.closest('[inert]') && !el.disabled;
const headingOf = sec => (sec.matches('details') ? sec.querySelector(':scope>summary') : sec.querySelector('h1,h2,h3,h4,h5,h6,legend'));
// How closely another action relates to the one that disappeared: 3 the same action with another argument (atlas-step:1 → atlas-step:-1),
// 2 the opposite verb on the same thing (fast-start → fast-end, start-workout → finish-workout), 1 anything else on the same thing.
function related(a, b) {
  if (!a || !b) return 0;
  if (prefixOf(a) === prefixOf(b)) return 3;
  const n = nounOf(a);
  if (!n || nounOf(b) !== n) return 0;
  const va = wordsOf(a).filter(w => VERBS.has(w)),
    vb = wordsOf(b).filter(w => VERBS.has(w));
  return va.some(v => (OPPOSITE[v] || []).some(o => vb.includes(o))) ? 2 : 1;
}
function pick(root, action, min = 1) {
  let best = null,
    score = 0;
  for (const x of root.querySelectorAll('[data-action]')) {
    const s = related(action, x.dataset.action);
    if (s > score && s >= min && shown(x)) {
      best = x;
      score = s;
    }
  }
  return best;
}
function put(el) {
  if (!shown(el)) return false;
  if (!el.matches(FOCUSABLE)) el.setAttribute('tabindex', '-1');
  el.focus({preventScroll: true});
  return document.activeElement === el;
}
export function describeFocus(el) {
  if (!(el instanceof Element) || el === document.body || !el.isConnected) return null;
  const action = el.closest('[data-action]')?.dataset.action || '',
    top = el.closest('#main,dialog') || document.body,
    rec = {
      action,
      dialog: !!el.closest('dialog'),
      row: null,
      section: null,
      kind:
        el.tagName.toLowerCase() +
        [...el.attributes]
          .filter(a => a.name.startsWith('data-') && a.name !== 'data-action')
          .map(a => '[' + a.name + ']')
          .join('')
    };
  // kind: a control without an action is matched by its data attributes (a recipe ingredient's Remove is button[data-remove]).
  // The row: the nearest ancestor with siblings of the same kind (or the control itself, among buttons with the same action).
  for (let r = el; r && r !== top && r.parentElement; r = r.parentElement) {
    const same = [...r.parentElement.children].filter(
      c => sigOf(c) === sigOf(r) && (r !== el || prefixOf(c.dataset.action) === prefixOf(action))
    );
    if (same.length > 1) {
      rec.row = {
        path: pathOf(r.parentElement),
        sig: sigOf(r.parentElement),
        rowSig: sigOf(r),
        index: same.indexOf(r),
        count: same.length,
        self: r === el
      };
      break;
    }
  }
  const sec = el.parentElement?.closest(SECTION);
  if (sec && top.contains(sec)) rec.section = {path: pathOf(sec), sig: sigOf(sec), heading: headingOf(sec)?.textContent.trim() || ''};
  return rec;
}
export function refocus(rec) {
  if (!rec) return false;
  const scope = rec.dialog ? document.querySelector('dialog[open]') : document.querySelector('#main');
  if (!scope) return false;
  if (rec.action && put([...scope.querySelectorAll('[data-action="' + CSS.escape(rec.action) + '"]')].find(shown))) return true;
  // The row now at the same place in the same list: the next one after a delete (or the previous one, if the last went).
  if (rec.row) {
    const r = rec.row,
      list = atPath(r.path);
    if (list && scope.contains(list) && sigOf(list) === r.sig) {
      const rows = [...list.children].filter(c => sigOf(c) === r.rowSig),
        row = rows[r.index] || rows[r.index - 1],
        shrunk = rows.length < r.count;
      if (
        row &&
        put(
          r.self
            ? row
            : pick(row, rec.action) ||
                (rec.kind.includes('[') ? [...row.querySelectorAll(rec.kind)].find(shown) : null) ||
                (shrunk ? [...row.querySelectorAll(FOCUSABLE)].find(shown) : null)
        )
      )
        return true;
    }
  }
  // The same card or section, found where it was or by its heading: a related control, else the heading.
  if (rec.section) {
    const s = rec.section,
      [tag, cls] = s.sig.split('.'),
      ok = x => !!x && scope.contains(x) && sigOf(x) === s.sig && (headingOf(x)?.textContent.trim() || '') === s.heading,
      at = atPath(s.path),
      sec = ok(at) ? at : s.heading ? [...scope.querySelectorAll(tag.toLowerCase() + (cls ? '.' + CSS.escape(cls) : ''))].find(ok) : null;
    if (sec && (put(pick(sec, rec.action)) || put(headingOf(sec)))) return true;
  }
  if (rec.action && put(pick(scope, rec.action, 2))) return true;
  return put(rec.dialog ? scope.querySelector('#modal-title') : scope.querySelector('h1'));
}
// Focus lost to a redraw that the code doing it didn't handle (a list redrawn inside a dialog, a timer that removes itself) is put back
// the same way. Only a control that was removed counts: a click on empty space also leaves the focus on <body>, and that stays.
let lastFocus = null,
  lastRecord = null,
  holdFocus = 0;
if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  document.addEventListener('focusin', e => {
    if (e.target instanceof Element && e.target !== document.body) {
      lastFocus = e.target;
      lastRecord = describeFocus(e.target);
    }
  });
  document.addEventListener('focusout', e => {
    const el = e.target;
    queueMicrotask(() => {
      if (el === lastFocus && el.isConnected && (!document.activeElement || document.activeElement === document.body))
        lastFocus = lastRecord = null;
    });
  });
  new MutationObserver(() => {
    if (holdFocus || !lastFocus || lastFocus.isConnected) return;
    const a = document.activeElement;
    if (a && a !== document.body) return;
    const rec = lastRecord;
    lastFocus = lastRecord = null;
    refocus(rec);
  }).observe(document.documentElement, {childList: true, subtree: true});
  // Show/Hide on a password field (see field()).
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-pass-toggle]'),
      input = b?.parentElement.querySelector('input');
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    b.textContent = show ? 'Hide' : 'Show';
  });
}
// ---------- Form checks ----------
// Forms are checked here rather than by the browser's bubbles, which vanish and are not reliably read out: the first problem is
// written to the form's alert (a field's data-error text, else the browser's message, after the field's label), every invalid
// field gets aria-invalid and points at that alert, and the first one takes the focus. Each clears as soon as it is fixed.
const problem = el => {
  const label = (el.labels?.[0]?.textContent || el.getAttribute('aria-label') || '').trim();
  return (label ? label + ': ' : '') + (el.dataset.error || el.validationMessage);
};
function mark(el, bad, error) {
  const ids = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(x => x && x !== error?.id);
  if (bad) {
    el.setAttribute('aria-invalid', 'true');
    if (error?.id) ids.push(error.id);
  } else el.removeAttribute('aria-invalid');
  if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
  else el.removeAttribute('aria-describedby');
}
export function validate(form, error = form.querySelector('.error')) {
  const fields = [...form.elements].filter(el => el.willValidate),
    bad = fields.filter(el => !el.validity.valid);
  fields.forEach(el => mark(el, bad.includes(el), error));
  if (!form.dataset.checks) {
    form.dataset.checks = '1';
    const recheck = e => {
      const el = e.target;
      if (el.getAttribute?.('aria-invalid') !== 'true' || !el.validity.valid) return;
      mark(el, false, error);
      if (!form.dataset.invalid) return;
      const next = [...form.elements].find(x => x.getAttribute('aria-invalid') === 'true');
      if (error) error.textContent = next ? problem(next) : '';
      if (!next) delete form.dataset.invalid;
    };
    form.addEventListener('input', recheck);
    form.addEventListener('change', recheck);
  }
  if (!bad.length) {
    if (form.dataset.invalid && error) error.textContent = '';
    delete form.dataset.invalid;
    return true;
  }
  form.dataset.invalid = '1';
  if (error) error.textContent = problem(bad[0]);
  bad[0].focus();
  return false;
}
// ---------- Dialogs ----------
// The submit button's label: a title that starts with Delete, Remove, Reset… is named after that verb and drawn as destructive.
// Hides the toast at once and drops its text and action button (an Undo can't run after the journal is locked).
export function dismissToast() {
  const t = document.querySelector('#toast');
  if (!t) return;
  clearTimeout(toast.timer);
  t.classList.remove('show', 'has-action');
  t.replaceChildren();
}
export const actionVerb = title => {
  const m = /^(delete|remove|reset|clear|erase)\b/i.exec(String(title || '').trim());
  return m ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : '';
};
// opts: submit, the submit button's label (default Save, or the title's verb); danger, draws it as destructive (default: the title
// has such a verb); focus, a selector or element to focus first, or false to leave the focus where the caller puts it. A caller
// that moves the focus into the dialog itself keeps it; otherwise the first field (date, file and select included) is focused,
// else the first action (Cancel in a destructive dialog), else the title, never the X.
export function modal(title, body, onSubmit, opts = {}) {
  const d = document.querySelector('#modal'),
    trigger = document.activeElement,
    inside = d.open && d.contains(trigger),
    /* Where the focus goes back on close. A dialog opened from inside the dialog (a confirm over an edit) hands back to what opened the first. */
    origin =
      inside && d._origin
        ? d._origin
        : {el: trigger, action: trigger?.closest?.('[data-action]')?.dataset.action, rec: inside ? null : describeFocus(trigger)},
    verb = actionVerb(title),
    danger = opts.danger ?? !!verb;
  d._origin = origin;
  d.setAttribute('aria-labelledby', 'modal-title');
  d.innerHTML =
    `<div class="modal-header"><h2 id="modal-title">${esc(title)}</h2>` +
    `<button type="button" class="btn ghost small" data-close aria-label="Close dialog">${icon('close')}</button></div>` +
    `<form class="modal-body" novalidate>${body}<p class="error" id="modal-error" role="alert"></p><div class="modal-footer">` +
    `<button type="button" class="btn" data-close>Cancel</button>` +
    `<button class="btn ${danger ? 'danger' : 'primary'}" type="submit">${esc(opts.submit || verb || 'Save')}</button></div></form>`;
  uniqueIds(d);
  d.querySelectorAll('[data-close]').forEach(b => (b.onclick = () => d.close()));
  /* close fires after the fact: if another dialog opened in the meantime, it owns the focus. */
  d.onclose = () => {
    if (d.open) return;
    d._origin = null;
    const {el, action, rec} = origin,
      target = shown(el) ? el : action ? [...document.querySelectorAll('[data-action="' + CSS.escape(action) + '"]')].find(shown) : null,
      focus = document.querySelector('.focus');
    if (target) {
      target.focus({preventScroll: true});
      return;
    }
    if (focus) {
      (focus.querySelector('.focus-done') || focus).focus({preventScroll: true});
      return;
    }
    if (!refocus(rec)) document.querySelector('#main')?.focus({preventScroll: true});
  };
  const form = d.querySelector('form');
  form.onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter || form.querySelector('[type=submit]');
    /* Enter in a dialog without a submit button (the exercise picker's search) does nothing. */ if (!b || b.disabled || form.dataset.busy)
      return;
    if (!validate(form)) return;
    form.dataset.busy = '1';
    if (b) b.disabled = true;
    try {
      await onSubmit(formData(form), form);
      /* The dialog element is shared: close it only if it still shows this form, never a dialog opened since. */ if (d.contains(form))
        d.close();
    } catch (err) {
      if (d.contains(form)) form.querySelector('.error').textContent = err.message;
      else toast(err.message);
    } finally {
      delete form.dataset.busy;
      if (b) b.disabled = false;
    }
  };
  if (!d.open) d.showModal();
  /* Charts in a dialog are sized like the page's (render() fits only what it draws). */ fitCharts(d);
  const auto = document.activeElement;
  holdFocus++;
  queueMicrotask(() => {
    holdFocus--;
    if (!d.contains(form) || opts.focus === false) return;
    const now = document.activeElement;
    if (now !== auto && now !== d && d.contains(now)) return;
    const want = typeof opts.focus === 'string' ? d.querySelector(opts.focus) : opts.focus instanceof Element ? opts.focus : null,
      target =
        [
          want,
          d.querySelector('[autofocus]'),
          ...d.querySelectorAll('[name="kcal"],[name="weight"]'),
          ...form.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea')
        ].find(shown) ||
        (danger
          ? [...d.querySelectorAll('.modal-footer [data-close]')].find(shown)
          : [...form.querySelectorAll('button:not([data-close]),a[href],summary')].find(shown)) ||
        d.querySelector('#modal-title');
    put(target);
    if (target?.type === 'number' || target?.type === 'text') target.select();
  });
  return d;
}
// On a phone the keyboard shrinks the dialog after the field has the focus: keep that field in view, clear of the footer.
if (typeof window !== 'undefined')
  window.addEventListener?.('resize', () => {
    const a = document.activeElement;
    if (a?.matches('#modal input,#modal textarea')) a.scrollIntoView({block: 'nearest'});
  });
// Progress reads the whole chart, while individual readings in a day chart take keyboard focus.
function pointAttrs(tip, current) {
  const label = esc(tip);
  return ` tabindex="${current ? 0 : -1}" data-chart-tip="${label}" aria-label="${label}"`;
}
export function chartBar(x, width, base, y, cls = '', tip = '', current = false) {
  const height = Math.abs(base - y);
  return (
    `<rect class="bar ${cls}" x="${x - width / 2}" y="${Math.min(base, y)}" width="${width}" height="${height}"` +
    ` rx="${Math.min(width, height) / 2}"${tip ? pointAttrs(tip, current) : ''}/>`
  );
}
export function dayTrack(date, x, width, top, base, tip = '') {
  const attrs = tip ? ` data-chart-tip="${esc(tip)}"` : '';
  return (
    `<rect class="track"${attrs} x="${x - width / 2}" y="${top}" width="${width}" height="${base - top}" rx="${width / 2}"/>` +
    `<text x="${x}" y="${base + 7}" dominant-baseline="hanging" text-anchor="middle">${esc(dateLabel(date, {weekday: 'narrow'}))}</text>`
  );
}
let chartId = 0;
export function chart(
  input,
  {
    unit = '',
    secondary = null,
    height = 230,
    color = null,
    secondaryColor = null,
    bars = false,
    seriesLabel = 'Trend',
    secondaryLabel = 'Raw reading',
    domain = null,
    format = null
  } = {}
) {
  const points = input.filter(p => Number.isFinite(p.value)).sort((a, b) => a.date.localeCompare(b.date));
  if (!points.length) return empty('No data yet', 'Entries will be charted here.');
  const second = (secondary || []).filter(p => Number.isFinite(p.value)).sort((a, b) => a.date.localeCompare(b.date));
  // Phones draw on a narrower canvas (as timeChart in progress.js does), so a short chart keeps its height and its labels stay legible.
  const narrow = typeof window !== 'undefined' && window.innerWidth < 600,
    id = 'chart-' + ++chartId,
    w = narrow ? 360 : 640,
    h = height,
    p = {l: narrow ? 44 : 52, r: narrow ? 12 : 20, t: 20, b: 36},
    all = [...points, ...second],
    values = all.map(x => x.value);
  // Bars grow from zero, so zero is always inside their range (values may be all negative).
  let lo = Math.min(...values),
    hi = Math.max(...values);
  if (bars) {
    lo = Math.min(0, lo);
    hi = Math.max(0, hi);
  }
  const span = hi - lo || Math.max(1, Math.abs(hi) * 0.02);
  if (!bars || lo < 0) lo -= span * 0.15;
  if (!bars || hi > 0) hi += span * 0.15;
  if (hi <= lo) hi = lo + 1; // The smallest round step that fits the range in at most 5 intervals; forcing 3 used to stretch a 2,800 kcal chart to 6,000.
  let step = 0;
  for (let e = Math.floor(Math.log10((hi - lo) / 5)) - 1, i = 0; !step && i < 40; e++, i++)
    for (const m of [1, 2, 2.5, 5]) {
      const s = m * 10 ** e;
      if (Math.ceil(hi / s) - Math.floor(lo / s) <= 5) {
        step = s;
        break;
      }
    }
  step ||= (hi - lo) / 4;
  lo = Math.floor(lo / step) * step;
  hi = Math.max(lo + step * 2, Math.ceil(hi / step) * step);
  // domain: [from, to] dates the x-axis must cover, so stacked charts line up.
  const dates = [...all.map(x => x.date), ...(domain || [])].map(d => Date.parse(d + 'T12:00:00Z')),
    first = Math.min(...dates),
    last = Math.max(...dates),
    iso = t => new Date(t).toISOString().slice(0, 10),
    /* Readable dates in the tips, description and table; the year shows when the chart reaches outside the current one. */
    year = new Date().getFullYear(),
    thisYear = new Date(first).getUTCFullYear() === year && new Date(last).getUTCFullYear() === year,
    day = d => dateLabel(d, thisYear ? {month: 'short', day: 'numeric'} : {month: 'short', day: 'numeric', year: 'numeric'});
  // Reserve a slot per day, including gaps, so sparse histories keep the selected date range.
  const days = 1 + (last - first) / 86400000,
    tracks = bars && lo === 0 && days <= 14 && !second.length;
  if (tracks) p.r = p.l;
  const slot = (w - p.l - p.r) / days,
    bw = Math.min(tracks ? 28 : 16, slot * (tracks ? 0.55 : 0.7)),
    inset = bars ? slot / 2 : 0,
    xx = date =>
      first === last
        ? (p.l + w - p.r) / 2
        : p.l + inset + ((Date.parse(date + 'T12:00:00Z') - first) * (w - p.l - p.r - 2 * inset)) / (last - first),
    yy = value => h - p.b - ((value - lo) / (hi - lo)) * (h - p.t - p.b);
  const path = arr => arr.map((v, i) => (i ? 'L' : 'M') + xx(v.date) + ',' + yy(v.value)).join(' '),
    ticks = Array.from({length: Math.round((hi - lo) / step) + 1}, (_, i) => lo + step * i),
    status = x => (x.complete === true ? 'Complete' : x.complete === false ? 'Partial' : '');
  const show = v => (format && Number.isFinite(v) ? format(v) : num(v, 2)),
    tip = x => day(x.date) + ': ' + show(x.value) + ' ' + unit + (status(x) ? ' · ' + status(x) : '');
  // One tab stop per chart: the newest point takes focus and the arrow keys move between points (a year of weigh-ins was 365 tab stops).
  const mark = (x, i) => {
    const current = i === points.length - 1;
    return bars
      ? chartBar(xx(x.date), bw, yy(0), yy(x.value), x.complete === false ? 'partial' : '', tip(x), current)
      : `<circle class="point" cx="${xx(x.date)}" cy="${yy(x.value)}" r="4.4"${pointAttrs(tip(x), current)}/>`;
  };
  // Lookups by date for the data table; scanning both series for every row was quadratic on long histories.
  const pointDates = new Set(points.map(x => x.date)),
    secondAt = new Map(),
    hasStatus = points.some(x => x.complete !== undefined);
  for (const y of second) if (!secondAt.has(y.date)) secondAt.set(y.date, y.value);
  const tableRows = [...points, ...second.filter(x => !pointDates.has(x.date)).map(x => ({date: x.date, value: null}))].sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  const legend = second.length
    ? '<div class="chart-legend"><span><i class="swatch"></i>' +
      esc(seriesLabel) +
      '</span><span><i class="swatch raw"></i>' +
      esc(secondaryLabel) +
      '</span></div>'
    : points.some(x => x.complete !== undefined)
      ? '<div class="chart-legend"><span><i class="swatch"></i>Complete day</span><span><i class="swatch partial"></i>Partial log</span></div>'
      : '';
  const grid = tracks
    ? Array.from({length: days}, (_, i) => {
        const date = iso(first + i * 86400000),
          point = points.find(x => x.date === date);
        return dayTrack(date, p.l + slot * (i + 0.5), bw, p.t, yy(0), point ? tip(point) : '');
      }).join('')
    : ticks.map(v => {
        const label = format ? format(v) : num(v, [0, 1, 2].find(d => Math.abs(step * 10 ** d - Math.round(step * 10 ** d)) < 1e-9) ?? 2);
        return `<path class="gridline" d="M${p.l} ${yy(v)}H${w - p.r}"/><text x="${p.l - 8}" y="${yy(v) + 4}" text-anchor="end">${label}</text>`;
      }).join('');
  const labels = tracks ? '' :
    `<text x="${p.l}" y="${h - 5}">${dateLabel(iso(first))}</text>` +
    (first !== last ? `<text x="${w - p.r}" y="${h - 5}" text-anchor="end">${dateLabel(iso(last))}</text>` : '');
  const crowded = !bars && points.length > (w - p.l - p.r) / 14,
    colors = (color ? '--series:' + color + ';' : '') + (secondaryColor ? '--secondary:' + secondaryColor : '');
  return (
    `<div class="chart-block"${colors ? ` style="${esc(colors)}"` : ''}>` +
    legend +
    (unit ? '<p class="chart-unit">' + esc(unit) + '</p>' : '') +
    `<svg viewBox="0 0 ${w} ${h}" style="aspect-ratio:${w}/${h}" class="chart${crowded ? ' crowded' : ''}"` +
    ` role="img" aria-labelledby="${id}-title ${id}-desc"><title id="${id}-title">${esc(unit)} history</title>` +
    `<desc id="${id}-desc">${esc(seriesLabel)}${second.length ? ' and ' + esc(secondaryLabel) : ''} from ${day(iso(first))} to ${day(iso(last))}` +
    '. Focus the chart, then use the arrow keys to move between points, or inspect the data table.</desc>' +
    grid +
    (second.length ? `<path class="secondary" d="${path(second)}"/>` : '') +
    (bars ? '' : `<path class="line" d="${path(points)}"/>`) +
    points.map(mark).join('') +
    labels +
    '</svg><div class="chart-readout" aria-live="polite"></div><details class="chart-table"><summary>Data table</summary><div class="table-wrap"><table class="data-table"><caption class="sr-only">' +
    esc(unit) +
    ' observations</caption><thead><tr><th>Date</th><th>' +
    esc(seriesLabel) +
    ' · ' +
    esc(unit || 'Value') +
    '</th>' +
    (second.length ? '<th>' + esc(secondaryLabel) + '</th>' : '') +
    (hasStatus ? '<th>Day status</th>' : '') +
    '</tr></thead><tbody>' +
    tableRows
      .map(
        x =>
          '<tr><td>' +
          day(x.date) +
          '</td><td>' +
          show(x.value) +
          '</td>' +
          (second.length ? '<td>' + show(secondAt.get(x.date)) + '</td>' : '') +
          (hasStatus ? '<td>' + status(x) + '</td>' : '') +
          '</tr>'
      )
      .join('') +
    '</tbody></table></div></details></div>'
  );
}
// Chart labels are sized in viewBox units, so a chart drawn narrower than its canvas shrank them (8 px in a side column).
// --k is the canvas-to-screen ratio; the stylesheet multiplies label sizes by it, so labels render at the same size in every chart.
export function fitCharts(root = document) {
  for (const svg of root.querySelectorAll('svg.chart,svg.calendar')) {
    const box = svg.viewBox.baseVal,
      w = box.width + box.x,
      cw = svg.clientWidth,
      ch = svg.clientHeight;
    if (!cw || !ch || !w) continue;
    let scale = Math.min(cw / w, ch / box.height);
    const sizeText = () => svg.style.setProperty('--k', (1 / scale).toFixed(3));
    sizeText();
    // Extend the left margin when large axis labels would run outside the chart.
    const labels = [...svg.querySelectorAll('.gridline + text')];
    if (labels.length) {
      const left = labels[0].x.baseVal[0].value,
        need = Math.min(cw * 0.4, Math.max(...labels.map(t => t.getComputedTextLength())) * scale),
        extra = Math.ceil(Math.max(0, need / scale - left, ((w * need) / cw - left) / (1 - need / cw)));
      box.x = -extra;
      box.width = w + extra;
      scale = Math.min(cw / box.width, ch / box.height);
      sizeText();
      // A short plot can have less room between the lowest tick and the dates than one line of enlarged text.
      const dates = svg.querySelectorAll('.bin-date,.axis-date');
      if (dates.length) {
        const gap = dates[0].y.baseVal[0].value - labels[0].y.baseVal[0].value,
          extraY = Math.max(0, labels[0].getBBox().height - gap);
        for (const date of dates) date.setAttribute('dy', extraY);
        svg.style.marginBottom = extraY * scale + 'px';
      }
    }
    // Keep dates centred on their own bars and leave room for the end dates on lines.
    const start = svg.querySelector('.axis-date[text-anchor="start"]'),
      end = svg.querySelector('.axis-date[text-anchor="end"]'),
      limit = end ? end.x.baseVal[0].value - end.getComputedTextLength() - 8 / scale : w;
    let edge = start ? start.x.baseVal[0].value + start.getComputedTextLength() + 8 / scale : 0;
    for (const date of svg.querySelectorAll('.bin-date,.axis-date[text-anchor="middle"]')) {
      const x = date.x.baseVal[0].value,
        half = date.getComputedTextLength() / 2,
        show = x - half >= edge && x + half <= limit;
      date.style.visibility = show ? 'visible' : 'hidden';
      if (show) edge = x + half + 6 / scale;
    }
  }
}
if (typeof document !== 'undefined') {
  const inspect = e => {
    const point = e.target.closest?.('[data-chart-tip]');
    if (point) {
      const readout = point.closest('.chart-block').querySelector('.chart-readout');
      readout.textContent = point.dataset.chartTip;
      readout.classList.add('active');
    }
  };
  document.addEventListener('pointerover', inspect);
  document.addEventListener('focusin', inspect);
  document.addEventListener('keydown', e => {
    const point = e.target.closest?.('svg.chart [data-chart-tip][tabindex]');
    if (!point || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
    const all = [...point.closest('svg').querySelectorAll('[data-chart-tip][tabindex]')],
      i = all.indexOf(point),
      next =
        all[
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? all.length - 1
              : Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 1)))
        ];
    e.preventDefault();
    if (next === point) return;
    point.setAttribute('tabindex', '-1');
    next.setAttribute('tabindex', '0');
    next.focus();
  });
  let fitting = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(fitting);
    fitting = requestAnimationFrame(() => fitCharts());
  });
}
