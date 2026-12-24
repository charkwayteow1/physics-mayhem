// Final screen pass: blast shockwave refraction, film grade (black point, S-curve contrast,
// saturation, split toning), vignette, chromatic fringe at the edges and film grain.
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { NOISE2 } from './glsl.js';

// Default grade; themes override parts of it with `grade: { ... }`, night uses a softer one.
export const GRADE = { black: 0.025, curve: 0.28, sat: 1.08, split: 0.1 };
const NIGHT_GRADE = { sat: 0.95, split: 0.06, black: 0.02 };

// Split so the phone's single last step (makeFinalMaterial) shares the code: `sample(uv, off)` reads
// the finished picture with the red and blue channels shifted apart by `off`.
const lensShader = (head, sample) => `
        ${head}
        uniform float time, vignette, fringe, grain, waveR, waveS, aspect, black, curve, sat, split; uniform vec3 shadowTint, highTint; uniform vec2 waveC; varying vec2 vUv;
        ${NOISE2}
        void main(){
          // Blast shockwave: a thin expanding ring that refracts the image like heat haze.
          vec2 uv = vUv;
          if (waveS > 0.0) {
            vec2 w = (vUv - waveC) * vec2(aspect, 1.0);
            float dist = length(w);
            float ring = smoothstep(0.06, 0.0, abs(dist - waveR));
            uv -= normalize(w + 1e-5) / vec2(aspect, 1.0) * ring * waveS * (dist - waveR) * 2.5;
          }
          vec2 d = uv - 0.5;
          float r2 = dot(d, d);
          vec2 off = d * r2 * fringe;
          vec3 c = ${sample};
          c = max(c - black, 0.0) / (1.0 - black);
          c = clamp(c, 0.0, 1.0);
          c = mix(c, c * c * (3.0 - 2.0 * c), curve);
          float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = max(mix(vec3(lum), c, sat), 0.0);
          c += (shadowTint * (1.0 - lum) * (1.0 - lum) + highTint * lum * lum) * split;
          c *= 1.0 - vignette * smoothstep(0.08, 0.55, r2);
          float n = hash2(vUv * vec2(1920.0, 1080.0) + fract(time) * 100.0) - 0.5;
          c += n * grain * (1.0 - c * 0.6);
          gl_FragColor = vec4(c, 1.0);
        }`;

export function makeLensPass() {
  return new ShaderPass({
      uniforms: { tDiffuse: { value: null }, time: { value: 0 }, vignette: { value: 0.32 }, fringe: { value: 0.006 }, grain: { value: 0.035 },
        waveC: { value: new THREE.Vector2(0.5, 0.5) }, waveR: { value: 0 }, waveS: { value: 0 }, aspect: { value: 1 },
        // Film grade: black point, S-curve contrast, saturation and split toning (cool shadows, warm highlights).
        black: { value: GRADE.black }, curve: { value: GRADE.curve }, sat: { value: GRADE.sat }, shadowTint: { value: new THREE.Color(0x0e2a3a) }, highTint: { value: new THREE.Color(0x3a2410) }, split: { value: GRADE.split } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: lensShader('uniform sampler2D tDiffuse;', 'vec3(texture2D(tDiffuse, uv + off).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - off).b)'),
    });
}

// The phone's last step: scene plus glow, tone mapping and lens at once, straight to the screen.
export function makeFinalMaterial(lens) {
  return new THREE.ShaderMaterial({
    uniforms: { ...lens.uniforms, sceneMap: { value: null }, bloomMap: { value: null }, bloomOn: { value: 1 }, toneMappingExposure: { value: 1 } },
    vertexShader: lens.material.vertexShader,
    fragmentShader: lensShader(`
        #include <tonemapping_pars_fragment>
        uniform sampler2D sceneMap, bloomMap; uniform float bloomOn;
        vec3 finished(vec2 uv, vec2 off){
          vec3 c = vec3(texture2D(sceneMap, uv + off).r, texture2D(sceneMap, uv).g, texture2D(sceneMap, uv - off).b);
          return sRGBTransferOETF(vec4(ACESFilmicToneMapping(c + texture2D(bloomMap, uv).rgb * bloomOn), 1.0)).rgb;
        }`, 'finished(uv, off)'),
    toneMapped: false, depthTest: false, depthWrite: false,
  });
}

export function applyGrade(pass, theme) {
  const g = { ...GRADE, ...(theme.night ? NIGHT_GRADE : {}), ...(theme.grade || {}) };
  for (const k of Object.keys(GRADE)) pass.uniforms[k].value = g[k];
}
