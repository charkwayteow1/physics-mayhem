// Opens the built game in a phone-sized browser, with the clock in the test's hands: software
// rendering is slow, so time is stepped by hand and only the last frame of each step is drawn.
import { createRequire } from 'node:module';
import { preview } from 'vite';
export { misfits } from '../../src/perf.js';

const load = () => { for (const from of [import.meta.url, '/']) try { return createRequire(from)('playwright'); } catch { /* try the next */ } throw new Error('Playwright is not installed'); };
const PORT = 4300 + (process.pid % 600);
const URL_ = `http://127.0.0.1:${PORT}/?debug`;
let server, browser;

export async function start() {
  server = await preview({ preview: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' });
  browser = await load().chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  return browser;
}
export async function stop() { await browser.close(); await server.close(); }

export async function open({ width, height, scale = 1, insets, save, before, arg }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, isMobile: true, hasTouch: true });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/shader error/i.test(m.text())) errors.push(m.text().slice(0, 300)); });
  if (insets) await (await context.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets });
  if (before) await page.addInitScript(before, arg);
  else await page.addInitScript(s => localStorage.setItem('sway-heights-save', s), JSON.stringify(save || {}));
  await page.goto(URL_);
  await page.waitForFunction(() => window.game && !document.getElementById('loading'), null, { timeout: 90000 });
  await page.evaluate(() => {
    const { view } = game, r = view.renderer, draw = r.render.bind(r);
    r.setAnimationLoop(null);
    // Steps the game; `skill` is how close to the middle the player taps, `done` stops early.
    window.run = (seconds, { skill = 0, until = '' } = {}) => {
      const done = until && new Function('game', `return ${until}`);
      r.render = (s, c) => { if (s !== view.scene || r.getRenderTarget()) draw(s, c); };
      for (let t = 0; t < seconds && !(done && done(game)); t += 1 / 60) {
        const b = game.sim.block;
        if (skill && game.state === 'play' && b?.state === 'hanging' && Math.abs(b.x - game.sim.topX) < skill) game.press();
        game.frame(1 / 60);
      }
      r.render = draw;
      view.snap = true;
      game.frame(1 / 600);
      return game.state;
    };
  });
  const ev = (f, a) => page.evaluate(f, a);
  const tap = async sel => { await page.waitForTimeout(470); await page.locator(sel).first().click({ timeout: 8000 }); }; // past the double-tap guard
  return { page, errors, ev, tap, run: (s, o) => ev(([s, o]) => run(s, o), [s, o]), close: () => context.close() };
}
