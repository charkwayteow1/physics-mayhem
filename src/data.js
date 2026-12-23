// Static game data: materials, projectiles, upgrades, achievements.

export const MATERIALS = {
  wood:  { name: 'Wood',  color: 0xc8925a, density: 0.6, friction: 0.7, restitution: 0.05, value: 10, roughness: 0.85, metalness: 0.0 },
  stone: { name: 'Stone', color: 0x8d939c, density: 2.2, friction: 0.8, restitution: 0.02, value: 15, roughness: 0.95, metalness: 0.0 },
  glass: { name: 'Glass', color: 0x9fe3ff, density: 1.0, friction: 0.4, restitution: 0.1,  value: 25, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.55, shatter: 3.2 },
  tnt:   { name: 'TNT',   color: 0xe8352c, density: 0.8, friction: 0.7, restitution: 0.05, value: 30, roughness: 0.6,  metalness: 0.0, emissive: 0x3a0000, explode: 4.0 },
  metal: { name: 'Steel', color: 0x5b6b7d, density: 5.0, friction: 0.5, restitution: 0.05, value: 35, roughness: 0.35, metalness: 0.85 },
  gold:  { name: 'Gold',  color: 0xffc928, density: 3.0, friction: 0.5, restitution: 0.05, value: 250, roughness: 0.25, metalness: 1.0, emissive: 0x332200, coins: 25 },
  tile:  { name: 'Roof tile', color: 0xb5583a, density: 1.8, friction: 0.7, restitution: 0.03, value: 18, roughness: 0.8, metalness: 0.0 },
  ice:   { name: 'Ice',   color: 0xd9f6ff, density: 0.9, friction: 0.2, restitution: 0.05, value: 20, roughness: 0.1, metalness: 0.0, transparent: true, opacity: 0.8, shatter: 5.0 },
};

// Projectile types. `charges` null = unlimited (only limited by shots).
export const PROJECTILES = [
  { id: 'cannonball', name: 'Cannonball', icon: '●', desc: 'Reliable iron ball. Unlimited.', radius: 0.45, density: 11, speed: 1.0, unlockLevel: 1, cost: 0, charges: null, color: 0x2b2f36 },
  { id: 'wrecker', name: 'Wrecking Ball', icon: '⬤', desc: 'Huge, slow and extremely heavy.', radius: 0.95, density: 14, speed: 0.75, unlockLevel: 3, cost: 150, charges: 2, color: 0x3d4450 },
  { id: 'bomb', name: 'Bomb', icon: '💣', desc: 'Explodes shortly after first impact.', radius: 0.5, density: 4, speed: 0.95, unlockLevel: 5, cost: 400, charges: 2, color: 0x141414, explosive: { delay: 0.9, radius: 5.5, power: 34 } },
  { id: 'cluster', name: 'Cluster Shot', icon: '✺', desc: 'Splits into 8 balls mid-flight. Tap again to split early.', radius: 0.55, density: 8, speed: 1.0, unlockLevel: 8, cost: 900, charges: 2, color: 0x6a3df0 },
  { id: 'drill', name: 'Railgun Slug', icon: '➤', desc: 'Blistering speed. Punches straight through.', radius: 0.32, density: 60, speed: 2.1, unlockLevel: 12, cost: 1800, charges: 2, color: 0x29e0ff },
  { id: 'firebomb', name: 'Firebomb', icon: '🔥', desc: 'Bursts into flames. Wood burns, chars and crumbles, and fire spreads.', radius: 0.42, density: 5, speed: 1.0, unlockLevel: 14, cost: 2600, charges: 2, color: 0xff4a12 },
  { id: 'antigrav', name: 'Anti-Grav', icon: '⇡', desc: 'Flips gravity in a bubble. Everything floats up, then crashes down.', radius: 0.45, density: 4, speed: 0.95, unlockLevel: 16, cost: 3000, charges: 2, color: 0x3de0ff },
  { id: 'singularity', name: 'Singularity', icon: '◉', desc: 'Pulls everything in, then detonates outward.', radius: 0.5, density: 3, speed: 0.9, unlockLevel: 18, cost: 3500, charges: 1, color: 0xb04dff },
  { id: 'airstrike', name: 'Airstrike', icon: '✈', desc: 'Calls in a bombing run: five bombs walk across the aim point.', radius: 0.42, density: 6, speed: 1.0, unlockLevel: 26, cost: 9000, charges: 1, color: 0x4a5236, explosive: { delay: 0.04, radius: 3.6, power: 24 } },
  { id: 'meteor', name: 'Meteor Strike', icon: '☄', desc: 'Calls a flaming meteor down on the aim point.', radius: 1.6, density: 10, speed: 1.0, unlockLevel: 22, cost: 7000, charges: 1, color: 0xff6a1a, explosive: { delay: 0, radius: 7, power: 45 } },
];

