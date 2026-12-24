// Progression tables: ranks, landmarks, upgrades, missions, trophies.
import { OWNABLE } from './materials.js';

// Real heights in metres, for a sense of scale during a run.
export const LANDMARKS = [
  [38, 'Christ the Redeemer'], [57, 'the Leaning Tower of Pisa'], [93, 'the Statue of Liberty'], [139, 'the Great Pyramid'],
  [184, 'the Space Needle'], [207, 'Marina Bay Sands'], [330, 'the Eiffel Tower'], [443, 'the Empire State Building'],
  [508, 'Taipei 101'], [679, 'Merdeka 118'], [828, 'the Burj Khalifa'],
];
// Coins for passing the landmark at place `i` of the list.
export const landmarkPay = i => 15 + i * 10;

// By metres built in total, over all runs.
export const RANKS = [
  [0, 'Apprentice'], [250, 'Bricklayer'], [750, 'Rigger'], [1600, 'Crane operator'], [3000, 'Foreman'], [5500, 'Site manager'],
  [9000, 'Engineer'], [15000, 'Senior engineer'], [25000, 'Architect'], [40000, 'Master builder'], [70000, 'Skyline maker'], [120000, 'Legend'],
];
export const rankAt = m => RANKS.findLastIndex(r => m >= r[0]);
export const rankPay = i => 100 + i * 75;

export const UPGRADES = [
  { id: 'brace', icon: 'brace', name: 'Longer brace', costs: [250, 500, 900, 1500, 2400], say: n => `Holds the tower for ${3 + n * 0.5} seconds` },
  { id: 'spare', icon: 'plus', name: 'Spare brace', costs: [1200, 3500], say: n => (n ? `${n + 1} braces in every run` : '1 brace in every run') },
  { id: 'weld', icon: 'spark', name: 'Faster welding', costs: [1500, 5000], say: n => `${5 - n} Perfects in a row weld the tower` },
  { id: 'pay', icon: 'coin', name: 'Better pay', costs: [200, 400, 700, 1100, 1600, 2200, 3000, 4000, 5200, 6500], say: n => (n ? `${n * 10}% more coins from every run` : 'Earn more coins from every run') },
];

// Each mission counts one number from a run. `max` missions need it within a single run.
const POOL = [
  { id: 'floors', goals: [30, 50, 80], say: n => `Build ${n} floors`, pay: [80, 120, 180] },
  { id: 'perfects', goals: [12, 20, 35], say: n => `Land ${n} Perfects`, pay: [80, 130, 200] },
  { id: 'metres', max: true, goals: [45, 75, 110], say: n => `Reach ${n} m in one run`, pay: [80, 140, 220] },
  { id: 'combo', max: true, goals: [3, 5, 7], say: n => `Land ${n} Perfects in a row`, pay: [80, 140, 220] },
  { id: 'welds', goals: [1, 2, 4], say: n => (n > 1 ? `Weld your tower ${n} times` : 'Weld your tower once'), pay: [90, 140, 220] },
  { id: 'runs', goals: [3, 5, 8], say: n => `Finish ${n} runs`, pay: [60, 90, 140] },
  { id: 'hazards', goals: [1, 2, 4], say: n => (n > 1 ? `Stand through ${n} storms or earthquakes` : 'Stand through a storm or an earthquake'), pay: [80, 140, 220] },
  { id: 'daily', goals: [1, 1, 1], say: () => 'Play the Daily Tower', pay: [100, 100, 100] },
  { id: 'stars', goals: [2, 4, 6], say: n => `Win ${n} new challenge stars`, pay: [100, 160, 240] },
];
export const mission = id => POOL.find(m => m.id === id);

export function rollMissions(random, tier = 0) {
  const pool = [...POOL], list = [];
  while (list.length < 3) {
    const m = pool.splice(Math.floor(random() * pool.length), 1)[0], k = Math.min(2, Math.max(0, tier + (random() < 0.4 ? 1 : 0)));
    list.push({ id: m.id, goal: m.goals[k], pay: m.pay[k], n: 0, done: false });
  }
  return list;
}

