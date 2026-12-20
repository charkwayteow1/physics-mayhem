// Procedural PBR texture sets (albedo + normal + roughness/metalness) generated at load.
// Everything is tileable, so no image assets are required.
import * as THREE from 'three';

function hash2(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

// Tileable value noise: lattice wraps every `period` cells.
function vnoise(x, y, period, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = smooth(x - xi), fy = smooth(y - yi);
  const x0 = ((xi % period) + period) % period, y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed), c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

// fbm with independent periods per axis so stretched patterns (wood grain) still tile.
function fbm(u, v, px, py, oct = 5, seed = 1, gain = 0.5) {
  let sum = 0, amp = 1, norm = 0, f = 1;
  for (let o = 0; o < oct; o++) {
    sum += amp * vnoise2(u * px * f, v * py * f, px * f, py * f, seed + o * 17);
    norm += amp;
    amp *= gain;
    f *= 2;
  }
  return sum / norm;
}

function vnoise2(x, y, periodX, periodY, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = smooth(x - xi), fy = smooth(y - yi);
  const px = Math.max(1, Math.round(periodX)), py = Math.max(1, Math.round(periodY));
  const x0 = ((xi % px) + px) % px, y0 = ((yi % py) + py) % py;
  const x1 = (x0 + 1) % px, y1 = (y0 + 1) % py;
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed), c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function ridged(u, v, p, oct, seed) {
  let sum = 0, amp = 0.5, f = 1;
  for (let o = 0; o < oct; o++) {
    const n = 1 - Math.abs(vnoise2(u * p * f, v * p * f, p * f, p * f, seed + o * 31) * 2 - 1);
    sum += amp * n * n;
    amp *= 0.5;
    f *= 2;
  }
  return sum;
}

const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// Build textures from a per-pixel sampler returning [r,g,b (0..1 sRGB), height, roughness, metalness].
function build(size, sampler, { normalStrength = 2, label = null } = {}) {
  const N = size * size;
  const height = new Float32Array(N);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const orm = new Uint8Array(N * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const s = sampler(x / size, y / size);
      img.data[i * 4] = clamp01(s[0]) * 255;
      img.data[i * 4 + 1] = clamp01(s[1]) * 255;
      img.data[i * 4 + 2] = clamp01(s[2]) * 255;
      img.data[i * 4 + 3] = 255;
      height[i] = s[3];
      orm[i * 4] = 255;
      orm[i * 4 + 1] = clamp01(s[4]) * 255;
      orm[i * 4 + 2] = clamp01(s[5] ?? 0) * 255;
      orm[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  if (label) label(ctx, size);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;

  const nrm = new Uint8Array(N * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = height[y * size + ((x - 1 + size) % size)], r = height[y * size + ((x + 1) % size)];
      const u = height[((y - 1 + size) % size) * size + x], d = height[((y + 1) % size) * size + x];
      let nx = (l - r) * normalStrength, ny = (d - u) * normalStrength, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      const i = (y * size + x) * 4;
      nrm[i] = (nx * 0.5 + 0.5) * 255;
      nrm[i + 1] = (ny * 0.5 + 0.5) * 255;
      nrm[i + 2] = (nz * 0.5 + 0.5) * 255;
      nrm[i + 3] = 255;
    }
  }
  const mk = data => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  const out = { map, normalMap: mk(nrm), ormMap: mk(orm) };
  for (const t of Object.values(out)) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
  }
  return out;
}

export function generatePBR(quality = 'high') {
  const S = quality === 'low' ? 256 : 512;
  const sets = {};

  // Wood: planks with grain running along u.
  sets.wood = build(S, (u, v) => {
    const plank = Math.floor(v * 4);
    const pv = v * 4 - plank;
    const tint = hash2(plank, 7, 3);
    const warp = fbm(u, v, 2, 4, 3, 11) * 0.6;
    const grain = fbm(u, v + warp * 0.05, 3, 64, 4, 5);
    const rings = 0.5 + 0.5 * Math.sin((v * 4 + warp + tint) * Math.PI * 9 + fbm(u, v, 4, 4, 3, 9) * 6);
    const seam = 1 - sstep(0.0, 0.035, Math.min(pv, 1 - pv));
    const knot = sstep(0.82, 0.95, fbm(u, v, 6, 6, 3, 77 + plank));
    const t = clamp01(grain * 0.55 + rings * 0.35 + tint * 0.25 - knot * 0.5);
    const r = mix(0.33, 0.72, t) * (1 - seam * 0.55);
    const g = mix(0.18, 0.47, t) * (1 - seam * 0.6);
    const b = mix(0.08, 0.26, t) * (1 - seam * 0.6);
    return [r, g, b, grain * 0.35 + rings * 0.15 - seam * 1.2 - knot * 0.3, 0.62 + 0.25 * (1 - t) + seam * 0.1, 0];
  }, { normalStrength: 3 });

  // Stone: weathered cut limestone with soft strata, fine grain, cracks and rounded pores.
  sets.stone = build(S, (u, v) => {
    const base = fbm(u, v, 4, 4, 6, 21);
    const crack = sstep(0.82, 0.97, ridged(u, v, 3, 4, 41));
    const poreN = fbm(u, v, 40, 40, 2, 5);
    const pores = sstep(0.66, 0.78, poreN) * 0.55;
    const grain = fbm(u, v, 128, 128, 2, 13) - 0.5;
    const stain = fbm(u, v, 2, 2, 3, 99);
    const strata = Math.sin((v * 6 + fbm(u, v, 3, 3, 3, 7) * 1.5) * Math.PI * 2) * 0.035;
    const t = clamp01(base * 0.75 + 0.18 - stain * 0.18 + strata + grain * 0.08);
    const k = 1 - crack * 0.5 - pores * 0.22;
    const warm = stain * 0.04;
    return [mix(0.4, 0.64, t) * k + warm, mix(0.38, 0.61, t) * k + warm * 0.6, mix(0.345, 0.555, t) * k, base * 0.9 - crack * 0.9 - pores * 0.35 + grain * 0.1, 0.84 + crack * 0.1 + pores * 0.05, 0];
  }, { normalStrength: 4 });

  // Steel: riveted, brushed plate with grime, rust creeping from the seams and drip streaks.
  sets.metal = build(S, (u, v) => {
    const brushed = vnoise2(u * 4, v * 256, 4, 256, 3);
    const scratch = sstep(0.93, 0.99, ridged(u, v, 6, 3, 8));
    const rn = fbm(u, v, 16, 16, 3, 2);
    // Distance to the plate edge (two plates per tile) feeds seam rust.
    const pu = (u * 2) % 1, pv = (v * 2) % 1;
    const edge = Math.min(pu, 1 - pu, pv, 1 - pv);
    const seam = 1 - sstep(0.0, 0.012, edge);
    const streak = fbm(u, v * 0.25, 24, 2, 3, 71); // vertical drips
    const rustN = fbm(u, v, 4, 4, 5, 61) + (1 - sstep(0.0, 0.12, edge)) * 0.16 + (streak - 0.5) * 0.25;
    const rust = sstep(0.66, 0.8, rustN);
    // Rivets along each plate's border.
    const rv = (pv * 8) % 1;
    const rivet = 1 - sstep(0.12, 0.2, Math.hypot(Math.min(Math.abs(pu - 0.06), Math.abs(pu - 0.94)) * 8, Math.abs(rv - 0.5)));
    const grime = fbm(u, v, 6, 6, 4, 33) * 0.12;
    const base = 0.42 + brushed * 0.06 + scratch * 0.12 - grime - seam * 0.2;
    const r = mix(base, 0.34 + rn * 0.16, rust);
    const g = mix(base + 0.015, 0.16 + rn * 0.07, rust);
    const b = mix(base + 0.035, 0.07, rust);
    const h = rust * rn * 0.6 + brushed * 0.04 - seam * 0.8 + rivet * 0.9;
    const rough = mix(0.42 + brushed * 0.12 + grime * 1.5 - scratch * 0.12, 0.93, rust);
    return [r, g, b, h, rough, 1 - rust];
  }, { normalStrength: 2.5 });

  // Cast iron for the cannon and shot: fine pitting and wear, no plates or rust.
  sets.iron = build(S >> 1, (u, v) => {
    const pit = fbm(u, v, 24, 24, 4, 91);
    const wear = fbm(u, v, 4, 4, 4, 92);
    const c = 0.4 + wear * 0.1 - sstep(0.62, 0.8, pit) * 0.08;
    return [c, c * 1.01, c * 1.04, -sstep(0.6, 0.85, pit) * 0.22 + wear * 0.1, 0.4 + pit * 0.22, 1];
  }, { normalStrength: 2 });

  // Gold ingot: polished with fine wear.
  sets.gold = build(S / 2, (u, v) => {
    const wear = fbm(u, v, 8, 8, 4, 13);
    const scratch = sstep(0.9, 0.99, ridged(u, v, 4, 3, 19));
    const edge = 1 - sstep(0.03, 0.09, Math.min(u, v, 1 - u, 1 - v));
    return [1.0, 0.82 - wear * 0.06, 0.45 - wear * 0.1, wear * 0.15 - edge * 0.6 - scratch * 0.1, 0.16 + wear * 0.18 + scratch * 0.15, 1];
  }, {
    normalStrength: 3,
    label: (ctx, s) => {
      ctx.fillStyle = 'rgba(140,90,0,0.55)';
      ctx.font = `900 ${s * 0.22}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('999.9', s / 2, s / 2 - s * 0.08);
      ctx.font = `700 ${s * 0.1}px Georgia, serif`;
      ctx.fillText('FINE GOLD', s / 2, s / 2 + s * 0.14);
    },
  });

  // TNT: bundle of red paper sticks with a label band.
  sets.tnt = build(S / 2, (u, v) => {
    const sticks = 4;
    const su = u * sticks - Math.floor(u * sticks);
    const curve = Math.sqrt(Math.max(0, 1 - (su * 2 - 1) ** 2));
    const paper = fbm(u, v, 8, 32, 3, 33);
    const band = v > 0.36 && v < 0.64;
    const shade = 0.55 + 0.45 * curve;
    if (band) return [0.92 * (0.85 + paper * 0.15), 0.88 * (0.85 + paper * 0.15), 0.78 * (0.85 + paper * 0.15), 0.3, 0.8, 0];
    return [0.78 * shade * (0.85 + paper * 0.2), 0.08 * shade, 0.06 * shade, curve * 0.8 + paper * 0.05, 0.55 + paper * 0.2, 0];
  }, {
    normalStrength: 6,
    label: (ctx, s) => {
      ctx.fillStyle = '#1a0d08';
      ctx.font = `900 ${s * 0.2}px Impact, 'Arial Black', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('TNT', s / 2, s / 2 + s * 0.01);
      ctx.fillStyle = '#7a1a0e';
      ctx.fillRect(0, s * 0.36, s, s * 0.015);
      ctx.fillRect(0, s * 0.625, s, s * 0.015);
    },
  });

  // Terracotta roof tiles: overlapping rows of curved tiles.
  sets.tile = build(S, (u, v) => {
    const rowsN = 8, colsN = 6;
    const row = Math.floor(v * rowsN);
    const rv = v * rowsN - row;
    const cu = u * colsN + (row % 2) * 0.5;
    const col = Math.floor(cu);
    const su = cu - col;
    const curve = Math.sin(su * Math.PI);
    const edge = sstep(0.0, 0.12, rv);
    const tint = hash2(col, row, 8);
    const n = fbm(u, v, 8, 8, 4, 81);
    const shade = (0.55 + 0.45 * curve) * (0.6 + 0.4 * edge);
    const moss = sstep(0.68, 0.8, fbm(u, v, 4, 4, 4, 82)) * (1 - curve) * 0.8;
    const r = mix(0.62 + tint * 0.15 + n * 0.08, 0.35, moss) * shade;
    const g = mix(0.30 + tint * 0.06 + n * 0.05, 0.38, moss) * shade;
    const bb = mix(0.20 + n * 0.04, 0.18, moss) * shade;
    return [r, g, bb, curve * 0.8 + edge * 0.6 + n * 0.1, 0.72 + n * 0.15, 0];
  }, { normalStrength: 5 });

  // Ice: frosty cracks (normal + roughness only matter).
  sets.ice = build(S / 2, (u, v) => {
    const crack = sstep(0.85, 0.98, ridged(u, v, 3, 4, 71));
    const frost = fbm(u, v, 8, 8, 5, 72);
    return [0.85 + frost * 0.15, 0.95, 1, frost * 0.4 - crack * 0.8, 0.08 + frost * 0.25 + crack * 0.3, 0];
  }, { normalStrength: 2 });

  // Glass: almost flat, tiny imperfections.
  sets.glass = build(128, (u, v) => {
    const n = fbm(u, v, 4, 4, 3, 91);
    return [1, 1, 1, n * 0.15, 0.04 + n * 0.04, 0];
  }, { normalStrength: 1 });

  // Island ground (neutral, tinted per theme with material color).
  sets.ground = build(S, (u, v) => {
    const n = fbm(u, v, 8, 8, 6, 101);
    const patches = sstep(0.45, 0.65, fbm(u, v, 3, 3, 4, 102));
    const blades = vnoise2(u * 220, v * 220, 220, 220, 103);
    const pebbles = sstep(0.72, 0.8, fbm(u, v, 36, 36, 2, 104)) * 0.8; // soft, rounded stones (no square cells)
    const clover = fbm(u, v, 14, 14, 3, 105) - 0.5;
    const g = mix(0.55 + blades * 0.35, 0.5 + n * 0.2, patches) + clover * 0.12;
    const k = 1 - pebbles * 0.3;
    return [mix(g * 0.85, g * 1.05, patches) * k, g * k, mix(g * 0.8, g * 0.85, patches) * k, blades * 0.35 * (1 - patches) + n * 0.6 + pebbles * 0.4, 0.92, 0];
  }, { normalStrength: 3 });

  // Island cliff rock: layered strata.
  sets.rock = build(S, (u, v) => {
    const warp = fbm(u, v, 4, 4, 4, 201);
    const strata = 0.5 + 0.5 * Math.sin((v * 6 + warp * 2.5) * Math.PI * 2);
    const n = fbm(u, v, 6, 6, 6, 202);
    const big = fbm(u, v, 2, 2, 3, 205);
    const crack = sstep(0.8, 0.96, ridged(u, v, 4, 4, 203));
    const lichen = sstep(0.62, 0.75, fbm(u, v, 8, 8, 4, 204)) * 0.5;
    const t = clamp01(strata * 0.15 + n * 0.6 + big * 0.35);
    const k = 1 - crack * 0.55;
    const r = mix(0.38, 0.72, t) * k, g = mix(0.35, 0.66, t) * k, b = mix(0.31, 0.58, t) * k;
    return [mix(r, 0.45, lichen), mix(g, 0.5, lichen), mix(b, 0.3, lichen), n * 1.4 + big * 0.6 + strata * 0.15 - crack, 0.88, 0];
  }, { normalStrength: 6 });

  return sets;
}
