// Soft billboard particles (dust, smoke, fire, sparks) rendered as one Points draw call per blend mode.
import * as THREE from 'three';
import { mulberry32 } from './rng.js';

// Puff texture, built as data: R = billowy density, G = fractal detail noise used for erosion
// and flame flicker. Smoke dissolves into wisps as it ages instead of just fading out.
function puffTexture() {
  const S = 128, data = new Uint8Array(S * S * 4);
  const rnd = mulberry32(1234567);
  const G = 16, grid = Array.from({ length: G * G }, rnd);
  const vn = (x, y) => { // tileable value noise on a G x G lattice
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const at = (i, j) => grid[((j % G + G) % G) * G + ((i % G + G) % G)];
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
  };
  const fbm = (x, y) => { let s = 0, a = 0.5, f = 1; for (let o = 0; o < 5; o++) { s += a * vn(x * f, y * f); f *= 2; a *= 0.5; } return s / 0.97; };
  const lobes = [];
  for (let i = 0; i < 9; i++) { const a = rnd() * 6.283, d = rnd() * 0.17; lobes.push([0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d, 0.2 + rnd() * 0.13]); }
  for (let i = 0; i < 34; i++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 0.3; lobes.push([0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d, 0.05 + rnd() * 0.07]); }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + 0.5) / S, v = (y + 0.5) / S;
    let d = 0;
    for (const [lx, ly, r] of lobes) { const q = Math.hypot(u - lx, v - ly) / r; if (q < 1) d += (1 - q * q) * (1 - q * q) * (r > 0.15 ? 0.32 : 0.2); }
    const n = fbm(u * 4, v * 4);
    const edge = 1 - Math.min(1, Math.max(0, (Math.hypot(u - 0.5, v - 0.5) - 0.3) / 0.2));
    const i = (y * S + x) * 4;
    data[i] = Math.min(255, d * edge * (0.75 + 0.5 * n) * 255);
    data[i + 1] = n * 255;
    data[i + 2] = 0;
    data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const VERT = `
  attribute float size;
  attribute float alpha;
  attribute vec3 color;
  attribute float rot;
  attribute float age;
  varying float vAlpha;
  varying vec3 vColor;
  varying float vRot;
  varying float vAge;
  uniform float scale;
  #include <fog_pars_vertex>
  void main() {
    vAlpha = alpha;
    vColor = color;
    vRot = rot;
    vAge = age;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * scale / max(0.1, -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = `
  uniform sampler2D map;
  uniform float intensity;
  uniform float lit;
  uniform vec3 sunView, sunColor, ambColor;
  varying float vAlpha;
  varying vec3 vColor;
  varying float vRot;
  varying float vAge;
  #include <fog_pars_fragment>
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float s = sin(vRot), co = cos(vRot);
    vec2 uv = vec2(c.x * co - c.y * s, c.x * s + c.y * co) + 0.5;
    vec4 t = texture2D(map, uv);
    float dens = t.r, nz = t.g;
    vec3 col; float a;
    if (lit > 0.5) {
      // Erode with age: dense puff early, breaking into wisps as it disperses.
      float thr = vAge * 0.42;
      a = smoothstep(thr, thr + 0.32, dens * (0.65 + 0.7 * nz));
      // Volume lighting from the real sun: a dome normal per puff, bumped by the noise.
      vec3 n = normalize(vec3(c.x * 1.6 + (nz - 0.5) * 0.9, -c.y * 1.6 + (nz - 0.5) * 0.9, 0.55));
      float wrap = clamp(dot(n, sunView) * 0.6 + 0.4, 0.0, 1.0);
      float self = mix(1.0, 0.7, smoothstep(0.2, 0.8, dens));
      col = vColor * (ambColor + sunColor * wrap * self);
    } else {
      // Fire: temperature from density, noise and age; hot cores burn toward white.
      float heat = clamp(dens * 1.7 * (0.55 + 0.9 * nz) * (1.15 - vAge * 0.8), 0.0, 1.0);
      a = smoothstep(0.04, 0.5, heat);
      col = vColor * (0.35 + 1.4 * heat * heat) + vec3(1.0, 0.85, 0.6) * pow(heat, 5.0) * 1.2 * vColor.r;
    }
    gl_FragColor = vec4(col * intensity, a * vAlpha);
    if (gl_FragColor.a < 0.003) discard;
    #include <fog_fragment>
  }
