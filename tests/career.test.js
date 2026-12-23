import { test } from 'node:test';
import assert from 'node:assert/strict';
import { careerOf, xpForLevel } from '../src/data.js';

test('career levels climb with XP, each one a little further than the last', () => {
  assert.equal(careerOf(0).lvl, 1);
  assert.equal(careerOf(xpForLevel(2) - 1).lvl, 1);
  assert.equal(careerOf(xpForLevel(2)).lvl, 2);
  for (let n = 2; n < 60; n++) assert.ok(xpForLevel(n + 1) - xpForLevel(n) > xpForLevel(n) - xpForLevel(n - 1));
  const c = careerOf(xpForLevel(10) + 5);
  assert.equal(c.lvl, 10);
  assert.ok(c.frac > 0 && c.frac < 1);
  assert.equal(c.next, xpForLevel(11) - xpForLevel(10) - 5);
});

test('a new title every five levels, capped at the last one', () => {
  assert.equal(careerOf(xpForLevel(5)).title, careerOf(0).title);
  assert.notEqual(careerOf(xpForLevel(6)).title, careerOf(0).title);
  assert.equal(careerOf(xpForLevel(200)).title, 'Mayhem Legend');
});
