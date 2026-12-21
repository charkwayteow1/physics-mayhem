import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { mesaGeometry } from '../src/environment.js';

// The island cliffs are drawn single-sided: if their triangles faced inward, players would
// look straight through the near wall into the hollow island.
test('island cliff faces point outward', () => {
  for (const [R, seed] of [[2.2, 1], [5, 3], [9, 12]]) {
    const g = mesaGeometry(R, seed);
    const p = g.attributes.position, idx = g.index.array;
    const v = i => new Vector3().fromBufferAttribute(p, i);
    let inward = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const a = v(idx[t]), b = v(idx[t + 1]), c = v(idx[t + 2]);
      const n = b.clone().sub(a).cross(c.clone().sub(a));
      const out = a.add(b).add(c).divideScalar(3).setY(0);
      if (n.lengthSq() > 1e-12 && out.lengthSq() > 1e-6 && n.dot(out) < 0) inward++;
    }
    assert.equal(inward, 0, `R=${R}: ${inward} cliff triangles face inward`);
  }
});
