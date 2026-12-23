// Procedural level generation. Every level number maps to the same layout (seeded).

import { mulberry32, hashString } from './rng.js';

const GAP = 0.002;
// Inner/outer width ratio of a 'wedge' ring segment (see roundTower).
export const WEDGE_K = 0.72;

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
  // Centre-positioned block with a full local orientation quaternion [x, y, z, w] (used by arches).
  addOriented(x, y, z, sx, sy, sz, mat, q, shape = 'box') {
    if (shape !== 'box' && mat === 'tnt') mat = 'stone';
    this.blocks.push({ x, y, z, sx, sy, sz, mat, rot: 0, q, shape });
  }
  add(x, y, z, sx, sy, sz, mat, rot = 0, shape = 'box') {
    // Crate labels only make sense on boxes: round columns and roofs stay masonry.
    if (shape !== 'box' && mat === 'tnt') mat = shape === 'roof' ? 'tile' : 'stone';
    this.blocks.push({ x, y: y + sy / 2 + GAP, z, sx, sy, sz, mat, rot, shape });
  }
}

// ---- Structure generators. Each builds around local origin, ground at y=0, returns footprint radius.

function tower(b, opts) {
  const floors = opts.floors;
  const size = opts.size;
  const mat = opts.mat;
  const ph = 1.3, pw = 0.34, sh = 0.26;
  const logs = b.rng() < 0.45 ? 'cyl' : 'box';
  let y = 0;
  for (let f = 0; f < floors; f++) {
    const inset = size / 2 - pw / 2;
    for (const [px, pz] of [[-inset, -inset], [inset, -inset], [-inset, inset], [inset, inset]]) {
      b.add(px, y, pz, pw, ph, pw, b.pick(mat), 0, logs);
    }
    if (size > 2.2 && b.rng() < 0.5) {
      b.add(0, y, 0, pw, ph, pw, b.pick(mat), 0, logs);
    }
    y += ph + GAP;
    b.add(0, y, 0, size, sh, size, b.pick(f % 2 ? 'stone' === mat ? 'wood' : mat : mat));
    y += sh + GAP;
  }
  // Pitched roof or a little crown on top
  const r = b.rng();
  if (r < 0.55) b.add(0, y, 0, size + 0.35, 0.55 + size * 0.35, size + 0.35, b.pick('tile'), 0, 'roof');
  else if (r < 0.85) b.add(0, y, 0, 0.7, 0.7, 0.7, b.pick(mat));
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
    if (r % 2) {
      // half bricks close off the staggered rows so the row above is fully supported
      const ex = (len * bw) / 2 - bw / 4;
      b.add(-ex, r * (bh + GAP), 0, bw / 2 - 0.02, bh, bd, b.pick(opts.mat));
      b.add(ex, r * (bh + GAP), 0, bw / 2 - 0.02, bh, bd, b.pick(opts.mat));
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
    if (opts.round) {
      // round corner turret built from masonry ring segments
      const start = b.blocks.length;
      const layers = Math.min(11, Math.round(th * 1.4));
      const tm = opts.mat === 'metal' ? 'metal' : 'stone';
      roundTower(b, { R: 1.0, N: 8, layers, mat: tm, floor: 'wood', noCrenel: true });
      for (let i = start; i < b.blocks.length; i++) { b.blocks[i].x += tx; b.blocks[i].z += tz; }
      const top = layers * (0.5 + GAP) + 0.22 + GAP;
      b.add(tx, top, tz, 0.9, 0.8, 0.9, b.pick('tnt'));
      if (b.rng() < 0.8) b.add(tx, top + 0.8 + GAP, tz, 2.1, 1.7, 2.1, b.pick('tile'), 0, 'roof');
      continue;
    }
    for (let l = 0; l < th; l++) {
      for (const [dx, dz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
        b.add(tx + dx * c, l * (c + GAP), tz + dz * c, c - 0.01, c, c - 0.01, b.pick(opts.mat));
      }
    }
    b.add(tx, th * (c + GAP), tz, 1.0, 0.9, 1.0, b.pick('tnt'));
    if (b.rng() < 0.75) b.add(tx, th * (c + GAP) + 0.9 + GAP, tz, 2.0, 1.6, 2.0, b.pick('tile'), 0, 'roof');
  }
  // walls between towers
  const wh = Math.max(2, th - 2);
  const span = 2 * s - 2 * (opts.round ? 1.06 : c);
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
  // Rows of round columns with capitals, a slab per tier and a tiled hip roof
  const cols = opts.cols, rows = opts.rows;
  const sp = 1.5, ch = 2.2, cw = 0.46, capH = 0.16;
  let y = 0;
  let W = 0, D = 0;
  for (let lvl = 0; lvl < opts.levels; lvl++) {
    const c = cols - lvl, r = rows - lvl;
    if (c < 2 || r < 2) break;
    for (let i = 0; i < c; i++) {
      for (let j = 0; j < r; j++) {
        const x = (i - (c - 1) / 2) * sp, z = (j - (r - 1) / 2) * sp;
        b.add(x, y, z, cw, ch - capH, cw, b.pick(opts.mat), 0, 'cyl');
        b.add(x, y + ch - capH + GAP, z, cw + 0.18, capH, cw + 0.18, b.pick(opts.mat));
      }
    }
    y += ch + GAP * 2;
    W = (c - 1) * sp + cw + 0.4;
    D = (r - 1) * sp + cw + 0.4;
    b.add(0, y, 0, W, 0.3, D, b.pick(opts.mat));
    y += 0.3 + GAP;
  }
  if (opts.roof && W > 0) b.add(0, y, 0, W + 0.2, 0.6 + Math.min(W, D) * 0.25, D + 0.2, b.pick('tile'), 0, 'roof');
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
    b.blocks[b.blocks.length - 1].topple = true; // scores when it falls flat, not only when it leaves the island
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
      // Taller in the middle, lower at the edges, so lone outer columns don't wobble over.
      const edge = Math.max(Math.abs(i - (g - 1) / 2), Math.abs(j - (g - 1) / 2)) / Math.max(1, (g - 1) / 2);
      const h = Math.min(5, 1 + Math.floor(b.rng() * opts.maxH * (1 - 0.5 * edge)));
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

function aqueduct(b, opts) {
  // A row of true semicircular stone arches (voussoirs held up by their own wedge shape) on shared piers, with a deck on top.
  const { R, N, arches, pierH } = opts;
  const k = WEDGE_K, d = R * (1 - k), alpha = Math.PI / N;
  const sx = 2 * R * Math.sin(alpha / 2) * 0.99, sz = d * Math.cos(alpha / 2) * 0.99;
  const rc = (R * (1 + k) / 2) * Math.cos(alpha / 2);
  const depth = 1.1;
  const pitch = 2 * R;
  const x0 = -pitch * (arches - 1) / 2;
  // piers: one between each pair of arches plus the two ends
  for (let p = 0; p <= arches; p++) {
    const px = x0 - R + p * pitch;
    // end abutments are extra wide so they can take the arch's sideways thrust
    const w = p === 0 || p === arches ? d * 3 : d * 2;
    const cx = p === 0 ? px + d - w / 2 : p === arches ? px - d + w / 2 : px;
    const rows = Math.max(1, Math.round(pierH / 0.55));
    for (let r = 0; r < rows; r++) b.add(cx, r * (pierH / rows + GAP), 0, w * 0.99, pierH / rows, depth, b.pick(opts.pier));
  }
  const spring = Math.max(1, Math.round(pierH / 0.55)) * (pierH / Math.max(1, Math.round(pierH / 0.55)) + GAP);
  const zAxis = [0, 0, 1];
  for (let a = 0; a < arches; a++) {
    const cx = x0 + a * pitch;
    for (let i = 0; i < N; i++) {
      const th = alpha * (i + 0.5);
      // local x -> tangent, local y -> along the arch depth (z), local z -> radial
      const t = [-Math.sin(th), Math.cos(th), 0], r = [Math.cos(th), Math.sin(th), 0];
      const q = quatFromBasis(t, zAxis, r);
      const vm = b.pick(opts.mat);
      b.addOriented(cx + Math.cos(th) * rc, spring + Math.sin(th) * rc, 0, sx, depth, sz, vm === 'metal' ? 'metal' : 'stone', q, 'wedge');
    }
  }
  const deckY = spring + R * Math.cos(alpha / 2) + 0.01;
  // deck planks run crown to crown, each resting on two keystones
  for (let a = 0; a < arches - 1; a++) {
    b.add(x0 + a * pitch + R, deckY, 0, 2 * R - 0.03, 0.3, depth, b.pick(opts.deck));
  }
  const len = pitch * arches + 4 * d;
  return len / 2 + 0.6;
}

function quatFromBasis(x, y, z) {
  // rotation matrix with columns x, y, z -> quaternion [x, y, z, w]
  const m00 = x[0], m10 = x[1], m20 = x[2], m01 = y[0], m11 = y[1], m21 = y[2], m02 = z[0], m12 = z[1], m22 = z[2];
  const tr = m00 + m11 + m22;
  let qx, qy, qz, qw;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); qw = 0.25 / s; qx = (m21 - m12) * s; qy = (m02 - m20) * s; qz = (m10 - m01) * s; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); qw = (m21 - m12) / s; qx = 0.25 * s; qy = (m01 + m10) / s; qz = (m02 + m20) / s; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); qw = (m02 - m20) / s; qx = (m01 + m10) / s; qy = 0.25 * s; qz = (m12 + m21) / s; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); qw = (m10 - m01) / s; qx = (m02 + m20) / s; qy = (m12 + m21) / s; qz = 0.25 * s; }
  return [qx, qy, qz, qw];
}

