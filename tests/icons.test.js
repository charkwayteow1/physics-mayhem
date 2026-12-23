// iPhones draw some plain symbols (▶, ✈, ⭐) as colour emoji. Every such symbol in the interface must
// have a drawn icon to replace it, and text that bypasses the icon step must not contain any.
import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAP, icon } from '../src/icons.js';
import { SANDBOX_KINDS } from '../src/level.js';
import { UPGRADES } from '../src/data.js';

const read = f => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const EMOJI = /\p{Extended_Pictographic}/gu;

test('every symbol used in the interface has a drawn icon', () => {
  for (const f of ['ui.js', 'game.js', 'level.js', 'data.js']) {
    for (const [ch] of read(f).matchAll(EMOJI)) assert.ok(icon(MAP[ch]), `${ch} in ${f} has no icon`);
  }
});

test('text set directly or shared outside the game has no emoji', () => {
  const src = read('ui.js');
  for (const line of src.split('\n')) if (/textContent\s*=/.test(line)) assert.doesNotMatch(line, EMOJI, line.trim());
  const share = src.slice(src.indexOf('  async share()'), src.indexOf('if (native) {', src.indexOf('  async share()')));
  assert.doesNotMatch(share, EMOJI);
});

test('structures and upgrades have icons', () => {
  for (const x of [...SANDBOX_KINDS, ...UPGRADES]) assert.ok(icon(x.icon), x.id);
});
