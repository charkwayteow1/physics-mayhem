// End-to-end smoke test: builds nothing itself; serves ./dist over a tiny static server, boots the game
// in headless Chromium (software WebGL) on desktop and phone viewports, and plays through the
// main flows. Fails on any uncaught page error or if a flow doesn't reach the expected state.
//   npm run build && npm run test:e2e
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
// Optional argument: "desktop" or "phone" runs just that half, so both can run side by side.
const ONLY = process.argv[2];
const PORT = ONLY === 'phone' ? 4331 : 4321;
const BASE = `http://127.0.0.1:${PORT}/`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const DIST = new URL('../../dist/', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff' };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, BASE).pathname)).replace(/^(\.\.[/\\])+/, '');
  const file = join(DIST, path.endsWith('/') ? path + 'index.html' : path);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(PORT, '127.0.0.1', r));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function open(viewport) {
  const page = await browser.newPage({ viewport, ...(viewport.width < 600 ? { isMobile: true, hasTouch: true } : {}) });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  for (let i = 0; ; i++) {
    try { await page.goto(BASE, { waitUntil: 'load' }); break; } catch (e) { if (i > 10) throw e; await sleep(500); }
  }
  await page.waitForFunction(() => window.__game?.state === 'menu', null, { timeout: 180000 });
  const ev = (f, a) => page.evaluate(f, a);
  const waitIntro = async () => { for (let i = 0; i < 60 && await ev(() => !!window.__game.intro); i++) await sleep(250); await ev(() => { window.__game.intro = null; }); };
  return { page, errors, ev, waitIntro };
}

try {
  // Desktop: menus, a level with every weapon, results, rampage, daily, sandbox.
  if (ONLY !== 'phone') {
    const { page, errors, ev, waitIntro } = await open({ width: 1280, height: 720 });
    await ev(() => { const g = window.__game; g.save.seenTutorial = true; g.save.level = 30; g.save.coins = 99999; for (const p of ['wrecker', 'bomb', 'cluster', 'drill', 'singularity', 'meteor']) g.save.unlocked[p] = true; g.ui.showMenu(); });
    for (const act of ['levels', 'shop', 'trophies', 'settings', 'menu']) { await ev(a => window.__game.ui.handle(a, {}), act); await sleep(200); }
    const before = await ev(() => window.__game.save.upgrades.rank || 0);
    await ev(() => window.__game.ui.handle('buy-up', { id: 'rank' }));
    assert.equal(await ev(() => window.__game.save.upgrades.rank), before + 1, 'buying an upgrade raises its level');

    await ev(() => window.__game.ui.handle('play', { level: 22 }));
    await waitIntro();
    assert.equal(await ev(() => window.__game.state), 'playing');
    for (const w of ['cannonball', 'wrecker', 'bomb', 'cluster', 'drill', 'singularity', 'meteor']) {
      await ev(w => {
        const g = window.__game;
        if (!g.loadout.includes(w)) { g.save.loadout = [w]; g.loadWeapons(); } // only five fit at once
        g.selectProjectile(w);
        if (g.selected !== w) throw new Error(w + ' could not be picked');
        const b = g.blocks.find(b => b.alive); if (!b) return;
        const t = b.body.translation(); const v = new (g.camera.position.constructor)(t.x, t.y, t.z).project(g.camera);
        g.pointer.set(v.x, v.y); g.shotsLeft = Math.max(g.shotsLeft, 2); g.fire();
        // advance the simulation directly so the check doesn't depend on the frame rate
        for (let i = 0; i < 90; i++) g.physicsStep();
      }, w);
    }
    assert.ok(await ev(() => window.__game.score > 0 || window.__game.fragments.length > 0), 'firing every weapon damages the structure');
    await ev(() => { const g = window.__game; g.shotsLeft = 0; g.finishLevel(); });
    await sleep(500);
    assert.ok(await ev(() => !!document.querySelector('.modal')), 'the results card opens');

    await ev(() => window.__game.ui.handle('rampage', {}));
    await sleep(1500);
    assert.equal(await ev(() => window.__game.mode), 'rampage');
    await ev(() => window.__game.ui.handle('gauntlet', {}));
    await waitIntro();
    assert.equal(await ev(() => window.__game.mode), 'gauntlet');
    assert.equal(await ev(() => window.__game.shotsLeft), 20, 'the gauntlet starts with its shared pool');
    await ev(() => { const g = window.__game; g.shotsLeft = 15; g.knocked = Math.ceil(g.totalBlocks * 0.9); g.finishLevel(); });
    for (let i = 0; i < 40 && await ev(() => window.__game.round) !== 2; i++) await sleep(250);
    assert.deepEqual(await ev(() => [window.__game.round, window.__game.shotsLeft]), [2, 19], 'a clear carries leftover shots plus 4 into the next level');
    await ev(() => window.__game.ui.handle('daily', {}));
    await sleep(1500);
    assert.equal(await ev(() => window.__game.state), 'playing');
    await ev(() => window.__game.startLevel(0, { sandbox: 'castle' }));
    await sleep(1000);
    assert.ok(await ev(() => window.__game.totalBlocks > 0), 'sandbox builds a structure');
    assert.deepEqual(errors, [], 'desktop run had page errors');
    console.log('desktop flows: ok');
    await page.close(); // stop its render loop so the phone run gets the whole CPU
  }
  // Phone portrait: boot, tutorial, play, results, shop.
  if (ONLY !== 'desktop') {
    const { errors, ev, waitIntro } = await open({ width: 390, height: 844 });
    await ev(() => window.__game.ui.handle('play', { level: 1 }));
    await sleep(800);
    await ev(() => window.__game.ui.handle('tutorial-ok', {}));
    await waitIntro();
    assert.equal(await ev(() => window.__game.state), 'playing');
    await ev(() => { const g = window.__game; g.knocked = Math.ceil(g.totalBlocks * 0.9); g.shotsLeft = 0; g.finishLevel(); });
    await sleep(500);
    await ev(() => window.__game.ui.handle('shop', { tab: 'upgrades', back: 'result' }));
    await sleep(300);
    const overflow = await ev(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false, 'nothing overflows the phone screen sideways');
    assert.deepEqual(errors, [], 'phone run had page errors');
    console.log('phone flows: ok');
  }
} finally {
  await browser.close();
  server.close();
}
