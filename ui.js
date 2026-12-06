// Small DOM helpers and shared interface pieces: buttons, segmented
// controls, switches, sliders, sheets, toasts and icons.

const ICONS = {
  today: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  train: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  tools: '<path d="M8 3v7a4 4 0 0 0 8 0V3"/><path d="M12 14v7"/>',
  progress: '<path d="M4 20h16"/><path d="M5 15.5l4-5 4 3 6-7.5"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="7"/><path d="M12 2.5v2.5M12 19v2.5M21.5 12H19M5 12H2.5M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8M18.7 18.7l-1.8-1.8M7.1 7.1L5.3 5.3"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  chevron: '<path d="M9 5l7 7-7 7"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8.5 5v14M15.5 5v14" stroke-width="3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  share: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
  starFill: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" fill="currentColor"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.5" height="7" rx="2"/><rect x="16.5" y="14" width="4.5" height="7" rx="2"/>',
  record: '<circle cx="12" cy="12" r="7" fill="currentColor" stroke="none"/>',
  wave: '<path d="M3 12h2.5l2-6 4 12 3-9 2 3H21"/>',
  piano: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 19v-5M13 19v-5M18 19v-5"/><path d="M6.5 5v9h3V5M15.5 5v9h3V5" fill="currentColor"/>',
  range: '<path d="M12 4v16M7.5 8L12 3.5 16.5 8M7.5 16l4.5 4.5 4.5-4.5"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>',
  hold: '<path d="M3 12h18"/><path d="M6 8v8M18 8v8"/>',
  pencil: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>',
  lightbulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
};

export function icon(name, { label } = {}) {
  const span = document.createElement('span');
  span.className = 'icon';
  span.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${ICONS[name] ?? ''}</svg>`;
  return span;
}

const PROPS = new Set(['value', 'checked', 'selected', 'disabled', 'multiple']);

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'testid') el.dataset.testid = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, ...children);
  return el;
}

export function append(el, ...children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function button(label, onClick, { variant = 'primary', icon: iconName, testid, ariaLabel, disabled, block, type = 'button' } = {}) {
  return h('button', {
    type, class: `btn btn-${variant}${block ? ' btn-block' : ''}`, onClick, testid, disabled, 'aria-label': ariaLabel,
  }, iconName && icon(iconName), label);
}

export function segmented(options, value, onChange, { testid, label } = {}) {
  const group = h('div', { class: 'seg', role: 'radiogroup', testid, 'aria-label': label });
  const set = (v) => {
    for (const b of group.children) b.setAttribute('aria-checked', String(b.dataset.value === String(v)));
  };
  for (const opt of options) {
    group.append(h('button', {
      type: 'button',
      role: 'radio',
      dataset: { value: String(opt.value) },
      disabled: opt.disabled,
      testid: opt.testid,
      'aria-label': opt.ariaLabel,
      onClick: () => {
        set(opt.value);
        onChange(opt.value);
      },
    }, opt.label));
  }
  set(value);
  group.setValue = set;
  return group;
}

export function toggle(label, value, onChange, { testid, hint } = {}) {
  const input = h('input', { type: 'checkbox', class: 'switch', role: 'switch', checked: value, testid, onChange: () => onChange(input.checked) });
  return h('label', { class: 'switch-row' },
    h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, label), hint && h('div', { class: 'row-sub' }, hint)),
    input);
}

export function slider({ label, min, max, step = 1, value, onChange, onInput, format = String, testid, hint }) {
  const out = h('span', { class: 'control-value' }, format(value));
  const input = h('input', {
    type: 'range', min, max, step, value, testid, 'aria-label': label,
    onInput: () => {
      out.textContent = format(Number(input.value));
      if (onInput) onInput(Number(input.value));
    },
    onChange: () => onChange(Number(input.value)),
  });
  return h('div', { class: 'control' },
    h('div', { class: 'control-head' }, h('span', { class: 'control-label' }, label), out),
    input,
    hint && h('div', { class: 'control-hint' }, hint));
}

export function control(label, child, hint) {
  return h('div', { class: 'control' },
    h('div', { class: 'control-head' }, h('span', { class: 'control-label' }, label)),
    child,
    hint && h('div', { class: 'control-hint' }, hint));
}

export function listOf(...items) {
  return h('ul', { class: 'list' }, items.flat().filter(Boolean).map((it) => h('li', null, it)));
}

export function row({ title, sub, end, href, onClick, iconName, testid, done, chevron = !!(href || onClick) }) {
  const tag = href ? 'a' : onClick ? 'button' : 'div';
  return h(tag, { class: `row${done ? ' done' : ''}`, href, onClick, testid, type: tag === 'button' ? 'button' : undefined },
    iconName && icon(iconName),
    h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, title), sub && h('span', { class: 'row-sub', style: { display: 'block' } }, sub)),
    end !== undefined && end !== null && h('span', { class: 'row-end' }, end),
    chevron && h('span', { class: 'chev' }, icon('chevron')));
}

export function sheet({ title, content, actions = [], onClose, testid }) {
  const body = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, testid });
  const backdrop = h('div', { class: 'sheet-backdrop' }, body);
  const close = () => {
    backdrop.remove();
    document.removeEventListener('keydown', onKey);
    if (onClose) onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
  document.addEventListener('keydown', onKey);
  append(body, title && h('h2', null, title), content,
    actions.length && h('div', { class: 'btn-row' }, actions.map((a) => button(a.label, () => {
      // Run the action before closing, so onClose sees that it was answered.
      if (a.onClick) a.onClick();
      close();
    }, { variant: a.variant ?? 'secondary', testid: a.testid }))));
  document.body.append(backdrop);
  const first = body.querySelector('button, a, input, select');
  if (first) first.focus({ preventScroll: true });
  return { close, el: body };
}

export function confirmDialog(text, { title = 'Are you sure?', confirmLabel = 'OK', danger = false, cancelLabel = 'Cancel' } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    sheet({
      title,
      content: h('p', { class: 'muted' }, text),
      onClose: () => { if (!answered) resolve(false); },
      actions: [
        { label: cancelLabel, onClick: () => { answered = true; resolve(false); }, testid: 'confirm-cancel' },
        { label: confirmLabel, variant: danger ? 'danger' : 'primary', onClick: () => { answered = true; resolve(true); }, testid: 'confirm-ok' },
      ],
    });
  });
}

let toastTimer = null;
export function toast(message, { action, duration = 3500 } = {}) {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const el = h('div', { class: 'toast', role: 'status' }, h('span', null, message),
    action && h('button', { type: 'button', onClick: () => { el.remove(); action.onClick(); } }, action.label));
  document.body.append(el);
  toastTimer = setTimeout(() => el.remove(), duration);
  return el;
}

export function fmtDuration(seconds) {
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function fmtClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function fmtDate(iso, now = new Date()) {
  const d = new Date(iso);
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

export function starsLabel(n) {
  return h('span', { class: 'stars', 'aria-label': `${n} of 3 stars` },
    [0, 1, 2].map((i) => icon(i < n ? 'starFill' : 'star')));
}
