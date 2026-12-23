// Small procedural canvas textures: cracks, camo, lit windows and the aim-dot sprite.
import * as THREE from 'three';

// Procedural crack network: branching random walks, white on black.
export function makeCrackTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, 512, 512);
  x.strokeStyle = '#fff';
  x.lineCap = 'round';
  const walk = (px, py, a, len, w, depth) => {
    x.lineWidth = w;
    x.beginPath();
    x.moveTo(px, py);
    for (let i = 0; i < len; i++) {
      a += (Math.random() - 0.5) * 0.7;
      px += Math.cos(a) * 6; py += Math.sin(a) * 6;
      x.lineTo(px, py);
      if (depth < 3 && Math.random() < 0.06) walk(px, py, a + (Math.random() < 0.5 ? 1 : -1) * (0.6 + Math.random() * 0.6), len * 0.5, w * 0.6, depth + 1);
    }
    x.stroke();
  };
  for (let i = 0; i < 9; i++) walk(Math.random() * 512, Math.random() * 512, Math.random() * Math.PI * 2, 30 + Math.random() * 40, 2.6, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

export function makeCamoTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  const cols = ['#4b5a2e', '#2f3a1c', '#6d6a3a', '#1f2614'];
  x.fillStyle = cols[0];
  x.fillRect(0, 0, 256, 256);
  // Soft-edged blobs, drawn wrapped so the pattern tiles around the barrel.
  for (let layer = 1; layer < cols.length; layer++) {
    x.fillStyle = cols[layer];
    for (let i = 0; i < 9; i++) {
      const cx = Math.random() * 256, cy = Math.random() * 256, r = 14 + Math.random() * 26;
      for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
        x.beginPath();
        for (let k = 0; k <= 12; k++) {
          const a = (k / 12) * Math.PI * 2, rr = r * (0.7 + Math.random() * 0.5);
          x.lineTo(cx + ox + Math.cos(a) * rr * 1.6, cy + oy + Math.sin(a) * rr);
        }
        x.fill();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Candy-cane stripes: diagonal bands that tile, so they spiral around the barrel.
export function makeCandyTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#f7f1e6';
  x.fillRect(0, 0, 256, 256);
  x.fillStyle = '#c8161e';
  for (let k = -4; k < 8; k++) {
    const o = k * 64;
    x.beginPath();
    x.moveTo(o, 0); x.lineTo(o + 26, 0); x.lineTo(o + 26 - 256, 256); x.lineTo(o - 256, 256);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 3);
  return t;
}

// Night windows: mullioned panes, some lit warm, some dim, a few dark.
export function makeWindowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, 256, 256);
  const n = 4, cell = 256 / n, frame = 7;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const r = Math.random();
      const lit = r < 0.28 ? 0.04 : r < 0.5 ? 0.35 + Math.random() * 0.2 : 0.75 + Math.random() * 0.25;
      const g = x.createRadialGradient(i * cell + cell / 2, j * cell + cell * 0.6, 2, i * cell + cell / 2, j * cell + cell / 2, cell * 0.8);
      const v = Math.round(lit * 255), v2 = Math.round(lit * 150);
      g.addColorStop(0, `rgb(${v},${v},${v})`);
      g.addColorStop(1, `rgb(${v2},${v2},${v2})`);
      x.fillStyle = g;
      x.fillRect(i * cell + frame, j * cell + frame, cell - frame * 2, cell - frame * 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(16, 16, 13, 0, Math.PI * 2);
  g.fill();
  return new THREE.CanvasTexture(c);
}
