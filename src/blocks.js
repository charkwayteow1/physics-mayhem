// Block meshes and colliders: geometry per material/shape/size (cached), texture scales and
// UV mapping, and the matching Rapier collider shapes.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { boxUV } from './fracture.js';
import { WEDGE_K } from './level.js';

// World units per texture repeat, per material.
export const TEX_SCALE = { wood: 1.6, stone: 2.2, metal: 2.2, glass: 2, ice: 2, tnt: 1, gold: 1, tile: 1.4 };
// Materials whose texture is a label/stencil that should cover each face exactly once.
export const FACE_UV = { tnt: true, gold: true };

// Corners of a ring-segment block: outer face (+z) full width, inner face narrower.
function wedgePoints(sx, sy, sz) {
  const pts = [];
  for (const y of [-sy / 2, sy / 2]) {
    pts.push([-sx / 2, y, sz / 2], [sx / 2, y, sz / 2], [-sx / 2 * WEDGE_K, y, -sz / 2], [sx / 2 * WEDGE_K, y, -sz / 2]);
  }
  return pts;
}

// Planar UVs chosen per face by its dominant normal axis, like a box mapping. With `size`,
// each face is stretched to cover the texture once (labels, stencils).
function planarUV(g, scale, size = null) {
  const p = g.attributes.position, n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [u, v, su, sv] = ay > ax && ay > az ? [p.getX(i), p.getZ(i), 'x', 'z'] : ax > az ? [p.getZ(i), p.getY(i), 'z', 'y'] : [p.getX(i), p.getY(i), 'x', 'y'];
    uv[i * 2] = u / (size ? size[su] : scale) + 0.5;
    uv[i * 2 + 1] = v / (size ? size[sv] : scale) + 0.5;
  }
  return new THREE.BufferAttribute(uv, 2);
}

export function blockGeometry(cache, mat, sx, sy, sz, shape = 'box', uvOff = null) {
  const key = `${mat}|${shape}|${sx.toFixed(3)}|${sy.toFixed(3)}|${sz.toFixed(3)}` + (uvOff ? `|${uvOff.x.toFixed(2)},${uvOff.y.toFixed(2)},${uvOff.z.toFixed(2)}` : '');
  let g = cache.get(key);
  if (!g) {
    const scale = TEX_SCALE[mat];
    if (shape === 'cyl') {
      const r = sx / 2;
      g = new THREE.CylinderGeometry(r, r, sy, 28, 1);
      // wrap texture with grain running up the column
      const uv = g.attributes.uv, p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < uv.count; i++) {
        if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, p.getX(i) / scale + 0.5, p.getZ(i) / scale);
        else uv.setXY(i, (p.getY(i) + sy / 2) / scale, uv.getX(i) * (Math.PI * sx) / scale);
      }
    } else if (shape === 'wedge') {
      g = new ConvexGeometry(wedgePoints(sx, sy, sz).map(([x, y, z]) => new THREE.Vector3(x, y, z)));
      g.setAttribute('uv', planarUV(g, scale));
    } else if (shape === 'roof') {
      const pts = [
        new THREE.Vector3(-sx / 2, -sy / 2, -sz / 2), new THREE.Vector3(sx / 2, -sy / 2, -sz / 2),
        new THREE.Vector3(-sx / 2, -sy / 2, sz / 2), new THREE.Vector3(sx / 2, -sy / 2, sz / 2),
        new THREE.Vector3(0, sy / 2, 0),
      ];
      g = new ConvexGeometry(pts);
      // tiles run down the slopes
      const uv = new Float32Array(g.attributes.position.count * 2);
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        const ax = Math.abs(n.getX(i)) > Math.abs(n.getZ(i));
        uv[i * 2] = (ax ? p.getZ(i) : p.getX(i)) / scale;
        uv[i * 2 + 1] = -p.getY(i) * 1.4 / scale;
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    } else if (mat === 'gold') {
      // Cast ingot: the top face is slightly smaller than the base, like a poured bar.
      const ix = sx * 0.07, iz = sz * 0.07;
      const pts = [];
      for (const y of [-sy / 2, sy / 2]) for (const x of [-1, 1]) for (const z of [-1, 1]) {
        pts.push(new THREE.Vector3(x * (sx / 2 - (y > 0 ? ix : 0)), y, z * (sz / 2 - (y > 0 ? iz : 0))));
      }
      g = new ConvexGeometry(pts);
      g.setAttribute('uv', planarUV(g, scale, { x: sx, y: sy, z: sz }));
    } else {
      const r = Math.min(0.035, Math.min(sx, sy, sz) * 0.12);
      g = new RoundedBoxGeometry(sx, sy, sz, 2, r);
      boxUV(g, new THREE.Vector3(sx, sy, sz), scale, uvOff, !!FACE_UV[mat]);
    }
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    cache.set(key, g);
  }
  return [key, g];
}

export function colliderFor(shape, sx, sy, sz) {
  if (shape === 'cyl') return RAPIER.ColliderDesc.cylinder(sy / 2, sx / 2);
  if (shape === 'wedge') return RAPIER.ColliderDesc.convexHull(new Float32Array(wedgePoints(sx, sy, sz).flat()));
  if (shape === 'roof') {
    return RAPIER.ColliderDesc.convexHull(new Float32Array([
      -sx / 2, -sy / 2, -sz / 2, sx / 2, -sy / 2, -sz / 2, -sx / 2, -sy / 2, sz / 2, sx / 2, -sy / 2, sz / 2, 0, sy / 2, 0,
    ]));
  }
  return RAPIER.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2);
}
