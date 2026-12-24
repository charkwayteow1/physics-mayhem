// Draws the App Store screenshots: real moments of the built game under a headline.
//   npm run build && node scripts/app-store-shots.mjs <folder> [phone|ipad] [numbers, e.g. 1,4]
import { mkdirSync, readFileSync } from 'node:fs';
import { open, start, stop } from '../tests/e2e/page.mjs';

const [OUT = 'app-store-shots', ONLY, NUMBERS] = process.argv.slice(2);

// Apple's sizes: 6.9 inch, 6.3 inch (the same picture, a little smaller) and 13 inch iPad.
const DEVICES = {
  phone: { size: [1320, 2868], scale: 3, view: { width: 440, height: 956 }, insets: { top: 62, bottom: 34 }, also: { name: 'phone-medium', size: [1206, 2622] } },
  ipad: { size: [2064, 2752], scale: 2, view: { width: 1032, height: 1376 }, insets: { top: 24, bottom: 20 } },
};

const KNOWN = ['drop', 'saved', 'weld', 'gauge', 'brace', 'floor-timber', 'floor-brick', 'floor-glass', 'floor-steel', 'floor-damper', 'floor-ice', 'floor-garden', 'floor-gold'];
const SAVE = {
  coins: 4850, floors: ['concrete', 'timber', 'brick', 'glass', 'steel', 'ice'], loadout: ['concrete', 'timber', 'brick', 'glass', 'ice'],
  stats: { best: 330, metres: 5200, runs: 40 }, seen: Object.fromEntries(KNOWN.map(k => [k, true])),
};

// Each picture: its headline and a function that runs in the page and leaves the game at the right moment.
// `tower` builds a tower at once; `run` plays on from there; `settle` finishes the interface's own animations.
const SHOTS = [
  { title: ['Save the', 'falling tower'], play: () => {
    game.save.seen.saved = false;
    game.start('endless');
    tower({ start: 8, lean: 0.27, wind: 0, safe: 99 }, 1.2);
    game.saving = true;
    run(9, { until: "game.sim.block?.state === 'hanging' && Math.abs(game.sim.block.x - game.sim.topX + Math.sign(game.sim.pull) * 0.5) < 0.08" });
    game.ui.tip('It\'s about to fall. Tap to drop the floor on the green side');
    settle();
  } },
  { title: ['Ride out', 'the storm'], play: () => {
    game.start('endless');
    tower({ mats: ['concrete', 'brick', 'concrete', 'timber', 'glass'], seed: 4, hazard: 'storm', script: ['brick', 'timber', 'glass'] });
    game.sim.startHazard();
    run(9, { skill: 0.05, until: 'game.sim.hazard.t > 2.4 && game.sim.block?.t > 0.8' });
    settle();
    game.view.weather.strike(game.view.camera, 1);
    game.frame(1 / 60);
  } },
  { title: ['Glass floors', 'shatter'], play: () => {
    game.start('endless');
    tower({ mats: ['concrete', 'glass', 'timber', 'ice', 'glass', 'brick'], script: ['glass'], wind: 0, seed: 8 });
    run(4, { until: "game.sim.block?.state === 'hanging'" });
    game.sim.block.x = game.sim.topX + 0.4 * game.sim.w;
    game.press();
    run(3, { until: 'game.sim.misses > 0' });
    run(0.12);
  } },
  { title: ['From the city', 'to orbit'], play: () => {
    game.start('endless');
    tower({ mats: Array.from({ length: 66 }, (_, i) => ['steel', 'glass', 'ice', 'brick', 'timber', 'garden', 'concrete'][(i * 5) % 7]), wind: 0, seed: 6 });
    run(3.4, { skill: 0.05, until: "game.sim.block?.state === 'hanging' && Math.abs(game.sim.block.x) < 0.7 && game.sim.block.t > 1" });
  } },
  { title: ['Stand through', 'earthquakes'], play: () => {
    game.start('endless');
    tower({ mats: ['brick', 'concrete', 'steel', 'timber', 'brick', 'timber', 'concrete'], lean: 0.3, loose: true, wind: 0, seed: 12, hazard: 'quake', safe: 99 });
    game.sim.startHazard();
    run(6, { until: 'game.sim.hazard.t > 1.6 && Math.abs(game.sim.block.x) < 0.8' });
    settle();
  } },
  { title: ['Nine kinds', 'of floor'], play: () => { game.ui.shop('floors'); } },
];

