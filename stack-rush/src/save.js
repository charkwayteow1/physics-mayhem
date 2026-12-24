// The player's progress. One object, saved to localStorage, and mirrored to native storage in the
// iOS app because iOS may clear a web view's storage.
import { LOADOUT_SIZE, OWNABLE } from './materials.js';

const KEY = 'sway-heights-save';

export const fresh = () => ({
  v: 1,
  coins: 0,
  floors: ['concrete'], // owned
  loadout: ['concrete'],
  crane: 'signal',
  cranes: ['signal'],
  up: {},
  stars: {}, // challenge id -> bits
  chests: 0, // opened
  trophies: [],
  stats: { best: 0, metres: 0, perfects: 0, combo: 0, welds: 0, runs: 0, dailies: 0, bestStreak: 0, golds: 0, saves: 0, storms: 0, quakes: 0 },
  daily: { day: '', best: 0, plays: 0 },
  streak: { n: 0, day: '', freezes: 0 },
  gift: { day: '', n: 0 },
  missions: { day: '', list: [] },
  settings: { sound: true, music: true, haptics: true, laser: true, shake: true },
  seen: {},
});

// Fills gaps from older saves and drops anything malformed, so a bad save can't stop the game.
export function repair(raw) {
  const base = fresh(), s = raw && typeof raw === 'object' ? raw : {};
  const out = { ...base };
  for (const k of Object.keys(base)) {
    const a = base[k], b = s[k];
    if (b === undefined || b === null || typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b)) continue;
    out[k] = a && typeof a === 'object' && !Array.isArray(a) ? { ...a, ...b } : b;
  }
  if (!Number.isFinite(out.coins) || out.coins < 0) out.coins = 0;
  for (const k of Object.keys(base.stats)) if (!Number.isFinite(out.stats[k])) out.stats[k] = 0;
  out.floors = [...new Set(['concrete', ...out.floors.filter(f => OWNABLE.includes(f))])];
  out.loadout = cleanLoadout(out.loadout, OWNABLE);
  return out;
}

export function cleanLoadout(list, owned) {
  return [...new Set(['concrete', ...list.filter(f => owned.includes(f))])].slice(0, LOADOUT_SIZE);
}

let mirror = null;
export const setMirror = fn => { mirror = fn; };

export function load(backup) {
  let text = null;
  try { text = localStorage.getItem(KEY); } catch { /* storage is off: play without saving */ }
  try { return repair(JSON.parse(text || backup || 'null')); } catch { return fresh(); }
}

let timer = 0, waiting = null;
export function flush() {
  clearTimeout(timer);
  timer = 0;
  if (!waiting) return;
  const text = JSON.stringify(waiting);
  waiting = null;
  try { localStorage.setItem(KEY, text); } catch { /* private mode */ }
  mirror?.(text);
}
export function store(save) {
  waiting = save;
  timer ||= setTimeout(flush, 250);
}
