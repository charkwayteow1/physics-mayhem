// The five weapons the player brings: the basic cannonball, which is always there, plus up to four
// of the ones they own. Kept in the save as `loadout`, without the cannonball.
import { PROJECTILES } from './data.js';
import { hasWeapon } from './perks.js';

export const SLOTS = 5;
const BASIC = PROJECTILES[0].id;

// Owned specials, strongest (last to unlock) first.
const strongest = save => PROJECTILES.filter(p => p.id !== BASIC && hasWeapon(save, p.id)).sort((a, b) => b.unlockLevel - a.unlockLevel).map(p => p.id);
const inOrder = ids => PROJECTILES.map(p => p.id).filter(id => ids.includes(id));

const specials = save => {
  // Players from before loadouts start with their four strongest.
  save.loadout ??= inOrder(strongest(save).slice(0, SLOTS - 1));
  // A refunded weapon stays out until it is owned again.
  return [...new Set(save.loadout)].filter(id => id !== BASIC && hasWeapon(save, id)).slice(0, SLOTS - 1);
};

export const loadout = save => [BASIC, ...specials(save)];
export const isFull = save => loadout(save).length >= SLOTS;

// Puts a weapon in a free slot, or in place of `out`. False when there is no room.
export function equip(save, id, out = null) {
  const ids = specials(save);
  if (!hasWeapon(save, id) || id === BASIC || ids.includes(id)) return false;
  const at = out ? ids.indexOf(out) : ids.length;
  if (at < 0 || at >= SLOTS - 1) return false;
  ids[at] = id;
  save.loadout = ids;
  return true;
}

export function unequip(save, id) { save.loadout = specials(save).filter(x => x !== id); }

// After buying every weapon at once: the strongest go into whatever slots are free.
export function fillLoadout(save) {
  for (const id of strongest(save)) if (!isFull(save)) equip(save, id);
}
