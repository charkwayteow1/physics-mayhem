// What happens to a save: paying out runs, missions, streaks, trophies, chests, purchases.
// No rendering here, so all of it is tested in Node.
import { MATERIALS, OWNABLE } from './materials.js';
import { TROPHIES, UPGRADES, mission, rankAt, rankPay, rollMissions } from './data.js';
import { countStars, starsFor, CHALLENGES } from './challenges.js';
import { cleanLoadout } from './save.js';
import { hash, rng } from './rng.js';

export const CHEST_STARS = 9;

// Local calendar day, e.g. "2026-12-24".
export function today(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function daysBetween(a, b) {
  const t = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(b) - t(a)) / 86400000);
}

export const totalStars = s => Object.values(s.stars).reduce((n, b) => n + countStars(b), 0);
export const upgrade = (s, id) => s.up[id] || 0;

// A new day: pay finished missions, deal new ones. Returns coins paid for missions nobody collected.
export function newDay(s, day = today()) {
  if (s.missions.day === day) return 0;
  const paid = s.missions.list.filter(m => m.n >= m.goal && !m.done).reduce((n, m) => n + m.pay, 0);
  s.coins += paid;
  s.missions = { day, list: rollMissions(rng(hash(`missions ${day}`)), s.stats.best >= 110 ? 2 : s.stats.best >= 55 ? 1 : 0) };
  return paid;
}

// Playing on a new day keeps the streak. A freeze, earned every 7 days, covers one missed day.
export function touchStreak(s, day = today()) {
  const k = s.streak;
  if (k.day === day) return null;
  const gap = k.day ? daysBetween(k.day, day) : 1;
  let frozen = false;
  if (gap === 1) k.n++;
  else if (gap === 2 && k.freezes > 0) { k.freezes--; k.n++; frozen = true; }
  else k.n = 1;
  k.day = day;
  const freeze = k.n % 7 === 0 && k.freezes < 2;
  if (freeze) k.freezes++;
  s.stats.bestStreak = Math.max(s.stats.bestStreak, k.n);
  const pay = 20 + Math.min(k.n, 10) * 10;
  s.coins += pay;
  return { n: k.n, frozen, freeze, pay };
}

export const GIFTS = [60, 90, 120, 150, 200, 260, 500];
export const giftReady = (s, day = today()) => s.gift.day !== day;
export function takeGift(s, day = today()) {
  if (!giftReady(s, day)) return 0;
  const pay = GIFTS[s.gift.n % GIFTS.length];
  s.gift = { day, n: s.gift.n + 1 };
  s.coins += pay;
  return pay;
}

export function trophyValue(s, stat) {
  if (stat === 'stars') return totalStars(s);
  if (stat === 'owned') return s.floors.length;
  return s.stats[stat];
}
export function takeTrophies(s) {
  const won = TROPHIES.filter(t => !s.trophies.includes(t.id) && trophyValue(s, t.stat) >= t.goal);
  for (const t of won) { s.trophies.push(t.id); s.coins += t.pay; }
  return won;
}

export const chestsReady = s => Math.floor(totalStars(s) / CHEST_STARS) - s.chests;
export function openChest(s, random = Math.random) {
  if (chestsReady(s) < 1) return 0;
  s.chests++;
  const pay = Math.round((250 + random() * 250 + s.chests * 15) / 10) * 10;
  s.coins += pay;
  return pay;
}

// The first Endless run opens on a tower that is about to go: the player saves it, meets two special
// floors and then a storm, all in about half a minute.
const FIRST = { start: 5, lean: 0.3, safe: 14, script: ['concrete', 'concrete', 'concrete', 'glass', 'concrete', 'ice', 'timber'], hazards: 6, hazard: 'storm' };

// The settings for a run in each mode.
export function runOptions(s, mode, { challenge = null, day = today(), seed = (Math.random() * 1e9) | 0 } = {}) {
  if (mode === 'challenge') return { ...challenge.options };
  if (mode === 'daily') return dailyOptions(day);
  const loadout = cleanLoadout(s.loadout, OWNABLE);
  if (mode === 'zen') return { seed, loadout, zen: true, braces: 0, wind: 0 };
  // The crane starts slower and reaches full speed by the fifth run.
  const swing = Math.min(1, 0.8 + s.stats.runs * 0.05);
  return { seed, loadout, swing, hazards: 12, ...(s.seen.saved ? {} : FIRST), braceTime: 3 + upgrade(s, 'brace') * 0.5, braces: 1 + upgrade(s, 'spare'), weldAt: 5 - upgrade(s, 'weld') };
}

// The same tower for everyone on a given day, whatever they own.
export function dailyOptions(day) {
  const seed = hash(`daily ${day}`), r = rng(seed), pool = OWNABLE.filter(k => k !== 'concrete');
  const pick = () => pool.splice(Math.floor(r() * pool.length), 1)[0];
  return { seed, loadout: ['concrete', pick(), pick()], hazards: 12 };
}

