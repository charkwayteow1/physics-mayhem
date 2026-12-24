import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Floors } from '../src/floors.js';

// Two faces of different colour in the same place take turns showing as the camera moves: the roof flickers.
test('no floor has two roof surfaces at the same height', () => {
  const { kinds } = new Floors(new THREE.Scene(), new Proxy({}, { get: () => ({}) }));
  const down = new THREE.Vector3(0, -1, 0), ray = new THREE.Raycaster();
  for (const [kind, { solid }] of Object.entries(kinds)) {
    const mesh = new THREE.Mesh(solid.geometry, new THREE.MeshBasicMaterial()), colour = solid.geometry.attributes.color;
    let shared = 0;
    for (let x = -1.13; x < 1.2; x += 0.171) for (let z = -1.13; z < 1.2; z += 0.171) {
      ray.set(new THREE.Vector3(x, 10, z), down);
      const [top, next] = ray.intersectObject(mesh);
      if (next && next.distance - top.distance < 0.004 && Math.abs(colour.getX(top.face.a) - colour.getX(next.face.a)) > 0.02) shared++;
    }
    assert.ok(shared < 3, `${kind}: ${shared} spots`); // leaves may cross at a point
  }
});
