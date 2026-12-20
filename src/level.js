// Procedural level generation. Every level number maps to the same layout (seeded).

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const GAP = 0.002;

class Builder {
  constructor(rng, palette) {
    this.rng = rng;
    this.palette = palette;
    this.blocks = [];
  }
  pick(primary) {
    // Mostly the structure's primary material, sprinkled with others.
    const r = this.rng();
    let acc = 0;
    for (const [mat, w] of this.palette.sprinkle) {
      acc += w;
      if (r < acc) return mat;
    }
    return primary;
  }
  add(x, y, z, sx, sy, sz, mat, rot = 0) {
    this.blocks.push({ x, y: y + sy / 2 + GAP, z, sx, sy, sz, mat, rot });
  }
}

// ---- Structure generators. Each builds around local origin, ground at y=0, returns footprint radius.

function tower(b, opts) {
  const floors = opts.floors;
  const size = opts.size;
  const mat = opts.mat;
  const ph = 1.3, pw = 0.34, sh = 0.26;
  let y = 0;
  for (let f = 0; f < floors; f++) {
    const inset = size / 2 - pw / 2;
    for (const [px, pz] of [[-inset, -inset], [inset, -inset], [-inset, inset], [inset, inset]]) {
      b.add(px, y, pz, pw, ph, pw, b.pick(mat));
    }
    if (size > 2.2 && b.rng() < 0.5) {
      b.add(0, y, 0, pw, ph, pw, b.pick(mat));
    }
    y += ph + GAP;
    b.add(0, y, 0, size, sh, size, b.pick(f % 2 ? 'stone' === mat ? 'wood' : mat : mat));
    y += sh + GAP;
  }
  // Little crown on top
  if (b.rng() < 0.7) b.add(0, y, 0, 0.7, 0.7, 0.7, b.pick(mat));
  return size * 0.75;
}

function pyramid(b, opts) {
  const n = opts.base;
  const c = 0.9;
  for (let layer = 0; layer < n; layer++) {
    const m = n - layer;
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < m; j++) {
        if (opts.hollow && layer < m - 1 && i > 0 && j > 0 && i < m - 1 && j < m - 1) continue;
        const x = (i - (m - 1) / 2) * c;
        const z = (j - (m - 1) / 2) * c;
        b.add(x, layer * (c + GAP), z, c - 0.01, c, c - 0.01, b.pick(opts.mat));
      }
    }
  }
  return n * c * 0.72;
}

function wall(b, opts) {
  const len = opts.len, h = opts.height;
  const bw = 1.2, bh = 0.55, bd = 0.6;
  for (let r = 0; r < h; r++) {
    const offset = r % 2 ? bw / 2 : 0;
    const count = r % 2 ? len - 1 : len;
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * bw;
      b.add(x, r * (bh + GAP), 0, bw - 0.02, bh, bd, b.pick(opts.mat));
    }
    void offset;
  }
  return (len * bw) / 2;
}

function jenga(b, opts) {
  const L = 2.4, h = 0.42, w = 0.78;
  for (let layer = 0; layer < opts.height; layer++) {
    for (let i = -1; i <= 1; i++) {
      // occasionally skip a middle piece like a half-played jenga tower
      if (i === 0 && layer > 1 && b.rng() < 0.25) continue;
      if (layer % 2) b.add(i * w, layer * (h + GAP), 0, w - 0.02, h, L, b.pick(opts.mat));
      else b.add(0, layer * (h + GAP), i * w, L, h, w - 0.02, b.pick(opts.mat));
    }
  }
  return L * 0.75;
}

