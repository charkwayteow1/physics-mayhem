// Visual effects: debris particles, explosion flashes, shockwaves, trails.
import * as THREE from 'three';

const MAX_PARTICLES = 900;

export class FX {
  constructor(scene) {
    this.scene = scene;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1 });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, new THREE.Color());
    scene.add(this.mesh);
    this.particles = [];
    this.dummy = new THREE.Object3D();
    this.flashes = [];
    this.color = new THREE.Color();

    // Spark points (additive)
    this.sparkGeo = new THREE.SphereGeometry(1, 12, 8);
    this.flashLight = new THREE.PointLight(0xffaa55, 0, 30, 1.6);
    scene.add(this.flashLight);
    this.lightT = 0;
  }

  debris(pos, color, count = 8, speed = 4, size = 0.18, gravity = 1) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      this.particles.push({
        p: new THREE.Vector3(pos.x + (Math.random() - 0.5) * 0.4, pos.y + (Math.random() - 0.5) * 0.4, pos.z + (Math.random() - 0.5) * 0.4),
        v: new THREE.Vector3((Math.random() - 0.5) * speed * 2, Math.random() * speed * 1.4, (Math.random() - 0.5) * speed * 2),
        r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        av: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
        s: size * (0.5 + Math.random()),
        life: 1.2 + Math.random() * 1.2,
        age: 0,
        c: new THREE.Color(color).offsetHSL(0, 0, (Math.random() - 0.5) * 0.15),
        g: gravity,
      });
    }
  }

  explosion(pos, radius) {
    // Fireball
    const m = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    const s = new THREE.Mesh(this.sparkGeo, m);
    s.position.copy(pos);
    this.scene.add(s);
    this.flashes.push({ mesh: s, age: 0, life: 0.45, from: 0.3, to: radius * 0.85, color0: new THREE.Color(0xfff0c0), color1: new THREE.Color(0xff4a10) });
    // Shockwave ring
    const rm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), rm);
    ring.position.copy(pos);
    ring.rotation.x = -Math.PI / 2;
    this.scene.add(ring);
    this.flashes.push({ mesh: ring, age: 0, life: 0.5, from: 0.5, to: radius * 1.8, ring: true });
    // Smoke + embers
    this.debris(pos, 0x333333, 14, radius * 1.4, 0.32, -0.15);
    this.debris(pos, 0xff8a20, 18, radius * 2.2, 0.12, 0.6);
    this.flashLight.position.copy(pos);
    this.flashLight.intensity = 60 * radius;
    this.lightT = 0.35;
  }

  implode(pos, radius) {
    const m = new THREE.MeshBasicMaterial({ color: 0xb04dff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
    const s = new THREE.Mesh(this.sparkGeo, m);
    s.position.copy(pos);
    this.scene.add(s);
    this.flashes.push({ mesh: s, age: 0, life: 0.6, from: radius, to: 0.1 });
  }

  ring(pos, color, size) {
    const rm = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 32), rm);
    ring.position.copy(pos);
    ring.rotation.x = -Math.PI / 2;
    this.scene.add(ring);
    this.flashes.push({ mesh: ring, age: 0, life: 0.6, from: 0.2, to: size, ring: true });
  }

  update(dt) {
    const d = this.dummy;
    let n = 0;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age > p.life || p.p.y < -60) {
        this.particles.splice(i, 1);
        continue;
      }
      p.v.y -= 14 * p.g * dt;
      p.v.multiplyScalar(1 - 0.6 * dt);
      p.p.addScaledVector(p.v, dt);
      p.r.x += p.av.x * dt;
      p.r.y += p.av.y * dt;
      const k = 1 - Math.pow(p.age / p.life, 3);
      d.position.copy(p.p);
      d.rotation.copy(p.r);
      d.scale.setScalar(p.s * k);
      d.updateMatrix();
      this.mesh.setMatrixAt(n, d.matrix);
      this.mesh.setColorAt(n, p.c);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;

    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.age += dt;
      const t = Math.min(1, f.age / f.life);
      const e = 1 - Math.pow(1 - t, 3);
      f.mesh.scale.setScalar(f.from + (f.to - f.from) * e);
      f.mesh.material.opacity = (1 - t) * (f.ring ? 0.7 : 1);
      if (f.color0) f.mesh.material.color.copy(f.color0).lerp(f.color1, t);
      if (t >= 1) {
        this.scene.remove(f.mesh);
        f.mesh.material.dispose();
        if (f.ring) f.mesh.geometry.dispose();
        this.flashes.splice(i, 1);
      }
    }

    if (this.lightT > 0) {
      this.lightT -= dt;
      this.flashLight.intensity *= Math.pow(0.0001, dt);
      if (this.lightT <= 0) this.flashLight.intensity = 0;
    }
  }

  clear() {
    this.particles.length = 0;
    for (const f of this.flashes) {
      this.scene.remove(f.mesh);
      f.mesh.material.dispose();
    }
    this.flashes.length = 0;
    this.mesh.count = 0;
  }
}
