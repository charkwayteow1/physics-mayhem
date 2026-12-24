// Dust, sparks, shards and the laser line. Fixed-size pools: nothing is created during play.
import * as THREE from 'three';
import { WIDTH } from './materials.js';

const MAX = 420;

// Four ragged puffs of dust: shade in red, cover in green. A collapse stacks hundreds of them, so
// working out the noise for every pixel on screen would be slow.
function puffTexture(size = 128) {
  const data = new Uint8Array(size * size * 16), fract = v => v - Math.floor(v), mix = (a, b, k) => a + (b - a) * k;
  const h = (x, y) => fract(Math.sin(x * 12.9 + y * 78.2) * 43758.5);
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = (x - i) ** 2 * (3 - 2 * (x - i)), v = (y - j) ** 2 * (3 - 2 * (y - j)); return mix(mix(h(i, j), h(i + 1, j), u), mix(h(i, j + 1), h(i + 1, j + 1), u), v); };
  for (let y = 0; y < size * 2; y++) for (let x = 0; x < size * 2; x++) {
    const seed = 10 * (Math.floor(x / size) + 2 * Math.floor(y / size)), px = (x % size + 0.5) / size - 0.5, py = (y % size + 0.5) / size - 0.5;
    const k = noise(px * 5 + seed, py * 5 + seed) * 0.6 + noise(px * 11 + seed / 2, py * 11 + seed / 2) * 0.4;
    const o = (y * size * 2 + x) * 4;
    data[o] = (0.82 + 0.35 * k - py * 0.35) / 1.5 * 255;
    data[o + 1] = (1 - THREE.MathUtils.smoothstep(Math.hypot(px, py) * 2 + (k - 0.5) * 0.7, 0.1, 1)) * 255;
    data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size * 2, size * 2);
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

