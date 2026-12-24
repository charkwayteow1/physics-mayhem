// The nine floor models, drawn as instances: at most two draw calls per kind of floor.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { MATERIALS, UNIT, WIDTH } from './materials.js';
import { rng } from './rng.js';

// Two faces in exactly the same place flicker, so cores and posts stop this far short of the slabs around them.
const INSET = 0.04;
const MORTAR = { uvScale: 500, uvAt: [0.387, 0.734] }; // a pale spot of the brick photo stretched over the whole part, for plain stone
const W = WIDTH, H = W / 2;

// A window: glass set back in its opening, with a frame, and a sill that catches the light.
function windowBay(add, glass, x, y, w, h, { frame = 0x2b2f33, depth = 0.1, bars = 1, lit = 0 } = {}) {
  glass(w, h, 0.02, x, y, -depth, { lit });
  const f = 0.03;
  add(w + f, f, 0.05, x, y + h / 2, -depth + 0.02, { color: frame });
  add(w + f, f, 0.05, x, y - h / 2, -depth + 0.02, { color: frame });
  for (let i = 0; i <= bars; i++) add(f, h, 0.05, x - w / 2 + (w * i) / bars, y, -depth + 0.02, { color: frame });
}

function grid(half, count, fn) {
  const step = (half * 2) / count;
  for (let i = 0; i < count; i++) fn(-half + step * (i + 0.5), step, i);
}

