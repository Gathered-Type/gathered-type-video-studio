// Home: every video in videos/ with its pipeline status, and "New video" (article URL -> fetch -> build).
import { videosApi, on, api, removeWithUndo } from './api.js';
import { h, icon, logoMark, modal, toast, spinner, ago, debounce, fill, money } from './ui.js';
import { openCosts } from './costs.js';
import { jobsButton } from './jobs.js';
import { offerWizard, startWizard } from './wizard.js';
import { openSettings, getSettings, wizardPreference } from './settings.js';

export function mountHome(root) {
  const grid = h('div.grid'), spent = h('p.muted'), brand = h('div.brand', 'Gladframe', h('small', 'Motion graphics studio'));
  const intro = h('p', 'Turn articles into editable motion-graphics videos.');
  const jb = jobsButton(null);
  let videos = [], active = true, firstLoad = true, interacted = false;
  const guide = h('button', { disabled: true, onclick: launch }, 'Getting started');
  function launch() {
    startWizard(guide.closest('.home'), { videos, opener: guide, preference: wizardPreference(),
      newVideo, openBrand: () => openSettings('brand') });
  }
  const interact = () => { interacted = true; };
  root.addEventListener('pointerdown', interact);
  root.addEventListener('keydown', interact);
  root.append(h('div.home',
    h('div.top', logoMark(), brand, h('div.spacer'),
      h('a.btn.subtitles-home-link', { href: '#/subtitles' }, icon('captions'), 'Subtitles'), jb,
      h('button.ghost', { onclick: openSettings, title: 'Settings' }, icon('settings'), 'Settings')),
    h('div.home-body',
      h('div.home-head', h('div', h('h1', 'Videos'), intro, spent), h('div.spacer'),
        h('div.row.wrap.home-actions', guide, h('button.primary', { onclick: newVideo }, icon('plus'), 'New video'))),
      grid)));
  const load = async () => {
    const settings = await getSettings();
    if (!active) return;
    fill(brand, settings.organizationName, h('small', settings.organizationName === 'Gladframe' ? 'Motion graphics studio' : 'Studio · Powered by Gladframe'));
    document.title = settings.organizationName === 'Gladframe' ? 'Gladframe' : `${settings.organizationName} Studio · Powered by Gladframe`;
    intro.textContent = `Phone-portrait shorts that send people to articles${settings.articleHost ? ` on ${settings.articleHost}` : ''}.`;
    const list = await videosApi.list();
    if (!active) return;
    videos = list;
    guide.disabled = false;
    if (firstLoad && !interacted && settings.showStartupWizard !== false && offerWizard()
        && !document.querySelector('dialog[open], .overlay')) launch();
    firstLoad = false;
    const total = list.reduce((a, v) => a + (v.cost?.total || 0), 0);
    fill(spent, total ? `${money(total)} spent on music, sound effects and paid AI across ${list.filter(v => v.cost?.total).length} video${list.filter(v => v.cost?.total).length === 1 ? '' : 's'}${list.some(v => v.cost?.estimated) ? ' (some estimated)' : ''}` : '');
    fill(grid, h('div.card.new', { onclick: newVideo, role: 'button', tabindex: 0 },
      h('div', { style: { textAlign: 'center' } }, h('div.plus', icon('plus')), h('b', 'New video'), h('div.muted', { style: { marginTop: '4px' } }, settings.articleHost ? `From an article on ${settings.articleHost}` : 'From an online article'))),
      ...list.map(card));
  };
  const reload = debounce(load, 400);
  addEventListener('videos-changed', reload);
  const off = on(e => { if (e.type === 'files:changed' || e.type === 'job:end') reload(); });
  load();
  const unmount = () => { active = false; root.removeEventListener('pointerdown', interact); root.removeEventListener('keydown', interact); off(); jb.cleanup?.(); removeEventListener('videos-changed', reload); };
  return unmount;
}

function card(v) {
  const chips = [];
  if (!v.page) chips.push(h('span.chip.warn', 'No composition yet'));
  else chips.push(v.editable ? h('span.chip.ok', icon('edit'), 'Editable') : h('span.chip', 'Preview only'));
  if (v.music.take) chips.push(h('span.chip', icon('music'), `Take ${v.music.take}`));
  else if (v.music.takes) chips.push(h('span.chip', icon('music'), `${v.music.takes} take${v.music.takes > 1 ? 's' : ''}`));
  if (v.sfx.total) chips.push(h('span.chip' + (v.sfx.made < v.sfx.total ? '.warn' : ''), icon('volume'), `${v.sfx.made}/${v.sfx.total} sounds`));
  if (v.mix) chips.push(h('span.chip' + (v.mix.fresh ? '' : '.warn'), v.mix.fresh ? 'Mixed' : 'Mix out of date'));
  if (v.final) chips.push(h('span.chip.blue', icon('film'), `Delivered ${ago(v.final.at)}`));
  if (v.cost?.total) chips.push(h('button.chip', { title: 'What this video has cost', style: { border: 0, cursor: 'pointer' },
    onclick: e => { e.stopPropagation(); openCosts(v.slug); } }, `${money(v.cost.total)}${v.cost.estimated ? ' est.' : ''}`));
  else if (v.draft) chips.push(h('span.chip', 'Draft'));
  return h('div.card', { onclick: () => (location.hash = `#/v/${v.slug}`), role: 'button', tabindex: 0, onkeydown: e => e.key === 'Enter' && (location.hash = `#/v/${v.slug}`) },
    h('div.thumb', { style: { backgroundImage: v.thumb ? `url("${v.thumb}")` : 'none' } }, v.duration ? h('span.dur.num', `${v.duration.toFixed(1)} s`) : null,
      h('button.icon.card-menu', { title: 'Delete this video', onclick: e => { e.stopPropagation(); deleteVideo(v); } }, icon('trash'))),
    h('div.body', h('div.t', v.title), h('div.slug', v.slug), h('div.chips', chips)));
}

