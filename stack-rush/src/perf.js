// On-device checks. Only in builds made with VITE_PERF set (see main.js), never in a release.
// VITE_PERF=1 plays the game (runPerf); VITE_PERF=cost finds what the graphics chip spends its time on (runCost).
// Plays by itself and prints lines starting with PERF: load time, frame times at each height and
// through a collapse, and anything that does not fit the real screen.
import { Sim } from './sim.js';
import { runOptions } from './progress.js';

// Anything off the screen, cut off, or able to scroll. Phones must show every screen whole.
export const misfits = () => {
  const out = [], W = innerWidth, H = innerHeight, cut = 'button,b,small,p,h1,h2,h3,.panel,.body,.t,.rows,.cards,.levels';
  for (const e of document.querySelectorAll('#ui *')) {
    if (e.closest('svg,.rays,.call')) continue;
    const r = e.getBoundingClientRect(), name = `${e.tagName}.${e.className} "${(e.textContent || '').trim().slice(0, 24)}"`;
    if (!r.width || e.matches('.veil')) continue;
    if (r.right > W + 1 || r.left < -1 || r.bottom > H + 1 || r.top < -1) out.push(`off screen: ${name}`);
    else if (!e.matches('.hit,.figure,.figure b,.score b,h1') && e.matches(cut) && getComputedStyle(e).display !== 'inline' && (e.scrollHeight > e.clientHeight + 3 || e.scrollWidth > e.clientWidth + 3)) out.push(`cut off: ${name}`);
  }
  if (document.scrollingElement.scrollHeight > H + 1) out.push('the page scrolls');
  return out;
};

const say = (what, data) => console.log(`PERF ${what} ${JSON.stringify(data)}`);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (test, ms) => { const end = performance.now() + ms; while (!test() && performance.now() < end) await sleep(50); return !!test(); };

export async function runPerf(game) {
  const { view, ui } = game, r = view.renderer;
  game.store = () => {}; // never touch the player's progress
  const style = getComputedStyle(document.documentElement);
  say('boot', { ready: Math.round(performance.now()), dpr: devicePixelRatio, screen: [innerWidth, innerHeight], top: style.getPropertyValue('--top'), programs: r.info.programs.length });

  // The gap between frames is what the player sees; js is the main-thread part of it.
  let js = [], gaps = [], last = 0, skill = 0, slow = [], events = [], textures = 0;
  const handle = game.handle.bind(game);
  game.handle = e => { if (e.type !== 'release') events.push(e.type === 'land' ? `${e.grade} ${e.block.mat}` : e.type); handle(e); };
  const frame = game.frame.bind(game);
  game.frame = dt => {
    const a = performance.now();
    if (last) gaps.push(a - last);
    // What happened in the frame before a slow one.
    if (last && a - last > 34) slow.push({ ms: Math.round(a - last), js: Math.round(js.at(-1) ?? 0), metres: game.sim.metres, state: game.state, look: view.sky.envKey, textures: r.info.memory.textures - textures, events });
    last = a;
    events = [];
    textures = r.info.memory.textures;
    const b = game.sim.block;
    if (skill && game.state === 'play' && b?.state === 'hanging' && Math.abs(b.x - game.sim.topX) < skill) game.press();
    frame(dt);
    js.push(performance.now() - a);
  };
  const report = name => {
    const q = (list, p) => Math.round((list.slice().sort((a, b) => a - b)[Math.floor(list.length * p)] ?? 0) * 10) / 10;
    const total = gaps.reduce((a, b) => a + b, 0);
    say(name, { fps: Math.round(gaps.length / total * 1000), gap: q(gaps, 0.5), gap95: q(gaps, 0.95), worst: q(gaps, 0.9999), over34ms: gaps.filter(g => g > 34).length, js: q(js, 0.5), js95: q(js, 0.95), ratio: view.ratio, halfShadows: !r.shadowMap.autoUpdate, metres: game.sim.metres, programs: r.info.programs.length });
    if (slow.length) say(`slow:${name}`, slow.slice(0, 12));
  };
  const clear = () => { js = []; gaps = []; last = 0; slow = []; };
  const measure = async (name, ms) => { clear(); await sleep(ms); report(name); };
  const fit = async name => { await sleep(700); say(`fits:${name}`, misfits()); };

  await sleep(3000);
  await measure('menu', 4000);
  await fit('home');
  for (const [name, open] of Object.entries({ floors: () => ui.shop('floors'), cranes: () => ui.shop('crane'), upgrades: () => ui.shop('upgrades'), store: () => ui.shop('store'), today: () => ui.today(), trophies: () => ui.trophies(), settings: () => ui.settings(), challenges: () => ui.challenges(), level: () => ui.level(48) })) { open(); await fit(name); }

  const run = floors => {
    game.start('endless');
    if (floors) { game.sim = new Sim({ ...runOptions(game.save, 'endless', { day: game.day() }), start: floors }); view.snap = true; }
  };
  for (const [name, floors] of [['city', 0], ['clouds', 18], ['sunset', 34], ['aurora', 50], ['orbit', 72]]) {
    run(floors);
    skill = 0.05;
    await measure(name, 9000);
  }
  for (const kind of ['storm', 'quake']) {
    run(4);
    game.sim.o.hazard = kind;
    game.sim.hazardsPassed = { storm: 0, quake: 0 };
    game.sim.startHazard();
    skill = 0.05;
    await sleep(3000);
    await measure(kind, 7000);
  }
  await fit('hud');

  run(12);
  await sleep(2500);
  skill = 0.05;
  await sleep(4000);
  clear();
  for (let i = 0; i < 40 && game.state === 'play'; i++) { skill = 0; if (game.sim.block?.state === 'hanging' && game.sim.block.x - game.sim.topX > 0.9) game.press(); await sleep(60); if (i === 39) i = game.sim.over ? 39 : 0; }
  say('fell', { engine: !!view.debris.world, after: await until(() => ['offer', 'results'].includes(game.state), 12000), state: game.state });
  report('collapse');
  await fit('after the fall');
  if (game.state === 'offer') { game.noThanks(); await sleep(4000); await fit('results'); }
  say('done', { textures: r.info.memory.textures, geometries: r.info.memory.geometries });
}