const BUILD = {
  concrete(s, g, h, r) {
    s.box(W - 0.26, h - INSET, W - 0.26, 0, h / 2, 0, { color: 0x8f8d88 });
    s.box(W, 0.13, W, 0, 0.065, 0);
    s.box(W, 0.11, W, 0, h - 0.055, 0);
    s.sides(H, (add, side) => {
      const glass = (...a) => g.push(side, ...a);
      add(0.2, h - INSET, 0.2, -H + 0.112, h / 2, -0.112, { color: 0xf2efe9 });
      grid(H - 0.2, 4, (x, step, i) => {
        add(0.09, h - 0.24, 0.17, x - step / 2, h / 2, -0.085);
        windowBay(add, glass, x, h / 2 + 0.02, step - 0.1, h - 0.3, { depth: 0.12, bars: 2, lit: r() < 0.4 ? 0.5 + r() * 0.5 : 0 });
        if (i % 2 === side % 2) {
          // Balcony: slab, thin rail and posts.
          add(step - 0.08, 0.05, 0.2, x, 0.14, 0.08);
          add(step - 0.08, 0.02, 0.02, x, 0.39, 0.17, { color: 0x3a3f44 });
          for (let k = 0; k < 7; k++) add(0.01, 0.24, 0.01, x - step / 2 + 0.07 + (k * (step - 0.14)) / 6, 0.28, 0.17, { color: 0x3a3f44 });
        }
      });
    });
  },
  timber(s, g, h, r) {
    s.box(W - 0.3, h - INSET, W - 0.3, 0, h / 2, 0, { color: 0x9a8a78 });
    s.box(W + 0.04, 0.1, W + 0.04, 0, 0.05, 0, { color: 0xd9c3a4 });
    s.box(W + 0.04, 0.12, W + 0.04, 0, h - 0.06, 0, { color: 0xf5e2c6 });
    s.sides(H, (add, side) => {
      const glass = (...a) => g.push(side, ...a);
      add(0.15, h - INSET, 0.15, -H + 0.075, h / 2, -0.075, { color: 0xffe9cb });
      for (const x of [-0.4, 0.4]) add(0.11, h - 0.2, 0.13, x, h / 2, -0.065, { color: 0xffe9cb });
      grid(H - 0.12, 3, (x, step, i) => {
        windowBay(add, glass, x, h / 2, step - 0.14, h - 0.24, { frame: 0x4a3526, depth: 0.13, bars: 2, lit: r() < 0.5 ? 0.6 + r() * 0.4 : 0 });
        if (i === 1) return;
        // Diagonal braces, as in a real timber frame.
        const len = Math.hypot(step - 0.16, h - 0.24), a = Math.atan2(h - 0.24, step - 0.16) * (i ? -1 : 1);
        add(len, 0.07, 0.07, x, h / 2, -0.06, { rot: [0, 0, a], color: 0xe8cfa9 });
      });
      for (let k = 0; k < 9; k++) add(0.05, 0.05, 0.12, -H + 0.2 + k * 0.25, h - 0.15, 0.03, { color: 0xc9a77c });
    });
  },
  brick(s, g, h, r) {
    s.box(W - 0.24, h - INSET, W - 0.24, 0, h / 2, 0, { color: 0x8d8d8d });
    s.box(W + 0.05, 0.07, W + 0.05, 0, h - 0.035, 0, { color: 0xe9dfd2, ...MORTAR });
    s.box(W + 0.02, 0.06, W + 0.02, 0, 0.03, 0, { color: 0xd8cbbb, ...MORTAR });
    s.sides(H, (add, side) => {
      const glass = (...a) => g.push(side, ...a);
      add(W, 0.2, 0.12, 0, 0.13, -0.06);
      add(W, 0.17, 0.12, 0, h - 0.14, -0.06);
      grid(H, 4, (x, step) => {
        add(0.26, h - 0.3, 0.12, x - step / 2, h / 2, -0.06);
        windowBay(add, glass, x, h / 2 - 0.01, step - 0.26, h - 0.4, { frame: 0xe8e4da, depth: 0.1, bars: 2, lit: r() < 0.45 ? 0.5 + r() * 0.5 : 0 });
        add(step - 0.2, 0.05, 0.08, x, 0.24, 0.02, { color: 0xeadfce, ...MORTAR }); // sill
        add(step - 0.22, 0.09, 0.03, x, h - 0.24, 0.005, { color: 0xffc9a8 }); // soldier course
      });
    });
  },
  glass(s, g, h, r) {
    s.box(W - 0.16, h - INSET, W - 0.16, 0, h / 2, 0, { color: 0x3c4247 });
    s.box(W - 0.02, 0.06, W - 0.02, 0, 0.03, 0, { color: 0xaeb6bb });
    s.box(W - 0.02, 0.06, W - 0.02, 0, h - 0.03, 0, { color: 0xaeb6bb });
    s.sides(H, (add, side) => {
      const glass = (...a) => g.push(side, ...a);
      grid(H - 0.03, 6, (x, step) => {
        glass(step - 0.025, h * 0.7 - 0.05, 0.03, x, h * 0.62, -0.045, { lit: r() < 0.35 ? 0.4 + r() * 0.6 : 0 });
        glass(step - 0.025, h * 0.25 - 0.03, 0.03, x, h * 0.15 + 0.02, -0.045, { color: 0x8fb0bd });
        add(0.022, h - 0.1, 0.09, x - step / 2, h / 2, 0.0, { color: 0xd5dbdf }); // fins
      });
      add(W - 0.06, 0.022, 0.05, 0, h * 0.27, -0.02, { color: 0xd5dbdf });
    });
  },
  steel(s, g, h, r) {
    const red = 0xc8553a;
    s.box(W - 0.4, h - INSET, W - 0.4, 0, h / 2, 0, { color: 0x55595c });
    s.box(W - 0.1, 0.07, W - 0.1, 0, 0.12, 0, { color: 0x9a9a98 });
    s.box(W - 0.1, 0.07, W - 0.1, 0, h - 0.12, 0, { color: 0x9a9a98 });
    s.sides(H, (add, side) => {
      const glass = (...a) => g.push(side, ...a);
      const beam = (w, hh, x, y, z, rot) => { // an I-beam seen from outside: two flanges and a web
        const t = 0.035, tall = hh > w;
        add(tall ? w : w, tall ? hh : hh, t, x, y, z, { rot, color: red });
        add(tall ? w * 0.35 : w, tall ? hh : hh * 0.35, 0.12, x, y, z - 0.07, { rot, color: 0x8d3a28 });
      };
      beam(W, 0.17, 0, 0.085, 0);
      beam(W, 0.17, 0, h - 0.085, 0);
      beam(0.18, h - INSET, -H + 0.09, h / 2, 0);
      beam(0.18, h - INSET, H - 0.09, h / 2, 0);
      beam(0.15, h - INSET, 0, h / 2, 0);
      const bw = H - 0.2, len = Math.hypot(bw, h - 0.34), a = Math.atan2(h - 0.34, bw);
      for (const sx of [-1, 1]) {
        add(len, 0.075, 0.04, sx * (H / 2), h / 2, -0.03, { rot: [0, 0, a], color: red });
        add(len, 0.075, 0.04, sx * (H / 2), h / 2, -0.06, { rot: [0, 0, -a], color: red });
        add(0.24, 0.24, 0.03, sx * (H / 2), h / 2, 0, { rot: [0, 0, Math.PI / 4], color: 0xa34530 }); // gusset plate
      }
      grid(H - 0.2, 4, (x, step) => glass(step - 0.03, h - 0.4, 0.03, x, h / 2, -0.19, { lit: r() < 0.5 ? 0.5 + r() * 0.5 : 0 }));
    });
  },
  damper(s, g, h) {
    s.box(W + 0.02, 0.13, W + 0.02, 0, 0.065, 0, { color: 0xd0d2d2 });
    s.box(W + 0.02, 0.13, W + 0.02, 0, h - 0.065, 0, { color: 0xd0d2d2 });
    for (const x of [-0.8, 0, 0.8]) for (const z of [-0.8, 0, 0.8]) {
      if (!x && !z) continue;
      const corner = x && z;
      for (let k = 0; k < 5; k++) { // laminated rubber: black layers between steel shims
        const y = 0.13 + ((h - 0.26) * (k + 0.5)) / 5;
        s.add(new THREE.CylinderGeometry(corner ? 0.27 : 0.17, corner ? 0.27 : 0.17, (h - 0.26) / 5 - 0.016, 20), { at: [x, y, z], color: corner ? 0x17181a : 0xe0a11d });
        s.add(new THREE.CylinderGeometry(corner ? 0.29 : 0.12, corner ? 0.29 : 0.12, 0.02, 20), { at: [x, y + (h - 0.26) / 10, z], color: 0xb9bcbd });
      }
    }
    s.sides(H, add => { for (let k = 0; k < 8; k++) add(0.1, 0.06, 0.02, -H + 0.2 + k * 0.286, h - 0.065, 0.015, { color: k % 2 ? 0x1c1d1f : 0xe9b22b }); });
  },
  ice(s, g, h, r) {
    // One carved block, faceted by moving its surface points a little.
    const make = (w, hh, seg, amp, color, y) => {
      const geo = new THREE.BoxGeometry(w, hh, w, seg, Math.max(2, Math.round(seg * hh / w)), seg).toNonIndexed();
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const key = Math.sin(p.getX(i) * 12.9 + p.getY(i) * 78.2 + p.getZ(i) * 37.7) * 43758.5;
        const k = (key - Math.floor(key)) * amp, top = Math.abs(p.getY(i)) > hh / 2 - 0.001;
        p.setX(i, p.getX(i) * (1 - k)); p.setZ(i, p.getZ(i) * (1 - k * 0.8));
        if (!top) p.setY(i, p.getY(i) * (1 - k * 0.5));
      }
      geo.computeVertexNormals();
      s.add(geo, { at: [0, y, 0], color, shade: q => 0.72 + 0.32 * (q.y / hh + 0.5) });
    };
    make(W, h - 0.12, 7, 0.07, 0xa9dcf2, h / 2 - 0.02);
    s.add(new THREE.BoxGeometry(W * 0.98, 0.1, W * 0.98, 6, 1, 6), { at: [0, h - 0.05, 0], color: 0xf6fbff });
    for (let k = 0; k < 4; k++) for (let i = 0; i < 9; i++) { // icicles under the snow cap
      const a = (k * Math.PI) / 2, x = -H + 0.15 + i * 0.26 + r() * 0.08, len = 0.12 + r() * 0.38, z = H - 0.04;
      s.add(new THREE.ConeGeometry(0.035 + r() * 0.03, len, 6), { at: [x * Math.cos(a) + z * Math.sin(a), h - 0.08 - len / 2, -x * Math.sin(a) + z * Math.cos(a)], rot: [Math.PI, 0, 0], color: 0xe3f5ff });
    }
  },
  garden(s, g, h, r) {
    s.box(W - 0.5, h - INSET, W - 0.5, 0, h / 2, 0, { color: 0x8a867e });
    s.box(W, 0.16, W, 0, 0.08, 0, { color: 0xf3f0ea });
    s.box(W, 0.08, W, 0, h - 0.04, 0, { color: 0xf3f0ea });
    const leaf = (x, y, z, size) => {
      const geo = new THREE.IcosahedronGeometry(size, 1), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const key = Math.sin(p.getX(i) * 912.9 + p.getY(i) * 378.2 + p.getZ(i) * 537.7) * 43758.5;
        const k = 0.75 + 0.5 * (key - Math.floor(key));
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
      }
      geo.computeVertexNormals();
      const greens = [0x4f7a35, 0x3f6a30, 0x6a8f3c, 0x2f5a2c];
      s.add(geo, { at: [x, y, z], color: greens[Math.floor(r() * 4)], shade: q => 0.65 + 0.5 * (q.y / size * 0.5 + 0.5), uvScale: 0.5 });
    };
    s.sides(H, (add, side) => {
      const glass = (...a) => g.push(side, ...a);
      add(0.12, h - INSET, 0.12, -H + 0.07, h / 2, -0.07, { color: 0xf3f0ea });
      grid(H - 0.25, 3, (x, step) => windowBay(add, glass, x, h / 2 + 0.04, step - 0.05, h - 0.26, { frame: 0x6b5a45, depth: 0.23, bars: 2, lit: r() < 0.6 ? 0.8 : 0 }));
      add(W - 0.24, 0.16, 0.05, 0, 0.22, -0.02, { color: 0xb08a5c }); // planter
      const a = (side * Math.PI) / 2;
      for (let i = 0; i < 9; i++) {
        const x = -H + 0.24 + i * 0.24 + (r() - 0.5) * 0.08, z = H - 0.1, tall = i === 2 || i === 6;
        const px = x * Math.cos(a) + z * Math.sin(a), pz = -x * Math.sin(a) + z * Math.cos(a);
        leaf(px, 0.32 + r() * 0.05, pz, 0.12 + r() * 0.06);
        if (tall) { leaf(px, 0.52, pz, 0.15); leaf(px, 0.66, pz, 0.1); }
        if (r() < 0.6) leaf(px * 1.02, 0.12 - r() * 0.08, pz * 1.02, 0.08);
      }
    });
  },
  gold(s, g, h) {
    s.box(W - 0.2, h - INSET, W - 0.2, 0, h / 2, 0, { color: 0xb8862b });
    s.box(W, 0.12, W, 0, 0.06, 0, { color: 0xf0ac3a });
    s.box(W, 0.12, W, 0, h - 0.06, 0, { color: 0xf0ac3a });
    s.sides(H, (add, side) => {
      const glass = (...a) => g.push(side, ...a);
      grid(H, 5, (x, step, i) => {
        add(0.14, h - 0.24, 0.14, x - step / 2, h / 2, -0.07, { color: 0xe8a02c });
        add(0.05, h - 0.26, 0.18, x - step / 2, h / 2, -0.06, { color: 0xffc75e });
        glass(step - 0.16, h - 0.24, 0.02, x, h / 2, -0.08, { lit: 1 });
        for (let k = 0; k < 3; k++) add(step - 0.18, 0.02, 0.03, x, h * (0.3 + k * 0.2), -0.06, { color: 0xe8a02c });
      });
    });
  },
};

