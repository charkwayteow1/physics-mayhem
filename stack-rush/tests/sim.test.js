import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HAZARDS, Sim, STEP } from '../src/sim.js';
import { CHALLENGES, starsFor } from '../src/challenges.js';
import { MATERIALS } from '../src/materials.js';
import { fresh } from '../src/save.js';
import { runOptions } from '../src/progress.js';
import { play } from './bot.js';

// Lets go of the floor when it is `off` (share of the width) from the middle.
function place(sim, off = 0) {
  for (let i = 0; i < 2000 && sim.block?.state !== 'hanging'; i++) sim.step();
  if (sim.over) return sim.drain();
  const b = sim.block, n = sim.blocks.length, misses = sim.misses;
  b.x = sim.topX + off * sim.w;
  b.state = 'falling';
  b.v = 0;
  b.a = 0;
  for (let i = 0; i < 2000 && sim.blocks.length === n && sim.misses === misses && !sim.over; i++) sim.step();
  return sim.drain();
}
const calm = { wind: 0, gifts: false };

test('the same seed and the same taps always give the same tower', () => {
  const a = play({}, { error: 0.04, seed: 7, seconds: 60 }), b = play({}, { error: 0.04, seed: 7, seconds: 60 });
  assert.ok(a.blocks.length > 5);
  assert.deepEqual(a.blocks, b.blocks);
  assert.equal(a.metres, b.metres);
});

test('a Perfect snaps flush, and five in a row weld the tower', () => {
  const sim = new Sim(calm);
  place(sim);
  const e = place(sim, 0.03).find(x => x.type === 'land');
  assert.equal(e.grade, 'perfect');
  assert.ok(Math.abs(e.block.off || 0) < 1e-9);
  for (let i = 0; i < 2; i++) place(sim);
  assert.equal(sim.welds, 0);
  assert.ok(place(sim).some(x => x.type === 'weld'));
  assert.equal(sim.weld, sim.blocks.length - 1);
});

test('missing costs a heart and the run ends with the last one', () => {
  const sim = new Sim(calm);
  place(sim);
  for (const left of [2, 1, 0]) { place(sim, 0.9); assert.equal(sim.hearts, left); }
  assert.equal(sim.over, true);
});

test('piling floors to one side brings the tower down, and straight ones do not', () => {
  const side = new Sim(calm), straight = new Sim(calm);
  for (let i = 0; i < 14 && !side.over; i++) place(side, i ? 0.2 : 0);
  for (let i = 0; i < 14; i++) place(straight, i % 2 ? 0.08 : -0.08);
  assert.equal(side.over, true);
  assert.equal(straight.over, false);
});

test('a brace stands the tower back up without swinging, once', () => {
  const sim = new Sim(calm);
  for (let i = 0; i < 6; i++) place(sim, i ? 0.12 : 0);
  assert.equal(sim.useBrace(), true);
  assert.equal(sim.useBrace(), false);
  let lean = Math.abs(sim.theta);
  for (let i = 0; i < 1 / STEP; i++) { sim.step(); assert.ok(Math.abs(sim.theta) <= lean); lean = Math.abs(sim.theta); }
});

test('after a fall the player can build on, straight and with hearts', () => {
  const sim = new Sim(calm);
  for (let i = 0; i < 20 && !sim.over; i++) place(sim, i ? 0.2 : 0);
  const m = sim.metres;
  sim.revive();
  assert.equal(sim.over, false);
  assert.ok(sim.hearts >= 2 && sim.metres > 0 && sim.metres <= m);
  place(sim);
  assert.equal(sim.over, false);
});

test('zen never ends', () => {
  const sim = new Sim({ zen: true, wind: 0 });
  for (let i = 0; i < 30; i++) place(sim, i % 3 ? 0.3 : 0.9);
  assert.equal(sim.over, false);
});

test('metres are the sum of the floors, whatever they are made of', () => {
  const sim = new Sim({ ...calm, loadout: Object.keys(MATERIALS).filter(k => k !== 'gold') });
  for (let i = 0; i < 12; i++) place(sim);
  assert.equal(sim.metres, sim.blocks.reduce((n, b) => n + MATERIALS[b.mat].h, 0));
});

