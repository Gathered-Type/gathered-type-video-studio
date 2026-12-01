import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import { createServer } from 'node:net';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

test('startup wizard, persistent opt-out and guided tasks', { timeout: 90000 }, async () => {
  const state = await mkdtemp(path.join(os.tmpdir(), 'gladframe-wizard-'));
  const reserve = createServer();
  reserve.listen(0, '127.0.0.1');
  await once(reserve, 'listening');
  const port = reserve.address().port;
  await new Promise(resolve => reserve.close(resolve));
  const server = spawn(process.execPath, ['editor/server.mjs', String(port)], {
    env: { ...process.env, GLADFRAME_EDITOR_STATE: state }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  const exited = once(server, 'exit');
  let browser;
  try {
    await Promise.race([once(server.stdout, 'data'), exited.then(() => { throw Error('Editor failed to start'); })]);
    const base = 'http://127.0.0.1:' + port;
    browser = await puppeteer.launch({ headless: true,
      executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const visit = (hash = '') => page.goto(base + '/' + hash, { waitUntil: 'domcontentloaded' });
    const click = (label, scope = '') => page.locator(scope + ' ::-p-aria([name="' + label + '"][role="button"])').click();
    const home = '.home-actions button:first-child:not(:disabled)';
    await visit();
    await page.waitForSelector('dialog.start-wizard[open]');
    await page.setViewport({ width: 375, height: 667 });
    assert.ok(await page.$eval('dialog', e => e.scrollWidth === e.clientWidth && e.getBoundingClientRect().right <= innerWidth));
    await page.keyboard.press('Escape');
    await page.waitForSelector('.start-wizard', { hidden: true });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector(home);
    assert.equal(await page.$('.start-wizard'), null);

    await click('Getting started');
    await page.locator('.wizard-choice ::-p-text(Add subtitles to a video)').click();
    await click('Back', 'dialog');
    await page.locator('.wizard-choice ::-p-text(Add subtitles to a video)').click();
    await click('Choose a video', 'dialog');
    await page.waitForSelector('#sub-file');
    assert.match(await page.$eval('.step-guide', e => e.textContent), /Choose your recording/);
    // Use a supported video filename to exercise upload and the guided handoff. No transcription is started.
    await page.$eval('#sub-file', input => {
      const files = new DataTransfer(); files.items.add(new File(['test fixture'], 'example.mp4', {type: 'video/mp4'}));
      input.files = files.files;
    });
    await click('Upload video');
    await page.waitForSelector('#sub-language');
    assert.match(await page.$eval('.step-guide', e => e.textContent), /Generate captions/);
    await click('Close guide', '.step-guide');
    assert.ok(await page.$eval('.step-guide', e => e.hidden));
    await visit('#/');
    await page.waitForSelector(home);
    await click('Getting started');
    await page.locator('.wizard-choice ::-p-text(Try the sample video)').click();
    await click('Open sample video', 'dialog');
    await page.setViewport({ width: 1280, height: 860 });
    await click('Next', '.step-guide');
    await click('Next', '.step-guide');
    assert.equal(await page.$eval('.tabs .on', e => e.textContent), 'Checks');
    await click('Next', '.step-guide');
    assert.equal(await page.$eval('.tabs .on', e => e.textContent), 'Render');
    await click('Finish guide', '.step-guide');
    await visit('#/');
    await page.waitForSelector(home);
    await click('Getting started');
    await page.locator('.wizard-choice ::-p-text(Make a video from an article)').click();
    await click('Enter article address', 'dialog');
    await page.waitForSelector('.modal input');
    assert.equal(await page.$eval('.modal h2', e => e.textContent), 'New video');
    await page.keyboard.press('Escape');
    await click('Settings');
    await page.locator('#settings-tab-guide').click();
    const save = page.waitForResponse(r => r.url().endsWith('/api/settings') && r.request().method() === 'PUT');
    await page.click('.settings-panel input[type=checkbox]');
    assert.equal((await (await save).json()).showStartupWizard, false);
    const fresh = await browser.newPage();
    await fresh.goto(base, { waitUntil: 'domcontentloaded' });
    await fresh.waitForSelector(home);
    assert.equal(await fresh.$('dialog.start-wizard'), null);
    await fresh.locator(home).click();
    const enable = fresh.waitForResponse(r => r.url().endsWith('/api/settings') && r.request().method() === 'PUT');
    await fresh.locator('.start-wizard input[type=checkbox]').click();
    assert.equal((await (await enable).json()).showStartupWizard, true);
    const direct = await browser.newPage();
    await direct.goto(base + '/#/subtitles', { waitUntil: 'domcontentloaded' });
    await direct.waitForSelector('#sub-file');
    assert.equal(await direct.$('dialog, .step-guide'), null);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    server.kill();
    await exited;
    await rm(state, { recursive: true, force: true });
  }
});
