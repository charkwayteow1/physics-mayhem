// Flocks of birds circling the islands. Explosions nearby send them scattering.
import * as THREE from 'three';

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
  // A swept wing with a slight droop, pivoting at the body.
  const g = new THREE.BufferGeometry();
  const s = side;
  const v = [
    0, 0, 0.08, s * 0.42, 0.02, -0.02, 0, 0, -0.1,
    s * 0.42, 0.02, -0.02, s * 0.6, -0.03, -0.16, 0, 0, -0.1,
  ];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  // Gull colouring: pale grey wing with a black tip.
  const root = [0.78, 0.8, 0.83], mid = [0.62, 0.64, 0.68], tip = [0.08, 0.08, 0.09];
  g.setAttribute('color', new THREE.Float32BufferAttribute([...root, ...mid, ...root, ...mid, ...tip, ...root], 3));
  g.computeVertexNormals();
  return g;
}

export class Birds {
  constructor(scene) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    const body = new THREE.ConeGeometry(0.06, 0.38, 5);
    body.rotateX(Math.PI / 2);
    body.setAttribute('color', new THREE.Float32BufferAttribute(new Array(body.attributes.position.count * 3).fill(0.93), 3));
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
      const flapRate = b.flap * (1 + b.panic * 0.8);
      const gliding = !b.free && b.panic < 0.1 && Math.sin(t * 0.4 + b.phase) > 0.3;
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
