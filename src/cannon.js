// The first-person cannon: a cast-gun model held at the bottom right of the view (it tracks
// the aim and recoils; see Game.updateCannon) and its unlockable finishes.
import * as THREE from 'three';

// Cast-gun profile, breech to muzzle as [length, radius]: base ring, first and second
// reinforces, chase, neck astragal and a flared muzzle swell, each step bevelled so the
// edges catch the light.
const PROFILE = [[0, 0.001], [0.012, 0.1], [0.035, 0.15], [0.07, 0.178], [0.1, 0.19], [0.108, 0.2], [0.15, 0.2], [0.158, 0.188], [0.175, 0.188],
  [0.18, 0.195], [0.195, 0.195], [0.2, 0.184], [0.52, 0.172], [0.526, 0.182], [0.56, 0.182], [0.566, 0.17], [0.6, 0.166], [0.606, 0.172],
  [0.63, 0.172], [0.636, 0.158], [1.17, 0.122], [1.176, 0.132], [1.2, 0.132], [1.206, 0.122], [1.25, 0.118], [1.31, 0.128], [1.37, 0.148],
  [1.395, 0.156], [1.42, 0.156], [1.428, 0.146], [1.432, 0.08], [1.425, 0.072]];

export function buildCannonModel(pbr) {
  const group = new THREE.Group();
  const barrel = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ envMapIntensity: 1.6, side: THREE.DoubleSide, normalMap: pbr.iron.normalMap, roughnessMap: pbr.metal?.ormMap ?? null });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1c1a18, metalness: 0.8, roughness: 0.5 });
  const part = (geo, x, y, z, m = mat) => { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); barrel.add(mesh); return mesh; };

  part(new THREE.LatheGeometry(PROFILE.map(([y, r]) => new THREE.Vector2(r, y)), 72).rotateX(-Math.PI / 2), 0, 0, 0);
  // cascabel: neck and knob behind the breech
  part(new THREE.CylinderGeometry(0.045, 0.06, 0.07, 24).rotateX(Math.PI / 2), 0, 0, 0.03);
  part(new THREE.SphereGeometry(0.085, 28, 18), 0, 0, 0.1);
  for (const sx of [-1, 1]) {
    // trunnions with rimbases, the pivots the barrel was cast with
    part(new THREE.CylinderGeometry(0.052, 0.052, 0.09, 24).rotateZ(Math.PI / 2), sx * 0.21, -0.02, -0.6);
    part(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 24).rotateZ(Math.PI / 2), sx * 0.172, -0.02, -0.6);
    // lifting handles ("dolphins") on top of the second reinforce
    part(new THREE.TorusGeometry(0.05, 0.014, 10, 24, Math.PI), sx * 0.055, 0.168, -0.72).rotation.y = Math.PI / 2;
  }
  // vent field: touch hole boss on top of the breech
  part(new THREE.CylinderGeometry(0.018, 0.024, 0.03, 16), 0, 0.2, -0.14);
  // a bore with depth, closed at the back
  part(new THREE.CylinderGeometry(0.072, 0.072, 0.5, 24, 1, true).rotateX(Math.PI / 2), 0, 0, -1.18, new THREE.MeshStandardMaterial({ color: 0x1c1a18, metalness: 0.8, roughness: 0.5, side: THREE.BackSide }));
  part(new THREE.CircleGeometry(0.072, 24), 0, 0, -0.94, dark).rotation.y = Math.PI;

  group.add(barrel);
  group.scale.setScalar(0.44);
  // soft fill so the barrel never reads as a black silhouette against a low sun
  const fill = new THREE.PointLight(0xfff0e0, 5, 3, 2);
  fill.position.set(-0.6, 0.8, 0.6);
  group.add(fill);
  group.traverse(o => { if (o.isMesh) o.renderOrder = 5; });
  return { group, barrel, mat, fill };
}

// Finishes by skin id (see CANNON_SKINS in data.js). `tex` supplies the textured ones.
export function applyCannonFinish(mat, id, tex) {
  const F = {
    iron: { color: 0x4f4a45, metalness: 0.85, roughness: 0.5 },
    bronze: { color: 0xb8763e, metalness: 1, roughness: 0.34 },
    chrome: { color: 0xc4c9d0, metalness: 1, roughness: 0.14 },
    camo: { color: 0xffffff, metalness: 0.1, roughness: 0.75, map: tex.camo },
    gold: { color: 0xffc860, metalness: 1, roughness: 0.22, map: tex.gold },
    candy: { color: 0xffffff, metalness: 0.05, roughness: 0.28, map: tex.candy },
    magma: { color: 0x2a201c, metalness: 0.3, roughness: 0.8, emissive: 0xff5a14, emissiveIntensity: 3, emissiveMap: tex.cracks },
  }[id] ?? {};
  mat.color.set(F.color ?? 0x4f4a45);
  mat.metalness = F.metalness ?? 0.85;
  mat.roughness = F.roughness ?? 0.5;
  mat.map = F.map ?? null;
  mat.emissive.set(F.emissive ?? 0x000000);
  mat.emissiveIntensity = F.emissiveIntensity ?? 1;
  mat.emissiveMap = F.emissiveMap ?? null;
  mat.needsUpdate = true;
}
