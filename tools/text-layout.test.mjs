// Real browser regression checks: run with node --test tools/text-layout.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import puppeteer from 'puppeteer-core';

test('rendered bounds catch multilingual overflow, clipping and shifted centered text', async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true, args: ['--hide-scrollbars'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1080, height: 1920 });
    await page.setContent(`<style>
      body { margin:0; } #stage { width:1080px; height:1920px; position:relative; overflow:hidden; }
      #block { position:absolute; left:140px; width:800px; top:400px; text-align:center; }
      #line { display:block; font:80px/2 Arial; white-space:normal; }
    </style><div id="stage"><div id="block" data-center="frame"><span id="line"></span></div></div>`);
    await page.addScriptTag({ path: path.resolve('lib/text-layout.js') });
    for (const [lang, text, direction] of [
      ['en', 'Read the full article', 'ltr'], ['km', 'អានអត្ថបទពេញ', 'ltr'],
      ['th', 'อ่านบทความ', 'ltr'], ['ar', 'اقرأ المقال', 'rtl'],
      ['zh', '阅读全文', 'ltr'], ['ja', '記事を読む', 'ltr'],
    ]) {
      const results = await page.evaluate(async ({ lang, text, direction }) => {
        document.documentElement.lang = lang;
        const block = document.getElementById('block'), line = document.getElementById('line');
        block.style.left = '140px'; block.style.width = '800px'; block.style.overflow = 'visible';
        line.style.fontSize = '80px'; line.style.whiteSpace = 'normal'; line.style.transform = '';
        line.style.direction = direction; line.textContent = text;
        await document.fonts.ready;
        const pass = TextLayout.issues(block);
        line.style.whiteSpace = 'nowrap'; line.textContent = `${text} `.repeat(12);
        const overflow = TextLayout.issues(block);
        block.style.overflow = 'hidden';
        const clipped = TextLayout.issues(block);
        block.style.overflow = 'visible'; line.textContent = text; block.style.left = '110px';
        const shiftedBox = TextLayout.issues(block);
        block.style.left = '140px'; line.style.transform = 'translateX(30px)';
        const shiftedText = TextLayout.issues(block);
        line.style.transform = ''; line.style.whiteSpace = 'normal'; line.textContent = `${text} `.repeat(3);
        const wrapped = TextLayout.words(block);
        return { pass, overflow, clipped, shiftedBox, shiftedText, wrapped: wrapped.every(w => w.inkLeft >= 138 && w.inkRight <= 942) };
      }, { lang, text, direction });
      assert.deepEqual(results.pass, [], `${lang}: short text fits and centers`);
      assert.ok(results.overflow.some(s => s.includes('exceeds') || s.includes('outside')), `${lang}: nowrap overflow`);
      assert.ok(results.clipped.some(s => s.includes('clipped by #block')), `${lang}: ancestor clipping`);
      assert.ok(results.shiftedBox.some(s => s.includes('off-center by -30.0px')), `${lang}: asymmetric box`);
      assert.ok(results.shiftedText.some(s => s.includes('text row is off-center')), `${lang}: child offset`);
      assert.ok(results.wrapped, `${lang}: natural wrapping fits`);
    }
    // The same copy can fit in one face/weight and overflow in another: measure, don't count characters.
    const fonts = await page.evaluate(() => {
      const line = document.getElementById('line'), block = document.getElementById('block');
      document.documentElement.lang = 'en'; line.style.direction = 'ltr'; line.style.whiteSpace = 'nowrap';
      line.textContent = 'MMMMMMMMMM'; line.style.fontSize = '100px';
      line.style.fontFamily = 'Arial'; const a = TextLayout.words(block).reduce((n, w) => Math.max(n, w.x1 - w.x0), 0);
      line.style.fontFamily = 'Georgia'; const b = TextLayout.words(block).reduce((n, w) => Math.max(n, w.x1 - w.x0), 0);
      return [a, b];
    });
    assert.ok(Math.abs(fonts[0] - fonts[1]) > 5, 'different font metrics produce different bounds');
  } finally { await browser.close(); }
});

test('readcheck fails overflowing ink and off-center rows, while allowing an offscreen scene exit', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'text-layout-gate-'));
  const run = promisify(execFile);
  try {
    await fs.copyFile(new URL('../videos/welcome/NotoSans.ttf', import.meta.url), path.join(dir, 'NotoSans.ttf'));
    const html = variant => `<!doctype html><html lang="en"><head><style>
      @font-face { font-family: 'Fixture Sans'; src: url('NotoSans.ttf') format('truetype'); font-weight: 100 900; }
      body { margin:0; background:#000; }
      #stage { width:1080px; height:1920px; position:relative; overflow:hidden; }
      #block { position:absolute; top:500px; left:${variant === 'shift' ? 110 : 140}px; width:800px;
        color:#fff; text-align:center; font: ${variant === 'overflow' ? 150 : 80}px/2 'Fixture Sans'; white-space:nowrap; }
    </style></head><body><div id="stage"><div id="block" data-center="frame" data-read="Invitation">Read the full article</div></div>
    <script>const DURATION=4; window.ready=document.fonts.ready;
      window.renderFrame=t=>document.getElementById('block').style.transform=t>=3?'translateY(-2200px)':'';
    </script></body></html>`;
    for (const variant of ['pass', 'overflow', 'shift']) {
      await fs.writeFile(path.join(dir, 'index.html'), html(variant));
      let output, code = 0;
      try { output = (await run(process.execPath, ['tools/readcheck.mjs', dir, '--json'])).stdout; }
      catch (error) { output = error.stdout; code = error.code; }
      const result = JSON.parse(output);
      const issues = result.blocks.flatMap(b => b.issues);
      if (variant === 'pass') {
        assert.equal(code, 0); assert.equal(result.pass, true); assert.equal(result.warned, 0);
      } else {
        assert.equal(code, 2); assert.equal(result.pass, false);
        assert.ok(issues.some(s => s.includes(variant === 'shift' ? 'off-center' : 'centered text exceeds')), `${variant}: gate explains the layout defect`);
      }
    }
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