// Pays out a finished run. Returns what the results screen shows, in the order it is shown.
export function finishRun(s, sim, mode, { challenge = null, day = today() } = {}) {
  const start = mode === 'challenge' ? sim.o.start || 0 : 0, floors = sim.blocks.length - start;
  const metres = sim.blocks.slice(start).reduce((n, b) => n + b.metres, 0);
  const rankBefore = rankAt(s.stats.metres), metresBefore = s.stats.metres;
  const r = { mode, metres, floors, perfects: sim.perfects, combo: sim.bestCombo, welds: sim.welds, best: 0, isBest: false, newStars: 0, stars: 0 };
  const st = s.stats;
  st.metres += metres;
  st.perfects += sim.perfects;
  st.welds += sim.welds;
  st.golds += sim.golds || 0;
  const { storm, quake } = sim.hazardsPassed;
  st.storms += storm;
  st.quakes += quake;
  st.combo = Math.max(st.combo, sim.bestCombo);

  const zen = mode === 'zen';
  const fresh = sim.blocks.length > start;
  if (!zen && fresh) st.runs++;
  if (mode === 'endless') { r.best = st.best; r.isBest = metres > st.best; st.best = Math.max(st.best, metres); }
  if (mode === 'daily') {
    if (s.daily.day !== day) { s.daily = { day, best: 0, plays: 0 }; st.dailies++; }
    s.daily.plays++;
    r.best = s.daily.best;
    r.isBest = metres > s.daily.best;
    s.daily.best = Math.max(s.daily.best, metres);
  }
  if (mode === 'challenge') {
    const had = s.stars[challenge.id] || 0;
    r.stars = starsFor(challenge, sim);
    r.newStars = countStars(had | r.stars) - countStars(had);
    r.had = had;
    if (r.stars) s.stars[challenge.id] = had | r.stars;
  }

  const pay = 1 + (mode === 'endless' ? upgrade(s, 'pay') * 0.1 : 0);
  r.coins = Math.round(sim.coins * pay * (zen ? 0.5 : 1)) + r.newStars * 30;
  s.coins += r.coins;

  r.missions = [];
  const count = { floors, perfects: sim.perfects, metres, combo: sim.bestCombo, welds: sim.welds, runs: 1, hazards: storm + quake, daily: mode === 'daily' ? 1 : 0, stars: r.newStars };
  if (!zen && fresh) for (const m of s.missions.list) {
    const was = m.n;
    m.n = mission(m.id)?.max ? Math.max(m.n, count[m.id] || 0) : m.n + (count[m.id] || 0);
    if (was < m.goal && m.n >= m.goal) r.missions.push(m);
  }

  r.metresBefore = metresBefore;
  r.metresAfter = st.metres;
  const rank = rankAt(st.metres);
  r.rankUp = null;
  if (rank > rankBefore) {
    let coins = 0;
    for (let i = rankBefore + 1; i <= rank; i++) coins += rankPay(i);
    s.coins += coins;
    r.rankUp = { rank, coins };
  }
  r.trophies = takeTrophies(s);
  r.chest = chestsReady(s) > 0;
  r.next = nextFloor(s);
  return r;
}

export function claimMission(s, i) {
  const m = s.missions.list[i];
  if (!m || m.done || m.n < m.goal) return 0;
  m.done = true;
  s.coins += m.pay;
  return m.pay;
}

// --- shop

function spend(s, cost) {
  if (s.coins < cost) return false;
  s.coins -= cost;
  return true;
}

// The cheapest floor the player doesn't have yet: something to look forward to after every run.
export function nextFloor(s) {
  const id = OWNABLE.filter(k => !s.floors.includes(k)).sort((a, b) => MATERIALS[a].cost - MATERIALS[b].cost)[0];
  return id ? { id, cost: MATERIALS[id].cost } : null;
}

export function buyFloor(s, id) {
  if (s.floors.includes(id) || !OWNABLE.includes(id) || !spend(s, MATERIALS[id].cost)) return false;
  s.floors.push(id);
  s.loadout = cleanLoadout([...s.loadout, id], s.floors);
  return true;
}

// Returns 'on', 'off', 'full' or 'fixed' (concrete always comes along).
export function toggleFloor(s, id, owned = s.floors) {
  if (id === 'concrete') return 'fixed';
  if (!owned.includes(id)) return 'locked';
  if (s.loadout.includes(id)) { s.loadout = s.loadout.filter(f => f !== id); return 'off'; }
  const next = cleanLoadout([...s.loadout, id], owned);
  if (!next.includes(id)) return 'full';
  s.loadout = next;
  return 'on';
}

export function buyUpgrade(s, id) {
  const u = UPGRADES.find(x => x.id === id), n = upgrade(s, id);
  if (n >= u.costs.length || !spend(s, u.costs[n])) return false;
  s.up[id] = n + 1;
  return true;
}

export function buyCrane(s, id, cost) {
  if (!s.cranes.includes(id)) {
    if (!spend(s, cost)) return false;
    s.cranes.push(id);
  }
  s.crane = id;
  return true;
}

// Levels open one at a time; `all` is the "All challenges" purchase.
export function challengeOpen(s, id, all = false) {
  return all || id === 0 || !!(s.stars[id] || s.stars[id - 1]);
}
export const nextChallenge = (s, all) => CHALLENGES.find(c => !s.stars[c.id] && challengeOpen(s, c.id, all)) || CHALLENGES.at(-1);