function castle(b, opts) {
  const s = opts.size; // half extent
  const c = 0.85;
  const th = opts.towerHeight;
  // corner towers: 2x2 columns of cubes
  for (const [tx, tz] of [[-s, -s], [s, -s], [-s, s], [s, s]]) {
    for (let l = 0; l < th; l++) {
      for (const [dx, dz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
        b.add(tx + dx * c, l * (c + GAP), tz + dz * c, c - 0.01, c, c - 0.01, b.pick(opts.mat));
      }
    }
    b.add(tx, th * (c + GAP), tz, 1.0, 0.9, 1.0, b.pick('tnt'));
  }
  // walls between towers
  const wh = Math.max(2, th - 2);
  const span = 2 * s - 2 * c;
  const bricks = Math.max(1, Math.round(span / 1.1));
  const bw = span / bricks;
  for (const side of [0, 1, 2, 3]) {
    for (let r = 0; r < wh; r++) {
      for (let i = 0; i < bricks; i++) {
        const along = -span / 2 + bw * (i + 0.5);
        const y = r * (0.6 + GAP);
        if (side === 0) b.add(along, y, -s, bw - 0.02, 0.6, 0.5, b.pick(opts.wallMat));
        if (side === 1) b.add(along, y, s, bw - 0.02, 0.6, 0.5, b.pick(opts.wallMat));
        if (side === 2) b.add(-s, y, along, 0.5, 0.6, bw - 0.02, b.pick(opts.wallMat));
        if (side === 3) b.add(s, y, along, 0.5, 0.6, bw - 0.02, b.pick(opts.wallMat));
      }
    }
  }
  // keep in the middle
  if (opts.keep) tower(b, { floors: opts.keep, size: 2.2, mat: opts.mat });
  return s * 1.5 + 0.8;
}

function temple(b, opts) {
  // rows of columns with lintels: a classic topple target
  const cols = opts.cols, rows = opts.rows;
  const sp = 1.5, ch = 2.2, cw = 0.4;
  let y = 0;
  for (let lvl = 0; lvl < opts.levels; lvl++) {
    const c = cols - lvl, r = rows - lvl;
    if (c < 2 || r < 2) break;
    for (let i = 0; i < c; i++) {
      for (let j = 0; j < r; j++) {
        b.add((i - (c - 1) / 2) * sp, y, (j - (r - 1) / 2) * sp, cw, ch, cw, b.pick(opts.mat));
      }
    }
    y += ch + GAP;
    // lintels along x
    for (let j = 0; j < r; j++) {
      for (let i = 0; i < c - 1; i++) {
        b.add((i - (c - 2) / 2) * sp, y, (j - (r - 1) / 2) * sp, sp + cw - 0.02, 0.3, cw + 0.1, b.pick(opts.mat));
      }
    }
    y += 0.3 + GAP;
  }
  return Math.max(cols, rows) * sp * 0.6;
}

function dominoes(b, opts) {
  // A curving trail of dominoes. Returns footprint radius; built along +x from origin.
  const n = opts.count;
  let ang = 0;
  let x = -n * 0.35, z = 0;
  const turn = (b.rng() - 0.5) * 0.12;
  for (let i = 0; i < n; i++) {
    const h = 1.3 + Math.min(1.2, i * 0.03);
    b.add(x, 0, z, 0.16, h, 0.7 + i * 0.008, b.pick(opts.mat), ang);
    x += Math.cos(ang) * 0.68;
    z -= Math.sin(ang) * 0.68;
    ang += turn;
  }
  return n * 0.35 + 0.8;
}

function pile(b, opts) {
  // Grid of crate columns of random heights.
  const g = opts.grid;
  const c = 0.95;
  for (let i = 0; i < g; i++) {
    for (let j = 0; j < g; j++) {
      const h = 1 + Math.floor(b.rng() * opts.maxH);
      for (let l = 0; l < h; l++) {
        b.add((i - (g - 1) / 2) * c, l * (c + GAP), (j - (g - 1) / 2) * c, c - 0.02, c, c - 0.02, b.pick(opts.mat));
      }
    }
  }
  return g * c * 0.75;
}

function bridge(b, opts) {
  // two pillars stacks with a long span and weights on top
  const span = opts.span;
  const c = 0.9;
  for (const sx of [-span / 2, span / 2]) {
    for (let l = 0; l < opts.height; l++) b.add(sx, l * (c + GAP), 0, c, c, c * 1.4, b.pick(opts.mat));
  }
  const y = opts.height * (c + GAP);
  b.add(0, y, 0, span + c, 0.3, 1.4, b.pick('wood'));
  for (let i = 0; i < Math.floor(span); i++) {
    b.add(-span / 2 + 0.5 + i, y + 0.3 + GAP, 0, 0.8, 0.8, 0.8, b.pick(opts.mat));
  }
  return span / 2 + 1;
}

// ---- Level composition

function paletteFor(level, rng) {
  const sprinkle = [];
  if (level >= 2) sprinkle.push(['tnt', Math.min(0.09, 0.03 + level * 0.002)]);
  sprinkle.push(['glass', 0.08]);
  if (level >= 4) sprinkle.push(['stone', 0.08]);
  if (level >= 9) sprinkle.push(['ice', 0.05]);
  if (level >= 15) sprinkle.push(['metal', Math.min(0.08, 0.02 + (level - 15) * 0.002)]);
  const primaries = ['wood', 'wood', 'glass'];
  if (level >= 3) primaries.push('stone');
  if (level >= 6) primaries.push('stone', 'wood');
  if (level >= 10) primaries.push('ice');
  if (level >= 18) primaries.push('metal');
  return { sprinkle, primary: () => primaries[Math.floor(rng() * primaries.length)] };
}

function buildStructure(type, rng, palette, difficulty) {
  const b = new Builder(rng, palette);
  const d = difficulty; // 0..1
  const mat = palette.primary();
  const ri = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
  let radius;
  switch (type) {
    case 'tower': radius = tower(b, { floors: ri(3, 4 + Math.round(d * 6)), size: 1.8 + rng() * 1.2, mat }); break;
    case 'pyramid': radius = pyramid(b, { base: ri(3, 4 + Math.round(d * 3)), mat, hollow: rng() < 0.5 }); break;
    case 'wall': radius = wall(b, { len: ri(4, 6 + Math.round(d * 4)), height: ri(4, 6 + Math.round(d * 6)), mat }); break;
    case 'jenga': radius = jenga(b, { height: ri(8, 12 + Math.round(d * 14)), mat }); break;
    case 'castle': radius = castle(b, { size: 2.6 + d * 1.6, towerHeight: ri(4, 5 + Math.round(d * 4)), mat, wallMat: palette.primary(), keep: rng() < 0.5 + d * 0.4 ? ri(2, 3 + Math.round(d * 3)) : 0 }); break;
    case 'temple': radius = temple(b, { cols: ri(3, 4 + Math.round(d * 2)), rows: ri(2, 3 + Math.round(d * 2)), levels: ri(1, 2 + Math.round(d * 2)), mat }); break;
    case 'dominoes': radius = dominoes(b, { count: ri(14, 20 + Math.round(d * 20)), mat: 'wood' }); break;
    case 'pile': radius = pile(b, { grid: ri(3, 3 + Math.round(d * 2)), maxH: ri(3, 4 + Math.round(d * 4)), mat }); break;
    case 'bridge': radius = bridge(b, { span: ri(4, 6 + Math.round(d * 4)), height: ri(3, 4 + Math.round(d * 4)), mat }); break;
    default: radius = tower(b, { floors: 3, size: 2, mat });
  }
  return { blocks: b.blocks, radius };
}

const EARLY = ['tower', 'pyramid', 'wall', 'jenga'];
const MID = ['tower', 'pyramid', 'wall', 'jenga', 'temple', 'pile', 'bridge', 'dominoes'];
const LATE = ['tower', 'pyramid', 'wall', 'jenga', 'temple', 'pile', 'bridge', 'dominoes', 'castle'];

const MAX_BLOCKS = 420;

export function generateLevel(level, { seed = null, daily = false } = {}) {
  const rng = mulberry32(seed ?? hashString('mayhem-level-' + level));
  const boss = !daily && level % 10 === 0;
  const difficulty = Math.min(1, level / 45);
  const palette = paletteFor(level, rng);

  let count = level < 3 ? 1 : Math.min(5, 1 + Math.floor((level - 1) / 5) + (rng() < 0.3 ? 1 : 0));
  if (daily) count = Math.max(3, count);
  const pool = level < 5 ? EARLY : level < 12 ? MID : LATE;

  const structures = [];
  if (boss) structures.push(buildStructure('castle', rng, palette, Math.min(1, difficulty + 0.3)));
  while (structures.length < count + (boss ? 0 : 0)) {
    const type = pool[Math.floor(rng() * pool.length)];
    const s = buildStructure(type, rng, palette, difficulty);
    const total = structures.reduce((a, x) => a + x.blocks.length, 0);
    if (total + s.blocks.length > MAX_BLOCKS && structures.length > 0) break;
    structures.push(s);
    if (boss && structures.length >= Math.min(3, count)) break;
  }

  // Lay structures out: first in the middle, others in a ring.
  const blocks = [];
  let maxR = 0;
  const placed = [];
  structures.forEach((s, idx) => {
    let ox = 0, oz = 0;
    if (idx > 0) {
      const ringR = placed[0].r + s.radius + 3 + rng() * 2.5;
      let ang = rng() * Math.PI * 2;
      for (let tries = 0; tries < 24; tries++) {
        ox = Math.cos(ang) * ringR;
        oz = Math.sin(ang) * ringR;
        const ok = placed.every(p => Math.hypot(p.x - ox, p.z - oz) > p.r + s.radius + 3);
        if (ok) break;
        ang += 0.6;
      }
    }
    const rot = Math.floor(rng() * 4) * (Math.PI / 2) + (rng() < 0.3 ? (rng() - 0.5) * 0.6 : 0);
    const c = Math.cos(rot), sn = Math.sin(rot);
    let localR = 0;
    for (const bl of s.blocks) {
      const x = bl.x * c + bl.z * sn + ox;
      const z = -bl.x * sn + bl.z * c + oz;
      blocks.push({ ...bl, x, z, rot: bl.rot + rot });
      const half = Math.hypot(bl.sx, bl.sz) / 2;
      localR = Math.max(localR, Math.hypot(x - ox, z - oz) + half);
      const ext = Math.hypot(x, z) + half;
      if (ext > maxR) maxR = ext;
    }
    placed.push({ x: ox, z: oz, r: localR });
  });

  // Gold: convert some of the highest blocks.
  const goldCount = Math.min(5, 1 + Math.floor(level / 7) + (boss ? 2 : 0));
  const sorted = blocks.map((b, i) => [b.y + rng() * 1.5, i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; k < goldCount && k < sorted.length; k++) {
    const bl = blocks[sorted[k * 2 % sorted.length][1]];
    bl.mat = 'gold';
  }

  const target = daily ? 0.75 : Math.min(0.72, 0.5 + level * 0.006);
  const shots = 3 + Math.floor(structures.length * 0.75) + (boss ? 1 : 0);
  // Every structure stands on its own floating mesa, just a little wider than its footprint.
  const margin = Math.max(0.6, 1.6 - level * 0.02);
  const islands = placed.map(p => ({ x: p.x, z: p.z, r: Math.max(2.2, p.r + margin) }));
  const islandRadius = maxR + margin;
  const height = blocks.reduce((a, b) => Math.max(a, b.y + b.sy / 2), 0);

  const themeIdx = daily ? 4 : Math.floor((level - 1) / 10) % 5;

  return {
    level, daily, boss, blocks, target, shots, islandRadius, islands, height, themeIdx,
    stars: [target, target + (0.95 - target) * 0.5, 0.95],
  };
}

export const THEMES = [
  { name: 'Sky Islands', top: 0x5fb6ff, bottom: 0xd9f0ff, fog: 0xbfe2ff, grass: 0x5cc85a, rock: 0x7b6450, sun: 0xfff2d6, ambient: 0.75 },
  { name: 'Sunset Cliffs', top: 0x3b2c6b, bottom: 0xff9a5a, fog: 0xf0a07a, grass: 0xd8a24a, rock: 0x6b4a3a, sun: 0xffc38a, ambient: 0.6 },
  { name: 'Frozen Peaks', top: 0x7aa5d6, bottom: 0xeaf6ff, fog: 0xdcecff, grass: 0xf4fbff, rock: 0x8193a8, sun: 0xffffff, ambient: 0.85 },
  { name: 'Volcanic Rim', top: 0x1a0a0a, bottom: 0x8a2a12, fog: 0x4a1a10, grass: 0x3a2a26, rock: 0x241815, sun: 0xff8a50, ambient: 0.45 },
  { name: 'Neon Void', top: 0x05010f, bottom: 0x2a0b4a, fog: 0x1a0830, grass: 0x6a2bd6, rock: 0x1c1430, sun: 0xd0b0ff, ambient: 0.55 },
];
