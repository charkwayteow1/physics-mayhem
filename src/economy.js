// What a score is worth in coins. Prices live with the items in data.js.
//
// The plan: something new to buy after nearly every level up to about level 12, then a purchase
// every few levels, then real saving up. Scores explode as combos, blast upgrades and boss
// fortresses stack up, so coins follow them one to one only up to a knee that moves with the
// player's level, and ever more slowly above it: a bigger score always pays more, never absurdly.
const knee = level => 350 + level * 30;

// `points` is the score already divided by the mode's rate; `magnet` the Coin Magnet level.
export function coinsFor(points, level, magnet = 0) {
  const k = knee(level);
  const base = points <= k ? points : k * (1 + Math.log(points / k));
  return Math.round(base * (1 + 0.1 * magnet));
}

// Two more shots after a near miss: a slice of what the level pays.
export const rescueCost = level => 60 + Math.round((8 * level ** 1.5) / 10) * 10;
