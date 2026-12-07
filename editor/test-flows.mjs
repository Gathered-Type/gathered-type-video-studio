// Interaction tests for the editor on a scratch copy of a video (never run it on a real one: it edits the page).
//   node editor/test-flows.mjs http://localhost:3351 zz-test /tmp/shots
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, slug, out] = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  args: ['--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 1600, height: 1000 } });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error' && !/draft\.mp4/.test(m.text())) errors.push('console: ' + m.text()); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const shot = async n => { await page.screenshot({ path: `${out}/${n}.png` }); console.log('shot', n); };
const html = () => fs.readFileSync(`videos/${slug}/index.html`, 'utf8');
const block = () => JSON.parse(html().match(/<script type="application\/json" id="video">\n?([\s\S]*?)\n?<\/script>/)[1]);
const ok = (c, msg) => console.log((c ? 'PASS ' : 'FAIL ') + msg);

await page.goto(`${base}/#/v/${slug}`, { waitUntil: 'networkidle2' });
await page.waitForFunction(() => document.querySelector('.stage-loading')?.hidden, { timeout: 30000 });
await sleep(1500);

// 1. text edit -> live preview -> autosave -> undo
const before = block().text.hook[1];
await page.evaluate(() => { const t = [...document.querySelectorAll('.tabs button')].find(b => b.textContent.includes('Edit')); t.click(); });
await sleep(300);
const inp = await page.$('input.line-in[data-key="hook"][data-line="1"]');
await inp.click({ clickCount: 3 });
await inp.type('សាកល្បង');
await sleep(400);
const previewText = await page.evaluate(() => document.querySelector('.phone iframe').contentDocument.querySelector('[data-t="hook.1"]').textContent);
ok(previewText === 'សាកល្បង', `preview shows the typed text (${previewText})`);
await sleep(2500);
ok(block().text.hook[1] === 'សាកល្បង', 'autosaved to index.html');
await shot('flow-text');
await page.evaluate(() => document.activeElement.blur());
await page.keyboard.down('Meta'); await page.keyboard.press('z'); await page.keyboard.up('Meta');
await sleep(2500);
ok(block().text.hook[1] === before, 'undo restored the text on disk');

// 2. drag the start of scene 3 one beat later on the timeline
const s3 = block().scenes[2].start;
const handles = await page.$$('.lane-scenes .handle');
const hb = await handles[1].boundingBox();
const pxPerBeat = await page.evaluate(() => { const r = document.querySelector('.lane-scenes').getBoundingClientRect(); return r.width / Math.max(30, 29.9 + 0.4) * 0.7501; });
await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
await page.mouse.down();
await page.mouse.move(hb.x + hb.width / 2 + pxPerBeat * 0.5, hb.y + 10, { steps: 4 });
await page.mouse.move(hb.x + hb.width / 2 + pxPerBeat * 1.05, hb.y + 10, { steps: 4 });
await page.mouse.up();
await sleep(2500);
ok(block().scenes[2].start === s3 + 1, `scene 3 moved from beat ${s3} to ${block().scenes[2].start}`);
await shot('flow-drag');
await page.keyboard.down('Meta'); await page.keyboard.press('z'); await page.keyboard.up('Meta');
await sleep(2500);
ok(block().scenes[2].start === s3, 'undo moved it back');

// 3. sound trim
await page.evaluate(() => [...document.querySelectorAll('.tabs button')].find(b => b.textContent.includes('Sound')).click());
await sleep(500);
await page.evaluate(() => { const r = document.querySelector('.sound input[type=range]'); r.value = '-6'; r.dispatchEvent(new Event('input', { bubbles: true })); });
await sleep(2500);
const snd = block().sound;
ok(snd && Object.values(snd)[0]?.db === -6, `sound trim saved: ${JSON.stringify(snd)}`);
const cueGain = await page.evaluate(() => document.querySelector('.phone iframe').contentWindow.CUES.find(c => c.name === 'tick')?.gain);
ok(Math.abs(cueGain - 0.36 * Math.pow(10, -6 / 20)) < 0.001, `cue() applies the trim (tick gain ${cueGain})`);
await shot('flow-sound');

