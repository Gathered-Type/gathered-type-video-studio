// Pipeline jobs in the page: a store fed by the event stream, the header indicator and the jobs drawer.
import { api, on } from './api.js';
import { h, icon, spinner, toast, ago, fill } from './ui.js';

const store = new Map();          // id -> summary (+ log)
const subs = new Set();
const notify = () => subs.forEach(f => f());
let loaded = false;

async function load() {
  if (loaded) return;
  loaded = true;
  for (const j of await api.get('/api/jobs')) store.set(j.id, { ...j, log: store.get(j.id)?.log || null });
  notify();
}
on(e => {
  if (e.type === 'connection' && e.up && e.again) { loaded = false; load(); return; }   // catch up after a reconnect
  if (!e.type.startsWith('job:')) return;
  const j = store.get(e.id) || { log: [] };
  if (e.type === 'job:log') {
    if (j.log) { j.log.push(...e.lines); if (j.log.length > 1500) j.log.splice(0, j.log.length - 1500); }
    if (e.progress != null) j.progress = e.progress;
    store.set(e.id, j);
    logSubs.get(e.id)?.forEach(f => f(e.lines));
  } else {
    const { type, ...summary } = e;
    Object.assign(j, summary);
    if (type === 'job:step') j.step = e.step;
    store.set(e.id, j);
    if (type === 'job:end' && !j.quiet && j.status === 'failed') {
      toast(`${j.title} failed${j.error ? ': ' + j.error.slice(0, 140) : ''}`, { type: 'bad', action: { label: 'Show log', run: () => openDrawer(j.slug, j.id) } });
    }
  }
  notify();
});
// Safety net: while a job looks active, re-read the list every 15 s (catches a missed end after sleep or a restart).
setInterval(() => { if (loaded && [...store.values()].some(j => j.status === 'running' || j.status === 'queued')) { loaded = false; load(); } }, 15000);
const logSubs = new Map();
function onLog(id, f) { if (!logSubs.has(id)) logSubs.set(id, new Set()); logSubs.get(id).add(f); return () => logSubs.get(id).delete(f); }

export const jobs = {
  subscribe(f) { subs.add(f); load(); return () => subs.delete(f); },
  list: slug => [...store.values()].filter(j => !slug || j.slug === slug).sort((a, b) => b.created - a.created),
  active: slug => jobs.list(slug).filter(j => j.status === 'running' || j.status === 'queued'),
  latest: (slug, kind) => jobs.list(slug).find(j => j.kind === kind),
  get: id => store.get(id),
};

// Header button: spinner + what is running, or a quiet "Jobs".
export function jobsButton(slug) {
  const b = h('button.ghost', { onclick: () => openDrawer(slug), title: 'Jobs and logs' });
  const draw = () => {
    const act = jobs.active(slug).filter(j => !j.quiet), run = act.find(j => j.status === 'running');
    fill(b, ...(act.length
      ? [spinner(), h('span', run ? run.title : `${act.length} queued`), run?.progress != null ? h('span.muted.num', `${Math.round(run.progress * 100)}%`) : null,
        act.length > 1 ? h('span.chip', `+${act.length - 1}`) : null]
      : [icon('terminal'), h('span', 'Jobs')]));
  };
  const off = jobs.subscribe(draw);
  draw();
  b.cleanup = off;
  return b;
}

let drawer = null;
export function openDrawer(slug, openId) {
  if (drawer) { drawer.close(); if (!openId) return; }
  let all = !slug;
  const expanded = new Set(openId ? [openId] : []);
  const body = h('div.drawer-body');
  const el = h('div.drawer', { role: 'dialog', 'aria-label': 'Jobs' },
    h('div.drawer-head', icon('terminal'), h('b', 'Jobs'), h('div.spacer'),
      slug && h('label.check', { style: { fontSize: '12px' } }, h('input', { type: 'checkbox', onchange: e => { all = e.target.checked; draw(); } }), 'All videos'),
      h('button.ghost.icon', { onclick: () => close(), title: 'Close' }, icon('x'))),
    body);
  const offs = [];
  function row(j) {
    const st = j.status === 'running' ? spinner() : icon(j.status === 'done' ? 'check' : j.status === 'failed' ? 'alert' : j.status === 'cancelled' ? 'x' : 'clock');
    st.style.color = j.status === 'done' ? 'var(--ok)' : j.status === 'failed' ? 'var(--bad)' : 'var(--muted)';
    const open = expanded.has(j.id);
    const head = h('div.job-head', { onclick: () => { open ? expanded.delete(j.id) : expanded.add(j.id); draw(); } }, st,
      h('div', { style: { flex: 1, minWidth: 0 } },
        h('div', { style: { fontWeight: 600 } }, j.title, all && h('span.muted', { style: { fontWeight: 400 } }, ` · ${j.slug}`)),
        h('div.muted', { style: { fontSize: '12px' } }, j.status === 'running' ? (j.steps?.[j.step] || 'running') : j.error || j.status, ' · ', ago(j.ended || j.started || j.created)),
        j.status === 'running' && j.progress != null && h('div.bar', { style: { marginTop: '6px' } }, h('i', { style: { width: `${j.progress * 100}%` } }))),
      (j.status === 'running' || j.status === 'queued') && h('button.sm', { onclick: async e => { e.stopPropagation(); await api.del(`/api/jobs/${j.id}`); } }, 'Stop'),
      icon(open ? 'chevDown' : 'chevRight'));
    const wrap = h('div.job', head);
    if (open) {
      const log = h('div.job-log', 'loading…');
      wrap.append(log);
      const fill = lines => { log.textContent = lines.join('\n') || '(no output yet)'; log.scrollTop = log.scrollHeight; };
      if (j.log && j.logLoaded) fill(j.log);
      else api.get(`/api/jobs/${j.id}`).then(full => { const s = store.get(j.id); if (s) { s.log = full?.log || []; s.logLoaded = true; fill(s.log); } });
      offs.push(onLog(j.id, () => fill(store.get(j.id).log || [])));
    }
    return wrap;
  }
  function draw() {
    offs.splice(0).forEach(f => f());
    const list = jobs.list(all ? null : slug).slice(0, 60);
    fill(body, ...(list.length ? list.map(row) : [h('div.empty', 'No jobs yet. Checks, music, sound effects and renders show up here with their logs.')]));
  }
  const off = jobs.subscribe(draw);
  const outside = e => { if (!el.contains(e.target) && !e.target.closest('.top button')) close(); };
  function close() { off(); offs.forEach(f => f()); el.remove(); removeEventListener('mousedown', outside, true); drawer = null; }
  document.body.append(el);
  setTimeout(() => addEventListener('mousedown', outside, true));
  drawer = { close };
  draw();
}
