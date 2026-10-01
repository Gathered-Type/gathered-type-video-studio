// Screenshot of the visual directions preview: node experiments/visual-styles/shot.mjs
import puppeteer from 'puppeteer-core';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname);
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--allow-file-access-from-files'] });
const p = await b.newPage();
await p.setViewport({ width: 1340, height: 900, deviceScaleFactor: 1 });
await p.goto('file://' + path.join(here, 'index.html'), { waitUntil: 'networkidle0' });
await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: path.join(here, 'sheet.png'), fullPage: true });
await b.close();
console.log('wrote', path.join(here, 'sheet.png'));
