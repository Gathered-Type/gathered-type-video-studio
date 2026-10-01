// Assistant round trip on a scratch video: send a message from the chat panel, wait for the reply, report.
//   node editor/test-ai.mjs http://localhost:3351 zz-test /tmp/shots "message"
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [base, slug, out, message] = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, defaultViewport: { width: 1600, height: 1000 } });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
const sleep = ms => new Promise(r => setTimeout(r, ms));
await page.goto(`${base}/#/v/${slug}`, { waitUntil: 'networkidle2' });
await page.waitForFunction(() => document.querySelector('.stage-loading')?.hidden, { timeout: 30000 });
await sleep(800);
await page.type('.composer textarea', message);
await page.keyboard.press('Enter');
const t0 = Date.now();
await sleep(4000);
await page.screenshot({ path: `${out}/ai-running.png` });
await page.waitForFunction(() => !document.querySelector('.ai-status'), { timeout: 600000, polling: 1000 });
await sleep(3000);
await page.screenshot({ path: `${out}/ai-done.png` });
const log = await page.evaluate(() => document.querySelector('.ai-log').innerText);
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s\n---\n${log.slice(-1500)}\n---`);
console.log(JSON.stringify({ errors: [...errors, ...(await page.evaluate(() => window.__errs))] }));
await browser.close();
