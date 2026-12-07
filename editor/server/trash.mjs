// Deleting from the editor moves files to the macOS Trash (~/.Trash/Gladframe …), never removes them, and keeps a
// record so the editor can undo right away. Things in use can't be deleted: the music take in use, the effect take in
// use. Deleting an effect mutes its cue() calls (the page's "sound" trims) so the mix doesn't look for a missing file.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { videoDir, readProject, writeProject, readData, writeData } from './videos.mjs';

const TRASH = path.join(os.homedir(), '.Trash');
const records = new Map();   // id -> { slug, moves: [{from, to}], undo: fn }
let seq = 0;
const NAME = /^[a-z0-9][a-z0-9_-]{0,40}$/i, TAG = /^[a-z0-9]{1,3}$/;
const stamp = () => new Date().toTimeString().slice(0, 8).replace(/:/g, '.');

function moveToTrash(slug, label, files) {
  const dir = path.join(TRASH, `Gladframe ${slug} - ${label} ${stamp()}`);
  const moves = [];
  for (const f of files) {
    if (!fs.existsSync(f)) continue;
    const to = path.join(dir, path.relative(videoDir(slug), f) || path.basename(f));
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(f, to);
    moves.push({ from: f, to });
  }
  return { dir, moves };
}
function remember(slug, what, moves, undoExtra) {
  const id = String(++seq);
  records.set(id, { slug, what, moves, undoExtra });
  if (records.size > 50) records.delete(records.keys().next().value);
  return id;
}

export function deleteMusicTake(slug, tag) {
  if (!TAG.test(tag)) throw Object.assign(new Error('bad take name'), { status: 400 });
  if (readProject(slug)?.music?.take === tag) throw Object.assign(new Error(`take ${tag} is in use - use another take first`), { status: 409 });
  const dir = path.join(videoDir(slug), 'audio');
  const files = fs.readdirSync(dir).filter(f => f.startsWith(`music_${tag}.`)).map(f => path.join(dir, f));
  if (!files.length) throw Object.assign(new Error(`no take ${tag}`), { status: 404 });
  const { moves } = moveToTrash(slug, `music take ${tag}`, files);
  return { id: remember(slug, `music take ${tag}`, moves), moved: moves.length };
}

export function deleteEffectTake(slug, name, take) {
  if (!NAME.test(name) || !Number.isInteger(take) || take < 0) throw Object.assign(new Error('bad effect or take'), { status: 400 });
  const infoPath = path.join(videoDir(slug), 'audio', `sfx_${name}.json`);
  const info = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
  if (info.chosen === take) throw Object.assign(new Error(`take ${take} is in use - use another take first`), { status: 409 });
  const raw = path.join(videoDir(slug), 'audio', 'raw');
  const files = fs.existsSync(raw) ? fs.readdirSync(raw).filter(f => f.startsWith(`${name}_${take}.`)).map(f => path.join(raw, f)) : [];
  files.push(path.join(raw, `${name}.png`));           // the strip of all takes is out of date now
  const before = JSON.stringify(info);
  const { moves } = moveToTrash(slug, `${name} take ${take}`, files);
  info.takes = (info.takes || []).filter(t => t.take !== take);
  fs.writeFileSync(infoPath, JSON.stringify(info, null, 1));
  return { id: remember(slug, `${name} take ${take}`, moves, () => fs.writeFileSync(infoPath, before)), moved: moves.length };
}

export function deleteEffect(slug, name) {
  if (!NAME.test(name)) throw Object.assign(new Error('bad effect name'), { status: 400 });
  const dir = path.join(videoDir(slug), 'audio'), raw = path.join(dir, 'raw');
  const files = [...fs.readdirSync(dir).filter(f => f.startsWith(`sfx_${name}.`)).map(f => path.join(dir, f)),
    ...(fs.existsSync(raw) ? fs.readdirSync(raw).filter(f => f === `${name}.png` || f.startsWith(`${name}_`)).map(f => path.join(raw, f)) : [])];
  const proj = readProject(slug), spec = proj?.sfx?.[name];
  const { moves } = moveToTrash(slug, `effect ${name}`, files);
  if (spec) { delete proj.sfx[name]; writeProject(slug, proj, { echo: true }); }
  // mute its cues so the mix doesn't look for the file
  const data = readData(slug);
  let muted = false;
  if (data && !data.sound?.[name]?.mute) { data.sound = { ...(data.sound || {}), [name]: { ...(data.sound?.[name] || {}), mute: true } }; writeData(slug, data, { echo: true }); muted = true; }
  const undo = () => {
    if (spec) { const p = readProject(slug); p.sfx = { ...(p.sfx || {}), [name]: spec }; writeProject(slug, p, { echo: true }); }
    if (muted) { const d = readData(slug); if (d?.sound?.[name]) { delete d.sound[name].mute; if (!Object.keys(d.sound[name]).length) delete d.sound[name]; if (!Object.keys(d.sound).length) delete d.sound; writeData(slug, d, { echo: true }); } }
  };
  return { id: remember(slug, `effect ${name}`, moves, undo), moved: moves.length, muted };
}

export function deleteVideo(slug) {
  const dir = videoDir(slug);
  if (!fs.existsSync(dir)) throw Object.assign(new Error('no such video'), { status: 404 });
  const to = path.join(TRASH, `Gladframe video ${slug} ${stamp()}`);
  fs.renameSync(dir, to);
  return { id: remember(slug, `video ${slug}`, [{ from: dir, to }]), trashed: to };
}

export function undo(id) {
  const r = records.get(id);
  if (!r) throw Object.assign(new Error('nothing to undo (the editor restarted?) - the files are in the Trash'), { status: 404 });
  for (const m of [...r.moves].reverse()) {
    if (fs.existsSync(m.from)) throw Object.assign(new Error(`${path.basename(m.from)} exists again - restore it from the Trash by hand`), { status: 409 });
    fs.mkdirSync(path.dirname(m.from), { recursive: true });
    fs.renameSync(m.to, m.from);
  }
  r.undoExtra?.();
  records.delete(id);
  return { ok: true, restored: r.what };
}
