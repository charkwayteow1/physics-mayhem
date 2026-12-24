// Atmosphere and terrain: physical sky, image-based lighting, sea of clouds, rock mesas, grass, floating rocks.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './rng.js';
import { NOISE2 } from './glsl.js';

export const THEMES = [
  { name: 'Sky Islands', elevation: 34, azimuth: 150, turbidity: 2.2, rayleigh: 1.9, mie: 0.005, mieG: 0.8, exposure: 0.44, fog: 0xa8c3e2, ground: 0x6f9a3e, rock: 0x9c8f80, sun: 0xfff0dc, sunI: 3.4, hemiSky: 0xc4dcff, hemiGround: 0x5b5040, hemiI: 0.55, cloud: 0xffffff, cloudShadow: 0x9fb2cc, water: true , dust: 1.0 },
  { name: 'Golden Hour', elevation: 7, azimuth: 205, turbidity: 7, rayleigh: 2.2, mie: 0.008, mieG: 0.86, exposure: 0.42, fog: 0xd9a27c, ground: 0xa99550, rock: 0xb3805c, sun: 0xffb877, sunI: 3.0, hemiSky: 0xffc9a0, hemiGround: 0x4a3426, hemiI: 0.5, cloud: 0xffe2c4, cloudShadow: 0xa0707a, water: true , dust: 0.7 },
  { name: 'Frost Ridge', elevation: 24, azimuth: 120, turbidity: 9, rayleigh: 0.7, mie: 0.015, mieG: 0.8, exposure: 0.3, fog: 0xc4cfdd, ground: 0xeef3f8, rock: 0x8994a3, sun: 0xffffff, sunI: 2.8, hemiSky: 0xdfe9f7, hemiGround: 0x7d8796, hemiI: 0.7, cloud: 0xffffff, cloudShadow: 0xaab6c8, snow: true , dust: 0.95 },
  { name: 'Ash Wastes', elevation: 4, azimuth: 250, turbidity: 16, rayleigh: 3.4, mie: 0.03, mieG: 0.9, exposure: 0.47, fog: 0x7e4b38, ground: 0x4f4640, rock: 0x4a3c36, sun: 0xff7b47, sunI: 2.6, hemiSky: 0xd07a5a, hemiGround: 0x3a2820, hemiI: 0.62, cloud: 0x8a5a4a, cloudShadow: 0x2a1614, embers: true , dust: 0.38, grade: { curve: 0.12, sat: 0.98, black: 0.01 } },
  { name: 'Blue Hour', elevation: 4, azimuth: 300, turbidity: 3, rayleigh: 3, mie: 0.004, mieG: 0.75, exposure: 0.8, fog: 0x5a6890, ground: 0x6a8a62, rock: 0x7a7684, sun: 0xffb090, sunI: 2.3, hemiSky: 0x9fb0e0, hemiGround: 0x5a5670, hemiI: 1.9, cloud: 0xb8a8c8, cloudShadow: 0x404a70, water: true , dust: 0.42, windows: 0.22 },
  { name: 'Storm Front', elevation: 26, azimuth: 170, turbidity: 20, rayleigh: 0.35, mie: 0.05, mieG: 0.7, exposure: 0.36, fog: 0x6b737e, ground: 0x3f5238, rock: 0x6a6a70, sun: 0xd8dde6, sunI: 1.3, hemiSky: 0xa4aebc, hemiGround: 0x2e3236, hemiI: 0.95, cloud: 0x8c94a0, cloudShadow: 0x454c58, rain: true, water: true, dust: 0.55 },
  // Night: the sky shader's sun sits below the horizon for a deep blue dome; the light is the moon.
  { name: 'Moonlight', night: true, skyElevation: -2.6, elevation: 36, azimuth: 215, turbidity: 2, rayleigh: 3.5, mie: 0.003, mieG: 0.8, exposure: 1.0, envI: 2.2, fog: 0x1c2640, ground: 0x587a50, rock: 0x7a7a8c, sun: 0xb0c6ff, sunI: 3.4, hemiSky: 0x6a7eb8, hemiGround: 0x1c1c2a, hemiI: 2.4, cloud: 0x46557a, cloudShadow: 0x121a30, water: true, dust: 0.32 },
  // Polar night: no moon, the aurora is the show. Cold green-tinted fill light from the curtains.
  { name: 'Aurora', night: true, aurora: true, skyElevation: -3.2, elevation: 30, azimuth: 40, turbidity: 2, rayleigh: 3.2, mie: 0.003, mieG: 0.8, exposure: 1.0, envI: 2.0, fog: 0x15262e, ground: 0xdfe8ee, rock: 0x6c7480, sun: 0xc4ecf0, sunI: 3.1, hemiSky: 0x7896b4, hemiGround: 0x1a1c2a, hemiI: 2.3, cloud: 0x3a6462, cloudShadow: 0x0e1a24, snow: true, dust: 0.3 },
];

