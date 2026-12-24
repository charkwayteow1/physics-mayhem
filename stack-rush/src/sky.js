// Sky, light and haze for every height: golden city, above the clouds, dusk, aurora and orbit.
// Two photographed skies cross-fade while stars, aurora and the Earth's edge are drawn on top.
import * as THREE from 'three';
import { BILLOW_TILE, billowTexture } from './billows.js';

// at: metres where the look is fully in place. sky: photo. sun/amb: light colour and strength.
export const BANDS = [
  { at: 0, name: 'City', sky: 'golden', sun: 0xffd2a0, power: 4.0, env: 1.0, night: 0.25, haze: 0xf0d0b2, gain: 1.35, rise: 0.17, stars: 0, aurora: 0, space: 0 },
  { at: 50, name: 'Clouds', sky: 'day', sun: 0xfff1dc, power: 3.8, env: 0.95, night: 0, haze: 0xb3d0ee, gain: 1.75, rise: 0.10, stars: 0, aurora: 0, space: 0 },
  { at: 100, name: 'Sunset', sky: 'dusk', sun: 0xffa070, power: 3.4, env: 1.2, night: 0.7, haze: 0xf79a74, gain: 0.95, rise: 0.17, stars: 0.25, aurora: 0, space: 0 },
  { at: 150, name: 'Aurora', sky: 'dusk', sun: 0xa9ffd8, power: 2.2, env: 2.2, night: 1, haze: 0x0d3040, gain: 1, rise: 0.16, stars: 1, aurora: 1, space: 0.55 },
  { at: 220, name: 'Orbit', sky: 'dusk', sun: 0xffffff, power: 5.0, env: 1.6, night: 1, haze: 0x06122a, gain: 1, rise: 0.06, stars: 1, aurora: 0.15, space: 1 },
];

export const bandAt = m => BANDS.findLastIndex(b => m >= b.at);

const NOISE = /* glsl */`
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
`;

const STORM_HAZE = new THREE.Color(0x66727e), STORM_LIGHT = new THREE.Color(0xc4d6ea);
export const SUN_DIR = new THREE.Vector3(-0.72, 0.62, 0.52).normalize();

