import * as THREE from 'three';
import { rng } from './rng.js';

// Billows for clouds, storm skies and the Earth, worked out once, because noise for every pixel is slow on older phones.
// Red is the height, green and blue how it slopes. It repeats without a seam every BILLOW_TILE units.
export const BILLOW_TILE = 32;
export function billowTexture(size = 512) {
  const r = rng(12), lattice = Float32Array.from({ length: 4096 }, r), height = new Float32Array(size * size);
  for (let octave = 0, weight = 0.5, cells = BILLOW_TILE; octave < 5; octave++, weight /= 2, cells *= 2) {
    const at = (i, j) => lattice[((i % cells) * 37 + (j % cells) * 101 + (i % cells) * (j % cells) * 7 + octave * 911) & 4095];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const px = (x * cells) / size, py = (y * cells) / size, i = Math.floor(px), j = Math.floor(py), f = px - i, g = py - j;
      const u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
      height[y * size + x] += weight * ((at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v);
    }
  }
  const data = new Uint8Array(size * size * 4), step = Math.round((0.35 * size) / BILLOW_TILE), byte = v => THREE.MathUtils.clamp(v, 0, 1) * 255;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const h = height[y * size + x], o = (y * size + x) * 4;
    data[o] = byte(h);
    data[o + 1] = byte(0.5 + h - height[y * size + ((x + step) % size)]);
    data[o + 2] = byte(0.5 + h - height[((y + step) % size) * size + x]);
    data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
