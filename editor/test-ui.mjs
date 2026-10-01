// Smoke test for the editor UI: loads pages in headless Chrome, screenshots them and reports page errors.
//   node editor/test-ui.mjs [baseUrl] [outDir] [steps...]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base = 'http://localhost:3351', out = '/tmp', ...steps] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, args: ['--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 1600, height: 1000, deviceScaleFactor: 1 } });
const page = await browser.newPage();
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('requestfailed', r => { if (!r.url().includes('/api/events') && !/\.(mp4|wav|flac|mp3)/.test(r.url())) errors.push('failed: ' + r.url() + ' ' + r.failure()?.errorText); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (const step of steps.length ? steps : ['home', 'editor']) {
  const [name, arg] = step.split(':');
  if (name === 'home') { await page.goto(base + '/#/', { waitUntil: 'networkidle2' }); await sleep(800); }
  else if (name === 'editor') { await page.goto(base + '/#/v/' + (arg || 'welcome'), { waitUntil: 'networkidle2' }); await page.waitForFunction(() => document.querySelector('.stage-loading')?.hidden || document.querySelector('.stage-empty'), { timeout: 30000 }).catch(() => errors.push('preview never loaded')); await sleep(2500); }
  else if (name === 'tab') { await page.evaluate(t => [...document.querySelectorAll('.tabs button')].find(b => b.textContent.trim() === t)?.click(), arg); await sleep(1500); }
  else if (name === 'click') { await page.evaluate(sel => document.querySelector(sel)?.click(), arg); await sleep(1200); }
  else if (name === 'wait') { await sleep(+arg); }
  else if (name === 'eval') { console.log('eval:', await page.evaluate(arg)); continue; }
  const file = `${out}/${name}${arg ? '-' + arg.replace(/[^\w-]/g, '') : ''}.png`;
  await page.screenshot({ path: file });
  console.log('shot', file);
}
const errs = await page.evaluate(() => window.__errs || []);
const allErrors = [...errors, ...errs];
console.log(JSON.stringify({ errors: allErrors }, null, 1));
process.exitCode = allErrors.length ? 1 : 0;
await browser.close();
