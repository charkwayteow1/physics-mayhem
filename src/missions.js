// Daily missions: three fresh goals every day, each paying coins once claimed.
import { mulberry32, hashString } from './rng.js';
import { todayKey, writeSave } from './save.js';

const TEMPLATES = [
  { type: 'blocks', text: n => `Knock off ${n} blocks`, amounts: [150, 250, 400], reward: 1 },
  { type: 'glass', text: n => `Shatter ${n} glass panes`, amounts: [25, 45, 70], reward: 1 },
  { type: 'tnt', text: n => `Detonate ${n} TNT crates`, amounts: [6, 12, 20], reward: 1.1 },
  { type: 'gold', text: n => `Hit ${n} gold blocks`, amounts: [5, 9, 14], reward: 1.1 },
  { type: 'combo', text: n => `Reach a x${n} combo`, amounts: [15, 25, 40], reward: 1.2, max: true },
  { type: 'stars', text: n => `Earn ${n} stars`, amounts: [4, 7, 10], reward: 1 },
  { type: 'levels', text: n => `Clear ${n} levels`, amounts: [2, 4, 6], reward: 1 },
  { type: 'collapse', text: n => `Trigger ${n} collapses`, amounts: [2, 4, 7], reward: 1.2 },
  { type: 'special', text: n => `Fire ${n} special weapons`, amounts: [4, 8, 12], reward: 0.9 },
  { type: 'streak', text: n => `Reach a One Shot streak of ${n}`, amounts: [2, 4, 6], reward: 1.3, max: true, needs: s => s.level >= 4 },
  { type: 'mayhem', text: n => `Trigger MAYHEM mode ${n} time${n > 1 ? 's' : ''}`, amounts: [1, 2, 3], reward: 1.2 },
  { type: 'gauntlet', text: n => `Clear ${n} Weekly Gauntlet level${n > 1 ? 's' : ''} in one run`, amounts: [2, 3, 4], reward: 1.3, max: true, needs: s => s.level >= 8 },
  { type: 'wave', text: n => `Reach Rampage wave ${n}`, amounts: [3, 4, 6], reward: 1.3, max: true, needs: s => s.level >= 5 },
];

export function ensureMissions(save) {
  const today = todayKey();
  if (save.missions?.date === today) return save.missions;
  // Finished but never claimed: pay it now rather than lose it with the old list.
  const paid = (save.missions?.list || []).filter(m => m.progress >= m.n && !m.claimed).reduce((sum, m) => sum + m.reward, 0);
  save.coins += paid;
  save.stats.coinsEarned += paid;
  const rng = mulberry32(hashString('missions-' + today));
  const pool = TEMPLATES.filter(t => !t.needs || t.needs(save));
  const list = [];
  const tier = Math.min(2, Math.floor((save.level - 1) / 12));
  while (list.length < 3 && pool.length) {
    const t = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    const idx = Math.min(2, Math.max(0, tier + (list.length === 2 ? 1 : 0) - (list.length === 0 ? 1 : 0)));
    const n = t.amounts[idx];
    list.push({ type: t.type, n, progress: 0, claimed: false, reward: Math.round((200 + idx * 200 + save.level * 15) * t.reward / 10) * 10 });
  }
  // `paid` stays until the player has seen it on the menu, even if the day changed mid-level.
  save.missions = { date: today, list, paid: paid + (save.missions?.paid || 0) };
  writeSave(save);
  return save.missions;
}

export function missionText(m) {
  return TEMPLATES.find(t => t.type === m.type).text(m.n);
}

// Returns the missions that just became complete.
export function progressMission(save, type, amount) {
  const ms = ensureMissions(save);
  const done = [];
  for (const m of ms.list) {
    if (m.type !== type || m.claimed || m.progress >= m.n) continue;
    const t = TEMPLATES.find(x => x.type === type);
    m.progress = t.max ? Math.max(m.progress, amount) : m.progress + amount;
    if (m.progress >= m.n) {
      m.progress = m.n;
      done.push(m);
    }
  }
  return done;
}

export function claimableCount(save) {
  const ms = ensureMissions(save);
  return ms.list.filter(m => m.progress >= m.n && !m.claimed).length;
}