export class Sky {
  constructor(scene, renderer, photos) {
    this.scene = scene;
    this.renderer = renderer;
    this.photos = photos;
    this.u = {
      a: { value: photos.golden }, b: { value: photos.day }, mixAB: { value: 0 },
      haze: { value: new THREE.Color() }, stars: { value: 0 }, aurora: { value: 0 }, space: { value: 0 }, time: { value: 0 }, gain: { value: 1 }, rise: { value: 0.2 }, storm: { value: 0 }, flash: { value: 0 }, billows: { value: billowTexture() },
    };
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: this.u,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: /* glsl */`
        varying vec3 vDir; uniform sampler2D a, b, billows; uniform float mixAB, stars, aurora, space, time, gain, rise, storm, flash; uniform vec3 haze;
        ${NOISE}
        vec3 photo(sampler2D t, vec3 d){
          vec2 uv = vec2(atan(d.z, d.x) / 6.28318 + 0.07, acos(clamp(d.y, -1.0, 1.0)) / 3.14159);
          uv.y = min(uv.y, 0.5) / 0.5625; // the files hold the top 9/16 of the sphere
          vec3 c = textureLod(t, vec2(fract(uv.x), 1.0 - uv.y), 0.0).rgb;
          c = c * c * 2.5; return max(mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 1.45), 0.0);
        }
        void main(){
          vec3 d = normalize(vDir);
          vec3 c = storm > 0.99 ? vec3(0.0) : photo(a, d);
          if (mixAB > 0.0 && storm < 0.99) c = mix(c, photo(b, d), mixAB);
          float up = max(d.y, 0.0);
          c = mix(c, c * vec3(0.05, 0.08, 0.16) + vec3(0.004, 0.012, 0.03), aurora > 0.5 || space > 0.5 ? 1.0 : max(aurora, space));
          c *= gain;
          c = mix(c, vec3(0.002, 0.004, 0.010), smoothstep(0.5, 1.0, space) * smoothstep(-0.02, 0.2, d.y));
          if (stars > 0.01) {
            vec2 g = vec2(atan(d.z, d.x) * 70.0, d.y * 90.0); vec2 id = floor(g); float h = hash(id);
            vec2 o = fract(g) - 0.5 - (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.7;
            float tw = 0.7 + 0.3 * sin(time * 2.0 + h * 50.0);
            c += vec3(0.9, 0.95, 1.0) * smoothstep(0.16, 0.0, length(o)) * step(0.86, h) * (h - 0.8) * 7.0 * stars * tw * smoothstep(0.02, 0.35, d.y);
          }
          if (aurora > 0.01 && d.y > 0.0) {
            // Curtains: a wavy line on the horizon plane, stretched upwards.
            float ang = atan(d.z, d.x); float glow = 0.0; float hue = 0.0;
            for (int i = 0; i < 3; i++) {
              float fi = float(i);
              float base = 0.045 + fi * 0.055 + 0.035 * sin(ang * (2.0 + fi) + time * 0.07 + fi * 2.0) + 0.05 * noise(vec2(ang * 5.0 + time * 0.10, fi));
              float hh = d.y - base; float rays = 0.45 + 0.75 * noise(vec2(ang * 60.0 + time * 0.35 + fi * 9.0, fi * 3.0));
              float s = smoothstep(-0.012, 0.012, hh) * exp(-max(hh, 0.0) * (9.0 + fi * 2.0)) * rays; glow += s; hue += s * hh;
            }
            c += mix(vec3(0.05, 0.85, 0.42), vec3(0.45, 0.18, 0.85), clamp(hue * 7.0, 0.0, 1.0)) * glow * 0.75 * aurora;
          }
          if (storm > 0.01) {
            // Heavy cloud rolling over, lit from inside by lightning.
            vec2 p = d.xz / (up + 0.16) + time * vec2(0.05, 0.02); float k = texture2D(billows, p * 1.2 / ${BILLOW_TILE.toFixed(1)}).r;
            c = mix(c, mix(vec3(0.075, 0.095, 0.125), vec3(0.34, 0.39, 0.45), smoothstep(0.25, 0.8, k)) + vec3(0.55, 0.65, 0.85) * flash * (0.35 + k), min(storm * 1.02, 1.0));
          }
          // Haze at and below the horizon hides the seam with the ground.
          float low = pow(smoothstep(rise, -0.03, d.y), 1.7);
          c = mix(c, haze, low * (1.0 - 0.75 * smoothstep(0.6, 1.0, space)));
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), material);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 10; // after everything solid, so hidden sky costs nothing
    scene.add(this.dome);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -5.5, right: 5.5, top: 6, bottom: -9, near: 1, far: 60 });
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.03;
    scene.add(this.sun, this.sun.target);
    // A weak light from the other side keeps the shaded faces readable at every height.
    this.fill = new THREE.DirectionalLight(0xbfd4ff, 0.7);
    scene.add(this.fill, this.fill.target);

    this.look = { night: 0, power: 3 };
    this.bakeReflections();
    this.set(0);
  }

  // Blend the looks for a height in metres. gloom: how far a storm has closed in, 0..1. flash: lightning, 0..1.
  set(metres, gloom = 0, flash = 0) {
    const k = bandAt(metres), a = BANDS[k], b = BANDS[k + 1] || a;
    // Hold each look for most of its band and change over the last part.
    const f = b === a ? 0 : THREE.MathUtils.smoothstep((metres - a.at) / (b.at - a.at), 0.45, 1);
    const mix = key => a[key] + (b[key] - a[key]) * f;
    this.u.a.value = this.photos[a.sky];
    this.u.b.value = this.photos[b.sky];
    this.u.mixAB.value = f;
    this.u.haze.value.set(a.haze).lerp(new THREE.Color(b.haze), f);
    for (const key of ['stars', 'aurora', 'space', 'gain', 'rise']) this.u[key].value = mix(key);
    this.sun.color.set(a.sun).lerp(new THREE.Color(b.sun), f);
    this.sun.intensity = mix('power');
    this.look.night = mix('night');
    this.look.haze = this.u.haze.value;
    this.look.space = mix('space');
    this.look.power = mix('power');
    this.scene.environmentIntensity = mix('env');
    this.u.storm.value = gloom;
    this.u.flash.value = flash;
    if (gloom) {
      this.u.haze.value.lerp(STORM_HAZE, gloom * 0.88);
      this.sun.color.lerp(STORM_LIGHT, gloom * 0.85);
      this.look.power *= 1 - gloom * 0.68;
      this.sun.intensity = this.look.power;
      this.look.night += (0.85 - this.look.night) * gloom; // the city switches its lights on
      this.scene.environmentIntensity *= 1 - gloom * 0.35;
      this.scene.environmentIntensity += flash * 1.6;
    }
    this.blendReflections(k, f);
  }

  // Working out what a sky lights and reflects takes a phone about 0.1 s. So each look is done once,
  // while loading, and a run only blends two finished ones.
  bakeReflections() {
    const { renderer } = this, tone = renderer.toneMapping, scene = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer);
    scene.add(new THREE.Mesh(this.dome.geometry, this.dome.material));
    renderer.toneMapping = THREE.NoToneMapping;
    this.baked = BANDS.map(b => {
      this.set(b.at);
      return pmrem.fromScene(scene, 0, 0.1, 10, { size: 256 });
    });
    renderer.toneMapping = tone;
    pmrem.dispose();

    // The blend goes into a reflection map of the same shape: a cube with a level for every roughness.
    const { width, texture: { mipmaps } } = this.baked[0];
    this.env = new THREE.WebGLCubeRenderTarget(width, { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: false, depthBuffer: false });
    this.env.texture.mipmaps = mipmaps.map(m => ({ ...m }));
    this.env.texture.isPMREMTexture = true;
    this.mixer = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5), new THREE.ShaderMaterial({
      uniforms: { a: { value: null }, b: { value: null }, k: { value: 0 }, lod: { value: 0 } },
      side: THREE.BackSide, blending: THREE.NoBlending, depthTest: false, depthWrite: false,
      vertexShader: THREE.ShaderChunk.cube_vert,
      fragmentShader: `uniform samplerCube a, b; uniform float k, lod; varying vec3 vWorldDirection;
        void main(){ vec3 d = normalize(vWorldDirection); gl_FragColor = mix(textureLod(a, d, lod), textureLod(b, d, lod), k); }`,
    }));
    this.mixCamera = new THREE.CubeCamera(1, 10, this.env);
    this.scene.environment = this.env.texture;
  }

  blendReflections(band, f) {
    const key = `${band}:${Math.round(f * 24)}`;
    if (!this.env || key === this.envKey) return;
    this.envKey = key;
    const { env, mixCamera, mixer: { material: { uniforms: u } } } = this;
    u.a.value = this.baked[band].texture;
    u.b.value = this.baked[Math.min(band + 1, BANDS.length - 1)].texture;
    u.k.value = f;
    env.texture.mipmaps.forEach((m, lod) => {
      u.lod.value = mixCamera.activeMipmapLevel = lod;
      env.viewport.set(0, 0, m.width, m.width);
      mixCamera.update(this.renderer, this.mixer);
    });
    env.viewport.set(0, 0, env.width, env.width);
  }

  follow(y, camera, time) {
    this.dome.position.copy(camera.position);
    this.u.time.value = time;
    this.sun.position.copy(SUN_DIR).multiplyScalar(30).add(new THREE.Vector3(0, y, 0));
    this.sun.target.position.set(0, y, 0);
    this.fill.position.set(12, y + 4, 9);
    this.fill.target.position.set(0, y, 0);
  }
}

export { NOISE };
