import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import './setup.js';
import { loadSave } from '../src/save.js';
import { PROJECTILES } from '../src/data.js';
import { perks } from '../src/perks.js';
import { equip, fillLoadout, loadout, unequip } from '../src/loadout.js';

afterEach(() => { perks.weapons = false; });
const own = (...ids) => { const s = loadSave(); for (const id of ids) s.unlocked[id] = true; return s; };

test('a new player has just the cannonball', () => {
  assert.deepEqual(loadout(loadSave()), ['cannonball']);
});

test('a player who already owns more than fits starts with the strongest four', () => {
  const s = own(...PROJECTILES.map(p => p.id));
  assert.deepEqual(loadout(s), ['cannonball', 'antigrav', 'singularity', 'airstrike', 'meteor']);
});

test('new weapons fill free slots, then need a swap', () => {
  const s = own('wrecker', 'bomb', 'cluster');
  loadout(s);
  s.unlocked.drill = s.unlocked.firebomb = true;
  assert.equal(equip(s, 'drill'), true);
  assert.equal(equip(s, 'firebomb'), false, 'five is the limit');
  assert.equal(equip(s, 'firebomb', 'bomb'), true);
  assert.deepEqual(loadout(s), ['cannonball', 'wrecker', 'firebomb', 'cluster', 'drill'], 'it takes the same slot');
  assert.equal(equip(s, 'drill', 'wrecker'), false, 'never twice');
  unequip(s, 'drill');
  assert.equal(loadout(s).length, 4);
  unequip(s, 'cannonball');
  assert.equal(loadout(s)[0], 'cannonball', 'the basic cannon always comes along');
  assert.equal(equip(s, 'meteor'), false, 'only weapons you own');
});

test('buying every weapon fills the free slots; a refund empties only those', () => {
  const s = own('wrecker');
  loadout(s);
  perks.weapons = true;
  fillLoadout(s);
  assert.deepEqual(new Set(loadout(s)), new Set(['cannonball', 'wrecker', 'airstrike', 'meteor', 'singularity']));
  perks.weapons = false;
  assert.deepEqual(loadout(s), ['cannonball', 'wrecker']);
});
