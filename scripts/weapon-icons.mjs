// Renders the weapon pictures used in the HUD and shop to src/weapons/*.webp, so the game
// doesn't have to draw them on the player's device. Run after changing a weapon's look:
//   npm run build && npm run icons, then build again
import { writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const server = await preview({ preview: { port: 4511, host: '127.0.0.1' }, logLevel: 'error' });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 320, height: 240 } });
await page.goto('http://127.0.0.1:4511/');
await page.waitForFunction(() => window.__game, null, { timeout: 90000 });
const icons = await page.evaluate(() => { __game.renderer.setAnimationLoop(null); return __game.renderProjThumbs(); });
const out = new URL('../src/weapons/', import.meta.url);
await mkdir(out, { recursive: true });
for (const [id, url] of Object.entries(icons)) await writeFile(new URL(`${id}.webp`, out), Buffer.from(url.split(',')[1], 'base64'));
console.log(`wrote ${Object.keys(icons).length} pictures`);
await browser.close();
process.exit(0);
