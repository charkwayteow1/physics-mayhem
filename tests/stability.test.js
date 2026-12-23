// Every generated level must stand still until the player fires: nothing may fall off or
// slump before the first shot. Runs the real colliders from blocks.js in Rapier.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { generateLevel } from '../src/level.js';
import { MATERIALS } from '../src/data.js';
import { colliderFor } from '../src/blocks.js';

await RAPIER.init();
const Y = new Vector3(0, 1, 0);

function settle(L) {
  const world = new RAPIER.World({ x: 0, y: L.modifier === 'moon' ? -5.6 : -14, z: 0 });
  world.timestep = 1 / 60;
  for (const is of L.islands) {
    const ib = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(is.x, -1, is.z));
    world.createCollider(RAPIER.ColliderDesc.cylinder(1, is.r).setFriction(0.9), ib);
  }
  const q = new Quaternion(), q2 = new Quaternion();
  const bodies = L.blocks.map(s => {
    q.setFromAxisAngle(Y, s.rot);
    if (s.q) q.multiply(q2.set(...s.q));
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(s.x, s.y, s.z).setRotation(q).setLinearDamping(0.05).setAngularDamping(0.15));
    const m = MATERIALS[s.mat];
    world.createCollider(colliderFor(s.shape, s.sx, s.sy, s.sz).setDensity(m.density).setFriction(m.friction).setRestitution(m.restitution), body);
    return [body, s];
  });
  for (let i = 0; i < 300; i++) world.step();
  let fell = 0, moved = 0;
  for (const [b, s] of bodies) {
    const t = b.translation();
    if (t.y < -2.2) fell++;
    if (Math.hypot(t.x - s.x, t.y - s.y, t.z - s.z) > 0.3) moved++;
  }
  world.free();
  return { fell, moved };
}

test('levels 1-80 stand still for 5 seconds before the first shot', () => {
  const unstable = [];
  for (let n = 1; n <= 80; n++) {
    const { fell, moved } = settle(generateLevel(n));
    if (fell || moved > 3) unstable.push(`level ${n}: ${fell} fell, ${moved} moved`);
  }
  assert.deepEqual(unstable, []);
});

test('water towers, obelisks, clock towers and barrel stacks stand still', () => {
  const unstable = [];
  for (const only of ['watertower', 'obelisk', 'clocktower', 'barrels']) {
    for (let seed = 1; seed <= 12; seed++) {
      const { fell, moved } = settle(generateLevel(30, { seed: `${only}-${seed}`, only }));
      if (fell || moved > 1) unstable.push(`${only} #${seed}: ${fell} fell, ${moved} moved`);
    }
  }
  assert.deepEqual(unstable, []);
});
