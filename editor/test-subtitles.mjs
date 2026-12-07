// Render an imported Khmer transcript through the editor API, then correct and re-export it.
// Requires the normal editor dependencies and python3 tools/subtitles.py --setup. No model download.
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gladframe-subtitle-test-'));
const port = process.argv[2] ?? '43971';
const base = 'http://127.0.0.1:' + port;
const source = path.join(dir, 'speech.mp4');
const server = spawn(process.execPath, ['editor/server.mjs', port], {
  env: {...process.env, GLADFRAME_EDITOR_STATE: dir}, stdio: ['ignore', 'pipe', 'inherit'],
});
const stopped = once(server, 'exit');

async function api(url, options) {
  const response = await fetch(base + url, options);
  const result = await response.json();
  assert.ok(response.ok, result.error || response.statusText);
  return result;
}

async function render(project, style, words, language = 'km') {
  const url = '/api/subtitles/' + project.id;
  await api(url + '/render', {method: 'POST', headers: {'content-type': 'application/json'},
    body: JSON.stringify({style, words, language, expectedResult: project.result?.id ?? null})});
  const until = Date.now() + 90000;
  while (Date.now() < until) {
    const next = await api(url);
    if (next.status !== 'running') {
      assert.equal(next.status, 'done', next.error);
      return next;
    }
    await delay(200);
  }
  throw new Error('Subtitle render timed out');
}

try {
  await Promise.race([once(server.stdout, 'data'), stopped.then(() => { throw new Error('Editor could not start'); })]);
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=black:size=360x640:rate=15',
    '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '2', '-c:v', 'libx264', '-c:a', 'aac', source]);
  const uploaded = await api('/api/subtitles/upload?name=speech.mp4', {method: 'POST',
    headers: {'content-type': 'video/mp4'}, body: await fs.readFile(source)});
  // Model tokens can split a Khmer syllable. A zero-width break must not become a visible space.
  const runs = [[{text: ' សួ', startMs: 200, endMs: 350}, {text: 'ស្តី', startMs: 350, endMs: 600},
    {text: '\u200bពិភពលោក', startMs: 650, endMs: 1250}]];
  const words = JSON.parse(execFileSync(process.execPath, ['tools/subtitle-segments.mjs'], {
    input: JSON.stringify({language: 'km', runs}),
  }));
  assert.deepEqual(words, [
    {text: 'សួស្តី', startMs: 200, endMs: 600, spaceBefore: true},
    {text: 'ពិភពលោក', startMs: 650, endMs: 1250, spaceBefore: false},
  ]);
  const timings = {version: 1, language: 'km', words};
  const first = await render(uploaded, 'karaoke', timings);
  const response = await fetch(base + first.result.srtUrl);
  const srt = await response.text();
  assert.ok(srt.includes('សួស្តីពិភពលោក'), srt);
  const video = path.join(dir, 'export.mp4');
  await fs.writeFile(video, Buffer.from(await (await fetch(base + first.result.videoUrl)).arrayBuffer()));
  const {streams} = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', video]));
  assert.ok(streams.some(s => s.codec_type === 'audio'));
  assert.ok(streams.some(s => s.width === 360 && s.height === 640));
  const pixels = execFileSync('ffmpeg', ['-v', 'error', '-ss', '0.8', '-i', video, '-frames:v', '1',
    '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
  assert.ok(pixels.some(p => p > 130), 'The encoded frame should contain visible subtitles');

  const edit = await api(first.result.wordsUrl);
  edit.words[1].text = 'កម្ពុជា';
  const second = await render(first, 'cinema', edit);
  assert.notEqual(first.result.id, second.result.id);
  assert.match(await (await fetch(base + second.result.srtUrl)).text(), /កម្ពុជា/);
  assert.equal(await (await fetch(base + first.result.srtUrl)).text(), srt);

  const fillerUrl = '/api/subtitles/fillers/km';
  const setFiller = action => api(fillerUrl, {method: 'PUT', headers: {'content-type': 'application/json'},
    body: JSON.stringify({action, phrase: 'អឺ'})});
  await setFiller('add');
  assert.deepEqual((await api('/api/subtitles/fillers/en')).phrases, []);
  const tagged = {version: 1, language: 'km', words: [
    {text: 'អឺ', startMs: 100, endMs: 400},
    {text: 'កម្ពុជា', startMs: 450, endMs: 950},
    {text: 'អឺ', startMs: 1000, endMs: 1400, fillerOverride: 'keep'},
    {text: 'ហើយ', startMs: 1450, endMs: 1800, fillerOverride: 'hide'},
  ]};
  const third = await render(second, 'bottom', tagged, 'auto');
  const filtered = await api(third.result.wordsUrl);
  assert.deepEqual(filtered.words.map(w => w.hiddenAsFiller), [true, false, false, true]);
  const filteredSrt = await (await fetch(base + third.result.srtUrl)).text();
  assert.equal(filteredSrt.match(/អឺ/g)?.length, 1);
  assert.ok(!filteredSrt.includes('ហើយ'));
  await fs.writeFile(video, Buffer.from(await (await fetch(base + third.result.videoUrl)).arrayBuffer()));
  const hiddenFrame = execFileSync('ffmpeg', ['-v', 'error', '-ss', '0.25', '-i', video, '-frames:v', '1',
    '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
  assert.ok(hiddenFrame.every(p => p < 30), 'Tagged filler should have no visible caption');

  await setFiller('remove');
  const fourth = await render(third, 'bottom', filtered, 'auto');
  const restored = await api(fourth.result.wordsUrl);
  assert.deepEqual(restored.words.map(w => w.hiddenAsFiller), [false, false, false, true]);
  for (const w of restored.words) w.fillerOverride = 'hide';
  const fifth = await render(fourth, 'bottom', restored, 'auto');
  assert.equal(await (await fetch(base + fifth.result.srtUrl)).text(), '');
  assert.equal((await api(fifth.result.wordsUrl)).words.length, tagged.words.length);
  assert.equal(await (await fetch(base + third.result.srtUrl)).text(), filteredSrt);
  console.log('Khmer subtitles, previous exports, language lists, reversible filler tags and empty exports passed.');
} finally {
  server.kill();
  await stopped;
  await fs.rm(dir, {recursive: true, force: true});
}
