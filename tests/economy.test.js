import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { coinsFor, rescueCost } from '../src/economy.js';
import { PROJECTILES, UPGRADES, upgradeCost } from '../src/data.js';

test('ordinary early scores pay in full, and a bigger score always pays more', () => {
  assert.equal(coinsFor(300, 1), 300);
  let last = 0;
  for (let p = 0; p < 200000; p += 137) {
    const c = coinsFor(p, 20, 5);
    assert.ok(c >= last, `${p} points`);
    last = c;
  }
  assert.ok(coinsFor(5000, 30) > coinsFor(5000, 10), 'later levels pay more for the same score');
});

test('a monster score is a good win, not a fortune', () => {
  const usual = coinsFor(60000 / 6, 30, 10), monster = coinsFor(600000 / 6, 30, 10);
  assert.ok(monster > usual * 1.5 && monster < usual * 3);
});

test('Coin Magnet at its maximum doubles the pay', () => {
  assert.equal(coinsFor(300, 1, 10), 600);
});

test('the first buys stay cheap and the last ones are something to save for', () => {
  const first = UPGRADES.filter(u => u.id !== 'rank').map(u => upgradeCost(u, 0));
  assert.ok(Math.max(...first) <= 600);
  const typical = coinsFor(60000 / 6, 40, 7); // one good level at 40
  for (const u of UPGRADES.filter(u => ['power', 'mass', 'blast', 'coins'].includes(u.id))) assert.ok(upgradeCost(u, u.max - 1) > typical, u.id);
  const byLevel = PROJECTILES.toSorted((a, b) => a.unlockLevel - b.unlockLevel).map(p => p.cost);
  assert.deepEqual(byLevel, byLevel.toSorted((a, b) => a - b), 'weapons that open later cost more');
});

test('two more shots cost a slice of what the level pays', () => {
  for (const l of [5, 20, 40]) assert.ok(rescueCost(l) < coinsFor(60000 / 6, l) / 2 && rescueCost(l) > 60);
});