export const UPGRADES = [
  { id: 'shots', name: 'Extra Shot', desc: '+1 shot every level', max: 4, base: 300, growth: 2.6, icon: '🎯' },
  { id: 'power', name: 'Cannon Power', desc: '+8% launch speed', max: 10, base: 80, growth: 1.55, icon: '💥' },
  { id: 'mass', name: 'Dense Alloy', desc: '+15% projectile mass', max: 10, base: 100, growth: 1.55, icon: '⚙️' },
  { id: 'blast', name: 'Blast Radius', desc: '+12% explosion radius and force', max: 8, base: 200, growth: 1.7, icon: '🔥' },
  { id: 'charges', name: 'Special Ammo', desc: '+1 charge for every special projectile', max: 3, base: 600, growth: 3.0, icon: '📦' },
  { id: 'combo', name: 'Combo Keeper', desc: '+0.35s combo window', max: 6, base: 150, growth: 1.8, icon: '⛓️' },
  { id: 'coins', name: 'Coin Magnet', desc: '+20% coins earned', max: 10, base: 120, growth: 1.6, icon: '🧲' },
  { id: 'tnt', name: 'Volatile TNT', desc: 'TNT explodes 15% bigger', max: 5, base: 250, growth: 1.9, icon: '🧨' },
  { id: 'rank', name: 'Mayhem Rank', desc: '+10% score on everything you smash, forever', max: 50, base: 8000, growth: 1.45, icon: '👑' },
];

export function upgradeCost(u, level) {
  return Math.round(u.base * Math.pow(u.growth, level) / 10) * 10;
}