const perlin = new ImprovedNoise();
const n3 = (x, y, z) => perlin.noise(x, y, z);

// Around a low sun the sky model gives values hundreds of times brighter than the level. They set off
// the glow effect over the whole screen and hid the structures, so roll the sky off to a bright but
// readable peak (relative to the theme's exposure) and draw the sun as a small disc on top.
const SKY_PEAK = 0.95;
function tameSky(mat) {
  mat.uniforms.skyMax = { value: 2 };
  mat.uniforms.discOn = { value: 1 };
  mat.uniforms.showSunDisc.value = 0;
  const out = 'gl_FragColor = vec4( texColor, 1.0 );';
  if (!mat.fragmentShader.includes(out)) throw new Error('three.js Sky shader changed: update tameSky');
  mat.fragmentShader = 'uniform float skyMax, discOn;\n' + mat.fragmentShader.replace(out, `
    float peak = max( max( texColor.r, texColor.g ), texColor.b ), knee = skyMax * 0.5;
    if ( peak > knee ) texColor *= ( knee + ( skyMax - knee ) * ( 1.0 - exp( ( knee - peak ) / ( skyMax - knee ) ) ) ) / peak;
    texColor += vec3( 1.0, 0.86, 0.66 ) * skyMax * 5.0 * smoothstep( 0.99965, 0.9998, cosTheta ) * discOn;
    ${out}`);
}

export class Environment {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.sunDir = new THREE.Vector3();

    this.sky = new Sky();
    this.sky.scale.setScalar(4000);
    tameSky(this.sky.material);
    scene.add(this.sky);

