// Fetch an article into a video folder, without a visible browser window:
//   node tools/fetch_article.mjs https://example.org/article/ videos/article      (tools/fetch_article.sh does the same)
// Writes article.json, article.txt (keeps the zero-width spaces that mark Khmer word boundaries - copy on-screen lines
// from here so wrapping and line breaks respect them), article.plain.txt (without them, for searching), headings.txt
// and og.png (the 1920x1080 cover image).
// Some ministry sites sit behind Cloudflare. Headless Chrome usually passes once it does not announce itself;
// if a challenge remains, the fetch retries with a normal Chrome window parked off-screen.
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [url, dir] = process.argv.slice(2);
if (!url || !dir) { console.error('usage: node tools/fetch_article.mjs <article-url> <video-dir>'); process.exit(1); }
fs.mkdirSync(dir, { recursive: true });
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const challenged = t => /just a moment|attention required|checking your browser/i.test(t);

async function read(headless) {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: headless ? 'new' : false,
    args: ['--disable-blink-features=AutomationControlled', '--window-size=1280,900', ...(headless ? [] : ['--window-position=-2600,-2600'])] });
  try {
    const page = await browser.newPage();
    await page.setUserAgent((await browser.userAgent()).replace('HeadlessChrome', 'Chrome'));
    await page.evaluateOnNewDocument(() => { Object.defineProperty(navigator, 'webdriver', { get: () => undefined }); });
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    for (let i = 0; i < 25 && challenged(await page.title()); i++) await new Promise(r => setTimeout(r, 1000));
    if (challenged(await page.title())) return null;
    await page.waitForSelector('article, main', { timeout: 15000 }).catch(() => {});
    const data = await page.evaluate(() => ({
      url: location.href,
      title: document.title,
      language: document.documentElement.lang || document.querySelector('meta[http-equiv="content-language"]')?.content || '',
      h1: [...document.querySelectorAll('h1')].map(h => h.innerText),
      article: (document.querySelector('article') || document.querySelector('main') || document.body).innerText,
      headings: [...document.querySelectorAll('article h2, article h3, main h2, main h3')].map(h => h.innerText).filter(Boolean),
      og: Object.fromEntries([...document.querySelectorAll('meta[property^="og:"]')].map(m => [m.getAttribute('property'), m.content])),
    }));
    // the cover image, fetched by the browser (same cookies) in case the media host is protected too
    const og = data.og['og:image'];
    const image = og ? await page.evaluate(async src => {
      const r = await fetch(src); if (!r.ok) return null;
      const b = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
      return btoa(s);
    }, og).catch(() => null) : null;
    return { data, image };
  } finally {
    await browser.close().catch(() => {});
  }
}

let got = await read(true);
if (!got) { console.log('Cloudflare challenged the hidden browser - retrying with an off-screen window'); got = await read(false); }
if (!got) { console.error('Cloudflare challenge was not solved - try again in a minute'); process.exit(2); }
const { data, image } = got;
fs.writeFileSync(path.join(dir, 'article.json'), JSON.stringify(data, null, 1));
fs.writeFileSync(path.join(dir, 'article.txt'), data.article);                         // keeps the zero-width spaces
fs.writeFileSync(path.join(dir, 'article.plain.txt'), data.article.replaceAll('​', ''));
fs.writeFileSync(path.join(dir, 'headings.txt'), data.headings.map(h => h.replaceAll('​', '')).join('\n'));
console.log('title:', data.title);
console.log(`${data.article.replaceAll('​', '').length} chars of article text -> ${dir}/article.txt (+ article.plain.txt)`);
if (image) {
  const tmp = path.join(dir, '.og.download');
  fs.writeFileSync(tmp, Buffer.from(image, 'base64'));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', tmp, path.join(dir, 'og.png')]);
  fs.unlinkSync(tmp);
  console.log(`cover image -> ${dir}/og.png`);
} else if (data.og['og:image']) console.log('could not download the cover image:', data.og['og:image']);
process.exit(0);
