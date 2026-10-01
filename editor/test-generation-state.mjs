// Exercise generation feedback with intercepted assistant requests: no model calls or workspace writes.
// node editor/test-generation-state.mjs [baseUrl] [screenshotDir]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const [base = 'http://localhost:3351', out = '/tmp/gladframe-generation-state'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const slug = 'zz-generation-state', errors = [];
let running = false, hasPage = false, rejectSend = false, sends = 0;
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, defaultViewport: { width: 1600, height: 1000 },
});
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluateOnNewDocument(() => {
    window.EventSource = class {
      constructor() { window.__testEvents = this; setTimeout(() => this.onopen?.(), 0); }
      close() {}
    };
    localStorage.setItem('ed:ai', '1'); localStorage.setItem('ed:tab', 'render');
  });
  await page.setRequestInterception(true);
  page.on('request', req => {
    const url = new URL(req.url()), p = url.pathname;
    const json = (body, status = 200) => req.respond({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (p === `/api/videos/${slug}`) return json({
      status: { title: 'Generation state test', article: true, page: hasPage, music: {}, url: 'https://example.org/article' },
      data: hasPage ? { fps: 30, duration: 5, language: 'en', beat: { phase: 0, period: 0.5 }, scenes: [{ id: 's1', start: 0, name: 'Preview' }], text: {}, labels: {} } : null,
      project: null, takes: [], sounds: {}, caption: 'Read the full article',
    });
    if (p === `/api/assistant/${slug}`) {
      if (req.method() === 'POST') {
        sends++;
        if (rejectSend) return json({ error: 'Test: assistant unavailable' }, 400);
        running = true; return json({ run: 'test-run' });
      }
      return json({ items: [], running: running ? [{ id: 'test-run', started: Date.now(), parts: [] }] : [] });
    }
    if (p === '/api/jobs') return json([]);
    if (p === `/videos/${slug}/index.html`) return req.respond({ status: 200, contentType: 'text/html', body: `<!doctype html><html lang="en"><body style="background:#17171b;color:white"><h1>First preview ready</h1><script>const DURATION=5;window.ready=Promise.resolve();window.CUES=[];window.setVideo=()=>{};window.renderFrame=()=>{};</script></body></html>` });
    if (url.hostname === 'fonts.googleapis.com') return req.respond({ status: 200, contentType: 'text/css', body: '' });
    if (!['GET', 'HEAD'].includes(req.method())) {
      errors.push(`Unexpected write: ${req.method()} ${p}`); return json({ error: 'Unexpected test write' }, 400);
    }
    return req.continue();
  });
  const event = e => page.evaluate(e => window.__testEvents.onmessage({ data: JSON.stringify(e) }), { slug, run: 'test-run', ...e });
  const waitBusy = () => page.waitForSelector('.stage-generating');
  const waitIdle = () => page.waitForFunction(() => document.querySelector('.stage-empty h2')?.textContent === 'No composition yet');
  const checkBusy = async () => {
    await waitBusy();
    assert.equal(await page.$eval('.stage-generating h2', e => e.textContent), 'Creating your video');
    assert.equal(await page.$eval('.stage-generating', e => e.getAttribute('role')), 'status');
    assert.equal(await page.$eval('.stage-empty', e => !!e.querySelector('button')), false);
    assert.equal(await page.$eval('.top .pill', e => e.textContent), 'Creating video…');
    assert.equal(await page.$eval('.stage-generating', e => { const r = e.getBoundingClientRect(), s = e.parentElement.getBoundingClientRect(); return r.left >= s.left && r.right <= s.right; }), true);
  };
  await page.goto(`${base}/#/v/${slug}`, { waitUntil: 'networkidle2' });
  await waitIdle();
  await page.click('.stage-empty button');
  await checkBusy(); assert.equal(sends, 1);
  await page.screenshot({ path: `${out}/desktop-generating.png` });
  running = false; await event({ type: 'ai:done', cancelled: true }); await waitIdle();
  rejectSend = true; await page.click('.stage-empty button'); await waitIdle(); assert.equal(sends, 2);
  rejectSend = false; running = true;
  await page.reload({ waitUntil: 'networkidle2' }); await checkBusy();
  await page.setViewport({ width: 1100, height: 800 }); await checkBusy();
  await page.screenshot({ path: `${out}/compact-generating.png` });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  assert.equal(await page.$eval('.stage-generation-spinner .spin', e => getComputedStyle(e).animationName), 'none');
  // A missed completion after reconnect should restore the idle state too.
  running = false; await event({ type: 'connection', up: true, again: true }); await waitIdle();
  running = true; await event({ type: 'ai:start' }); await checkBusy();
  // The first file appears while the assistant continues working: show the preview immediately.
  hasPage = true; await event({ type: 'files:changed', files: ['index.html'] });
  await page.waitForFunction(() => !document.querySelector('.stage-empty') && document.querySelector('.stage-loading')?.hidden);
  assert.equal(await page.$eval('.phone', e => e.hidden), false);
  assert.equal(await page.$eval('.top .pill', e => e.textContent), 'Saved');
  assert.deepEqual(errors, []);
  console.log('Generation feedback passes: start, cancellation, send failure, reload, reconnect, preview handoff and reduced motion.');
  console.log(`Screenshots: ${out}`);
} finally { await browser.close(); }
