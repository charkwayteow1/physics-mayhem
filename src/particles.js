// Soft billboard particles (dust, smoke, fire, sparks) rendered as one Points draw call per blend mode.
import * as THREE from 'three';

function softTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  // Billowing puff: a few big lobes for the silhouette, then many small ones for cauliflower detail.
  const blob = (x, y, r, a) => {
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(255,255,255,${a})`);
    grd.addColorStop(0.6, `rgba(255,255,255,${a * 0.45})`);
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
  };
  for (let i = 0; i < 9; i++) {
    const a = Math.random() * Math.PI * 2, d = Math.random() * s * 0.16;
    blob(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, s * (0.2 + Math.random() * 0.14), 0.3);
  }
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * s * 0.3;
    blob(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, s * (0.05 + Math.random() * 0.07), 0.22);
  }
  // Fade the square's corners so no lobe gets clipped by the sprite edge.
  g.globalCompositeOperation = 'destination-in';
  const m = g.createRadialGradient(s / 2, s / 2, s * 0.3, s / 2, s / 2, s * 0.5);
  m.addColorStop(0, 'rgba(0,0,0,1)');
  m.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = m;
  g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  return t;
}

const VERT = `
  attribute float size;
  attribute float alpha;
  attribute vec3 color;
  attribute float rot;
  varying float vAlpha;
  varying vec3 vColor;
  varying float vRot;
  uniform float scale;
  #include <fog_pars_vertex>
  void main() {
    vAlpha = alpha;
    vColor = color;
    vRot = rot;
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
  varying float vAlpha;
  varying vec3 vColor;
  varying float vRot;
  #include <fog_pars_fragment>
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float s = sin(vRot), co = cos(vRot);
    vec2 uv = vec2(c.x * co - c.y * s, c.x * s + c.y * co) + 0.5;
    vec4 t = texture2D(map, uv);
    // Cheap volume shading for smoke: lit from above, dense cores darker than wispy edges.
    float shade = mix(1.0, (1.12 - c.y * 0.7) * mix(1.1, 0.78, smoothstep(0.1, 0.7, t.a)), lit);
    gl_FragColor = vec4(vColor * intensity * shade, t.a * vAlpha);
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
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('rot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: tex }, scale: { value: 600 }, intensity: { value: blending === THREE.AdditiveBlending ? 8 : 1 }, lit: { value: blending === THREE.AdditiveBlending ? 0 : 1 } }]),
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
    const tex = softTexture();
    this.smoke = new Layer(scene, 1500, THREE.NormalBlending, tex);
    this.fire = new Layer(scene, 1200, THREE.AdditiveBlending, tex);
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

  explosion(p, radius) {
    // Fireball core
    for (let i = 0; i < 20; i++) {
      const d = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize();
      const sp = radius * (1.2 + Math.random() * 2.2);
      this.emit('fire', {
        x: p.x, y: p.y, z: p.z, vx: d.x * sp, vy: d.y * sp + 1, vz: d.z * sp,
        size: radius * (0.5 + Math.random() * 0.5), grow: 1.2, life: 0.3 + Math.random() * 0.3,
        alpha: 0.17, r: 1, g: 0.6, b: 0.22, r2: 0.55, g2: 0.08, b2: 0.0, drag: 4.5, lift: 2, fadeIn: 0.02,
      });
    }
    // Sparks
    for (let i = 0; i < 30; i++) {
      const d = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize();
      const sp = radius * (3 + Math.random() * 5);
      this.emit('fire', {
        x: p.x, y: p.y, z: p.z, vx: d.x * sp, vy: d.y * sp, vz: d.z * sp,
        size: 0.12 + Math.random() * 0.12, grow: 0, life: 0.6 + Math.random() * 0.8,
        alpha: 1, r: 1, g: 0.75, b: 0.35, r2: 1, g2: 0.3, b2: 0.05, drag: 0.8, lift: -9, fadeIn: 0.01,
      });
    }
    // Rolling smoke
    for (let i = 0; i < 22; i++) {
      const d = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).normalize();
      const sp = radius * (0.5 + Math.random() * 1.4);
      const k = 0.06 + Math.random() * 0.08;
      this.emit('smoke', {
        x: p.x + d.x, y: p.y + d.y, z: p.z + d.z, vx: d.x * sp, vy: d.y * sp + 1.2, vz: d.z * sp,
        size: radius * (0.6 + Math.random() * 0.6), grow: 2.4, life: 2.5 + Math.random() * 2.5,
        alpha: 0.8, r: k * 1.1, g: k, b: k * 0.9, r2: 0.24, g2: 0.22, b2: 0.2, drag: 1.6, lift: 1.4, fadeIn: 0.25,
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
        n++;
      }
      L.geo.setDrawRange(0, n);
      for (const k of ['position', 'size', 'alpha', 'color', 'rot']) L.geo.attributes[k].needsUpdate = true;
    }
  }

  clear() {
    this.smoke.list.length = 0;
    this.fire.list.length = 0;
  }
}
