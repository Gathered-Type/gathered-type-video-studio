// Settings navigation and saves, with writes intercepted so workspace preferences and keys stay untouched.
//   node editor/test-settings.mjs [baseUrl] [screenshotDir]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const [base = 'http://localhost:3351', out = '/tmp/gladframe-settings'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
let settings = await fetch(`${base}/api/settings`).then(r => r.json());
settings.showStartupWizard = false;
settings.keys = settings.keys.map(k => ({ ...k, set: false }));
const writes = [], requests = [], errors = [];
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, defaultViewport: { width: 1440, height: 1000 },
});
try {
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request', async req => {
    const url = new URL(req.url()), path = url.pathname;
    requests.push(path);
    const respond = body => req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path === '/api/settings') {
      if (req.method() === 'PUT') {
        const patch = JSON.parse(req.postData());
        writes.push(patch); settings = { ...settings, ...patch };
      }
      return respond(settings);
    }
    if (path === '/api/keys' && req.method() === 'PUT') {
      const patch = JSON.parse(req.postData());
      writes.push(patch);
      settings = { ...settings, keys: settings.keys.map(k => k.name === patch.name ? { ...k, set: !!patch.value } : k) };
      return respond(settings);
    }
    if (path === '/api/fonts/google') return respond(['Kantumruy Pro', 'Noto Sans Khmer'].map((family, i) => ({
      family, subsets: ['khmer', 'latin'], weights: [400, 700], popularity: i, category: 'sans-serif',
    })));
    if (path === '/api/fonts/custom') return respond([]);
    if (path === '/api/fonts/pairs') return respond({ lines: null, last: null });
    if (path === '/api/openrouter/models') return respond([{ id: 'test/model', name: 'Test model', in: 1, out: 2, image: true }]);
    if (url.hostname === 'fonts.googleapis.com') return req.respond({ status: 200, contentType: 'text/css', body: '' });
    // Any unexpected mutation fails locally, rather than reaching the real server.
    if (!['GET', 'HEAD'].includes(req.method())) {
      errors.push(`Unexpected write: ${req.method()} ${path}`);
      return req.respond({ status: 400, contentType: 'application/json', body: '{"error":"Unexpected test write"}' });
    }
    return req.continue();
  });
  const active = () => page.$eval('.settings-tab[aria-selected=true]', e => e.dataset.section);
  const select = async id => {
    await page.click(`#settings-tab-${id}`);
    await page.waitForFunction(id => document.querySelector('.settings-panel')?.getAttribute('aria-labelledby') === `settings-tab-${id}`, {}, id);
  };
  const change = async (selector, value) => {
    const n = writes.length;
    await page.$eval(selector, (el, value) => { el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); }, value);
    await page.waitForNetworkIdle({ idleTime: 100 });
    assert.equal(writes.length, n + 1, `Saved ${selector}`);
  };
  const shot = async name => {
    await page.evaluate(async () => {
      document.querySelector('#toasts').replaceChildren();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    await page.screenshot({ path: `${out}/${name}.png` });
  };
  const fits = async () => {
    const problems = await page.evaluate(() => {
      const box = document.querySelector('.settings-modal'), panel = document.querySelector('.settings-panel');
      const r = box.getBoundingClientRect();
      return [r.left < 0 || r.right > innerWidth ? 'dialog exceeds viewport' : '',
        r.top < 0 || r.bottom > innerHeight ? 'dialog exceeds viewport height' : '',
        panel.scrollWidth > panel.clientWidth + 1 ? 'panel overflows horizontally' : ''].filter(Boolean);
    });
    assert.deepEqual(problems, [], `Layout at ${page.viewport().width}px, ${await active()}`);
  };

  await page.goto(base, { waitUntil: 'networkidle2' });
  await page.click('button[title="Settings"]');
  await page.waitForSelector('.settings-logos');
  assert.equal(await active(), 'brand');
  assert.equal(await page.$$eval('[role=tabpanel]', els => els.length), 1);
  assert(!requests.includes('/api/fonts/google'), 'Fonts are not loaded before their tab opens');
  await change('.settings-fields input', 'Test ministry');
  assert.equal(writes.at(-1).organizationName, 'Test ministry');
  await shot('desktop-brand');

  await select('writing');
  await change('.settings-panel label.field:nth-of-type(2) input', 'Test audience');
  assert.equal(writes.at(-1).audience, 'Test audience');
  await select('brand'); await select('writing');
  assert.equal(await page.$eval('.settings-panel label.field:nth-of-type(2) input', e => e.value), 'Test audience');
  await shot('desktop-writing');

  await select('reading');
  await change('.settings-panel input[type=number]', '14');
  assert.equal(Object.values(writes.at(-1).readingCps).includes(14), true);
  await page.click('.settings-details summary');
  assert.equal(await page.$eval('.settings-details', e => e.open), true);
  await page.focus('.settings-panel input[type=number]');
  await change('.settings-panel input[type=number]', '15');
  assert.equal(await page.$eval('.settings-panel input[type=number]', e => e === document.activeElement), true, 'Reading saves keep focus');
  await shot('desktop-reading');

  await select('fonts');
  await page.waitForSelector('.fontcard');
  assert(requests.includes('/api/fonts/google'));
  await page.click('.fontcard input');
  await page.waitForNetworkIdle({ idleTime: 100 });
  assert(writes.at(-1).fonts);
  await page.type('.settings-font-tools input', 'Kantumruy');
  await select('music'); await select('fonts');
  assert.equal(await page.$eval('.settings-font-tools input', e => e.value), 'Kantumruy');
  await shot('desktop-fonts');

  await select('music');
  await page.$$eval('.settings-panel .seg button', buttons => buttons.find(b => b.textContent === 'Timeless').click());
  await page.waitForNetworkIdle({ idleTime: 100 });
  assert.equal(writes.at(-1).musicFeel, 'timeless');
  await change('.settings-panel select', '2');
  assert.equal(writes.at(-1).musicTakes, 2);
  await shot('desktop-music');

  await select('assistant');
  await page.$$eval('.settings-panel .seg button', buttons => buttons.find(b => b.textContent === 'OpenRouter').click());
  await page.waitForSelector('#or-models');
  await change('.settings-panel input', 'test/model');
  assert.equal(writes.at(-1).openrouterModel, 'test/model');
  await shot('desktop-assistant');
  await page.click('.settings-panel .callout button');
  assert.equal(await active(), 'keys', 'Assistant setup links to API keys');
  await page.type('.keyrow input', 'test-key-never-sent-to-server');
  await page.click('.keyrow .kform button');
  await page.waitForFunction(() => document.querySelector('.keyrow .chip')?.textContent === 'Set');
  assert.equal(writes.at(-1).name, 'OPENROUTER_API_KEY');
  await shot('desktop-keys');

  // Arrow keys activate categories; Home/End work; dialog focus wraps and returns to its opener.
  await page.focus('#settings-tab-keys'); await page.keyboard.press('Home');
  assert.equal(await active(), 'brand');
  await page.keyboard.press('ArrowDown'); assert.equal(await active(), 'guide');
  await page.keyboard.press('ArrowDown'); assert.equal(await active(), 'writing');
  await page.keyboard.press('End'); assert.equal(await active(), 'keys');
  await page.focus('.modal-foot button'); await page.keyboard.press('Tab');
  assert.equal(await page.$eval('.modal-head button', e => e === document.activeElement), true);
  await page.keyboard.down('Shift'); await page.keyboard.press('Tab'); await page.keyboard.up('Shift');
  assert.equal(await page.$eval('.modal-foot button', e => e === document.activeElement), true);
  await page.keyboard.press('Escape'); await page.waitForSelector('.settings-modal', { hidden: true });
  assert.equal(await page.$eval('button[title="Settings"]', e => e === document.activeElement), true);
  await page.click('button[title="Settings"]'); await page.waitForSelector('.settings-modal');
  assert.equal(await active(), 'keys', 'Last category is remembered');
  await page.keyboard.press('Escape');
  await page.evaluate(async () => { const { openSettings } = await import('/app/js/settings.js'); void openSettings('assistant'); });
  await page.waitForSelector('.settings-modal'); assert.equal(await active(), 'assistant', 'Contextual entry overrides the remembered tab');

  const ids = ['brand', 'guide', 'writing', 'reading', 'fonts', 'music', 'assistant', 'keys'];
  for (const width of [1440, 960, 680, 390, 320]) {
    await page.setViewport({ width, height: width < 700 ? 844 : 1000 });
    for (const id of ids) {
      await select(id); await fits();
      assert.equal(await page.$$eval('.settings-tab[aria-selected=true]', els => els.length), 1);
      if (width === 390) await shot(`mobile-${id}`);
    }
  }
  assert.equal(await page.$eval('.settings-nav', e => e.getAttribute('aria-orientation')), 'horizontal');
  assert.deepEqual(errors, []);
  console.log(`PASS: all 8 categories, keyboard navigation, focus, persistence, contextual entry, and mocked saves; layouts at 5 widths. Screenshots: ${out}`);
} finally {
  await browser.close();
}
