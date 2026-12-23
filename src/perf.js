// On-device speed test. Only in builds made with VITE_PERF=1 (see main.js), never in a release.
// Prints lines starting with PERF to the console: where the load time went, then frame times for a
// few heavy scenes with one effect switched off at a time, to show what the phone spends its time on.
import { generatePBR } from './pbr.js';

const say = (what, data) => console.log(`PERF ${what} ${JSON.stringify(data)}`);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const round = x => Math.round(x * 10) / 10;

export async function runPerf(game) {
  const g = game, r = g.renderer;
  g.save.settings.quality = 'high'; // stop auto quality from changing things mid-test
  say('boot', {
    ...g.bootTimes, untilReady: Math.round(performance.now()),
    dpr: devicePixelRatio, screen: [innerWidth, innerHeight], parallelCompile: !!r.getContext().getExtension('KHR_parallel_shader_compile'),
    programs: r.info.programs.length,
  });
  let t0 = performance.now();
  generatePBR('high');
  say('oldTextureStep', { ms: Math.round(performance.now() - t0) });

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
  const quality = async (auto) => { g.save.settings.quality = auto ? 'auto' : 'high'; g.applyQuality(); await sleep(500); };
  await quality(true); // as players get it: no ambient occlusion on phones
  await measure('menu');
  await start('level9', {}, 9);
  await measure('level9');
  await start('city', { sandbox: 'city', themeIdx: 0 });
  await measure('city');
  for (const [name, off, on] of [
    ['bloom', () => { g.bloom.enabled = false; }, () => { g.bloom.enabled = true; }],
    ['shadows', () => { r.shadowMap.autoUpdate = false; }, () => { r.shadowMap.autoUpdate = true; }],
    ['lens', () => { g.lens.enabled = false; }, () => { g.lens.enabled = true; }],
    ['clouds', () => g.env.clouds.forEach(c => { c.visible = false; }), () => g.env.setLowQuality(g.lowQuality || g.isTouch)],
    ['ratio1', () => { r.setPixelRatio(1); g.composer.setPixelRatio(1); g.resize(); }, () => g.applyQuality()],
  ]) { off(); await measure(`city without ${name}`, 2000); on(); }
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