async function deleteVideo(v) {
  const name = h('input', { placeholder: v.slug, spellcheck: false, class: 'mono' });
  const ok = await modal({ title: `Delete “${v.slug}”?`, body: h('div.stack', { style: { gap: '12px' } },
    h('p.muted', { style: { lineHeight: 1.6 } }, 'The whole folder (page, audio, takes, costs) goes to the macOS Trash - you can undo right after, or restore it from the Trash later. Finished videos in ~/Movies stay.'),
    h('label.field', `Type ${v.slug} to confirm`, name)),
    actions: [{ label: 'Cancel', value: false }, { label: 'Delete the video', danger: true, run: () => (name.value.trim() === v.slug ? true : (toast('Type the name exactly', { type: 'bad' }), false)) }] });
  if (ok) await removeWithUndo(`/api/videos/${v.slug}`, `“${v.slug}”`, () => dispatchEvent(new Event('videos-changed')));
}

export async function newVideo() {
  const s = await getSettings();
  const url = h('input', { placeholder: `https://${s.articleHost || 'example.org'}/article`, spellcheck: false, autocomplete: 'off' });
  const slug = h('input', { placeholder: 'from the address', spellcheck: false, class: 'mono' });
  let slugTouched = false;
  url.oninput = () => {
    if (slugTouched) return;
    try { slug.value = decodeURIComponent(new URL(url.value).pathname).split('/').filter(Boolean).pop().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60); }
    catch { slug.value = ''; }
  };
  slug.oninput = () => { slugTouched = true; };
  const status = h('div');
  const body = h('div.stack', { style: { gap: '14px' } },
    h('label.field', 'Article address', url),
    h('label.field', 'Video name (folder in videos/)', slug),
    h('div.hint', icon('info'), ' Reads the article, its headings and the cover image in the background - a few seconds.'),
    status);
  let created = null;
  const result = await modal({ title: 'New video', body, actions: [
    { label: 'Cancel', value: null },
    { label: 'Fetch the article', primary: true, run: async () => {
      if (!/^https?:\/\//.test(url.value.trim())) { toast('Paste the article’s full address, starting with https://', { type: 'bad' }); url.focus(); return false; }
      fill(status, h('div.row', spinner(), h('span', 'Fetching the article…')));
      try {
        const r = await videosApi.create(url.value.trim(), slug.value.trim());
        const end = await waitJob(r.job.id, line => fill(status, h('div.row', spinner(), h('span.muted', line.slice(0, 90)))));
        if (end.status !== 'done') throw new Error(end.error || 'the fetch failed');
        created = r.slug;
        return r.slug;
      } catch (e) {
        fill(status, h('div.callout.bad', h('b', 'Could not fetch the article. '), e.message));
        return false;
      }
    } },
  ] });
  if (!result) return;
  await buildDialog(created, s);
}

function waitJob(id, onLine) {
  return new Promise(resolve => {
    const off = on(e => {
      if (e.id !== id) return;
      if (e.type === 'job:log' && e.lines.length) onLine(e.lines.at(-1));
      if (e.type === 'job:end') { off(); resolve(e); }
    });
  });
}

// After the article is in: let the assistant build the video, or just open the folder.
export async function buildDialog(slug, s) {
  const det = await videosApi.get(slug);
  const art = await videosApi.article(slug).catch(() => null);
  let provider = s.provider;
  const notes = h('textarea', { placeholder: 'Optional: the angle, the mood of the music, what to leave out…', rows: 3 });
  const seg = h('div.seg');
  const drawSeg = () => fill(seg, ...['claude', 'openrouter'].map(p => h('button' + (provider === p ? '.on' : ''), { onclick: () => { provider = p; drawSeg(); } },
    p === 'claude' ? 'Claude Code' : 'OpenRouter')));
  drawSeg();
  const body = h('div.stack', { style: { gap: '14px' } },
    h('div.row', { style: { alignItems: 'flex-start', gap: '14px' } },
      det.status.thumb && h('img', { src: det.status.thumb, style: { width: '160px', borderRadius: '8px', border: '1px solid var(--line-2)' } }),
      h('div.stack', { style: { gap: '4px' } }, h('b.km', { style: { fontSize: '16px', lineHeight: 1.6 } }, art?.title || slug),
        h('span.muted', `${art?.headings?.length || 0} headings · ${Math.round((art?.text?.length || 0) / 1000)}k characters`))),
    h('p.muted', { style: { lineHeight: '1.6' } }, 'The assistant chooses an article-led concept, consults relevant technique examples, and prototypes the opening before generating audio. It then measures the music, completes the editable composition, runs the checks and reviews quality against the examples. It stops before the final render so you can review and tweak everything here.'),
    h('label.field', 'Assistant', seg),
    h('label.field', 'Notes for the assistant', notes),
    h('div.hint', 'Building takes a while (often 15-40 minutes) and generating music and sound effects costs a little (about $0.20-0.50). You can watch it work and stop it at any time.'));
  const go = await modal({ title: 'Article fetched', body, wide: true, actions: [
    { label: 'Just open it', value: 'open' }, { label: 'Build it with the assistant', primary: true, value: 'build' }] });
  if (!go) { location.hash = `#/v/${slug}`; return; }
  if (go === 'build') sessionStorage.setItem(`build:${slug}`, JSON.stringify({ provider, notes: notes.value.trim() }));
  location.hash = `#/v/${slug}`;
}
export { api };