export const ACHIEVEMENTS = [
  { id: 'first_blood', name: 'First Blood', desc: 'Knock off your first block', reward: 50, prog: s => [s.stats.blocks || 0, 1], check: s => s.stats.blocks >= 1 },
  { id: 'demolisher', name: 'Demolisher', desc: 'Knock off 1,000 blocks', reward: 300, prog: s => [s.stats.blocks || 0, 1000], check: s => s.stats.blocks >= 1000 },
  { id: 'wrecking_crew', name: 'Wrecking Crew', desc: 'Knock off 10,000 blocks', reward: 2000, prog: s => [s.stats.blocks || 0, 10000], check: s => s.stats.blocks >= 10000 },
  { id: 'combo10', name: 'Chain Reaction', desc: 'Reach a x10 combo', reward: 150, prog: s => [s.stats.maxCombo || 0, 10], check: s => s.stats.maxCombo >= 10 },
  { id: 'combo30', name: 'Domino Theory', desc: 'Reach a x30 combo', reward: 600, prog: s => [s.stats.maxCombo || 0, 30], check: s => s.stats.maxCombo >= 30 },
  { id: 'combo60', name: 'Total Collapse', desc: 'Reach a x60 combo', reward: 2000, prog: s => [s.stats.maxCombo || 0, 60], check: s => s.stats.maxCombo >= 60 },
  { id: 'boom', name: 'Kaboom', desc: 'Detonate 50 TNT blocks', reward: 200, prog: s => [s.stats.tnt || 0, 50], check: s => s.stats.tnt >= 50 },
  { id: 'boom2', name: 'Pyromaniac', desc: 'Detonate 500 TNT blocks', reward: 1200, prog: s => [s.stats.tnt || 0, 500], check: s => s.stats.tnt >= 500 },
  { id: 'gold', name: 'Gold Digger', desc: 'Knock off 25 gold blocks', reward: 400, prog: s => [s.stats.gold || 0, 25], check: s => s.stats.gold >= 25 },
  { id: 'glass', name: 'Bull in a China Shop', desc: 'Shatter 250 glass blocks', reward: 400, prog: s => [s.stats.glass || 0, 250], check: s => s.stats.glass >= 250 },
  { id: 'level10', name: 'Getting Started', desc: 'Clear level 10', reward: 300, prog: s => [s.level - 1, 10], check: s => s.level > 10 },
  { id: 'level25', name: 'Siege Engineer', desc: 'Clear level 25', reward: 1000, prog: s => [s.level - 1, 25], check: s => s.level > 25 },
  { id: 'level50', name: 'Agent of Chaos', desc: 'Clear level 50', reward: 4000, prog: s => [s.level - 1, 50], check: s => s.level > 50 },
  { id: 'level100', name: 'Entropy Itself', desc: 'Clear level 100', reward: 15000, prog: s => [s.level - 1, 100], check: s => s.level > 100 },
  { id: 'stars30', name: 'Star Collector', desc: 'Earn 30 stars', reward: 300, prog: s => [totalStars(s), 30], check: s => totalStars(s) >= 30 },
  { id: 'stars100', name: 'Constellation', desc: 'Earn 100 stars', reward: 1500, prog: s => [totalStars(s), 100], check: s => totalStars(s) >= 100 },
  { id: 'trickster', name: 'Trickster', desc: 'Land 15 trick shots (multi-island, avalanche, chain reaction, long shot, clean sweep)', reward: 500, prog: s => [s.stats.tricks || 0, 15], check: s => (s.stats.tricks || 0) >= 15 },
  { id: 'collapse', name: 'Timber!', desc: 'Trigger 25 big collapses', reward: 600, prog: s => [s.stats.collapses || 0, 25], check: s => (s.stats.collapses || 0) >= 25 },
  { id: 'balloons', name: 'Party Pooper', desc: 'Pop 10 bonus balloons', reward: 700, prog: s => [s.stats.balloons || 0, 10], check: s => (s.stats.balloons || 0) >= 10 },
  { id: 'arch', name: 'Arch Enemy', desc: 'Knock off 150 curved masonry stones', reward: 900, prog: s => [s.stats.curved || 0, 150], check: s => (s.stats.curved || 0) >= 150 },
  { id: 'twist', name: 'Plot Twist', desc: 'Clear 5 twist levels', reward: 1200, prog: s => [s.stats.twists || 0, 5], check: s => (s.stats.twists || 0) >= 5 },
  { id: 'heavy', name: 'Heavy Artillery', desc: 'Clear a Big Guns level', reward: 600, check: s => (s.stats.giant || 0) >= 1 },
  { id: 'paint', name: 'Fresh Paint', desc: 'Equip a new cannon finish', reward: 250, check: s => (s.cannonSkin || 'iron') !== 'iron' },
  { id: 'pyro', name: 'Pyromaniac', desc: 'Burn 100 blocks to ash', reward: 1200, prog: s => [s.stats.burned || 0, 100], check: s => (s.stats.burned || 0) >= 100 },
  { id: 'cores', name: 'Core Breaker', desc: 'Destroy 5 boss reactor cores', reward: 2500, prog: s => [s.stats.cores || 0, 5], check: s => (s.stats.cores || 0) >= 5 },
  { id: 'sniper5', name: 'Steady Hand', desc: 'Reach a streak of 5 in One Shot', reward: 800, prog: s => [s.oneshotMode?.best || 0, 5], check: s => (s.oneshotMode?.best || 0) >= 5 },
  { id: 'sniper15', name: 'Sharpshooter', desc: 'Reach a streak of 15 in One Shot', reward: 4000, prog: s => [s.oneshotMode?.best || 0, 15], check: s => (s.oneshotMode?.best || 0) >= 15 },
  { id: 'aurora', name: 'Northern Lights', desc: 'Clear a level in the Aurora', reward: 1500, prog: s => [s.stats.auroras || 0, 1], check: s => (s.stats.auroras || 0) >= 1 },
  { id: 'bombsaway', name: 'Bombs Away', desc: 'Call in 5 airstrikes', reward: 1500, prog: s => [s.stats.airstrikes || 0, 5], check: s => (s.stats.airstrikes || 0) >= 5 },
  { id: 'career10', name: 'Making a Name', desc: 'Reach career level 10', reward: 800, prog: s => [careerOf(s.stats.blocks || 0).lvl, 10], check: s => careerOf(s.stats.blocks || 0).lvl >= 10 },
  { id: 'career25', name: 'Living Legend', desc: 'Reach career level 25', reward: 4000, prog: s => [careerOf(s.stats.blocks || 0).lvl, 25], check: s => careerOf(s.stats.blocks || 0).lvl >= 25 },
  { id: 'hotstreak', name: 'On Fire', desc: 'Clear 10 campaign levels in a row without a miss', reward: 1500, prog: s => [Math.min(s.stats.bestStreak || 0, 10), 10], check: s => (s.stats.bestStreak || 0) >= 10 },
  { id: 'gauntlet', name: 'Ran the Gauntlet', desc: 'Clear all five levels of a Weekly Gauntlet', reward: 2000, prog: s => [Math.min(s.stats.gauntlets || 0, 1), 1], check: s => (s.stats.gauntlets || 0) >= 1 },
  { id: 'warped', name: 'Warped Reality', desc: 'Clear a Rubber Rounds or Bullet Time level', reward: 700, prog: s => [s.stats.newTwists || 0, 1], check: s => (s.stats.newTwists || 0) >= 1 },
  { id: 'storm', name: 'Storm Chaser', desc: 'Clear a level in the Storm Front', reward: 600, prog: s => [s.stats.storms || 0, 1], check: s => (s.stats.storms || 0) >= 1 },
  { id: 'chests', name: 'Treasure Hunter', desc: 'Open 10 star chests', reward: 1500, prog: s => [s.chest?.opened || 0, 10], check: s => (s.chest?.opened || 0) >= 10 },
  { id: 'oneshot', name: 'One Shot Wonder', desc: 'Clear a level with your first shot', reward: 500, prog: s => [s.stats.oneShot || 0, 1], check: s => s.stats.oneShot >= 1 },
  { id: 'flawless', name: 'Flawless', desc: 'Knock off 100% of a level', reward: 400, prog: s => [s.stats.perfect || 0, 1], check: s => s.stats.perfect >= 1 },
  { id: 'daily3', name: 'Habit Forming', desc: 'Reach a 3 day daily streak', reward: 500, prog: s => [s.daily.streak, 3], check: s => s.daily.streak >= 3 },
  { id: 'daily7', name: 'Devotee', desc: 'Reach a 7 day daily streak', reward: 2000, prog: s => [s.daily.streak, 7], check: s => s.daily.streak >= 7 },
  { id: 'rampage5', name: 'Unstoppable', desc: 'Reach wave 5 in Rampage', reward: 800, prog: s => [s.rampage.bestWave, 5], check: s => s.rampage.bestWave >= 5 },
  { id: 'rampage10', name: 'Force of Nature', desc: 'Reach wave 10 in Rampage', reward: 3000, prog: s => [s.rampage.bestWave, 10], check: s => s.rampage.bestWave >= 10 },
  { id: 'rich', name: 'Loaded', desc: 'Earn 50,000 coins in total', reward: 2500, prog: s => [s.stats.coinsEarned || 0, 50000], check: s => s.stats.coinsEarned >= 50000 },
  { id: 'arsenal', name: 'Full Arsenal', desc: 'Unlock every projectile', reward: 3000, check: s => PROJECTILES.every(p => s.unlocked[p.id]) },
];

