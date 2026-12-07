// Server API and the shared event stream (/api/events): jobs, file changes and assistant output.

async function call(method, url, body, raw) {
  const r = await fetch(url, { method, headers: raw ? {} : { 'content-type': 'application/json' }, body: raw ? body : body === undefined ? undefined : JSON.stringify(body) });
  let data = null;
  try { data = await r.json(); } catch {}
  if (!r.ok) throw Object.assign(new Error(data?.error || `${method} ${url}: ${r.status}`), { status: r.status, data });
  return data;
}
export const api = {
  get: url => call('GET', url),
  post: (url, body) => call('POST', url, body ?? {}),
  put: (url, body) => call('PUT', url, body),
  del: url => call('DELETE', url),
  upload: (url, file) => call('POST', url, file, true),
};

export const videosApi = {
  list: () => api.get('/api/videos'),
  create: (url, slug) => api.post('/api/videos', { url, slug }),
  get: slug => api.get(`/api/videos/${slug}`),
  saveData: (slug, data, base, force) => api.put(`/api/videos/${slug}/data`, { data, base, force }),
  saveProject: (slug, project, base, force) => api.put(`/api/videos/${slug}/project`, { project, base, force }),
  fetchArticle: (slug, url) => api.post(`/api/videos/${slug}/fetch`, { url }),
  article: slug => api.get(`/api/videos/${slug}/article`),
  sounds: slug => api.get(`/api/videos/${slug}/sounds`),
  upload: (slug, file) => api.upload(`/api/videos/${slug}/upload?name=${encodeURIComponent(file.name)}`, file),
  job: (slug, kind, args = {}) => api.post(`/api/videos/${slug}/jobs`, { kind, args }),
};

// ---------- events ----------
const listeners = new Set();
let source = null, connected = false, everConnected = false;
export function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function connect() {
  if (source) return;
  source = new EventSource('/api/events');
  source.onmessage = m => { let e; try { e = JSON.parse(m.data); } catch { return; } for (const f of listeners) f(e); };
  source.onopen = () => { if (!connected) { const again = everConnected; connected = everConnected = true; for (const f of listeners) f({ type: 'connection', up: true, again }); } };
  source.onerror = () => { if (connected) { connected = false; for (const f of listeners) f({ type: 'connection', up: false }); } };
}

// Run a job and resolve with its final summary (rejects if it fails).
const waiting = new Map(), ended = new Map();   // a quick job can end before its POST returns
on(e => {
  if (e.type !== 'job:end') return;
  ended.set(e.id, e);
  if (ended.size > 100) ended.delete(ended.keys().next().value);
  if (waiting.has(e.id)) { waiting.get(e.id)(e); waiting.delete(e.id); }
});
// After the event stream reconnects (sleep, server restart), settle the jobs we were waiting for from the server.
on(async e => {
  if (e.type !== 'connection' || !e.up) return;
  for (const [id, resolve] of [...waiting]) {
    const j = await fetch(`/api/jobs/${id}`).then(r => r.json()).catch(() => null);
    if (!j) { waiting.delete(id); resolve({ id, status: 'failed', error: 'the editor restarted while this was running' }); }
    else if (['done', 'failed', 'cancelled'].includes(j.status)) { waiting.delete(id); ended.set(id, j); resolve(j); }
  }
});
// Safety net for missed events: while something is waited for, ask the server every 15 s.
setInterval(async () => {
  for (const [id, resolve] of [...waiting]) {
    const j = await fetch(`/api/jobs/${id}`).then(r => r.json()).catch(() => undefined);
    if (j === undefined) continue;                               // server unreachable: try again later
    if (!j) { waiting.delete(id); resolve({ id, status: 'failed', error: 'the editor restarted while this was running' }); }
    else if (['done', 'failed', 'cancelled'].includes(j.status)) { waiting.delete(id); ended.set(id, j); resolve(j); }
  }
}, 15000);
export async function runJob(slug, kind, args) {
  const j = await videosApi.job(slug, kind, args);
  const end = ended.get(j.id) || await new Promise(resolve => waiting.set(j.id, resolve));
  if (end.status !== 'done') throw Object.assign(new Error(end.error || end.status), { job: end });
  return end;
}
export const startJob = (slug, kind, args) => videosApi.job(slug, kind, args);

// Delete something: the server moves it to the Trash; the toast offers Undo for a while.
import { toast } from './ui.js';
export async function removeWithUndo(url, what, after) {
  try {
    const r = await api.del(url);
    after?.();
    toast(`Moved ${what} to the Trash`, { timeout: 5000, action: { label: 'Undo', run: async () => {
      try { await api.post('/api/undo-delete', { id: r.id }); toast(`Restored ${what}`, { type: 'ok' }); after?.(); }
      catch (e) { toast(e.message, { type: 'bad' }); }
    } } });
    return r;
  } catch (e) { toast(e.message, { type: 'bad' }); return null; }
}
