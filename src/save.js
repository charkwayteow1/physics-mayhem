// Persistent progress in localStorage.

const KEY = 'physics-mayhem-save-v1';

// The iOS app keeps a second copy of the save in native storage (see native.js).
let mirror = null;
export function setSaveMirror(fn) { mirror = fn; }

function store(json) {
  localStorage.setItem(KEY, json);
  mirror?.(json);
}

// Put a backed-up save back if localStorage has lost its copy.
export function restoreSave(json) {
  if (json && !localStorage.getItem(KEY)) localStorage.setItem(KEY, json);
}

function defaults() {
  return {
    coins: 0,
    level: 1, // highest unlocked level
    stars: {}, // level -> 0..3
    best: {}, // level -> best score
    upgrades: {},
    unlocked: { cannonball: true },
    achievements: {},
    stats: {
      blocks: 0, shots: 0, tnt: 0, gold: 0, glass: 0, maxCombo: 0,
      levelsCleared: 0, oneShot: 0, perfect: 0, coinsEarned: 0, playTime: 0,
    },
    daily: { date: '', best: 0, streak: 0, lastPlayed: '', claimed: '' },
    rampage: { best: 0, bestWave: 0 },
    oneshotMode: { best: 0, bestScore: 0 },
    gauntlet: { week: '', best: 0, bestRounds: 0, cleared: false },
    missions: { date: '', list: [] },
    chest: { stars: 0, ready: 0, opened: 0 },
    supply: { next: 0 },
    cannonSkin: 'iron',
    trail: 'none',
    trails: { none: true },
    skinsSeen: ['iron'],
    settings: { sound: true, music: true, quality: 'auto', shake: !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches), sensitivity: 1 },
    seenTutorial: false,
  };
}

function merge(base, data) {
  for (const k of Object.keys(data || {})) {
    if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) && data[k] && typeof data[k] === 'object') {
      merge(base[k], data[k]);
    } else {
      base[k] = data[k];
    }
  }
  return base;
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return merge(defaults(), JSON.parse(raw));
  } catch (e) {
    console.warn('Save could not be read, starting fresh', e);
  }
  return defaults();
}

// The on-device speed test plays with every weapon; it turns this off to leave the real progress alone.
export const saving = { on: true };

export function writeSave(save) {
  if (!saving.on) return;
  try {
    store(JSON.stringify(save));
  } catch (e) {
    /* storage full or blocked: progress just won't persist */
  }
}

// Portable save code so progress can move between browsers and devices.
export function exportSave(save) {
  return 'PM1.' + btoa(unescape(encodeURIComponent(JSON.stringify(save))));
}

export function importSave(code) {
  const raw = String(code || '').trim();
  if (!raw.startsWith('PM1.')) throw new Error('Not a Physics Mayhem save code');
  const data = JSON.parse(decodeURIComponent(escape(atob(raw.slice(4)))));
  if (!data || typeof data !== 'object' || typeof data.level !== 'number') throw new Error('Save code is damaged');
  store(JSON.stringify(merge(defaults(), data)));
}

export function resetSave() {
  localStorage.removeItem(KEY);
  mirror?.(null);
}

// Monday of this week, as a date key: the Weekly Gauntlet changes every Monday.
export function weekKey(d = new Date()) {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return todayKey(m);
}

export function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