    this.envScene = new THREE.Scene();
    this.envSky = new Sky();
    this.envSky.scale.setScalar(4000);
    tameSky(this.envSky.material);
    this.envSky.material.uniforms.discOn.value = 0;
    this.envScene.add(this.envSky);
    this.pmrem = new THREE.PMREMGenerator(renderer);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.5);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.0002;
    this.sun.shadow.normalBias = 0.025;
    this.sun.shadow.radius = 3;
    scene.add(this.sun);
    scene.add(this.sun.target);

    scene.fog = new THREE.FogExp2(0xa8c3e2, 0.0055);

    // Sun glare
    const flareTex = (stops, size = 256) => {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      stops.forEach(([o, col]) => grd.addColorStop(o, col));
      g.fillStyle = grd;
      g.fillRect(0, 0, size, size);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const core = flareTex([[0, 'rgba(255,255,240,1)'], [0.08, 'rgba(255,240,200,0.8)'], [0.3, 'rgba(255,200,140,0.15)'], [1, 'rgba(255,180,120,0)']]);
    // A soft glow behind everything: blocks in front of the sun stay readable.
    this.flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: core, color: new THREE.Color(0.75, 0.7, 0.62), fog: false, depthWrite: false, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending }));
    this.flare.scale.setScalar(1300);
    scene.add(this.flare);
    this.makeNightSky(flareTex);
    this.makeCloudSea();
    this.time = 0;
    this.embers = [];
    this.puffs = makePuffs();
    scene.add(this.puffs);
    this.snow = makeSnow();
    this.snow.visible = false;
    scene.add(this.snow);
    this.rain = makeSnow(true);
    this.rain.visible = false;
    scene.add(this.rain);
    this.flash = 0;
    this.nextBolt = 4;
    this.onThunder = null;
  }

  // Star dome and a moon with a soft halo, shown only on night themes.
  makeNightSky(flareTex) {
    const N = 2200, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const u = Math.random(), v = Math.random() * 0.92 + 0.08; // upper sky only
      const th = u * Math.PI * 2, y = v, r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(th) * r * 3000, y * 3000, Math.sin(th) * r * 3000], i * 3);
      const warm = Math.random();
      const b = 0.4 + Math.pow(Math.random(), 6) * 2.6;
      col.set([b * (0.8 + warm * 0.2), b * 0.88, b * (1.05 - warm * 0.25)], i * 3);
      size[i] = 1.2 + Math.pow(Math.random(), 4) * 2.6;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(size, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: `attribute float size; attribute vec3 color; varying vec3 vC; uniform float time;
        void main() { vC = color * (0.8 + 0.2 * sin(time * 2.0 + position.x * 0.37 + position.z * 0.11));
          vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vC; void main() { vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(c)); gl_FragColor = vec4(vC * a * 6.0, a); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    // Faint navy airglow so the night sky isn't flat black above the horizon.
    const glow = new THREE.Mesh(new THREE.SphereGeometry(3400, 32, 16), new THREE.ShaderMaterial({
      vertexShader: `varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vP; void main() { float h = clamp(vP.y, 0.0, 1.0); vec3 c = mix(vec3(0.05, 0.08, 0.17), vec3(0.008, 0.012, 0.035), pow(h, 0.45)); gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    glow.renderOrder = -3;
    this.airglow = glow;
    // Aurora: curtains of green light with violet tops, drifting slowly, on aurora themes only.
    this.aurora = new THREE.Mesh(new THREE.SphereGeometry(3300, 64, 24), new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, strength: { value: 1 } },
      vertexShader: `varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: NOISE2 + `varying vec3 vP; uniform float time, strength;
        float curtain(vec2 d, float h, float base, float seed) {
          // Band height wanders around the sky; a sharp lower edge with rays fading upward.
          #ifdef AURORA_LOW
          float e = base + 0.06 * (noise2(d * 1.6 + seed + time * 0.012) - 0.5) * 2.0;
          #else
          float e = base + 0.06 * (fbm2(d * 1.6 + seed + time * 0.012) - 0.5) * 2.0;
          #endif
          float x = h - max(e, 0.035);
          float body = x < 0.0 ? exp(-x * x * 1400.0) : exp(-x * 9.0);
          float rays = 0.45 + 0.75 * noise2(d * 70.0 + vec2(time * 0.08, seed));
          rays *= 0.6 + 0.6 * noise2(d * 13.0 - vec2(time * 0.03, seed));
          #ifdef AURORA_LOW
          float fold = smoothstep(0.2, 0.8, noise2(d * 3.2 + vec2(seed, time * 0.02)));
          #else
          float fold = smoothstep(0.25, 0.75, fbm2(d * 3.2 + vec2(seed, time * 0.02)));
          #endif
          return body * rays * fold;
        }
        void main() {
          float h = vP.y;
          if (h < 0.0) discard;
          vec2 d = normalize(vP.xz + 1e-5);
          float a = curtain(d, h, 0.07, 3.1) + 0.6 * curtain(d.yx, h, 0.15, 9.7);
          float up = smoothstep(0.0, 0.3, h - 0.08);
          vec3 c = mix(vec3(0.15, 1.0, 0.45), vec3(0.55, 0.25, 1.0), up);
          c = mix(c, vec3(1.0, 0.25, 0.5), smoothstep(0.35, 0.6, h) * 0.5);
          float fade = smoothstep(0.0, 0.04, h);
          gl_FragColor = vec4(c * a * fade * 0.9 * strength, 1.0);
        }`,
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, defines: {},
    }));
    this.aurora.renderOrder = -2;
    this.aurora.visible = false;
    this.stars = new THREE.Points(g, m);
    this.stars.frustumCulled = false;
    this.stars.add(glow, this.aurora);
    this.stars.renderOrder = -2;
    this.stars.visible = false;
    this.scene.add(this.stars);
    // Moon: a cratered disc plus a wide halo.
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    const grd = x.createRadialGradient(118, 112, 10, 128, 128, 120);
    grd.addColorStop(0, '#fffdf4'); grd.addColorStop(0.85, '#e8e6dc'); grd.addColorStop(1, '#cfcdc4');
    x.fillStyle = grd;
    x.beginPath(); x.arc(128, 128, 120, 0, Math.PI * 2); x.fill();
    x.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 26; i++) {
      const cx = 30 + Math.random() * 196, cy = 30 + Math.random() * 196, r = 6 + Math.pow(Math.random(), 2) * 34;
      const cg = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      cg.addColorStop(0, 'rgba(120,118,112,0.35)'); cg.addColorStop(1, 'rgba(120,118,112,0)');
      x.fillStyle = cg; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
    }
    const mt = new THREE.CanvasTexture(c);
    mt.colorSpace = THREE.SRGBColorSpace;
    const disc = new THREE.Sprite(new THREE.SpriteMaterial({ map: mt, color: new THREE.Color(1, 1, 1).multiplyScalar(1.6), fog: false, depthWrite: false }));
    disc.scale.setScalar(150);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTex([[0, 'rgba(190,210,255,0.35)'], [0.25, 'rgba(160,190,255,0.12)'], [1, 'rgba(140,170,255,0)']]), fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(1100);
    this.moon = new THREE.Group();
    this.moon.add(halo, disc);
    this.moon.visible = false;
    this.scene.add(this.moon);
  }

  makeCloudSea() {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        time: { value: 0 },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        cloudColor: { value: new THREE.Color(1, 1, 1) },
        shadowColor: { value: new THREE.Color(0.6, 0.7, 0.8) },
        sunColor: { value: new THREE.Color(1, 1, 1) },
        density: { value: 1 },
      }]),
      vertexShader: `
        varying vec3 vW;
        #include <fog_pars_vertex>
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          vec4 mvPosition = viewMatrix * w;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform float time; uniform vec3 sunDir; uniform vec3 cloudColor; uniform vec3 shadowColor; uniform vec3 sunColor; uniform float density;
        varying vec3 vW;
        #include <fog_pars_fragment>
        ${NOISE2}
        // Cumulus field: domain-warped fbm for the big masses, billowed octaves for cauliflower tops.
        float field(vec2 p, float detail){
          #ifdef CLOUD_LOW
            return fbm2(p);
          #else
          vec2 q = vec2(fbm2(p * 0.7 + 3.1), fbm2(p * 0.7 + 8.3));
          float base = fbm2(p + q * 1.4);
          float b = 0.0, a = 0.5; vec2 r = p * 3.1 + q;
          for (int i = 0; i < 3; i++){ b += a * (1.0 - abs(noise2(r) * 2.0 - 1.0)); r = r * 2.1 + 5.7; a *= 0.5; }
          return base + (b - 0.45) * 0.16 * detail;
          #endif
        }
        void main() {
          vec2 p = vW.xz * 0.012 + vec2(time * 0.004, time * 0.002);
          float dist = length(vW - cameraPosition);
          float detail = 1.0 - smoothstep(150.0, 700.0, dist);
          float h = field(p, detail);
          // treat the field as a height map: slope-based normal lit by the sun
          // slope from screen-space derivatives (no extra field evaluations)
          vec2 px = dFdx(p), py = dFdy(p);
          float hdx = dFdx(h), hdy = dFdy(h);
          float det = px.x * py.y - px.y * py.x;
          vec2 grad = abs(det) > 1e-9 ? vec2(py.y * hdx - px.y * hdy, -py.x * hdx + px.x * hdy) / det : vec2(0.0);
          grad = clamp(grad, -6.0, 6.0);
          vec3 nrm = normalize(vec3(-grad.x * 0.3, 1.0, -grad.y * 0.3));
          float a = smoothstep(0.34, 0.66, h) * density;
          float thick = smoothstep(0.42, 0.85, h);
          float diff = clamp(dot(nrm, normalize(sunDir)) * 0.6 + 0.45, 0.0, 1.0);
          vec3 V = normalize(vW - cameraPosition);
          // thin edges glow when looking toward the sun (forward scattering / silver lining)
          float fwd = pow(max(dot(V, normalize(sunDir)), 0.0), 6.0) * (1.0 - thick);
          vec3 col = mix(shadowColor, cloudColor, diff);
          col *= mix(1.0, 0.82, thick * (1.0 - diff));
          col += sunColor * (pow(diff, 5.0) * 0.22 + fwd * 0.6);
          gl_FragColor = vec4(col, a);
          #include <fog_fragment>
        }`,
    });
    this.cloudMat = mat;
    const geo = new THREE.PlaneGeometry(3000, 3000);
    geo.rotateX(-Math.PI / 2);
    this.clouds = [];
    for (const [y, d] of [[-38, 1], [-30, 0.7], [-48, 1]]) {
      const m = mat.clone();
      m.uniforms = THREE.UniformsUtils.clone(mat.uniforms);
      m.uniforms.density.value = d;
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.y = y;
      mesh.renderOrder = -1;
      this.scene.add(mesh);
      this.clouds.push(mesh);
    }
  }

  // Phones and low quality: plain fbm clouds (no domain warp or billows) and two layers, not three.
  setLowQuality(low) {
    this.clouds.forEach((c, i) => {
      if (!!c.material.defines.CLOUD_LOW !== low) {
        if (low) c.material.defines.CLOUD_LOW = 1; else delete c.material.defines.CLOUD_LOW;
        c.material.needsUpdate = true;
      }
      c.visible = !(low && i === 1);
    });
    const am = this.aurora.material;
    if (!!am.defines.AURORA_LOW !== low) {
      if (low) am.defines.AURORA_LOW = 1; else delete am.defines.AURORA_LOW;
      am.needsUpdate = true;
    }
  }

  applyTheme(t) {
    this.theme = t;
    const pc = new THREE.Color(t.cloud).lerp(new THREE.Color(t.fog), 0.4).multiplyScalar(Math.max(0.75, t.dust ?? 1));
    for (const p of this.puffs.children) p.material.color.copy(pc);
    const phi = THREE.MathUtils.degToRad(90 - t.elevation);
    const theta = THREE.MathUtils.degToRad(t.azimuth);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    const skySun = t.skyElevation != null
      ? new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - t.skyElevation), theta + Math.PI)
      : this.sunDir;
    for (const sky of [this.sky, this.envSky]) {
      const u = sky.material.uniforms;
      u.turbidity.value = t.turbidity;
      u.rayleigh.value = t.rayleigh;
      u.mieCoefficient.value = t.mie;
      u.mieDirectionalG.value = t.mieG;
      u.sunPosition.value.copy(skySun);
      if (u.cloudCoverage) {
        u.cloudCoverage.value = 0.35;
        u.cloudDensity.value = 0.45;
        u.cloudElevation.value = 0.6;
      }
    }
    // The same halo mirrored in rain-soaked ground turned it white; other worlds keep their full light.
    this.envSky.material.uniforms.skyMax.value = t.rain ? 2 * SKY_PEAK / t.exposure : 1e6;
    this.renderer.toneMappingExposure = t.exposure;
    if (this.envRT) this.envRT.dispose();
    this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 5000);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.75 * (t.envI ?? 1);

    this.sky.material.uniforms.skyMax.value = SKY_PEAK / t.exposure;
    this.sky.material.uniforms.discOn.value = t.night ? 0 : 1;
    this.flare.visible = t.elevation > 0.5 && !t.night;
    this.stars.visible = this.moon.visible = !!t.night;
    this.aurora.visible = !!t.aurora;
    this.moon.visible = !!t.night && !t.aurora;
    // The moon disc sits lower than its light so it is actually in view from the orbit camera.
    this.moonDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 15), theta);
    if (t.night) this.moon.position.copy(this.moonDir).multiplyScalar(2600);
    this.sun.color.set(t.sun);
    this.sun.intensity = t.sunI;
    this.hemi.color.set(t.hemiSky);
    this.hemi.groundColor.set(t.hemiGround);
    this.hemi.intensity = t.hemiI;
    this.scene.fog.color.set(t.fog);
    for (const c of this.clouds) {
      c.material.uniforms.cloudColor.value.set(t.cloud);
      c.material.uniforms.shadowColor.value.set(t.cloudShadow);
      c.material.uniforms.sunColor.value.set(t.sun);
      c.material.uniforms.sunDir.value.copy(this.sunDir);
      c.material.uniforms.fogColor.value.set(t.fog);
    }
  }

  // Position the sun so the shadow camera covers the play area.
  frameShadows(radius) {
    const s = Math.max(12, radius + 3);
    const d = this.sunDir.clone().multiplyScalar(80);
    this.sun.position.copy(d);
    this.sun.target.position.set(0, 0, 0);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -s;
    sc.right = sc.top = s;
    sc.near = 20;
    sc.far = 160;
    sc.updateProjectionMatrix();
  }

  update(dt, particles, camera) {
    this.time += dt;
    if (this.stars.visible) {
      this.stars.material.uniforms.time.value = this.time;
      this.aurora.material.uniforms.time.value = this.time;
      if (camera) { this.stars.position.copy(camera.position); this.moon.position.copy(this.moonDir).multiplyScalar(2600).add(camera.position); }
    }
    if (camera && this.flare.visible) this.flare.position.copy(this.sunDir).multiplyScalar(2600).add(camera.position);
    for (const p of this.puffs.children) {
      p.position.x += p.userData.vx * dt;
      if (p.position.x > 90) p.position.x -= 180;
    }
    this.snow.visible = !!this.theme?.snow;
    if (this.snow.visible && camera) {
      this.snow.material.uniforms.time.value = this.time;
      this.snow.material.uniforms.center.value.copy(camera.position);
    }
    const wx = this.wind ? this.wind.x * 1.2 : 0, wz = this.wind ? this.wind.z * 1.2 : 0;
    this.snow.material.uniforms.wind.value.set(wx, wz);
    this.rain.material.uniforms.wind.value.set(wx, wz);
    this.rain.visible = !!this.theme?.rain;
    if (this.rain.visible) {
      if (camera) {
        this.rain.material.uniforms.time.value = this.time;
        this.rain.material.uniforms.center.value.copy(camera.position);
      }
      // Lightning: a double flicker of sky light, then thunder a moment later.
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) {
        this.nextBolt = 7 + Math.random() * 12;
        this.flash = 1;
        this.onThunder?.(0.4 + Math.random() * 1.6);
      }
      if (this.flash > 0) {
        this.flash = Math.max(0, this.flash - dt * 2.2);
        const f = this.flash > 0.75 || (this.flash > 0.35 && this.flash < 0.5) ? this.flash : this.flash * 0.25;
        this.hemi.intensity = this.theme.hemiI * (1 + f * (this.calm ? 0.6 : 4));
      }
    }
    for (const c of this.clouds) c.material.uniforms.time.value = this.time * (1 + c.position.y * -0.01);
    if (this.theme?.embers && particles && Math.random() < 0.5) {
      particles.emit('fire', {
        x: (Math.random() - 0.5) * 60, y: -10 + Math.random() * 10, z: (Math.random() - 0.5) * 60,
        vx: (Math.random() - 0.5) * 0.5, vy: 1 + Math.random() * 1.5, vz: (Math.random() - 0.5) * 0.5,
        size: 0.15, grow: 0, life: 4 + Math.random() * 3, r: 1, g: 0.5, b: 0.15, r2: 0.6, g2: 0.1, b2: 0, drag: 0.2, lift: 0.3, fadeIn: 0.5,
      });
    }
  }
}

// Big soft cumulus puffs drifting just above the cloud sea, for depth below the islands.
function makePuffs() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  const blob = (cx, cy, r, a) => {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.6, `rgba(240,242,248,${a * 0.6})`);
    g.addColorStop(1, 'rgba(230,234,242,0)');
    x.fillStyle = g;
    x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
  };
  for (let i = 0; i < 14; i++) blob(128 + (Math.random() - 0.5) * 120, 140 + (Math.random() - 0.5) * 50 - i * 2, 40 + Math.random() * 50, 0.35);
  // darker underside
  const sh = x.createLinearGradient(0, 120, 0, 230);
  sh.addColorStop(0, 'rgba(0,0,0,0)');
  sh.addColorStop(1, 'rgba(120,130,150,0.18)');
  x.globalCompositeOperation = 'source-atop';
  x.fillStyle = sh;
  x.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const g = new THREE.Group();
  for (let i = 0; i < 22; i++) {
    const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: true, opacity: 0.85 });
    const sp = new THREE.Sprite(m);
    const a = Math.random() * Math.PI * 2, r = 22 + Math.random() * 60;
    sp.position.set(Math.cos(a) * r, -9 - Math.random() * 7, Math.sin(a) * r);
    const sc = 14 + Math.random() * 18;
    sp.scale.set(sc * 1.6, sc, 1);
    sp.material.rotation = (Math.random() - 0.5) * 0.3;
    sp.userData.vx = 0.3 + Math.random() * 0.4;
    sp.renderOrder = 1;
    g.add(sp);
  }
  return g;
}

// Snowfall in a box that wraps around the camera, animated entirely on the GPU.
function makeSnow(rain = false) {
  const N = rain ? 5200 : 2600, S = 44;
  const pos = new Float32Array(N * 3), rnd = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = Math.random() * S;
    pos[i * 3 + 1] = Math.random() * S;
    pos[i * 3 + 2] = Math.random() * S;
    rnd[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('rnd', new THREE.BufferAttribute(rnd, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    defines: rain ? { RAIN: 1, FALL: '9.0', SWAY: '0.05', DRIFT: '1.6', PSIZE: '0.12' } : { FALL: '0.8', SWAY: '0.8', DRIFT: '0.35', PSIZE: '0.06' },
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { time: { value: 0 }, center: { value: new THREE.Vector3() }, size: { value: 44 }, wind: { value: new THREE.Vector2() } }]),
    vertexShader: `
      attribute float rnd; uniform float time, size; uniform vec3 center; uniform vec2 wind; varying float vA;
      #include <fog_pars_vertex>
      void main(){
        vec3 p = position;
        p.y -= time * (FALL + rnd * FALL);
        p.x += sin(time * 0.6 + rnd * 40.0) * SWAY + time * (DRIFT + wind.x);
        p.z += cos(time * 0.5 + rnd * 23.0) * SWAY * 0.75 + time * wind.y;
        p = mod(p - center + size * 0.5, size) + center - size * 0.5;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float d = -mvPosition.z;
        gl_PointSize = (PSIZE + rnd * PSIZE) * 900.0 / max(d, 0.5);
        vA = smoothstep(0.6, 2.5, d) * (1.0 - smoothstep(16.0, 22.0, d));
        #include <fog_vertex>
      }`,
    fragmentShader: `
      varying float vA;
      #include <fog_pars_fragment>
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        #ifdef RAIN
        float a = smoothstep(0.06, 0.0, abs(c.x)) * smoothstep(0.5, 0.2, abs(c.y)) * vA * 0.45;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vec3(0.85, 0.9, 1.0), a);
        #else
        float a = smoothstep(0.5, 0.1, length(c)) * vA * 0.85;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vec3(1.4), a);
        #endif
        #include <fog_fragment>
      }`,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  pts.renderOrder = 3;
  return pts;
}

// ---------------------------------------------------------------- terrain

export function mesaGeometry(R, seed) {
  const H = R * 1.5 + 4;
  const radial = 128, rings = 46;
  const pos = [], uv = [], idx = [];
  const so = seed * 13.37;
  const tilesU = Math.max(2, Math.round((2 * Math.PI * R) / 5));
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    for (let i = 0; i <= radial; i++) {
      const th = (i / radial) * Math.PI * 2;
      const c = Math.cos(th), s = Math.sin(th);
      let y, r;
      if (j === 0) { y = 0; r = R; }
      else if (j === 1) { y = -0.18; r = R * 1.005; }
      else {
        const tt = (j - 1) / (rings - 1);
        y = -0.18 - tt * H;
        r = R * (1 - 0.92 * Math.pow(tt, 1.5));
        const amp = Math.min(1, tt * 5);
        // big lumps + strata ledges
        const lump = n3(c * 1.3 + so, y * 0.12, s * 1.3) * R * 0.22;
        const ledge = Math.sin(y * 1.3 + n3(c * 3, y * 0.3, s * 3 + so) * 3.5) * 0.12 * Math.max(0.6, R * 0.06);
        const detail = n3(c * 6 + so, y * 0.8, s * 6) * 0.25;
        // vertical crags: sharp ridged fins and gullies running down the cliff face
        const rv = 1 - Math.abs(n3(c * 4.5 + so, y * 0.16, s * 4.5 - so));
        const crag = (rv * rv * rv - 0.3) * Math.max(0.5, R * 0.09);
        // stepped terraces where harder rock bands stick out
        const band = y * 0.55 + n3(c * 1.7, so, s * 1.7) * 1.2;
        const terrace = Math.pow(Math.abs(Math.sin(band)), 6) * 0.35 * Math.max(0.6, R * 0.05);
        r = Math.max(0.1, r + (lump + ledge + detail + crag + terrace) * amp);
        y += n3(c * 2, so, s * 2) * 0.6 * amp;
      }
      pos.push(r * c, y, r * s);
      uv.push((i / radial) * tilesU, y / 6);
    }
  }
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < radial; i++) {
      const a = j * (radial + 1) + i, b = a + radial + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1); // counter-clockwise seen from outside
    }
  }
  // Bottom tip
  const tip = pos.length / 3;
  pos.push(0, -H - 2.5, 0);
  uv.push(0.5, (-H - 2.5) / 5);
  const last = rings * (radial + 1);
  for (let i = 0; i < radial; i++) idx.push(last + i, last + i + 1, tip);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function topGeometry(R) {
  const g = new THREE.CircleGeometry(R, 96);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 3, p.getZ(i) / 3);
  return g;
}

let bladeTex = null;
function grassTexture() {
  if (bladeTex) return bladeTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  // Thin blades, dark and shadowed at the root and sunlit at the tip; a few dry ones.
  for (let i = 0; i < 38; i++) {
    const x = 8 + Math.random() * 112;
    const h = 50 + Math.random() * 76;
    const lean = (Math.random() - 0.5) * 36;
    const w = 1.6 + Math.random() * 1.8;
    const dry = Math.random() < 0.15;
    const top = dry ? [235, 225, 160] : [255, 255, 255].map(v => v * (0.82 + Math.random() * 0.18));
    const grd = g.createLinearGradient(0, 128, 0, 128 - h);
    grd.addColorStop(0, `rgb(${dry ? '120,108,70' : '108,120,86'})`);
    grd.addColorStop(1, `rgb(${top.map(Math.round).join(',')})`);
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(x - w, 128);
    g.quadraticCurveTo(x + lean * 0.3, 128 - h * 0.6, x + lean, 128 - h);
    g.quadraticCurveTo(x + lean * 0.3 + w * 0.4, 128 - h * 0.6, x + w, 128);
    g.fill();
  }
  bladeTex = new THREE.CanvasTexture(c);
  bladeTex.colorSpace = THREE.SRGBColorSpace;
  return bladeTex;
}

const _grassTint = new THREE.Color();
export function grassTufts(islands, color, density = 1) {
  const blade = new THREE.PlaneGeometry(0.5, 0.32);
  blade.translate(0, 0.16, 0);
  const g2 = blade.clone().rotateY(Math.PI / 3);
  const g3 = blade.clone().rotateY(-Math.PI / 3);
  const merged = mergeGeos([blade, g2, g3]);
  // Up-facing normals light the tufts like the turf they grow from instead of like thin cards.
  const nrm = merged.attributes.normal;
  for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
  const mat = new THREE.MeshStandardMaterial({
    color, map: grassTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9,
  });
  // Sway in the breeze: tips move, roots stay put; phase varies across the island.
  mat.onBeforeCompile = sh => {
    sh.uniforms.time = waterUniforms.time;
    sh.vertexShader = 'uniform float time;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 ip = instanceMatrix[3];
      float sway = sin(time * 1.6 + ip.x * 0.8 + ip.z * 0.6) + 0.4 * sin(time * 3.7 + ip.x * 2.1);
      transformed.x += sway * 0.05 * uv.y * uv.y;
      transformed.z += sway * 0.03 * uv.y * uv.y;`);
  };
  mat.customProgramCacheKey = () => 'grass-sway';
  let total = 0;
  const spots = [];
  for (const is of islands) {
    const n = Math.round(is.r * 10 * density);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = is.r - Math.pow(Math.random(), 2.2) * Math.min(is.r, 1.0) - 0.05;
      spots.push([is.x + Math.cos(a) * r, is.z + Math.sin(a) * r]);
      total++;
    }
  }
  const mesh = new THREE.InstancedMesh(merged, mat, total);
  const d = new THREE.Object3D();
  spots.forEach(([x, z], i) => {
    d.position.set(x, 0, z);
    d.rotation.y = Math.random() * Math.PI;
    d.scale.setScalar(0.6 + Math.random() * 0.8);
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
    mesh.setColorAt(i, _grassTint.setScalar(0.8 + Math.random() * 0.35));
  });
  mesh.receiveShadow = true;
  return mesh;
}

