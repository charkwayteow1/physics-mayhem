// Renders the floor pictures (public/floors), the menu objects (public/ui) and the app icon from the game's own models.
// Needs the dev server running (npm run dev) and Playwright: node scripts/render-art.mjs [url]
import { createRequire } from 'node:module';
import { writeFile, mkdir } from 'node:fs/promises';
import { MATERIALS } from '../src/materials.js';
import { CRANES } from '../src/crane.js';

const { chromium } = createRequire('/')('playwright');
const url = process.argv[2] || 'http://localhost:5173';
const root = new URL('../', import.meta.url);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.goto(`${url}/scripts/studio.html`);
await page.waitForFunction(() => window.ready, null, { timeout: 60000 });

// The page encodes the pictures itself, so no image library is needed.
// `trim` cuts the empty edges off and centres what is left.
const encode = (src, size, type, sky, trim) => page.evaluate(async ([src, size, type, sky, trim]) => {
  const img = new Image(), c = document.createElement('canvas'), g = c.getContext('2d');
  img.src = src; await img.decode();
  c.width = c.height = size;
  if (sky) {
    const f = g.createLinearGradient(0, 0, 0, size);
    [[0, '#3f7f93'], [0.55, '#f0b78a'], [1, '#f7d9a8']].forEach(s => f.addColorStop(...s));
    g.fillStyle = f; g.fillRect(0, 0, size, size);
  }
  g.imageSmoothingQuality = 'high';
  let x = 0, y = 0, side = img.width;
  if (trim) {
    const t = document.createElement('canvas'), k = t.getContext('2d'), w = (t.width = img.width), h = (t.height = img.height);
    k.drawImage(img, 0, 0);
    const d = k.getImageData(0, 0, w, h).data;
    let [l, r, u, b] = [w, 0, h, 0];
    for (let i = 3, n = 0; i < d.length; i += 4, n++) if (d[i] > 8) { const px = n % w, py = (n / w) | 0; l = Math.min(l, px); r = Math.max(r, px); u = Math.min(u, py); b = Math.max(b, py); }
    side = Math.max(r - l, b - u) * 1.03;
    x = (l + r - side) / 2; y = (u + b - side) / 2;
  }
  g.drawImage(img, x, y, side, side, 0, 0, size, size);
  return c.toDataURL(type, 0.86).split(',')[1];
}, [src, size, type, sky, trim]);
const put = async (path, data) => { const u = new URL(path, root); await mkdir(new URL('./', u), { recursive: true }); await writeFile(u, Buffer.from(data, 'base64')); };

for (const kind of Object.keys(MATERIALS)) {
  const src = await page.evaluate(k => window.floor(k), kind);
  await put(`public/floors/${kind}.webp`, await encode(src, 240, 'image/webp', false, true));
}
for (const name of await page.evaluate(() => window.propNames)) await put(`public/ui/${name}.webp`, await encode(await page.evaluate(n => window.prop(n), name), name.startsWith('chest') ? 384 : 192, 'image/webp', false, true));
for (const id of Object.keys(CRANES)) await put(`public/ui/crane-${id}.webp`, await encode(await page.evaluate(n => window.crane(n), id), 320, 'image/webp', false));
const icon = await page.evaluate(() => window.icon(1024));
await put('public/icon-512.png', await encode(icon, 512, 'image/png', true));
await put('public/icon-180.png', await encode(icon, 180, 'image/png', true));
await put('public/icon-32.png', await encode(icon, 32, 'image/png', true));
await put('assets/icon-1024.png', await encode(icon, 1024, 'image/png', true));
await browser.close();
