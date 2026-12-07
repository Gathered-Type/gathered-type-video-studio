// File-backed knowledge. Agents can capture proposals; curated Markdown remains separately editable.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const TOPICS = ['writing', 'layout', 'motion', 'music', 'sound', 'rendering', 'workflow'];
export const REFERENCE_TAGS = ['opening', 'continuity', 'hierarchy', 'development', 'depth', 'rest'];
export const STATUSES = ['observed', 'validated', 'preference', 'superseded'];
export const PROPOSAL_FIELDS = ['topic', 'title', 'appliesTo', 'recommendation', 'evidence', 'versions', 'kind'];
const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const inside = (root, file) => file === root || file.startsWith(root + path.sep);
const text = (value, name, max) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max || value.includes('\0')) throw Error(`${name} must be nonempty text, at most ${max} characters`);
  return value.trim();
};

export function normalizeProposal(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('A lesson proposal must be an object');
  for (const key of Object.keys(input)) if (!PROPOSAL_FIELDS.includes(key)) throw Error(`Unknown proposal field: ${key}`);
  if (!TOPICS.includes(input.topic)) throw Error(`topic must be one of: ${TOPICS.join(', ')}`);
  if (!Array.isArray(input.evidence) || !input.evidence.length || input.evidence.length > 8) throw Error('evidence must contain 1–8 source or observation descriptions');
  const kind = input.kind ?? 'observation';
  if (!['observation', 'preference'].includes(kind)) throw Error('kind must be observation or preference');
  return {
    topic: input.topic, title: text(input.title, 'title', 160), appliesTo: text(input.appliesTo, 'appliesTo', 1200),
    recommendation: text(input.recommendation, 'recommendation', 4000),
    evidence: input.evidence.map(e => text(e, 'evidence entry', 1600)),
    versions: input.versions == null ? 'unknown' : text(input.versions, 'versions', 500), kind,
  };
}