function stonehenge(b, opts) {
  const n = opts.count;
  const R = opts.radius;
  const ph = 2.3;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = Math.cos(a) * R, z = Math.sin(a) * R;
    pts.push([x, z]);
    // pillar: wide face tangent to the ring
    b.add(x, 0, z, 0.75, ph, 0.45, b.pick(opts.mat), -a + Math.PI / 2);
  }
  for (let i = 0; i < n; i++) {
    if (opts.gaps && i % 3 === 2) continue;
    const [x1, z1] = pts[i], [x2, z2] = pts[(i + 1) % n];
    const len = Math.hypot(x2 - x1, z2 - z1);
    const rot = Math.atan2(-(z2 - z1), x2 - x1);
    b.add((x1 + x2) / 2, ph + GAP, (z1 + z2) / 2, len * 0.98, 0.42, 0.45, b.pick(opts.mat), rot);
  }
  // altar stone in the middle
  b.add(0, 0, 0, 1.4, 0.6, 0.8, b.pick('stone'));
  return R + 0.8;
}

function roundTower(b, opts) {
  // A round keep built from staggered rings of curved masonry segments, topped with battlements.
  const { R, N, layers } = opts;
  const half = Math.PI / N;
  const sx = 2 * R * Math.sin(half) * 0.985;
  const sz = R * (1 - WEDGE_K) * Math.cos(half) * 0.985;
  const rc = (R * (1 + WEDGE_K) / 2) * Math.cos(half);
  const h = 0.5;
  let y = 0;
  for (let L = 0; L < layers; L++) {
    const off = (L % 2) * half;
    for (let i = 0; i < N; i++) {
      const a = i * 2 * half + off;
      b.add(Math.cos(a) * rc, y, Math.sin(a) * rc, sx, h, sz, b.pick(opts.mat), Math.PI / 2 - a, 'wedge');
    }
    y += h + GAP;
  }
  if (opts.floor) {
    b.add(0, y, 0, R * 2.05, 0.22, R * 2.05, b.pick(opts.floor), 0, 'cyl');
    y += 0.22 + GAP;
  }
  const off = (layers % 2) * half;
  if (!opts.noCrenel) for (let i = 0; i < N; i += 2) {
    const a = i * 2 * half + off;
    b.add(Math.cos(a) * rc, y, Math.sin(a) * rc, sx, h * 0.9, sz, b.pick(opts.mat), Math.PI / 2 - a, 'wedge');
  }
  return R + 0.3;
}

