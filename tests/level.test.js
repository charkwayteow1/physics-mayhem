import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateLevel, MODIFIERS, SANDBOX_KINDS } from '../src/level.js';
import { MATERIALS } from '../src/data.js';

const LEVELS = Array.from({ length: 120 }, (_, i) => i + 1);

test('the same level number always produces the same layout', () => {
  for (const n of [1, 17, 64]) assert.deepEqual(generateLevel(n), generateLevel(n));
});

test('every level is playable: blocks, islands, shots, sane targets and star thresholds', () => {
  for (const n of LEVELS) {
    const L = generateLevel(n);
    assert.ok(L.blocks.length > 0, `level ${n} has no blocks`);
    assert.ok(L.islands.length > 0, `level ${n} has no islands`);
    assert.ok(L.shots >= 3, `level ${n} gives only ${L.shots} shots`);
    assert.ok(L.target > 0.3 && L.target <= 0.75, `level ${n} target ${L.target}`);
    assert.ok(L.stars[0] < L.stars[1] && L.stars[1] < L.stars[2] && L.stars[2] <= 1, `level ${n} stars ${L.stars}`);
    for (const b of L.blocks) {
      assert.ok(MATERIALS[b.mat], `level ${n} uses unknown material ${b.mat}`);
      assert.ok(b.sx > 0 && b.sy > 0 && b.sz > 0, `level ${n} has a degenerate block`);
      assert.ok([b.x, b.y, b.z].every(Number.isFinite), `level ${n} has a block at a non-finite position`);
    }
  }
});

test('blocks start on or above the island tops, never inside the ground', () => {
  for (const n of LEVELS) {
    for (const b of generateLevel(n).blocks) assert.ok(b.y - b.sy / 2 > -0.05, `level ${n} block sinks to y=${b.y - b.sy / 2}`);
  }
});

test('modifiers and sandbox kinds referenced by levels exist', () => {
  const ids = new Set(MODIFIERS.map(m => m.id));
  for (const n of LEVELS) {
    const { modifier } = generateLevel(n);
    if (modifier) assert.ok(ids.has(modifier), `level ${n} has unknown modifier ${modifier}`);
  }
  for (const k of SANDBOX_KINDS) assert.ok(generateLevel(40, { seed: 7, only: k.id }).blocks.length > 0, `sandbox ${k.id} is empty`);
});

test('daily levels depend on the seed only', () => {
  assert.deepEqual(generateLevel(20, { seed: 99, daily: true }), generateLevel(20, { seed: 99, daily: true }));
  assert.notDeepEqual(generateLevel(20, { seed: 99, daily: true }).blocks, generateLevel(20, { seed: 100, daily: true }).blocks);
});
