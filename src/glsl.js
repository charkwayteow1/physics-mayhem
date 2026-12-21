// Shared GLSL snippets, so every shader uses the same noise and triplanar helpers.

// 2D value noise + fbm (6 octaves): hash2, noise2, fbm2.
export const NOISE2 = /* glsl */ `
  float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y); }
  float fbm2(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++){ s += a * noise2(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

// 3D value noise: hash3, noise3.
export const NOISE3 = /* glsl */ `
  float hash3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;

// Triplanar sampling: blend weights, colour sampling and whiteout-blended normal maps
// (returns a world-space normal for geometry normal n).
export const TRIPLANAR = /* glsl */ `
  vec3 triW(vec3 n, float k){ vec3 b = pow(abs(n), vec3(k)); return b / dot(b, vec3(1.0)); }
  vec4 tri(sampler2D t, vec3 p, vec3 b){ return texture2D(t, p.zy) * b.x + texture2D(t, p.xz) * b.y + texture2D(t, p.xy) * b.z; }
  vec3 triN(sampler2D t, vec3 p, vec3 n, vec3 b){
    vec3 tx = texture2D(t, p.zy).xyz * 2.0 - 1.0, ty = texture2D(t, p.xz).xyz * 2.0 - 1.0, tz = texture2D(t, p.xy).xyz * 2.0 - 1.0;
    vec3 s = sign(n);
    vec3 nx = vec3(tx.xy * vec2(s.x, 1.0) + n.zy, abs(tx.z) * n.x);
    vec3 ny = vec3(ty.xy * vec2(s.y, 1.0) + n.xz, abs(ty.z) * n.y);
    vec3 nz = vec3(tz.xy * vec2(-s.z, 1.0) + n.xy, abs(tz.z) * n.z);
    return normalize(nx.zyx * b.x + ny.xzy * b.y + nz.xyz * b.z); }
`;

// Injects code into a built-in material's shaders via onBeforeCompile.
// `vertex` / `fragment` are { head, replace: { '#include <chunk>': code } }.
export function patchShader(mat, key, { uniforms = null, vertex = {}, fragment = {} }) {
  mat.onBeforeCompile = sh => {
    if (uniforms) Object.assign(sh.uniforms, uniforms);
    for (const [stage, spec] of [['vertexShader', vertex], ['fragmentShader', fragment]]) {
      let src = sh[stage];
      for (const [chunk, code] of Object.entries(spec.replace || {})) src = src.replace(chunk, code);
      sh[stage] = (spec.head || '') + '\n' + src;
    }
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}
