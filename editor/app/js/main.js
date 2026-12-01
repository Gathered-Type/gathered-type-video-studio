// Gladframe: #/ lists the videos, #/v/<slug> opens one in the editor.
import { connect, on, api } from './api.js';
import { takeGuidedRoute } from './wizard.js';
import { mountHome } from './home.js';
import { mountEditor } from './editor.js';
import { mountSubtitles } from './subtitles.js';
import { $, h, icon, notFound } from './ui.js';
import { getSettings } from './settings.js';

connect();

// After the connection comes back (the editor restarted), offer a reload if the app itself was updated meanwhile.
let version = null;
api.get('/api/version').then(v => { version = v.app; }).catch(() => {});
on(async e => {
  if (e.type !== 'connection' || !e.up || !e.again) return;
  const v = await api.get('/api/version').catch(() => null);
  if (!v || !version || v.app === version || document.querySelector('.update-banner')) return;
  document.body.append(h('div.update-banner', icon('refresh'), h('span', 'Gladframe was updated.'),
    h('button.sm.primary', { onclick: () => location.reload() }, 'Reload'), h('span.muted', 'Your edits are saved.')));
});
let unmount = null, current = '', seq = 0;

async function route() {
  const hash = location.hash || '#/';
  if (hash === current) return;
  if (unmount && unmount.canLeave && !(await unmount.canLeave())) { history.replaceState(null, '', current); return; }
  current = hash;
  const me = ++seq;
  unmount?.();
  unmount = null;
  const root = $('#root');
  root.replaceChildren();
  const m = /^#\/v\/([^/?]+)(?:\?(.*))?$/.exec(hash);
  const subtitles = /^#\/subtitles(?:\/([a-zA-Z0-9_-]+))?$/.exec(hash);
  const known = m || subtitles || hash === '#/' || hash === '#' || hash === '';
  if (!known) { const s = await getSettings().catch(() => ({})); root.append(notFound('This page isn’t here', 'The editor has no page at this address.', s.organizationName)); return; }
  const guided = takeGuidedRoute(hash);
  const u = m ? await mountEditor(root, decodeURIComponent(m[1]), guided)
    : subtitles ? mountSubtitles(root, subtitles[1], guided) : mountHome(root);
  if (me !== seq) { u?.(); return; }      // the user moved on while this view was loading
  unmount = u;
}
addEventListener('hashchange', route);
route();
