// Inspect curated lessons, validate their structure, or capture a proposal from a video.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeStore } from '../lib/knowledge.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const store = createKnowledgeStore(repo);
const [command, arg] = process.argv.slice(2);
try {
  if (command === 'list') console.log(JSON.stringify(store.list({ topic: arg }), null, 2));
  else if (command === 'references') console.log(JSON.stringify(store.listReferences({ tag: arg }), null, 2));
  else if (command === 'capture') console.log(JSON.stringify(store.captureFile(arg, { provider: process.env.CLAUDE_CODE_ENTRYPOINT ? 'claude' : 'cli' }), null, 2));
  else if (command === 'check') {
    const lessons = store.list({ includeSuperseded: true });
    const references = store.listReferences();
    console.log(`${lessons.length} lessons: metadata, sections, ids, topics, and supersession links pass.`);
    console.log(`${references.length} references: provenance, sections, scoped paths, samples, and frame hashes pass.`);
  } else throw Error('Usage: node tools/knowledge.mjs list [topic] | references [tag] | capture videos/<slug>/lesson.json | check');
} catch (e) {
  console.error(e.message); process.exitCode = 1;
}