test('an ordinary run lasts long enough to be fun and short enough to want another', () => {
  const runs = Array.from({ length: 30 }, (_, i) => play({}, { error: 0.05, seed: i * 31 + 1 }).time).sort((a, b) => a - b);
  assert.ok(runs[15] > 20 && runs[15] < 100, `median ${runs[15].toFixed(0)} s`);
});

test('every challenge can be won, and with all three stars', () => {
  for (const c of CHALLENGES) {
    let best = 0;
    for (let seed = 1; seed < 60 && best !== 7; seed++) {
      const sim = play(c.options, { error: 0.012, seed, until: s => s.blocks.length - (c.options.start || 0) >= c.floors });
      if (!sim.over) best |= starsFor(c, sim);
    }
    assert.equal(best, 7, c.name);
  }
});

test('pulling a tower back from the edge pays once each time', () => {
  const sim = new Sim(calm);
  for (let i = 0; i < 9 && !sim.close; i++) place(sim, i ? 0.17 : 0);
  assert.equal(sim.close, true);
  const coins = sim.coins;
  sim.weldAll();
  for (let i = 0; i < 1 / STEP; i++) sim.step();
  assert.equal(sim.drain().filter(e => e.type === 'rescue').length, 1);
  assert.equal(sim.coins, coins + 10);
});

test('a floor dropped against the lean levels the tower and keeps the streak', () => {
  const lean = off => { const sim = new Sim(calm); for (let i = 0; i < 4; i++) place(sim, i ? 0.13 : 0); sim.combo = 2; const pull = sim.pull; const [e] = place(sim, off).filter(x => x.type === 'land'); for (let i = 0; i < 1 / STEP; i++) sim.step(); return { grade: e.grade, combo: sim.combo, moved: Math.abs(sim.pull) - Math.abs(pull) }; };
  const against = lean(-0.15), along = lean(0.15);
  assert.deepEqual([against.grade, against.combo], ['steady', 2]);
  assert.notEqual(along.grade, 'steady');
  assert.equal(along.combo, 0);
  assert.ok(against.moved < 0 && along.moved > 0);
});

test('storms and earthquakes are announced, pay double while they last, and can be stood through', () => {
  for (const hazard of ['storm', 'quake']) {
    const sim = new Sim({ ...calm, hazards: 3, hazard });
    for (let i = 0; i < 3; i++) place(sim);
    assert.equal(sim.hazard.kind, hazard);
    assert.equal(sim.force(hazard), 0, 'only a warning so far');
    for (let i = 0; i < (HAZARDS[hazard].warn + 2) / STEP; i++) sim.step();
    assert.equal(sim.force(hazard), 1);
    const [land] = place(sim).filter(e => e.type === 'land');
    assert.equal(land.coins, 2 * (1 + 2 + sim.combo));
    const before = sim.coins;
    for (let i = 0; i < HAZARDS[hazard].time / STEP && sim.hazard; i++) sim.step();
    assert.equal(sim.over, false);
    assert.deepEqual([sim.hazardsPassed[hazard], sim.coins - before], [1, HAZARDS[hazard].pay]);
  }
});

test('an ordinary player gets through most storms and earthquakes, but not all', () => {
  let met = 0, fell = 0;
  for (let seed = 1; seed < 80; seed++) {
    const sim = play({ hazards: 12 }, { error: 0.05, seed });
    met += sim.hazardsPassed.storm + sim.hazardsPassed.quake;
    if (sim.over && sim.hazard?.t >= 0) { met++; fell++; }
  }
  assert.ok(fell / met > 0.15 && fell / met < 0.5, `${fell} of ${met}`);
});

test('the first run opens on a tower two good drops from safety, and it cannot fall while the player learns', () => {
  const o = runOptions(fresh(), 'endless', { seed: 3 }), good = new Sim(o), bad = new Sim(o);
  const lean = Math.abs(good.pull);
  assert.ok(lean > 0.4);
  for (let i = 0; i < 2; i++) assert.equal(place(good, -Math.sign(good.pull) * 0.2).find(e => e.type === 'land').grade, 'steady');
  for (let i = 0; i < 1 / STEP; i++) good.step();
  assert.ok(Math.abs(good.pull) < 0.28);
  for (let i = 0; i < 4; i++) place(bad, 0.15);
  assert.equal(bad.over, false);
  const s = fresh();
  s.seen.saved = true;
  assert.equal(runOptions(s, 'endless').start, undefined);
});
