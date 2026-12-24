// What a storm looks like up close: rain that slants with the wind, and lightning behind the tower.
import * as THREE from 'three';

const DROPS = 340, JOINTS = 16;

export class Weather {
  constructor(scene) {
    // Every drop is a thin streak that falls through a box around the tower and starts again at the top, all in the vertex shader.
    const at = new Float32Array(DROPS * 4 * 4), corner = new Float32Array(DROPS * 4 * 2), index = [];
    for (let i = 0; i < DROPS; i++) {
      const seed = [Math.random(), Math.random(), Math.random(), 0.75 + Math.random() * 0.5];
      for (let k = 0; k < 4; k++) { at.set(seed, (i * 4 + k) * 4); corner.set([k % 2 ? 1 : -1, k >> 1], (i * 4 + k) * 2); }
      index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    }
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 12), 3)).setAttribute('at', new THREE.BufferAttribute(at, 4)).setAttribute('corner', new THREE.BufferAttribute(corner, 2)).setIndex(index);
    this.u = { time: { value: 0 }, slant: { value: 0 }, strength: { value: 0 } };
    this.rain = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: /* glsl */`
        attribute vec4 at; attribute vec2 corner; uniform float time, slant; varying float vA;
        void main(){
          float fall = fract(at.y - time * at.w * 1.15);
          vec3 p = vec3((at.x - 0.5) * 26.0 + slant * fall * -9.0, (fall - 0.45) * 26.0, (at.z - 0.6) * 24.0);
          vec4 mv = modelViewMatrix * vec4(p + vec3(slant * -0.31, 0.9, 0.0) * corner.y * at.w, 1.0);
          mv.x += corner.x * 0.015; vA = corner.y;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'varying float vA; uniform float strength; void main(){ gl_FragColor = vec4(0.80, 0.87, 0.95, strength * 0.85 * (1.0 - vA * 0.8)); }',
    }));

    this.points = Array.from({ length: JOINTS + 1 }, () => new THREE.Vector2());
    const bolt = new THREE.BufferGeometry(), strip = [];
    bolt.setAttribute('position', new THREE.BufferAttribute(new Float32Array((JOINTS + 1) * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < JOINTS; i++) strip.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    bolt.setIndex(strip);
    this.bolt = new THREE.Mesh(bolt, new THREE.MeshBasicMaterial({ color: 0xeaf3ff, transparent: true, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }));
    for (const m of [this.rain, this.bolt]) { m.frustumCulled = false; m.visible = false; m.renderOrder = 4; scene.add(m); }
    this.light = 0; // 1 at the moment of a strike
  }

  // A jagged line from the clouds down to the skyline, off to one side so it never crosses the tower.
  strike(camera, side = Math.random() < 0.5 ? -1 : 1) {
    const p = this.bolt.geometry.attributes.position;
    let x = 0;
    this.points.forEach((v, i) => { v.set(x, 46 - (i / JOINTS) * 62); x += (Math.random() - 0.5) * 6.5; });
    this.points.forEach((v, i) => { const w = 0.34 * (1.15 - i / JOINTS); p.setXYZ(i * 2, v.x - w, v.y, 0); p.setXYZ(i * 2 + 1, v.x + w, v.y, 0); });
    p.needsUpdate = true;
    const away = new THREE.Vector3(side * (11 + Math.random() * 7), 4, -110).applyQuaternion(camera.quaternion);
    this.bolt.position.copy(camera.position).add(away);
    this.bolt.quaternion.copy(camera.quaternion);
    this.light = 1;
  }

  update(dt, y, gloom, gust) {
    this.rain.visible = gloom > 0.35;
    this.rain.position.y = y;
    this.u.time.value += dt;
    this.u.slant.value += (gust - this.u.slant.value) * Math.min(1, dt * 3);
    this.u.strength.value = Math.max(0, (gloom - 0.35) / 0.65);
    this.light = Math.max(0, this.light - dt * 3.4);
    this.bolt.visible = this.light > 0.05;
    this.bolt.material.opacity = Math.min(1, this.light * 1.6);
  }
}
