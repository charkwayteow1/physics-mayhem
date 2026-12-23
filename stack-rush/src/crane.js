// The tower crane: lattice mast and jib, trolley, hook block and the cables that hold each floor.
import * as THREE from 'three';
import { Shape } from './shape.js';
import { WIDTH } from './materials.js';

const MAST = new THREE.Vector3(-4.6, 0, -8.2);
const SECTION = 1.5;

export const CRANES = {
  signal: { name: 'Signal red', color: 0xd13a24, cost: 0 },
  yellow: { name: 'Site yellow', color: 0xf0a81c, cost: 400 },
  white: { name: 'Harbour white', color: 0xe9ecec, cost: 900 },
  green: { name: 'Bottle green', color: 0x1f6a4c, cost: 1600 },
  cobalt: { name: 'Cobalt', color: 0x1f4fb0, cost: 2600 },
  black: { name: 'Blackout', color: 0x1b1d20, cost: 4200 },
  gold: { name: 'Solid gold', color: 0xf2b63c, cost: 9000, metal: 1 },
};

// A square lattice boom along +y, `len` long, made of thin round tubes.
function lattice(s, len, size, tube, step) {
  const h = size / 2, corners = [[-h, -h], [h, -h], [h, h], [-h, h]];
  const bar = (a, b, r) => {
    const d = new THREE.Vector3().subVectors(b, a), g = new THREE.CylinderGeometry(r, r, d.length(), 5, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    s.add(g, { at: a.clone().add(b).multiplyScalar(0.5).toArray() });
  };
  const at = (k, y) => new THREE.Vector3(corners[k % 4][0], y, corners[k % 4][1]);
  for (let k = 0; k < 4; k++) bar(at(k, 0), at(k, len), tube);
  for (let y = 0, i = 0; y < len - 0.01; y += step, i++) for (let k = 0; k < 4; k++) {
    const flip = (i + k) % 2;
    bar(at(k + flip, y), at(k + 1 - flip, Math.min(len, y + step)), tube * 0.55);
    bar(at(k, y), at(k + 1, y), tube * 0.55);
  }
}

export class Crane {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.paint = new THREE.MeshStandardMaterial({ color: CRANES.signal.color, roughness: 0.45, metalness: 0.2 });
    this.metal = new THREE.MeshStandardMaterial({ color: 0x33373b, roughness: 0.4, metalness: 0.8 });
    const cast = m => { m.castShadow = true; m.frustumCulled = false; return m; };

    const mast = new Shape();
    lattice(mast, SECTION, 0.95, 0.055, SECTION / 2);
    this.mast = new THREE.InstancedMesh(mast.build(), this.paint, 30);
    this.mast.frustumCulled = false;
    this.group.add(this.mast);

    // The top turns to put the trolley right over the tower.
    this.top = new THREE.Group();
    this.group.add(this.top);
    const jib = new Shape();
    lattice(jib, 17, 0.62, 0.045, 0.62);
    const g = jib.build().rotateZ(-Math.PI / 2); // along +x
    this.top.add(new THREE.Mesh(g, this.paint));
    const back = new Shape();
    lattice(back, 5, 0.62, 0.045, 0.62);
    this.top.add(new THREE.Mesh(back.build().rotateZ(Math.PI / 2), this.paint));
    const extra = new Shape();
    lattice(extra, 2.6, 0.7, 0.045, 0.65);
    this.top.add(new THREE.Mesh(extra.build(), this.paint));
    const cab = new Shape();
    cab.box(0.85, 0.95, 0.8, 0.95, -0.55, 0.75, { color: 0xf0ede6 });
    cab.box(0.87, 0.5, 0.82, 0.96, -0.42, 0.75, { color: 0x1c2a33 });
    for (let i = 0; i < 3; i++) cab.box(0.5, 1.3, 0.75, -4.6 + i * 0.55, -0.7, 0, { color: 0x8f8d88 });
    this.top.add(new THREE.Mesh(cab.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })));
    const stay = (x, y0) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, Math.hypot(x, 2.6 - y0), 5), this.metal); c.position.set(x / 2, (2.6 + y0) / 2, 0); c.rotation.z = Math.atan2(x, 2.6 - y0); this.top.add(c); };
    stay(11, 0.3); stay(5.5, 0.3); stay(-4.6, 0.3);
    this.top.rotation.y = Math.atan2(MAST.z, -MAST.x);
    this.reach = Math.hypot(MAST.x, MAST.z);

    const trolley = new Shape();
    trolley.box(0.9, 0.16, 0.8, 0, -0.42, 0); trolley.box(0.5, 0.2, 0.4, 0, -0.56, 0);
    this.trolley = cast(new THREE.Mesh(trolley.build(), this.metal));
    scene.add(this.trolley);

    // Hook block and four slings, all children of the hanging pivot.
    this.hook = new THREE.Group();
    scene.add(this.hook);
    const block = new Shape();
    block.box(0.34, 0.42, 0.2, 0, 0, 0); block.add(new THREE.CylinderGeometry(0.16, 0.16, 0.26, 18), { at: [0, 0.08, 0], rot: [Math.PI / 2, 0, 0] });
    block.add(new THREE.TorusGeometry(0.1, 0.035, 8, 16, 4.4), { at: [0, -0.32, 0], rot: [0, 0, -0.6] });
    this.hook.add(cast(new THREE.Mesh(block.build(), this.paint)));
    const cable = new THREE.CylinderGeometry(0.016, 0.016, 1, 5);
    this.cables = [-0.1, 0.1].map(x => { const c = new THREE.Mesh(cable, this.metal); c.userData.x = x; scene.add(c); c.frustumCulled = false; return c; });
    this.slings = new THREE.Group();
    this.slingLen = 0;
    const h = WIDTH / 2 - 0.12, drop = 1.05, len = Math.hypot(h, h, drop);
    for (const [x, z] of [[-h, -h], [h, -h], [h, h], [-h, h]]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, len, 5), this.metal);
      c.position.set(x / 2, -0.38 - drop / 2, z / 2);
      c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-x, drop, -z).normalize());
      this.slings.add(c);
    }
    this.hook.add(this.slings);
    this.m = new THREE.Matrix4();
    this.hold = 1.43; // from the hook block down to the floor's roof
    this.y = null;
  }

  setStyle(id) {
    const c = CRANES[id] || CRANES.signal;
    this.paint.color.set(c.color);
    this.paint.metalness = c.metal ? 1 : 0.2;
    this.paint.roughness = c.metal ? 0.22 : 0.45;
  }

  // hookY: pivot height. load: {x, y, a, h} of the hanging floor, or null while the hook is empty.
  update(hookX, hookY, load, dt, width = 1) {
    this.group.position.x = hookX;
    this.y = this.y === null || Math.abs(hookY - this.y) > 12 ? hookY : this.y + (hookY - this.y) * (1 - Math.exp(-dt * 6));
    const y = this.y + 0.6, base = y - 0.3;
    for (let i = 0; i < 30; i++) this.mast.setMatrixAt(i, this.m.makeTranslation(MAST.x, base - (i + 1) * SECTION, MAST.z));
    this.mast.instanceMatrix.needsUpdate = true;
    this.top.position.set(MAST.x, y, MAST.z);
    this.trolley.position.set(hookX, y, 0);
    this.trolley.rotation.y = this.top.rotation.y;
    if (load) {
      const up = load.h + this.hold;
      this.hook.position.set(load.x - Math.sin(load.a) * up, load.y + Math.cos(load.a) * up, 0);
      this.hook.rotation.z = load.a;
    } else {
      // Empty hook: winds up and settles over the middle.
      const k = 1 - Math.exp(-dt * 5);
      this.hook.position.x += (hookX - this.hook.position.x) * k;
      this.hook.position.y += (this.y - 1.6 - this.hook.position.y) * k;
      this.hook.rotation.z *= 1 - k;
    }
    this.slings.visible = !!load;
    this.slings.scale.set(width, 1, width);
    const from = new THREE.Vector3(), to = new THREE.Vector3(), d = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const c of this.cables) {
      from.set(hookX + c.userData.x, y - 0.6, 0);
      to.set(this.hook.position.x + c.userData.x, this.hook.position.y + 0.2, 0);
      d.subVectors(to, from);
      c.position.copy(from).add(to).multiplyScalar(0.5);
      c.scale.y = d.length();
      c.quaternion.setFromUnitVectors(up, d.normalize());
    }
  }
}