function lighthouse(b, opts) {
  // Stacked stone drums, a glass lantern and a tiled cap
  const n = opts.drums;
  const r0 = opts.radius;
  let y = 0;
  for (let i = 0; i < n; i++) {
    const r = r0 * (1 - (i / n) * 0.3);
    const mat = i % 2 ? opts.band : opts.mat;
    b.add(0, y, 0, r * 2, 0.75, r * 2, b.pick(mat), 0, 'cyl');
    y += 0.75 + GAP;
  }
  const rt = r0 * 0.7;
  b.add(0, y, 0, rt * 2 + 0.3, 0.18, rt * 2 + 0.3, b.pick('metal'), 0, 'cyl');
  y += 0.18 + GAP;
  b.add(0, y, 0, rt * 1.5, 0.9, rt * 1.5, b.pick('glass'), 0, 'cyl');
  y += 0.9 + GAP;
  b.add(0, y, 0, rt * 1.8, 0.8, rt * 1.8, b.pick('tile'), 0, 'roof');
  return r0 + 0.5;
}

function pagoda(b, opts) {
  // Tiers of timber posts under wide, overhanging tiled eaves, capped with a pointed roof
  const n = opts.tiers;
  let y = 0, w = opts.width;
  for (let t = 0; t < n; t++) {
    w = opts.width * (1 - 0.16 * t);
    const h = 1.2, pw = 0.34;
    const inset = w / 2 - pw / 2;
    const posts = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    if (w > 2.6) posts.push([0, -1], [0, 1], [-1, 0], [1, 0]);
    for (const [px, pz] of posts) b.add(px * inset, y, pz * inset, pw, h, pw, b.pick(opts.mat), 0, 'cyl');
    y += h + GAP;
    b.add(0, y, 0, w + 0.9, 0.2, w + 0.9, opts.eave);
    y += 0.2 + GAP;
  }
  b.add(0, y, 0, w + 0.9, 0.8 + w * 0.25, w + 0.9, b.pick('tile'), 0, 'roof');
  return opts.width / 2 + 0.8;
}

