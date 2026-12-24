// Draws a run: turns the simulation's numbers into the picture, and moves the camera.
import * as THREE from 'three';
import { Sky } from './sky.js';
import { World } from './world.js';
import { Birds } from './birds.js';
import { Crane } from './crane.js';
import { Floors, night } from './floors.js';
import { Fx } from './fx.js';
import { Weather } from './weather.js';
import { HAZARDS } from './sim.js';
import { Debris } from './collapse.js';
import { WIDTH } from './materials.js';

const base = import.meta.env?.BASE_URL || './';
const VISIBLE = 26; // floors drawn below the top

function load(loader, name, setup) {
  return loader.loadAsync(`${base}tex/${name}.webp`).then(t => { setup(t); return t; });
}

export async function loadTextures(onProgress = () => {}) {
  const loader = new THREE.TextureLoader();
  let done = 0;
  const kinds = ['concrete', 'timber', 'brick', 'steel'], skies = ['golden', 'day', 'dusk'];
  const total = kinds.length * 3 + skies.length + 2;
  const step = p => p.then(t => { onProgress(++done / total); return t; });
  const tile = srgb => t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; };
  const sky = t => { t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; };
  const [sets, photos, gd, gn] = await Promise.all([
    Promise.all(kinds.map(k => Promise.all([step(load(loader, `${k}_diff`, tile(true))), step(load(loader, `${k}_nor`, tile(false))), step(load(loader, `${k}_arm`, tile(false)))]))),
    Promise.all(skies.map(k => step(load(loader, `sky_${k}`, sky)))),
    step(load(loader, 'ground_diff', tile(true))), step(load(loader, 'ground_nor', tile(false))),
  ]);
  return {
    ground: { diff: gd, nor: gn },
    sets: Object.fromEntries(kinds.map((k, i) => [k, { diff: sets[i][0], nor: sets[i][1], arm: sets[i][2] }])),
    photos: Object.fromEntries(skies.map((k, i) => [k, photos[i]])),
  };
}

