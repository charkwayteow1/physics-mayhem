// Flocks of birds circling the islands. Explosions nearby send them scattering.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const N = 28;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _qw = new THREE.Quaternion();
const _qf = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _e = new THREE.Euler();
const _z = new THREE.Vector3(0, 0, 1);

function wingGeometry(side) {
  // A gull wing: long and narrow, raised at the elbow and drooping toward a swept, black tip.
  const SEG = 7;
  const pos = [], col = [];
  const edge = sp => {
    const y = sp < 0.45 ? sp / 0.45 * 0.05 : 0.05 - (sp - 0.45) / 0.55 * 0.085;
    const lead = 0.07 - 0.12 * sp * sp;
    const chord = 0.17 * (1 - 0.72 * Math.pow(sp, 1.4)) + 0.015;
    return [side * sp * 0.64, y, lead, lead - chord];
  };
  const shade = sp => sp > 0.82 ? [0.07, 0.07, 0.08] : sp > 0.7 ? [0.4, 0.41, 0.44] : [0.74 - sp * 0.15, 0.76 - sp * 0.15, 0.8 - sp * 0.14];
  for (let k = 0; k < SEG; k++) {
    const a = k / SEG, b = (k + 1) / SEG;
    const [xa, ya, la, ta] = edge(a), [xb, yb, lb, tb] = edge(b);
    const ca = shade(a), cb = shade(b);
    pos.push(xa, ya, la, xb, yb, lb, xa, ya, ta, xb, yb, lb, xb, yb, tb, xa, ya, ta);
    col.push(...ca, ...cb, ...ca, ...cb, ...cb, ...ca);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function bodyGeometry() {
  // Spindle-shaped body with a short tail fan and a pale head.
  const body = new THREE.SphereGeometry(0.055, 10, 7);
  body.scale(1, 0.9, 3.4);
  const tail = new THREE.BufferGeometry();
  tail.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.01, -0.12, -0.05, 0.01, -0.24, 0.05, 0.01, -0.24], 3));
  tail.computeVertexNormals();
  const b2 = body.toNonIndexed();
  b2.deleteAttribute('uv');
  const out = mergeGeometries([b2, tail]);
  const n = out.attributes.position.count;
  out.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n * 3).fill(0.93), 3));
  return out;
}

export class Birds {
  constructor(scene) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    const body = bodyGeometry();
    this.mat = mat;
    this.flapMul = 1;
    this.body = new THREE.InstancedMesh(body, mat, N);
    this.wl = new THREE.InstancedMesh(wingGeometry(-1), mat, N);
    this.wr = new THREE.InstancedMesh(wingGeometry(1), mat, N);
    for (const m of [this.body, this.wl, this.wr]) {
      m.frustumCulled = false;
      m.castShadow = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(m);
    }
    this.birds = [];
    this.reset(30, 12);
  }

  reset(radius, height) {
    this.birds.length = 0;
    const flocks = 3;
    for (let i = 0; i < N; i++) {
      const f = i % flocks;
      this.birds.push({
        flock: f,
        ang: f * 2.1 + Math.random() * 0.5,
        r: radius * (0.9 + f * 0.25) + Math.random() * 3,
        y: height + f * 4 + Math.random() * 3,
        speed: (0.1 + Math.random() * 0.03) * (f % 2 ? 1 : -1),
        phase: Math.random() * Math.PI * 2,
        flap: 7 + Math.random() * 3,
        bob: Math.random() * Math.PI * 2,
        panic: 0,
        vel: new THREE.Vector3(),
        pos: new THREE.Vector3(),
        free: false,
        rest: 0,
      });
    }
    this.radius = radius;
    this.height = height;
  }

  // Scare birds within range of a blast.
  // Moonlit skies get bats instead of gulls: dark, small and twitchy.
  setNight(night) {
    this.mat.color.set(night ? 0x17130f : 0xffffff);
    this.flapMul = night ? 2.2 : 1;
    const k = night ? 0.7 : 1;
    _s.set(k, k, k);
  }

  scare(pos, range = 30) {
    for (const b of this.birds) {
      const d = b.pos.distanceTo(pos);
      if (d < range) {
        b.panic = 1;
        b.free = true;
        const away = b.pos.clone().sub(pos).setY(0).normalize();
        b.vel.copy(away.multiplyScalar(9 + Math.random() * 5)).setY(4 + Math.random() * 4);
        b.rest = 6 + Math.random() * 4;
      }
    }
  }

  update(dt, t) {
    for (let i = 0; i < N; i++) {
      const b = this.birds[i];
      let dir;
      if (b.free) {
        // fleeing: fly out, climb, then curve back to the circling pattern
        b.rest -= dt;
        b.vel.y -= dt * 1.5;
        b.vel.multiplyScalar(1 - dt * 0.25);
        b.pos.addScaledVector(b.vel, dt);
        dir = _p.copy(b.vel).normalize();
        if (b.rest <= 0) {
          b.free = false;
          b.ang = Math.atan2(b.pos.z, b.pos.x);
          b.r = Math.hypot(b.pos.x, b.pos.z);
        }
      } else {
        const targetR = this.radius * (0.9 + b.flock * 0.25);
        b.r += (targetR - b.r) * dt * 0.2;
        b.ang += b.speed * dt * (1 + b.panic * 2);
        const prev = b.pos.clone();
        b.pos.set(Math.cos(b.ang) * b.r, b.y + Math.sin(t * 0.7 + b.bob) * 0.8, Math.sin(b.ang) * b.r);
        if (b.pos.distanceToSquared(prev) > 25) prev.copy(b.pos);
        dir = _p.copy(b.pos).sub(prev);
        if (dir.lengthSq() < 1e-8) dir.set(-Math.sin(b.ang) * Math.sign(b.speed), 0, Math.cos(b.ang) * Math.sign(b.speed));
        dir.normalize();
      }
      b.panic = Math.max(0, b.panic - dt * 0.15);
      // orientation: face along the flight direction with a bank into the turn
      _q.setFromUnitVectors(_z, dir);
      const bank = b.free ? 0 : -Math.sign(b.speed) * 0.35;
      _qw.setFromAxisAngle(_z, bank);
      _q.multiply(_qw);
      // glide part of the time, flap faster in a panic
      const flapRate = b.flap * this.flapMul * (1 + b.panic * 0.8);
      const gliding = !b.free && b.panic < 0.1 && this.flapMul === 1 && Math.sin(t * 0.4 + b.phase) > 0.3;
      const flap = gliding ? 0.12 : Math.sin(t * flapRate + b.phase) * 0.7;
      _m.compose(b.pos, _q, _s);
      this.body.setMatrixAt(i, _m);
      _qw.copy(_q).multiply(_qf.setFromEuler(_e.set(0, 0, -flap)));
      _m.compose(b.pos, _qw, _s);
      this.wr.setMatrixAt(i, _m);
      _qw.copy(_q).multiply(_qf.setFromEuler(_e.set(0, 0, flap)));
      _m.compose(b.pos, _qw, _s);
      this.wl.setMatrixAt(i, _m);
    }
    this.body.instanceMatrix.needsUpdate = true;
    this.wl.instanceMatrix.needsUpdate = true;
    this.wr.instanceMatrix.needsUpdate = true;
  }
}
