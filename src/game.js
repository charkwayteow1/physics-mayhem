// Core game: rendering, physics, shooting, scoring, level flow.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MATERIALS, PROJECTILES, UPGRADES, ACHIEVEMENTS, upgradeCost } from './data.js';
import { generateLevel, THEMES, hashString } from './level.js';
import { FX } from './fx.js';
import { makeTextures } from './textures.js';
import { writeSave, todayKey } from './save.js';

const GRAVITY = -14;
const STEP = 1 / 60;
const BASE_SPEED = 30;
const KILL_Y = -2.2;

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();

export class Game {
  constructor(canvas, save, audio) {
    this.canvas = canvas;
    this.save = save;
    this.audio = audio;
    this.ui = null;
    this.state = 'menu';
    this.blocks = [];
    this.projectiles = [];
    this.singularities = [];
    this.pendingExplosions = [];
    this.timeScale = 1;
    this.slowmoT = 0;
    this.shake = 0;
    this.accum = 0;
    this.selected = 'cannonball';
    this.levelData = null;
    this.menuSpin = 0;
    this.fpsSamples = [];
    this.lowQuality = save.settings.quality === 'low';
  }

  async init() {
    await RAPIER.init();
    this.setupRenderer();
    this.setupScene();
    this.setupInput();
    this.textures = makeTextures();
    this.buildMaterials();
    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ---------------------------------------------------------------- setup

  setupRenderer() {
    const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !this.lowQuality, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = !this.lowQuality;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = r;
    this.applyQuality();
  }

  applyQuality() {
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(this.lowQuality ? Math.min(dpr, 1) : Math.min(dpr, 2));
    this.renderer.shadowMap.enabled = !this.lowQuality;
    if (this.sun) this.sun.castShadow = !this.lowQuality;
    this.scene?.traverse(o => { if (o.material) o.material.needsUpdate = true; });
  }

  setQuality(low) {
    this.lowQuality = low;
    this.applyQuality();
  }

  setupScene() {
    const scene = new THREE.Scene();
    this.scene = scene;
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 600);
    this.camera.position.set(18, 12, 18);

    // Sky dome with vertical gradient
    this.skyUniforms = { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() } };
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(400, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: this.skyUniforms,
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(vP.y*0.5+0.5,0.0,1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 1.6)), 1.0); }',
      }),
    );
    scene.add(sky);
    this.sky = sky;

    scene.fog = new THREE.Fog(0xbfe2ff, 60, 220);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x445566, 0.8);
    scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(20, 35, 12);
    sun.castShadow = !this.lowQuality;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -22;
    sc.right = sc.top = 22;
    sc.near = 1;
    sc.far = 120;
    scene.add(sun);
    scene.add(sun.target);
    this.sun = sun;

    this.fx = new FX(scene);
    this.makeClouds();

    // Aim helpers
    const reticle = new THREE.Mesh(
      new THREE.RingGeometry(0.25, 0.38, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide }),
    );
    reticle.renderOrder = 10;
    reticle.visible = false;
    scene.add(reticle);
    this.reticle = reticle;
    const trajGeo = new THREE.BufferGeometry();
    trajGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(60 * 3), 3));
    this.traj = new THREE.Points(trajGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.18, transparent: true, opacity: 0.85, depthWrite: false }));
    this.traj.visible = false;
    this.traj.frustumCulled = false;
    scene.add(this.traj);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 70;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minPolarAngle = 0.15;
    this.controls.rotateSpeed = 0.6;
  }

  makeClouds() {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, transparent: true, opacity: 0.92 });
    const n = 70;
    const clouds = new THREE.InstancedMesh(geo, mat, n * 5);
    const d = new THREE.Object3D();
    let k = 0;
    this.cloudData = [];
    for (let i = 0; i < n; i++) {
      const r = 30 + Math.random() * 120;
      const a = Math.random() * Math.PI * 2;
      const y = -25 - Math.random() * 25 + (Math.random() < 0.25 ? 40 + Math.random() * 30 : 0);
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
      for (let j = 0; j < 5; j++) {
        const s = 3 + Math.random() * 4;
        d.position.set(cx + (Math.random() - 0.5) * 10, y + Math.random() * 2, cz + (Math.random() - 0.5) * 6);
        d.scale.set(s * 1.4, s * 0.7, s);
        d.updateMatrix();
        clouds.setMatrixAt(k++, d.matrix);
      }
    }
    this.scene.add(clouds);
    this.clouds = clouds;
  }

  buildMaterials() {
    this.blockMats = {};
    for (const [k, m] of Object.entries(MATERIALS)) {
      this.blockMats[k] = new THREE.MeshStandardMaterial({
        color: m.color,
        map: this.textures[k] || null,
        roughness: m.roughness,
        metalness: m.metalness,
        transparent: !!m.transparent,
        opacity: m.opacity ?? 1,
        emissive: m.emissive ?? 0x000000,
        envMapIntensity: 1,
      });
    }
    this.boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.ballGeo = new THREE.SphereGeometry(1, 24, 16);
    this.projMats = {};
    for (const p of PROJECTILES) {
      this.projMats[p.id] = new THREE.MeshStandardMaterial({
        color: p.color, roughness: 0.3, metalness: 0.7,
        emissive: ['drill', 'singularity', 'meteor'].includes(p.id) ? p.color : 0x000000,
        emissiveIntensity: p.id === 'meteor' ? 1.5 : 0.6,
      });
    }
    // Simple env lighting for metals
    const pm = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 8), new THREE.MeshBasicMaterial({ color: 0x8899aa, side: THREE.BackSide })));
    const l = new THREE.Mesh(new THREE.BoxGeometry(4, 1, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    l.position.y = 8;
    envScene.add(l);
    this.scene.environment = pm.fromScene(envScene, 0.04).texture;
    this.scene.environmentIntensity = 0.6;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 70 : 55;
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- input

  setupInput() {
    const c = this.canvas;
    this.pointer = new THREE.Vector2();
    this.hasHover = false;
    let down = null;
    c.addEventListener('pointerdown', e => {
      this.audio.unlock();
      down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    });
    c.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') {
        this.hasHover = true;
        this.setPointer(e.clientX, e.clientY);
      }
    });
    c.addEventListener('pointerleave', () => { this.hasHover = false; });
    c.addEventListener('pointerup', e => {
      if (!down || down.id !== e.pointerId) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const dt = performance.now() - down.t;
      down = null;
      if (moved < 10 && dt < 450 && e.button === 0) {
        this.setPointer(e.clientX, e.clientY);
        this.onTap();
      }
    });
    window.addEventListener('keydown', e => {
      if (this.state !== 'playing') return;
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= PROJECTILES.length) this.selectProjectile(PROJECTILES[n - 1].id);
      if (e.key === ' ') {
        e.preventDefault();
        if (this.hasHover) this.onTap();
      }
    });
  }

  setPointer(x, y) {
    this.pointer.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  }

  onTap() {
    if (this.state !== 'playing') return;
    // Tapping while a cluster shot is in the air splits it.
    const cl = this.projectiles.find(p => p.type.id === 'cluster' && !p.split && p.alive);
    if (cl) {
      this.splitCluster(cl);
      return;
    }
    this.fire();
  }

  // ---------------------------------------------------------------- level management

  clearLevel() {
    if (this.world) {
      this.world.free();
      this.world = null;
    }
    for (const m of Object.values(this.instMeshes || {})) {
      this.scene.remove(m);
      m.dispose();
    }
    this.instMeshes = {};
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    for (const s of this.singularities) this.scene.remove(s.mesh);
    if (this.island) {
      this.scene.remove(this.island);
      this.island.traverse(o => { o.geometry?.dispose(); });
    }
    this.blocks = [];
    this.projectiles = [];
    this.singularities = [];
    this.pendingExplosions = [];
    this.fx.clear();
  }

  startLevel(levelNum, { daily = false, preview = false } = {}) {
    this.clearLevel();
    const seed = daily ? hashString('daily-' + todayKey()) : null;
    const dailyLevel = daily ? Math.max(12, Math.min(40, this.save.level + 5)) : levelNum;
    const L = generateLevel(dailyLevel, { seed, daily });
    L.level = daily ? 'Daily' : levelNum;
    this.levelData = L;
    this.levelNum = levelNum;
    this.daily = daily;

    this.world = new RAPIER.World({ x: 0, y: GRAVITY, z: 0 });
    this.world.timestep = STEP;
    this.eventQueue = new RAPIER.EventQueue(true);

    this.applyTheme(THEMES[L.themeIdx]);
    this.buildIslands(L.islands, L.islandRadius);

    // Count blocks per material for instanced meshes
    const counts = {};
    for (const b of L.blocks) counts[b.mat] = (counts[b.mat] || 0) + 1;
    for (const [mat, n] of Object.entries(counts)) {
      const im = new THREE.InstancedMesh(this.boxGeo, this.blockMats[mat], n);
      im.castShadow = true;
      im.receiveShadow = true;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      this.scene.add(im);
      this.instMeshes[mat] = im;
    }

    const yAxis = new THREE.Vector3(0, 1, 0);
    let totalValue = 0;
    for (const spec of L.blocks) {
      const m = MATERIALS[spec.mat];
      _q.setFromAxisAngle(yAxis, spec.rot);
      const bd = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(spec.x, spec.y, spec.z)
        .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
        .setSleeping(true)
        .setLinearDamping(0.05)
        .setAngularDamping(0.15);
      const body = this.world.createRigidBody(bd);
      const cd = RAPIER.ColliderDesc.cuboid(spec.sx / 2, spec.sy / 2, spec.sz / 2)
        .setDensity(m.density)
        .setFriction(m.friction)
        .setRestitution(m.restitution);
      this.world.createCollider(cd, body);
      this.blocks.push({ body, mat: spec.mat, size: new THREE.Vector3(spec.sx, spec.sy, spec.sz), alive: true, pv: { x: 0, y: 0, z: 0 }, pos: new THREE.Vector3(spec.x, spec.y, spec.z) });
      totalValue += m.value;
    }
    this.totalBlocks = this.blocks.length;
    this.totalValue = totalValue;

    // Player loadout
    const up = this.save.upgrades;
    this.shotsLeft = L.shots + (up.shots || 0);
    this.shotsTotal = this.shotsLeft;
    this.charges = {};
    for (const p of PROJECTILES) {
      if (p.charges != null) this.charges[p.id] = this.save.unlocked[p.id] ? p.charges + (up.charges || 0) : 0;
    }
    if (!this.save.unlocked[this.selected] || (this.charges[this.selected] === 0)) this.selected = 'cannonball';

    this.knocked = 0;
    this.score = 0;
    this.combo = 0;
    this.comboT = 0;
    this.bestCombo = 0;
    this.lastShotT = 0;
    this.time = 0;
    this.endTimer = 0;
    this.shotsFired = 0;
    this.knockedOnShot1 = 0;
    this.goldHit = 0;
    this.tntHit = 0;
    this.glassHit = 0;
    this.targetReachedAnnounced = false;
    this.state = 'playing';

    // Camera framing
    const h = L.height;
    const dist = Math.max(14, L.islandRadius * 2.3 + h * 0.6);
    const ang = Math.random() * Math.PI * 2;
    this.controls.target.set(0, Math.min(h * 0.4, 6), 0);
    this.camera.position.set(Math.cos(ang) * dist, h * 0.5 + dist * 0.35, Math.sin(ang) * dist);
    this.controls.maxDistance = Math.max(40, dist * 2);
    this.controls.enabled = true;
    this.controls.autoRotate = false;
    this.controls.update();

    if (!preview) this.ui?.onLevelStart(this);
  }

  applyTheme(t) {
    this.skyUniforms.top.value.set(t.top);
    this.skyUniforms.bottom.value.set(t.bottom);
    this.scene.fog.color.set(t.fog);
    this.sun.color.set(t.sun);
    this.hemi.intensity = t.ambient;
    this.theme = t;
    this.clouds.material.color.set(t.fog).lerp(new THREE.Color(0xffffff), 0.6);
  }

  buildIslands(islands, extentR) {
    const g = new THREE.Group();
    const t = this.theme;
    const topMat = new THREE.MeshStandardMaterial({ color: t.grass, roughness: 0.95, map: this.textures.grass });
    const rockMat = new THREE.MeshStandardMaterial({ color: t.rock, roughness: 1, flatShading: true });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, transparent: true, opacity: 0.35 });
    this.islandMeshes = [];
    for (const is of islands) {
      const R = is.r;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.97, 0.6, 48), topMat);
      top.position.set(is.x, -0.3, is.z);
      top.receiveShadow = true;
      g.add(top);
      this.islandMeshes.push(top);
      const coneGeo = new THREE.ConeGeometry(R * 0.97, R * 1.7, 11, 4);
      const pos = coneGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) < R * 0.8) {
          pos.setX(i, pos.getX(i) * (0.85 + Math.random() * 0.3));
          pos.setZ(i, pos.getZ(i) * (0.85 + Math.random() * 0.3));
        }
      }
      coneGeo.computeVertexNormals();
      const cone = new THREE.Mesh(coneGeo, rockMat);
      cone.rotation.x = Math.PI;
      cone.position.set(is.x, -0.6 - R * 0.85, is.z);
      cone.castShadow = true;
      g.add(cone);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.1, 6, 64), rimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(is.x, 0.01, is.z);
      g.add(rim);
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(is.x, -1, is.z));
      this.world.createCollider(RAPIER.ColliderDesc.cylinder(1, R).setFriction(0.9), body);
    }
    this.scene.add(g);
    this.island = g;

    // Sun shadow frustum sized to level
    const s = Math.max(14, extentR + 4);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -s;
    sc.right = sc.top = s;
    sc.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- shooting

  selectProjectile(id) {
    if (!this.save.unlocked[id]) return;
    if (this.charges[id] === 0) return;
    this.selected = id;
    this.audio.click();
    this.ui?.updateHUD(this);
  }

  speedFor(type) {
    return BASE_SPEED * (1 + 0.08 * (this.save.upgrades.power || 0)) * type.speed;
  }

  // Returns {origin, velocity, target} or null.
  computeAim() {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(this.pointer, this.camera);
    const targets = [...Object.values(this.instMeshes), ...this.islandMeshes];
    const hits = ray.intersectObjects(targets, false);
    const origin = _v.copy(this.camera.position).add(new THREE.Vector3(0, -0.5, 0)).addScaledVector(ray.ray.direction, 1.2).clone();
    const type = PROJECTILES.find(p => p.id === this.selected);
    let target;
    if (hits.length) target = hits[0].point.clone();
    else target = ray.ray.origin.clone().addScaledVector(ray.ray.direction, 40);

    if (type.id === 'meteor') {
      const dir = _v2.copy(target).sub(this.camera.position).setY(0).normalize();
      const o = target.clone().addScaledVector(dir, -14).add(new THREE.Vector3(0, 38, 0));
      const vel = target.clone().sub(o).normalize().multiplyScalar(42);
      return { origin: o, velocity: vel, target, gravity: false };
    }

    const v = this.speedFor(type);
    const g = -GRAVITY;
    const diff = target.clone().sub(origin);
    const dx = Math.hypot(diff.x, diff.z);
    const dy = diff.y;
    const horiz = new THREE.Vector3(diff.x, 0, diff.z).normalize();
    const v2 = v * v;
    const disc = v2 * v2 - g * (g * dx * dx + 2 * dy * v2);
    let angle;
    if (disc >= 0 && dx > 0.01) angle = Math.atan2(v2 - Math.sqrt(disc), g * dx);
    else angle = Math.PI / 4;
    const vel = horiz.multiplyScalar(Math.cos(angle) * v);
    vel.y = Math.sin(angle) * v;
    return { origin, velocity: vel, target, gravity: true, hit: hits.length > 0 };
  }

  fire() {
    if (this.shotsLeft <= 0) return;
    const type = PROJECTILES.find(p => p.id === this.selected);
    if (type.charges != null && !(this.charges[type.id] > 0)) return;
    const aim = this.computeAim();
    if (!aim) return;
    this.shotsLeft--;
    this.shotsFired++;
    if (type.charges != null) {
      this.charges[type.id]--;
      if (this.charges[type.id] <= 0) this.selected = 'cannonball';
    }
    this.save.stats.shots++;
    this.spawnProjectile(type, aim.origin, aim.velocity);
    this.lastShotT = this.time;
    this.endTimer = 0;
    this.audio.shoot(type.speed);
    if (type.id === 'meteor') this.audio.whoosh();
    this.shake = Math.max(this.shake, 0.12);
    this.ui?.updateHUD(this);
  }

  spawnProjectile(type, origin, vel, radiusScale = 1, extra = {}) {
    const r = type.radius * radiusScale;
    const massMul = 1 + 0.15 * (this.save.upgrades.mass || 0);
    const bd = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(origin.x, origin.y, origin.z)
      .setLinvel(vel.x, vel.y, vel.z)
      .setCcdEnabled(true)
      .setAngularDamping(0.3);
    const body = this.world.createRigidBody(bd);
    if (type.id === 'meteor' || type.id === 'drill') body.setGravityScale(type.id === 'drill' ? 0.25 : 0.6, true);
    this.world.createCollider(RAPIER.ColliderDesc.ball(r).setDensity(type.density * massMul).setRestitution(0.2).setFriction(0.5), body);
    const mesh = new THREE.Mesh(this.ballGeo, this.projMats[type.id]);
    mesh.scale.setScalar(r);
    mesh.castShadow = true;
    mesh.position.copy(origin);
    this.scene.add(mesh);
    const p = { type, body, mesh, r, age: 0, alive: true, impacted: false, impactT: 0, pv: { ...vel }, split: false, ...extra };
    this.projectiles.push(p);
    return p;
  }

  splitCluster(p) {
    p.split = true;
    const t = p.body.translation();
    const v = p.body.linvel();
    this.removeProjectile(p);
    const base = new THREE.Vector3(v.x, v.y, v.z);
    const type = PROJECTILES.find(x => x.id === 'cannonball');
    for (let i = 0; i < 8; i++) {
      const spread = new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5) * 0.6, (Math.random() - 0.5)).multiplyScalar(base.length() * 0.35);
      const vel = base.clone().add(spread);
      this.spawnProjectile(type, new THREE.Vector3(t.x + (Math.random() - 0.5) * 0.6, t.y + (Math.random() - 0.5) * 0.6, t.z + (Math.random() - 0.5) * 0.6), vel, 0.8, { child: true });
    }
    this.fx.ring(new THREE.Vector3(t.x, t.y, t.z), 0xb08aff, 2.5);
    this.audio.shatter();
  }

  removeProjectile(p) {
    if (!p.alive) return;
    p.alive = false;
    this.world.removeRigidBody(p.body);
    this.scene.remove(p.mesh);
  }

  // ---------------------------------------------------------------- destruction & scoring

  explode(pos, radius, power, source = 'tnt') {
    const blast = 1 + 0.12 * (this.save.upgrades.blast || 0);
    if (source === 'tnt') {
      const tb = 1 + 0.15 * (this.save.upgrades.tnt || 0);
      radius *= tb;
      power *= tb;
    } else {
      radius *= blast;
      power *= blast;
    }
    this.fx.explosion(pos, radius);
    this.audio.explosion(Math.min(1.5, radius / 4));
    this.shake = Math.max(this.shake, Math.min(1.2, radius * 0.12));
    const r2 = radius * radius;
    for (const b of this.blocks) {
      if (!b.alive) continue;
      const t = b.body.translation();
      const dx = t.x - pos.x, dy = t.y - pos.y, dz = t.z - pos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2) continue;
      const d = Math.sqrt(d2) || 0.01;
      const fall = 1 - d / radius;
      const m = MATERIALS[b.mat];
      if (m.explode && !b.fuse) {
        b.fuse = true;
        this.pendingExplosions.push({ block: b, t: 0.06 + Math.random() * 0.12 });
        continue;
      }
      if (m.shatter && fall > 0.35) {
        this.shatterBlock(b);
        continue;
      }
      const mass = b.body.mass();
      const dv = power * fall / (0.7 + 0.3 * m.density);
      const nx = dx / d, ny = dy / d + 0.35, nz = dz / d;
      b.body.applyImpulse({ x: nx * dv * mass, y: ny * dv * mass, z: nz * dv * mass }, true);
      b.body.applyTorqueImpulse({ x: (Math.random() - 0.5) * mass * dv * 0.3, y: (Math.random() - 0.5) * mass * dv * 0.3, z: (Math.random() - 0.5) * mass * dv * 0.3 }, true);
    }
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      const t = p.body.translation();
      const d = Math.hypot(t.x - pos.x, t.y - pos.y, t.z - pos.z);
      if (d < radius && d > 0.01) {
        const k = power * (1 - d / radius) * p.body.mass() * 0.5 / d;
        p.body.applyImpulse({ x: (t.x - pos.x) * k, y: (t.y - pos.y) * k, z: (t.z - pos.z) * k }, true);
      }
    }
    if (radius > 5) this.slowmo(0.45, 0.5);
  }

  detonateTNT(b) {
    if (!b.alive) return;
    const t = b.body.translation();
    const pos = new THREE.Vector3(t.x, t.y, t.z);
    this.destroyBlock(b, 'exploded');
    this.explode(pos, 3.8, 22, 'tnt');
  }

  shatterBlock(b) {
    if (!b.alive) return;
    const t = b.body.translation();
    const pos = new THREE.Vector3(t.x, t.y, t.z);
    const vol = b.size.x * b.size.y * b.size.z;
    this.fx.debris(pos, MATERIALS[b.mat].color, Math.min(18, 6 + Math.round(vol * 6)), 4, 0.14);
    this.audio.shatter();
    this.destroyBlock(b, 'shattered');
  }

  destroyBlock(b, how) {
    if (!b.alive) return;
    b.alive = false;
    const t = b.body.translation();
    b.pos.set(t.x, t.y, t.z);
    this.world.removeRigidBody(b.body);
    this.scoreBlock(b, how);
  }

  scoreBlock(b, how) {
    if (b.scored) return;
    b.scored = true;
    this.knocked++;
    const m = MATERIALS[b.mat];
    const window = 1.4 + 0.35 * (this.save.upgrades.combo || 0);
    if (this.comboT > 0) this.combo++;
    else this.combo = 1;
    this.comboT = window;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    const mult = Math.min(10, 1 + (this.combo - 1) * 0.1);
    const pts = Math.round(m.value * mult);
    this.score += pts;
    if (this.shotsFired <= 1) this.knockedOnShot1++;
    if (b.mat === 'gold') {
      this.goldHit++;
      this.audio.coin();
      this.ui?.floatText(b.pos, `+${pts} GOLD`, 'gold');
    } else if (this.combo % 5 === 0 || pts >= 60) {
      this.ui?.floatText(b.pos, `+${pts}`, this.combo >= 20 ? 'hot' : '');
    }
    if (b.mat === 'tnt') this.tntHit++;
    if (how === 'shattered') this.glassHit++;
    if (this.combo > 1 && this.combo % 3 === 0) this.audio.combo(this.combo);
    if (this.combo === 25 || this.combo === 50 || this.combo === 100) {
      this.slowmo(0.3, 0.9);
      this.ui?.banner(`x${this.combo} COMBO!`);
    }
    this.ui?.updateHUD(this);
    const pct = this.knocked / this.totalBlocks;
    if (!this.targetReachedAnnounced && pct >= this.levelData.target) {
      this.targetReachedAnnounced = true;
      this.ui?.banner('TARGET REACHED!');
      this.ui?.updateHUD(this);
    }
  }

  slowmo(scale, dur) {
    this.timeScale = Math.min(this.timeScale, scale);
    this.slowmoT = Math.max(this.slowmoT, dur);
  }

  // ---------------------------------------------------------------- simulation

  physicsStep() {
    const w = this.world;
    // Singularities pull things in
    for (const s of this.singularities) {
      s.t += STEP;
      const pull = s.t < s.dur;
      for (const b of this.blocks) {
        if (!b.alive) continue;
        const t = b.body.translation();
        const dx = s.pos.x - t.x, dy = s.pos.y - t.y, dz = s.pos.z - t.z;
        const d = Math.hypot(dx, dy, dz);
        if (d > s.radius || d < 0.3) continue;
        if (pull) {
          const k = (1 - d / s.radius) * 26 * STEP * b.body.mass() / d;
          b.body.applyImpulse({ x: dx * k, y: dy * k + 0.2 * b.body.mass() * STEP * 14, z: dz * k }, true);
        }
      }
    }
    for (let i = this.singularities.length - 1; i >= 0; i--) {
      const s = this.singularities[i];
      if (s.t >= s.dur) {
        this.scene.remove(s.mesh);
        this.singularities.splice(i, 1);
        this.explode(s.pos, 7, 30, 'proj');
      }
    }

    w.step(this.eventQueue);

    // Block impacts: detect sudden velocity change
    for (const b of this.blocks) {
      if (!b.alive) continue;
      const body = b.body;
      if (body.isSleeping()) {
        b.pv.x = b.pv.y = b.pv.z = 0;
        continue;
      }
      const v = body.linvel();
      const dvx = v.x - b.pv.x, dvy = v.y - b.pv.y - GRAVITY * STEP, dvz = v.z - b.pv.z;
      const dv = Math.sqrt(dvx * dvx + dvy * dvy + dvz * dvz);
      b.pv.x = v.x; b.pv.y = v.y; b.pv.z = v.z;
      const m = MATERIALS[b.mat];
      if (dv > 1.6) {
        if (m.shatter && dv > m.shatter) {
          this.shatterBlock(b);
          continue;
        }
        if (m.explode && dv > m.explode && !b.fuse) {
          b.fuse = true;
          this.pendingExplosions.push({ block: b, t: 0.05 });
        }
        this.audio.impact(dv, b.mat);
        if (dv > 7 && Math.random() < 0.4) {
          const t = body.translation();
          this.fx.debris(t, m.color, 3, 2.5, 0.1);
        }
      }
      const t = body.translation();
      if (t.y < KILL_Y && !b.scored) this.scoreBlock(b, 'knocked');
      if (t.y < -40) {
        b.alive = false;
        this.world.removeRigidBody(body);
      }
    }

    // Projectiles
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      p.age += STEP;
      const v = p.body.linvel();
      const dv = Math.hypot(v.x - p.pv.x, v.y - p.pv.y - GRAVITY * STEP * p.body.gravityScale(), v.z - p.pv.z);
      p.pv = { x: v.x, y: v.y, z: v.z };
      const t = p.body.translation();
      if (!p.impacted && dv > 4) {
        p.impacted = true;
        p.impactT = p.age;
        this.shake = Math.max(this.shake, Math.min(0.5, p.r * 0.25));
        if (p.type.id === 'meteor') {
          this.explode(new THREE.Vector3(t.x, t.y, t.z), p.type.explosive.radius, p.type.explosive.power, 'proj');
          this.removeProjectile(p);
          continue;
        }
        if (p.type.id === 'singularity') {
          this.makeSingularity(new THREE.Vector3(t.x, t.y + 0.5, t.z));
          this.removeProjectile(p);
          continue;
        }
      }
      if (p.type.id === 'cluster' && !p.split && p.age > 0.55) {
        this.splitCluster(p);
        continue;
      }
      if (p.type.id === 'singularity' && !p.impacted && p.age > 1.1) {
        this.makeSingularity(new THREE.Vector3(t.x, t.y, t.z));
        this.removeProjectile(p);
        continue;
      }
      if (p.type.id === 'bomb' && ((p.impacted && p.age - p.impactT > p.type.explosive.delay) || p.age > 4)) {
        this.explode(new THREE.Vector3(t.x, t.y, t.z), p.type.explosive.radius, p.type.explosive.power, 'proj');
        this.removeProjectile(p);
        continue;
      }
      if (t.y < -40 || p.age > 14) this.removeProjectile(p);
    }
    this.projectiles = this.projectiles.filter(p => p.alive);

    // Chain-reaction explosions
    for (let i = this.pendingExplosions.length - 1; i >= 0; i--) {
      const e = this.pendingExplosions[i];
      e.t -= STEP;
      if (e.t <= 0) {
        this.pendingExplosions.splice(i, 1);
        this.detonateTNT(e.block);
      }
    }
  }

  makeSingularity(pos) {
    const mesh = new THREE.Mesh(this.ballGeo, new THREE.MeshBasicMaterial({ color: 0x0a0010 }));
    mesh.position.copy(pos);
    mesh.scale.setScalar(0.6);
    const halo = new THREE.Mesh(this.ballGeo, new THREE.MeshBasicMaterial({ color: 0xb04dff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.setScalar(1.8);
    mesh.add(halo);
    this.scene.add(mesh);
    this.singularities.push({ pos, mesh, t: 0, dur: 2.4, radius: 10 * (1 + 0.12 * (this.save.upgrades.blast || 0)) });
    this.audio.hum(2.4);
    this.fx.implode(pos, 8);
  }

  syncVisuals() {
    const idx = {};
    for (const k of Object.keys(this.instMeshes)) idx[k] = 0;
    for (const b of this.blocks) {
      if (!b.alive) continue;
      const t = b.body.translation();
      const r = b.body.rotation();
      _v.set(t.x, t.y, t.z);
      _q.set(r.x, r.y, r.z, r.w);
      _m.compose(_v, _q, b.size);
      const im = this.instMeshes[b.mat];
      im.setMatrixAt(idx[b.mat]++, _m);
    }
    for (const [k, im] of Object.entries(this.instMeshes)) {
      im.count = idx[k];
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
    }
    for (const p of this.projectiles) {
      const t = p.body.translation();
      const r = p.body.rotation();
      p.mesh.position.set(t.x, t.y, t.z);
      p.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      // trails
      if (p.type.id === 'meteor') this.fx.debris(p.mesh.position, Math.random() < 0.5 ? 0xff7a1a : 0xffd040, 3, 1.5, 0.3, -0.2);
      else if (p.type.id === 'drill') this.fx.debris(p.mesh.position, 0x29e0ff, 1, 0.3, 0.1, 0);
      else if (!p.impacted && Math.random() < 0.5) this.fx.debris(p.mesh.position, 0xffffff, 1, 0.2, 0.07, 0);
    }
    for (const s of this.singularities) {
      const k = s.t / s.dur;
      s.mesh.scale.setScalar(0.6 + Math.sin(s.t * 30) * 0.05 + k * 0.6);
      s.mesh.rotation.y += 0.2;
      if (Math.random() < 0.8) {
        const a = Math.random() * Math.PI * 2;
        this.fx.particles.push({
          p: new THREE.Vector3(s.pos.x + Math.cos(a) * 6, s.pos.y + (Math.random() - 0.5) * 3, s.pos.z + Math.sin(a) * 6),
          v: new THREE.Vector3(-Math.cos(a) * 9, 0, -Math.sin(a) * 9),
          r: new THREE.Euler(), av: new THREE.Vector3(5, 5, 5), s: 0.12, life: 0.6, age: 0, c: new THREE.Color(0xc080ff), g: 0,
        });
      }
    }
  }

  updateAimPreview() {
    const show = this.state === 'playing' && this.hasHover && this.shotsLeft > 0;
    this.reticle.visible = show;
    this.traj.visible = show;
    if (!show) return;
    const aim = this.computeAim();
    if (!aim) return;
    this.reticle.position.copy(aim.target).add(new THREE.Vector3(0, 0.03, 0));
    this.reticle.lookAt(this.camera.position);
    this.reticle.material.color.set(aim.hit === false ? 0xff6666 : 0xffffff);
    const arr = this.traj.geometry.attributes.position.array;
    const p = aim.origin.clone();
    const v = aim.velocity.clone();
    const g = aim.gravity ? GRAVITY * (this.selected === 'drill' ? 0.25 : 1) : GRAVITY * 0.6;
    let n = 0;
    const tTotal = aim.origin.distanceTo(aim.target) / Math.max(1, aim.velocity.length()) * 1.05;
    const dt = Math.max(0.01, tTotal / 40);
    for (let i = 0; i < 60; i++) {
      if (i > 2 && i < 42) {
        arr[n * 3] = p.x; arr[n * 3 + 1] = p.y; arr[n * 3 + 2] = p.z;
        n++;
      }
      v.y += g * dt;
      p.addScaledVector(v, dt);
    }
    this.traj.geometry.setDrawRange(0, n);
    this.traj.geometry.attributes.position.needsUpdate = true;
  }

  // ---------------------------------------------------------------- level end

  checkEnd(dt) {
    if (this.state !== 'playing') return;
    const pct = this.knocked / this.totalBlocks;
    const busy = this.projectiles.length > 0 || this.singularities.length > 0 || this.pendingExplosions.length > 0;
    if (pct >= 0.999) {
      this.endTimer += dt;
      if (this.endTimer > 1.2) this.finishLevel();
      return;
    }
    if (this.shotsLeft > 0) return;
    if (busy) {
      this.endTimer = 0;
      return;
    }
    // Wait for things to settle (or timeout) after the last shot
    let moving = 0;
    for (const b of this.blocks) if (b.alive && !b.body.isSleeping()) {
      const v = b.body.linvel();
      if (v.x * v.x + v.y * v.y + v.z * v.z > 0.5) moving++;
    }
    this.endTimer += dt;
    const since = this.time - this.lastShotT;
    if ((moving < 2 && this.endTimer > 1.5) || since > 9) this.finishLevel();
  }

  finishLevel() {
    if (this.state !== 'playing') return;
    this.state = 'result';
    const L = this.levelData;
    const pct = this.knocked / this.totalBlocks;
    const passed = pct >= L.target;
    let stars = 0;
    if (passed) stars = 1 + (pct >= L.stars[1] ? 1 : 0) + (pct >= L.stars[2] ? 1 : 0);
    const shotBonus = passed ? this.shotsLeft * Math.round(150 + (this.daily ? 40 : this.levelNum) * 15) : 0;
    const finalScore = this.score + shotBonus;
    const coinMul = (1 + 0.2 * (this.save.upgrades.coins || 0)) * (L.boss ? 2 : 1);
    let coins = Math.round((finalScore / 6) * coinMul * (passed ? 1 : 0.5)) + this.goldHit * MATERIALS.gold.coins;
    if (passed) coins += stars * 20;

    const s = this.save;
    const st = s.stats;
    st.blocks += this.knocked;
    st.tnt += this.tntHit;
    st.gold += this.goldHit;
    st.glass += this.glassHit;
    st.maxCombo = Math.max(st.maxCombo, this.bestCombo);
    if (passed && this.shotsFired === 1) st.oneShot++;
    if (pct >= 0.999) st.perfect++;
    let newBest = false;
    let dailyBonus = 0;

    if (this.daily) {
      const today = todayKey();
      const yest = todayKey(new Date(Date.now() - 86400000));
      if (s.daily.date !== today) {
        s.daily.streak = s.daily.lastPlayed === yest ? s.daily.streak + 1 : 1;
        s.daily.date = today;
        s.daily.best = 0;
        dailyBonus = 300 + 200 * Math.min(10, s.daily.streak);
        coins += dailyBonus;
      }
      s.daily.lastPlayed = today;
      if (finalScore > s.daily.best) {
        s.daily.best = finalScore;
        newBest = true;
      }
    } else {
      const n = this.levelNum;
      if (passed) {
        st.levelsCleared++;
        s.stars[n] = Math.max(s.stars[n] || 0, stars);
        if (n >= s.level) s.level = n + 1;
      }
      if (finalScore > (s.best[n] || 0)) {
        s.best[n] = finalScore;
        newBest = passed;
      }
    }
    s.coins += coins;
    st.coinsEarned += coins;
    const unlockedAch = this.checkAchievements();
    writeSave(s);

    if (passed) this.audio.win(stars); else this.audio.lose();
    this.ui?.showResult({
      passed, stars, pct, score: this.score, shotBonus, finalScore, coins, newBest, bestCombo: this.bestCombo,
      level: this.levelNum, daily: this.daily, boss: L.boss, dailyBonus, achievements: unlockedAch,
    });
  }

  checkAchievements() {
    const got = [];
    for (const a of ACHIEVEMENTS) {
      if (this.save.achievements[a.id]) continue;
      if (a.check(this.save)) {
        this.save.achievements[a.id] = Date.now();
        this.save.coins += a.reward;
        got.push(a);
      }
    }
    return got;
  }

  buyUpgrade(id) {
    const u = UPGRADES.find(x => x.id === id);
    const lvl = this.save.upgrades[id] || 0;
    if (lvl >= u.max) return false;
    const cost = upgradeCost(u, lvl);
    if (this.save.coins < cost) return false;
    this.save.coins -= cost;
    this.save.upgrades[id] = lvl + 1;
    this.checkAchievements();
    writeSave(this.save);
    this.audio.coin();
    return true;
  }

  buyProjectile(id) {
    const p = PROJECTILES.find(x => x.id === id);
    if (this.save.unlocked[id] || this.save.level < p.unlockLevel || this.save.coins < p.cost) return false;
    this.save.coins -= p.cost;
    this.save.unlocked[id] = true;
    this.checkAchievements();
    writeSave(this.save);
    this.audio.coin();
    return true;
  }

  // ---------------------------------------------------------------- main loop

  showMenuScene() {
    // A pretty idle scene behind the menus
    if (!this.world || this.state === 'playing' || this.state === 'paused') this.startLevel(Math.max(1, this.save.level), { preview: true });
    this.state = 'menu';
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.6;
  }

  frame() {
    let dt = Math.min(0.05, this.clock.getDelta());
    this.audio.frame();
    if (this.slowmoT > 0) {
      this.slowmoT -= dt;
      if (this.slowmoT <= 0) this.timeScale = 1;
    } else if (this.timeScale < 1) {
      this.timeScale = Math.min(1, this.timeScale + dt * 2);
    }
    const sdt = dt * this.timeScale;

    if (this.world && (this.state === 'playing' || this.state === 'result' || this.state === 'menu')) {
      if (this.state === 'playing') this.time += sdt;
      this.accum += sdt;
      let steps = 0;
      while (this.accum >= STEP && steps < 4) {
        this.physicsStep();
        this.accum -= STEP;
        steps++;
      }
      if (steps === 4) this.accum = 0;
      this.syncVisuals();
      if (this.comboT > 0) {
        this.comboT -= sdt;
        if (this.comboT <= 0) {
          this.combo = 0;
          this.ui?.updateHUD(this);
        }
      }
      this.checkEnd(sdt);
    }

    this.fx.update(sdt);
    this.controls.update();
    this.updateAimPreview();
    this.save.stats.playTime += dt;

    // Camera shake
    const cam = this.camera;
    const saved = cam.position.clone();
    if (this.shake > 0 && this.save.settings.shake) {
      const s = this.shake * this.shake;
      cam.position.x += (Math.random() - 0.5) * s * 1.2;
      cam.position.y += (Math.random() - 0.5) * s * 1.2;
      cam.position.z += (Math.random() - 0.5) * s * 1.2;
    }
    this.shake = Math.max(0, this.shake - dt * 1.8);
    this.clouds.rotation.y += dt * 0.004;
    this.renderer.render(this.scene, cam);
    cam.position.copy(saved);

    this.ui?.tick(dt);
    this.autoQuality(dt);
  }

  autoQuality(dt) {
    if (this.save.settings.quality !== 'auto' || this.lowQuality) return;
    this.fpsSamples.push(dt);
    if (this.fpsSamples.length >= 180) {
      const avg = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;
      this.fpsSamples.length = 0;
      if (avg > 1 / 38) this.setQuality(true);
    }
  }
}
