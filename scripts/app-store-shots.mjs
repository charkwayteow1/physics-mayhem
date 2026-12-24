// Draws the App Store screenshots: real screens of the built game under a headline.
//   npm run build && node scripts/app-store-shots.mjs <folder> [phone|ipad] [numbers, e.g. 1,4]
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const [OUT = 'app-store-shots', ONLY, NUMBERS] = process.argv.slice(2);
const root = new URL('..', import.meta.url);

// Apple's sizes: 6.9 inch, 6.3 inch (the same picture, a little smaller) and 13 inch iPad.
const DEVICES = {
  phone: { size: [1320, 2868], scale: 3, view: [440, 956], insets: { top: 62, bottom: 34, left: 0, right: 0 }, also: { name: 'phone-medium', size: [1206, 2622] } },
  ipad: { size: [2064, 2752], scale: 2, view: [1032, 1376], insets: { top: 24, bottom: 20, left: 0, right: 0 } },
};

// `level` plays a level: `zoom` moves the camera closer, `fire` shoots and waits that many frames.
const SHOTS = [
  { title: ['Smash sky', 'fortresses'], tint: '#3a2412', level: 20, weapon: 'cannonball', zoom: 0.68 },
  { title: ['Set off', 'chain reactions'], tint: '#16283a', level: 30, weapon: 'meteor', zoom: 0.8, fire: 100 },
  { title: ['Pick your', 'five weapons'], tint: '#2a1c12', level: 12, open: ['shop', { tab: 'arsenal', back: '' }] },
  { title: ['Go for', 'three stars'], tint: '#14302a', level: 3, weapon: 'bomb', fire: 240, finish: true },
  { title: ['Watch it all', 'come down'], tint: '#2b333b', level: 3, weapon: 'bomb', zoom: 0.8, fire: 75 },
];

const SAVE = {
  level: 27, coins: 12850, seenTutorial: true, newsSeen: 'gauntlet-1', lastVisit: Date.now(),
  settings: { quality: 'high', shotCam: false, shake: false, sound: false, music: false },
  unlocked: Object.fromEntries(['cannonball', 'wrecker', 'bomb', 'cluster', 'drill', 'firebomb', 'antigrav', 'singularity', 'airstrike', 'meteor'].map(id => [id, true])),
  loadout: ['firebomb', 'antigrav', 'singularity', 'meteor'],
  upgrades: { shots: 3, power: 4, blast: 4, charges: 2 }, stats: { shots: 50, blocks: 9000 },
};
const KEY = readFileSync(new URL('src/save.js', root), 'utf8').match(/KEY = '([^']+)'/)[1];
const font = readFileSync(new URL('node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-800-normal.woff2', root)).toString('base64');

mkdirSync(OUT, { recursive: true });
const server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
const url = `http://127.0.0.1:${server.httpServer.address().port}/`;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function capture(device, shot) {
  const [width, height] = device.view;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: device.scale, isMobile: true, hasTouch: true });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: device.insets });
  await page.addInitScript(([k, s]) => localStorage.setItem(k, s), [KEY, JSON.stringify(SAVE)]);
  await page.goto(url);
  await page.waitForFunction(() => window.__game?.state === 'menu' && !document.getElementById('loading'), null, { timeout: 120000 });
  await page.evaluate(shot => {
    const g = window.__game;
    // A clock that ticks once per frame, and drawing only when a picture is taken.
    g.renderer.setAnimationLoop(null);
    let t = 5, draw = false;
    g.clock = { getDelta: () => { t += 1 / 60; return 1 / 60; }, get elapsedTime() { return t; } };
    const render = g.composer.render.bind(g.composer);
    g.composer.render = dt => { if (draw) render(dt); };
    const step = (n, show) => { for (let i = 0; i < n; i++) { draw = show && i >= n - 2; g.frame(); } };

    g.ui.closeModal();
    g.startLevel(shot.level);
    step(200); // the opening flight and the level name
    if (shot.zoom) g.camera.position.sub(g.controls.target).multiplyScalar(shot.zoom).add(g.controls.target);
    if (shot.weapon) { g.selected = shot.weapon; if (g.charges[shot.weapon] != null) g.charges[shot.weapon] ||= 3; }
    g.ui.updateHUD(g);
    g.computeAim();
    step(5);
    if (shot.fire) { g.fire(); step(shot.fire); }
    if (shot.finish) { g.knocked = Math.floor(g.totalBlocks * 0.96); g.finishLevel(); }
    if (shot.open) g.ui.handle(...shot.open);
    g.renderer.setPixelRatio(devicePixelRatio);
    g.composer.setPixelRatio(devicePixelRatio);
    g.resize();
    step(2, true);
  }, shot);
  // Screens finish their own animations in real time.
  if (shot.finish) await page.waitForFunction(() => document.querySelectorAll('.star.on').length === 3 && !document.querySelector('.later'), null, { timeout: 60000 });
  await page.waitForTimeout(shot.finish || shot.open ? 1500 : 250);
  const picture = await page.screenshot({ type: 'png' });
  await page.close();
  return picture.toString('base64');
}

async function compose(device, shot, picture, files) {
  const [w, h] = device.size;
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const u = Math.min(w, h * 0.5) / 100;
  await page.setContent(`<style>
    @font-face { font-family: Head; src: url(data:font/woff2;base64,${font}); }
    body { margin: 0; width: ${w}px; height: ${h}px; overflow: hidden; background: radial-gradient(120% 60% at 50% 12%, ${shot.tint}, #0b0d10 85%); }
    h1 { margin: 0; position: absolute; top: ${h * 0.035}px; width: 100%; text-align: center; font: ${u * 13.5}px/0.98 Head; text-transform: uppercase; color: #fff; }
    h1 span { display: block; color: #f5a742; }
    img { position: absolute; left: ${w * 0.08}px; top: ${Math.max(h * 0.165, h * 0.035 + u * 28.7)}px; width: ${w * 0.84}px; border-radius: ${u * 7}px ${u * 7}px 0 0; box-shadow: 0 0 0 ${u * 0.9}px #20242a, 0 ${u * 2}px ${u * 12}px #000c; }
  </style><h1>${shot.title[0]}<span>${shot.title[1]}</span></h1><img src="data:image/png;base64,${picture}">`);
  await page.evaluate(() => Promise.all([document.fonts.ready, document.images[0].decode()]));
  await page.screenshot({ path: files[0], type: 'jpeg', quality: 92 });
  if (files[1]) { // the medium phone: the same picture, scaled
    const [mw, mh] = device.also.size;
    await page.evaluate(([x, y]) => { document.documentElement.style.cssText = `transform-origin: 0 0; transform: scale(${x}, ${y})`; }, [mw / w, mh / h]);
    await page.screenshot({ path: files[1], type: 'jpeg', quality: 92, clip: { x: 0, y: 0, width: mw, height: mh } });
  }
  await page.close();
}

for (const [name, device] of Object.entries(DEVICES)) {
  if (ONLY && ONLY !== name) continue;
  for (const [i, shot] of SHOTS.entries()) {
    if (NUMBERS && !NUMBERS.split(',').includes(String(i + 1))) continue;
    const files = [`${OUT}/${name}-${i + 1}.jpg`];
    if (device.also) files.push(`${OUT}/${device.also.name}-${i + 1}.jpg`);
    await compose(device, shot, await capture(device, shot), files);
    console.log(files.join(' '));
  }
}
await browser.close();
await server.close();
process.exit(0);
