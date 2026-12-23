// On-device speed test. Only in builds made with VITE_PERF=1 (see main.js), never in a release.
// Prints lines starting with PERF to the console: where the load time went, then frame times for a
// few heavy scenes with one effect switched off at a time, to show what the phone spends its time on.
import { saving } from './save.js';

const say = (what, data) => console.log(`PERF ${what} ${JSON.stringify(data)}`);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const round = x => Math.round(x * 10) / 10;

export async function runPerf(game) {
  const g = game, r = g.renderer;
  saving.on = false; // never touch the player's progress
  g.autoQuality = () => {}; // hold the quality still, or the scenes can't be compared
  say('boot', {
    ...g.bootTimes, untilReady: Math.round(performance.now()),
    dpr: devicePixelRatio, screen: [innerWidth, innerHeight], parallelCompile: !!r.getContext().getExtension('KHR_parallel_shader_compile'),
    programs: r.info.programs.length,
  });
  let t0;

  // Frame interval is what the player sees; js is the main-thread part of it. A long interval with
  // little js means the graphics chip is the limit.
  const draw = g.frame.bind(g);
  let js = [], gaps = [], last = 0;
  r.setAnimationLoop(() => {
    const a = performance.now();
    if (last) gaps.push(a - last);
    last = a;
    draw();
    js.push(performance.now() - a);
  });
  const measure = async (name, ms = 3000) => {
    await sleep(300);
    js = []; gaps = [];
    await sleep(ms);
    const q = (list, p) => round(list.slice().sort((a, b) => a - b)[Math.floor(list.length * p)] ?? 0);
    say(name, { fps: Math.round(gaps.length / ms * 1000), gap: q(gaps, 0.5), gap95: q(gaps, 0.95), worst: q(gaps, 0.999), js: q(js, 0.5), js95: q(js, 0.95), ratio: r.getPixelRatio() });
  };
  const start = async (name, opts, level = 0) => {
    g.ui.closeModal();
    t0 = performance.now();
    g.startLevel(level, opts);
    const built = performance.now() - t0;
    const n = js.length;
    while (js.length < n + 2) await sleep(10); // the first frames compile whatever shaders are new
    say(`start:${name}`, { build: Math.round(built), untilDrawn: Math.round(performance.now() - t0), blocks: g.totalBlocks, programs: r.info.programs.length });
    await sleep(2200);
  };
  const fire = weapon => {
    g.save.unlocked[weapon] = true;
    if (!g.loadout.includes(weapon)) g.loadout.push(weapon);
    g.charges[weapon] = 9;
    g.selectProjectile(weapon);
    const b = g.blocks.filter(b => b.alive).sort((a, b) => a.pos.y - b.pos.y)[Math.floor(g.blocks.length / 3)];
    if (!b) return;
    const v = b.pos.clone().project(g.camera);
    g.pointer.set(v.x, v.y);
    g.aimPoint = null;
    g.fire();
  };

  g.save.seenTutorial = true;
  g.save.settings.quality = 'auto'; // what players get by default
  g.setQuality(false);
  g.applyQuality();
  await sleep(5000); // let the background shader work finish
  await measure('menu');
  await start('level9', {}, 9);
  await measure('level9');
  await start('city', { sandbox: 'city', themeIdx: 0 });
  await measure('city');
  const rebuildGlass = simple => {
    g.wantsSimpleGlass = () => simple;
    g.buildMaterials();
    for (const [mat, bm] of Object.entries(g.instMeshes)) bm.material = g.blockMats[mat];
  };
  const samples = n => { for (const t of [g.composer.renderTarget1, g.composer.renderTarget2]) { t.samples = n; t.dispose(); } };
  for (const [name, off, on] of [
    ['with refracting glass', () => rebuildGlass(false), () => rebuildGlass(true)],
    ['with shadows every frame', () => { r.shadowMap.autoUpdate = true; }, () => { r.shadowMap.autoUpdate = false; }],
    ['without edge smoothing', () => samples(0), () => samples(4)],
    ['without bloom', () => { g.bloom.enabled = false; }, () => { g.bloom.enabled = true; }],
    ['at ratio 1', () => { r.setPixelRatio(1); g.composer.setPixelRatio(1); g.resize(); }, () => g.applyQuality()],
  ]) { off(); await sleep(700); await measure(`city ${name}`, 2000); on(); }
  fire('bomb'); await sleep(1200); fire('meteor');
  await measure('city exploding', 5000);
  await start('glass', { sandbox: 'skyscraper', themeIdx: 6 });
  await measure('glass at night');
  fire('bomb');
  await measure('glass exploding', 4000);
  await start('storm', { sandbox: 'castle', themeIdx: 5 });
  await measure('storm');
  say('done', { memoryTextures: r.info.memory.textures, geometries: r.info.memory.geometries });
}