// House of cards: rows of leaning A-frames, each row capped by a flat card that carries the next.
function houseOfCards(b, opts) {
  const h = 1.5, t = 0.18, dep = 1.1, th = 0.22; // card height, thickness, depth, lean (rad)
  const sn = Math.sin(th), cs = Math.cos(th);
  const cx = sn * h / 2 + cs * t / 2, cy = cs * h / 2 + sn * t / 2;
  const w = 2 * (sn * h + cs * t);
  const apex = cs * h + sn * t;
  const pitch = w + 0.06;
  const qL = [0, 0, Math.sin(-th / 2), Math.cos(-th / 2)], qR = [0, 0, Math.sin(th / 2), Math.cos(th / 2)];
  let y0 = 0;
  for (let row = 0, n = opts.base; n >= 1; row++, n--) {
    const x0 = -((n - 1) * pitch) / 2;
    for (let k = 0; k < n; k++) {
      const x = x0 + k * pitch;
      // Both cards of a frame share one material: mismatched weight or grip makes the pair slide apart.
      // Light cards only (wood, the odd TNT): heavy or slippery ones slide out from under the deck.
      const m = b.pick('wood') === 'tnt' ? 'tnt' : 'wood';
      b.addOriented(x - cx, y0 + cy + 0.004, 0, t, h, dep, m, qL);
      b.addOriented(x + cx, y0 + cy + 0.004, 0, t, h, dep, m, qR);
    }
    if (n === 1) break;
    // Deck across this row's apexes.
    const len = (n - 1) * pitch + 0.7;
    b.add(0, y0 + apex + 0.01, 0, len, t, dep, opts.deck);
    b.blocks[b.blocks.length - 1].nogold = true; // a heavy gold deck would crush the frames
    y0 += apex + 0.01 + t + GAP;
  }
  return (opts.base * pitch) / 2 + 0.6;
}

function skyscraper(b, opts) {
  const w = opts.size, floors = opts.floors;
  const ph = 1.5, pw = 0.3, sh = 0.22, gt = 0.1;
  let y = 0;
  const inset = w / 2 - pw / 2;
  for (let f = 0; f < floors; f++) {
    for (const [px, pz] of [[-inset, -inset], [inset, -inset], [-inset, inset], [inset, inset]]) {
      b.add(px, y, pz, pw, ph, pw, b.pick(opts.frame));
    }
    const span = w - 2 * pw - 0.02;
    const gy = y;
    b.add(0, gy, inset, span, ph, gt, b.pick('glass'));
    b.add(0, gy, -inset, span, ph, gt, b.pick('glass'));
    b.add(inset, gy, 0, gt, ph, span, b.pick('glass'));
    b.add(-inset, gy, 0, gt, ph, span, b.pick('glass'));
    y += ph + GAP;
    b.add(0, y, 0, w, sh, w, b.pick(opts.slab));
    y += sh + GAP;
  }
  b.add(0, y, 0, 0.5, 0.5, 0.5, b.pick('tnt'));
  return w * 0.75;
}

function waterTower(b, opts) {
  // Four tall legs with braced storeys, a deck and a heavy tank on top: top-heavy and satisfying to topple.
  const { storeys, span, leg } = opts;
  const lw = 0.42, lh = 1.2, bh = 0.22;
  const inset = span / 2 - lw / 2;
  let y = 0;
  for (let s = 0; s < storeys; s++) {
    for (const [px, pz] of [[-inset, -inset], [inset, -inset], [-inset, inset], [inset, inset]]) { b.add(px, y, pz, lw, lh, lw, leg); b.blocks[b.blocks.length - 1].nogold = true; }
    y += lh + GAP;
    // Ring beam: two long rails on the legs, two short ones across between them.
    b.add(0, y, -inset, span, bh, lw, b.pick(leg));
    b.add(0, y, inset, span, bh, lw, b.pick(leg));
    y += bh + GAP;
    b.add(-inset, y, 0, lw, bh, span, b.pick(leg));
    b.add(inset, y, 0, lw, bh, span, b.pick(leg));
    y += bh + GAP;
  }
  b.add(0, y, 0, span + 0.3, 0.2, span + 0.3, b.pick('wood'));
  y += 0.2 + GAP;
  const tr = span * 0.5;
  for (let i = 0; i < opts.tank; i++) {
    b.add(0, y, 0, tr * 2, 0.7, tr * 2, b.pick(opts.tankMat), 0, 'cyl');
    y += 0.7 + GAP;
  }
  b.add(0, y, 0, tr * 2.1, 0.6, tr * 2.1, b.pick('tile'), 0, 'roof');
  return span * 0.8;
}

