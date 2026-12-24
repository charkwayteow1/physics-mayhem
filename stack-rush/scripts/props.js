// The objects shown in the menus, modelled in code and photographed by studio.html: coins, trophies,
// gifts and so on. Each entry returns a group about two units tall, facing +z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const paint = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.12, ...o });
const metal = (color, roughness = 0.24) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness });
const gilt = (color, emissive) => new THREE.MeshPhysicalMaterial({ color, metalness: 0.9, roughness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.1, emissive, emissiveIntensity: 0.5 });
const GOLD = gilt(0xffcf3a, 0xd99a00), DEEP = gilt(0xf59a14, 0xa85a00), SILVER = metal(0xdfe8ef), BRONZE = gilt(0xd8702e, 0x8a3208), STEEL = metal(0x9fb0bd, 0.32);
const RED = paint(0xd40f08), BLUE = paint(0x0b4fc4), WHITE = paint(0xf6f8fa), YELLOW = paint(0xffbe00), GREEN = paint(0x0f9a3a), DARK = paint(0x1d2b38);

const mesh = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true; return m; };
const group = (...parts) => new THREE.Group().add(...parts);
const box = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 5, r);
const tube = (r, h, r2 = r) => new THREE.CylinderGeometry(r2, r, h, 40);
const lathe = points => new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), 72);
const slab = (shape, depth, bevel) => { const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 8, curveSegments: 32 }); return g.translate(0, 0, -depth / 2); };
const outline = (points, close = true) => { const s = new THREE.Shape(points.map(p => new THREE.Vector2(...p))); if (close) s.closePath(); return s; };
const turned = (g, x, y, z = 0) => { g.rotation.set(x, y, z); return group(g); };

function starShape(R, r = R * 0.52, soft = 0.12) { // points and corners rounded with short curves
  const p = Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 + Math.PI / 2, k = i % 2 ? r : R; return new THREE.Vector2(Math.cos(a) * k, Math.sin(a) * k); });
  const s = new THREE.Shape();
  p.forEach((c, i) => { const a = c.clone().lerp(p[(i + 9) % 10], soft * 2), b = c.clone().lerp(p[(i + 1) % 10], soft * 2); if (i) s.lineTo(a.x, a.y); else s.moveTo(a.x, a.y); s.quadraticCurveTo(c.x, c.y, b.x, b.y); });
  return s;
}
const star = (R, mat = GOLD, depth = 0.16, bevel = 0.1) => mesh(slab(starShape(R), depth, bevel), mat);

