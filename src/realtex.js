// Photo-scanned PBR sets (Poly Haven, CC0) that replace the generated textures where they exist.
// Each set has an albedo (diff), an OpenGL normal map (nor) and AO/roughness/metalness packed in arm.
import * as THREE from 'three';

const SETS = ['wood', 'stone', 'metal', 'tile', 'ground', 'rock', 'snow'];

export async function loadRealTextures(pbr, renderer, timeoutMs = 15000) {
  const loader = new THREE.TextureLoader();
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const load = (url, srgb) => new Promise(res => {
    loader.load(url, t => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = aniso;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      res(t);
    }, undefined, () => res(null));
  });
  const all = Promise.all(SETS.map(async k => {
    const [map, normalMap, ormMap] = await Promise.all([
      load(`./textures/${k}/diff.jpg`, true), load(`./textures/${k}/nor.jpg`, false), load(`./textures/${k}/arm.jpg`, false),
    ]);
    if (map && normalMap && ormMap) pbr[k] = { ...(pbr[k] || {}), map, normalMap, ormMap, real: true };
  }));
  // On a slow connection, start with the generated textures rather than hold up the game.
  await Promise.race([all, new Promise(r => setTimeout(r, timeoutMs))]);
  return pbr;
}