// Milliseconds the graphics chip takes for one frame, at full resolution, whole and with one part left out at a time.
export async function runCost(game) {
  const { view, ui } = game, { renderer: r, scene, camera, world } = view, gl = r.getContext(), pixel = new Uint8Array(4);
  game.store = () => {};
  view.watchSpeed = () => {}; // this check chooses the resolution itself
  const setRatio = k => { view.ratio = k; view.resize(); };
  const time = n => {
    const list = [];
    for (let i = 0; i < n; i++) {
      const a = performance.now();
      r.render(scene, camera);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // waits until the picture is finished
      list.push(performance.now() - a);
    }
    return Math.round(list.sort((x, y) => x - y)[n >> 1] * 10) / 10;
  };
  const gaps = async ms => {
    let n = 0, on = true;
    const t = performance.now(), tick = () => { n++; if (on) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    await sleep(ms);
    on = false;
    return Math.round((n * 1000) / (performance.now() - t));
  };
  const floors = Object.values(view.floors.kinds).flatMap(k => [k.solid, k.panes]).filter(Boolean);
  const parts = { floors, glass: floors.filter(m => m.material === view.floors.glassMat), city: [world.city], buildings: world.city.children.filter(m => m.isInstancedMesh), site: [world.site], sky: [view.sky.dome], birds: [view.birds.mesh], clouds: [world.clouds], earth: [world.earth] };

  await sleep(3000);
  for (const [name, start] of [['menu', null], ['city', 4], ['clouds', 18], ['sunset', 34], ['aurora', 50], ['orbit', 72], ['menu again', null]]) {
    if (start === null) game.toMenu(); else {
      game.start('endless');
      game.sim = new Sim({ ...runOptions(game.save, 'endless', { day: game.day() }), start });
      view.snap = true;
    }
    const out = {};
    for (const ratio of [2, 1.4]) { setRatio(ratio); await sleep(700); out[`fps ${ratio}`] = await gaps(2000); }
    setRatio(2);
    const el = document.querySelector('#ui');
    el.style.display = 'none';
    await sleep(500);
    out['fps 2, no interface'] = await gaps(2000);
    el.style.display = '';
    await sleep(300);
    // From here to the end of the loop nothing waits, so the game cannot change the scene in between.
    out.whole = time(25);
    view.gloom = view.weather.u.strength.value = 1;
    view.weather.rain.visible = true;
    view.sky.set(game.sim.metres, 1);
    out['in a storm'] = time(25);
    view.gloom = 0;
    view.weather.rain.visible = false;
    view.sky.set(game.sim.metres);
    r.shadowMap.autoUpdate = false;
    out['- shadows'] = time(25);
    r.shadowMap.autoUpdate = true;
    for (const [part, meshes] of Object.entries(parts)) {
      const shown = meshes.filter(m => m.visible);
      if (!shown.length) continue;
      shown.forEach(m => { m.visible = false; });
      out[`- ${part}`] = time(25);
      shown.forEach(m => { m.visible = true; });
    }
    setRatio(1.4);
    out['at 1.4'] = time(25);
    setRatio(2);
    say(`cost:${name}`, out);
    await sleep(500);
  }
  say('done', {});
}
