import { WEDGE_K } from './level.js';
// Voronoi fracture of boxes into convex shards, plus box-projected UV helpers.
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';

const EPS = 1e-6;

function intersect3(p1, p2, p3) {
  // Solve n1·x = d1, n2·x = d2, n3·x = d3
  const [a, b, c] = [p1.n, p2.n, p3.n];
  const det = a.x * (b.y * c.z - b.z * c.y) - a.y * (b.x * c.z - b.z * c.x) + a.z * (b.x * c.y - b.y * c.x);
  if (Math.abs(det) < 1e-9) return null;
  // Cramer's rule via cross products
  const bc = new THREE.Vector3().crossVectors(b, c);
  const ca = new THREE.Vector3().crossVectors(c, a);
  const ab = new THREE.Vector3().crossVectors(a, b);
  return bc.multiplyScalar(p1.d).add(ca.multiplyScalar(p2.d)).add(ab.multiplyScalar(p3.d)).divideScalar(det);
}

/**
 * Split an axis-aligned box (half extents h) into convex Voronoi cells.
 * `stretch` scales space before the Voronoi step, producing elongated splinters along an axis.
 * Returns [{ points: Vector3[] (box-local), centroid: Vector3 }]
 */
export function voronoiBox(h, seeds, stretch = new THREE.Vector3(1, 1, 1), extraPlanes = []) {
  const hs = new THREE.Vector3(h.x * stretch.x, h.y * stretch.y, h.z * stretch.z);
  const S = seeds.map(s => new THREE.Vector3(s.x * stretch.x, s.y * stretch.y, s.z * stretch.z));
  const boxPlanes = [
    { n: new THREE.Vector3(1, 0, 0), d: hs.x }, { n: new THREE.Vector3(-1, 0, 0), d: hs.x },
    { n: new THREE.Vector3(0, 1, 0), d: hs.y }, { n: new THREE.Vector3(0, -1, 0), d: hs.y },
    { n: new THREE.Vector3(0, 0, 1), d: hs.z }, { n: new THREE.Vector3(0, 0, -1), d: hs.z },
  ];
  // Shape planes (cylinder sides, roof slopes) mapped into stretched space
  for (const p of extraPlanes) {
    const n = new THREE.Vector3(p.n.x / stretch.x, p.n.y / stretch.y, p.n.z / stretch.z);
    const len = n.length();
    boxPlanes.push({ n: n.divideScalar(len), d: p.d / len });
  }
  const cells = [];
  for (let i = 0; i < S.length; i++) {
    const planes = boxPlanes.slice();
    for (let j = 0; j < S.length; j++) {
      if (i === j) continue;
      const n = new THREE.Vector3().subVectors(S[j], S[i]);
      const len = n.length();
      if (len < 1e-4) continue;
      n.divideScalar(len);
      const mid = new THREE.Vector3().addVectors(S[i], S[j]).multiplyScalar(0.5);
      planes.push({ n, d: n.dot(mid) });
    }
    const pts = [];
    const P = planes.length;
    for (let a = 0; a < P; a++) {
      for (let b = a + 1; b < P; b++) {
        for (let c = b + 1; c < P; c++) {
          const p = intersect3(planes[a], planes[b], planes[c]);
          if (!p) continue;
          let inside = true;
          for (let k = 0; k < P; k++) {
            if (planes[k].n.dot(p) > planes[k].d + 1e-5) { inside = false; break; }
          }
          if (!inside) continue;
          if (pts.some(q => q.distanceToSquared(p) < EPS)) continue;
          pts.push(p);
        }
      }
    }
    if (pts.length < 4) continue;
    // Back to unstretched space
    for (const p of pts) { p.x /= stretch.x; p.y /= stretch.y; p.z /= stretch.z; }
    const centroid = new THREE.Vector3();
    for (const p of pts) centroid.add(p);
    centroid.divideScalar(pts.length);
    // Skip slivers
    const ext = new THREE.Box3().setFromPoints(pts).getSize(new THREE.Vector3());
    if (Math.min(ext.x, ext.y, ext.z) < 0.02) continue;
    cells.push({ points: pts, centroid });
  }
  return cells;
}

/** Bounding planes (n·x <= d) for non-box shapes, in block-local space. */
export function shapePlanes(shape, size) {
  const planes = [];
  if (shape === 'cyl') {
    const r = size.x / 2;
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      planes.push({ n: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), d: r });
    }
  } else if (shape === 'wedge') {
    // ring segment: the two sides lean in toward the inner (-z) face
    const hx = size.x / 2, hz = size.z / 2, ix = hx * WEDGE_K;
    for (const s of [1, -1]) {
      const n = new THREE.Vector3(s * 2 * hz, 0, -(hx - ix)).normalize();
      planes.push({ n, d: n.x * s * hx + n.z * hz });
    }
  } else if (shape === 'roof') {
    const hx = size.x / 2, hy = size.y / 2, hz = size.z / 2;
    for (const [ax, s] of [['x', 1], ['x', -1], ['z', 1], ['z', -1]]) {
      const half = ax === 'x' ? hx : hz;
      const n = new THREE.Vector3(ax === 'x' ? s * size.y : 0, half, ax === 'z' ? s * size.y : 0).normalize();
      planes.push({ n, d: n.y * hy });
    }
  }
  return planes;
}

