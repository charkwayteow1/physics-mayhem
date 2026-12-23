// A flock of gulls wheeling behind the tower, from the street up to the evening sky. One draw call:
// the wings beat and the birds fly in the vertex shader.
import * as THREE from 'three';
import { rng } from './rng.js';

const COUNT = 11;

export class Birds {
  constructor(scene, shared) {
    // Seen from above, nose towards +z. y is lift that follows the wing beat.
    const wing = s => [0, 0, 0.16, 0, 0, -0.12, 0.34 * s, 0.03, 0.02, 0.34 * s, 0.03, 0.02, 0, 0, -0.12, 0.4 * s, 0.02, -0.12, 0.34 * s, 0.03, 0.02, 0.4 * s, 0.02, -0.12, 0.86 * s, 0, -0.2];
    const body = [0, 0.03, 0.34, 0.05, 0, 0.08, -0.05, 0, 0.08, 0.05, 0, 0.08, 0, 0.02, -0.34, -0.05, 0, 0.08, 0, 0.02, -0.26, 0.09, 0, -0.42, -0.09, 0, -0.42];
    const geo = new THREE.InstancedBufferGeometry(), r = rng(12);
    geo.setAttribute('position', new THREE.Float32BufferAttribute([...wing(1), ...wing(-1), ...body], 3));
    // radius, height, phase, speed of each bird's circle
    geo.setAttribute('path', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: COUNT }, (_, i) => [6 + r() * 6, r() * 5 - 1, i * 0.21 + r() * 0.3, 0.16 + r() * 0.015]).flat()), 4));
    geo.instanceCount = COUNT;
    this.u = { ...shared, base: { value: 0 }, opacity: { value: 1 } };
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.DoubleSide, transparent: true,
      vertexShader: /* glsl */`
        attribute vec4 path; uniform float time, base; varying float vWing; varying float vDist;
        void main(){
          float a = time * path.w + path.z, beat = sin(time * 9.0 + path.z * 40.0) * smoothstep(-0.2, 0.5, sin(time * 0.7 + path.z * 9.0));
          vec3 p = position * 1.0; float x = abs(p.x);
          p.y += beat * x * 0.75 + x * 0.12; vWing = x;
          float bank = 0.35; p.xy = mat2(cos(bank), -sin(bank), sin(bank), cos(bank)) * p.xy;
          vec3 at = vec3(cos(a) * path.x * 1.5, base + path.y + sin(time * 0.4 + path.z * 7.0) * 0.6, sin(a) * path.x * 0.7 - 11.0);
          vec2 f = normalize(vec2(-sin(a) * 1.5, cos(a) * 0.7)); // the way it is flying
          at += vec3(f.y * p.x + f.x * p.z, p.y, -f.x * p.x + f.y * p.z);
          vec4 mv = viewMatrix * vec4(at, 1.0); vDist = length(mv.xyz); gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        varying float vWing, vDist; uniform vec3 haze; uniform float opacity, night;
        void main(){
          vec3 c = mix(vec3(0.62, 0.65, 0.68), vec3(0.09, 0.10, 0.12), smoothstep(0.34, 0.5, vWing)) * (1.0 - 0.75 * night);
          gl_FragColor = vec4(mix(c, haze, clamp(vDist / 260.0, 0.0, 0.6)), opacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  update(y, metres) {
    const o = 1 - THREE.MathUtils.smoothstep(metres, 125, 150);
    this.mesh.visible = o > 0.01;
    this.u.opacity.value = o;
    this.u.base.value = y + 4.5;
  }
}