export function totalStars(save) {
  return Object.values(save.stars).reduce((a, b) => a + b, 0);
}

// Stars needed to earn one star chest.
export const CHEST_STARS = 10;

// Cannon finishes, earned through play (never bought). `need` reports [have, want] for progress bars.
const threeStars = s => Object.values(s.stars || {}).filter(v => v >= 3).length;
export const CANNON_SKINS = [
  { id: 'iron', name: 'Gunmetal', desc: 'The trusty original.', swatch: 'radial-gradient(circle at 35% 30%, #8a8a92, #2a2a2e 70%)', need: () => [1, 1] },
  { id: 'bronze', name: 'Bronze', desc: 'Reach level 10.', swatch: 'radial-gradient(circle at 35% 30%, #f0c08a, #8a5426 70%)', need: s => [Math.min(s.level, 10), 10] },
  { id: 'chrome', name: 'Chrome', desc: 'Earn 60 stars.', swatch: 'radial-gradient(circle at 35% 30%, #ffffff, #9aa3ad 45%, #3b4048 80%)', need: s => [Math.min(totalStars(s), 60), 60] },
  { id: 'camo', name: 'Jungle Camo', desc: 'Reach wave 5 in Rampage.', swatch: 'conic-gradient(#4b5a2e 0 25%, #2f3a1c 0 50%, #6d6a3a 0 75%, #3a4a26 0)', need: s => [Math.min(s.rampage?.bestWave || 0, 5), 5] },
  { id: 'gold', name: 'Gilded', desc: 'Get 3 stars on 15 levels.', swatch: 'radial-gradient(circle at 35% 30%, #fff2b0, #e0a826 45%, #7a5208 80%)', need: s => [Math.min(threeStars(s), 15), 15] },
  { id: 'candy', name: 'Candy Cane', desc: 'Holiday event: pop 10 gift balloons before 6 January.', event: true, swatch: 'repeating-linear-gradient(45deg, #d8232a 0 6px, #fbf6ee 6px 12px)', need: s => [Math.min(s.stats.gifts || 0, 10), 10] },
  { id: 'magma', name: 'Magma', desc: 'Unlock 20 trophies.', swatch: 'radial-gradient(circle at 50% 50%, #ffb347, #ff4a10 30%, #2a1a14 60%)', need: s => [Math.min(Object.keys(s.achievements || {}).length, 20), 20] },
];
// Cosmetic shot trails, bought with coins. Shown on ordinary shots (specials keep their own effects).
export const TRAILS = [
  { id: 'none', name: 'Puff', desc: 'A faint wisp of air. Free.', cost: 0, swatch: 'radial-gradient(circle, #e8e8e8, #8a8a8a 70%)' },
  { id: 'contrail', name: 'Contrail', desc: 'A long white vapour line.', cost: 800, swatch: 'linear-gradient(90deg, #fff0, #fff 60%, #dfe6ee)' },
  { id: 'ember', name: 'Embers', desc: 'Sparks and glowing cinders.', cost: 1800, swatch: 'radial-gradient(circle, #ffe08a, #ff6a1a 55%, #5a1a08)' },
  { id: 'neon', name: 'Neon', desc: 'An electric cyan streak.', cost: 3000, swatch: 'radial-gradient(circle, #e8ffff, #29e0ff 50%, #0a2a60)' },
  { id: 'rainbow', name: 'Rainbow', desc: 'Every colour, all the way to impact.', cost: 5000, swatch: 'conic-gradient(#ff4d4d, #ffb84d, #fff04d, #5dff6a, #4dd2ff, #8a5dff, #ff4dd8, #ff4d4d)' },
  { id: 'gold', name: 'Gold Dust', desc: 'Show off. Glittering gold sparkle.', cost: 9000, swatch: 'radial-gradient(circle at 35% 30%, #fff6c8, #ffc928 45%, #7a5208)' },
];

export const skinUnlocked = (s, k) => { const [a, b] = k.need(s); return a >= b; };

// Holiday event window (15 Dec to 6 Jan): festive balloons carry gifts worth double coins.
export function isHoliday(d = new Date()) {
  const m = d.getMonth(), day = d.getDate();
  return (m === 11 && day >= 15) || (m === 0 && day <= 6);
}

// Career level: XP is every block ever knocked off, so it climbs in every mode.
// Each level asks a little more than the last; a new title every five levels.
export const CAREER_TITLES = ['Rookie', 'Wrecker', 'Demolisher', 'Crusher', 'Destroyer', 'Siege Master', 'Havoc Lord', 'Mayhem Legend'];
export const xpForLevel = n => Math.round(40 * Math.pow(Math.max(0, n - 1), 1.55));
export const careerReward = n => 150 + n * 50;
export function careerOf(xp) {
  let lvl = 1;
  while (xpForLevel(lvl + 1) <= xp) lvl++;
  const a = xpForLevel(lvl), b = xpForLevel(lvl + 1);
  return { lvl, frac: (xp - a) / (b - a), next: b - xp, title: CAREER_TITLES[Math.min(CAREER_TITLES.length - 1, Math.floor((lvl - 1) / 5))] };
}
