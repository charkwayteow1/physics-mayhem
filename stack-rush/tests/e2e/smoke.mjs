// Plays the built game in phone-sized browsers: npm run build && npm run test:e2e [size] [folder for screenshots]
import assert from 'node:assert/strict';
import { misfits, open, start, stop } from './page.mjs';

const SIZES = { small: [320, 568], se: [375, 667], iphone: [402, 874, { top: 62, bottom: 34, left: 0, right: 0 }], max: [440, 956, { top: 62, bottom: 34, left: 0, right: 0 }], ipad: [1024, 1366], mini: [744, 1133], wide: [1366, 1024], land: [844, 390] };
const only = process.argv[2], SHOTS = process.argv[3];
const RICH = { coins: 23400, floors: ['concrete', 'timber', 'brick'], loadout: ['concrete', 'timber'], stars: Object.fromEntries(Array.from({ length: 24 }, (_, i) => [i, 7])), stats: { best: 1132, metres: 90000 }, streak: { n: 12, day: '', freezes: 1 }, seen: { drop: true, brace: true } };

async function fits(name, [width, height, insets]) {
  const t = await open({ width, height, insets, save: RICH }), { page, ev } = t;
  const check = async what => { await page.waitForTimeout(260); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${what}.png` }); assert.deepEqual(await ev(misfits), [], `${name}: ${what}`); };
  await check('home');
  for (const [what, call] of [['floors', "shop('floors')"], ['cranes', "shop('crane')"], ['upgrades', "shop('upgrades')"], ['today', 'today()'], ['trophies', 'trophies()'], ['settings', 'settings()'], ['reset', 'askReset()'], ['levels', 'challenges()'], ['level', 'level(48)']]) {
    await ev(c => new Function(`game.ui.${c}`)(), call);
    await check(what);
  }
  await ev(() => game.play('endless'));
  await t.run(6, { skill: 0.1 });
  await check('hud');
  await ev(() => game.pause());
  await check('pause');
  await ev(() => { game.resume(); game.state = 'offer'; game.ui.offer({ metres: 1288, cost: 240, canPay: true, ad: true }); });
  await check('offer');
  // The fullest results screen there can be.
  await ev(() => { game.state = 'results'; game.result = { seen: true, mode: 'endless', metres: 1288, floors: 352, perfects: 231, combo: 112, best: 1132, isBest: true, stars: 0, newStars: 0, coins: 2245, streak: { n: 12, pay: 120 }, missions: [{ id: 'combo', goal: 7, pay: 220 }], trophies: [{ pay: 100 }, { pay: 100 }], metresBefore: 90000, metresAfter: 91288, next: { id: 'glass', cost: 1400 } }; game.ui.results(game.result, { canDouble: true }); });
  await page.waitForTimeout(300);
  await check('results');
  assert.deepEqual(t.errors, []);
  await t.close();
}

// A brand new player's first minutes, by touch.
async function firstRun() {
  const t = await open({ width: 390, height: 844 }), { page, ev, tap, run } = t;
  await tap('.go');
  assert.equal(await ev(() => game.state), 'play');
  assert.match(await page.locator('#tip').innerText(), /green side/i);
  await run(3, { until: "game.sim.block?.state === 'hanging'" });
  await page.touchscreen.tap(120, 300);
  await page.touchscreen.tap(120, 300); // a double tap drops one floor
  await run(1.2);
  assert.equal(await ev(() => game.sim.blocks.length + game.sim.misses - game.sim.o.start), 1);
  // Around the pause and brace buttons a near miss still counts as the button, not as a drop.
  await run(3, { until: "game.sim.block?.state === 'hanging'" });
  const b = await page.locator('.braceb span').boundingBox();
  await page.touchscreen.tap(b.x - 14, b.y - 12);
  assert.deepEqual(await ev(() => [game.sim.block.state, game.sim.braces]), ['hanging', 0]);
  // Floors on the green side save the leaning tower; then come two special floors and a storm.
  await ev(() => {
    for (let i = 0; i < 12 && game.saving; i++) {
      run(3, { until: "game.sim.block?.state === 'hanging'" });
      const { sim } = game;
      sim.block.x = sim.topX - Math.sign(sim.pull) * 0.2 * sim.w;
      game.press();
      run(1);
    }
  });
  assert.equal(await ev(() => game.saving), false);
  await run(20, { skill: 0.05, until: "game.sim.hazard?.t > 0 || game.state !== 'play'" });
  assert.deepEqual(await ev(() => [game.state, game.sim.hazard?.kind, game.sim.blocks.some(b => b.mat === 'glass')]), ['play', 'storm', true]);
  // Miss until the run is over; the results count up from nothing.
  await ev(() => { for (let i = 0; i < 9 && game.state === 'play'; i++) { run(3, { until: "game.sim.block?.state === 'hanging'" }); game.sim.block.x = 9; game.press(); run(1.5); } });
  await ev(() => { window.seen = []; new MutationObserver(() => { const b = document.querySelector('#figure b'); if (b && game.state === 'results') window.seen.push(b.textContent); }).observe(document.getElementById('ui'), { childList: true, subtree: true, characterData: true }); });
  assert.equal(await run(8, { until: "game.state === 'results'" }), 'results');
  await page.waitForTimeout(2000);
  const seen = await ev(() => window.seen);
  assert.equal(seen[0], '0');
  assert.ok(new Set(seen).size > 5);
  await page.locator('#figure').click(); // a tap skips the rest
  await page.waitForTimeout(500);
  assert.equal(await page.locator('#figure b').innerText(), String(await ev(() => game.result.metres)));
  assert.equal(await page.locator('#earn b').innerText(), `+${await ev(() => game.result.coins)}`);

  // To the shop and back: the result is still there and does not count again.
  await tap('.foot [data-do^="shop"]');
  await tap('[data-do="back"]');
  assert.equal(await page.locator('#figure b').innerText(), String(await ev(() => game.result.metres)));
  // Two quick taps on "Build again" start one run and drop nothing.
  await page.waitForTimeout(470);
  await page.locator('.go').dblclick();
  assert.deepEqual(await ev(() => [game.state, game.sim.drops]), ['play', 0]);
  await tap('.pause');
  assert.equal(await ev(() => game.state), 'paused');
  await tap('[data-do="endRun"]');
  assert.deepEqual(t.errors, []);
  await t.close();
}

async function shopping() {
  const t = await open({ width: 390, height: 844, save: { coins: 5000, seen: { drop: true, saved: true } } }), { page, ev, tap } = t;
  await tap('[data-do="shop:floors"]');
  const card = page.locator('#floor-glass');
  await page.waitForTimeout(470);
  const was = await card.boundingBox();
  await card.dblclick(); // buys it once, and does not unload it again
  assert.deepEqual(await ev(() => [game.save.coins, game.save.loadout.includes('glass')]), [3600, true]);
  await page.locator('.slot button').click(); // the unlock is celebrated
  await page.waitForFunction(() => !document.querySelector('.reward'));
  const now = await card.boundingBox();
  assert.deepEqual([now.x, now.y].map(Math.round), [was.x, was.y].map(Math.round), 'the shop has not moved');
  await tap('[data-do="shop:upgrades"]');
  await tap('[data-do="upgrade:brace"]');
  assert.deepEqual(await ev(() => [game.save.coins, game.save.up.brace]), [3350, 1]);
  await tap('[data-do="back"]');
  assert.ok(await page.locator('.home').isVisible(), 'back leaves the shop in one step');
  // A gift: the button only comes once the number has counted up.
  await tap('[data-do="today"]');
  await tap('[data-do="gift"]');
  assert.equal(await page.locator('.slot button').count(), 0);
  await page.locator('.slot button').waitFor({ timeout: 4000 });
  await tap('.slot button');
  await page.waitForFunction(() => !document.querySelector('.reward'));
  // Progress survives a reload.
  const coins = await ev(() => game.save.coins);
  await page.waitForTimeout(400);
  assert.equal(await ev(() => JSON.parse(localStorage.getItem('sway-heights-save')).coins), coins);
  assert.deepEqual(t.errors, []);
  await t.close();
}

async function challenge() {
  const t = await open({ width: 390, height: 844, save: { seen: { drop: true } } }), { page, ev, tap, run } = t;
  await tap('[data-do="challenges"]');
  await tap('.levels .next');
  await tap('.go');
  assert.equal(await run(90, { skill: 0.05, until: "game.state !== 'play'" }), 'won');
  await page.waitForFunction(() => game.state === 'results');
  await page.waitForTimeout(4500);
  assert.ok(await page.locator('.huge .on').count() >= 1);
  await tap('[data-do="nextLevel"]');
  assert.deepEqual(await ev(() => [game.state, game.challenge.id]), ['play', 1]);
  assert.deepEqual(t.errors, []);
  await t.close();
}

// Missions finished on another day are paid on opening, once the player can see it.
async function newDay() {
  const t = await open({ width: 390, height: 844, save: { coins: 10, missions: { day: '2020-01-01', list: [{ id: 'floors', goal: 30, n: 30, pay: 80 }] } } });
  await t.page.waitForSelector('.reward');
  assert.equal(await t.ev(() => game.save.coins), 90);
  await t.page.locator('.slot button').click({ timeout: 5000 });
  assert.equal(await t.page.locator('#coins').innerText(), '90');
  assert.equal(await t.ev(() => game.save.missions.list.length), 3);
  assert.deepEqual(t.errors, []);
  await t.close();
}

// The physics engine is large and arrives late, or never: the tower still falls and the run still ends.
async function noPhysics() {
  const t = await open({ width: 390, height: 844, before: () => { WebAssembly.instantiate = () => Promise.reject(new Error('blocked')); localStorage.setItem('sway-heights-save', '{"seen":{"drop":true,"saved":true}}'); } });
  await t.ev(() => game.play('endless'));
  await t.run(9, { skill: 0.06 });
  await t.ev(() => { for (let i = 0; i < 30 && game.state === 'play'; i++) { run(3, { until: "game.sim.block?.state === 'hanging' || game.state !== 'play'" }); if (game.sim.block?.state === 'hanging') { game.sim.block.x = game.sim.topX + 0.3 * game.sim.w; game.press(); } run(0.6, { until: "game.state !== 'play'" }); } });
  assert.equal(await t.ev(() => game.state), 'falling');
  if (SHOTS) { await t.run(2); await t.page.screenshot({ path: `${SHOTS}/noPhysics.png` }); }
  assert.equal(await t.run(8, { until: "game.state !== 'falling'" }), 'results');
  assert.deepEqual(t.errors, []);
  await t.close();
}

const parts = { ...Object.fromEntries(Object.entries(SIZES).map(([n, s]) => [n, () => fits(n, s)])), firstRun, shopping, challenge, newDay, noPhysics };
await start();
try {
  for (const [name, part] of Object.entries(parts)) if (!only || only === name) { await part(); console.log('ok', name); }
} finally { await stop(); }
