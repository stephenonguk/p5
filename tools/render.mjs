// Renders the sketch's scripted take (TAKE in sketch.js) to a PNG sequence,
// one frame at a time on a fixed clock, so nothing drops however heavy a frame is.
//
//   cd tools && npm install        (once)
//   node tools/render.mjs [--out renders/take] [--fps 30] [--w 1080] [--h 1920] [--d 1] [--seed 7]
//
// Writes <out>/frames/0000.png..., <out>/take.json (per-frame cursor position in
// output pixels, hover state and slider amount, for the AE cursor) and
// <out>/preview.mp4 (if ffmpeg is installed).

import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const args = Object.fromEntries(
  process.argv.slice(2).join(' ').split('--').filter(Boolean).map((a) => {
    const [k, ...v] = a.trim().split(/\s+/);
    return [k, v.join(' ') || true];
  }),
);
const out = path.resolve(root, args.out || 'renders/take');
const query = new URLSearchParams({ render: '' });
for (const k of ['fps', 'w', 'h', 'd', 'seed']) {
  if (args[k]) {
    query.set(k, args[k]);
  }
}

const CHROME = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
].find((p) => p && existsSync(p));
if (!CHROME) {
  console.error('No Chrome found. Set CHROME_PATH.');
  process.exit(1);
}

// Static server for the repo (loadFont needs http, not file://).
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2', '.css': 'text/css', '.json': 'application/json',
};
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const file = p.endsWith(path.sep) ? path.join(p, 'index.html') : p;
  if (!file.startsWith(root)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/bills/?${query.toString().replace('render=', 'render')}`;

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--hide-scrollbars', '--force-color-profile=srgb'],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.setViewport({ width: 600, height: 1000, deviceScaleFactor: 1 });
  await page.goto(url, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => window.sketchReady && window.sketchReady(), { timeout: 30000 });
  const info = await page.evaluate(() => window.renderInfo);
  console.log(`Rendering ${info.frames} frames, ${info.width}x${info.height} @ ${info.fps}fps -> ${out}`);

  await rm(path.join(out, 'frames'), { recursive: true, force: true });
  await mkdir(path.join(out, 'frames'), { recursive: true });
  const frames = [];
  const started = Date.now();
  for (let n = 0; n < info.frames; n++) {
    const { state, png } = await page.evaluate((i) => {
      const s = window.renderFrame(i);
      return { state: s, png: document.querySelector('canvas').toDataURL('image/png') };
    }, n);
    await writeFile(path.join(out, 'frames', `${String(n).padStart(4, '0')}.png`),
      Buffer.from(png.split(',')[1], 'base64'));
    frames.push(state);
    if (n % 30 === 0 || n === info.frames - 1) {
      process.stdout.write(`\r  frame ${n + 1}/${info.frames}`);
    }
  }
  console.log(`\n  ${((Date.now() - started) / 1000).toFixed(1)}s`);
  await writeFile(path.join(out, 'take.json'), JSON.stringify({ ...info, url, frames }, null, 1));

  try {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(info.fps),
      '-i', path.join(out, 'frames', '%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      '-crf', '16', '-movflags', '+faststart', path.join(out, 'preview.mp4')]);
    console.log(`  preview: ${path.join(out, 'preview.mp4')}`);
  } catch {
    console.log('  (no ffmpeg: skipped preview.mp4)');
  }
} finally {
  await browser.close();
  server.close();
}
