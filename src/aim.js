// Aiming guide: a smooth ribbon that follows the shot's flight path and a landing marker.
// The ribbon keeps the same thickness on screen near and far, with a soft dark edge so it reads
// against both snow and night sky, and light runs along it toward the target.
import * as THREE from 'three';

const VERT = `
  attribute vec3 before, after;
  attribute float side, along;
  uniform vec2 view;
  uniform float width, count;
  varying float vSide, vAlong;
  vec2 onScreen(vec3 p, out vec4 clip) {
    clip = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    return clip.xy / max(clip.w, 0.05) * view;
  }
  void main() {
    vSide = side; vAlong = along;
    vec4 c, tmp;
    onScreen(position, c);
    vec2 d = onScreen(after, tmp) - onScreen(before, tmp);
    d = length(d) > 0.001 ? normalize(d) : vec2(0.0, 1.0);
    // Slightly wider at the cannon, narrowing into the target.
    float w = width * mix(1.35, 0.7, smoothstep(0.0, 1.0, along / count));
    c.xy += vec2(-d.y, d.x) * side * w / view * c.w;
    gl_Position = c;
  }
`;

const FRAG = `
  uniform vec3 color;
  uniform float opacity, time, flow;
  uniform float count;
  varying float vSide, vAlong;
  void main() {
    float t = vAlong / max(count, 1.0);
    float e = abs(vSide);
    float aa = fwidth(vSide);
    float core = 1.0 - smoothstep(0.5 - aa, 0.5 + aa, e);
    float edge = (1.0 - smoothstep(0.5, 1.0, e)) * 0.38;
    float run = pow(0.5 + 0.5 * cos((t * 3.0 - time * 1.1) * 6.2832), 6.0) * flow;
    vec3 col = mix(vec3(0.0), color * (1.0 + 1.6 * run), core);
    float a = max(edge, core * mix(1.0, 0.72 + 0.28 * run, flow));
    // Fade in from the cannon, and stop just short of the marker.
    a *= smoothstep(0.0, 0.1, t) * (1.0 - smoothstep(0.95, 1.0, t) * flow);
    gl_FragColor = vec4(col, a * opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class PathRibbon {
  constructor(scene, max, { color, opacity = 1, width = 5, flow = 1 }) {
    this.max = max;
    const g = this.geo = new THREE.BufferGeometry();
    const attr = (name, size) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(max * 2 * size), size));
    attr('position', 3); attr('before', 3); attr('after', 3); attr('side', 1); attr('along', 1);
    const index = [];
    for (let i = 0; i < max; i++) {
      g.attributes.side.array.set([-1, 1], i * 2);
      g.attributes.along.array.set([i, i], i * 2);
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    }
    g.setIndex(index);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        view: { value: new THREE.Vector2(1, 1) }, width: { value: width }, color: { value: new THREE.Color(color) },
        opacity: { value: opacity }, time: { value: 0 }, flow: { value: flow }, count: { value: 1 },
      },
      vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 4;
    scene.add(this.mesh);
  }

  set(points) {
    const n = Math.min(points.length, this.max), a = this.geo.attributes;
    const put = (attr, i, p) => { p.toArray(attr.array, i * 6); p.toArray(attr.array, i * 6 + 3); };
    for (let i = 0; i < n; i++) {
      put(a.position, i, points[i]);
      put(a.before, i, points[Math.max(0, i - 1)]);
      put(a.after, i, points[Math.min(n - 1, i + 1)]);
    }
    for (const k of ['position', 'before', 'after']) a[k].needsUpdate = true;
    this.geo.setDrawRange(0, Math.max(0, n - 1) * 6);
    this.mat.uniforms.count.value = Math.max(1, n - 1);
  }

  setView(w, h) { this.mat.uniforms.view.value.set(w / 2, h / 2); }
}

// Landing marker: a fine ring with four ticks and a centre dot, always facing the player and
// always the same size on screen.
export class AimMarker {
  constructor(scene) {
    this.mat = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(1, 1, 1) }, spin: { value: 0 }, pulse: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform vec3 color; uniform float spin, pulse; varying vec2 vP;
        float band(float d, float w) { float aa = fwidth(d); return 1.0 - smoothstep(w - aa, w + aa, abs(d)); }
        void main() {
          float r = length(vP), a = atan(vP.y, vP.x) + spin;
          float q = abs(fract(a / 1.5708) - 0.5) * 1.5708 * r; // distance to the nearest gap, four per turn
          float R = 0.6 + 0.05 * pulse;
          float ring = band(r - R, 0.045) * smoothstep(0.07, 0.11, q);
          float tick = band(q, 0.03) * step(R - 0.12, r) * step(r, R + 0.2);
          float mark = max(max(ring, tick), 1.0 - smoothstep(0.06, 0.09, r));
          float halo = (1.0 - smoothstep(0.04, 0.2, abs(r - R))) * 0.34 + (1.0 - smoothstep(0.06, 0.2, r)) * 0.34;
          gl_FragColor = vec4(color * mark, max(mark, halo * (1.0 - smoothstep(0.85, 1.0, r))));
          if (gl_FragColor.a < 0.01) discard;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthTest: false, depthWrite: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat);
    this.mesh.renderOrder = 10;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  update(target, camera, time, onTarget, color) {
    const m = this.mesh;
    m.position.copy(target);
    m.quaternion.copy(camera.quaternion);
    // About 1/15 of the screen height at any distance.
    m.scale.setScalar(Math.max(0.4, camera.position.distanceTo(target) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.135));
    this.mat.uniforms.color.value.copy(color);
    this.mat.uniforms.spin.value = onTarget ? time * 0.5 : 0.7854;
    this.mat.uniforms.pulse.value = onTarget ? Math.sin(time * 4) : 0;
  }
}
