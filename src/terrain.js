// Materials for the floating islands: drifting boulders, cliff faces and the grassy tops.
import * as THREE from 'three';
import { NOISE2, NOISE3, TRIPLANAR, patchShader } from './glsl.js';

const OBJECT_VARYINGS = 'varying vec3 vTriP;\nvarying vec3 vTriN;\nvarying vec3 vTriW;';
const OBJECT_VERTEX = {
  head: OBJECT_VARYINGS,
  replace: { '#include <begin_vertex>': '#include <begin_vertex>\nvTriP = position; vTriN = normal; vTriW = (modelMatrix * vec4(position, 1.0)).xyz;' },
};

// Boulders drift and spin, so their albedo is sampled triplanar in object space.
export function makeRockMaterial(P) {
  const mat = new THREE.MeshStandardMaterial({ map: P.rock.map, normalMap: P.rock.normalMap, roughnessMap: P.rock.ormMap, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1.5, 1.5) });
  return patchShader(mat, 'triplanar-rock', {
    vertex: OBJECT_VERTEX,
    fragment: {
      head: OBJECT_VARYINGS + TRIPLANAR,
      replace: { '#include <map_fragment>': 'diffuseColor *= tri(map, vTriP * 0.2, triW(normalize(vTriN), 4.0));' },
    },
  });
}

// Cliffs: full triplanar rock (albedo, normals, roughness) with sediment strata, macro variation
// that breaks up tiling, darker undersides, and the island's top surface (grass, or snow on
// frozen levels) settling onto upward-facing ledges and draping over the rim.
// Returns the material and the uniforms to retarget the top cover per theme.
// `light` is the phone version: the same look from 7 texture reads a pixel instead of 18. Drawing
// the cliffs in full took over half of every frame and made phones run hot.
export function makeCliffMaterial(P, light = false) {
  const mat = new THREE.MeshStandardMaterial({ map: P.rock.map, normalMap: P.rock.normalMap, roughnessMap: P.rock.ormMap, roughness: 1, metalness: 0 });
  const uniforms = { topMap: { value: P.ground.map }, topNor: { value: P.ground.normalMap }, topColor: { value: new THREE.Color(1, 1, 1) }, rockScale: { value: 0.16 } };
  if (light) {
    patchShader(mat, 'triplanar-cliff-light', {
      uniforms,
      vertex: OBJECT_VERTEX,
      fragment: {
        head: `${OBJECT_VARYINGS}
          uniform sampler2D topMap; uniform vec3 topColor; uniform float rockScale;
          ${NOISE3}${TRIPLANAR}
          float cliffTop;`,
        replace: {
          '#include <map_fragment>': `
            vec3 gN = normalize(vTriN);
            vec3 bw = triW(gN, 6.0);
            vec3 rockC = tri(map, vTriW * rockScale, bw).rgb;
            float macro = noise3(vTriW * 0.1);
            rockC *= mix(0.78, 1.18, macro);
            float strata = sin(vTriP.y * 2.1 + macro * 6.0) * 0.5 + 0.5;
            rockC *= mix(vec3(1.0), vec3(1.08, 1.0, 0.9), strata * 0.5);
            rockC *= mix(1.0, 0.62, smoothstep(0.0, -0.7, gN.y));
            float drape = noise3(vTriW * vec3(1.6, 0.25, 1.6)) * 1.9;
            float cov = smoothstep(0.42, 0.78, gN.y + (drape - 0.95) * 0.18);
            float rim = smoothstep(-0.6 - drape * 0.6, -0.2 - drape * 0.3, vTriP.y);
            cliffTop = clamp(max(cov * 0.95, rim), 0.0, 1.0);
            // one slanted projection: height moves it too, so the drape does not smear down the rim
            vec3 topC = texture2D(topMap, (vTriW.xz + vTriW.y * vec2(0.6, 0.8)) * 0.33).rgb * topColor;
            diffuseColor.rgb *= mix(rockC, topC, cliffTop);`,
          '#include <roughnessmap_fragment>': 'float roughnessFactor = 0.93;',
          '#include <normal_fragment_maps>': `
            vec3 cliffN = normalize(mix(triN(normalMap, vTriW * rockScale, gN, bw), gN, cliffTop));
            normal = normalize((viewMatrix * vec4(cliffN, 0.0)).xyz);`,
        },
      },
    });
    return { mat, uniforms };
  }
  patchShader(mat, 'triplanar-cliff', {
    uniforms,
    vertex: OBJECT_VERTEX,
    fragment: {
      head: `${OBJECT_VARYINGS}
        uniform sampler2D topMap, topNor; uniform vec3 topColor; uniform float rockScale;
        ${NOISE3}${TRIPLANAR}
        float cliffTop;`,
      replace: {
        '#include <map_fragment>': `
          vec3 gN = normalize(vTriN);
          vec3 bw = triW(gN, 6.0);
          vec3 rockC = tri(map, vTriW * rockScale, bw).rgb;
          // macro variation + sediment strata so big cliffs don't show the texture repeating
          rockC *= mix(0.78, 1.18, noise3(vTriW * 0.06) * 0.6 + noise3(vTriW * 0.17) * 0.4);
          float strata = sin(vTriP.y * 2.1 + noise3(vTriW * vec3(0.12, 0.0, 0.12)) * 6.0) * 0.5 + 0.5;
          rockC *= mix(vec3(1.0), vec3(1.08, 1.0, 0.9), strata * 0.5);
          // shaded, damp underside
          rockC *= mix(1.0, 0.62, smoothstep(0.0, -0.7, gN.y));
          // top cover on ledges and over the rim, broken up with noise
          float cov = smoothstep(0.42, 0.78, gN.y + (noise3(vTriW * 0.9) - 0.5) * 0.35);
          float drape = noise3(vTriW * vec3(1.6, 0.25, 1.6)) * 1.3 + noise3(vTriW * vec3(5.0, 0.6, 5.0)) * 0.6;
          float rim = smoothstep(-0.6 - drape * 0.6, -0.2 - drape * 0.3, vTriP.y);
          cliffTop = clamp(max(cov * 0.95, rim), 0.0, 1.0);
          vec3 topC = tri(topMap, vTriW * 0.33, bw).rgb * topColor;
          diffuseColor.rgb *= mix(rockC, topC, cliffTop);`,
        '#include <roughnessmap_fragment>': `
          float roughnessFactor = roughness * mix(tri(roughnessMap, vTriW * rockScale, bw).g, 0.95, cliffTop);`,
        '#include <normal_fragment_maps>': `
          vec3 cliffN = normalize(mix(triN(normalMap, vTriW * rockScale, gN, bw), triN(topNor, vTriW * 0.33, gN, bw), cliffTop));
          normal = normalize((viewMatrix * vec4(cliffN, 0.0)).xyz);`,
      },
    },
  });
  return { mat, uniforms };
}

