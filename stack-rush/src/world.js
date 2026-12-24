// Everything around the tower: the site, the city, the cloud deck and, in the end, the Earth.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { NOISE, SUN_DIR } from './sky.js';
import { rng } from './rng.js';

const HAZE = /* glsl */`
uniform vec3 haze; uniform float night, hazeNear, hazeFar;
vec3 withHaze(vec3 c, float dist){ float f = 1.0 - exp(-pow(max(dist - hazeNear, 0.0) / hazeFar, 1.15)); return mix(c, haze, clamp(f, 0.0, 1.0)); }`;

// The clouds' fine billows, worked out once: red is the height, green and blue how it slopes. It repeats without a seam.
const BILLOW_TILE = 32;
function billowTexture(size = 512) {
  const r = rng(12), lattice = Float32Array.from({ length: 4096 }, r), height = new Float32Array(size * size);
  for (let octave = 0, weight = 0.5, cells = BILLOW_TILE; octave < 5; octave++, weight /= 2, cells *= 2) {
    const at = (i, j) => lattice[((i % cells) * 37 + (j % cells) * 101 + (i % cells) * (j % cells) * 7 + octave * 911) & 4095];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const px = (x * cells) / size, py = (y * cells) / size, i = Math.floor(px), j = Math.floor(py), f = px - i, g = py - j;
      const u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
      height[y * size + x] += weight * ((at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v);
    }
  }
  const data = new Uint8Array(size * size * 4), step = Math.round((0.35 * size) / BILLOW_TILE), byte = v => THREE.MathUtils.clamp(v, 0, 1) * 255;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const h = height[y * size + x], o = (y * size + x) * 4;
    data[o] = byte(h);
    data[o + 1] = byte(0.5 + h - height[y * size + ((x + step) % size)]);
    data[o + 2] = byte(0.5 + h - height[((y + step) % size) * size + x]);
    data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export class World {
  constructor(scene, sky, textures) {
    this.sky = sky;
    this.shared = { haze: sky.u.haze, night: { value: 0 }, hazeNear: { value: 30 }, hazeFar: { value: 210 }, time: sky.u.time, sun: { value: SUN_DIR }, sunColor: { value: sky.sun.color }, power: { value: 3 } };
    this.city = new THREE.Group();
    scene.add(this.city);
    this.buildCity();
    this.site = new THREE.Group();
    scene.add(this.site);
    this.buildSite(textures);
    this.buildWater(textures);
    this.buildClouds(scene);
    this.buildEarth(scene);
  }

  buildCity() {
    const r = rng(20), cell = 15, spots = [];
    for (let i = -17; i <= 17; i++) for (let j = -22; j <= 9; j++) {
      if (Math.abs(i) <= 1 && Math.abs(j) <= 1) continue; // the building site
      if (j === -5 || j === -6) continue; // the river
      const d = Math.hypot(i, j);
      if (d > 21 || r() < 0.12) continue;
      const core = Math.exp(-((i - 4) ** 2 + (j + 11) ** 2) / 40) + Math.exp(-((i + 6) ** 2 + (j + 9) ** 2) / 22);
      const height = 5 + r() * 9 + core * (12 + r() * 25) * (r() < 0.8 ? 1 : 0.5);
      spots.push({ x: i * cell + (r() - 0.5) * 2.5, z: j * cell + (r() - 0.5) * 2.5, h: height * Math.min(1, 0.28 + Math.max(0, d - 3) * 0.075), w: 7 + r() * 3.6, d: 7 + r() * 3.6, kind: Math.floor(r() * 4), tone: r(), rot: (r() < 0.12 ? 0.4 : 0) });
    }
    // Four silhouettes on a unit footprint, so the skyline has setbacks, round towers and spires.
    const shapes = [0, 1, 2, 3].map(() => new Shape(1));
    const [slab, stepped, round, spire] = shapes;
    slab.box(1, 1, 1, 0, 0.5, 0); slab.box(0.35, 0.05, 0.3, 0.2, 1.02, -0.1); slab.box(0.18, 0.035, 0.22, -0.25, 1.015, 0.2);
    stepped.box(1, 0.55, 1, 0, 0.275, 0); stepped.box(0.78, 0.3, 0.78, 0, 0.7, 0); stepped.box(0.5, 0.15, 0.5, 0, 0.925, 0); stepped.box(0.05, 0.12, 0.05, 0, 1.05, 0);
    round.add(new THREE.CylinderGeometry(0.5, 0.52, 1, 20), { at: [0, 0.5, 0] }); round.add(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 16), { at: [0, 1.02, 0] });
    spire.box(0.95, 0.62, 0.95, 0, 0.31, 0); spire.box(0.8, 0.2, 0.8, 0, 0.72, 0); spire.box(0.58, 0.12, 0.58, 0, 0.88, 0); spire.box(0.3, 0.07, 0.3, 0, 0.97, 0); spire.add(new THREE.ConeGeometry(0.035, 0.24, 6), { at: [0, 1.12, 0] });

    const material = new THREE.ShaderMaterial({
      uniforms: this.shared,
      vertexShader: /* glsl */`
        attribute vec3 info; varying vec3 vN, vW, vLocal; varying vec3 vInfo; varying float vDist;
        void main(){
          vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; vInfo = info;
          vN = normalize(mat3(instanceMatrix) * (normal / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz))));
          vLocal = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vec4 mv = viewMatrix * w; vDist = length(mv.xyz); gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vN, vW, vLocal; varying vec3 vInfo; varying float vDist; uniform vec3 sun, sunColor; uniform float power;
        ${HAZE}${NOISE}
        void main(){
          vec3 n = normalize(vN); float tone = floor(vInfo.x * 40.0 + 0.5) / 40.0, kind = vInfo.y; // rounded: a varying is never quite constant
          vec3 base = mix(vec3(0.50, 0.47, 0.43), vec3(0.80, 0.77, 0.72), tone);
          if (kind > 0.66) base = vec3(0.20, 0.27, 0.32); else if (kind > 0.5) base = mix(vec3(0.42, 0.24, 0.18), vec3(0.55, 0.38, 0.28), tone);
          vec3 lit = vec3(0.0); float spec = 0.0;
          if (abs(n.y) < 0.5) {
            float u = abs(n.x) > abs(n.z) ? vLocal.z : vLocal.x;
            vec2 g = vec2(u * 1.25, vLocal.y * 1.15); vec2 id = floor(g), f = fract(g);
            // Windows fade to their average tone far away, so they never shimmer.
            float fine = 1.0 - smoothstep(0.10, 0.42, fwidth(g.y) + fwidth(g.x) * 0.6);
            float win = kind > 0.66 ? step(0.05, f.x) * step(0.10, f.y) : step(0.22, f.x) * step(f.x, 0.80) * step(0.25, f.y) * step(f.y, 0.82);
            win = mix(kind > 0.66 ? 0.85 : 0.33, win, fine);
            float on = step(1.0 - 0.10 - 0.42 * night, hash(id + tone * 91.0));
            vec3 pane = mix(vec3(0.07, 0.09, 0.11), haze * 0.55, 0.35 + 0.3 * n.x);
            base *= mix(1.0, 0.86 + 0.14 * step(0.12, f.y), fine) * (0.93 + 0.12 * noise(vec2(u, vLocal.y) * 0.35)); base = mix(base, pane, win * 0.9); spec = win;
            lit = mix(vec3(1.0, 0.70, 0.36), vec3(0.85, 0.92, 1.0), step(0.75, hash(id.yx + 3.0))) * win * mix(0.32 * night, on, fine) * (0.12 + 1.1 * night) * 0.8;
          } else base *= 0.75;
          float d = max(dot(n, sun), 0.0);
          vec3 c = base * (haze * 0.20 + vec3(0.10, 0.13, 0.19) + sunColor * d * power * 0.36);
          c *= mix(0.55, 1.0, smoothstep(0.0, 9.0, vLocal.y)); // streets are darker
          vec3 view = normalize(cameraPosition - vW); c += sunColor * spec * pow(max(dot(reflect(-view, n), sun), 0.0), 40.0) * power * 0.5;
          gl_FragColor = vec4(withHaze(c + lit, vDist), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    shapes.forEach((shape, k) => {
      const list = spots.filter(s => s.kind === k), geo = shape.build();
      const info = new Float32Array(list.length * 3);
      const mesh = new THREE.InstancedMesh(geo, material, list.length);
      list.forEach((s, i) => {
        const side = k === 2 ? Math.min(s.w, s.d) : 0;
        m.compose(new THREE.Vector3(s.x, 0, s.z), q.setFromAxisAngle(up, s.rot), new THREE.Vector3(side || s.w, s.h, side || s.d));
        mesh.setMatrixAt(i, m);
        info.set([s.tone, (s.tone * 7.31) % 1, 0], i * 3);
      });
      geo.setAttribute('info', new THREE.InstancedBufferAttribute(info, 3));
      mesh.frustumCulled = false;
      this.city.add(mesh);
    });

    // Streets, parks and the river in one plane.
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: this.shared,
      vertexShader: 'varying vec3 vL; varying float vDist; varying vec3 vW; void main(){ vL = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vDist = length(mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: /* glsl */`
        varying vec3 vL, vW; varying float vDist; uniform vec3 sun, sunColor; uniform float power, time;
        ${HAZE}${NOISE}
        void main(){
          vec2 p = vL.xz / 15.0 + 0.5; vec2 id = floor(p), f = fract(p) - 0.5; float e = max(abs(f.x), abs(f.y));
          float h = hash(id);
          vec3 lot = mix(vec3(0.30, 0.29, 0.27), vec3(0.42, 0.39, 0.35), h);
          if (h > 0.82) lot = vec3(0.16, 0.24, 0.10) * (0.7 + 0.6 * noise(vL.xz * 0.9)); // parks
          float road = smoothstep(0.375, 0.385, e);
          vec3 c = mix(lot, vec3(0.085, 0.088, 0.095), road);
          vec2 a = abs(f); float centre = min(abs(a.x - 0.5), abs(a.y - 0.5));
          float fade = 1.0 - smoothstep(40.0, 110.0, vDist);
          c += 0.30 * smoothstep(0.008, 0.004, centre) * step(0.5, fract((a.x > a.y ? vL.z : vL.x) * 0.5)) * fade;
          c = c * (haze * 0.45 + 0.05 + sunColor * power * 0.17);
          c += vec3(1.0, 0.62, 0.28) * road * night * (0.10 + 0.5 * pow(noise(vL.xz * 0.5), 3.0));
          float zr = vL.z / 15.0 + 0.5 * sin(vL.x * 0.012); float river = smoothstep(0.02, 0.0, abs(zr + 5.5) - 0.92);
          if (river > 0.0) {
            vec3 v = normalize(cameraPosition - vW);
            float w1 = noise(vL.xz * vec2(0.35, 1.1) + time * 0.25) - 0.5, w2 = noise(vL.xz * vec2(1.2, 2.7) - time * 0.3) - 0.5;
            vec3 n = normalize(vec3(w1 * 0.25, 1.0, w2 * 0.35));
            float fr = 0.12 + 0.88 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
            vec3 water = mix(vec3(0.03, 0.06, 0.075), haze * 1.05, fr) + sunColor * pow(max(dot(reflect(-v, n), sun), 0.0), 90.0) * power;
            c = mix(c, water, river);
          }
          gl_FragColor = vec4(withHaze(c, vDist), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.ground.position.y = -0.06;
    this.city.add(this.ground);
  }

  // Foundation, hoarding, cabins and materials: what a real plot looks like on day one.
  buildSite(textures) {
    const s = new Shape(3), r = rng(9);
    s.box(4.4, 0.34, 4.4, 0, -0.17, 0, { color: 0xcfcac0 });
    s.box(6.2, 0.12, 6.2, 0, -0.32, 0, { color: 0xa39e94 });
    for (let k = 0; k < 4; k++) for (let i = 0; i < 9; i++) { // starter bars round the foundation
      const a = (k * Math.PI) / 2, x = -1.76 + i * 0.44, z = 1.9;
      s.add(new THREE.CylinderGeometry(0.014, 0.014, 0.3, 5), { at: [x * Math.cos(a) + z * Math.sin(a), 0.14, -x * Math.sin(a) + z * Math.cos(a)], color: 0x7a4a33 });
    }
    s.sides(11, (add, side) => { // hoarding along the back
      for (let i = 0; i < 11; i++) {
        if (side < 2) return; // open towards the camera
        const x = -10 + i * 2;
        add(1.94, 1.15, 0.06, x, 0.42, 0, { color: i % 4 === 1 ? 0xd9d4c8 : 0x2c5f6e });
        add(1.94, 0.1, 0.07, x, 0.95, 0, { color: 0xe9e4d8 });
        add(0.07, 1.25, 0.12, x - 1, 0.42, -0.02, { color: 0x4a4d50 });
      }
    });
    const cabin = (x, z, a, color) => {
      const c = Math.cos(a), t = Math.sin(a);
      const part = (w, h, d, px, py, pz, col) => s.add(new THREE.BoxGeometry(w, h, d), { at: [x + px * c + pz * t, py, z - px * t + pz * c], rot: [0, a, 0], color: col });
      part(3.4, 1.15, 1.35, 0, 0.35, 0, color);
      part(3.46, 0.07, 1.41, 0, 0.94, 0, 0xe8e4da);
      for (let i = 0; i < 12; i++) for (const side of [0.69, -0.69]) part(0.05, 1.0, 0.03, -1.6 + i * 0.29, 0.35, side, color);
      for (let i = 0; i < 5; i++) for (const side of [1.71, -1.71]) part(0.03, 1.0, 0.05, side, 0.35, -0.52 + i * 0.26, color);
      for (const side of [1.71, -1.71]) part(0.04, 0.34, 0.5, side, 0.5, 0, 0x1c262c);
      part(3.42, 0.09, 1.37, 0, -0.2, 0, 0x54585c);
      part(0.5, 0.42, 0.04, -0.8, 0.45, 0.7, 0x1c262c); part(0.5, 0.42, 0.04, 0.1, 0.45, 0.7, 0x1c262c); part(0.42, 0.85, 0.04, 1.1, 0.25, 0.7, 0x54585c);
    };
    cabin(-7, -7.5, 0, 0xc9c3b4); cabin(-7, -5.6, 0.04, 0x2f6d80); cabin(7.6, -6.4, Math.PI / 2 + 0.05, 0xb7502f); cabin(7.4, 3.6, -Math.PI / 2, 0xd9a441);
    for (let i = 0; i < 10; i++) { // pipes and timber stacks
      s.add(new THREE.CylinderGeometry(0.16, 0.16, 3.2, 12, 1, true), { at: [-6.2 + (i % 4) * 0.34 + (i >= 4 ? 0.17 : 0) + (i >= 7 ? 0.17 : 0), -0.05 + (i >= 7 ? 0.56 : i >= 4 ? 0.28 : 0), 4.6], rot: [Math.PI / 2, 0, 0], color: 0x9da4a6 });
      s.box(2.6, 0.09, 0.3, 5.2 + r() * 0.1, -0.1 + Math.floor(i / 2) * 0.1, 7 + (i % 2) * 0.34, { color: 0xc49a63 });
    }
    for (let i = 0; i < 5; i++) { // earth mounds
      const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position;
      for (let k = 0; k < p.count; k++) { const w = 0.86 + 0.25 * Math.sin(p.getX(k) * 5 + i) * Math.cos(p.getZ(k) * 4); p.setXYZ(k, p.getX(k) * w * 1.7, Math.max(0, p.getY(k)) * w * 0.8, p.getZ(k) * w * 1.3); }
      const nn = g.attributes.normal; for (let k = 0; k < p.count; k++) { const l = Math.hypot(p.getX(k) / 1.7, p.getY(k) * 1.6, p.getZ(k) / 1.3) || 1; nn.setXYZ(k, p.getX(k) / 1.7 / l, (p.getY(k) * 1.6 + 0.1) / l, p.getZ(k) / 1.3 / l); }
      s.add(g, { at: [[-3.5, -8.4], [2.6, -8.8], [8.2, 0], [-8.8, 1], [3.6, 8.6]][i].toSpliced(1, 0, -0.35), color: 0x8a6d50 });
    }
    const dirt = new Shape(5);
    dirt.box(26, 0.1, 26, 0, -0.42, 0, { color: 0xe8d9c4 });
    dirt.box(70, 0.1, 26, 0, -0.421, 26, { color: 0xe8d9c4 }); // up to and past the camera, so the edge is never seen
    const floor = new THREE.Mesh(dirt.build(), new THREE.MeshStandardMaterial({ map: textures.ground.diff, normalMap: textures.ground.nor, vertexColors: true, roughness: 0.95 }));
    floor.receiveShadow = true;
    this.site.add(floor);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, normalMap: textures.sets.concrete.nor, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(s.build(), mat);
    mesh.receiveShadow = true;
    this.site.add(mesh);
  }

  // For the harbour levels: open water and a barge in place of the building site.
  buildWater() {
    this.harbour = new THREE.Group();
    this.harbour.visible = false;
    this.site.parent.add(this.harbour);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(500, 500, 1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: this.shared,
      vertexShader: 'varying vec3 vW; varying float vDist; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vDist = length(mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: /* glsl */`
        varying vec3 vW; varying float vDist; uniform vec3 sun, sunColor; uniform float power, time;
        ${HAZE}${NOISE}
        void main(){
          vec2 p = vW.xz; float fade = 1.0 / (1.0 + vDist * 0.03);
          vec2 e = vec2(0.12, 0.0);
          #define WAVE(q) (fbm((q) * 0.45 + time * vec2(0.18, 0.11)) + 0.5 * noise((q) * 1.7 - time * 0.4))
          float h = WAVE(p); vec3 n = normalize(vec3((h - WAVE(p + e.xy)) * 2.4 * fade, 1.0, (h - WAVE(p + e.yx)) * 2.4 * fade));
          vec3 v = normalize(cameraPosition - vW); float fr = 0.05 + 0.95 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
          vec3 c = mix(vec3(0.015, 0.075, 0.09), haze * 1.05, fr) + sunColor * pow(max(dot(reflect(-v, n), sun), 0.0), 120.0) * power * 1.2;
          gl_FragColor = vec4(withHaze(c, vDist), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    water.position.y = -1.0;
    this.harbour.add(water);
    const s = new Shape(3);
    s.box(9, 1.1, 6, 0, -0.62, 0, { color: 0x8c3b28 }); s.box(9.2, 0.14, 6.2, 0, -0.07, 0, { color: 0x6d7275 });
    s.box(4.2, 0.08, 4.2, 0, -0.01, 0, { color: 0xb9b4aa });
    for (const z of [-3, 3]) for (let i = 0; i < 8; i++) { s.box(0.05, 0.5, 0.05, -4.3 + i * 1.23, 0.2, z, { color: 0xe0b02c }); if (i) s.box(1.23, 0.04, 0.04, -4.92 + i * 1.23, 0.42, z, { color: 0xe0b02c }); }
    for (let i = 0; i < 7; i++) for (const z of [-3.12, 3.12]) s.add(new THREE.TorusGeometry(0.24, 0.1, 8, 14), { at: [-3.9 + i * 1.3, -0.5, z], color: 0x16181a });
    this.barge = new THREE.Mesh(s.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.2 }));
    this.barge.receiveShadow = true;
    this.harbour.add(this.barge);
  }

  // A sea of cumulus as real hills, so it catches light and hides the city completely.
  buildClouds(scene) {
    const n = 150, size = 560, geo = new THREE.PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2), p = geo.attributes.position;
    const lattice = (() => { const r = rng(4), t = Float32Array.from({ length: 4096 }, r); return (i, j) => t[((i & 63) + (j & 63) * 64)]; })();
    const noise = (x, y) => {
      const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
      return (lattice(i, j) * (1 - u) + lattice(i + 1, j) * u) * (1 - v) + (lattice(i, j + 1) * (1 - u) + lattice(i + 1, j + 1) * u) * v;
    };
    const puff = (x, y) => { let s = 0, a = 0.55; for (let k = 0; k < 4; k++) { s += a * Math.sqrt(1 - Math.abs(noise(x, y) * 2 - 1)); x = x * 2.1 + 7; y = y * 2.1 + 3; a *= 0.45; } return s; };
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), big = noise(x * 0.016 + 9, z * 0.016 + 4);
      p.setY(i, (big * big * 24 + puff(x * 0.055, z * 0.055) * 11 - 14) * Math.min(1, 0.35 + Math.hypot(x, z - 60) / 60));
    }
    geo.computeVertexNormals();
    this.cloudU = { ...this.shared, opacity: { value: 0 }, billows: { value: billowTexture() } };
    this.clouds = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, uniforms: this.cloudU,
      vertexShader: 'varying vec3 vW, vN; varying float vDist, vH; void main(){ vN = normal; vH = position.y; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vDist = length(mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: /* glsl */`
        varying vec3 vW, vN; varying float vDist, vH; uniform vec3 sun, sunColor; uniform float power, time, opacity; uniform sampler2D billows;
        ${HAZE}
        #define TILE ${BILLOW_TILE.toFixed(1)}
        void main(){
          vec3 k = texture2D(billows, (vW.xz * 0.16 + time * 0.02) / TILE).rgb; float a = k.r;
          vec3 n = normalize(normalize(vN) + vec3(k.g - 0.5, 0.0, k.b - 0.5) * 3.4);
          float d = dot(n, sun) * 0.5 + 0.5; d = d * d;
          float deep = smoothstep(-9.0, 9.0, vH + (a - 0.5) * 6.0); // hollows are in shade
          vec3 shade = haze * vec3(0.36, 0.40, 0.55) + vec3(0.02, 0.03, 0.05);
          vec3 c = mix(shade, haze * 0.40 + sunColor * power * 0.235, d * (0.25 + 0.75 * deep));
          c = mix(c, haze, 1.0 - exp(-max(vDist - 70.0, 0.0) / 210.0));
          gl_FragColor = vec4(c, opacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.clouds.renderOrder = 1;
    this.clouds.visible = false;
    scene.add(this.clouds);
  }

  buildEarth(scene) {
    this.earthU = { sun: { value: SUN_DIR }, opacity: { value: 0 }, time: this.shared.time };
    this.earth = new THREE.Mesh(new THREE.SphereGeometry(300, 96, 64), new THREE.ShaderMaterial({
      transparent: true, uniforms: this.earthU,
      vertexShader: 'varying vec3 vN, vW; void main(){ vN = normal; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */`
        varying vec3 vN, vW; uniform vec3 sun; uniform float opacity, time; ${NOISE}
        void main(){
          vec3 n = normalize(vN); vec2 p = (n.xz * 11.0 + vec2(time * 0.006, 0.0)) * 1.3; // the camera only ever sees the top of the globe
          float land = smoothstep(0.50, 0.55, fbm(p)); float dry = fbm(p * 2.3 + 9.0);
          vec3 c = mix(vec3(0.010, 0.050, 0.140), mix(vec3(0.05, 0.12, 0.04), vec3(0.28, 0.22, 0.12), smoothstep(0.4, 0.6, dry)), land);
          float cl = smoothstep(0.46, 0.78, fbm(p * 2.0 + vec2(time * 0.006, fbm(p * 1.4) * 2.2)));
          c = mix(c, vec3(0.85, 0.89, 0.95), cl * 0.92);
          float d = max(dot(n, sun), 0.0); c *= 0.03 + 1.25 * d;
          float rim = 1.0 - max(dot(n, normalize(cameraPosition - vW)), 0.0);
          c += vec3(0.16, 0.42, 1.0) * (pow(rim, 3.5) * 1.5 + pow(rim, 1.6) * 0.16) * (0.25 + d);
          gl_FragColor = vec4(c, opacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.earth.visible = false;
    scene.add(this.earth);
  }

  setPlace(place) {
    this.place = place;
    this.site.visible = place !== 'harbour';
    this.harbour.visible = place === 'harbour';
  }

  // topY: height of the tower in world units. The city drops away faster than the tower grows,
  // so 50 m of tower already feels like a view.
  update(topY, metres, camera) {
    const lift = Math.max(0, topY - 6), sink = lift * 1.5 + Math.max(0, lift - 5) * 5;
    this.city.position.y = -sink - (this.place === 'harbour' ? 1.6 : 0.7);
    this.city.position.z = this.place === 'harbour' ? -185 : 0;
    this.site.position.y = this.harbour.position.y = -Math.max(0, topY - 14) * 1.0;
    this.siteOn = topY < 45;
    this.site.visible = this.siteOn && this.place !== 'harbour';
    this.harbour.visible = this.siteOn && this.place === 'harbour';
    this.shared.night.value = this.sky.look.night;
    this.shared.power.value = this.sky.look.power;

    const c = THREE.MathUtils.smoothstep(metres, 36, 56) * (1 - THREE.MathUtils.smoothstep(metres, 205, 232));
    this.clouds.visible = c > 0.01;
    this.city.visible = metres < 56; // from here the clouds hide it
    this.cloudU.opacity.value = c;
    this.clouds.position.set(0, topY - 15 - Math.max(0, metres - 40) * 0.22, -90);

    const e = THREE.MathUtils.smoothstep(metres, 190, 235);
    this.earth.visible = e > 0.01;
    this.earthU.opacity.value = e;
    this.earth.position.set(-30, camera.position.y - 345, -150);
  }
}
