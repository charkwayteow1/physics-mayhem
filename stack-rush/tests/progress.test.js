import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as prog from '../src/progress.js';
import { fresh, repair } from '../src/save.js';
import { CHALLENGES } from '../src/challenges.js';
import { play } from './bot.js';

const DAY = '2026-12-24', NEXT = '2026-12-25';

test('a damaged save is repaired and never stops the game', () => {
  for (const bad of [null, 5, 'x', [], { coins: 'lots', floors: null, loadout: ['gun'], stats: { best: 'high' } }]) {
    const s = repair(bad);
    assert.equal(s.coins, 0);
    assert.deepEqual(s.loadout, ['concrete']);
    assert.equal(s.stats.best, 0);
  }
  const good = { ...fresh(), coins: 40, floors: ['concrete', 'timber'], loadout: ['concrete', 'timber'] };
  assert.deepEqual(repair(structuredClone(good)), good);
});

test('five floors at most, and concrete always stays', () => {
  const s = fresh(), all = ['concrete', 'timber', 'brick', 'glass', 'steel', 'ice'];
  s.floors = all;
  for (const id of all.slice(1, 5)) assert.equal(prog.toggleFloor(s, id, all), 'on');
  assert.equal(prog.toggleFloor(s, 'ice', all), 'full');
  assert.equal(s.loadout.length, 5);
  assert.equal(prog.toggleFloor(s, 'concrete', all), 'fixed');
  assert.equal(prog.toggleFloor(s, 'brick', all), 'off');
  assert.equal(prog.toggleFloor(s, 'ice', all), 'on');
});

test('buying takes the coins once and needs enough of them', () => {
  const s = fresh();
  s.coins = 299;
  assert.ok(!prog.buyFloor(s, 'timber'));
  s.coins = 650;
  assert.ok(prog.buyFloor(s, 'timber'));
  assert.ok(!prog.buyFloor(s, 'timber'));
  assert.equal(s.coins, 350);
  assert.ok(prog.buyUpgrade(s, 'brace'));
  assert.equal(s.coins, 100);
});

test('missions finished yesterday are paid by themselves, unfinished ones are not', () => {
  const s = fresh();
  prog.newDay(s, DAY);
  assert.equal(s.missions.list.length, 3);
  const [a, b] = s.missions.list;
  a.n = a.goal;
  assert.equal(prog.newDay(s, DAY), 0);
  assert.equal(prog.newDay(s, NEXT), a.pay);
  assert.equal(s.coins, a.pay);
  assert.ok(b.pay > 0);
});

test('a collected mission is not paid twice', () => {
  const s = fresh();
  prog.newDay(s, DAY);
  s.missions.list[0].n = s.missions.list[0].goal;
  const pay = prog.claimMission(s, 0);
  assert.ok(pay > 0);
  assert.ok(!prog.claimMission(s, 0));
  assert.equal(prog.newDay(s, NEXT), 0);
  assert.equal(s.coins, pay);
});

test('a streak grows daily, a freeze covers one missed day, and two missed days end it', () => {
  const s = fresh(), day = n => `2026-03-${String(n).padStart(2, '0')}`;
  for (let i = 1; i <= 7; i++) prog.touchStreak(s, day(i));
  assert.deepEqual([s.streak.n, s.streak.freezes], [7, 1]);
  assert.equal(prog.touchStreak(s, day(7)), null);
  assert.equal(prog.touchStreak(s, day(9)).frozen, true);
  assert.deepEqual([s.streak.n, s.streak.freezes], [8, 0]);
  prog.touchStreak(s, day(12));
  assert.equal(s.streak.n, 1);
});

test('days are counted across months, years and clock changes', () => {
  assert.equal(prog.daysBetween('2026-12-31', '2027-01-01'), 1);
  assert.equal(prog.daysBetween('2026-03-28', '2026-03-30'), 2);
});

test('the daily gift comes once a day', () => {
  const s = fresh();
  assert.equal(prog.takeGift(s, DAY), 60);
  assert.equal(prog.takeGift(s, DAY), 0);
  assert.equal(prog.takeGift(s, NEXT), 90);
});

test('the daily tower is the same for everyone and changes each day', () => {
  assert.deepEqual(prog.dailyOptions(DAY), prog.dailyOptions(DAY));
  assert.notEqual(prog.dailyOptions(DAY).seed, prog.dailyOptions(NEXT).seed);
});

test('a finished run pays coins, keeps the record and never lowers it', () => {
  const s = fresh();
  prog.newDay(s, DAY);
  const good = play({}, { error: 0.02, seed: 3, seconds: 40 }), bad = play({}, { error: 0.3, seed: 3, seconds: 40 });
  const a = prog.finishRun(s, good, 'endless', { day: DAY });
  assert.equal(a.isBest, true);
  assert.equal(s.stats.best, a.metres);
  assert.ok(a.coins > 0);
  const b = prog.finishRun(s, bad, 'endless', { day: DAY });
  assert.ok(b.metres < a.metres);
  assert.equal(b.isBest, false);
  assert.equal(s.stats.best, a.metres);
});

test('stars are kept and paid once, and nine open a chest', () => {
  const s = fresh(), c = CHALLENGES[0];
  prog.newDay(s, DAY);
  const sim = play(c.options, { error: 0.005, seed: 2, until: x => x.blocks.length - (c.options.start || 0) >= c.floors });
  const first = prog.finishRun(s, sim, 'challenge', { challenge: c, day: DAY });
  assert.ok(first.newStars > 0);
  assert.equal(prog.finishRun(s, sim, 'challenge', { challenge: c, day: DAY }).newStars, 0);
  assert.equal(prog.openChest(s), 0);
  s.stars = { 0: 7, 1: 7, 2: 7 };
  assert.ok(prog.openChest(s) >= 250);
  assert.equal(prog.openChest(s), 0);
});

test('the crane starts gently for new players and the next floor is always the cheapest', () => {
  const s = fresh(), swing = () => prog.runOptions(s, 'endless').swing;
  assert.equal(swing(), 0.8);
  s.stats.runs = 40;
  assert.equal(swing(), 1);
  assert.equal(prog.nextFloor(s).id, 'timber');
  s.floors.push('timber');
  assert.equal(prog.nextFloor(s).id, 'brick');
});