// 4. readability check from the Checks panel
await page.evaluate(() => [...document.querySelectorAll('.tabs button')].find(b => b.textContent.includes('Checks')).click());
await sleep(300);
await page.evaluate(() => [...document.querySelectorAll('.sec button')].find(b => b.textContent.includes('Run')).click());
await page.waitForFunction(() => document.querySelector('.sec table.t'), { timeout: 90000 }).catch(() => {});
ok(await page.$('.sec table.t'), 'readcheck result table shown');
await shot('flow-checks');

// 5. measure the music take (bars table)
await page.evaluate(() => [...document.querySelectorAll('.tabs button')].find(b => b.textContent.includes('Music')).click());
await sleep(300);
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('Measure the take'))?.click());
await page.waitForFunction(() => [...document.querySelectorAll('table.t th')].some(t => t.textContent === 'Drop'), { timeout: 60000 }).catch(() => {});
ok(await page.evaluate(() => [...document.querySelectorAll('table.t th')].some(t => t.textContent === 'Drop')), 'bars table after measuring');
await shot('flow-music');

// 6. typing keeps focus through autosave and the server's word-boundary pass
await page.evaluate(() => [...document.querySelectorAll('.tabs button')].find(b => b.textContent.includes('Edit')).click());
await sleep(400);
const q = await page.$('input.line-in[data-key="hook"][data-line="0"]');
await q.click({ clickCount: 3 });
await q.type('រៀងរាល់ថ្ងៃ');
await sleep(3500);
ok(await page.evaluate(() => document.activeElement?.dataset?.key === 'hook'), 'the text box still has focus after the save');
await page.keyboard.type(' ក');
await sleep(300);
ok(await page.evaluate(() => document.activeElement?.value?.endsWith(' ក')), 'typing continues in the same box');
await page.evaluate(() => document.activeElement.blur());
await sleep(2500);

// 7. a change on disk (the assistant) while there are unsaved edits -> banner, load theirs, ⌘Z brings ours back
const q2 = await page.$('input.line-in[data-key="hook"][data-line="2"]');
await q2.click({ clickCount: 3 });
await q2.type('ផ្ទាល់ខ្លួន');
await page.evaluate(() => document.activeElement.blur());
{ const h0 = html(), d = block(); d.scenes[1].name = 'Changed on disk';
  fs.writeFileSync(`videos/${slug}/index.html`, h0.replace(/(<script type="application\/json" id="video">\n?)[\s\S]*?(\n?<\/script>)/, (m, a, z) => a + JSON.stringify(d, null, 2) + z)); }
await page.waitForFunction(() => !document.querySelector('.banner')?.hidden, { timeout: 8000 }).catch(() => {});
ok(await page.evaluate(() => !document.querySelector('.banner').hidden), 'the conflict banner shows');
await sleep(1600);
ok(block().scenes[1].name === 'Changed on disk', 'autosave did not overwrite the disk change');
await page.evaluate(() => [...document.querySelectorAll('.banner button')].find(b => b.textContent.includes('Load')).click());
await sleep(800);
ok(await page.evaluate(() => [...document.querySelectorAll('.lane-scenes .scene .n')].some(n => n.textContent === 'Changed on disk')), 'the new version is loaded');
await page.keyboard.down('Meta'); await page.keyboard.press('z'); await page.keyboard.up('Meta');
await sleep(2500);
ok(block().text.hook[2] === 'ផ្ទាល់ខ្លួន', 'one undo brings the unsaved edit back (and saves it)');
await shot('flow-conflict');

console.log(JSON.stringify({ errors: [...errors, ...(await page.evaluate(() => window.__errs))] }, null, 1));
await browser.close();