`;

class Layer {
  constructor(scene, max, blending, tex) {
    this.max = max;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.color = new Float32Array(max * 3);
    this.rot = new Float32Array(max);
    this.age = new Float32Array(max);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('rot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('age', new THREE.BufferAttribute(this.age, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: tex }, scale: { value: 600 }, intensity: { value: blending === THREE.AdditiveBlending ? 8 : 1 }, lit: { value: blending === THREE.AdditiveBlending ? 0 : 1 },
        sunView: { value: new THREE.Vector3(0, 1, 0) }, sunColor: { value: new THREE.Color(0.75, 0.72, 0.68) }, ambColor: { value: new THREE.Color(0.45, 0.47, 0.52) } }]),
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending,
      fog: true,
    });
    this.mat.uniforms.map.value = tex;
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = blending === THREE.AdditiveBlending ? 3 : 2;
    scene.add(this.points);
    this.list = [];
  }
}

export class Particles {
  constructor(scene) {
    const tex = puffTexture();
    this.smoke = new Layer(scene, 1500, THREE.NormalBlending, tex);
    this.fire = new Layer(scene, 1200, THREE.AdditiveBlending, tex);
  }

  // Light the smoke with the scene's sun: direction in view space, colours kept near unit
  // brightness so the theme's exposure stays in charge of overall level.
  setLighting(sunDirWorld, camera, sunColor, ambColor) {
    const u = this.smoke.mat.uniforms;
    u.sunView.value.copy(sunDirWorld).transformDirection(camera.matrixWorldInverse);
    if (sunColor) u.sunColor.value.copy(sunColor);
    if (ambColor) u.ambColor.value.copy(ambColor);
  }

  setViewport(h) {
    this.smoke.mat.uniforms.scale.value = h * 0.9;
    this.fire.mat.uniforms.scale.value = h * 0.9;
  }

  emit(layer, o) {
    const L = this[layer];
    if (L.list.length >= L.max) L.list.shift();
    L.list.push({
      x: o.x, y: o.y, z: o.z,
      vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0,
      size: o.size || 1, grow: o.grow ?? 1.5,
      life: o.life || 1, age: 0,
      a: o.alpha ?? 1,
      r: o.r ?? 1, g: o.g ?? 1, b: o.b ?? 1,
      r2: o.r2 ?? o.r ?? 1, g2: o.g2 ?? o.g ?? 1, b2: o.b2 ?? o.b ?? 1,
      drag: o.drag ?? 1.5, lift: o.lift ?? 0,
      rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * (o.spin ?? 1),
      fadeIn: o.fadeIn ?? 0.08,
    });
  }

  dust(p, color, amount = 1, spread = 1) {
    const c = new THREE.Color(color).lerp(new THREE.Color(0xd8d0c0), 0.55);
    const n = Math.round(6 * amount);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.6 + Math.random() * 1.6) * spread;
      this.emit('smoke', {
        x: p.x + (Math.random() - 0.5) * 0.5 * spread, y: p.y + (Math.random() - 0.3) * 0.4, z: p.z + (Math.random() - 0.5) * 0.5 * spread,
        vx: Math.cos(a) * sp, vy: Math.random() * 0.8, vz: Math.sin(a) * sp,
        size: (0.8 + Math.random() * 0.9) * spread, grow: 2.2, life: 1.6 + Math.random() * 1.6,
        alpha: 0.42, r: c.r, g: c.g, b: c.b, drag: 2.2, lift: 0.25,
      });
    }
  }

  explosion(p, radius, lite = false) {
    // Big overlapping puffs are the costliest thing to draw: phones get fewer, slightly denser ones.
    const k0 = lite ? 0.6 : 1, dense = lite ? 1.35 : 1;
    // Fireball core
    for (let i = 0; i < 20 * k0; i++) {
      const d = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize();
      const sp = radius * (1.2 + Math.random() * 2.2);
      this.emit('fire', {
        x: p.x, y: p.y, z: p.z, vx: d.x * sp, vy: d.y * sp + 1, vz: d.z * sp,
        size: radius * (0.5 + Math.random() * 0.5), grow: 1.2, life: 0.3 + Math.random() * 0.3,
        alpha: 0.17 * dense, r: 1, g: 0.6, b: 0.22, r2: 0.55, g2: 0.08, b2: 0.0, drag: 4.5, lift: 2, fadeIn: 0.02,
      });
    }
    // Sparks
    for (let i = 0; i < 30 * k0; i++) {
      const d = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize();
      const sp = radius * (3 + Math.random() * 5);
      this.emit('fire', {
        x: p.x, y: p.y, z: p.z, vx: d.x * sp, vy: d.y * sp, vz: d.z * sp,
        size: 0.12 + Math.random() * 0.12, grow: 0, life: 0.6 + Math.random() * 0.8,
        alpha: 1, r: 1, g: 0.75, b: 0.35, r2: 1, g2: 0.3, b2: 0.05, drag: 0.8, lift: -9, fadeIn: 0.01,
      });
    }
    // Rolling smoke
    for (let i = 0; i < 22 * k0; i++) {
      const d = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).normalize();
      const sp = radius * (0.5 + Math.random() * 1.4);
      const k = 0.06 + Math.random() * 0.08;
      this.emit('smoke', {
        x: p.x + d.x, y: p.y + d.y, z: p.z + d.z, vx: d.x * sp, vy: d.y * sp + 1.2, vz: d.z * sp,
        size: radius * (0.6 + Math.random() * 0.6), grow: 2.4, life: 2.5 + Math.random() * 2.5,
        alpha: Math.min(1, 0.8 * dense), r: k * 1.1, g: k, b: k * 0.9, r2: 0.24, g2: 0.22, b2: 0.2, drag: 1.6, lift: 1.4, fadeIn: 0.25,
      });
    }
  }

  trail(p, kind) {
    if (kind === 'fire') {
      this.emit('fire', { x: p.x, y: p.y, z: p.z, vx: (Math.random() - 0.5), vy: Math.random(), vz: (Math.random() - 0.5), size: 1.6 + Math.random(), grow: -0.4, life: 0.35, r: 1, g: 0.8, b: 0.4, r2: 1, g2: 0.2, b2: 0, fadeIn: 0.01 });
      this.emit('smoke', { x: p.x, y: p.y, z: p.z, vx: 0, vy: 0.5, vz: 0, size: 1.4, grow: 2, life: 1.8, alpha: 0.5, r: 0.15, g: 0.14, b: 0.13, r2: 0.4, g2: 0.4, b2: 0.4, fadeIn: 0.1 });
    } else if (kind === 'plasma') {
      this.emit('fire', { x: p.x, y: p.y, z: p.z, size: 0.5, grow: -0.5, life: 0.3, r: 0.4, g: 0.95, b: 1, r2: 0.1, g2: 0.3, b2: 1, fadeIn: 0.01 });
    } else if (kind === 'void') {
      this.emit('fire', { x: p.x, y: p.y, z: p.z, size: 0.6, grow: -0.6, life: 0.4, r: 0.8, g: 0.4, b: 1, r2: 0.2, g2: 0, b2: 0.5, fadeIn: 0.01 });
    } else {
      this.emit('smoke', { x: p.x, y: p.y, z: p.z, size: 0.35, grow: 1.2, life: 0.5, alpha: 0.25, r: 0.9, g: 0.9, b: 0.9, fadeIn: 0.02 });
    }
  }

  // Cosmetic trail behind an ordinary shot. `t` is elapsed time (drives the rainbow hue).
  cosmetic(p, id, t) {
    const j = () => (Math.random() - 0.5) * 0.3;
    if (id === 'contrail') {
      this.emit('smoke', { x: p.x, y: p.y, z: p.z, size: 0.45, grow: 2.2, life: 2.2, alpha: 0.45, r: 1, g: 1, b: 1, drag: 2, fadeIn: 0.03 });
    } else if (id === 'ember') {
      this.emit('fire', { x: p.x, y: p.y, z: p.z, vx: j() * 6, vy: j() * 6 + 0.5, vz: j() * 6, size: 0.22, grow: -0.6, life: 0.5, r: 1, g: 0.85, b: 0.4, r2: 1, g2: 0.25, b2: 0, drag: 1.5, lift: -4, fadeIn: 0.01 });
      if (Math.random() < 0.5) this.emit('smoke', { x: p.x, y: p.y, z: p.z, size: 0.4, grow: 1.5, life: 0.9, alpha: 0.3, r: 0.2, g: 0.18, b: 0.16, fadeIn: 0.05 });
    } else if (id === 'neon') {
      this.emit('fire', { x: p.x, y: p.y, z: p.z, size: 0.55, grow: -0.7, life: 0.45, r: 0.6, g: 1, b: 1, r2: 0.05, g2: 0.5, b2: 1, fadeIn: 0.01 });
    } else if (id === 'rainbow') {
      const h = (t * 4) % 1, k = h * 6, f = k - Math.floor(k), i = Math.floor(k) % 6;
      const c = [[1, f, 0], [1 - f, 1, 0], [0, 1, f], [0, 1 - f, 1], [f, 0, 1], [1, 0, 1 - f]][i];
      this.emit('fire', { x: p.x, y: p.y, z: p.z, size: 0.6, grow: -0.3, life: 0.7, r: c[0], g: c[1], b: c[2], r2: c[0] * 0.6, g2: c[1] * 0.6, b2: c[2] * 0.6, drag: 1, fadeIn: 0.01 });
    } else if (id === 'gold') {
      for (let n = 0; n < 2; n++) this.emit('fire', { x: p.x + j(), y: p.y + j(), z: p.z + j(), vx: j() * 3, vy: j() * 3, vz: j() * 3, size: 0.16 + Math.random() * 0.12, grow: -0.8, life: 0.6 + Math.random() * 0.4, r: 1, g: 0.95, b: 0.6, r2: 1, g2: 0.7, b2: 0.1, drag: 2, lift: -2, fadeIn: 0.01 });
    } else {
      this.trail(p, 'air');
    }
  }

  update(dt) {
    for (const L of [this.smoke, this.fire]) {
      let n = 0;
      const list = L.list;
      for (let i = list.length - 1; i >= 0; i--) {
        const q = list[i];
        q.age += dt;
        if (q.age >= q.life) { list.splice(i, 1); continue; }
        const k = Math.exp(-q.drag * dt);
        q.vx *= k; q.vy = q.vy * k + q.lift * dt; q.vz *= k;
        if (this.wind) { q.vx += this.wind.x * dt * 0.7; q.vz += this.wind.z * dt * 0.7; }
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
        q.rot += q.spin * dt;
      }
      for (const q of list) {
        const t = q.age / q.life;
        const fade = Math.min(1, q.age / q.fadeIn) * (1 - t) * (1 - t);
        L.pos[n * 3] = q.x; L.pos[n * 3 + 1] = q.y; L.pos[n * 3 + 2] = q.z;
        L.size[n] = Math.max(0, q.size * (1 + q.grow * t));
        L.alpha[n] = q.a * fade;
        L.color[n * 3] = q.r + (q.r2 - q.r) * t;
        L.color[n * 3 + 1] = q.g + (q.g2 - q.g) * t;
        L.color[n * 3 + 2] = q.b + (q.b2 - q.b) * t;
        L.rot[n] = q.rot;
        L.age[n] = t;
        n++;
      }
      L.geo.setDrawRange(0, n);
      for (const k of ['position', 'size', 'alpha', 'color', 'rot', 'age']) L.geo.attributes[k].needsUpdate = true;
    }
  }

  clear() {
    this.smoke.list.length = 0;
    this.fire.list.length = 0;
  }
}