function coin() {
  const g = group(mesh(lathe([[0, -0.1], [0.8, -0.1], [0.84, -0.16], [0.96, -0.16], [1, -0.12], [1, 0.12], [0.96, 0.16], [0.84, 0.16], [0.8, 0.1], [0, 0.1]]), GOLD, 0, 0, 0, Math.PI / 2));
  // A three-storey tower, the mark of the game.
  [[0.62, -0.36], [0.5, -0.05], [0.38, 0.26]].forEach(([w, y]) => g.add(mesh(box(w * 1.25, 0.26, 0.2, 0.05), DEEP, 0, y + 0.02, 0.1)));
  return g;
}
const flat = (x, y, z, turn = 0) => { const c = coin(), g = group(c); c.rotation.x = -Math.PI / 2; g.position.set(x, y, z); g.rotation.y = turn; return g; };
function coins() {
  const g = new THREE.Group();
  [[-0.75, 0, 0, 4], [0.95, 0, -0.35, 3], [0.15, 0, 0.95, 2]].forEach(([x, , z, n], k) => { for (let i = 0; i < n; i++) g.add(flat(x + Math.sin(i * 9 + k) * 0.06, i * 0.32, z + Math.cos(i * 7) * 0.06, i)); });
  const up = coin(); up.position.set(0.2, 1.35, 0.55); up.rotation.set(-0.15, 0.35, 0.25); g.add(up);
  return turned(g, 0.42, 0.2);
}
function cup(mat) {
  const g = group(mesh(lathe([[0, -0.1], [0.12, -0.1], [0.42, 0.1], [0.66, 0.45], [0.74, 0.95], [0.82, 1], [0.8, 1.05], [0.7, 1.03], [0.6, 0.5], [0.3, 0.16], [0, 0.1]]), mat),
    mesh(lathe([[0, -0.72], [0.4, -0.72], [0.36, -0.62], [0.14, -0.5], [0.1, -0.3], [0.2, -0.2], [0.12, -0.08], [0, -0.08]]), mat), mesh(box(1, 0.3, 1, 0.07), DARK, 0, -0.86), mesh(box(0.55, 0.14, 0.06, 0.03), mat, 0, -0.86, 0.5));
  for (const s of [-1, 1]) g.add(mesh(new THREE.TorusGeometry(0.3, 0.07, 16, 40, Math.PI * 1.25), mat, s * 0.72, 0.58, 0, 0, 0, s > 0 ? -1.9 : 1.75 + Math.PI * 0.05));
  const s = star(0.26, mat, 0.05, 0.03); s.position.set(0, 0.52, 0.66); s.rotation.x = -0.25; g.add(s);
  return turned(g, 0.16, -0.32);
}
function bow() {
  const g = group(mesh(new THREE.SphereGeometry(0.15, 24, 18), YELLOW));
  for (const s of [-1, 1]) { const loop = mesh(new THREE.TorusGeometry(0.26, 0.1, 18, 40), YELLOW, s * 0.34, 0.12, 0, 0.1, s * 0.5, s * 0.35); loop.scale.set(1.15, 0.75, 1.3); g.add(loop); }
  return g;
}
function gift() {
  const g = group(mesh(box(1.55, 1.15, 1.55, 0.09), RED, 0, -0.35), mesh(box(1.72, 0.36, 1.72, 0.09), RED, 0, 0.33),
    mesh(box(0.34, 1.17, 1.6, 0.03), YELLOW, 0, -0.35), mesh(box(1.6, 1.17, 0.34, 0.03), YELLOW, 0, -0.35), mesh(box(0.38, 0.39, 1.77, 0.03), YELLOW, 0, 0.33), mesh(box(1.77, 0.39, 0.38, 0.03), YELLOW, 0, 0.33));
  const b = bow(); b.position.y = 0.66; g.add(b);
  return turned(g, 0.36, 0.55);
}
// A site strongbox. Open, the lid is up and gold shows.
function chest(open) {
  const lid = group(mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.9, 48, 1, false, 0, Math.PI), BLUE, 0, 0, 0, 0, 0, Math.PI / 2));
  for (const x of [-0.72, 0.72]) lid.add(mesh(new THREE.CylinderGeometry(0.67, 0.67, 0.2, 48, 1, false, 0, Math.PI), GOLD, x, 0, 0, 0, 0, Math.PI / 2));
  lid.add(mesh(box(2, 0.13, 1.32, 0.05), GOLD, 0, 0.03));
  lid.children.forEach(m => { m.position.z += 0.62; });
  lid.position.set(0, 0.1, -0.62);
  if (open) lid.rotation.x = -1.15;
  const g = group(mesh(box(1.9, 0.95, 1.24, 0.06), BLUE, 0, -0.42), mesh(box(2, 0.15, 1.32, 0.05), GOLD, 0, -0.84), lid);
  for (const x of [-0.72, 0.72]) g.add(mesh(box(0.2, 0.97, 1.32, 0.04), GOLD, x, -0.42));
  if (open) { g.add(mesh(box(1.78, 0.1, 1.12, 0.03), new THREE.MeshStandardMaterial({ color: 0xffc23c, emissive: 0xff9d14, emissiveIntensity: 1.3 }), 0, 0.03)); for (let i = 0; i < 15; i++) { const c = coin(); c.scale.setScalar(0.27); c.position.set(-0.72 + (i % 5) * 0.36, 0.15 + (i % 3) * 0.06, -0.3 + Math.floor(i / 5) * 0.3); c.rotation.set(-1.2 + (i % 4) * 0.3, i * 1.3, i); g.add(c); } }
  const plate = star(0.3, GOLD, 0.1, 0.05); plate.position.set(0, -0.18, 0.68); g.add(plate);
  return turned(g, 0.32, -0.42);
}
function brace(extra) {
  const g = new THREE.Group(), beam = (w, x, y, a, z = 0) => g.add(mesh(box(w, 0.24, 0.24, 0.05), RED, x, y, z, 0, 0, a));
  beam(2.25, 0, 0, Math.PI / 4, 0.06); beam(2.25, 0, 0, -Math.PI / 4, -0.12);
  for (const s of [-1, 1]) g.add(mesh(box(0.28, 2.05, 0.34, 0.05), STEEL, s * 0.86, 0));
  for (const x of [-0.86, 0.86]) for (const y of [-0.74, 0.74]) g.add(mesh(tube(0.1, 0.16), YELLOW, x, y, 0.2, Math.PI / 2));
  g.add(mesh(tube(0.22, 0.2), YELLOW, 0, 0, 0.2, Math.PI / 2));
  if (extra) { const p = group(mesh(tube(0.52, 0.22), GREEN, 0, 0, 0, Math.PI / 2), mesh(box(0.62, 0.18, 0.16, 0.05), WHITE, 0, 0, 0.14), mesh(box(0.18, 0.62, 0.16, 0.05), WHITE, 0, 0, 0.14)); p.position.set(0.75, -0.72, 0.42); g.add(p); }
  return turned(g, 0.12, -0.38);
}
function gear() {
  const s = new THREE.Shape(), n = 8;
  for (let i = 0; i < n * 4; i++) { const a = ((i + 0.5) / (n * 4)) * Math.PI * 2, r = i % 4 < 2 ? 1 : 0.74; if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  s.closePath(); s.holes.push(new THREE.Path().absarc(0, 0, 0.34, 0, Math.PI * 2, true));
  return turned(group(mesh(slab(s, 0.3, 0.07), paint(0xb9cbd9)), mesh(new THREE.TorusGeometry(0.5, 0.05, 12, 48), YELLOW, 0, 0, 0.21)), 0.16, -0.42);
}
function calendar() {
  const g = group(mesh(box(1.8, 1.75, 0.4, 0.14), WHITE), mesh(box(1.82, 0.56, 0.44, 0.12), RED, 0, 0.62));
  for (const x of [-0.48, 0.48]) g.add(mesh(new THREE.TorusGeometry(0.14, 0.05, 14, 30), STEEL, x, 0.92, 0, 0, Math.PI / 2));
  [[0.95, -0.55], [0.75, -0.25], [0.55, 0.05]].forEach(([w, y], i) => g.add(mesh(box(w, 0.25, 0.14, 0.05), [BLUE, YELLOW, RED][i], 0, y, 0.22)));
  return turned(g, 0.16, -0.38);
}
function flag() {
  const g = group(mesh(tube(0.07, 2.2), GOLD, -0.6, 0), mesh(new THREE.SphereGeometry(0.13, 24, 18), GOLD, -0.6, 1.15), mesh(lathe([[0, 0], [0.62, 0], [0.6, 0.12], [0.3, 0.26], [0, 0.28]]), DARK, -0.6, -1.15));
  const w = new THREE.BoxGeometry(1.55, 0.95, 0.09, 40, 1, 1), p = w.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + 0.775; p.setZ(i, p.getZ(i) + Math.sin(x * 4) * 0.13 * Math.min(1, x * 2)); }
  w.computeVertexNormals();
  g.add(mesh(w, RED, 0.22, 0.58));
  const s = star(0.24, GOLD, 0.05, 0.03); s.position.set(0.22, 0.58, 0.15); s.rotation.y = 0.35; g.add(s);
  return turned(g, 0.12, -0.3);
}
function zen() { // balanced stones, with a leaf
  const stone = (r, y, x, c, s = 0.5) => { const m = mesh(new THREE.SphereGeometry(r, 48, 32), paint(c, { roughness: 0.55, clearcoat: 0.35 }), x, y); m.scale.y = s; return m; };
  const leaf = new THREE.Shape(); leaf.moveTo(0, 0); leaf.quadraticCurveTo(0.62, 0.3, 0.55, 1.05); leaf.quadraticCurveTo(-0.2, 0.75, 0, 0);
  return turned(group(stone(1, -0.72, 0, 0x5f7383), stone(0.72, -0.02, 0.06, 0x8da3b2, 0.52), stone(0.48, 0.5, -0.05, 0xc9d7e0, 0.55), mesh(slab(leaf, 0.04, 0.03), GREEN, 0, 0.72, 0, 0, 0, -0.2)), 0.18, -0.2);
}
function flame() {
  const drop = k => { const s = new THREE.Shape(); s.moveTo(0.05 * k, 1.15 * k); s.bezierCurveTo(0.15 * k, 0.55 * k, 0.82 * k, 0.3 * k, 0.78 * k, -0.35 * k); s.bezierCurveTo(0.74 * k, -1.2 * k, -0.74 * k, -1.2 * k, -0.78 * k, -0.35 * k); s.bezierCurveTo(-0.8 * k, 0.05 * k, -0.5 * k, 0.2 * k, -0.42 * k, 0.5 * k); s.bezierCurveTo(-0.2 * k, 0.3 * k, 0.05 * k, 0.6 * k, 0.05 * k, 1.15 * k); return s; };
  const inner = mesh(slab(drop(0.52), 0.16, 0.1), paint(0xffc21a, { emissive: 0xff9a00, emissiveIntensity: 0.5 }), 0, -0.38, 0.22);
  return turned(group(mesh(slab(drop(0.95), 0.24, 0.13), paint(0xf53a05, { emissive: 0xd02000, emissiveIntensity: 0.2 })), inner), 0.08, -0.32);
}
function heart() {
  const s = new THREE.Shape(); s.moveTo(0, -0.85); s.bezierCurveTo(-1.35, 0.05, -0.95, 0.95, -0.42, 0.85); s.bezierCurveTo(-0.15, 0.8, 0, 0.6, 0, 0.45); s.bezierCurveTo(0, 0.6, 0.15, 0.8, 0.42, 0.85); s.bezierCurveTo(0.95, 0.95, 1.35, 0.05, 0, -0.85);
  return turned(group(mesh(slab(s, 0.12, 0.24), RED)), 0.05, -0.28);
}
function torch() { // welding: a bolt of light
  const s = outline([[0.25, 1.1], [-0.72, -0.12], [-0.12, -0.12], [-0.32, -1.1], [0.72, 0.24], [0.1, 0.24]]);
  return turned(group(mesh(slab(s, 0.26, 0.1), paint(0xffc400, { emissive: 0xffa800, emissiveIntensity: 0.25 }))), 0.08, -0.38);
}
function crown() {
  const g = new THREE.Group(), band = new THREE.CylinderGeometry(0.98, 0.84, 1, 80, 1, true), p = band.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, 0.12 + 0.62 * Math.abs(((Math.atan2(p.getZ(i), p.getX(i)) / (Math.PI * 2) * 6 + 6.5) % 1) - 0.5) * 2);
  band.computeVertexNormals();
  const skin = GOLD.clone(); skin.side = THREE.DoubleSide;
  g.add(mesh(band, skin), mesh(new THREE.TorusGeometry(0.85, 0.1, 16, 80), GOLD, 0, -0.48, 0, Math.PI / 2));
  for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * Math.PI * 2 + Math.PI / 6 * 0, x = Math.cos(a), z = Math.sin(a); g.add(mesh(new THREE.SphereGeometry(0.13, 24, 18), GOLD, x * 0.99, 0.82, z * 0.99)); g.add(mesh(new THREE.OctahedronGeometry(0.15, 2), i % 2 ? RED : BLUE, x * 0.92, -0.12, z * 0.92)); }
  return turned(g, 0.3, 0.26);
}
function noads() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 200; const x = c.getContext('2d'); x.fillStyle = '#f6f8fa'; x.fillRect(0, 0, 256, 200); x.fillStyle = '#1d2b38'; x.font = '900 140px Arial'; x.textAlign = 'center'; x.fillText('AD', 128, 150);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return turned(group(mesh(box(1.5, 1.15, 0.2, 0.1), WHITE), mesh(new THREE.PlaneGeometry(1.2, 0.94), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), 0, 0, 0.105), mesh(new THREE.TorusGeometry(0.95, 0.13, 20, 80), RED, 0, 0, 0.22), mesh(box(1.8, 0.24, 0.2, 0.06), RED, 0, 0, 0.24, 0, 0, -Math.PI / 4)), 0.08, -0.32);
}
function lock() {
  return turned(group(mesh(box(1.5, 1.2, 0.6, 0.16), GOLD, 0, -0.35), mesh(new THREE.TorusGeometry(0.46, 0.13, 20, 48, Math.PI), STEEL, 0, 0.5), mesh(tube(0.13, 0.5), STEEL, -0.46, 0.3), mesh(tube(0.13, 0.5), STEEL, 0.46, 0.3), mesh(tube(0.17, 0.1), DARK, 0, -0.25, 0.3, Math.PI / 2), mesh(box(0.14, 0.4, 0.1, 0.03), DARK, 0, -0.48, 0.3)), 0.1, -0.34);
}

export const PROPS = {
  coin: () => turned(coin(), 0.06, -0.38), coins, star: () => turned(group(star(1.05, GOLD, 0.2, 0.15)), 0.06, -0.3), heart, gift, chest: () => chest(false), chestopen: () => chest(true),
  gold: () => cup(GOLD), silver: () => cup(SILVER), bronze: () => cup(BRONZE), brace: () => brace(false), spare: () => brace(true), torch, gear, calendar, flag, zen, flame, crown, noads, lock,
};