function obelisk(b, opts) {
  // A stepped plinth and a tall, tapering stone shaft with a capstone.
  const { segs, base } = opts;
  let y = 0;
  b.add(0, y, 0, base + 1.2, 0.4, base + 1.2, b.pick('stone'));
  y += 0.4 + GAP;
  b.add(0, y, 0, base + 0.6, 0.4, base + 0.6, b.pick('stone'));
  y += 0.4 + GAP;
  for (let i = 0; i < segs; i++) {
    const w = base * (1 - (i / segs) * 0.38);
    // Mostly plain masonry: a crate-coloured sprinkle would make it read as a stack of boxes.
    b.add(0, y, 0, w, 0.9, w, i % 3 === 2 ? opts.band : i === 1 && b.rng() < 0.4 ? 'tnt' : opts.mat);
    b.blocks[b.blocks.length - 1].nogold = true; // tall ingots look wrong; the capstone is the prize
    y += 0.9 + GAP;
  }
  const top = base * 0.62;
  b.add(0, y, 0, top, top * 0.9, top, b.pick('gold'), 0, 'roof');
  return (base + 1.2) * 0.75;
}

function barrelStack(b, opts) {
  // Upright barrels in rows, planks laid across each row, fewer barrels on each tier.
  const { rows } = opts;
  const br = 0.36, bh = 0.85, gap = 0.04;
  let y = 0;
  for (let t = 0; t < rows; t++) {
    const n = rows - t + 1;
    const w = n * (br * 2 + gap);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + br + gap / 2 + i * (br * 2 + gap);
      for (const z of [-0.42, 0.42]) {
        b.add(x, y, z, br * 2, bh, br * 2, b.rng() < 0.15 ? 'metal' : 'wood', 0, 'cyl');
        b.blocks[b.blocks.length - 1].nogold = true;
      }
    }
    y += bh + GAP;
    b.add(0, y, 0, w, 0.14, 1.7, b.pick('wood'));
    b.blocks[b.blocks.length - 1].nogold = true;
    y += 0.14 + GAP;
  }
  b.add(0, y, 0, 0.6, 0.6, 0.6, 'tnt');
  return (rows + 1) * 0.45 + 0.6;
}

function clockTower(b, opts) {
  // Hollow masonry shaft laid in a brick bond, a glass clock stage, and a tall spire.
  const { size, courses } = opts;
  const t = 0.4, h = 0.6;
  let y = 0;
  for (let c = 0; c < courses; c++) {
    const along = c % 2 === 0;
    const L = size, S = size - 2 * t - 0.01;
    // Long faces span the full width, short faces fit between them; swap every course.
    if (along) {
      b.add(0, y, size / 2 - t / 2, L, h, t, b.pick(opts.mat));
      b.add(0, y, -size / 2 + t / 2, L, h, t, b.pick(opts.mat));
      b.add(size / 2 - t / 2, y, 0, t, h, S, b.pick(opts.mat));
      b.add(-size / 2 + t / 2, y, 0, t, h, S, b.pick(opts.mat));
    } else {
      b.add(size / 2 - t / 2, y, 0, t, h, L, b.pick(opts.mat));
      b.add(-size / 2 + t / 2, y, 0, t, h, L, b.pick(opts.mat));
      b.add(0, y, size / 2 - t / 2, S, h, t, b.pick(opts.mat));
      b.add(0, y, -size / 2 + t / 2, S, h, t, b.pick(opts.mat));
    }
    y += h + GAP;
  }
  b.add(0, y, 0, size + 0.2, 0.2, size + 0.2, b.pick('wood'));
  y += 0.2 + GAP;
  b.add(0, y, 0, size * 0.8, 1.0, size * 0.8, 'glass');
  y += 1.0 + GAP;
  b.add(0, y, 0, size + 0.1, 0.18, size + 0.1, b.pick('metal'));
  y += 0.18 + GAP;
  b.add(0, y, 0, size * 0.95, 1.4 + size * 0.3, size * 0.95, b.pick('tile'), 0, 'roof');
  return size * 0.8;
}

// ---- Level composition

