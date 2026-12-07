// The assistant panel: a chat per video with headless Claude Code or an OpenRouter model. Replies stream in with
// the tools they use; the editor reloads the preview itself when files change. The current scene and time go
// along as context, and "attach frame" renders the frame for the model to look at.
import { api, on } from './api.js';
import { h, icon, md, spinner, toast, confirmDialog, money, fill } from './ui.js';
import { getSettings, setProvider, onSettings, openSettings } from './settings.js';
import { buildPrompt, referenceReviewPrompt } from './production-prompts.js';
export { buildPrompt } from './production-prompts.js';

export function assistantPanel(E) {
  let items = [], run = null, settings = null, attach = false, status = '', elapsed = null, about = null;   // about: a text block the chat is about
  const log = h('div.ai-log');
  const input = h('textarea', { rows: 2, placeholder: 'Ask for a change…  (Enter sends, ⇧Enter new line)', 'aria-label': 'Message to the assistant' });
  const sendBtn = h('button.primary.icon', { title: 'Send', onclick: () => submit() }, icon('send'));
  const ctx = h('div.ctx');
  const provSeg = h('div.seg');
  const modelNote = h('button.xs.ghost', { onclick: () => openSettings('assistant'), title: 'Change the model in Settings' });
  const el = h('div.ai',
    h('div.ai-head', h('b', icon('sparkles'), 'Assistant'), h('div.spacer'), provSeg,
      h('button.ghost.icon', { title: 'New chat', onclick: newChat }, icon('plus'))),
    log,
    h('div.composer', ctx, input, h('div.row', modelNote, h('div.spacer'), sendBtn)));

  // ---------- rendering ----------
  function toolEl(t, live) {
    const st = t.ok === true ? h('span.ok', icon('check')) : t.ok === false ? h('span.bad', icon('alert')) : live ? spinner() : h('span', icon('check'));
    return h('details.tool', h('summary', st, h('span.s', t.summary || t.name)),
      h('pre', t.input ? `${t.name} ${t.input}` : t.name, t.output != null ? `\n\n→ ${t.output}` : ''));
  }
  function partsEl(parts, live) {
    const out = [];
    let group = null;
    for (const p of parts) {
      if (p.type === 'tool') { if (!group) { group = h('div.tools-group'); out.push(group); } group.append(toolEl(p, live)); }
      else { group = null; if (p.text.trim()) out.push(h('div.md', { html: md(p.text) })); }
    }
    return out;
  }
  function msgEl(it, live) {
    if (it.role === 'user') {
      const m = /^\[About the “(.+?)” text[^\]]*\]\n\n/.exec(it.text), body = m ? it.text.slice(m[0].length) : it.text;   // a block chat: show it as a chip
      return h('div.msg-user', m && h('div', h('span.chip.accent', { style: { marginBottom: '4px' } }, icon('edit'), `About: ${m[1]}`)),
        body.length > 1200 ? body.slice(0, 1200) + '…' : body);
    }
    const lastInterrupted = it.interrupted && items.at(-1) === it;
    return h('div.msg-ai', partsEl(it.parts || [], live),
      it.error && h('div.ai-err', it.error),
      lastInterrupted && !run && h('div', h('button.sm.primary', { onclick: () => send('continue') }, icon('play'), 'Continue')),
      !live && h('div.ai-meta', [it.provider === 'openrouter' ? 'OpenRouter' : 'Claude Code', it.cost ? money(it.cost) : null, it.cancelled ? 'stopped' : null].filter(Boolean).join(' · ')));
  }
  function emptyState() {
    const sugg = [];
    if (!E.status.page && E.status.article) sugg.push(['Build this video from the article', () => build()]);
    else if (!E.editable && E.status.page) sugg.push(['Make this video editable', () => send('Convert this video to the editable lib/video.js contract without changing its rendering. Check snapshots, verify, readcheck and the timeline cues before and after.')]);
    if (E.status.page) {
      sugg.push(['Check this video and fix anything that fails', () => send('Run readcheck and verify on this video and fix anything that fails or warns. Keep the story and the article’s words.')]);
      sugg.push(['Review quality against the examples', () => send(referenceReviewPrompt(), { attachFrame: false })]);
      if (E.editable) sugg.push(['Make the opening hook stronger', () => send('Make the opening scene a stronger hook for people scrolling past - using the article’s own words. Keep it readable in time.')]);
      sugg.push(['Is the pacing right?', () => send('Look at the timing of each scene against the music and the reading-time rule. Which scenes drag or rush? Suggest concrete changes (in beats); don’t apply them yet.', { attachFrame: false })]);
    }
    sugg.push(['Suggest a music style for this article', () => send('Suggest a music style for this article. Consult knowledge/README.md for relevant music lessons and knowledge/techniques/music.md for prompt structure. Update the prompt in project.json but don’t generate takes.')]);
    return h('div.ai-empty', h('h3', 'Ask for changes in plain words'),
      h('p', 'The assistant can edit text and timing, rework animations, write music and sound prompts, run the checks and look at frames. You see every step it takes.'),
      h('div.suggest', sugg.map(([l, f]) => h('button', { onclick: f }, icon('sparkles'), l))));
  }
  function draw() {
    E.setAssistantRunning?.(!!run);
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    const kids = items.map(it => msgEl(it, false));
    if (run) {
      kids.push(h('div.msg-ai', partsEl(run.parts, true), h('div.ai-status', spinner(), h('span', status || 'Working…'), elapsed != null && h('span.num', fmtElapsed()),
        h('div.spacer'), h('button.xs', { onclick: stop }, icon('stop'), 'Stop'))));
    }
    fill(log, ...(kids.length ? kids : [emptyState()]));
    if (nearBottom || run) log.scrollTop = log.scrollHeight;
    fill(sendBtn, icon(run ? 'stop' : 'send'));
    sendBtn.title = run ? 'Stop' : 'Send';
    drawCtx();
  }
  const fmtElapsed = () => { const s = Math.round((Date.now() - elapsed) / 1000); return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`; };
  function drawCtx() {
    const sc = E.view?.scenes?.[E.sel];
    fill(ctx,
      about && h('span.chip.accent', { title: 'Messages are about this text until you remove it' }, icon('edit'), `About: ${about.label}`,
        h('button.xs.ghost', { style: { padding: '0 2px', marginLeft: '2px' }, title: 'Stop talking about this text', onclick: () => { about = null; drawCtx(); } }, icon('x'))),
      sc && h('span.chip', { title: 'Sent along as context' }, icon('film'), `${sc.name} · ${E.t.toFixed(2)} s`),
      E.status.page && h('button.xs' + (attach ? '.on' : ''), { onclick: () => { attach = !attach; drawCtx(); }, title: 'Render this frame and show it to the assistant' }, icon('camera'), attach ? 'Frame attached' : 'Attach frame'));
  }
  async function drawProvider() {
    settings = await getSettings();
    fill(provSeg, ...[['claude', 'Claude Code'], ['openrouter', 'OpenRouter']].map(([p, l]) => h('button' + (settings.provider === p ? '.on' : ''), {
      onclick: async () => { settings = await setProvider(p); drawProvider(); } }, l)));
    const orKey = settings.keys.find(k => k.name === 'OPENROUTER_API_KEY')?.set;
    fill(modelNote, icon('cpu'), settings.provider === 'claude'
      ? (settings.claude.installed ? `Claude Code · ${settings.claudeModel || 'default model'}` : 'Claude Code not found')
      : orKey ? settings.openrouterModel : 'Add an OpenRouter key');
    modelNote.style.color = (settings.provider === 'claude' ? settings.claude.installed : orKey) ? '' : 'var(--warn)';
  }

  // ---------- actions ----------
  async function send(text, { attachFrame } = {}) {
    text = String(text || '').trim();
    if (!text) return;
    if (run) { toast('The assistant is still working - stop it first or wait', { type: 'bad' }); return; }
    if (E.dirty()) { try { await E.save(); } catch { return; } }
    const sc = E.view?.scenes?.[E.sel];
    let message = text;
    if (about) {       // the text block this conversation is about, as it reads now
      const now = [].concat(E.V?.text?.[about.key] ?? about.lines);
      message = `[About the “${about.label}” text - key "${about.key}" in the JSON block, scene “${about.scene}”; it reads now: ${now.join(' / ')}${about.reading ? `; readable for ${about.reading.has} s, needs ${about.reading.need} s` : ''}]\n\n${text}`;
    }
    const body = { message, attachFrame: attachFrame ?? attach, context: { time: E.status.page ? E.t : null, scene: sc ? { id: sc.id, name: sc.name } : null, panel: E.tab } };
    items.push({ role: 'user', text });
    run = { id: null, parts: [] }; status = 'Starting…'; elapsed = Date.now();
    attach = false;
    draw();
    try {
      const r = await api.post(`/api/assistant/${E.slug}`, body);
      run.id = r.run;
    } catch (e) {
      run = null;
      items.push({ role: 'assistant', parts: [], error: e.message });
      draw();
      if (/OpenRouter API key/.test(e.message)) openSettings('keys');
    }
  }
  async function submit() {
    if (run) return stop();
    const text = input.value;
    if (!text.trim()) return input.focus();
    input.value = ''; autosize();
    await send(text);
  }
  async function stop() { if (run?.id) await api.post(`/api/assistant/${E.slug}/cancel`, { run: run.id }); }
  async function newChat() {
    if (run) return toast('Stop the assistant first', { type: 'bad' });
    if (items.length && !(await confirmDialog('Start a new chat?', 'The assistant forgets this conversation (the video keeps every change).', 'New chat'))) return;
    await api.del(`/api/assistant/${E.slug}`);
    items = []; draw();
  }
  function build(notes, provider) {
    const go = async () => { if (provider && provider !== settings?.provider) { settings = await setProvider(provider); drawProvider(); } send(buildPrompt(E.slug, notes, settings?.musicTakes, settings?.musicFeel)); };
    go();
  }
  const autosize = () => { input.style.height = 'auto'; input.style.height = Math.min(200, input.scrollHeight + 2) + 'px'; };
  input.addEventListener('input', autosize);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } });

  // ---------- events ----------
  // after a reconnect (sleep, server restart) the server's state is the truth: a finished reply may have been missed
  async function resync() {
    const c = await api.get(`/api/assistant/${E.slug}`).catch(() => null);
    if (!c) return;
    items = c.items || [];
    const cur = c.running?.[0];
    run = cur ? { id: cur.id, parts: cur.parts || [] } : null;
    if (cur) { elapsed = cur.started; status = 'Working…'; } else { status = ''; elapsed = null; }
    draw();
  }
  const offs = [on(e => {
    if (e.type === 'connection' && e.up && e.again) { resync(); return; }
    if (!e.type.startsWith('ai:') || e.slug !== E.slug) return;
    if (e.type === 'ai:start') { if (!run) { run = { id: e.run, parts: [] }; elapsed = Date.now(); } else run.id = e.run; status = 'Thinking…'; }
    if (!run || (run.id && e.run !== run.id)) { draw(); return; }
    if (e.type === 'ai:status') status = e.text;
    if (e.type === 'ai:text') { const last = run.parts.at(-1); if (last?.type === 'text') last.text += e.text; else run.parts.push({ type: 'text', text: e.text }); status = 'Writing…'; }
    if (e.type === 'ai:tool') { run.parts.push({ type: 'tool', id: e.id, name: e.name, summary: e.summary, input: e.input }); status = e.summary; }
    if (e.type === 'ai:tool-result') { const t = run.parts.find(p => p.type === 'tool' && p.id === e.id); if (t) { t.ok = e.ok; t.output = e.output; } status = 'Thinking…'; }
    if (e.type === 'ai:done') {
      items.push({ role: 'assistant', parts: run.parts, error: e.error, cost: e.cost, cancelled: e.cancelled, provider: settings?.provider });
      run = null; status = ''; elapsed = null;
      if (e.error) toast('The assistant stopped: ' + e.error.slice(0, 160), { type: 'bad' });
    }
    scheduleDraw();
  }), onSettings(() => drawProvider()), E.on('select', drawCtx), E.on('seek', () => { if (!run) drawCtx(); })];
  let pending = 0;
  const scheduleDraw = () => { cancelAnimationFrame(pending); pending = requestAnimationFrame(draw); };
  const ticker = setInterval(() => { if (run) scheduleDraw(); }, 1000);
  // Safety net: while a reply is shown as running, check with the server every 10 s - if it ended (or the editor
  // restarted) without us hearing, show what really happened.
  const poll = setInterval(async () => {
    if (!run) return;
    const c = await api.get(`/api/assistant/${E.slug}`).catch(() => null);
    if (c && !(c.running || []).some(r => r.id === run?.id || !run?.id)) resync();
  }, 10000);

  resync();
  drawProvider();
  draw();

  function askAbout(a, text) { about = a; drawCtx(); send(text); }
  return { el, send, build, askAbout, draft: t => { input.value = t; autosize(); input.focus(); input.setSelectionRange(t.length, t.length); }, focus: () => input.focus(),
    destroy: () => { offs.forEach(f => f()); clearInterval(ticker); clearInterval(poll); } };
}