const LOOK = {
  concrete: { tex: 'concrete', uv: 2.4, color: 0xe9e4da, rough: 1 },
  timber: { tex: 'timber', uv: 1.3, color: 0xffffff, rough: 0.9 },
  brick: { tex: 'brick', uv: 1.05, color: 0xffffff, rough: 1 },
  glass: { tex: null, color: 0xffffff, rough: 0.35, metal: 0.8 },
  steel: { tex: 'steel', uv: 2.4, color: 0xffffff, rough: 0.75, metal: 0.25, plain: true },
  damper: { tex: null, color: 0xffffff, rough: 0.5, metal: 0.35 },
  ice: { tex: 'concrete', uv: 0.8, color: 0xffffff, rough: 0.12, metal: 0, plain: true, emissive: 0x0d2c3f },
  garden: { tex: null, color: 0xffffff, rough: 0.85 },
  gold: { tex: null, color: 0xffffff, rough: 0.24, metal: 1 },
};

const CAPACITY = 44;
export const night = { value: 0 }; // 0 day .. 1 night: how bright the lit windows are

// Lit windows glow, a different set on every floor.
function litWindows(mat) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uNight = night;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float lit;\nvarying float vLit;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vLit = lit * step(0.35, fract(sin(floor(position.x * 3.0) * 7.1 + floor(position.z * 3.0) * 3.7 + instanceColor.r * 911.0) * 437.5));
        #else
          vLit = lit;
        #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;\nvarying float vLit;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1.0, 0.62, 0.28) * vLit * (0.10 + 1.9 * uNight);');
  };
  mat.customProgramCacheKey = () => 'lit';
}