function paletteFor(level, rng) {
  const sprinkle = [];
  // Keep walls mostly one material, like real buildings; a patchwork of odd blocks reads as toy bricks.
  if (level >= 2) sprinkle.push(['tnt', Math.min(0.07, 0.03 + level * 0.0015)]);
  sprinkle.push(['glass', 0.035]);
  if (level >= 4) sprinkle.push(['stone', 0.03]);
  if (level >= 9) sprinkle.push(['ice', 0.015]);
  if (level >= 15) sprinkle.push(['metal', Math.min(0.04, 0.01 + (level - 15) * 0.001)]);
  // Real buildings are timber, masonry or steel; all-glass and all-ice forts are left to the Crystal Palace twist.
  const primaries = ['wood', 'wood', 'wood'];
  if (level >= 3) primaries.push('stone');
  if (level >= 6) primaries.push('stone', 'wood');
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
    case 'pyramid': { const base = ri(3, 4 + Math.round(d * 3)); radius = pyramid(b, { base, mat, hollow: rng() < 0.5 && base <= 4 }); break; }
    case 'wall': radius = wall(b, { len: ri(4, 6 + Math.round(d * 4)), height: ri(4, 6 + Math.round(d * 6)), mat }); break;
    case 'jenga': radius = jenga(b, { height: ri(8, 12 + Math.round(Math.min(1, d) * 8)), mat }); break;
    case 'castle': radius = castle(b, { size: 2.6 + d * 1.6, towerHeight: ri(4, 5 + Math.round(d * 4)), mat, wallMat: palette.primary(), keep: rng() < 0.5 + d * 0.4 ? ri(2, 3 + Math.round(d * 3)) : 0, round: rng() < 0.5 }); break;
    case 'temple': radius = temple(b, { cols: ri(3, 4 + Math.round(d * 2)), rows: ri(2, 3 + Math.round(d * 2)), levels: ri(1, 2 + Math.round(d * 2)), mat: rng() < 0.6 ? 'stone' : mat, roof: rng() < 0.7 }); break;
    case 'dominoes': radius = dominoes(b, { count: ri(14, 20 + Math.round(d * 20)), mat: 'wood' }); break;
    case 'pile': radius = pile(b, { grid: ri(3, 3 + Math.round(d * 2)), maxH: ri(3, 4 + Math.round(d * 4)), mat }); break;
    case 'stonehenge': radius = stonehenge(b, { count: ri(7, 9 + Math.round(d * 5)), radius: 2.6 + d * 1.6, mat: rng() < 0.7 ? 'stone' : mat, gaps: rng() < 0.4 }); break;
    case 'pagoda': radius = pagoda(b, { tiers: ri(3, 4 + Math.round(d * 3)), width: 2.6 + rng() * 0.8 + d * 0.6, mat: rng() < 0.7 ? 'wood' : mat, eave: rng() < 0.6 ? 'tile' : 'wood' }); break;
    case 'lighthouse': radius = lighthouse(b, { drums: ri(5, 7 + Math.round(d * 7)), radius: 0.9 + rng() * 0.5, mat: 'stone', band: rng() < 0.5 ? 'tile' : 'wood' }); break;
    case 'skyscraper': radius = skyscraper(b, { size: 2.6 + rng() * 0.8, floors: ri(3, 5 + Math.round(d * 6)), frame: rng() < 0.5 ? 'metal' : 'stone', slab: rng() < 0.5 ? 'stone' : 'wood' }); break;
    case 'roundtower': radius = roundTower(b, { R: 1.8 + rng() * 0.6 + d * 0.5, N: ri(10, 13), layers: ri(4, 6 + Math.round(d * 6)), mat: rng() < 0.5 ? 'stone' : mat, floor: rng() < 0.5 ? 'wood' : null }); break;
    case 'aqueduct': radius = aqueduct(b, { R: 1.3 + rng() * 0.5, N: rng() < 0.5 ? 7 : 9, arches: ri(2, 3 + Math.round(d * 2)), pierH: 0.8 + rng() * 1.4 + d, mat: 'stone', pier: 'stone', deck: rng() < 0.5 ? 'wood' : 'stone' }); break;
    case 'cards': radius = houseOfCards(b, { base: ri(3, 3 + Math.round(d * 2)), deck: 'wood' }); break;
    case 'barrels': radius = barrelStack(b, { rows: ri(3, 4 + Math.round(d * 2)) }); break;
    case 'clocktower': radius = clockTower(b, { size: 2.0 + rng() * 0.6, courses: ri(5, 6 + Math.round(d * 4)), mat: rng() < 0.7 ? 'stone' : mat }); break;
    case 'watertower': radius = waterTower(b, { storeys: ri(2, 2 + Math.round(d * 2)), span: 2.0 + rng() * 0.5, leg: rng() < 0.6 ? 'wood' : 'metal', tank: ri(1, 2), tankMat: 'wood' }); break;
    case 'obelisk': radius = obelisk(b, { segs: ri(4, 5 + Math.round(d * 2)), base: 1.2 + rng() * 0.3, mat: 'stone', band: rng() < 0.5 ? 'stone' : 'tile' }); break;
    case 'bridge': radius = bridge(b, { span: ri(4, 6 + Math.round(d * 4)), height: ri(3, 4 + Math.round(d * 4)), mat }); break;
    default: radius = tower(b, { floors: 3, size: 2, mat });
  }
  return { blocks: b.blocks, radius };
}

const FIRST_LEVELS = { 1: 'lighthouse', 2: 'roundtower', 3: 'tower' };
const EARLY = ['tower', 'pyramid', 'wall', 'jenga', 'lighthouse'];
const MID = ['barrels', 'clocktower', 'watertower', 'obelisk', 'cards', 'pagoda', 'tower', 'pyramid', 'wall', 'jenga', 'temple', 'pile', 'bridge', 'dominoes', 'stonehenge', 'skyscraper', 'lighthouse', 'roundtower', 'aqueduct'];
const LATE = ['barrels', 'clocktower', 'watertower', 'obelisk', 'cards', 'pagoda', 'tower', 'pyramid', 'wall', 'jenga', 'temple', 'pile', 'bridge', 'dominoes', 'castle', 'stonehenge', 'skyscraper', 'lighthouse', 'roundtower', 'aqueduct'];

