// Airstrike: a bomber crosses overhead and drops a stick of five bombs through the aim point.
import * as THREE from 'three';
import { PROJECTILES } from './data.js';

function buildBomber() {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x3f4632, roughness: 0.7, metalness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1c1f18, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 4.2, 6, 12), m);
  body.rotation.x = Math.PI / 2;
  const wing = new THREE.Mesh(new THREE.BoxGeometry(9, 0.14, 1.3), m);
  wing.position.set(0, 0, 0.3);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(3, 0.1, 0.7), m);
  tail.position.set(0, 0.1, -2.3);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 0.8), m);
  fin.position.set(0, 0.6, -2.4);
  g.add(body, wing, tail, fin);
  for (const x of [-2.4, -1.2, 1.2, 2.4]) {
    const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 1.1, 10), dark);
    eng.rotation.x = Math.PI / 2;
    eng.position.set(x, -0.1, 0.8);
    g.add(eng);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export class Airstrike {
  constructor(game) {
    this.game = game;
    this.drops = [];
    this.bomber = null;
    this.model = null;
  }

  get busy() { return this.drops.length > 0; }

  clear() {
    if (this.bomber) { this.game.scene.remove(this.bomber.mesh); this.bomber = null; }
    this.drops = [];
  }

  // Five bombs fall in a line through the aim point, along the view direction, a beat apart.
  call(target) {
    const g = this.game;
    const fwd = target.clone().sub(g.camera.position).setY(0).normalize();
    this.drops = [];
    for (let i = 0; i < 5; i++) {
      const at = target.clone().addScaledVector(fwd, (i - 2) * 1.8);
      this.drops.push({ t: 0.5 + i * 0.16, at });
    }
    g.lastShotT = g.time;
    g.endTimer = 0;
    g.audio.flyover();
    g.mission('special');
    g.ui?.banner('AIRSTRIKE INBOUND');
    // A bomber crosses overhead along the bombing line, timed so it is above each drop point.
    if (!this.model) this.model = buildBomber();
    const plane = this.model.clone();
    const speed = 1.8 / 0.16; // drop spacing / drop interval
    const start = target.clone().addScaledVector(fwd, -2 * 1.8 - speed * 0.5).setY(target.y + 15);
    plane.position.copy(start);
    plane.lookAt(start.clone().add(fwd));
    g.scene.add(plane);
    this.bomber = { mesh: plane, vel: fwd.clone().multiplyScalar(speed), t: 0 };
    g.ui?.updateHUD(g);
  }

  updateBomber(dt) {
    const g = this.game;
    const B = this.bomber;
    if (!B) return;
    B.t += dt;
    B.mesh.position.addScaledVector(B.vel, dt);
    if (B.t > 3) { g.scene.remove(B.mesh); this.bomber = null; }
  }

  update(dt) {
    const g = this.game;
    this.updateBomber(dt);
    if (!this.drops.length) return;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.t -= dt;
      if (d.t > 0) continue;
      this.drops.splice(i, 1);
      const type = PROJECTILES.find(p => p.id === 'airstrike');
      const o = d.at.clone().add(new THREE.Vector3(0, 14, 0));
      const p = g.spawnProjectile({ ...type, id: 'bomb' }, o, new THREE.Vector3(0, -14, 0), 1, { noSpin: true, aerial: true });
      // Swap the round bomb for the finned aerial model.
      g.scene.remove(p.mesh);
      p.mesh = g.projModels.airstrike.clone();
      p.mesh.scale.setScalar(p.r);
      p.mesh.position.copy(o);
      g.scene.add(p.mesh);
    }
  }
}
