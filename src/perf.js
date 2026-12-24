// On-device speed test. Only in builds made with VITE_PERF=1 (see main.js), never in a release.
// Prints lines starting with PERF to the console: where the load time went, then frame times for a
// few heavy scenes with one effect switched off at a time, to show what the phone spends its time on.
import { saving } from './save.js';
import { makeCliffMaterial, makeGroundMaterial } from './terrain.js';

const say = (what, data) => console.log(`PERF ${what} ${JSON.stringify(data)}`);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const round = x => Math.round(x * 10) / 10;

export async function runPerf(game) {
  const g = game, r = g.renderer;
  saving.on = false; // never touch the player's progress
  g.resting = () => false; // always the full rate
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
  const loop = () => {
    const a = performance.now();
    if (last) gaps.push(a - last);
    last = a;
    draw();
    js.push(performance.now() - a);
  };
  r.setAnimationLoop(loop);
  const measure = async (name, ms = 3000) => {
    await sleep(300);
    js = []; gaps = [];
    await sleep(ms);
    const q = (list, p) => round(list.slice().sort((a, b) => a - b)[Math.floor(list.length * p)] ?? 0);
    say(name, { fps: Math.round(gaps.length / ms * 1000), gap: q(gaps, 0.5), gap95: q(gaps, 0.95), worst: q(gaps, 0.999), js: q(js, 0.5), js95: q(js, 0.95), ratio: r.getPixelRatio() });
  };
  // The real cost of a frame, also when it fits easily between two screen refreshes: draws as fast
  // as possible, and reading a pixel back waits for the graphics chip. This is what makes heat.
  // The variants take turns in a new order every round, so a warming phone doesn't favour any.
  const compare = async (name, parts, rounds = 8, frames = 12) => {
    const gl = r.getContext(), px = new Uint8Array(4), ms = Object.fromEntries(Object.keys(parts).map(k => [k, []]));
    const drawn = n => {
      const a = performance.now();
      for (let i = 0; i < n; i++) {
        g.draw(1 / 60);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      }
      return (performance.now() - a) / n;
    };
    r.setAnimationLoop(null);
    for (let round = -1; round < rounds; round++) {
      for (const k of Object.keys(parts).sort(() => Math.random() - 0.5)) {
        const [off, on] = parts[k];
        off?.();
        drawn(3); // compiles or allocates
        const t = drawn(frames);
        if (round >= 0) ms[k].push(t); // the first round only warms up
        on?.();
        await sleep(0);
      }
    }
    for (const [k, list] of Object.entries(ms)) {
      list.sort((a, b) => a - b);
      say(`cost:${name} ${k}`, { ms: round(list[list.length >> 1]), low: round(list[0]), high: round(list.at(-1)) });
    }
    r.setAnimationLoop(loop);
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
  const samples = n => { for (const t of [g.composer.renderTarget1, g.composer.renderTarget2, g.phonePost.target]) { t.samples = n; t.dispose(); } };
  const hide = list => list.filter(o => o?.visible).map(o => { o.visible = false; return o; });
  for (const level of [20, 27, 45]) {
    await start(`level${level}`, {}, level);
    const tops = g.islandMeshes, sides = g.mesaMeshes, [top, side] = [tops[0].material, sides[0].material];
    const full = makeCliffMaterial(g.pbr), fullTop = makeGroundMaterial(g.pbr);
    full.mat.color.copy(side.color); fullTop.color.copy(top.color); fullTop.map = top.map; fullTop.normalMap = top.normalMap; fullTop.roughnessMap = top.roughnessMap;
    for (const k of Object.keys(full.uniforms)) full.uniforms[k].value = g.cliffUniforms[k].value;
    let hidden = [];
    const show = () => { for (const o of hidden) o.visible = true; };
    const without = pick => [() => { hidden = hide(pick()); }, show];
    const ratio = n => [() => { r.setPixelRatio(n); g.composer.setPixelRatio(n); g.resize(); }, () => g.applyQuality()];
    const smooth = n => [() => samples(n), () => samples(4)];
    const phonePost = g.phonePost;
    await compare(level, {
      'as shipped': [],
      'composer': [() => { g.phonePost = null; }, () => { g.phonePost = phonePost; }],
      'without discard': [() => { phonePost.forget = false; }, () => { phonePost.forget = true; }],
      'full cliffs and ground': [() => { for (const m of sides) m.material = full.mat; for (const m of tops) m.material = fullTop; }, () => { for (const m of sides) m.material = side; for (const m of tops) m.material = top; }],
      'smoothing 2': smooth(2), 'smoothing 0': smooth(0),
      'no bloom': [() => { g.bloom.enabled = false; }, () => { g.bloom.enabled = true; }],
      'ratio 1.25': ratio(1.25), 'ratio 1': ratio(1),
      'no islands': without(() => [g.island]), 'no blocks': without(() => Object.values(g.instMeshes)),
      'no clouds': without(() => [...g.env.clouds, g.env.puffs]), 'no sky': without(() => [g.env.sky, g.env.stars, g.env.aurora]),
      'no scene': without(() => [g.scene]),
      'with shadows every frame': [() => { r.shadowMap.autoUpdate = true; }, () => { r.shadowMap.autoUpdate = false; }],
    });
  }
  await start('city', { sandbox: 'city', themeIdx: 0 });
  await measure('city');
  const rebuildGlass = simple => {
    g.wantsSimpleGlass = () => simple;
    g.buildMaterials();
    for (const [mat, bm] of Object.entries(g.instMeshes)) bm.material = g.blockMats[mat];
  };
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