const MAX_BLOCKS = 420;

export const MODIFIERS = [
  { id: 'moon', name: 'MOON GRAVITY', desc: 'Everything falls slowly. Shots fly further.' },
  { id: 'powder', name: 'POWDER KEG', desc: 'Packed with TNT. Start a chain reaction.' },
  { id: 'glass', name: 'CRYSTAL PALACE', desc: 'Built almost entirely of glass.' },
  { id: 'gale', name: 'GALE FORCE', desc: 'Strong wind bends every shot. Watch the gauge.' },
  { id: 'gold', name: 'GOLD RUSH', desc: 'Gold bars everywhere. Knock them off for a fortune.' },
  { id: 'quake', name: 'TREMORS', desc: 'The islands shake every few seconds. Weaken it and let the quake finish the job.' },
  { id: 'giant', name: 'BIG GUNS', desc: 'Every shot is huge and heavy, but you get two fewer.' },
  { id: 'rubber', name: 'RUBBER ROUNDS', desc: 'Shots bounce like crazy. Ricochet through everything.' },
  { id: 'bullet', name: 'BULLET TIME', desc: 'The whole world moves in slow motion. Savour every collapse.' },
];

// Single structures that make a fair one-cannonball puzzle.
export const ONE_SHOT_KINDS = ['tower', 'pyramid', 'wall', 'jenga', 'lighthouse', 'pagoda', 'roundtower', 'cards', 'dominoes', 'watertower', 'obelisk', 'clocktower', 'barrels'];

export const SANDBOX_KINDS = [
  { id: 'city', name: 'Mega city', icon: 'k_city' },
  { id: 'castle', name: 'Castle', icon: 'k_castle' },
  { id: 'skyscraper', name: 'Skyscraper', icon: 'k_skyscraper' },
  { id: 'tower', name: 'Tower', icon: 'k_tower' },
  { id: 'roundtower', name: 'Round keep', icon: 'k_roundtower' },
  { id: 'pagoda', name: 'Pagoda', icon: 'k_pagoda' },
  { id: 'lighthouse', name: 'Lighthouse', icon: 'k_lighthouse' },
  { id: 'temple', name: 'Temple', icon: 'k_temple' },
  { id: 'stonehenge', name: 'Stonehenge', icon: 'k_stonehenge' },
  { id: 'pyramid', name: 'Pyramid', icon: 'k_pyramid' },
  { id: 'bridge', name: 'Bridge', icon: 'k_bridge' },
  { id: 'aqueduct', name: 'Aqueduct', icon: 'k_aqueduct' },
  { id: 'jenga', name: 'Jenga', icon: 'k_jenga' },
  { id: 'wall', name: 'Wall', icon: 'k_wall' },
  { id: 'dominoes', name: 'Dominoes', icon: 'k_dominoes' },
  { id: 'pile', name: 'Crate pile', icon: 'k_pile' },
  { id: 'cards', name: 'House of cards', icon: 'k_cards' },
  { id: 'watertower', name: 'Water tower', icon: 'k_watertower' },
  { id: 'obelisk', name: 'Obelisk', icon: 'k_obelisk' },
  { id: 'clocktower', name: 'Clock tower', icon: 'k_clocktower' },
  { id: 'barrels', name: 'Barrel stack', icon: 'k_barrels' },
];

// The Weekly Gauntlet's twist: one per week, applied to all five of its levels.
export const GAUNTLET_TWISTS = ['moon', 'powder', 'glass', 'gale', 'gold', 'rubber', 'bullet'];

