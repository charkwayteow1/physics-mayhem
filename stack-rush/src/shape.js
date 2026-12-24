// Builds detailed models out of simple parts, merged into one geometry per material so that a
// whole floor costs one or two draw calls.
import * as THREE from 'three';

const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
const col = new THREE.Color();

export class Shape {
  constructor(uvScale = 1) {
    this.pos = []; this.nor = []; this.uv = []; this.col = []; this.lit = [];
    this.uvScale = uvScale;
  }

  // Adds a geometry. Texture coordinates come from the position, so materials line up across parts.
  add(geo, { at = [0, 0, 0], rot = [0, 0, 0], color = 0xffffff, lit = 0, uvScale = this.uvScale, uvAt = [0, 0], shade = null } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position, nn = g.attributes.normal;
    m4.compose(v.set(...at), q.setFromEuler(e.set(...rot)), n.set(1, 1, 1));
    const rotOnly = new THREE.Matrix3().setFromMatrix4(m4);
    col.set(color);
    for (let i = 0; i < p.count; i++) {
      n.fromBufferAttribute(nn, i).applyMatrix3(rotOnly).normalize();
      v.fromBufferAttribute(p, i);
      const k = shade ? shade(v) : 1;
      v.applyMatrix4(m4);
      this.pos.push(v.x, v.y, v.z);
      this.nor.push(n.x, n.y, n.z);
      this.col.push(col.r * k, col.g * k, col.b * k);
      this.lit.push(lit);
      const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
      const [s, t] = ay > ax && ay > az ? [v.x, v.z] : ax > az ? [v.z, v.y] : [v.x, v.y];
      this.uv.push(uvAt[0] + s / uvScale, uvAt[1] + t / uvScale);
    }
    return this;
  }

  box(w, h, d, x, y, z, opts = {}) {
    return this.add(new THREE.BoxGeometry(w, h, d), { ...opts, at: [x, y, z] });
  }

  // The same part on all four sides of the floor. `make(add)` draws the front (facing +z).
  sides(half, make) {
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a);
      make((w, h, d, x, y, z, opts = {}) => {
        const zz = half + z;
        const r = opts.rot || [0, 0, 0];
        // Turning about the vertical axis happens after the part's own tilt.
        const g = new THREE.BoxGeometry(w, h, d);
        if (r[0] || r[1] || r[2]) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...r)));
        this.add(g, { ...opts, at: [x * c + zz * s, y, -x * s + zz * c], rot: [0, a, 0] });
      }, k);
    }
    return this;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('lit', new THREE.Float32BufferAttribute(this.lit, 1));
    return g;
  }
}