const inside = (p, planes) => planes.every(q => q.n.dot(p) <= q.d - 1e-3);

/** Seeds: half clustered around the impact point (block-local), the rest uniform, all inside the shape. */
export function fractureSeeds(h, count, impact, planes = []) {
  const seeds = [];
  for (let i = 0, guard = 0; i < count && guard < count * 30; guard++) {
    let p;
    if (impact && i < count * 0.55) {
      const spread = Math.max(h.x, h.y, h.z) * 0.5;
      p = new THREE.Vector3(
        impact.x + (Math.random() - 0.5) * spread,
        impact.y + (Math.random() - 0.5) * spread,
        impact.z + (Math.random() - 0.5) * spread,
      );
    } else {
      p = new THREE.Vector3((Math.random() * 2 - 1) * h.x, (Math.random() * 2 - 1) * h.y, (Math.random() * 2 - 1) * h.z);
    }
    p.x = THREE.MathUtils.clamp(p.x, -h.x * 0.98, h.x * 0.98);
    p.y = THREE.MathUtils.clamp(p.y, -h.y * 0.98, h.y * 0.98);
    p.z = THREE.MathUtils.clamp(p.z, -h.z * 0.98, h.z * 0.98);
    if (!inside(p, planes)) continue;
    seeds.push(p);
    i++;
  }
  return seeds;
}

/**
 * Assign box-projected UVs. `offset` shifts positions into the parent block frame
 * so fragments keep the parent's texture placement. `scale` is world metres per texture tile.
 * `size` (parent dimensions) picks the u axis along the longest in-plane side (wood grain).
 */
export function boxUV(geo, size, scale, offset = null, faceMode = false) {
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  const dims = [size.x, size.y, size.z];
  for (let i = 0; i < pos.count; i++) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    if (offset) { p[0] += offset.x; p[1] += offset.y; p[2] += offset.z; }
    const n = [Math.abs(nrm.getX(i)), Math.abs(nrm.getY(i)), Math.abs(nrm.getZ(i))];
    const ax = n[0] > n[1] && n[0] > n[2] ? 0 : n[1] > n[2] ? 1 : 2;
    let a = (ax + 1) % 3, b = (ax + 2) % 3;
    if (dims[b] > dims[a]) [a, b] = [b, a];
    if (faceMode) {
      // Labels (TNT, gold stamps): keep text upright on side faces and never mirrored.
      if (ax !== 1) { b = 1; a = ax === 0 ? 2 : 0; }
      const sn = [nrm.getX(i), nrm.getY(i), nrm.getZ(i)][ax] >= 0 ? 1 : -1;
      const flip = (b === (a + 1) % 3 ? 1 : -1) * sn < 0;
      uv[i * 2] = (flip ? -p[a] : p[a]) / dims[a] + 0.5;
      uv[i * 2 + 1] = p[b] / dims[b] + 0.5;
    } else {
      uv[i * 2] = p[a] / scale + 0.37 * ax;
      uv[i * 2 + 1] = p[b] / scale + 0.61 * ax;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

export function shardGeometry(points, centroid, parentSize, scale, faceMode, innerColor = null, planes = []) {
  const local = points.map(p => p.clone().sub(centroid));
  const geo = new ConvexGeometry(local);
  boxUV(geo, parentSize, scale, centroid, faceMode);
  // Freshly broken (interior) faces get a lighter tint, like raw wood or stone.
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const h = [parentSize.x / 2, parentSize.y / 2, parentSize.z / 2];
  const c = [centroid.x, centroid.y, centroid.z];
  const onFace = (i, ax, sign) => Math.abs((pos.getComponent(i, ax) + c[ax]) - sign * h[ax]) < 1e-3;
  const v = new THREE.Vector3();
  const onPlane = (i, q) => Math.abs(q.n.dot(v.set(pos.getX(i) + c[0], pos.getY(i) + c[1], pos.getZ(i) + c[2])) - q.d) < 2e-3;
  for (let i = 0; i < pos.count; i += 3) {
    let exterior = planes.some(q => onPlane(i, q) && onPlane(i + 1, q) && onPlane(i + 2, q));
    for (let ax = 0; ax < 3 && !exterior; ax++) {
      for (const sgn of [1, -1]) {
        if (onFace(i, ax, sgn) && onFace(i + 1, ax, sgn) && onFace(i + 2, ax, sgn)) { exterior = true; break; }
      }
    }
    const k = exterior || !innerColor ? [1, 1, 1] : innerColor;
    for (let j = 0; j < 3; j++) {
      col[(i + j) * 3] = k[0];
      col[(i + j) * 3 + 1] = k[1];
      col[(i + j) * 3 + 2] = k[2];
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