export class Floors {
  constructor(scene, textures) {
    this.kinds = {};
    this.scene = scene;
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x8fa3ad, metalness: 0.92, roughness: 0.07, vertexColors: true, envMapIntensity: 1.25 });
    litWindows(glassMat);
    this.glassMat = glassMat;
    for (const kind of Object.keys(BUILD)) {
      const look = LOOK[kind], h = MATERIALS[kind].h * UNIT, r = rng(kind.length * 77 + 5);
      const solid = new Shape(look.uv || 1), panes = new Shape(1);
      const collector = {
        push: (side, w, hh, d, x, y, z, opts = {}) => {
          const a = (side * Math.PI) / 2, zz = H + z;
          panes.add(new THREE.BoxGeometry(w, hh, d), { ...opts, at: [x * Math.cos(a) + zz * Math.sin(a), y, -x * Math.sin(a) + zz * Math.cos(a)], rot: [0, a, 0] });
        },
      };
      BUILD[kind](solid, collector, h, r);
      const mat = new THREE.MeshStandardMaterial({
        color: look.color, vertexColors: true, roughness: look.rough, metalness: look.metal || 0, emissive: look.emissive || 0,
      });
      if (look.tex) {
        const t = textures[look.tex];
        if (!look.plain) mat.map = t.diff;
        mat.normalMap = t.nor;
        mat.roughnessMap = look.metal || look.rough < 0.5 ? null : t.arm;
        if (kind === 'ice') mat.normalScale.set(0.5, 0.5);
      }
      const make = (geo, material, shadow) => {
        const mesh = new THREE.InstancedMesh(geo, material, CAPACITY);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.setColorAt(0, new THREE.Color(1, 1, 1)); // creates the colour buffer up front, so the shader never changes
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.castShadow = shadow;
        mesh.receiveShadow = true;
        scene.add(mesh);
        return mesh;
      };
      this.kinds[kind] = { solid: make(solid.build(), mat, true), panes: panes.pos.length ? make(panes.build(), glassMat, false) : null };
    }
  }

  begin() { for (const k of Object.values(this.kinds)) k.solid.count = 0; }

  // Draws one floor this frame. `tint` 0..1 varies the shade a little from floor to floor.
  add(kind, matrix, tint = 0.5) {
    const k = this.kinds[kind], i = k.solid.count;
    if (i >= CAPACITY) return;
    k.solid.count++;
    const c = 0.93 + tint * 0.07;
    for (const mesh of [k.solid, k.panes]) {
      if (!mesh) continue;
      mesh.setMatrixAt(i, matrix);
      mesh.instanceColor.setXYZ(i, c, c, c);
    }
  }

  end() {
    for (const k of Object.values(this.kinds)) {
      for (const mesh of [k.solid, k.panes]) {
        if (!mesh) continue;
        mesh.count = k.solid.count;
        mesh.visible = mesh.count > 0;
        if (mesh.visible) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; }
      }
    }
  }
}