export function generateLevel(level, { seed = null, daily = false, only = null, twist = null } = {}) {
  const rng = mulberry32(seed ?? hashString('mayhem-level-' + level));
  const boss = !daily && !only && level % 10 === 0;
  const difficulty = Math.min(1, level / 45);
  const palette = paletteFor(level, rng);
  // Every 7th regular level gets a twist to keep things fresh.
  let modifier = null;
  // Daily challenges roll a twist on roughly half of all days.
  const dailyRoll = daily ? hashString('twist-' + seed) % (MODIFIERS.length * 2) : -1;
  if (dailyRoll >= 0 && dailyRoll < MODIFIERS.length) modifier = MODIFIERS[dailyRoll].id;
  if (!daily && !only && !boss && level >= 7 && level % 7 === 0) {
    modifier = MODIFIERS[Math.floor(level / 7) % MODIFIERS.length].id;
  }
  if (twist) modifier = twist;
  if (modifier) {
    if (modifier === 'glass') palette.primary = () => (rng() < 0.85 ? 'glass' : 'ice');
    if (modifier === 'powder') palette.sprinkle.unshift(['tnt', 0.35]);
  }
  // Wind is an acceleration (m/s²) in the horizontal plane.
  let wind = null;
  if (modifier === 'gale') {
    const a = rng() * Math.PI * 2, k = 2.5 + rng() * 1.5 + difficulty;
    wind = { x: Math.cos(a) * k, z: Math.sin(a) * k };
  }

  let count = level < 3 ? 1 : Math.min(5, 1 + Math.floor((level - 1) / 5) + (rng() < 0.3 ? 1 : 0));
  if (daily) count = Math.max(3, count);
  const pool = level < 5 ? EARLY : level < 12 ? MID : LATE;

  const structures = [];
  if (only) {
    count = 1;
    structures.push(buildStructure(only, rng, palette, 0.6 + rng() * 0.4));
  }
  if (boss) structures.push(buildStructure('castle', rng, palette, Math.min(1, difficulty + 0.3)));
  while (structures.length < count + (boss ? 0 : 0)) {
    // Hand-picked openers so a new player's first look is a striking build, not a plain stack.
    const opener = !daily && !only && structures.length === 0 ? FIRST_LEVELS[level] : null;
    const type = opener || pool[Math.floor(rng() * pool.length)];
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
      let ring = ringR;
      for (let tries = 0; tries < 200; tries++) {
        ox = Math.cos(ang) * ring;
        oz = Math.sin(ang) * ring;
        const ok = placed.every(p => Math.hypot(p.x - ox, p.z - oz) > p.r + s.radius * 1.3 + 3.5);
        if (ok) break;
        ang += 0.55;
        if (tries % 11 === 10) ring += 2;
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
  const goldCount = modifier === 'gold' ? Math.min(16, 7 + Math.floor(level / 6)) : Math.min(5, 1 + Math.floor(level / 7) + (boss ? 2 : 0));
  const sorted = blocks.map((b, i) => [b.y + rng() * 1.5, i]).filter(([, i]) => (blocks[i].shape === 'box' || !blocks[i].shape) && !blocks[i].q && !blocks[i].nogold && Math.max(blocks[i].sx, blocks[i].sz) < 1.8).sort((a, b) => b[0] - a[0]);
  for (let k = 0; k < goldCount && k < sorted.length; k++) {
    const bl = blocks[sorted[k * 2 % sorted.length][1]];
    bl.mat = 'gold';
  }

  // Boss fortresses hide a glowing reactor core in the highest metal-or-stone box.
  if (boss) {
    const cand = blocks.filter(b => (b.shape === 'box' || !b.shape) && b.mat !== 'gold' && b.mat !== 'tnt' && Math.min(b.sx, b.sy, b.sz) >= 0.4)
      .sort((a, b) => (b.y + b.sy / 2) - (a.y + a.sy / 2));
    if (cand.length) { cand[0].core = true; cand[0].mat = 'metal'; }
  }

  // Crystal Palace: many structure builders pick their own stone or wood, so glaze them afterwards.
  // Leaning pieces (house-of-cards frames, tilted roofs) keep their material for stability.
  if (modifier === 'glass') {
    for (const b of blocks) {
      if (b.q || b.core || !['stone', 'wood', 'metal', 'tile'].includes(b.mat)) continue;
      const r = rng();
      if (r < 0.8) b.mat = 'glass';
      else if (r < 0.9) b.mat = 'ice';
    }
  }

  // Heavy masonry and metal forts are much harder to shift: ease the target and add a shot.
  const heavy = blocks.filter(b => b.mat === 'metal' || b.mat === 'stone').length / Math.max(1, blocks.length);
  const heavyEase = Math.max(0, heavy - 0.4) * 0.3;
  const target = daily ? 0.7 - (modifier ? 0.05 : 0) : Math.min(0.6, 0.46 + level * 0.004) - (modifier ? 0.05 : 0) - (daily ? 0 : heavyEase);
  const shots = 2 + Math.ceil(structures.length * 1.25) + (boss ? 1 : 0) + (level >= 8 ? 1 : 0) + (level >= 30 ? 1 : 0) + (heavy > 0.6 ? 1 : 0);
  // Every structure stands on its own floating mesa, just a little wider than its footprint.
  const margin = Math.max(0.6, 1.6 - level * 0.02);
  const islands = placed.map(p => ({ x: p.x, z: p.z, r: Math.max(2.2, p.r + margin) }));
  const islandRadius = maxR + margin;
  const height = blocks.reduce((a, b) => Math.max(a, b.y + b.sy / 2), 0);

  const themeIdx = daily ? 1 + (hashString(String(seed)) % 7) : Math.floor((level - 1) / 10) % 8; // 8 = THEMES.length

  return {
    level, daily, boss, modifier, wind, blocks, target, shots, islandRadius, islands, height, themeIdx,
    stars: [target, target + (0.95 - target) * 0.5, 0.95],
  };
}