const font = readFileSync(new URL('../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2', import.meta.url)).toString('base64');

async function capture(device, shot) {
  const t = await open({ ...device.view, scale: device.scale, insets: { left: 0, right: 0, ...device.insets }, save: SAVE });
  await t.ev(() => {
    game.view.ratio = devicePixelRatio;
    game.view.resize();
    // A welded tower of the given floors, a `loose` one that leans, or `start` leaning floors of concrete.
    window.tower = ({ mats, loose, ...o }, seconds = 0) => {
      const Sim = game.sim.constructor;
      game.sim = new Sim({ gifts: false, loadout: ['concrete', 'brick', 'timber', 'glass'], ...o });
      (mats || []).forEach((m, i) => game.sim.addBlock(m, loose && i ? o.lean : 0));
      game.sim.solve();
      if (mats && !loose) game.sim.weldAll();
      game.sim.delivered = 0;
      game.sim.nextBlock();
      game.sim.drain();
      game.view.snap = true;
      if (seconds) run(seconds);
    };
    window.settle = () => document.getAnimations().forEach(a => { try { a.finish(); } catch { /* an endless one */ } });
  });
  await t.ev(shot.play);
  await t.page.waitForTimeout(700);
  await t.ev(() => document.querySelectorAll('.fx .chip').forEach(c => c.remove()));
  const picture = await t.page.screenshot({ type: 'png' });
  if (t.errors.length) throw new Error(t.errors.join('\n'));
  await t.close();
  return picture.toString('base64');
}

// The headline on the game's own blueprint sheet, the screen below it.
const poster = (shot, picture, [w, h]) => `<!DOCTYPE html><style>
  @font-face { font-family: A; src: url(data:font/woff2;base64,${font}); font-weight: 100 900; font-stretch: 62% 125%; }
  body { margin: 0; width: ${w}px; height: ${h}px; overflow: hidden; position: relative; background: linear-gradient(rgba(255,255,255,.06) 3px, transparent 3px) 0 0/${w / 15}px ${w / 15}px, linear-gradient(90deg, rgba(255,255,255,.06) 3px, transparent 3px) 0 0/${w / 15}px ${w / 15}px, linear-gradient(#2a86dc, #0b3263); }
  h1 { margin: 0; position: absolute; top: ${h * 0.036}px; width: 100%; text-align: center; font: 900 ${Math.min(w * 0.112, h * 0.051)}px/.98 A; font-stretch: 118%; letter-spacing: -.04em; color: #fff; -webkit-text-stroke: ${w * 0.018}px #0a3569; paint-order: stroke fill; filter: drop-shadow(0 ${w * 0.009}px 0 #06264a); }
  h1 span { display: block; } h1 span + span { color: #ffc81f; }
  img { position: absolute; left: 50%; top: ${h * 0.15}px; height: ${h * 0.83}px; transform: translateX(-50%); border-radius: ${w * 0.075}px; box-shadow: 0 0 0 ${w * 0.011}px #06264a, 0 0 0 ${w * 0.015}px rgba(255,255,255,.35), 0 ${w * 0.03}px ${w * 0.08}px rgba(3,18,40,.6); }
</style><h1><span>${shot.title[0]}</span><span>${shot.title[1]}</span></h1><img src="data:image/png;base64,${picture}">`;

mkdirSync(OUT, { recursive: true });
const browser = await start();
try {
  for (const [name, device] of Object.entries(DEVICES)) {
    if (ONLY && ONLY !== name) continue;
    for (const [i, shot] of SHOTS.entries()) {
      if (NUMBERS && !NUMBERS.split(',').includes(String(i + 1))) continue;
      const picture = await capture(device, shot);
      for (const { name: folder, size } of [{ name, size: device.size }, ...(device.also ? [device.also] : [])]) {
        const page = await browser.newPage({ viewport: { width: size[0], height: size[1] } });
        await page.setContent(poster(shot, picture, size));
        await page.evaluate(() => Promise.all([document.fonts.ready, document.images[0].decode()]));
        mkdirSync(`${OUT}/${folder}`, { recursive: true });
        await page.screenshot({ path: `${OUT}/${folder}/${i + 1}.jpg`, type: 'jpeg', quality: 92 });
        await page.close();
      }
      console.log(name, i + 1, shot.title.join(' '));
    }
  }
} finally { await stop(); }