export class View {
  constructor(canvas, textures) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.5, 900);
    this.sky = new Sky(this.scene, this.renderer, textures.photos);
    this.world = new World(this.scene, this.sky, textures);
    this.birds = new Birds(this.scene, this.world.shared);
    this.crane = new Crane(this.scene);
    this.floors = new Floors(this.scene, textures.sets);
    this.fx = new Fx(this.scene);
    this.weather = new Weather(this.scene);
    this.gloom = 0; // how far a storm has closed in
    this.debris = new Debris();
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(); this.z = new THREE.Vector3(0, 0, 1);
    this.time = 0;
    this.shake = 0;
    this.punch = 0; // the camera leans in on a Perfect
    this.squash = new Map(); // floor -> seconds since it landed
    this.cam = { y: 3, dist: 1, yaw: 0.42, x: 0, pitch: 0 };
    this.mode = 'menu';
    this.ratio = Math.min(2, window.devicePixelRatio || 1);
    this.slow = 0;
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fx.setScale(h * this.ratio * 1.6);
    // Portrait phones need the full swing in view; wide screens would otherwise be too close.
    this.fit = Math.max(1, 0.52 / this.camera.aspect);
  }

  // When most frames miss 60 a second, lower the resolution a little. Only if it is still clearly slow, lower it further, then draw shadows every other frame. Never undone in this session.
  watchSpeed(ms) {
    const shadows = this.renderer.shadowMap;
    if (!shadows.autoUpdate) shadows.needsUpdate = (this.odd = !this.odd);
    if (ms > 1000 || document.hidden) return; // back from another app
    const share = Math.min(0.3, ms / 550); // by time, so a very slow device is helped as quickly
    this.slow += ((ms > (this.ratio > 1.7 ? 18.5 : 21) ? 1 : 0) - this.slow) * share;
    if (this.slow < 0.6) return;
    if (this.ratio > 1.2) {
      this.ratio = Math.max(1.2, this.ratio - 0.3);
      this.resize();
    } else shadows.autoUpdate = false;
    this.slow = 0;
  }

  reset(place = 'city') {
    this.debris.clear();
    this.fx.clear();
    this.squash.clear();
    this.world.setPlace(place);
    this.gloom = 0;
    this.fall = null;
    this.zoom = 0;
    this.crane.y = null;
  }

  draw(kind, x, y, a, h, tint, sx = 1, sy = 1) {
    this.q.setFromAxisAngle(this.z, a);
    this.floors.add(kind, this.m.compose(this.p.set(x, y, 0), this.q, this.s.set(sx, sy, sx)), tint);
  }

  startFall(sim, from, dir) {
    const { blocks } = sim, falling = blocks.slice(from);
    const loose = Math.max(1, falling.length);
    this.debris.setSolid(blocks.slice(Math.max(0, from - 12), from), sim.w, 0);
    falling.forEach((b, i) => {
      const k = (i + 1) / loose;
      this.debris.add({ ...b, tint: this.tint(b) }, sim.w, { vx: dir * (0.5 + k * 1.7), vy: 0, vz: (Math.random() - 0.35) * 0.5, spin: -dir * (0.25 + 0.35 * k), twist: (Math.random() - 0.5) * 0.35 });
    });
    this.standing = blocks.slice(0, from);
    this.fall = { t: 0, y: sim.topY, dir, from: blocks[from]?.y ?? 0 };
    this.shake = 0.5;
  }

  tint(b) { return ((b.i * 0.618) % 1); }

  // sim may be null (menu before the first run). dt is real seconds, sdt game seconds.
  frame(sim, dt, sdt, { guide = false, menu = false } = {}) {
    this.time += dt;
    const top = sim.topY, metres = this.lookMetres ?? sim.metres;
    this.floors.begin();
    const list = this.fall ? this.standing : sim.blocks;
    const width = sim.w / WIDTH;
    for (let i = Math.max(0, list.length - VISIBLE - (menu ? 20 : 0)); i < list.length; i++) {
      const b = list[i];
      let sy = 1, sx = 1;
      const t = this.squash.get(b);
      if (t !== undefined) { // a short, heavy settle
        const n = t + dt;
        if (n > 0.32) this.squash.delete(b); else { this.squash.set(b, n); const k = Math.sin((n / 0.32) * Math.PI * 2) * (1 - n / 0.32) * 0.09; sy = 1 - k; sx = 1 + k * 0.45; }
      }
      this.draw(b.mat, b.x, b.y, b.a, b.h, this.tint(b), width * sx, sy);
    }
    const hang = sim.block && sim.block.state !== 'falling' ? sim.block : null;
    if (sim.block) this.draw(sim.block.mat, sim.block.x, sim.block.y, sim.block.a, sim.block.h, 0.5, width);
    if (this.debris.items.length) {
      this.debris.update(sdt, top - 34, (it, speed) => this.onHit?.(it, speed));
      for (const it of this.debris.items) {
        this.q.set(it.q.x, it.q.y, it.q.z, it.q.w);
        // Bodies turn about their middle, models are built from their base.
        this.p.set(0, -it.h / 2, 0).applyQuaternion(this.q);
        this.p.x += it.x; this.p.y += it.y; this.p.z += it.z;
        this.floors.add(it.mat, this.m.compose(this.p, this.q, this.s.set(width, 1, width)), it.tint);
      }
    }
    this.floors.end();

    this.crane.update(sim.hookX, sim.hookY ?? top + 8, hang, dt, width);
    const roof = sim.blocks.length ? { x: sim.topX, y: top, a: sim.topA } : { x: 0, y: 0, a: 0 };
    const over = hang && Math.abs(hang.x - roof.x) < sim.w * 0.5;
    const aligned = hang ? Math.max(0, 1 - Math.abs(hang.x - roof.x) / (sim.w * 0.13)) : 0;
    this.fx.guide(guide && !!hang && hang.state === 'hanging', hang?.x ?? null, hang?.y ?? 0, over ? { x: roof.x, y: roof.y + (hang.x - roof.x) * Math.tan(roof.a), a: roof.a } : null, sim.w, aligned);
    this.fx.update(sdt, this.camera);

    this.showHazard(sim, dt);
    this.sky.set(metres, this.gloom, this.still ? 0 : this.weather.light);
    night.value = this.sky.look.night;
    this.moveCamera(sim, dt, menu);
    this.world.update(this.cam.y, metres, this.camera, sim.root().x);
    this.birds.update(this.cam.y, metres);
    this.world.barge.rotation.z = sim.root().a;
    this.world.barge.position.x = sim.root().x;
    this.sky.follow(this.cam.y, this.camera, this.time);
    this.renderer.render(this.scene, this.camera);
  }

  // Storms and earthquakes: the sky closes in, the ground shakes, dust comes off the tower.
  showHazard(sim, dt) {
    const h = this.fall ? null : sim.hazard;
    const coming = h?.kind === 'storm' ? (h.t < 0 ? 0.75 * (1 + h.t / HAZARDS.storm.warn) : Math.max(0.75 * (h.t < 2), sim.force('storm'))) : 0;
    this.gloom += (coming - this.gloom) * (1 - Math.exp(-dt * 2.2));
    if (this.gloom < 0.004) this.gloom = 0;
    this.weather.update(dt, this.cam.y, this.gloom, sim.gust);
    const quake = this.fall ? 0 : sim.force('quake');
    if (!quake || !dt) return;
    this.shake = Math.max(this.shake, quake * 0.42);
    if ((this.nextDust = (this.nextDust ?? 0) - dt) > 0) return;
    this.nextDust = 0.09;
    const b = sim.blocks[Math.max(0, sim.blocks.length - 1 - Math.floor(Math.random() * 9))], side = Math.random() < 0.5 ? -1 : 1;
    if (b) this.fx.crumble(b.x + (side * sim.w) / 2, b.y, sim.w);
    if (sim.topY < 14) this.fx.cloud((Math.random() - 0.5) * 12, -0.2, (Math.random() - 0.5) * 9, 1, 0.8);
  }

  moveCamera(sim, dt, menu) {
    const c = this.cam, ease = k => 1 - Math.exp(-dt * k);
    const wide = this.camera.aspect > 0.8;
    let y = sim.topY, dist = 23.5 * this.fit, yaw = 0.40, pitch = 0.095, x = sim.hookX, lift = 2.9;
    if (menu) { dist = (wide ? 25 : 23) * this.fit; yaw = 0.55 + Math.sin(this.time * 0.09) * 0.22; pitch = 0.07; lift = wide ? 0.6 : 0.2; x = sim.topX - (wide ? 3.6 : 0); }
    if (this.zoom) dist *= 1 + this.zoom;
    if (this.fall) {
      // Hang back and watch, then follow the pieces down.
      const f = this.fall;
      f.t += dt;
      const items = this.debris.items;
      const low = items.length ? items.reduce((s, i) => s + i.y, 0) / items.length : f.y - 12;
      const k = THREE.MathUtils.smoothstep(f.t, 0.7, 2.4);
      y = THREE.MathUtils.lerp(f.y, Math.max(low, f.y - 16), k * 0.8);
      y = Math.max(y, Math.min(f.y, 2.6)); // never low enough to see past the edge of the site
      pitch = 0.095 + 0.06 * k;
      x = sim.hookX + f.dir * 1.4 * k;
      dist *= 1 + 0.32 * THREE.MathUtils.smoothstep(f.t, 0, 1.6);
      yaw += f.dir * -0.28 * k;
      lift = 1;
    }
    const jump = this.snap ? 1 : ease(this.fall ? 3.2 : 4);
    c.y += (y - c.y) * jump;
    c.x += (x - c.x) * jump;
    c.dist += (dist - c.dist) * (this.snap ? 1 : ease(2.4));
    c.yaw += (yaw - c.yaw) * (this.snap ? 1 : ease(1.8));
    c.pitch += (pitch - c.pitch) * (this.snap ? 1 : ease(2));
    c.lift = c.lift === undefined || this.snap ? lift : c.lift + (lift - c.lift) * ease(2);
    this.snap = false;
    this.shake *= Math.exp(-dt * 5);
    this.punch *= Math.exp(-dt * 7);
    const near = c.dist * (1 - (this.still ? 0 : this.punch) * 0.028);
    const sh = this.still ? 0 : this.shake, t = this.time;
    const look = this.p.set(c.x + Math.sin(t * 61) * sh * 0.12, c.y + c.lift + Math.sin(t * 73) * sh * 0.14, 0);
    this.camera.position.set(look.x + Math.sin(c.yaw) * Math.cos(c.pitch) * near, look.y + Math.sin(c.pitch) * near, Math.cos(c.yaw) * Math.cos(c.pitch) * near);
    this.camera.lookAt(look);
  }

  landed(b, sim, grade, combo) {
    this.squash.set(b, 0);
    const y = b.y, x = b.x;
    if (grade === 'perfect') { this.fx.perfect(x, y, b.a, sim.w, combo); this.fx.puff(x, y, 0.5, sim.w); this.shake = Math.max(this.shake, 0.16 + combo * 0.015); }
    else { this.fx.puff(x, y, grade === 'good' ? 0.9 : 1.3, sim.w); this.shake = Math.max(this.shake, 0.28); }
  }

  // Where a point of the tower is on screen, in CSS pixels.
  project(x, y, z = 0) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  }

  // Prepare every shader once, so nothing stutters the first time it appears.
  async warm() {
    const shown = [this.weather.rain, this.weather.bolt, this.fx.aid, this.birds.mesh, this.world.clouds, this.world.earth, this.world.harbour, this.fx.ring, this.fx.beam, this.fx.line, this.fx.shadow, this.fx.shards, this.fx.dust.mesh, this.fx.sparks.mesh];
    const was = shown.map(o => o.visible);
    shown.forEach(o => { o.visible = true; });
    this.scene.traverse(o => { if (o.isInstancedMesh && !o.visible) { o.visible = true; o.userData.warm = true; } });
    await this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
    // Draw it all once, behind the loading screen: textures and models only reach the graphics chip when first drawn.
    for (const photo of Object.values(this.sky.photos)) this.renderer.initTexture(photo);
    this.floors.begin();
    for (const kind of Object.keys(this.floors.kinds)) this.draw(kind, 0, 0, 0, 1, 0.5);
    this.floors.end();
    this.renderer.render(this.scene, this.camera);
    shown.forEach((o, i) => { o.visible = was[i]; });
    this.scene.traverse(o => { if (o.userData.warm) { o.visible = false; delete o.userData.warm; } });
  }
}