class Puffs {
  constructor(scene, additive) {
    this.n = 0;
    this.items = Array.from({ length: MAX }, () => ({ life: 0 }));
    this.geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.data = new THREE.BufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); // colour + alpha
    this.size = new THREE.BufferAttribute(new Float32Array(MAX * 2), 2).setUsage(THREE.DynamicDrawUsage); // size, seed
    this.geo.setAttribute('position', this.pos).setAttribute('data', this.data).setAttribute('size', this.size);
    this.u = { scale: { value: 500 }, puffs: { value: additive ? null : puffTexture() } };
    this.mesh = new THREE.Points(this.geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: this.u,
      vertexShader: 'attribute vec4 data; attribute vec2 size; uniform float scale; varying vec4 vC; varying float vS; void main(){ vC = data; vS = size.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(size.x * scale / -mv.z, 380.0); }',
      fragmentShader: additive
        ? 'varying vec4 vC; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(1.0 - d, 0.0), 2.2); gl_FragColor = vec4(vC.rgb * (0.6 + a), a * vC.a);\n#include <colorspace_fragment>\n}'
        : `varying vec4 vC; varying float vS; uniform sampler2D puffs;
           void main(){ vec2 cell = vec2(mod(floor(vS * 4.0), 2.0), floor(vS * 2.0)); vec2 k = texture2D(puffs, (clamp(gl_PointCoord, 0.02, 0.98) + cell) * 0.5).rg;
             gl_FragColor = vec4(vC.rgb * k.r * 1.5, k.g * vC.a);
             #include <colorspace_fragment>
           }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
  }

  spawn(p) { const it = this.items[this.n = (this.n + 1) % MAX]; Object.assign(it, { vx: 0, vy: 0, vz: 0, g: 0, drag: 1, grow: 0, r: 1, gg: 1, b: 1, alpha: 1, seed: Math.random() }, p); it.max = it.life; }

  update(dt) {
    let k = 0;
    for (const p of this.items) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag; p.vy = p.vy * drag - p.g * dt; p.vz *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.size += p.grow * dt;
      const f = p.life / p.max;
      this.pos.setXYZ(k, p.x, p.y, p.z);
      this.data.setXYZW(k, p.r, p.gg, p.b, p.alpha * Math.min(1, f * 2) * Math.min(1, (1 - f) * 12 + 0.15));
      this.size.setXY(k, p.size, p.seed);
      k++;
    }
    this.geo.setDrawRange(0, k);
    this.mesh.visible = k > 0;
    if (k) for (const a of [this.pos, this.data, this.size]) a.needsUpdate = true;
  }
}

const SHARDS = 170;

export class Fx {
  constructor(scene) {
    this.dust = new Puffs(scene, false);
    this.sparks = new Puffs(scene, true);

    const geo = new THREE.IcosahedronGeometry(1, 0), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 0.65 + 0.6 * Math.abs(Math.sin(p.getX(i) * 9 + p.getY(i) * 5 + p.getZ(i) * 3)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.7, p.getZ(i) * k); }
    geo.computeVertexNormals();
    this.shards = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1, flatShading: true }), SHARDS);
    this.shards.frustumCulled = false;
    this.shards.setColorAt(0, new THREE.Color());
    this.shards.count = 0;
    scene.add(this.shards);
    this.bits = Array.from({ length: SHARDS }, () => ({ life: 0, q: new THREE.Quaternion(), axis: new THREE.Vector3(), c: new THREE.Color() }));
    this.bn = 0;

    // Laser level: a thin red sheet of light and the line it draws on the roof.
    const laser = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { on: { value: 1 }, hit: { value: 0 } }, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform float on, hit; void main(){ float x = abs(vUv.x - 0.5) * 2.0; float core = smoothstep(0.17, 0.05, x), glow = pow(1.0 - x, 2.5) * 0.45;
        vec3 c = mix(vec3(1.0, 0.02, 0.01), vec3(0.10, 1.0, 0.25), hit); gl_FragColor = vec4(mix(c, vec3(1.0), core * 0.35), min(core + glow, 1.0) * on * smoothstep(0.0, 0.25, vUv.y) * (0.35 + 0.65 * (1.0 - vUv.y)));
        #include <colorspace_fragment>
      }`,
    });
    this.beam = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 1).translate(0, -0.5, 0), laser);
    const flat = laser.clone();
    flat.fragmentShader = laser.fragmentShader.replace('smoothstep(0.0, 0.25, vUv.y) * (0.35 + 0.65 * (1.0 - vUv.y))', '1.0');
    this.line = new THREE.Mesh(new THREE.PlaneGeometry(0.24, WIDTH).rotateX(-Math.PI / 2), flat);
    this.beam.renderOrder = this.line.renderOrder = 4;
    scene.add(this.beam, this.line);

    // Soft contact shadow of the hanging floor on the roof below.
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { a: { value: 0 }, l: { value: 0 }, r: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vUv; uniform float a, l, r; void main(){ float e = 0.09; float s = smoothstep(l - e, l + e, vUv.x) * smoothstep(r + e, r - e, vUv.x); gl_FragColor = vec4(0.0, 0.0, 0.0, s * a); }',
    }));
    this.shadow.renderOrder = 3;
    scene.add(this.shadow);

    // Marks the side of a leaning roof where the next floor brings it back.
    this.aid = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time: { value: 0 } },
      vertexShader: 'varying vec3 vP, vN; void main(){ vP = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vP, vN; uniform float time; void main(){ if (vN.y > 0.5) discard;
        float k = vN.y < -0.5 ? 0.85 : 0.75 * pow(1.0 - vP.y, 1.6); gl_FragColor = vec4(0.02, 0.85, 0.16, k * (0.7 + 0.3 * sin(time * 5.0)));
        #include <colorspace_fragment>
      }`,
    }));
    this.aid.renderOrder = 3;
    this.aid.visible = false;
    scene.add(this.aid);

    // Flash that runs round the joint on a Perfect.
    this.ring = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 1 }, c: { value: new THREE.Color(0xffc04d) } },
      vertexShader: 'varying float vY; varying vec3 vN; void main(){ vY = position.y; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float vY; varying vec3 vN; uniform float k; uniform vec3 c; void main(){ if (abs(vN.y) > 0.5) discard; float band = pow(1.0 - abs(vY) * 2.0, 2.5); gl_FragColor = vec4(c * 1.6, band * (1.0 - k) * (1.0 - k)); \n#include <colorspace_fragment>\n}',
    }));
    this.ring.visible = false;
    this.ring.renderOrder = 6;
    scene.add(this.ring);
    this.m = new THREE.Matrix4(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.dq = new THREE.Quaternion();
  }

  setScale(px) { this.dust.u.scale.value = this.sparks.u.scale.value = px; }

  // Dust pushed out sideways when a floor lands.
  puff(x, y, power = 1, w = WIDTH) {
    const n = Math.round(8 + 14 * power);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = w / 2 / Math.max(Math.abs(c), Math.abs(s)), v = (0.8 + Math.random() * 1.6) * power;
      this.dust.spawn({ x: x + c * k, y: y + 0.04, z: s * k, vx: c * v, vy: 0.1 + Math.random() * 0.4, vz: s * v, drag: 2.6, size: 0.25 + Math.random() * 0.3, grow: 0.7, life: 0.5 + Math.random() * 0.6, r: 0.78, gg: 0.72, b: 0.65, alpha: 0.3 });
    }
  }

  spray(x, y, z, n, { color = [1, 0.7, 0.25], speed = 4, up = 2, life = 0.7, size = 0.12, g = 9 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
      this.sparks.spawn({ x, y, z, vx: Math.cos(a) * v, vy: up * (0.2 + Math.random()), vz: Math.sin(a) * v, g, drag: 0.8, size: size * (0.6 + Math.random() * 0.8), life: life * (0.5 + Math.random()), r: color[0], gg: color[1], b: color[2] });
    }
  }

  perfect(x, y, a, w, combo) {
    this.ring.visible = true;
    this.ringAt = { x, y, a, w, t: 0, size: 1 + Math.min(combo, 8) * 0.05 };
    for (const s of [-1, 1]) for (const z of [-1, 1]) this.spray(x + s * w / 2, y, z * w / 2, 3 + Math.min(combo, 6), { speed: 2.4, up: 2.2, size: 0.1 });
  }

  // Welding sparks at the corners of one joint.
  weld(x, y, w) {
    for (const s of [-1, 1]) {
      this.spray(x + s * w / 2, y, w / 2, 9, { color: [1, 0.86, 0.6], speed: 3, up: 1.6, life: 0.6, size: 0.1 });
      this.sparks.spawn({ x: x + s * w / 2, y, z: w / 2 + 0.05, size: 1.5, life: 0.22, r: 0.75, gg: 0.85, b: 1, alpha: 0.9 });
    }
  }

  break(x, y, z, kind, n = 26, vx = 0, vy = 0) {
    const look = { glass: [0.3, 0.58, 0.68], ice: [0.72, 0.9, 1], timber: [0.62, 0.45, 0.28], brick: [0.5, 0.22, 0.16], steel: [0.45, 0.2, 0.14], garden: [0.3, 0.42, 0.2], gold: [0.95, 0.7, 0.25] }[kind] || [0.62, 0.6, 0.56];
    for (let i = 0; i < n; i++) {
      const b = this.bits[this.bn = (this.bn + 1) % SHARDS];
      b.x = x + (Math.random() - 0.5) * 2; b.y = y + Math.random() * 0.7; b.z = z + (Math.random() - 0.5) * 2;
      b.vx = vx + (Math.random() - 0.5) * 5; b.vy = vy + Math.random() * 3.5; b.vz = (Math.random() - 0.3) * 5;
      b.size = (kind === 'glass' ? 0.17 : 0.1) * (0.5 + Math.random() * 1.3);
      b.thin = kind === 'glass' ? 0.1 : 1; // glass breaks into flat splinters
      b.life = 2.6; b.spin = 3 + Math.random() * 9;
      b.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      const k = 0.75 + Math.random() * 0.4;
      b.c.setRGB(look[0] * k, look[1] * k, look[2] * k);
    }
  }

  cloud(x, y, z, n = 10, size = 1) {
    for (let i = 0; i < n; i++) this.dust.spawn({ x: x + (Math.random() - 0.5) * 2, y: y + Math.random(), z: z + (Math.random() - 0.5) * 2, vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.2) * 1.6, vz: (Math.random() - 0.5) * 3, drag: 1.4, size: size * (0.7 + Math.random()), grow: 1.5, life: 1 + Math.random() * 1.2, r: 0.7, gg: 0.65, b: 0.6, alpha: 0.34 });
  }

  // from: bottom of the hanging floor. roof: where the beam lands, or null if it misses.
  guide(on, x, y, roof, z, aligned) {
    const show = on && x !== null;
    this.beam.visible = show;
    this.line.visible = show && !!roof;
    this.shadow.visible = show && !!roof;
    if (!show) return;
    const end = roof ? roof.y : y - 5;
    this.beam.position.set(x, y, z / 2 + 0.01);
    this.beam.scale.set(1, Math.max(0.01, y - end), 1);
    this.beam.material.uniforms.hit.value = aligned;
    if (roof) {
      this.line.position.set(x, roof.y + 0.012, 0);
      this.line.rotation.z = roof.a;
      this.line.scale.set(1, 1, z / WIDTH);
      this.line.material.uniforms.hit.value = aligned;
      this.shadow.position.set(roof.x, roof.y + 0.008, 0);
      this.shadow.rotation.z = roof.a;
      this.shadow.scale.set(z, 1, z);
      const d = (x - roof.x) / z, u = this.shadow.material.uniforms;
      u.l.value = d; u.r.value = 1 + d; u.a.value = 0.42 * Math.max(0, 1 - (y - roof.y) / 4);
    }
  }

  // side: -1 or 1, or 0 for none.
  showAid(side, roof, w, dt) {
    this.aid.visible = !!side;
    if (!side) return;
    this.aid.material.uniforms.time.value += dt;
    const x = side * w * 0.27;
    this.aid.position.set(roof.x + x * Math.cos(roof.a), roof.y + x * Math.sin(roof.a) + 0.016, 0);
    this.aid.rotation.z = roof.a;
    this.aid.scale.set(w * 0.42, 0.9, w * 0.96);
  }

  // Bits and dust shaken off one edge.
  crumble(x, y, w) {
    const z = (Math.random() - 0.3) * w;
    for (let i = 0; i < 3; i++) this.dust.spawn({ x, y: y + Math.random() * 0.5, z, vx: (Math.random() - 0.5) * 0.8, vy: -0.4, vz: 0.3, g: 1.6, drag: 1.2, size: 0.35 + Math.random() * 0.45, grow: 0.9, life: 0.9 + Math.random() * 0.7, r: 0.66, gg: 0.6, b: 0.53, alpha: 0.6 });
    this.break(x, y, z, 'concrete', 2);
  }

  update(dt, camera) {
    this.dust.update(dt);
    this.sparks.update(dt);
    if (this.ring.visible) {
      const r = this.ringAt;
      r.t += dt * 2.2;
      if (r.t >= 1) this.ring.visible = false;
      const g = r.w + 0.06 + r.t * 0.55 * r.size;
      this.ring.position.set(r.x, r.y, 0);
      this.ring.rotation.z = r.a;
      this.ring.scale.set(g, 0.32 * r.size, g);
      this.ring.material.uniforms.k.value = Math.min(1, r.t);
    }
    let k = 0;
    for (const b of this.bits) {
      if (b.life <= 0) continue;
      b.life -= dt;
      b.vy -= 14 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      b.q.multiply(this.dq.setFromAxisAngle(b.axis, b.spin * dt));
      this.shards.setMatrixAt(k, this.m.compose(this.v.set(b.x, b.y, b.z), b.q, this.s.set(1, 1 + (1 - b.thin) * 0.6, b.thin).multiplyScalar(b.size * Math.min(1, b.life * 3))));
      this.shards.setColorAt(k++, b.c);
    }
    this.shards.count = k;
    this.shards.visible = k > 0;
    if (k) { this.shards.instanceMatrix.needsUpdate = true; this.shards.instanceColor.needsUpdate = true; }
    if (camera) this.beam.rotation.y = Math.atan2(camera.position.x - this.beam.position.x, camera.position.z - this.beam.position.z);
  }

  clear() {
    for (const p of [...this.dust.items, ...this.sparks.items, ...this.bits]) p.life = 0;
    this.ring.visible = false;
  }
}
