import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32, hashString } from '../src/rng.js';

test('mulberry32 is deterministic per seed and stays in [0, 1)', () => {
  const a = mulberry32(42), b = mulberry32(42), c = mulberry32(43);
  const sa = Array.from({ length: 1000 }, a), sb = Array.from({ length: 1000 }, b), sc = Array.from({ length: 5 }, c);
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa.slice(0, 5), sc);
  assert.ok(sa.every(x => x >= 0 && x < 1));
});

test('hashString is stable and spreads nearby strings', () => {
  assert.equal(hashString('mayhem-level-1'), hashString('mayhem-level-1'));
  assert.notEqual(hashString('mayhem-level-1'), hashString('mayhem-level-2'));
  assert.ok(Number.isInteger(hashString('x')) && hashString('x') >= 0);
});
