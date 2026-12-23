// The fall: once the tower gives way, every loose floor becomes a real rigid body.

let RAPIER = null, loading = null;

// The physics engine is the biggest file in the game, so it arrives while the menu is on screen.
export function loadPhysics() {
  loading ??= import('@dimforge/rapier3d-compat').then(async m => {
    const engine = m.default || m;
    await engine.init();
    RAPIER = engine; // only now: a tower can fall while it is still starting
    return RAPIER;
  });
  return loading;
}

export class Debris {
  constructor() { this.items = []; }

  get ready() { return !!RAPIER; }

  world() {
    if (!this.w && RAPIER) {
      this.w = new RAPIER.World({ x: 0, y: -14, z: 0 });
      this.w.timestep = 1 / 60;
      this.queue = new RAPIER.EventQueue(true);
      this.byHandle = new Map();
      this.solid = [];
      this.acc = 0;
    }
    return this.w;
  }

  // Standing floors that loose ones can hit.
  setSolid(blocks, width, groundY) {
    const w = this.world();
    if (!w) return;
    for (const c of this.solid) w.removeRigidBody(c);
    this.solid = [];
    const add = (x, y, a, hx, hy, hz) => {
      const b = w.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, 0).setRotation({ x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) }));
      w.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.7), b);
      this.solid.push(b);
    };
    for (const k of blocks) add(k.x - Math.sin(k.a) * k.h / 2, k.y + Math.cos(k.a) * k.h / 2, k.a, width / 2, k.h / 2, width / 2);
    if (groundY !== null) add(0, groundY - 0.55, 0, 60, 0.5, 60);
  }

  // A floor lets go. vx, vy and spin carry over how it was moving.
  add(block, width, { vx = 0, vy = 0, vz = 0, spin = 0, twist = 0 } = {}) {
    const item = { mat: block.mat, h: block.h, tint: block.tint ?? 0.5, x: block.x, y: block.y, z: 0, q: { x: 0, y: 0, z: Math.sin(block.a / 2), w: Math.cos(block.a / 2) }, age: 0, vx, vy, vz, hits: 0 };
    item.x -= Math.sin(block.a) * block.h / 2;
    item.y += Math.cos(block.a) * block.h / 2;
    const w = this.world();
    if (w) {
      const body = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(item.x, item.y, 0).setRotation(item.q).setLinvel(vx, vy, vz).setAngvel({ x: twist, y: twist * 0.6, z: spin }).setCcdEnabled(false));
      const col = w.createCollider(RAPIER.ColliderDesc.cuboid(width / 2, block.h / 2, width / 2).setDensity(1).setFriction(0.55).setRestitution(0.12).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), body);
      item.body = body;
      this.byHandle.set(col.handle, item);
    }
    this.items.push(item);
    return item;
  }

  // onHit(item, speed) fires on hard knocks. Steps at a fixed rate whatever the slow motion.
  update(dt, floorY, onHit) {
    if (!this.items.length) return;
    this.acc = Math.min((this.acc || 0) + dt, 0.1);
    while (this.acc >= 1 / 60) {
      this.acc -= 1 / 60;
      if (this.w) {
        this.w.step(this.queue);
        this.queue.drainCollisionEvents((a, b, started) => {
          if (!started) return;
          for (const h of [a, b]) {
            const it = this.byHandle.get(h);
            if (!it?.body) continue;
            const v = it.body.linvel(), s = Math.hypot(v.x, v.y, v.z);
            if (s > 2.2 && it.age > 0.08) { it.hits++; onHit(it, s); }
          }
        });
      }
      for (const it of this.items) {
        it.age += 1 / 60;
        it.px = it.x; it.py = it.y; it.pz = it.z; it.pq = it.q;
        if (it.body) {
          const t = it.body.translation(), v = it.body.linvel();
          it.x = t.x; it.y = t.y; it.z = t.z; it.q = it.body.rotation(); it.vx = v.x; it.vy = v.y;
        } else { it.vy -= 14 / 60; it.x += it.vx / 60; it.y += it.vy / 60; }
      }
    }
    for (const it of this.items) if (it.y < floorY) this.remove(it);
    this.items = this.items.filter(i => !i.gone);
  }

  remove(it) {
    if (it.gone) return;
    it.gone = true;
    if (it.body) {
      for (let i = 0; i < it.body.numColliders(); i++) this.byHandle.delete(it.body.collider(i).handle);
      this.w.removeRigidBody(it.body);
      it.body = null;
    }
  }

  // Free the engine's memory between runs.
  clear() {
    this.items = [];
    if (this.w) { this.queue.free(); this.w.free(); this.w = null; }
  }
}

