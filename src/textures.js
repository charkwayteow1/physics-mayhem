// Small procedural canvas textures so the game needs no image assets.
import * as THREE from 'three';

function canvas(size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}

function noise(ctx, size, amount, alpha = 0.12) {
  for (let i = 0; i < amount; i++) {
    const v = Math.random() < 0.5 ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${Math.random() * alpha})`;
    const s = 1 + Math.random() * 3;
    ctx.fillRect(Math.random() * size, Math.random() * size, s, s);
  }
}

function tex(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeTextures() {
  const out = {};
  // Wood: planks with grain
  {
    const [c, g] = canvas();
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = `rgba(90,50,20,${0.05 + Math.random() * 0.12})`;
      g.lineWidth = 1 + Math.random() * 2;
      g.beginPath();
      const y = Math.random() * 128;
      g.moveTo(0, y);
      g.bezierCurveTo(40, y + (Math.random() - 0.5) * 10, 90, y + (Math.random() - 0.5) * 10, 128, y);
      g.stroke();
    }
    g.strokeStyle = 'rgba(60,30,10,0.45)';
    g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, 125, 125);
    out.wood = tex(c);
  }
  // Stone: speckles + edge
  {
    const [c, g] = canvas();
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 128, 128);
    noise(g, 128, 1400, 0.18);
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    g.lineWidth = 4;
    g.strokeRect(2, 2, 124, 124);
    g.strokeStyle = 'rgba(0,0,0,0.15)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(20, 30); g.lineTo(45, 52); g.lineTo(40, 80);
    g.stroke();
    out.stone = tex(c);
  }
  // TNT
  {
    const [c, g] = canvas();
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#f4ead0';
    g.fillRect(0, 44, 128, 40);
    g.fillStyle = '#111';
    g.font = 'bold 34px Impact, Arial Black, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('TNT', 64, 66);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = 0; x < 128; x += 21) g.fillRect(x, 0, 2, 44), g.fillRect(x, 84, 2, 44);
    out.tnt = tex(c);
  }
  // Metal: brushed with rivets
  {
    const [c, g] = canvas();
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y++) {
      g.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`;
      g.fillRect(0, y, 128, 1);
    }
    g.fillStyle = 'rgba(0,0,0,0.4)';
    for (const [x, y] of [[10, 10], [118, 10], [10, 118], [118, 118]]) {
      g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill();
    }
    g.strokeStyle = 'rgba(0,0,0,0.4)';
    g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, 125, 125);
    out.metal = tex(c);
  }
  // Gold: bars with shine
  {
    const [c, g] = canvas();
    const grd = g.createLinearGradient(0, 0, 128, 128);
    grd.addColorStop(0, '#ffffff');
    grd.addColorStop(0.5, '#e8e0c0');
    grd.addColorStop(1, '#ffffff');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(120,80,0,0.5)';
    g.lineWidth = 6;
    g.strokeRect(3, 3, 122, 122);
    g.fillStyle = 'rgba(120,80,0,0.35)';
    g.font = 'bold 54px Arial Black, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('$', 64, 68);
    out.gold = tex(c);
  }
  // Glass / ice: frame edges
  for (const k of ['glass', 'ice']) {
    const [c, g] = canvas();
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(255,255,255,1)';
    g.fillStyle = 'rgba(200,230,255,0.4)';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 128, 6); g.fillRect(0, 122, 128, 6); g.fillRect(0, 0, 6, 128); g.fillRect(122, 0, 6, 128);
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.beginPath(); g.moveTo(20, 100); g.lineTo(40, 100); g.lineTo(100, 20); g.lineTo(80, 20); g.fill();
    out[k] = tex(c);
  }
  // Grass top
  {
    const [c, g] = canvas(256);
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 256, 256);
    noise(g, 256, 5000, 0.12);
    out.grass = tex(c);
    out.grass.wrapS = out.grass.wrapT = THREE.RepeatWrapping;
    out.grass.repeat.set(4, 4);
  }
  return out;
}
