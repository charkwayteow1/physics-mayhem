// Photo-scanned PBR sets (Poly Haven, CC0). pbr.js generates any that are missing.
// Each set has an albedo (diff), an OpenGL normal map (nor) and AO/roughness/metalness packed in arm.
import * as THREE from 'three';

const SETS = ['wood', 'stone', 'metal', 'tile', 'ground', 'rock', 'snow'];

// Resolves to the sets that loaded, e.g. { wood: { map, normalMap, ormMap, real: true }, ... }.
export async function loadRealTextures(renderer, timeoutMs = 15000) {
  const sets = {};
  const loader = new THREE.TextureLoader();
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const load = (url, srgb) => new Promise(res => {
    loader.load(url, async t => {
      // Decode off the main thread now, so the first frame doesn't have to do all of them at once.
      try { await t.image.decode?.(); } catch (e) { /* it decodes on upload instead */ }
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
    if (map && normalMap && ormMap) sets[k] = { map, normalMap, ormMap, real: true };
  }));
  // On a slow connection, start with the generated textures rather than hold up the game.
  await Promise.race([all, new Promise(r => setTimeout(r, timeoutMs))]);
  return { ...sets }; // a copy: sets that arrive after the timeout are ignored
}