const T = (id, name, stat, goal, pay, text) => ({ id, name, stat, goal, pay, text });
export const TROPHIES = [
  T('h25', 'Off the ground', 'best', 25, 50, 'Reach 25 m'), T('h50', 'Through the clouds', 'best', 50, 100, 'Reach 50 m'),
  T('h100', 'Golden hour', 'best', 100, 200, 'Reach 100 m'), T('h150', 'Northern lights', 'best', 150, 350, 'Reach 150 m'),
  T('h220', 'In orbit', 'best', 220, 600, 'Reach 220 m'), T('h330', 'Above Paris', 'best', 330, 1000, 'Reach 330 m'),
  T('h500', 'Half a kilometre', 'best', 500, 2000, 'Reach 500 m'),
  T('t500', 'First street', 'metres', 500, 100, 'Build 500 m in total'), T('t2k', 'New quarter', 'metres', 2000, 200, 'Build 2,000 m in total'),
  T('t10k', 'City planner', 'metres', 10000, 600, 'Build 10,000 m in total'), T('t50k', 'Metropolis', 'metres', 50000, 2000, 'Build 50,000 m in total'),
  T('p25', 'Good eye', 'perfects', 25, 50, 'Land 25 Perfects'), T('p250', 'Plumb line', 'perfects', 250, 200, 'Land 250 Perfects'),
  T('p1k', 'Millimetre work', 'perfects', 1000, 600, 'Land 1,000 Perfects'), T('p5k', 'Machine', 'perfects', 5000, 2000, 'Land 5,000 Perfects'),
  T('c3', 'Hat-trick', 'combo', 3, 50, '3 Perfects in a row'), T('c5', 'High five', 'combo', 5, 100, '5 Perfects in a row'),
  T('c10', 'In the zone', 'combo', 10, 300, '10 Perfects in a row'), T('c15', 'Untouchable', 'combo', 15, 800, '15 Perfects in a row'),
  T('c25', 'Is this real?', 'combo', 25, 2500, '25 Perfects in a row'),
  T('w1', 'First weld', 'welds', 1, 50, 'Weld a tower'), T('w25', 'Hot work', 'welds', 25, 300, 'Weld 25 times'), T('w150', 'Human torch', 'welds', 150, 1200, 'Weld 150 times'),
  T('r10', 'Regular', 'runs', 10, 50, 'Finish 10 runs'), T('r100', 'One more go', 'runs', 100, 400, 'Finish 100 runs'), T('r500', 'Lives on site', 'runs', 500, 1500, 'Finish 500 runs'),
  T('s10', 'Star pupil', 'stars', 10, 100, 'Win 10 challenge stars'), T('s45', 'Rising star', 'stars', 45, 400, 'Win 45 challenge stars'),
  T('s100', 'Constellation', 'stars', 100, 1000, 'Win 100 challenge stars'), T('s180', 'Full sky', 'stars', 180, 4000, 'Win all 180 stars'),
  T('d1', 'Fresh start', 'dailies', 1, 50, 'Play a Daily Tower'), T('d10', 'Habit', 'dailies', 10, 300, 'Play 10 Daily Towers'), T('d50', 'Part of the furniture', 'dailies', 50, 1500, 'Play 50 Daily Towers'),
  T('k3', 'Three in a row', 'bestStreak', 3, 100, 'A 3-day streak'), T('k7', 'Full week', 'bestStreak', 7, 300, 'A 7-day streak'), T('k30', 'Full month', 'bestStreak', 30, 2000, 'A 30-day streak'),
  T('o1', 'Storm chaser', 'storms', 1, 50, 'Stand through a storm'), T('o25', 'Weatherproof', 'storms', 25, 600, 'Stand through 25 storms'),
  T('q1', 'Shaken', 'quakes', 1, 50, 'Stand through an earthquake'), T('q25', 'Unshakeable', 'quakes', 25, 600, 'Stand through 25 earthquakes'),
  T('m3', 'Mixed media', 'owned', 3, 100, 'Own 3 kinds of floor'), T('m8', 'Full catalogue', 'owned', OWNABLE.length, 1500, 'Own every kind of floor'),
  T('g1', 'Midas', 'golds', 1, 100, 'Land a gold floor perfectly'), T('b1', 'That was close', 'saves', 10, 300, 'Use the brace 10 times'),
];

