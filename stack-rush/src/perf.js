// On-device check. Only in builds made with VITE_PERF=1 (see main.js), never in a release.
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
