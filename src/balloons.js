// Bonus hot-air balloons that drift around the islands. Pop one for a coin bonus.
import * as THREE from 'three';
import { isHoliday } from './data.js';

function goreTexture(holiday) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const x = c.getContext('2d');
  const cols = holiday
    ? ['#c41e2a', '#f7f1e3', '#1f7a3a', '#f7f1e3', '#c41e2a', '#f7f1e3', '#1f7a3a', '#f7f1e3']
    : ['#d8322a', '#f2c230', '#d8322a', '#f7f1e3', '#d8322a', '#f2c230', '#d8322a', '#f7f1e3'];
  cols.forEach((col, i) => {
    x.fillStyle = col;
    x.fillRect(i * 32, 0, 32, 128);
  });
  // seams and a darker crown band
  x.fillStyle = 'rgba(0,0,0,0.25)';
  for (let i = 0; i < 8; i++) x.fillRect(i * 32, 0, 2, 128);
  x.fillStyle = 'rgba(60,20,10,0.35)';
  x.fillRect(0, 0, 256, 10);
  x.fillRect(0, 100, 256, 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

export class Balloons {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
    // Teardrop envelope with a narrow throat at the bottom.
    const prof = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24; // 0 bottom .. 1 top
      const a = t * Math.PI;
      let r = Math.sin(a) * (0.75 + 0.35 * t);
      if (t < 0.25) r = THREE.MathUtils.lerp(0.18, Math.sin(0.25 * Math.PI) * (0.75 + 0.35 * 0.25), t / 0.25);
      prof.push(new THREE.Vector2(Math.max(r, 0.001), t * 2.3));
    }
    this.envGeo = new THREE.LatheGeometry(prof, 32);
    this.holiday = isHoliday();
    this.envMat = new THREE.MeshPhysicalMaterial({ map: goreTexture(this.holiday), roughness: 0.55, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffe0c0) });
    this.basketGeo = new THREE.CylinderGeometry(0.2, 0.17, 0.26, 10);
    this.basketMat = new THREE.MeshStandardMaterial({ color: 0x7a5530, roughness: 0.9 });
    // Holiday: the basket is a wrapped present with a gold ribbon cross.
    this.giftGeo = new THREE.BoxGeometry(0.34, 0.3, 0.34);
    this.giftMat = new THREE.MeshStandardMaterial({ color: 0xc41e2a, roughness: 0.45, metalness: 0.1 });
    this.ribbonMat = new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.3, metalness: 0.8 });
    this.ribbonGeoA = new THREE.BoxGeometry(0.36, 0.32, 0.07);
    this.ribbonGeoB = new THREE.BoxGeometry(0.07, 0.32, 0.36);
    const rope = [];
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      rope.push(Math.cos(a) * 0.17, 0.13, Math.sin(a) * 0.17, Math.cos(a) * 0.2, 0.62, Math.sin(a) * 0.2);
    }
    this.ropeGeo = new THREE.BufferGeometry();
    this.ropeGeo.setAttribute('position', new THREE.Float32BufferAttribute(rope, 3));
    this.ropeMat = new THREE.LineBasicMaterial({ color: 0x3a2a1a });
  }

  clear() {
    for (const b of this.list) this.scene.remove(b.group);
    this.list = [];
  }

  spawn(count, radius, height) {
    this.clear();
    for (let i = 0; i < count; i++) {
      const g = new THREE.Group();
      const env = new THREE.Mesh(this.envGeo, this.envMat);
      env.position.y = 0.55;
      env.castShadow = true;
      g.add(env);
      if (this.holiday) {
        const gift = new THREE.Mesh(this.giftGeo, this.giftMat);
        gift.castShadow = true;
        g.add(gift, new THREE.Mesh(this.ribbonGeoA, this.ribbonMat), new THREE.Mesh(this.ribbonGeoB, this.ribbonMat));
      } else {
        const basket = new THREE.Mesh(this.basketGeo, this.basketMat);
        basket.castShadow = true;
        g.add(basket);
      }
      g.add(new THREE.LineSegments(this.ropeGeo, this.ropeMat));
      const scale = 1.1 + Math.random() * 0.4;
      g.scale.setScalar(scale);
      this.scene.add(g);
      this.list.push({
        group: g,
        scale,
        ang: Math.random() * Math.PI * 2,
        r: radius * (0.55 + Math.random() * 0.5),
        y: height + 3 + Math.random() * 4,
        speed: (0.05 + Math.random() * 0.05) * (Math.random() < 0.5 ? -1 : 1),
        bob: Math.random() * 6,
        alive: true,
      });
    }
    this.update(0, 0);
  }

  update(dt, t) {
    for (const b of this.list) {
      if (!b.alive) continue;
      b.ang += b.speed * dt;
      b.group.position.set(Math.cos(b.ang) * b.r, b.y + Math.sin(t * 0.6 + b.bob) * 0.4, Math.sin(b.ang) * b.r);
      b.group.rotation.y += dt * 0.15;
      b.group.rotation.z = Math.sin(t * 0.8 + b.bob) * 0.04;
    }
  }

  // Returns the balloons whose envelope (or basket) is within `r` of point p.
  hits(p, r) {
    const out = [];
    for (const b of this.list) {
      if (!b.alive) continue;
      const c = b.group.position;
      const ey = c.y + (0.55 + 1.15) * b.scale; // envelope centre
      const d = Math.hypot(p.x - c.x, p.y - ey, p.z - c.z);
      const db = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z);
      if (d < 0.95 * b.scale + r || db < 0.3 * b.scale + r) out.push(b);
    }
    return out;
  }

  pop(b) {
    b.alive = false;
    this.scene.remove(b.group);
    return b.group.position.clone().setY(b.group.position.y + 1.7 * b.scale);
  }
}