export function parseLesson(content, file = 'lesson.md') {
  const front = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(content);
  if (!front) throw Error(`${file}: missing lesson metadata`);
  const metadata = {};
  for (const line of front[1].split(/\r?\n/)) {
    const m = /^([a-z_]+):\s*(.+)$/.exec(line);
    if (!m || Object.hasOwn(metadata, m[1])) throw Error(`${file}: invalid or duplicate metadata line`);
    metadata[m[1]] = m[2].startsWith('"') ? JSON.parse(m[2]) : m[2];
  }
  if (!SLUG.test(metadata.id || '')) throw Error(`${file}: invalid id`);
  if (!TOPICS.includes(metadata.topic)) throw Error(`${file}: invalid topic`);
  if (!STATUSES.includes(metadata.status)) throw Error(`${file}: invalid status`);
  if (!DATE.test(metadata.recorded || '') || !(metadata.last_verified === 'unknown' || DATE.test(metadata.last_verified || ''))) throw Error(`${file}: invalid recorded/last_verified date`);
  if (!metadata.versions) throw Error(`${file}: versions are required (use unknown if not recorded)`);
  const body = content.slice(front[0].length), title = /^# (.+)$/m.exec(body)?.[1];
  if (!title) throw Error(`${file}: missing title`);
  for (const section of ['Recommendation', 'When it applies', 'Evidence', 'Limits and revalidation']) {
    const m = new RegExp(`^## ${section}\\r?\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'm').exec(body);
    if (!m?.[1].trim()) throw Error(`${file}: missing or empty ${section} section`);
  }
  if (metadata.status === 'validated' && metadata.last_verified === 'unknown') throw Error(`${file}: validated lessons need a verification date`);
  if (metadata.status === 'superseded' && !metadata.superseded_by) throw Error(`${file}: superseded lessons need superseded_by`);
  return { ...metadata, title, path: file };
}

export function createKnowledgeStore(repo) {
  const root = fs.realpathSync(repo);
  // Resolve existing ancestors before making directories; reject symlinks even when their destination is internal.
  function safe(relative, { mkdir = false } = {}) {
    const target = path.resolve(root, relative);
    if (!inside(root, target)) throw Error('Knowledge paths must stay in the repository');
    let current = root;
    for (const segment of path.relative(root, target).split(path.sep).filter(Boolean)) {
      current = path.join(current, segment);
      let stat;
      try { stat = fs.lstatSync(current); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      if (stat?.isSymbolicLink()) throw Error('Knowledge paths cannot use symlinks');
      if (!stat && mkdir) fs.mkdirSync(current);
      else if (!stat) break;
    }
    return target;
  }
  function list({ topic, includeSuperseded = false } = {}) {
    if (topic && !TOPICS.includes(topic)) throw Error('Unknown lesson topic');
    const base = safe('knowledge/lessons'), lessons = [], ids = new Set();
    function walk(dir) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const file = safe(path.relative(root, path.join(dir, entry.name)));
        if (entry.isDirectory()) walk(file);
        else if (entry.name.endsWith('.md')) {
          const relative = path.relative(root, file), lesson = parseLesson(fs.readFileSync(file, 'utf8'), relative);
          if (path.basename(file, '.md') !== lesson.id || path.basename(path.dirname(file)) !== lesson.topic) throw Error(`${relative}: filename and topic folder must match metadata`);
          if (ids.has(lesson.id)) throw Error(`Duplicate lesson id: ${lesson.id}`);
          ids.add(lesson.id); lessons.push(lesson);
        }
      }
    }
    walk(base);
    for (const lesson of lessons) if (lesson.status === 'superseded' && !ids.has(lesson.superseded_by)) throw Error(`${lesson.path}: replacement lesson is missing`);
    return lessons.filter(l => (!topic || l.topic === topic) && (includeSuperseded || l.status !== 'superseded'));
  }
  function capture(input, { video, provider = 'cli' } = {}) {
    if (!SLUG.test(video || '')) throw Error('A valid video slug is required');
    if (!['cli', 'claude', 'openrouter'].includes(provider)) throw Error('Unknown proposal provider');
    const videoPath = safe(`videos/${video}`);
    if (!fs.existsSync(videoPath) || !fs.statSync(videoPath).isDirectory()) throw Error('The source video must exist');
    const proposal = normalizeProposal(input);
    const id = createHash('sha256').update(JSON.stringify({ video, proposal })).digest('hex').slice(0, 24);
    safe('knowledge/inbox', { mkdir: true });
    const relative = `knowledge/inbox/${video}-${id}.json`, file = safe(relative);
    const record = { id, status: 'proposed', recorded: new Date().toISOString(), video, provider, proposal };
    try { fs.writeFileSync(file, JSON.stringify(record, null, 2) + '\n', { flag: 'wx' }); }
    catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const existing = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (existing.video !== video || existing.status !== 'proposed' || JSON.stringify(existing.proposal) !== JSON.stringify(proposal)) throw Error('Existing proposal does not match; it was not overwritten');
      return { path: relative, duplicate: true, status: 'proposed' };
    }
    return { path: relative, duplicate: false, status: 'proposed' };
  }
  function captureFile(relative, { provider = 'cli' } = {}) {
    if (typeof relative !== 'string' || !/^videos\/[a-z0-9][a-z0-9-]{0,62}\/.+\.json$/.test(relative)) throw Error('Capture expects a proposal JSON file inside videos/<slug>/');
    const video = relative.split('/')[1], file = safe(relative), dir = safe(`videos/${video}`);
    if (!inside(dir, file)) throw Error('Proposal file must stay inside its source video');
    if (fs.statSync(file).size > 24000) throw Error('Proposal file is too large');
    return capture(JSON.parse(fs.readFileSync(file, 'utf8')), { video, provider });
  }
  function listReferences({ tag } = {}) {
    if (tag !== undefined && !REFERENCE_TAGS.includes(tag)) throw Error('Unknown reference tag');
    const catalog = JSON.parse(fs.readFileSync(safe('knowledge/references/catalog.json'), 'utf8'));
    if (catalog.schemaVersion !== 1 || !/^[a-f0-9]{40}$/.test(catalog.source?.commit || '') || !DATE.test(catalog.source?.retrieved || '') || !Array.isArray(catalog.references)) throw Error('Invalid reference catalog');
    if (typeof catalog.source.repository !== 'string' || new URL(catalog.source.repository).protocol !== 'https:') throw Error('Invalid reference catalog source');
    const ids = new Set();
    for (const ref of catalog.references) {
      if (!SLUG.test(ref.id || '') || ids.has(ref.id)) throw Error('Invalid or duplicate reference id');
      ids.add(ref.id);
      text(ref.title, 'reference title', 160); text(ref.creator, 'reference creator', 100);
      if (!Array.isArray(ref.tags) || !ref.tags.length || ref.tags.some(t => !REFERENCE_TAGS.includes(t))) throw Error(`${ref.id}: invalid reference tags`);
      if (ref.inspection !== 'sampled-frames' || !DATE.test(ref.reviewed || '')) throw Error(`${ref.id}: invalid inspection metadata`);
      const source = ref.source;
      if (!source || !Number.isFinite(source.duration) || source.duration <= 0 || !Number.isInteger(source.width) || source.width <= 0 || !Number.isInteger(source.height) || source.height <= 0) throw Error(`${ref.id}: invalid media metadata`);
      for (const key of ['post', 'page', 'media']) {
        if (typeof source[key] !== 'string' || new URL(source[key]).protocol !== 'https:') throw Error(`${ref.id}: invalid source URL`);
      }
      if (!Array.isArray(ref.sampleTimes) || ref.sampleTimes.length !== 12 || ref.sampleTimes[0] !== 0 || ref.sampleTimes.some((t, i) => !Number.isFinite(t) || t < 0 || t >= source.duration || (i > 0 && t <= ref.sampleTimes[i - 1]))) throw Error(`${ref.id}: invalid frame samples`);
      // No catalog entry can redirect the assistant into another repository file or symlink.
      if (ref.path !== `knowledge/references/${ref.id}.md` || ref.frames !== `knowledge/references/frames/${ref.id}.jpg`) throw Error(`${ref.id}: invalid reference paths`);
      const card = fs.readFileSync(safe(ref.path), 'utf8');
      for (const section of ['Evidence inspected', 'Useful principle', 'When it applies', 'Do not copy', 'Review question']) {
        const match = new RegExp(`^## ${section}\\r?\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'm').exec(card);
        if (!match?.[1].trim()) throw Error(`${ref.id}: missing or empty ${section}`);
      }
      const bytes = fs.readFileSync(safe(ref.frames));
      if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || !/^[a-f0-9]{64}$/.test(ref.frameSha256 || '') || createHash('sha256').update(bytes).digest('hex') !== ref.frameSha256) throw Error(`${ref.id}: reference frames are missing, invalid, or changed`);
    }
    // Return only discovery metadata. Source notes and visual evidence are loaded selectively.
    return catalog.references.filter(r => !tag || r.tags.includes(tag)).map(({ id, title, creator, tags, path, frames, reviewed, inspection }) => ({ id, title, creator, tags, path, frames, reviewed, inspection }));
  }
  return { list, capture, captureFile, listReferences };
}
