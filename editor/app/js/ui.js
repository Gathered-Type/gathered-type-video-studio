// Small UI toolkit: h() element builder, icons, toasts, modals, menus, lightbox, formatting, mini markdown.

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];

// h('div.card#x', { onclick, title, style: {...}, dataset: {...} }, child, [children], 'text')
export function h(tag, props, ...kids) {
  if (props == null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) { kids.unshift(props); props = {}; }
  const [, name = 'div', rest = ''] = /^([a-z0-9-]*)(.*)$/i.exec(tag);
  const el = document.createElement(name || 'div');
  for (const m of rest.matchAll(/([.#])([\w-]+)/g)) m[1] === '.' ? el.classList.add(m[2]) : (el.id = m[2]);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'class') el.className += (el.className ? ' ' : '') + v;
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else if (v === true) el.setAttribute(k, '');
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
    else el.setAttribute(k, v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}
// replaceChildren that skips null/false/undefined like h() does
export function fill(el, ...kids) { el.replaceChildren(); add(el, kids); return el; }
export const frag = (...kids) => { const f = document.createDocumentFragment(); add(f, kids); return f; };

// ---------- icons (24x24 strokes) ----------
const P = {
  captions: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM6 11h4m4 0h4M6 15h7m4 0h1',
  back: 'M15 18l-6-6 6-6', play: 'M7 4v16l13-8z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z', stop: 'M6 6h12v12H6z',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3', check: 'm5 12 5 5 9-10', x: 'M18 6 6 18M6 6l12 12',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', chevDown: 'm6 9 6 6 6-6', chevRight: 'm9 6 6 6-6 6', settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  sparkles: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9zM5 2l.6 1.4L7 4l-1.4.6L5 6l-.6-1.4L3 4l1.4-.6z',
  music: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', volume: 'M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14',
  mute: 'M11 5 6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6', film: 'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM7 3v18M17 3v18M3 7.5h4M17 7.5h4M3 12h18M3 16.5h4M17 16.5h4',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z', shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4',
  camera: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z', folder: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z', refresh: 'M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15',
  alert: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01', info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
  wave: 'M2 12h2M6 8v8M10 5v14M14 8v8M18 10v4M22 12h-2', image: 'M3 3h18v18H3zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2', external: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3',
  eyeOff: 'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24M1 1l22 22',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01', trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6', eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  cpu: 'M6 6h12v12H6zM9 9h6v6H9zM9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3', key: 'M21 2l-2 2m-7.6 7.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4',
  terminal: 'M4 17l6-6-6-6M12 19h8', message: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', scissors: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12',
  panel: 'M3 3h18v18H3zM15 3v18', target: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3', arrow: 'M4 12h14M12 5l7 7-7 7',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
};
const FILLED = new Set(['play', 'pause', 'stop']);
export function icon(name, cls = '') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', `i${FILLED.has(name) ? ' fill' : ''}${cls ? ' ' + cls : ''}`);
  s.innerHTML = `<path d="${P[name] || P.info}"/>`;
  return s;
}
export const spinner = () => h('span.spin');
// The workspace mark (Settings → Brand, lib/brand/mark.svg), with Gladframe as the fallback.
let logoStamp = Date.now();
export function logoMark() {
  const fallback = h('img', { src: '/app/gladframe.svg', alt: '' });
  const d = h('div.logo.img', fallback);
  const img = h('img', { alt: '', onload: () => { d.classList.add('img'); d.replaceChildren(img); } });
  img.src = `/lib/brand/mark.svg?${logoStamp}`;
  return d;
}
export function refreshLogoMarks() {
  logoStamp = Date.now();
  document.querySelectorAll('.logo.img img').forEach(i => { i.src = `/lib/brand/mark.svg?${logoStamp}`; });
}

// ---------- not found (the same design as /app/404.html) ----------
export function notFound(title, text, brandName = 'Gladframe') {
  return h('div.nf-page', h('div.top', h('a', { href: '#/', style: { display: 'flex', alignItems: 'center', gap: '10px', color: 'inherit', textDecoration: 'none' } },
    logoMark(), h('div.brand', brandName, h('small', 'Studio · Powered by Gladframe')))),
  h('div.nf', h('div.nf-box', h('div.nf-phone', h('span.nf-code', '404')), h('h1', title), h('p', text),
    h('div.nf-actions', h('a.btn.primary', { href: '#/' }, 'Back to your videos')))));
}

// ---------- toasts ----------
export function toast(msg, { type = '', action, timeout = 3200 } = {}) {
  const el = h('div.toast' + (type ? '.' + type : ''), type === 'bad' ? icon('alert') : type === 'ok' ? icon('check') : null, h('span', msg),
    action && h('button', { onclick: () => { action.run(); el.remove(); } }, action.label));
  $('#toasts').append(el);
  setTimeout(() => el.remove(), action ? timeout * 2 : timeout);
  return el;
}

// ---------- modal ----------
// modal({ title, body, actions: [{ label, primary, danger, value, run }], wide }) -> Promise<value | null>
export function modal({ title, body, actions = [{ label: 'Close', value: null }], wide = false, onOpen, dismiss = true }) {
  return new Promise(resolve => {
    const close = v => { ov.remove(); removeEventListener('keydown', key); resolve(v); };
    const foot = actions.length ? h('div.modal-foot', actions.map(a => h('button' + (a.primary ? '.primary' : '') + (a.danger ? '.danger' : ''), {
      disabled: a.disabled, onclick: async e => {
        if (a.run) { const b = e.currentTarget; b.disabled = true; try { const r = await a.run(); if (r !== false) close(r ?? a.value); } finally { b.disabled = false; } }
        else close(a.value);
      } }, a.label))) : null;
    const box = h('div.modal' + (wide ? '.wide' : ''), { role: 'dialog', 'aria-label': title },
      h('div.modal-head', h('h2', title), h('div.spacer'), h('button.ghost.icon', { onclick: () => close(null), title: 'Close' }, icon('x'))),
      h('div.modal-body', body), foot);
    const ov = h('div.overlay', { onmousedown: e => { if (dismiss && e.target === ov) close(null); } }, box);
    const key = e => { if (e.key === 'Escape') close(null); };
    addEventListener('keydown', key);
    document.body.append(ov);
    onOpen?.(box, close);
    setTimeout(() => box.querySelector('input, textarea, select')?.focus(), 30);
  });
}
export const confirmDialog = (title, text, label = 'Continue', danger = false) =>
  modal({ title, body: h('p.muted', { style: { lineHeight: 1.6 } }, text), actions: [{ label: 'Cancel', value: false }, { label, primary: !danger, danger, value: true }] });

export function lightbox(src) {
  const ov = h('div.overlay', { onclick: () => ov.remove() }, h('img.lightbox', { src }));
  document.body.append(ov);
}

// ---------- menu ----------
export function menu(anchor, items) {
  document.querySelector('.menu')?.remove();
  const r = anchor.getBoundingClientRect();
  const m = h('div.menu', items.map(it => it === '-' ? h('div', { style: { height: '1px', background: 'var(--line-2)', margin: '4px 0' } })
    : h('button', { disabled: it.disabled, onclick: () => { m.remove(); it.run(); } }, it.icon && icon(it.icon), h('span', it.label, it.desc && h('span.desc', it.desc)))));
  document.body.append(m);
  const w = m.offsetWidth;
  m.style.top = r.bottom + 6 + 'px';
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
  const off = e => { if (!m.contains(e.target)) { m.remove(); removeEventListener('mousedown', off, true); } };
  setTimeout(() => addEventListener('mousedown', off, true));
  return m;
}

// ---------- popover: a small panel next to a button; closes on Escape or a click outside ----------
export function popover(anchor, content, { width = 340 } = {}) {
  document.querySelector('.popover')?.remove();
  const box = h('div.popover', { style: { width: width + 'px' } }, content);
  document.body.append(box);
  const r = anchor.getBoundingClientRect(), bh = box.offsetHeight;
  box.style.left = Math.max(8, Math.min(innerWidth - width - 8, r.right - width)) + 'px';
  box.style.top = (r.bottom + 6 + bh < innerHeight - 8 ? r.bottom + 6 : Math.max(8, r.top - bh - 6)) + 'px';
  const close = () => { box.remove(); removeEventListener('mousedown', off, true); removeEventListener('keydown', esc, true); };
  const off = e => { if (!box.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) close(); };
  const esc = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  setTimeout(() => { addEventListener('mousedown', off, true); addEventListener('keydown', esc, true); });
  setTimeout(() => box.querySelector('textarea, input')?.focus(), 30);
  return { box, close };
}

// ---------- formatting ----------
export const sec = (s, d = 2) => (s == null || isNaN(s) ? '–' : `${(+s).toFixed(d)} s`);
export function ago(ms) {
  if (!ms) return '';
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
export function modelName(m) {
  if (!m) return '';
  const names = { 'lyria-3.5': 'Lyria 3.5', 'lyria-3-pro-preview': 'Lyria 3 Pro', 'lyria-3-clip-preview': 'Lyria 3 Clip', elevenlabs: 'ElevenLabs', mmaudio: 'MMAudio', sonilo: 'Sonilo' };
  return names[m] || m.replace(/-preview$/, '');
}
export const money = v => (v == null ? '' : v < 0.01 ? '<$0.01' : `$${v.toFixed(2)}`);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const humanize = k => String(k).replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, c => c.toUpperCase());
export const debounce = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };

// Mini markdown for assistant replies: paragraphs, lists, code, bold/italic, links, simple tables. Escapes first.
export function md(src) {
  const blocks = [], lines = String(src || '').replace(/\r/g, '').split('\n');
  let i = 0;
  const inline = s => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<i>$2</i>')
    .replace(/(^|[^\w])_([^_\n]+)_(?!\w)/g, '$1<i>$2</i>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/([ក-៿​]+(?:[\s​]+[ក-៿​]+)*)/g, '<span class="kmtext">$1</span>');
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) {
      const code = []; i++;
      while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]);
      i++; blocks.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`); continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++]);
      const cells = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const body = rows.filter(r => !/^\s*\|[\s:|-]+\|\s*$/.test(r));
      blocks.push('<table>' + body.map((r, k) => `<tr>${cells(r).map(c => k ? `<td>${inline(c)}</td>` : `<th>${inline(c)}</th>`).join('')}</tr>`).join('') + '</table>');
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      const ordered = /^\s*\d+\./.test(l), items = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
        let item = lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, '');
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*]|\d+\.)\s+/.test(lines[i])) item += ' ' + lines[i++].trim();
        items.push(`<li>${inline(item)}</li>`);
      }
      blocks.push(`<${ordered ? 'ol' : 'ul'}>${items.join('')}</${ordered ? 'ol' : 'ul'}>`); continue;
    }
    if (/^#{1,4}\s/.test(l)) { blocks.push(`<h4>${inline(l.replace(/^#+\s/, ''))}</h4>`); i++; continue; }
    if (!l.trim()) { i++; continue; }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^```|^\s*([-*]|\d+\.)\s+|^#{1,4}\s|^\s*\|.*\|\s*$/.test(lines[i])) para.push(lines[i++]);
    blocks.push(`<p>${para.map(inline).join('<br>')}</p>`);
  }
  return blocks.join('');
}
