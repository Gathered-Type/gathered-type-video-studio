// Gladframe's Chrome renderer for the pinned Subtle preset settings.
import {access, readFile} from 'node:fs/promises';
import path from 'node:path';
import {once} from 'node:events';
import puppeteer from 'puppeteer-core';

let pipeError;
process.stdout.on('error', (error) => { pipeError = error; });

async function render() {
  const [captionPath, stylePath, fontsDir] = process.argv.slice(2);
  const captions = JSON.parse(await readFile(captionPath, 'utf8'));
  const style = JSON.parse(await readFile(stylePath, 'utf8'));
  const {width, height, fps, durationMs} = captions.video;
  const knownFonts = [
    ['Devanagari', 'NotoSansDevanagari'],
    ['Bengali', 'NotoSansBengali'],
    ['Gurmukhi', 'NotoSansGurmukhi'],
    ['Gujarati', 'NotoSansGujarati'],
    ['Oriya', 'NotoSansOriya'],
    ['Tamil', 'NotoSansTamil'],
    ['Telugu', 'NotoSansTelugu'],
    ['Kannada', 'NotoSansKannada'],
    ['Malayalam', 'NotoSansMalayalam'],
  ];
  const transcript = captions.pages.flatMap((page) => page.words.map((word) => word.text)).join(' ');
  const scriptFonts = knownFonts.filter(([script]) => new RegExp(`\\p{Script=${script}}`, 'u').test(transcript));
  const specs = [
    {...style.font, family: 'Subtitle Preset'},
    {file: 'NotoSansKhmer-wght.ttf', family: 'Subtitle Khmer', weight: '100 900'},
    ...scriptFonts.map(([, name]) => ({file: `${name}-wght.ttf`, family: name, weight: '100 900'})),
  ];
  const fonts = await Promise.all(specs.map(async ({file, family, weight}) => ({
    family, weight: String(weight), data: await readFile(path.join(fontsDir, file), 'base64'),
  })));

  const chromeCandidates = process.platform === 'darwin'
    ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
    : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/snap/bin/chromium'];
  let executablePath = process.env.CHROME_PATH;
  if (!executablePath) {
    for (const candidate of chromeCandidates) {
      if (await access(candidate).then(() => true, () => false)) {
        executablePath = candidate;
        break;
      }
    }
  }
  if (!executablePath) throw new Error('Install Chrome or set CHROME_PATH to its executable path.');
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ['--force-color-profile=srgb'],
  });
  try {
    const page = await browser.newPage();
    // Caption text enters Chrome as data and is painted onto a canvas.
    await page.evaluate(async ({width, height, captions, style, fonts}) => {
      for (const {family, weight, data} of fonts) {
        const face = await new FontFace(family, Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0)), {weight}).load();
        document.fonts.add(face);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      const unspaced = /[\p{Script=Khmer}\p{Script=Thai}\p{Script=Lao}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Myanmar}]/u;
      const isKhmer = (text) => /\p{Script=Khmer}/u.test(text);
      const connected = (text) => /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(text);
      const isRtl = (text) => /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text);
      const hasGap = (previous, word) => word.spaceBefore ?? !(unspaced.test(previous.text) && unspaced.test(word.text));
      const center = style.name === 'cinema';
      const margin = width * (style.position.marginX / 100);
      const usable = width - 2 * margin;
      const fallback = fonts.slice(2).map(({family}) => `"${family}"`).join(', ');
      const size = Math.max(height * style.size / 100 * (width > height ? style.wideScale : 1), height * .031);

      function selectFont(word, fontSize) {
        ctx.font = `${style.font.weight} ${fontSize}px "Subtitle Preset", "Subtitle Khmer", ${fallback ? fallback + ", " : ""}sans-serif`;
        ctx.letterSpacing = `${connected(word.text) ? 0 : (style.letterSpacing || 0) * fontSize}px`;
      }

      // The browser's bidi algorithm places logical words, neutral punctuation and numbers.
      const ruler = document.createElement('div');
      ruler.dir = 'auto';
      ruler.style.cssText = 'position:absolute; width:max-content; white-space:pre; visibility:hidden';
      document.body.append(ruler);
      function measure(words, fontSize) {
        ruler.replaceChildren();
        const spans = words.map((word, i) => {
          if (i && hasGap(words[i - 1], word)) ruler.append(' ');
          selectFont(word, fontSize);
          ruler.style.font = ctx.font;
          const span = document.createElement('span');
          span.style.letterSpacing = ctx.letterSpacing;
          span.textContent = word.text;
          ruler.append(span);
          return span;
        });
        const bounds = ruler.getBoundingClientRect();
        return {
          width: bounds.width,
          rtl: getComputedStyle(ruler).direction === 'rtl',
          words: words.map((word, i) => ({...word, x: spans[i].getBoundingClientRect().left - bounds.left})),
        };
      }

      const layouts = captions.pages.map((page) => {
        const lines = [];
        const khmer = page.words.some((word) => isKhmer(word.text));
        for (const word of page.words) {
          const text = style.case === 'upper' ? word.text.toUpperCase() : word.text;
          (lines[word.line] ??= []).push({...word, text});
        }
        // Reflow Khmer at dictionary word boundaries if a page would otherwise shrink.
        if (page.words.some((word) => unspaced.test(word.text)) && lines.length === 1 && lines[0].length > 1 && measure(lines[0], size).width > usable) {
          const words = lines[0];
          let best = Infinity;
          for (let i = 1; i < words.length; i++) {
            const a = words.slice(0, i), b = words.slice(i);
            const widest = Math.max(measure(a, size).width, measure(b, size).width);
            if (widest < best) {
              best = widest;
              lines.splice(0, lines.length, a, b);
            }
          }
        }
        const widest = Math.max(...lines.map((line) => measure(line, size).width));
        const fs = size * Math.min(1, usable / Math.max(1, widest));
        const lineHeight = fs * Math.max(khmer ? 1.55 : 1.15, style.lineHeight);
        return {
          fs, lineHeight,
          lines: lines.map((line) => measure(line, fs)),
          firstY: height * style.position.y / 100 - (lines.length - 1) * lineHeight / 2,
        };
      });

      ruler.remove();
      let previousKey;
      let index = 0;
      window.captionFrame = (ms) => {
        while (index < captions.pages.length && ms >= captions.pages[index].endMs) index++;
        const page = captions.pages[index];
        const active = page && ms >= page.startMs;
        function fade() {
          const elapsed = ms - page.startMs;
          const remaining = page.endMs - ms;
          const duration = page.endMs - page.startMs;
          const inMs = Math.min(duration / 3, (style.recipe?.enter?.frames ?? style.anim.pageIn ?? 1) * 1000 / 30);
          const outMs = Math.min(duration / 3, (style.recipe?.exit?.frames ?? style.anim.pageOut ?? 1) * 1000 / 30);
          return Math.round(Math.min(1, elapsed / inMs, remaining / outMs) * 32) / 32;
        }
        const opacity = active && style.name !== 'bottom' ? fade() : 1;
        const revealed = active ? page.words.filter(({startMs}) => ms + .5 >= startMs).length : 0;
        const key = active ? `${index}/${revealed}/${opacity}` : 'empty';
        if (key === previousKey) return null;
        previousKey = key;
        ctx.clearRect(0, 0, width, height);
        if (active) {
          const {fs, lineHeight, lines, firstY} = layouts[index];
          if (center) {
            const widest = Math.max(...lines.map((line) => line.width));
            ctx.shadowColor = 'transparent';
            ctx.fillStyle = `rgba(0,0,0,${opacity * .56})`;
            ctx.beginPath();
            ctx.roundRect((width - widest) / 2 - fs * .48, firstY - lineHeight * .65, widest + fs * .96,
              lines.length * lineHeight + fs * .3, fs * .32);
            ctx.fill();
          }
          ctx.textBaseline = 'alphabetic';
          ctx.textAlign = 'left';
          for (const [lineIndex, line] of lines.entries()) {
            const x = center ? (width - line.width) / 2 : line.rtl ? width - margin - line.width : margin;
            const y = firstY + lineIndex * lineHeight + fs * .31;
            for (const word of line.words) {
              const spoken = ms + .5 >= word.startMs;
              if (!spoken && style.name === 'bottom') continue;
              selectFont(word, fs);
              ctx.direction = isRtl(word.text) ? 'rtl' : 'ltr';
              ctx.globalAlpha = opacity * ((!spoken && style.name === 'karaoke') ? style.anim.dim : 1);
              ctx.fillStyle = spoken && word.emphasis
                ? (style.activeColor ?? style.emphasis?.color?.fallback ?? style.recipe?.emphasis?.color ?? style.color)
                : style.color;
              ctx.shadowColor = style.shadow?.color ?? 'rgba(0,0,0,.8)';
              ctx.shadowBlur = Math.max(3, height * (style.shadow?.blur ?? .6) / 100);
              ctx.shadowOffsetY = height * (style.shadow?.y ?? .2) / 100;
              ctx.fillText(word.text, x + word.x, y);
            }
          }
          ctx.globalAlpha = 1;
          ctx.shadowColor = 'transparent';
        }
        return canvas.toDataURL('image/png').split(',')[1];
      };
    }, {width, height, captions, style, fonts});

    const count = Math.max(1, Math.ceil(durationMs * fps / 1000));
    let image;
    for (let frame = 0; frame < count; frame++) {
      if (pipeError) throw pipeError;
      const next = await page.evaluate((ms) => window.captionFrame(ms), frame * 1000 / fps);
      if (next) image = Buffer.from(next, 'base64');
      if (!process.stdout.write(image)) await once(process.stdout, 'drain');
    }
  } finally {
    await browser.close();
  }
}

render().catch((error) => {
  const message = String(error.message).split('\n').map((line) => line.trim()).find(Boolean);
  console.error(`Chrome subtitle renderer: ${message || error.name}`);
  process.exitCode = 1;
});