// Island tops: large-scale colour patches (dry, lush) and fine mottling break up the grass tiling.
// The `light` phone version keeps the patches and leaves out the finer layers.
export function makeGroundMaterial(P, light = false) {
  const mat = new THREE.MeshStandardMaterial({ map: P.ground.map, normalMap: P.ground.normalMap, roughnessMap: P.ground.ormMap, roughness: 1, metalness: 0 });
  const vertex = { head: 'varying vec3 vGW;', replace: { '#include <begin_vertex>': '#include <begin_vertex>\nvGW = (modelMatrix * vec4(position, 1.0)).xyz;' } };
  if (light) {
    return patchShader(mat, 'ground-variation-light', {
      vertex,
      fragment: {
        head: 'varying vec3 vGW;' + NOISE2,
        replace: {
          '#include <map_fragment>': `#include <map_fragment>
            float gm = noise2(vGW.xz * 0.14);
            diffuseColor.rgb *= mix(vec3(1.08, 1.02, 0.86), vec3(0.82, 0.92, 0.84), smoothstep(0.3, 0.75, gm)) * (0.85 + 0.28 * gm);
            float worn = smoothstep(0.58, 0.82, noise2(vGW.xz * 0.3 + 7.1));
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.05, 0.86, 0.62) * 0.78, worn * 0.7);`,
        },
      },
    });
  }
  return patchShader(mat, 'ground-variation', {
    vertex,
    fragment: {
      head: 'varying vec3 vGW;' + NOISE2,
      replace: {
        '#include <map_fragment>': `#include <map_fragment>
          float gm = noise2(vGW.xz * 0.11) * 0.65 + noise2(vGW.xz * 0.37) * 0.35;
          diffuseColor.rgb *= mix(vec3(1.08, 1.02, 0.86), vec3(0.82, 0.92, 0.84), smoothstep(0.3, 0.75, gm));
          diffuseColor.rgb *= 0.9 + 0.2 * noise2(vGW.xz * 1.7);
          // Worn, sun-dried patches and broad tonal drift so big islands don't read as flat lawn.
          float worn = smoothstep(0.58, 0.82, noise2(vGW.xz * 0.21 + 7.1) * 0.75 + noise2(vGW.xz * 0.9) * 0.25);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.05, 0.86, 0.62) * 0.78, worn * 0.7);
          diffuseColor.rgb *= 0.84 + 0.3 * noise2(vGW.xz * 0.045 + 3.3);`,
      },
    },
  });
}