function mergeGeos(geos) {
  const pos = [], nrm = [], uv = [], idx = [];
  let off = 0;
  for (const g of geos) {
    const gi = g.index ? g.index.array : null;
    pos.push(...g.attributes.position.array);
    nrm.push(...g.attributes.normal.array);
    uv.push(...g.attributes.uv.array);
    if (gi) for (const k of gi) idx.push(k + off);
    off += g.attributes.position.count;
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  m.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  m.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  m.setIndex(idx);
  return m;
}

export function rockGeometry(size, seed) {
  // Indexed so normals are smoothed across faces: weathered boulders, not low-poly gems.
  let g = new THREE.IcosahedronGeometry(size, 4);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const rnd = mulberry32(Math.floor(seed * 1000));
  const cuts = Array.from({ length: 7 }, () => [new THREE.Vector3(rnd() - 0.5, (rnd() - 0.5) * 0.8, rnd() - 0.5).normalize(), 0.72 + rnd() * 0.22]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    // Big lumps, then ledges (ridged) and fine chips.
    const ridge = 1 - Math.abs(n3(v.x * 3.2, v.y * 3.2 + seed * 0.7, v.z * 3.2));
    const k = 1 + n3(v.x * 1.5 + seed, v.y * 1.5, v.z * 1.5) * 0.45 + n3(v.x * 5, v.y * 5 + seed, v.z * 5) * 0.12
      + ridge * ridge * 0.08 + n3(v.x * 14, v.y * 14, v.z * 14 + seed) * 0.03;
    v.multiplyScalar(size * k);
    v.y *= 0.7;
    // fracture planes: shear off the lumps into flat, angular faces like split stone
    for (const [n, d] of cuts) { const e = v.dot(n) - d * size; if (e > 0) v.addScaledVector(n, -e * 0.92); }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) + p.getZ(i)) / 4; uv[i * 2 + 1] = p.getY(i) / 4; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// ---------------------------------------------------------------- waterfalls

const waterUniforms = { time: { value: 0 } };
export function tickWater(t) { waterUniforms.time.value = t; }

// A sheet of water spilling off an island rim and breaking up into mist as it falls.
export function waterfallMesh(height, width, tint) {
  const segU = 10, segV = 40;
  const g = new THREE.PlaneGeometry(1, 1, segU, segV);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i), v = 1 - uv.getY(i);
    const drop = v * height;
    const spread = 1 + v * 0.9;
    const out = 0.12 + 0.55 * Math.sqrt(drop) + Math.sin(u * Math.PI) * 0.18 * spread;
    p.setXYZ(i, (u - 0.5) * width * spread, -drop, out);
    uv.setXY(i, u, v);
  }
  g.computeVertexNormals();
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { tint: { value: new THREE.Color(tint) }, len: { value: height } }]),
    vertexShader: `
      varying vec2 vUv;
      #include <fog_pars_vertex>
      void main(){ vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float time, len; uniform vec3 tint; varying vec2 vUv;
      #include <fog_pars_fragment>
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        float v = vUv.y, u = vUv.x;
        float y = v * len;
        float s = n(vec2(u * 14.0, y * 0.35 - time * 2.6)) * 0.6 + n(vec2(u * 31.0, y * 0.8 - time * 4.2)) * 0.4;
        float streak = smoothstep(0.35, 0.8, s);
        float edge = smoothstep(0.0, 0.18, u) * smoothstep(1.0, 0.82, u);
        float a = (0.35 + streak * 0.55) * edge;
        a *= smoothstep(0.0, 0.03, v) * (1.0 - smoothstep(0.45, 1.0, v));
        a *= mix(1.0, 0.55 + 0.45 * n(vec2(u * 6.0, y * 0.2 - time)), smoothstep(0.2, 0.7, v));
        vec3 c = tint * mix(0.85, 1.25, streak);
        gl_FragColor = vec4(c, a);
        #include <fog_fragment>
      }`,
  });
  m.uniforms.time = waterUniforms.time;
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 2;
  return mesh;
}
