// Core game: rendering, physics, shooting, fracture, scoring, level flow.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { MATERIALS, PROJECTILES, UPGRADES, ACHIEVEMENTS, upgradeCost, CHEST_STARS, TRAILS, careerOf, careerReward } from './data.js';
import { generateLevel, ONE_SHOT_KINDS, GAUNTLET_TWISTS } from './level.js';
import { Airstrike } from './airstrike.js';
import { hashString, mulberry32 } from './rng.js';
import { makeLensPass, applyGrade } from './lens.js';
import { PhonePost } from './phonepost.js';
import { coinsFor, rescueCost } from './economy.js';
import { makeGroundMaterial, makeRockMaterial, makeCliffMaterial } from './terrain.js';
import { FX } from './fx.js';
import { Birds } from './birds.js';
import { Balloons } from './balloons.js';
import { Particles } from './particles.js';
import { generatePBR } from './pbr.js';
import { loadRealTextures } from './realtex.js';
import { Environment, THEMES, mesaGeometry, topGeometry, grassTufts, rockGeometry, waterfallMesh, tickWater } from './environment.js';
import { voronoiBox, fractureSeeds, shardGeometry, shapePlanes } from './fracture.js';
import { writeSave, todayKey, weekKey } from './save.js';
import { native, vibrate } from './platform.js';
import { equip, fillLoadout, loadout } from './loadout.js';
import { hasWeapon } from './perks.js';
import { TEX_SCALE, FACE_UV, blockGeometry, colliderFor } from './blocks.js';
import { PathRibbon, AimMarker } from './aim.js';
import { buildCannonModel, applyCannonFinish } from './cannon.js';
import { makeCrackTexture, makeCamoTexture, makeCandyTexture, makeWindowTexture } from './proctex.js';
import { progressMission, missionText } from './missions.js';

const CLUSTER_MIN_SPLIT = 0.18;
const GAUNTLET_ROUNDS = 5, GAUNTLET_SHOTS = 20, GAUNTLET_REFILL = 4;
const _fwd = new THREE.Vector3(0, 0, -1);
const _white = new THREE.Color(1, 1, 1);
const _dmg = new THREE.Color(0.3, 0.27, 0.24);
const _c = new THREE.Color();
// How much each material's blocks vary in shade, so walls don't look like copy-pasted tiles.
const SHADE = { stone: 0.16, wood: 0.2, tile: 0.14, metal: 0.12 };
const GRAVITY = -14;
const STEP = 1 / 60;

const BASE_SPEED = 30;
const KILL_Y = -2.2;
const CLOUD_TOP = -30; // height of the upper cloud-sea layer
const AIM_ON = 0xffb347, AIM_OFF = 0xff5a4a;
const MAX_FRAGMENTS = 360, MAX_FRAGMENTS_TOUCH = 220;
const SHARD_GROUPS = 0x0002fffd; // member of group 2, collides with everything except group 2
const FRACTURE_MS = 5; // time per physics step for breaking blocks; the rest wait for the next step
const SHARD_VERTS = 144; // slot size in the shard batches; nearly every Voronoi shard fits (p99 ~108)

// How each material breaks apart.
const FRACTURE = {
  wood: { dv: 7.5, pieces: [4, 7], stretch: 0.3, inner: [1.45, 1.3, 1.05] },
  stone: { dv: 8.5, pieces: [5, 9], stretch: 1, inner: [1.25, 1.22, 1.18] },
  tile: { dv: 7.5, pieces: [5, 8], stretch: 1, inner: [1.3, 1.15, 1.05] },
  glass: { dv: 3.2, pieces: [8, 14], stretch: 1, inner: null },
  ice: { dv: 5.0, pieces: [6, 10], stretch: 1, inner: [1.1, 1.15, 1.2] },
};

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _one = new THREE.Vector3(1, 1, 1);
const _sc = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);



export class Game {
  constructor(canvas, save, audio) {
    this.canvas = canvas;
    this.save = save;
    this.audio = audio;
    this.ui = null;
    this.state = 'menu';
    this.blocks = [];
    this.fragments = [];
    this.fragBatches = {};
    this.projectiles = [];
    this.singularities = [];
    this.pendingExplosions = [];
    this.instMeshes = {};
    this.geoCache = new Map();
    this.timeScale = 1;
    this.gravity = GRAVITY;
    this.slowmoT = 0;
    this.shake = 0;
    this.accum = 0;
    this.selected = 'cannonball';
    this.levelData = null;
    this.fpsSamples = [];
    this.lowQuality = save.settings.quality === 'low';
    this.isTouch = window.matchMedia?.('(pointer: coarse)').matches;
    this.maxFragments = this.isTouch ? MAX_FRAGMENTS_TOUCH : MAX_FRAGMENTS;
    this.breaking = [];
  }

  async init(onProgress = () => {}) {
    const T = this.bootTimes = {};
    let t0 = performance.now();
    const lap = k => { const t = performance.now(); T[k] = Math.round(t - t0); t0 = t; };
    onProgress('Loading…');
    this.setupRenderer();
    // The download and the physics engine don't depend on each other: do both at once.
    const [real] = await Promise.all([loadRealTextures(this.renderer), RAPIER.init()]);
    lap('assets');
    onProgress('Generating materials…');
    await new Promise(r => setTimeout(r, 30));
    t0 = performance.now();
    this.pbr = generatePBR(this.lowQuality ? 'low' : 'high', real);
    lap('pbr');
    onProgress('Building the world…');
    await new Promise(r => setTimeout(r, 30));
    t0 = performance.now();
    this.setupScene();
    lap('scene');
    this.setupPost();
    this.setupInput();
    this.buildMaterials();
    lap('post');
    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.clock = new THREE.Clock();
  }

  start() {
    this.clock.getDelta();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ---------------------------------------------------------------- setup

  setupRenderer() {
    const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.5;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = r;
  }

  setupPost() {
    const w = window.innerWidth, h = window.innerHeight;
    const composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(this.scene, this.camera));
    this.gtao = new GTAOPass(this.scene, this.camera, w, h);
    this.gtao.output = GTAOPass.OUTPUT.Default;
    this.gtao.blendIntensity = 0.9;
    // Leave the cannon out of the AO depth pass: it sits right in front of the lens and would go black.
    const hideForAO = this.gtao._overrideVisibility.bind(this.gtao);
    this.gtao._overrideVisibility = () => {
      hideForAO();
      // Grass cards are alpha-tested; the AO depth pass would see them as solid quads (ghost squares).
      for (const c of [this.cannon?.group, this.env?.puffs, this.env?.moon, this.env?.stars, this.grass]) {
        if (c?.visible) {
          c.visible = false;
          this.gtao._visibilityCache.push(c);
        }
      }
      // Tiny shards barely occlude anything; skipping them saves hundreds of draw calls mid-explosion.
      for (const f of this.fragments) {
        const m = f.mesh;
        if (m && m.visible && !m.castShadow) { m.visible = false; this.gtao._visibilityCache.push(m); }
      }
    };
    this.gtao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1, samples: 12 });
    this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    composer.addPass(this.gtao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.35, 0.6, 25);
    // The sky's sun disc is thousands of times brighter than the threshold; clamp what feeds the
    // bloom so explosions glow but looking toward the sun doesn't white out the whole screen.
    const hp = this.bloom.materialHighPassFilter;
    hp.fragmentShader = hp.fragmentShader.replace('gl_FragColor = mix( outputColor, texel, alpha );',
      'vec4 o = mix( outputColor, texel, alpha ); vec3 c = min( max( o.rgb, vec3( 0.0 ) ), vec3( 1e4 ) ); c *= min( 1.0, 30.0 / max( max( c.r, c.g ), max( c.b, 1e-4 ) ) ); gl_FragColor = vec4( c, 1.0 );');
    hp.needsUpdate = true;
    composer.addPass(this.bloom);
    // Photo-mode depth of field. Off during play: it re-renders the scene for depth.
    this.dof = new BokehPass(this.scene, this.camera, { focus: 15, aperture: 0.0012, maxblur: 0.009 });
    this.dof.enabled = false;
    this.dofOn = true;
    composer.addPass(this.dof);
    composer.addPass(new OutputPass());
    this.lens = makeLensPass();
    composer.addPass(this.lens);
    this.composer = composer;
    if (this.isTouch) this.phonePost = new PhonePost(this.renderer, this.scene, this.camera, this.bloom, this.lens);
    this.applyQuality();
  }

  // Draws the picture. Ambient occlusion (Graphics on HIGH) and photo blur need the composer.
  draw(dt) {
    if (this.phonePost && !this.gtao.enabled && !this.dof.enabled) this.phonePost.render();
    else this.composer.render(dt);
  }

  applyQuality() {
    const dpr = window.devicePixelRatio || 1;
    const low = this.lowQuality;
    this.renderer.setPixelRatio(low ? Math.min(dpr, 1) : Math.min(dpr, this.isTouch ? 1.5 : 1.75));
    this.renderer.shadowMap.enabled = true;
    if (this.env) {
      const sm = low ? 1024 : this.isTouch ? 2048 : 4096; // phones: a 4K depth map costs a lot of fill rate
      this.env.sun.shadow.mapSize.set(sm, sm);
      this.env.sun.shadow.map?.dispose();
      this.env.sun.shadow.map = null;
    }
    // Phones redraw the shadows only when needed: see updateShadows.
    this.renderer.shadowMap.autoUpdate = !(low || this.isTouch);
    this.renderer.shadowMap.needsUpdate = true;
    if (this.gtao) this.gtao.enabled = !low && !(this.isTouch && this.save.settings.quality === 'auto');
    if (this.bloom) this.bloom.enabled = !low;
    // the cloud sea is full-screen and drawn in layers: phones get the cheaper version
    this.env?.setLowQuality(low || this.isTouch);
    for (const m of this.mesaMeshes ?? []) m.material = low ? this.rockMat : this.cliffMat;
    if (this.composer) this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.resize?.();
  }

  // Glass that bends the light behind it makes three.js draw the whole scene twice, which halves
  // the frame rate on phones. They get plain see-through glass unless Graphics is set to HIGH.
  wantsSimpleGlass(low = this.lowQuality) {
    return low || (this.isTouch && this.save.settings.quality !== 'high');
  }

  wantsLightGround() {
    return this.isTouch && this.save.settings.quality !== 'high';
  }

  setQuality(low) {
    if (low === this.lowQuality && this.wantsSimpleGlass(low) === this.simpleGlass) return;
    this.lowQuality = low;
    this.applyQuality();
    // Rebuilding throws the shaders away and makes the same ones again, which froze a hot phone for
    // seconds in the middle of a level. Only do it when a material really changes.
    if (this.blockMats && (this.wantsSimpleGlass() !== this.simpleGlass || this.wantsLightGround() !== this.lightGround)) {
      this.buildMaterials();
      if (this.levelData && this.state !== 'menu') {
        for (const [mat, im] of Object.entries(this.instMeshes)) im.material = this.blockMats[mat];
        for (const f of this.fragments) if (f.mesh) f.mesh.material = this.fragMats[f.mat];
      }
      for (const [mat, fb] of Object.entries(this.fragBatches)) fb.bm.material = this.fragMats[mat];
    }
  }

  setupScene() {
    const scene = new THREE.Scene();
    this.scene = scene;
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 5000);
    this.camera.position.set(18, 12, 18);
    this.env = new Environment(scene, this.renderer);
    this.sun = this.env.sun;
    this.env.onThunder = d => { if (this.state === 'playing' || this.state === 'menu') this.audio?.thunder(d); };
    // One shared firelight that follows the blaze; kept in the scene at zero so shaders never recompile.
    this.fireLight = new THREE.PointLight(0xff7a2e, 0, 9, 2);
    scene.add(this.fireLight);
    this.fx = new FX(scene);
    this.applyCalm();
    this.birds = new Birds(scene);
    this.balloons = new Balloons(scene);
    this.airstrike = new Airstrike(this);
    this.particles = new Particles(scene);

    // Aim helpers
    this.reticle = new AimMarker(scene);
    this.traj = new PathRibbon(scene, 42, { color: AIM_ON, width: this.isTouch ? 5 : 4.5 });
    this.trajPts = Array.from({ length: 42 }, () => new THREE.Vector3());
    // The previous shot's flight path, to help the player correct their aim.
    this.ghost = new PathRibbon(scene, 240, { color: 0xffffff, opacity: 0.38, width: 2.6, flow: 0 });

    scene.add(this.camera);
    this.buildCannon();

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 70;
    this.controls.maxPolarAngle = Math.PI * 0.5;
    this.controls.minPolarAngle = 0.15;
    this.controls.rotateSpeed = 0.6 * (this.save.settings.sensitivity || 1);
  }

  buildCannon() {
    const { group, barrel, mat, fill } = buildCannonModel(this.pbr);
    this.cannonMat = mat;
    this.camera.add(group);
    this.cannon = { group, barrel, fill, fillI: fill.intensity, recoil: 0, dir: new THREE.Vector3(0, 0, -1) };
    this.setCannonSkin(this.save.cannonSkin || 'iron');
  }

  setCannonSkin(id) {
    if (this.cannonMat) applyCannonFinish(this.cannonMat, id, { camo: this.camoTex ??= makeCamoTexture(), candy: this.candyTex ??= makeCandyTexture(), cracks: this.crackTex ??= makeCrackTexture(), gold: this.pbr.gold?.map });
  }

  muzzleWorld() {
    const c = this.cannon;
    c.group.updateMatrixWorld(true);
    return new THREE.Vector3(0, 0, -1.45).applyMatrix4(c.barrel.matrixWorld);
  }

  updateCannon(dt) {
    const c = this.cannon;
    const show = this.state === 'playing' || this.state === 'paused';
    const visible = show && !this.intro && !this.chase && !this.photo;
    // Dim the cannon's lamp rather than hiding it: a change in the number of lights makes three.js
    // rebuild every shader in the scene, which freezes phones for a moment.
    c.barrel.visible = visible;
    c.fill.intensity = visible ? c.fillI : 0;
    if (!visible) return;
    // aim: towards the hovered target, else the screen centre
    if (!this.hasHover) this.pointer.set(0, 0);
    if (this.lastAim) {
      const local = this.lastAim.velocity.clone().normalize();
      const inv = this.camera.quaternion.clone().invert();
      local.applyQuaternion(inv);
      // Lean the barrel into the screen so it never lies across the view.
      local.lerp(_fwd, 0.45).normalize();
      c.dir.lerp(local, 1 - Math.exp(-dt * 14)).normalize();
    }
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), c.dir);
    c.barrel.quaternion.copy(q);
    c.recoil *= Math.exp(-dt * 7);
    c.barrel.position.copy(c.dir).multiplyScalar(-c.recoil);
  }

  buildMaterials() {
    const P = this.pbr;
    const mats = {};
    const std = (k, extra = {}) => new THREE.MeshStandardMaterial({
      map: P[k].map, normalMap: P[k].normalMap, roughnessMap: P[k].ormMap, metalnessMap: P[k].ormMap,
      roughness: 1, metalness: 1, ...extra,
    });
    mats.wood = std('wood', { normalScale: new THREE.Vector2(0.8, 0.8) });
    mats.stone = std('stone', { normalScale: new THREE.Vector2(1, 1) });
    // The scanned plate is white paint over rust; tint it toward weathered steel.
    mats.metal = std('metal', P.metal.real ? { color: 0x6c737c, normalScale: new THREE.Vector2(1, 1) } : { normalScale: new THREE.Vector2(0.5, 0.5) });
    mats.gold = std('gold', { color: 0xe6b35c, envMapIntensity: 1.5 });
    mats.tnt = std('tnt', { normalScale: new THREE.Vector2(1.2, 1.2) });
    mats.tile = std('tile', { normalScale: new THREE.Vector2(1.2, 1.2) });
    // Damage cracks: a shared crack map fades in as a block's damage tint deepens.
    this.crackTex ??= makeCrackTexture();
    for (const k of ['wood', 'stone', 'metal', 'gold', 'tnt', 'tile']) {
      const m = mats[k];
      m.onBeforeCompile = sh => {
        sh.uniforms.crackMap = { value: this.crackTex };
        sh.fragmentShader = 'uniform sampler2D crackMap;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
#if ( defined( USE_COLOR ) || defined( USE_COLOR_ALPHA ) ) && defined( USE_MAP )
          // Damage tints toward warm grey; per-block shade variation is neutral grey, so the
          // red/blue ratio isolates damage from the shade (inverse of the lerp in syncVisuals).
          float q = vColor.r / max(vColor.b, 0.01);
          float dmgK = clamp(1.25 * (1.0 - q) / (0.7 - 0.76 * q), 0.0, 1.0);
          float crack = texture2D(crackMap, vMapUv * 0.85).r;
          diffuseColor.rgb *= 1.0 - crack * smoothstep(0.08, 0.75, dmgK) * 0.9;
#endif`);
      };
      m.customProgramCacheKey = () => 'cracks';
    }
    this.simpleGlass = this.wantsSimpleGlass();
    if (this.simpleGlass) {
      mats.glass = new THREE.MeshStandardMaterial({ color: 0x86cfcc, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.5, envMapIntensity: 2 });
      mats.ice = new THREE.MeshStandardMaterial({ color: 0xdaf3ff, roughnessMap: P.ice.ormMap, normalMap: P.ice.normalMap, roughness: 1, metalness: 0, transparent: true, opacity: 0.75 });
    } else {
      mats.glass = new THREE.MeshPhysicalMaterial({
        color: 0xffffff, transmission: 1, roughness: 0.03, metalness: 0, ior: 1.52, thickness: 0.6,
        attenuationColor: new THREE.Color(0x5fbfbf), attenuationDistance: 0.7, normalMap: P.glass.normalMap,
        normalScale: new THREE.Vector2(0.3, 0.3), specularIntensity: 1, envMapIntensity: 1.1,
      });
      mats.ice = new THREE.MeshPhysicalMaterial({
        color: 0xe8f8ff, transmission: 0.9, roughnessMap: P.ice.ormMap, roughness: 1, metalness: 0, ior: 1.31, thickness: 0.8,
        attenuationColor: new THREE.Color(0x9fd8ff), attenuationDistance: 1.2, normalMap: P.ice.normalMap, normalScale: new THREE.Vector2(0.6, 0.6),
      });
    }
    for (const [k, m] of Object.entries(mats)) m.name = k;
    if (this.blockMats) for (const m of Object.values(this.blockMats)) m.dispose();
    if (this.fragMats) for (const m of Object.values(this.fragMats)) m.dispose();
    this.blockMats = mats;
    this.fragMats = {};
    for (const [k, m] of Object.entries(mats)) {
      const fm = m.clone();
      fm.vertexColors = true;
      this.fragMats[k] = fm;
    }
    if (this.theme) this.applyWetness();

    this.ballGeo = new THREE.SphereGeometry(1, 32, 20);
    this.projMats = {};
    for (const p of PROJECTILES) {
      const glow = ['drill', 'singularity', 'meteor', 'firebomb', 'antigrav'].includes(p.id);
      this.projMats[p.id] = new THREE.MeshStandardMaterial({
        color: p.color, roughness: glow ? 0.4 : 0.45, metalness: glow ? 0.2 : 0.9,
        map: glow ? null : P.iron.map, normalMap: P.iron.normalMap,
        emissive: glow ? p.color : 0x000000, emissiveIntensity: p.id === 'meteor' ? 4 : 2,
      });
    }
    this.projModels = this.buildProjModels(P);
    const light = this.lightGround = this.wantsLightGround();
    this.groundMat = makeGroundMaterial(P, light);
    this.rockMat = makeRockMaterial(P);
    ({ mat: this.cliffMat, uniforms: this.cliffUniforms } = makeCliffMaterial(P, light));
  }

  // Each weapon gets its own look (all collide as spheres of radius 1 before scaling).
  buildProjModels(P) {
    const M = this.projMats, out = {};
    const iron = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.55, metalness: 0.85, map: P.iron.map, normalMap: P.iron.normalMap });
    const brass = new THREE.MeshStandardMaterial({ color: 0xc09a5b, roughness: 0.32, metalness: 1 });
    const rope = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 1 });
    const spark = new THREE.MeshBasicMaterial({ color: 0xffb347 });
    spark.color.multiplyScalar(30);
    const glass = new THREE.MeshStandardMaterial({ color: 0xffd9a0, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.32, depthWrite: false });
    const voidMat = new THREE.MeshStandardMaterial({ color: 0x050308, roughness: 0.15, metalness: 1 });
    const part = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };
    const group = (...kids) => { const g = new THREE.Group(); g.add(...kids); g.traverse(o => { if (o.isMesh) o.castShadow = o.material !== glass && o.material !== spark; }); return g; };
    const ball = this.ballGeo;
    out.cannonball = group(part(ball, M.cannonball));
    {
      const lug = part(new THREE.TorusGeometry(0.24, 0.08, 10, 20), iron, 0, 1.18, 0);
      const neck = part(new THREE.CylinderGeometry(0.2, 0.3, 0.3, 16), iron, 0, 0.95, 0);
      out.wrecker = group(part(ball, M.wrecker), neck, lug);
    }
    {
      const cap = part(new THREE.CylinderGeometry(0.3, 0.34, 0.24, 18), brass, 0, 0.96, 0);
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 1.05, 0), new THREE.Vector3(0.05, 1.3, 0), new THREE.Vector3(0.25, 1.45, 0.05), new THREE.Vector3(0.4, 1.42, 0.1)]);
      const fuse = part(new THREE.TubeGeometry(curve, 12, 0.045, 6), rope);
      const tip = part(new THREE.SphereGeometry(0.09, 8, 6), spark, 0.4, 1.42, 0.1);
      const body = part(ball, iron);
      out.bomb = group(body, cap, fuse, tip);
    }
    {
      const kids = [part(new THREE.SphereGeometry(0.72, 24, 16), M.cluster)];
      const small = new THREE.SphereGeometry(0.4, 16, 12);
      for (let i = 0; i < 8; i++) {
        const d = new THREE.Vector3(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1).normalize().multiplyScalar(0.62);
        kids.push(part(small, M.cluster, d.x, d.y, d.z));
      }
      out.cluster = group(...kids);
    }
    {
      // Railgun slug: a glowing dart; syncVisuals points it along its velocity (+Z).
      const g = new THREE.CapsuleGeometry(0.55, 1.5, 6, 16);
      g.rotateX(Math.PI / 2);
      const slug = part(g, iron);
      const band = new THREE.TorusGeometry(0.58, 0.07, 8, 24);
      out.drill = group(slug, part(band, M.drill, 0, 0, 0.45), part(band, M.drill, 0, 0, -0.1), part(band, M.drill, 0, 0, -0.65),
        part(new THREE.SphereGeometry(0.3, 12, 8), M.drill, 0, 0, -1.25));
      out.drill.userData.alignVel = true;
    }
    {
      const core = part(new THREE.SphereGeometry(0.72, 24, 16), M.firebomb);
      const shell = part(ball, glass);
      const neck = part(new THREE.CylinderGeometry(0.22, 0.3, 0.45, 14), glass, 0, 1.08, 0);
      const cork = part(new THREE.CylinderGeometry(0.2, 0.22, 0.2, 12), rope, 0, 1.36, 0);
      const flame = part(new THREE.SphereGeometry(0.12, 8, 6), spark, 0, 1.5, 0);
      out.firebomb = group(core, shell, neck, cork, flame);
    }
    {
      const ring = new THREE.TorusGeometry(1.15, 0.05, 8, 40);
      const r1 = part(ring, M.antigrav), r2 = part(ring, M.antigrav);
      r1.rotation.x = Math.PI / 2;
      r2.rotation.set(Math.PI / 2, 0.9, 0);
      out.antigrav = group(part(new THREE.SphereGeometry(0.62, 24, 16), M.antigrav), r1, r2, part(ball, glass));
    }
    {
      const disc = part(new THREE.TorusGeometry(1.0, 0.16, 8, 48), M.singularity);
      disc.rotation.x = Math.PI / 2 - 0.35;
      out.singularity = group(part(new THREE.SphereGeometry(0.7, 24, 16), voidMat), disc);
    }
    {
      const g = new THREE.IcosahedronGeometry(1, 3);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        _v.fromBufferAttribute(pos, i);
        const n = Math.sin(_v.x * 3.1 + 1.3) * Math.sin(_v.y * 2.7) * Math.sin(_v.z * 3.4 + 0.7);
        _v.multiplyScalar(0.92 + 0.14 * n + 0.04 * Math.sin(_v.x * 11 + _v.z * 7));
        pos.setXYZ(i, _v.x, _v.y, _v.z);
      }
      g.computeVertexNormals();
      // Charred rock with magma glowing through its cracks.
      const magma = new THREE.MeshStandardMaterial({
        color: 0x3a2a22, roughness: 0.95, metalness: 0, map: P.rock.map, normalMap: P.rock.normalMap,
        emissive: 0xff5a14, emissiveIntensity: 6, emissiveMap: this.crackTex,
      });
      const heat = part(new THREE.SphereGeometry(1.08, 20, 14), new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }));
      out.meteor = group(part(g, magma), heat);
    }
    {
      // Aerial bomb: olive teardrop body, nose down, with a finned tail.
      const drab = new THREE.MeshStandardMaterial({ color: 0x4a5236, roughness: 0.6, metalness: 0.35, normalMap: P.iron.normalMap });
      const pts = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16; // 0 = nose, 1 = tail
        const r = t < 0.35 ? Math.sin((t / 0.35) * Math.PI / 2) * 0.62 : 0.62 - Math.pow((t - 0.35) / 0.65, 1.6) * 0.42;
        pts.push(new THREE.Vector2(Math.max(0.001, r), -1.3 + t * 2.6));
      }
      const body = part(new THREE.LatheGeometry(pts, 20), drab);
      const band = part(new THREE.CylinderGeometry(0.635, 0.635, 0.12, 20), brass, 0, -0.55, 0);
      const kids = [body, band];
      for (let i = 0; i < 4; i++) {
        const fin = part(new THREE.BoxGeometry(0.04, 0.55, 0.5), drab, 0, 1.15, 0);
        fin.rotation.y = i * Math.PI / 2;
        fin.position.set(Math.sin(i * Math.PI / 2) * 0.22, 1.15, Math.cos(i * Math.PI / 2) * 0.22);
        kids.push(fin);
      }
      out.airstrike = group(...kids);
    }
    return out;
  }

  // Studio-lit 3D pictures of each weapon as data URLs. Slow (a dozen renders with their own shaders),
  // so scripts/weapon-icons.mjs calls this ahead of time and the game ships the results.
  renderProjThumbs() {
    const S = 128, out = {};
    const scene = new THREE.Scene();
    scene.environment = this.scene.environment;
    scene.environmentIntensity = 0.8;
    const key = new THREE.DirectionalLight(0xfff1dc, 3.2);
    key.position.set(-2, 3, 2.5);
    const rim = new THREE.DirectionalLight(0x9fc4ff, 2.2);
    rim.position.set(2.5, 1, -2);
    scene.add(key, rim);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
    cam.position.set(0, 0.7, 5.6);
    cam.lookAt(0, 0, 0);
    const holder = new THREE.Group();
    holder.rotation.set(0.25, 0.5, 0);
    scene.add(holder);
    const rt = new THREE.WebGLRenderTarget(S, S, { type: THREE.FloatType, samples: 4 });
    const buf = new Float32Array(S * S * 4);
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const img = g.createImageData(S, S);
    const r = this.renderer, prevRT = r.getRenderTarget();
    const prevClear = r.getClearColor(new THREE.Color()), prevAlpha = r.getClearAlpha();
    const tone = v => { v *= 0.9; v = (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14); v = Math.min(1, Math.max(0, v)); return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055); };
    for (const p of PROJECTILES) {
      holder.clear();
      const model = this.projModels[p.id].clone();
      if (p.id === 'drill') model.rotation.set(0.35, 1.0, 0);
      if (p.id === 'antigrav' || p.id === 'singularity') model.scale.setScalar(0.8);
      holder.add(model);
      r.setRenderTarget(rt);
      r.setClearColor(0x000000, 0);
      r.clear();
      r.render(scene, cam);
      r.readRenderTargetPixels(rt, 0, 0, S, S, buf);
      for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
          const i = ((S - 1 - y) * S + x) * 4, o = (y * S + x) * 4;
          const a = Math.min(1, buf[i + 3]);
          // Unpremultiply is not needed: alpha is 0 or 1 apart from the antialiased rim.
          img.data[o] = tone(buf[i] / Math.max(a, 1e-3));
          img.data[o + 1] = tone(buf[i + 1] / Math.max(a, 1e-3));
          img.data[o + 2] = tone(buf[i + 2] / Math.max(a, 1e-3));
          img.data[o + 3] = 255 * a;
        }
      }
      g.putImageData(img, 0, 0);
      out[p.id] = c.toDataURL('image/webp', 0.9);
    }
    r.setRenderTarget(prevRT);
    r.setClearColor(prevClear, prevAlpha);
    rt.dispose();
    return out;
  }

  resize() {
    if (!this.renderer) return;
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    this.traj?.setView(w, h);
    this.ghost?.setView(w, h);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 68 : 50;
    this.applyMenuOffset(w, h);
    this.camera.updateProjectionMatrix();
    this.particles?.setViewport(h * this.renderer.getPixelRatio());
    if (this.cannon) {
      const t = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 1.1;
      const portrait = this.camera.aspect < 1;
      // Centred low in the frame, so the barrel visibly points where the shot will go.
      this.cannon.group.scale.setScalar(portrait ? 0.28 : 0.34);
      this.cannon.group.position.set(0, -t * (portrait ? 0.78 : 0.93), -1.0);
    }
  }

  // ---------------------------------------------------------------- input

  setupInput() {
    const c = this.canvas;
    this.pointer = new THREE.Vector2();
    this.hasHover = false;
    this.lastTouch = 0;
    const touched = () => { this.lastTouch = performance.now(); };
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) window.addEventListener(type, touched, { capture: true, passive: true });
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
      if (moved >= 10 || e.button !== 0) return;
      this.setPointer(e.clientX, e.clientY);
      // Mouse: the aim preview follows the cursor, so a click fires. Touch has no hover:
      // a tap places the aim (flight path + landing marker) and the FIRE button shoots.
      // Aiming is harmless, so a slow tap still counts; only a quick click fires.
      if (e.pointerType !== 'mouse') this.setAimFromTap();
      else if (dt < 450) this.onTap();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        writeSave(this.save);
        if (this.state === 'playing') this.ui?.showPause();
        // Silence the wind and rain beds while the tab is in the background.
        if (this.audio.ctx?.state === 'running') this.audio.ctx.suspend();
      } else if (this.audio.ctx?.state === 'suspended') {
        this.audio.ctx.resume();
      }
    });
    window.addEventListener('pagehide', () => writeSave(this.save));
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.state === 'playing') { if (this.photo) this.setPhoto(false); else this.ui?.showPause(); }
      if (this.state !== 'playing') return;
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= this.loadout.length) this.selectProjectile(this.loadout[n - 1]);
      if (this.mode === 'sandbox' && (e.key === 'r' || e.key === 'R')) this.sandboxRebuild();
      if (this.mode === 'sandbox' && (e.key === 't' || e.key === 'T')) this.toggleSandboxSlow();
      if (e.key === 'p' || e.key === 'P') this.setPhoto(!this.photo);
      if (e.key === 'c' || e.key === 'C') {
        const st = this.save.settings;
        st.shotCam = !st.shotCam;
        this.ui?.toast(`Shot cam ${st.shotCam ? 'on' : 'off'}`);
        writeSave(this.save);
      }
      if (e.key === ' ') {
        e.preventDefault();
        if (this.hasHover) this.onTap();
      }
    });
  }

  setPointer(x, y) {
    this.pointer.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  }

  setAimFromTap() {
    if (this.state !== 'playing' || this.photo) return;
    if (this.projectiles.some(p => p.type.id === 'cluster' && !p.split && p.alive)) return this.onTap();
    this.aimPoint = null;
    const aim = this.computeAim();
    this.aimPoint = aim.target.clone();
    this.aimHit = aim.hit !== false;
    this.audio.click();
    this.ui?.updateHUD(this);
  }

  onTap() {
    if (this.state !== 'playing' || this.photo) return;
    const cl = this.projectiles.find(p => p.type.id === 'cluster' && !p.split && p.alive);
    if (cl) {
      // A double-click would split it inside the barrel: hold the split until it is clear.
      if (cl.age < CLUSTER_MIN_SPLIT) cl.splitQueued = true;
      else this.splitCluster(cl);
      return;
    }
    // Ignore the second click of a double-click so it can't waste a shot.
    if (performance.now() - (this.lastFireMs || 0) < 250) return;
    this.fire();
  }

  // ---------------------------------------------------------------- level management

  clearLevel() {
    this.airstrike?.clear();
    this.frenzyT = 0;
    this.aimPoint = null;
    this.removeCore();
    this.trick = null;
    this.ghostRec = null;
    this.ghostPts = 0;
    this.floating = [];
    this.coreBonus = 0;
    if (this.world) {
      this.world.free();
      this.world = null;
    }
    for (const m of Object.values(this.instMeshes)) {
      this.scene.remove(m);
      m.dispose();
    }
    this.instMeshes = {};
    for (const g of this.geoCache.values()) g.dispose();
    this.geoCache.clear();
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    for (const s of this.singularities) this.scene.remove(s.mesh);
    for (const f of this.fragments) {
      if (!f.mesh) continue;
      this.scene.remove(f.mesh);
      f.mesh.geometry.dispose();
    }
    // The shard pools stay for the next level: allocating them mid-explosion causes a visible hitch.
    for (const fb of Object.values(this.fragBatches)) {
      fb.free = [];
      for (let i = 0; i < fb.n; i++) { fb.bm.setVisibleAt(i, false); fb.free.push(i); }
    }
    this.breaking = [];
    if (this.island) {
      this.scene.remove(this.island);
      this.island.traverse(o => { if (o.isMesh) { o.geometry.dispose(); if (o.material.isShaderMaterial) o.material.dispose(); } });
    }
    this.blocks = [];
    this.fragments = [];
    this.projectiles = [];
    this.singularities = [];
    this.pendingExplosions = [];
    this.fx.clear();
    this.particles.clear();
  }



  startLevel(levelNum, { daily = false, preview = false, rampage = false, wave = 1, keep = false, sandbox = null, themeIdx = null, oneshot = false, round = 1, gauntlet = false } = {}) {
    if (keep) this.knockedTotal += this.knocked;
    // Abandoning a campaign level after firing counts as a miss for the win streak.
    if (this.mode === 'campaign' && (this.state === 'playing' || this.state === 'paused') && this.shotsFired > 0 && this.save.winStreak) {
      this.save.winStreak = 0;
      writeSave(this.save);
    }
    if (this.chase) this.endChase(true);
    if (this.photo) this.setPhoto(false);
    this.clearLevel();
    let seed = daily ? hashString('daily-' + todayKey()) : null;
    let genLevel = daily ? Math.max(12, Math.min(40, this.save.level + 5)) : levelNum;
    if (rampage) {
      seed = (Math.random() * 1e9) | 0;
      genLevel = Math.min(60, 1 + wave * 3);
    }
    if (sandbox) {
      seed = (Math.random() * 1e9) | 0;
      genLevel = sandbox === 'city' ? 50 : 40;
    }
    let only = sandbox === 'city' ? null : sandbox;
    if (oneshot) {
      // One Shot: a single structure, one cannonball, and a target that creeps up each round.
      seed = (Math.random() * 1e9) | 0;
      genLevel = Math.min(55, 8 + round * 3);
      only = ONE_SHOT_KINDS[Math.floor(Math.random() * ONE_SHOT_KINDS.length)];
    }
    if (gauntlet) {
      // Weekly Gauntlet: five fixed levels for the week, one shared pool of shots.
      seed = hashString(`gauntlet-${weekKey()}-${round}`);
      genLevel = 10 + round * 7;
    }
    const twist = gauntlet ? this.gauntletTwist() : null;
    const L = generateLevel(genLevel, { seed, daily, only, twist });
    if (gauntlet) L.themeIdx = (hashString(weekKey()) + round) % THEMES.length;
    if (oneshot) {
      L.themeIdx = (round - 1) % THEMES.length;
      L.target = Math.min(0.6, 0.3 + (round - 1) * 0.025);
      L.stars = [L.target, Math.min(0.95, L.target + 0.2), Math.min(0.99, L.target + 0.35)];
    }
    if (rampage) L.themeIdx = (wave - 1) % THEMES.length;
    if (sandbox) L.themeIdx = themeIdx ?? Math.floor(Math.random() * THEMES.length);
    this.mode = rampage ? 'rampage' : sandbox ? 'sandbox' : oneshot ? 'oneshot' : gauntlet ? 'gauntlet' : daily ? 'daily' : 'campaign';
    if (gauntlet && round === 1) this.gauntletShots = GAUNTLET_SHOTS;
    this.round = round;
    this.sandboxKind = sandbox;
    this.wave = wave;
    this.levelData = L;
    this.levelNum = levelNum;
    this.daily = daily;

    this.gravity = GRAVITY * (L.modifier === 'moon' ? 0.4 : 1);
    this.wind = L.wind || null;
    this.quake = L.modifier === 'quake' ? { next: 5, t: 0, dir: 0 } : null;
    this.particles.wind = this.wind;
    this.env.wind = this.wind;
    this.audio.setWeather(this.wind ? Math.min(1, Math.hypot(this.wind.x, this.wind.z) / 5) : 0, !!THEMES[L.themeIdx]?.rain, !!THEMES[L.themeIdx]?.night && !THEMES[L.themeIdx]?.snow); // no crickets in the snow
    this.world = new RAPIER.World({ x: 0, y: this.gravity, z: 0 });
    this.world.timestep = STEP;
    this.eventQueue = new RAPIER.EventQueue(true);

    this.applyTheme(THEMES[L.themeIdx]);
    this.buildIslands(L.islands, L.islandRadius);
    this.birds.reset(L.islandRadius * 1.5 + 14, L.height + 7);
    let nBalloons = 0;
    if (preview) nBalloons = 1;
    else if (rampage) nBalloons = 1 + (Math.random() < 0.4 ? 1 : 0);
    else if (daily) nBalloons = 1;
    else if (!sandbox && levelNum >= 2) nBalloons = Math.random() < (this.balloons.holiday ? 0.8 : 0.55) ? (Math.random() < 0.25 ? 2 : 1) : 0;
    this.balloons.spawn(nBalloons, L.islandRadius + 4, L.height);

    // One BatchedMesh per material: every block size and shape of that material goes out in a
    // single multi-draw call (and one per shadow / AO pass), instead of one call per size.
    const groups = new Map();
    for (const spec of L.blocks) {
      // Texture each block where it sits in the structure, so a wall reads as one continuous
      // surface of stone or timber rather than a stack of identical tiles.
      let uvOff = null;
      if ((!spec.shape || spec.shape === 'box') && !spec.q && !FACE_UV[spec.mat]) {
        const c = Math.cos(spec.rot), s = Math.sin(spec.rot);
        uvOff = new THREE.Vector3(c * spec.x - s * spec.z, spec.y, s * spec.x + c * spec.z);
      }
      const [key, geo] = blockGeometry(this.geoCache, spec.mat, spec.sx, spec.sy, spec.sz, spec.shape, uvOff);
      if (!groups.has(spec.mat)) groups.set(spec.mat, { geos: new Map(), n: 0, verts: 0, idx: 0 });
      const g = groups.get(spec.mat);
      g.n++;
      if (!g.geos.has(key)) { g.geos.set(key, geo); g.verts += geo.attributes.position.count; g.idx += geo.index.count; }
      spec.key = key;
    }
    this.geoIds = {};
    for (const [mat, g] of groups) {
      const bm = new THREE.BatchedMesh(g.n, g.verts, g.idx, this.blockMats[mat]);
      for (const [key, geo] of g.geos) this.geoIds[key] = bm.addGeometry(geo);
      bm.castShadow = true;
      bm.receiveShadow = true;
      bm.sortObjects = false;
      this.scene.add(bm);
      this.instMeshes[mat] = bm;
    }

    const yAxis = new THREE.Vector3(0, 1, 0);
    for (const spec of L.blocks) {
      const m = MATERIALS[spec.mat];
      _q.setFromAxisAngle(yAxis, spec.rot);
      if (spec.q) _q.multiply(_q2.set(spec.q[0], spec.q[1], spec.q[2], spec.q[3]));
      const bd = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(spec.x, spec.y, spec.z)
        .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
        .setLinearDamping(0.05)
        .setAngularDamping(0.15);
      const body = this.world.createRigidBody(bd);
      const cd = colliderFor(spec.shape, spec.sx, spec.sy, spec.sz)
        .setDensity(m.density)
        .setFriction(m.friction)
        .setRestitution(m.restitution);
      this.world.createCollider(cd, body);
      const shadeK = SHADE[spec.mat];
      this.blocks.push({ body, mat: spec.mat, key: spec.key, bm: this.instMeshes[spec.mat], bid: this.instMeshes[spec.mat].addInstance(this.geoIds[spec.key]), shape: spec.shape || 'box', size: new THREE.Vector3(spec.sx, spec.sy, spec.sz), alive: true, pv: { x: 0, y: 0, z: 0 }, pos: new THREE.Vector3(spec.x, spec.y, spec.z),
        shade: shadeK ? 1 - Math.random() * shadeK : 1 });
      const b = this.blocks[this.blocks.length - 1];
      // Tint every block from the start: the first tint in a batch switches it to another shader.
      b.bm.setColorAt(b.bid, _c.copy(_white).multiplyScalar(b.shade));
      if (spec.topple) this.blocks[this.blocks.length - 1].topple = true;
      if (spec.core) this.addCore(this.blocks[this.blocks.length - 1]);
    }
    this.totalBlocks = this.blocks.length;

    // Player loadout
    const up = this.save.upgrades;
    const endless = rampage || sandbox;
    this.shotsLeft = endless ? Infinity : oneshot ? 1 : gauntlet ? this.gauntletShots : L.shots + (up.shots || 0) - (L.modifier === 'giant' ? 2 : 0);
    if (L.modifier === 'giant' && !endless && !gauntlet) this.shotsLeft = Math.max(3, this.shotsLeft);
    this.shotsTotal = this.shotsLeft;
    this.loadWeapons();
    if (this.charges[this.selected] === 0) this.selected = 'cannonball';

    this.knocked = 0;
    this.anyDamage = this.blocks.some(b => b.shade !== 1); // shaded blocks need instance colours every frame
    this.burning = [];
    this.offeredRescue = false;
    if (!keep) {
      this.knockedTotal = 0;
      this.score = 0;
      this.combo = 0;
      this.comboT = 0;
      this.bestCombo = 0;
      this.goldHit = 0;
      this.tntHit = 0;
      this.glassHit = 0;
      this.shotsFired = 0;
      this.timeLeft = 60;
      this.snap = { gain: 0, hist: [], next: 0, canvas: null };
    }
    this.lastShotT = 0;
    this.lastFireT = -1;
    this.time = 0;
    if (this.snap) { this.snap.hist = []; this.snap.next = 0; }
    this.endTimer = 0;
    this.waveClearT = 0;
    this.targetReachedAnnounced = false;
    this.state = 'playing';
    this.applyMenuOffset();
    this.camera.updateProjectionMatrix();

    // Camera framing
    const h = L.height;
    // Fit the whole layout horizontally, which matters most on portrait phones.
    const halfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect;
    const portrait = this.camera.aspect < 1;
    // Portrait: let the outermost island edges crop a little and look down more steeply, so the
    // layout spreads over the tall screen instead of shrinking into a thin band.
    const dist = Math.max(11, L.islandRadius * Math.max(1.65, (portrait ? 0.82 : 1.05) / halfH) + h * 0.5);
    // Keep the sun off to the side or behind the camera: facing straight into a low sun washes out the view.
    const sd = this.env.sunDir;
    const sunAng = Math.atan2(sd.z, sd.x);
    const ang = sunAng + (Math.random() < 0.5 ? -1 : 1) * (Math.PI * (0.3 + Math.random() * 0.35));
    this.controls.target.set(0, Math.min(h * 0.4, 6), 0);
    const lift = portrait ? 0.5 : 0.32;
    const flat = portrait ? 0.9 : 1;
    this.camera.position.set(Math.cos(ang) * dist * flat, h * 0.45 + dist * lift, Math.sin(ang) * dist * flat);
    this.controls.maxDistance = Math.max(40, dist * 2);
    this.controls.enabled = true;
    this.controls.autoRotate = false;
    this.controls.update();
    this.intro = null;
    if (!preview) {
      // Sweeping fly-in to the starting view
      const to = this.camera.position.clone();
      const from = to.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.9).multiplyScalar(1.8).add(new THREE.Vector3(0, 14, 0));
      this.intro = { t: 0, dur: keep ? 0.9 : 1.6, from, to };
      this.camera.position.copy(from);
      this.controls.enabled = false;
    }

    if (!preview) this.ui?.onLevelStart(this);
  }

  applyTheme(t) {
    if (this.lens) applyGrade(this.lens, t);
    this.birds?.setNight(!!t.night);
    this.theme = t;
    this.env.applyTheme(t);
    // Smoke and dust are unlit sprites: dim them to match the scene's light so they don't glow at dusk.
    this.particles.smoke.mat.uniforms.intensity.value = t.dust ?? 1;
    {
      // smoke lighting: sun and sky colours at roughly unit brightness, dimmer sun for low/stormy light
      const norm = c => c.multiplyScalar(1 / Math.max(0.001, Math.max(c.r, c.g, c.b)));
      const sunK = Math.min(1, (t.sunI ?? 3) / 3.2) * 0.8;
      this.particles.setLighting(this.env.sunDir, this.camera, norm(new THREE.Color(t.sun)).multiplyScalar(sunK), norm(new THREE.Color(t.hemiSky)).multiplyScalar(0.42));
    }
    this.applyWetness();
    // Night and dusk: glass glows like lit windows.
    for (const m of [this.blockMats?.glass, this.fragMats?.glass]) {
      if (!m) continue;
      const glow = t.windows ?? (t.night ? 0.45 : 0);
      m.emissive.set(glow ? 0xffb35a : 0x000000);
      m.emissiveIntensity = (glow || 1) / m.opacity; // see-through glass would dim its own glow
      if (!m.emissiveMap) { // stays bound by day too (black emissive hides it), so the shader never changes
        m.emissiveMap = this.windowTex ??= makeWindowTexture();
        m.needsUpdate = true;
      }
    }
  }

  // Rain-soaked surfaces: glossier and a little darker.
  applyWetness() {
    const wet = !!this.theme?.rain;
    const list = [...Object.values(this.blockMats || {}), ...Object.values(this.fragMats || {})];
    for (const m of list) {
      if (!m || m.transmission || m.transparent || m.name === 'gold' || m.name === 'metal') continue;
      m.userData.baseColor ??= m.color.clone();
      m.roughness = wet ? 0.55 : 1;
      m.color.copy(m.userData.baseColor).multiplyScalar(wet ? 0.8 : 1);
    }
    for (const m of [this.groundMat, this.rockMat, this.cliffMat]) if (m) m.roughness = wet ? 0.6 : 1;
  }

  buildIslands(islands, extentR) {
    const g = new THREE.Group();
    const t = this.theme;
    const ground = this.groundMat;
    // Photo textures already carry their own colour: tint them only lightly toward the theme.
    const P = this.pbr;
    const snowy = t.snow && P.snow?.real;
    const gset = snowy ? P.snow : P.ground;
    if (ground.map !== gset.map) {
      ground.map = gset.map; ground.normalMap = gset.normalMap; ground.roughnessMap = gset.ormMap; ground.aoMap = null;
      ground.needsUpdate = true;
    }
    if (P.ground.real) ground.color.set(0xffffff).lerp(_c.set(snowy ? 0xffffff : t.ground), 0.22).multiplyScalar(snowy ? 1 : 0.95);
    else ground.color.set(t.ground);
    if (P.rock.real) this.rockMat.color.set(0xffffff).lerp(_c.set(t.rock), 0.35);
    else this.rockMat.color.set(t.rock);
    this.cliffMat.color.copy(this.rockMat.color);
    this.cliffUniforms.topMap.value = gset.map; this.cliffUniforms.topNor.value = gset.normalMap;
    this.cliffUniforms.topColor.value.copy(ground.color);
    this.islandMeshes = [];
    this.mesaMeshes = [];
    islands.forEach((is, k) => {
      const R = is.r;
      const top = new THREE.Mesh(topGeometry(R), ground);
      top.position.set(is.x, 0, is.z);
      top.receiveShadow = true;
      g.add(top);
      this.islandMeshes.push(top);
      const side = new THREE.Mesh(mesaGeometry(R, k + 1 + (this.levelNum || 0) * 7), this.lowQuality ? this.rockMat : this.cliffMat);
      this.mesaMeshes.push(side);
      side.position.set(is.x, 0, is.z);
      side.castShadow = true;
      side.receiveShadow = true;
      g.add(side);
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(is.x, -1, is.z));
      this.world.createCollider(RAPIER.ColliderDesc.cylinder(1, R).setFriction(0.9), body);
      // Waterfalls spilling off the rim of some islands
      if (t.water && (k === 0 || Math.random() < 0.35)) {
        const tint = new THREE.Color(t.hemiSky).lerp(new THREE.Color(0xffffff), 0.45).multiplyScalar(t.name === 'Blue Hour' ? 1.1 : 2.2);
        const n = R > 4 && Math.random() < 0.5 ? 2 : 1;
        for (let w = 0; w < n; w++) {
          const a = Math.random() * Math.PI * 2;
          const fall = waterfallMesh(R * 1.5 + 10, 0.5 + Math.min(1.2, R * 0.12) + Math.random() * 0.3, tint);
          fall.position.set(is.x + Math.cos(a) * R * 0.97, -0.03, is.z + Math.sin(a) * R * 0.97);
          fall.rotation.y = Math.PI / 2 - a;
          g.add(fall);
        }
      }
    });
    this.grass = null;
    if (t.ground !== 0xeef3f8) {
      const grass = grassTufts(islands, new THREE.Color(t.ground).multiplyScalar(1.15), this.lowQuality ? 0.5 : 1);
      g.add(grass);
      this.grass = grass;
    }
    // Floating rocks drifting around the play area for depth
    const rng = Math.random;
    this.floaters = [];
    for (let i = 0; i < 14; i++) {
      const size = 1.2 + rng() * 4;
      const rock = new THREE.Mesh(rockGeometry(size, i * 3.1), this.rockMat);
      const a = rng() * Math.PI * 2;
      const r = extentR + 28 + rng() * 60;
      rock.position.set(Math.cos(a) * r, -18 + rng() * 22, Math.sin(a) * r);
      rock.rotation.set(rng() * 6, rng() * 6, rng() * 6);
      rock.castShadow = true;
      rock.userData = { baseY: rock.position.y, phase: rng() * 6, spin: (rng() - 0.5) * 0.1 };
      g.add(rock);
      this.floaters.push(rock);
    }
    this.scene.add(g);
    this.island = g;
    this.env.frameShadows(extentR + 2);
  }

  // ---------------------------------------------------------------- shooting

  // How many of a special weapon a run starts with.
  fullCharges(p) {
    return this.mode === 'oneshot' ? 0 : this.mode === 'sandbox' ? Infinity : this.mode === 'rampage' ? 1 : p.charges + (this.save.upgrades.charges || 0);
  }

  loadWeapons() {
    this.loadout = loadout(this.save);
    this.charges = {};
    for (const p of PROJECTILES) if (p.charges != null) this.charges[p.id] = this.loadout.includes(p.id) ? this.fullCharges(p) : 0;
    if (!this.loadout.includes(this.selected)) this.selected = 'cannonball';
  }

  // The loadout changed. A level already under way keeps the weapons it started with, so spent ones
  // can't be swapped for full ones, but new weapons can still go into free slots.
  loadoutChanged() {
    writeSave(this.save);
    if (!this.charges) return true;
    const now = loadout(this.save);
    if (!this.shotsFired) this.loadWeapons();
    else if (this.loadout.every(id => now.includes(id))) {
      for (const id of now) if (!this.loadout.includes(id) && this.charges[id] === 0) this.charges[id] = this.fullCharges(PROJECTILES.find(p => p.id === id));
      this.loadout = now;
    } else return false;
    this.ui?.updateHUD(this);
    return true;
  }

  weaponsBought() {
    fillLoadout(this.save);
    this.loadoutChanged();
  }

  selectProjectile(id) {
    if (!this.loadout.includes(id)) return;
    if (this.charges[id] === 0) return;
    this.selected = id;
    this.audio.click();
    this.ui?.updateHUD(this);
    // First time each special is picked, say what it does and how to use it.
    const seen = (this.save.weaponTips ||= {});
    if (id !== 'cannonball' && !seen[id]) {
      seen[id] = true;
      writeSave(this.save);
      const p = PROJECTILES.find(x => x.id === id);
      const how = { cluster: this.isTouch ? ' Press SPLIT while it flies.' : ' Click again while it flies.', meteor: ' Aim at the ground near the target.', airstrike: ' The bombs land in a line through your aim point.' }[id] || '';
      this.ui?.toast(`<b>${p.name}</b>: ${p.desc}${how}`);
    }
  }

  speedFor(type) {
    return BASE_SPEED * (1 + 0.08 * (this.save.upgrades.power || 0)) * type.speed;
  }

  computeAim() {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(this.pointer, this.camera);
    for (const im of [...Object.values(this.instMeshes), ...Object.values(this.fragBatches).map(fb => fb.bm)]) {
      if (im.boundsDirty) { im.computeBoundingSphere(); im.boundsDirty = false; }
    }
    const targets = [...Object.values(this.instMeshes), ...this.islandMeshes, ...Object.values(this.fragBatches).map(fb => fb.bm), ...this.fragments.filter(f => f.mesh).map(f => f.mesh)];
    const hits = ray.intersectObjects(targets, false);
    const bl = this.balloons.list.filter(b => b.alive).map(b => b.group);
    if (bl.length) {
      hits.push(...ray.intersectObjects(bl, true).filter(h => h.object.isMesh));
      hits.sort((a, b) => a.distance - b.distance);
    }
    const origin = this.muzzleWorld().addScaledVector(ray.ray.direction, 0.4);
    const type = PROJECTILES.find(p => p.id === this.selected);
    const locked = this.aimPoint && !this.hasHover;
    const target = locked ? this.aimPoint.clone() : hits.length ? hits[0].point.clone() : ray.ray.origin.clone().addScaledVector(ray.ray.direction, 40);

    if (type.id === 'meteor' || type.id === 'airstrike') {
      const dir = _v2.copy(target).sub(this.camera.position).setY(0).normalize();
      const o = target.clone().addScaledVector(dir, -14).add(new THREE.Vector3(0, 38, 0));
      const vel = target.clone().sub(o).normalize().multiplyScalar(42);
      return { origin: o, velocity: vel, target, gScale: 0.6, hit: locked ? this.aimHit : hits.length > 0 };
    }

    const gScale = type.id === 'drill' ? 0.25 : 1;
    const v = this.speedFor(type);
    const g = -this.gravity * gScale;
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
    this.lastAim = { origin, velocity: vel, target, gScale, hit: locked ? this.aimHit : hits.length > 0 };
    return this.lastAim;
  }

  fire() {
    if (this.chase) { this.endChase(true); return; }
    if (this.shotsLeft <= 0 || this.intro) return;
    if (this.mode === 'rampage' || this.mode === 'sandbox') {
      if (this.time - this.lastFireT < (this.mode === 'sandbox' ? 0.25 : 0.45)) return;
      this.lastFireT = this.time;
    }
    const type = PROJECTILES.find(p => p.id === this.selected);
    if (type.charges != null && !(this.charges[type.id] > 0)) return;
    const aim = this.computeAim();
    if (!aim) return;
    this.shotsLeft--;
    this.shotsFired++;
    this.buzz(25);
    if (type.charges != null) {
      this.charges[type.id]--;
      if (this.charges[type.id] <= 0) this.selected = 'cannonball';
    }
    this.save.stats.shots++;
    if (type.id === 'airstrike') { this.save.stats.airstrikes = (this.save.stats.airstrikes || 0) + 1; this.airstrike.call(aim.target); this.lastFireMs = performance.now(); return; }
    const shot = this.spawnProjectile(type, aim.origin, aim.velocity);
    if (type.id !== 'meteor') this.ghostRec = { p: shot, pts: [aim.origin.clone()] };
    this.startTrick(shot, aim.origin);
    if (this.save.settings.shotCam && this.mode !== 'sandbox' && type.id !== 'meteor') this.startChase(shot);
    if (type.id !== 'cannonball') this.mission('special');
    this.cannon.recoil = 0.35;
    if (type.id !== 'meteor') {
      // muzzle smoke drifting off the launch point
      const fwd = aim.velocity.clone().normalize();
      for (let i = 0; i < 5; i++) {
        this.particles.emit('smoke', {
          x: aim.origin.x + fwd.x * 0.5, y: aim.origin.y + fwd.y * 0.5, z: aim.origin.z + fwd.z * 0.5,
          vx: fwd.x * (2 + i) + (Math.random() - 0.5), vy: fwd.y * (2 + i) + 0.3, vz: fwd.z * (2 + i) + (Math.random() - 0.5),
          size: 0.5 + i * 0.12, grow: 2.5, life: 1.2, alpha: 0.35, r: 0.85, g: 0.85, b: 0.85, drag: 3, lift: 0.4, fadeIn: 0.03,
        });
      }
      // Muzzle flash: a hot cone of flame and a split-second flash of light on the surroundings.
      for (let i = 0; i < 9; i++) {
        const sp = 4 + Math.random() * 6;
        this.particles.emit('fire', {
          x: aim.origin.x, y: aim.origin.y, z: aim.origin.z,
          vx: fwd.x * sp + (Math.random() - 0.5) * 1.5, vy: fwd.y * sp + (Math.random() - 0.5) * 1.5, vz: fwd.z * sp + (Math.random() - 0.5) * 1.5,
          size: 0.35 + Math.random() * 0.35, grow: 0.8, life: 0.09 + Math.random() * 0.08, alpha: 0.5,
          r: 1, g: 0.75, b: 0.35, r2: 1, g2: 0.35, b2: 0.05, drag: 6, fadeIn: 0.005,
        });
      }
      this.fx.flashLight.position.copy(aim.origin).addScaledVector(fwd, 0.6);
      this.fx.flashLight.intensity = Math.max(this.fx.flashLight.intensity, 30 * (this.fx.dim ?? 1));
      this.fx.lightT = Math.max(this.fx.lightT || 0, 0.12);
    }
    this.lastShotT = this.time;
    this.lastFireMs = performance.now();
    this.endTimer = 0;
    this.audio.shoot(type.speed);
    if (type.id === 'meteor') this.audio.whoosh();
    this.shake = Math.max(this.shake, 0.12);
    this.ui?.updateHUD(this);
  }

  spawnProjectile(type, origin, vel, radiusScale = 1, extra = {}) {
    const r = type.radius * radiusScale * (this.levelData?.modifier === 'giant' ? 1.7 : 1);
    const massMul = 1 + 0.15 * (this.save.upgrades.mass || 0);
    const bd = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(origin.x, origin.y, origin.z)
      .setLinvel(vel.x, vel.y, vel.z)
      .setCcdEnabled(true)
      .setAngularDamping(0.3);
    const body = this.world.createRigidBody(bd);
    if (type.id === 'meteor' || type.id === 'drill') body.setGravityScale(type.id === 'drill' ? 0.25 : 0.6, true);
    const rubber = this.levelData?.modifier === 'rubber';
    const pc = RAPIER.ColliderDesc.ball(r).setDensity(type.density * massMul).setRestitution(rubber ? 1.0 : 0.2).setFriction(rubber ? 0.2 : 0.5);
    if (rubber) pc.setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max);
    this.world.createCollider(pc, body);
    if (this.wind) {
      const m = body.mass();
      body.addForce({ x: this.wind.x * m, y: 0, z: this.wind.z * m }, true);
    }
    if (extra.noSpin) body.lockRotations(true, true);
    const mesh = this.projModels[type.id].clone();
    mesh.scale.setScalar(r);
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
      const spread = new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.5) * 0.6, Math.random() - 0.5).multiplyScalar(base.length() * 0.35);
      const vel = base.clone().add(spread);
      this.spawnProjectile(type, new THREE.Vector3(t.x + (Math.random() - 0.5) * 0.6, t.y + (Math.random() - 0.5) * 0.6, t.z + (Math.random() - 0.5) * 0.6), vel, 0.8, { child: true });
    }
    this.fx.ring(new THREE.Vector3(t.x, t.y, t.z), 0xb08aff, 2.5);
    this.particles.explosion(new THREE.Vector3(t.x, t.y, t.z), 0.6);
    this.audio.shatter();
  }

  // ---------------------------------------------------------------- anti-gravity

  antigrav(pos, radius) {
    for (const b of this.balloons.hits(pos, radius)) this.popBalloon(b);
    this.birds.scare(pos, 20);
    this.fx.ring(pos, 0x3de0ff, radius * 1.4);
    this.audio.hum(1.6);
    this.shake = Math.max(this.shake, 0.25);
    const r2 = radius * radius;
    const lift = (body, size) => {
      const t = body.translation();
      const dx = t.x - pos.x, dy = t.y - pos.y, dz = t.z - pos.z;
      if (dx * dx + dy * dy + dz * dz > r2) return false;
      body.setGravityScale(-0.3, true);
      const m = body.mass();
      body.applyImpulse({ x: dx * 0.7 * m, y: (1 + Math.random()) * m, z: dz * 0.7 * m }, true);
      body.applyTorqueImpulse({ x: (Math.random() - 0.5) * m * size, y: (Math.random() - 0.5) * m * size, z: (Math.random() - 0.5) * m * size }, true);
      this.floating.push({ body, t: 1.1 + Math.random() * 0.4, ref: null });
      for (let i = 0; i < 2; i++) {
        this.particles.emit('fire', {
          x: t.x + (Math.random() - 0.5) * size, y: t.y, z: t.z + (Math.random() - 0.5) * size, vy: 2 + Math.random() * 2,
          size: 0.18, grow: -0.4, life: 0.9, r: 0.4, g: 0.95, b: 1, r2: 0.1, g2: 0.4, b2: 1, drag: 0.5, lift: 1, fadeIn: 0.02,
        });
      }
      return true;
    };
    for (const b of this.blocks) {
      if (!b.alive) continue;
      if (lift(b.body, Math.max(b.size.x, b.size.y, b.size.z))) this.floating[this.floating.length - 1].ref = b;
    }
    for (const f of this.fragments) {
      if (f.alive === false || !f.body) continue;
      if (lift(f.body, 0.3)) this.floating[this.floating.length - 1].ref = f;
    }
    this.anyDamage = true;
  }

  updateFloating(dt) {
    for (const F of this.floating) {
      if (F.ref && F.ref.alive === false) { F.t = 0; F.dead = true; continue; }
      F.t -= dt;
      if (F.t <= 0 && !F.dead) { F.body.setGravityScale(1, true); F.dead = true; }
    }
    this.floating = this.floating.filter(F => !F.dead);
  }

  // ---------------------------------------------------------------- ghost trail

  updateGhost() {
    const R = this.ghostRec;
    if (R) {
      const p = R.p;
      const done = !p.alive || p.impacted || R.pts.length >= 240;
      if (!done) {
        const last = R.pts[R.pts.length - 1];
        if (last.distanceToSquared(p.mesh.position) > 0.09) R.pts.push(p.mesh.position.clone());
      }
      if (done) {
        if (p.alive) R.pts.push(p.mesh.position.clone());
        this.ghost.set(R.pts);
        this.ghostPts = R.pts.length;
        this.ghostRec = null;
      }
    }
    this.ghost.mesh.visible = this.ghostPts > 1 && this.state === 'playing' && !this.photo && !this.chase && this.mode !== 'sandbox';
  }

  startShockwave(pos, radius) {
    if (this.lowQuality || radius < 2.4 || this.photo) return;
    const v = pos.clone().project(this.camera);
    if (v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) return;
    const dist = this.camera.position.distanceTo(pos);
    const s = Math.min(1, radius * 3 / dist);
    if (this.shock && this.shock.s > s * 0.8 && this.shock.t < 0.3) return; // keep the bigger, fresher wave
    this.shock = { c: new THREE.Vector2(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5), t: 0, s, speed: 0.9 + s * 0.6 };
  }

  updateShockwave(dt) {
    const u = this.lens.uniforms, W = this.shock;
    if (!W) { u.waveS.value = 0; return; }
    W.t += dt;
    const life = 0.55;
    if (W.t > life) { this.shock = null; u.waveS.value = 0; return; }
    u.waveC.value.copy(W.c);
    u.waveR.value = W.t * W.speed;
    u.waveS.value = W.s * 0.35 * (1 - W.t / life);
    u.aspect.value = this.camera.aspect;
  }

  // ---------------------------------------------------------------- tremors

  // Every few seconds the ground heaves: an oscillating sideways shove on every block. Bases are
  // held by friction, so tall, weakened structures rock and topple.
  updateQuake(dt) {
    const Q = this.quake;
    if (Q.t <= 0) {
      Q.next -= dt;
      if (Q.next > 0) return;
      Q.t = 1.6;
      Q.dir = Math.random() * Math.PI * 2;
      Q.next = 7 + Math.random() * 4;
      this.ui?.banner('TREMOR!');
      this.audio.thunder(0);
      this.birds.scare(this.controls.target, 40);
      return;
    }
    Q.t -= dt;
    const ph = 1.6 - Q.t;
    const env = Math.sin(Math.min(1, ph / 1.6) * Math.PI); // swell in and out
    const a = 7.5 * env * Math.sin(ph * Math.PI * 2 * 2.3);
    const ax = Math.cos(Q.dir) * a, az = Math.sin(Q.dir) * a;
    const ay = 3.0 * env * Math.sin(ph * Math.PI * 2 * 3.1 + 1);
    for (const b of this.blocks) {
      if (!b.alive) continue;
      const m = b.body.mass();
      b.body.applyImpulse({ x: ax * m * dt, y: ay * m * dt, z: az * m * dt }, true);
    }
    this.shake = Math.max(this.shake, 0.18 * env);
    if (Math.random() < 0.08 * env) {
      const is = this.levelData.islands[Math.floor(Math.random() * this.levelData.islands.length)];
      const r = Math.random() * is.r, th = Math.random() * 6.28;
      this.particles.dust({ x: is.x + Math.cos(th) * r, y: 0.1, z: is.z + Math.sin(th) * r }, 0xb8a88c, 0.5, 0.8);
    }
  }

  // ---------------------------------------------------------------- trick shots

  // Each shot is watched until the dust settles, then judged for style bonuses.
  startTrick(p, origin) {
    this.evalTrick();
    const alive = this.blocks.filter(b => b.alive && !b.scored);
    const perIsland = new Map();
    for (const b of alive) {
      const t = b.body.translation();
      const i = b.isl = this.islandOf(t);
      perIsland.set(i, (perIsland.get(i) || 0) + 1);
    }
    this.trick = { p, origin: origin.clone(), knocked: 0, islands: new Map(), tnt0: this.tntHit, remaining: alive.length, perIsland, hitDist: null, t: 0, quiet: 0, done: false };
  }

  islandOf(pos) {
    let best = 0, bd = Infinity;
    this.levelData.islands.forEach((is, i) => { const d = Math.hypot(pos.x - is.x, pos.z - is.z) - is.r; if (d < bd) { bd = d; best = i; } });
    return best;
  }

  updateTrick(dt) {
    const T = this.trick;
    T.t += dt;
    T.quiet += dt;
    if (T.hitDist == null && T.p.impacted) {
      const t = T.p.alive ? T.p.body.translation() : T.p.mesh.position;
      T.hitDist = Math.hypot(t.x - T.origin.x, t.z - T.origin.z);
      T.hitPos = new THREE.Vector3(t.x, t.y, t.z);
    }
    if ((T.t > 1.5 && T.quiet > 1.8) || T.t > 10) this.evalTrick();
  }

  evalTrick() {
    const T = this.trick;
    if (!T || T.done) return;
    T.done = true;
    if (this.mode === 'sandbox' || T.knocked < 3) return;
    const got = [];
    if ([...T.islands.values()].filter(n => n >= 2).length >= 2) got.push(['MULTI-ISLAND', 300]);
    if (T.remaining >= 12 && T.knocked >= Math.max(8, T.remaining * 0.5)) got.push(['AVALANCHE', 250]);
    if (this.tntHit - T.tnt0 >= 4) got.push(['CHAIN REACTION', 300]);
    if (T.hitDist != null && T.hitDist >= 28) got.push(['LONG SHOT', 150]);
    if (this.levelData.islands.length > 1) {
      const left = new Map();
      for (const b of this.blocks) if (b.alive && !b.scored && b.isl != null) left.set(b.isl, (left.get(b.isl) || 0) + 1);
      for (const i of T.islands.keys()) if ((T.perIsland.get(i) || 0) >= 4 && !left.get(i)) { got.push(['CLEAN SWEEP', 200]); break; }
    }
    if (!got.length) return;
    const bonus = got.reduce((a, g) => a + g[1], 0);
    this.score += bonus;
    const st = this.save.stats;
    st.tricks = (st.tricks || 0) + got.length;
    this.ui?.banner(got.map(g => g[0]).join(' + '));
    const at = T.hitPos ?? this.controls.target;
    this.ui?.floatText(at, `TRICK +${bonus}`, 'big');
    this.audio.coin();
    this.audio.music.excite(0.3);
  }

  // ---------------------------------------------------------------- photo mode

  // Freeze the action mid-explosion, hide the HUD and let the player frame and save a shot.
  setPhoto(on) {
    if (on === !!this.photo) return;
    if (on && this.chase) this.endChase(false);
    this.photo = on;
    this.shake = 0;
    this.controls.enabled = !this.intro;
    this.ui?.setPhotoMode(on);
    this.updateDof();
    if (on) this.ui?.toast('Photo mode: action frozen');
  }

  // Focus on whatever the camera orbits around, so the tower is sharp and the distance melts away.
  updateDof() {
    const on = !!this.photo && this.dofOn;
    this.dof.enabled = on;
    if (!on) return;
    const u = this.dof.uniforms;
    u.focus.value = this.camera.position.distanceTo(this.controls.target);
    u.aperture.value = 0.0006 + 0.012 / Math.max(4, u.focus.value);
  }

  toggleDof() {
    this.dofOn = !this.dofOn;
    this.updateDof();
    return this.dofOn;
  }

  // Keep a frame of the level's biggest moment: whenever the points scored in the last
  // ~0.8 s beat the best burst so far, copy the frame we just rendered (before the browser
  // composites, so no preserveDrawingBuffer is needed). Shown on the results card and shared.
  captureMoment() {
    const S = this.snap;
    if (!S || this.state !== 'playing' || this.photo || this.mode === 'sandbox') return;
    const h = S.hist;
    h.push(this.time, this.score);
    while (h.length > 2 && this.time - h[0] > 0.8) h.splice(0, 2);
    const gain = this.score - h[1];
    if (gain < 120 || gain < S.gain * 1.15 || this.time < S.next || S.busy) return;
    S.gain = gain;
    S.next = this.time + 0.3;
    S.busy = true;
    this.readFrame(640).then(canvas => { if (canvas) S.canvas = canvas; }).catch(() => {}).finally(() => { S.busy = false; });
  }

  // A small copy of the frame just drawn. Copying the canvas directly makes the phone finish
  // drawing first, which froze the game for a third of a second in the middle of an explosion.
  // Here the graphics chip shrinks the picture and hands it over when it is ready.
  async readFrame(w) {
    const r = this.renderer, gl = r.getContext(), src = r.domElement;
    const h = Math.round(w * src.height / src.width);
    if (this.snapTarget?.width !== w || this.snapTarget?.height !== h) {
      this.snapTarget?.dispose();
      this.snapTarget = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
      r.initRenderTarget(this.snapTarget);
    }
    const fb = r.properties.get(this.snapTarget).__webglFramebuffer;
    r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    r.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb);
    gl.blitFramebuffer(0, 0, src.width, src.height, 0, h, w, 0, gl.COLOR_BUFFER_BIT, gl.LINEAR); // upside down: canvases start at the top
    r.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    const px = new Uint8ClampedArray(w * h * 4);
    await r.readRenderTargetPixelsAsync(this.snapTarget, 0, 0, w, h, new Uint8Array(px.buffer));
    for (let i = 3; i < px.length; i += 4) px[i] = 255;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').putImageData(new ImageData(px, w, h), 0, 0);
    return c;
  }

  savePhoto() {
    this.draw(0);
    this.audio.click();
    if (native) { // downloads don't exist in the app: the share sheet offers "Save Image"
      this.renderer.domElement.toBlob(blob => {
        native.share({ blob, name: `physics-mayhem-${Date.now()}.jpg` }).catch(() => this.ui?.toast('Could not share the photo'));
      }, 'image/jpeg', 0.92);
      return;
    }
    const url = this.renderer.domElement.toDataURL('image/jpeg', 0.92);
    const a = document.createElement('a');
    a.href = url;
    a.download = `physics-mayhem-${Date.now()}.jpg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    this.ui?.toast('Photo saved', 'good');
  }

  // ---------------------------------------------------------------- shot cam

  startChase(p) {
    this.chase = {
      p, phase: 'follow', t: 0,
      home: this.camera.position.clone(), homeT: this.controls.target.clone(),
      look: this.controls.target.clone(), last: p.mesh.position.clone(), from: null,
    };
    this.controls.enabled = false;
  }

  updateChase(dt) {
    const C = this.chase;
    C.t += dt;
    const cam = this.camera;
    if (C.phase === 'follow') {
      const p = C.p;
      if (p.alive && !p.impacted && p.age < 5) {
        const v = p.body.linvel();
        const dir = new THREE.Vector3(v.x, v.y, v.z);
        if (dir.lengthSq() > 1) dir.normalize(); else dir.set(0, 0, -1);
        C.last.copy(p.mesh.position);
        const want = C.last.clone().addScaledVector(dir, -4.5).add(new THREE.Vector3(0, 1.4, 0));
        cam.position.lerp(want, 1 - Math.exp(-dt * (C.t < 0.3 ? 4 : 9)));
        C.look.lerp(C.last.clone().addScaledVector(dir, 3), 1 - Math.exp(-dt * 10));
      } else {
        C.phase = 'hold';
        C.t = 0;
        // Pull back a little to watch the impact play out.
        C.holdPos = cam.position.clone().lerp(C.last, -0.6).add(new THREE.Vector3(0, 1.5, 0));
      }
    } else if (C.phase === 'hold') {
      cam.position.lerp(C.holdPos, 1 - Math.exp(-dt * 3));
      C.look.lerp(C.last, 1 - Math.exp(-dt * 4));
      if (C.t > 1.6) { C.phase = 'return'; C.t = 0; C.from = cam.position.clone(); C.fromLook = C.look.clone(); }
    } else {
      const k = Math.min(1, C.t / 0.9);
      const e = k * k * (3 - 2 * k);
      cam.position.lerpVectors(C.from, C.home, e);
      C.look.lerpVectors(C.fromLook, C.homeT, e);
      if (k >= 1) { this.endChase(false); return; }
    }
    cam.lookAt(C.look);
  }

  endChase(snap) {
    const C = this.chase;
    if (!C) return;
    if (snap) this.camera.position.copy(C.home);
    this.controls.target.copy(C.homeT);
    this.camera.lookAt(C.homeT);
    this.chase = null;
    if (!this.intro) this.controls.enabled = true;
  }

  removeProjectile(p) {
    if (!p.alive) return;
    p.alive = false;
    this.world.removeRigidBody(p.body);
    this.scene.remove(p.mesh);
  }

  // ---------------------------------------------------------------- fracture

  fractureBlock(b, impactWorld = null, push = null) {
    if (!b.alive) return;
    const F = FRACTURE[b.mat];
    const t = b.body.translation();
    const r = b.body.rotation();
    const lv = b.body.linvel();
    const av = b.body.angvel();
    const pos = new THREE.Vector3(t.x, t.y, t.z);
    const quat = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const h = b.size.clone().multiplyScalar(0.5);
    const vol = b.size.x * b.size.y * b.size.z;

    // Score + remove the intact block first
    this.destroyBlock(b, b.mat === 'glass' || b.mat === 'ice' ? 'shattered' : 'fractured');

    let impactLocal = null;
    if (impactWorld) {
      impactLocal = impactWorld.clone().sub(pos).applyQuaternion(quat.clone().invert());
      impactLocal.clamp(h.clone().negate(), h);
    }
    const [lo, hi] = F.pieces;
    let count = Math.round(lo + Math.random() * (hi - lo) * Math.min(1, vol / 0.6 + 0.3));
    const budget = (this.lowQuality ? 180 : this.maxFragments) - this.fragments.length;
    if (budget < count) this.trimFragments(count - budget);
    // Splinters along the longest axis for wood
    const stretch = new THREE.Vector3(1, 1, 1);
    if (F.stretch !== 1) {
      const ax = b.size.x >= b.size.y && b.size.x >= b.size.z ? 'x' : b.size.y >= b.size.z ? 'y' : 'z';
      stretch[ax] = F.stretch;
    }
    const planes = shapePlanes(b.shape, b.size);
    const cells = voronoiBox(h, fractureSeeds(h, count, impactLocal, planes), stretch, planes);
    const m = MATERIALS[b.mat];
    const mat = this.fragMats[b.mat];
    const wv = new THREE.Vector3(av.x, av.y, av.z);
    for (const c of cells) {
      const local = c.points.map(p => p.clone().sub(c.centroid));
      const flat = new Float32Array(local.length * 3);
      // Collider slightly smaller than the visual so neighbouring shards don't start interpenetrating
      local.forEach((p, i) => { flat[i * 3] = p.x * 0.96; flat[i * 3 + 1] = p.y * 0.96; flat[i * 3 + 2] = p.z * 0.96; });
      const cd = RAPIER.ColliderDesc.convexHull(flat);
      if (!cd) continue;
      cd.setDensity(m.density).setFriction(m.friction).setRestitution(0.08);
      // Shards hitting shards is most of the physics cost of an explosion: on phones they only
      // collide with blocks, shots and the ground.
      if (this.isTouch) cd.setCollisionGroups(SHARD_GROUPS);
      const off = c.centroid.clone().applyQuaternion(quat);
      const wp = pos.clone().add(off);
      // inherit rigid motion + burst away from the impact
      const vel = new THREE.Vector3(lv.x, lv.y, lv.z).add(new THREE.Vector3().crossVectors(wv, off));
      const burst = impactLocal ? c.centroid.clone().sub(impactLocal).applyQuaternion(quat).normalize() : off.clone().normalize();
      const k = (b.mat === 'glass' ? 2.5 : 1.2) * (0.5 + Math.random());
      vel.addScaledVector(burst, k);
      if (push) vel.add(push);
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(wp.x, wp.y, wp.z).setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
          .setLinvel(vel.x, vel.y, vel.z).setAngvel({ x: av.x + (Math.random() - 0.5) * 4, y: av.y + (Math.random() - 0.5) * 4, z: av.z + (Math.random() - 0.5) * 4 })
          .setLinearDamping(0.08).setAngularDamping(0.25),
      );
      this.world.createCollider(cd, body);
      const geo = shardGeometry(c.points, c.centroid, b.size, TEX_SCALE[b.mat], !!FACE_UV[b.mat], F.inner, planes);
      geo.computeBoundingSphere();
      const frag = { body, mesh: null, slot: -1, mat: b.mat, age: 0, life: 14 + Math.random() * 8, scale: 1, maxV: vel.length() + 3 };
      // Shards of one material share a single multi-draw batch.
      if (geo.attributes.position.count <= SHARD_VERTS) frag.slot = this.allocShard(b.mat, geo);
      if (frag.slot >= 0) {
        geo.dispose();
        _m.compose(wp, quat, _one);
        this.fragBatches[b.mat].bm.setMatrixAt(frag.slot, _m);
      } else {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = geo.boundingSphere.radius > 0.22;
        mesh.receiveShadow = true;
        mesh.position.copy(wp);
        mesh.quaternion.copy(quat);
        this.scene.add(mesh);
        frag.mesh = mesh;
      }
      this.fragments.push(frag);
    }
    // Dust, chips and sound
    const dustColor = b.mat === 'wood' ? 0xb08a60 : b.mat === 'stone' ? 0xc8c0b0 : 0xeaf6ff;
    if (b.mat === 'glass' || b.mat === 'ice') {
      this.fx.debris(pos, 0xdff4ff, 14, 4, 0.06);
      this.audio.shatter();
    } else {
      this.particles.dust(pos, dustColor, Math.min(2.2, 0.6 + vol * 1.5), Math.min(1.6, 0.6 + Math.cbrt(vol)));
      this.fx.debris(pos, m.color, 8, 3.5, 0.07);
      this.audio.crack(b.mat, vol);
    }
  }

  // Breaking a block takes a few milliseconds, and one blast can break dozens. Queue them and
  // work through as many per step as the time allows; the fireball hides the short wait.
  queueFracture(b, hit = null, push = null) {
    if (b.breaking) return;
    b.breaking = true;
    this.breaking.push([b, hit && new THREE.Vector3(hit.x, hit.y, hit.z), push]);
  }

  breakQueued() {
    const t0 = performance.now();
    while (this.breaking.length) {
      const [b, hit, push] = this.breaking.shift();
      if (b.alive) this.fractureBlock(b, hit, push);
      if (performance.now() - t0 > FRACTURE_MS) break;
    }
  }

  trimFragments(n) {
    // Remove the oldest shards first
    const sorted = this.fragments.slice().sort((a, b) => b.age - a.age);
    for (let i = 0; i < n && i < sorted.length; i++) this.removeFragment(sorted[i]);
    this.fragments = this.fragments.filter(f => f.alive !== false);
  }

  removeFragment(f) {
    if (f.alive === false) return;
    f.alive = false;
    this.world.removeRigidBody(f.body);
    if (f.mesh) {
      this.scene.remove(f.mesh);
      f.mesh.geometry.dispose();
    } else {
      const fb = this.fragBatches[f.mat];
      fb.bm.setVisibleAt(f.slot, false);
      fb.free.push(f.slot);
    }
  }

  // A fixed pool of shard slots per material; a freed slot is refilled with the next shard's geometry.
  allocShard(mat, geo) {
    let fb = this.fragBatches[mat];
    if (!fb) {
      const cap = this.maxFragments + 8;
      const bm = new THREE.BatchedMesh(cap, cap * SHARD_VERTS, 0, this.fragMats[mat]);
      bm.castShadow = true;
      bm.receiveShadow = true;
      bm.sortObjects = false;
      bm.frustumCulled = false; // shards fly everywhere; each one is still culled on its own
      this.scene.add(bm);
      fb = this.fragBatches[mat] = { bm, free: [], n: 0, cap };
    }
    if (fb.free.length) {
      const id = fb.free.pop();
      fb.bm.setGeometryAt(id, geo);
      fb.bm.setVisibleAt(id, true);
      return id;
    }
    if (fb.n >= fb.cap) return -1;
    fb.n++;
    const gid = fb.bm.addGeometry(geo, SHARD_VERTS);
    const iid = fb.bm.addInstance(gid);
    if (iid !== gid) throw new Error('shard slot mismatch');
    return iid;
  }

  // ---------------------------------------------------------------- destruction & scoring

  explode(pos, radius, power, source = 'tnt') {
    for (const b of this.balloons.hits(pos, radius)) this.popBalloon(b);
    this.birds.scare(pos, 22 + radius * 3);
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
    this.startShockwave(pos, radius);
    this.particles.explosion(pos, radius * 0.7, this.isTouch);
    this.scorch(pos, radius);
    this.audio.explosion(Math.min(1.5, radius / 4));
    this.shake = Math.max(this.shake, Math.min(1.2, radius * 0.12));
    const r2 = radius * radius;
    for (const b of this.blocks) {
      if (!b.alive || b.breaking) continue;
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
      const nx = dx / d, ny = dy / d + 0.35, nz = dz / d;
      const dv = power * fall / (0.7 + 0.3 * m.density);
      if (FRACTURE[b.mat] && fall > (m.shatter ? 0.3 : 0.55)) {
        this.queueFracture(b, pos, new THREE.Vector3(nx * dv, ny * dv, nz * dv).multiplyScalar(0.6).clampLength(0, 12));
        continue;
      }
      const mass = b.body.mass();
      b.body.applyImpulse({ x: nx * dv * mass, y: ny * dv * mass, z: nz * dv * mass }, true);
      b.body.applyTorqueImpulse({ x: (Math.random() - 0.5) * mass * dv * 0.3, y: (Math.random() - 0.5) * mass * dv * 0.3, z: (Math.random() - 0.5) * mass * dv * 0.3 }, true);
      // TNT blasts can leave nearby timber smouldering
      if (source === 'tnt' && b.mat === 'wood' && fall > 0.25 && Math.random() < 0.3) this.setOnFire(b, 0.5);
    }
    const pushBody = (body, scale) => {
      const t = body.translation();
      const d = Math.hypot(t.x - pos.x, t.y - pos.y, t.z - pos.z);
      if (d < radius && d > 0.01) {
        const k = power * (1 - d / radius) * body.mass() * scale / d;
        body.applyImpulse({ x: (t.x - pos.x) * k, y: (t.y - pos.y) * k + k * 0.3, z: (t.z - pos.z) * k }, true);
      }
    };
    for (const p of this.projectiles) if (p.alive) pushBody(p.body, 0.5);
    for (const f of this.fragments) if (f.alive !== false && !f.fresh) pushBody(f.body, 0.6);
    if (radius > 5) { this.slowmo(0.45, 0.5); this.buzz(40); }
  }

  scorchMaterial() {
    if (!this.scorchTex) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      for (let i = 0; i < 30; i++) {
        const a = Math.random() * Math.PI * 2, d = Math.random() * 30;
        const x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, r = 20 + Math.random() * 30;
        const grd = g.createRadialGradient(x, y, 0, x, y, r);
        grd.addColorStop(0, 'rgba(12,8,6,0.35)');
        grd.addColorStop(1, 'rgba(12,8,6,0)');
        g.fillStyle = grd;
        g.fillRect(0, 0, 128, 128);
      }
      this.scorchTex = new THREE.CanvasTexture(c);
    }
    return new THREE.MeshStandardMaterial({ map: this.scorchTex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
  }

  scorch(pos, radius) {
    if (pos.y > 2.5 || !this.levelData) return;
    const on = this.levelData.islands.some(is => Math.hypot(pos.x - is.x, pos.z - is.z) < is.r - 0.3);
    if (!on) return;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      this.scorchMaterial(),
    );
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = Math.random() * 6.28;
    m.scale.setScalar(radius * 1.3);
    m.position.set(pos.x, 0.012, pos.z);
    m.receiveShadow = true;
    this.island.add(m);
  }

  detonateTNT(b) {
    if (!b.alive) return;
    const t = b.body.translation();
    const pos = new THREE.Vector3(t.x, t.y, t.z);
    this.destroyBlock(b, 'exploded');
    this.explode(pos, 3.8, 22, 'tnt');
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
    this.mission('blocks');
    if (this.combo >= 10) this.mission('combo', this.combo);
    const mult = Math.min(10, 1 + (this.combo - 1) * 0.1) * (1 + 0.1 * (this.save.upgrades.rank || 0));
    const pts = Math.round(m.value * mult * (this.frenzyT > 0 ? 2 : 1));
    this.score += pts;
    if (b.mat === 'gold') {
      this.goldHit++;
      this.audio.coin();
      this.ui?.floatText(b.pos, `+${pts} GOLD`, 'gold');
    } else if (this.combo % 5 === 0 || pts >= 60) {
      this.ui?.floatText(b.pos, `+${pts}`, this.combo >= 20 ? 'hot' : '', pts);
    }
    if (b.core) this.coreDestroyed(b);
    if (b.mat === 'tnt') { this.tntHit++; this.mission('tnt'); }
    const T = this.trick;
    if (T && !T.done) { T.knocked++; T.quiet = 0; if (b.isl != null) T.islands.set(b.isl, (T.islands.get(b.isl) || 0) + 1); }
    if (b.mat === 'gold') this.mission('gold');
    if (b.shape === 'wedge' && this.mode !== 'sandbox') this.save.stats.curved = (this.save.stats.curved || 0) + 1;
    if (how === 'shattered') { this.glassHit++; this.mission('glass'); }
    if (this.combo > 1 && this.combo % 3 === 0) this.audio.combo(this.combo);
    if (this.combo % 5 === 0) this.buzz(this.combo >= 20 ? 30 : 12);
    // Big collapse: many blocks lost in a short window gets a dramatic slow-motion beat
    const now = performance.now();
    this.recentKills = (this.recentKills || []).filter(t => now - t < 600);
    this.recentKills.push(now);
    if (this.recentKills.length === 10 && !(this.lastCollapse > now - 4000)) {
      this.lastCollapse = now;
      this.slowmo(0.35, 0.7);
      this.shake = Math.max(this.shake, 0.35);
      this.audio.explosion(0.6);
      this.ui?.banner('COLLAPSE!');
      this.buzz([30, 40, 60]);
      this.score += 200;
      this.ui?.floatText(b.pos, 'COLLAPSE +200', 'big');
      this.save.stats.collapses = (this.save.stats.collapses || 0) + 1;
      this.mission('collapse');
    }
    if (this.combo === 25 || this.combo === 50 || this.combo === 100) {
      this.slowmo(0.3, 0.9);
      // MAYHEM: a few seconds of double points where the combo can't run out.
      if (this.mode !== 'sandbox') {
        this.frenzyT = 4 + (this.combo >= 50 ? 2 : 0);
        this.mission('mayhem');
        this.ui?.banner(`x${this.combo} · MAYHEM MODE!`);
        this.buzz([60, 50, 90]);
        this.audio.win(1);
      } else this.ui?.banner(`x${this.combo} COMBO!`);
    }
    this.hudDirty = true;
    const pct = this.knocked / this.totalBlocks;
    if (!this.targetReachedAnnounced && pct >= this.levelData.target && this.state === 'playing' && this.mode !== 'rampage' && this.mode !== 'sandbox') {
      this.targetReachedAnnounced = true;
      this.ui?.banner('TARGET REACHED!');
    }
  }

  // ---- fire: wood ignites, chars, crumbles and spreads flames to touching wood
  ignite(pos, radius) {
    this.audio.explosion(0.35);
    this.particles.explosion(pos, 1.4);
    this.fx.flash?.(pos, 0xff7a2a, 2.5);
    for (const b of this.blocks) {
      if (!b.alive || b.scored) continue;
      const t = b.body.translation();
      if (Math.hypot(t.x - pos.x, t.y - pos.y, t.z - pos.z) < radius + b.size.length() * 0.3) this.setOnFire(b, 1);
    }
    for (const bl of this.balloons.hits(pos, radius)) this.popBalloon(bl);
  }

  setOnFire(b, strength) {
    if (b.mat === 'tnt') {
      if (!b.fuse) { b.fuse = true; this.pendingExplosions.push({ block: b, t: 0.6 + Math.random() * 0.6 }); }
      return;
    }
    if (b.mat !== 'wood' && strength < 1) return;
    if (!['wood', 'stone', 'tile', 'metal', 'gold'].includes(b.mat)) return;
    b.burn = Math.max(b.burn || 0, (b.mat === 'wood' ? 6 : 1.5) * (0.8 + Math.random() * 0.4));
    this.anyDamage = true;
    this.burning ??= [];
    if (!this.burning.includes(b)) this.burning.push(b);
  }

  updateFireLight(dt) {
    const L = this.fireLight;
    const lit = (this.burning ?? []).filter(b => b.alive); // a broken block has no body to read
    const n = lit.length;
    let target = 0;
    if (n) {
      let x = 0, y = 0, z = 0;
      for (const b of lit) { const t = b.body.translation(); x += t.x; y += t.y; z += t.z; }
      L.position.set(x / n, y / n + 0.6, z / n);
      L.distance = 6 + Math.min(10, Math.sqrt(n) * 2);
      target = Math.min(40, 6 + n * 2.5) * (0.75 + Math.random() * 0.25 + Math.sin(this.time * 23) * 0.08);
    }
    L.intensity += (target - L.intensity) * Math.min(1, dt * 12);
    if (L.intensity < 0.01) L.intensity = 0;
  }

  updateFire(dt) {
    if (!this.burning.length) return;
    this.fireTick = (this.fireTick || 0) + dt;
    const spread = this.fireTick > 0.5;
    if (spread) this.fireTick = 0;
    const toFracture = [];
    // Big blazes: thin out per-block particles so huge fires stay cheap.
    const thin = Math.min(1, 40 / this.burning.length);
    if (Math.random() < Math.min(0.5, this.burning.length * 0.04) * dt * 30) this.audio.crackle();
    for (const b of this.burning) {
      if (!b.alive || b.scored) { b.burn = 0; continue; }
      b.burn -= dt * (this.theme?.rain ? 2.2 : 1);
      const wood = b.mat === 'wood';
      b.damage = (b.damage || 0) + dt * (wood ? 0.16 : 0.04);
      const t = b.body.translation();
      const s = b.size;
      if (Math.random() < (wood ? 0.9 : 0.4) * thin) {
        this.particles.emit('fire', {
          x: t.x + (Math.random() - 0.5) * s.x, y: t.y + s.y * 0.4, z: t.z + (Math.random() - 0.5) * s.z,
          vx: (Math.random() - 0.5) * 0.4, vy: 1.2 + Math.random(), vz: (Math.random() - 0.5) * 0.4,
          size: 0.35 + Math.random() * 0.35, grow: 0.6, life: 0.5 + Math.random() * 0.4, alpha: 0.2,
          r: 1, g: 0.42, b: 0.08, r2: 0.7, g2: 0.12, b2: 0, drag: 0.5, lift: 2.5, fadeIn: 0.05,
        });
      }
      if (Math.random() < 0.12 * thin) {
        this.particles.emit('smoke', {
          x: t.x, y: t.y + s.y * 0.6, z: t.z, vx: (Math.random() - 0.5) * 0.3, vy: 1.4, vz: (Math.random() - 0.5) * 0.3,
          size: 0.6, grow: 1.6, life: 2.5, alpha: 0.5, r: 0.12, g: 0.11, b: 0.1, r2: 0.25, g2: 0.24, b2: 0.23, drag: 0.4, lift: 1.2, fadeIn: 0.2,
        });
      }
      if (b.damage >= 1 && Math.min(s.x, s.y, s.z) > 0.12) { toFracture.push(b); b.burn = 0; continue; }
      if (spread && wood) {
        for (const o of this.blocks) {
          if (o === b || !o.alive || o.scored || (o.burn > 0) || (o.mat !== 'wood' && o.mat !== 'tnt')) continue;
          const q = o.body.translation();
          const reach = (s.length() + o.size.length()) * 0.5 + 0.15;
          if (Math.hypot(q.x - t.x, q.y - t.y, q.z - t.z) < reach && Math.random() < (this.theme?.rain ? 0.2 : 0.45)) this.setOnFire(o, 0);
        }
      }
    }
    this.burning = this.burning.filter(b => b.burn > 0 && b.alive && !b.scored);
    if (Math.random() < dt * 3) this.audio.crack('wood', 0.15);
    for (const b of toFracture) {
      if (!b.alive) continue;
      if (this.mode !== 'sandbox' && this.mode !== 'menu') this.save.stats.burned = (this.save.stats.burned || 0) + 1;
      this.fractureBlock(b, null);
    }
  }

  popBalloon(b) {
    const at = this.balloons.pop(b);
    for (const col of [0xd8322a, 0xf2c230, 0xf7f1e3, 0x3a8fd8]) this.fx.debris(at, col, 7, 6, 0.12, 0.35);
    this.particles.dust(at, 0xf2e0c8, 0.6, 1.2);
    this.audio.pop();
    this.audio.coin();
    if (this.mode === 'sandbox' || this.state !== 'playing') return;
    const gift = this.balloons.holiday;
    const coins = (this.mode === 'rampage' ? 60 + this.wave * 15 : 40 + (this.daily ? 30 : this.levelNum) * 4) * (gift ? 2 : 1);
    this.save.coins += coins;
    this.save.stats.coinsEarned += coins;
    this.save.stats.balloons = (this.save.stats.balloons || 0) + 1;
    if (gift) this.save.stats.gifts = (this.save.stats.gifts || 0) + 1;
    this.score += 300;
    if (this.mode === 'rampage') {
      // In Rampage a balloon is a time pickup as well.
      this.timeLeft += 6;
      this.ui?.floatText(at, `+6s  +${coins} 🪙`, 'gold');
      this.ui?.banner('+6 SECONDS!');
    } else {
      this.ui?.floatText(at, `+${coins} 🪙 ${gift ? 'GIFT' : 'BONUS'}`, 'gold');
      this.ui?.banner(gift ? '🎁 HOLIDAY GIFT! x2' : 'BALLOON POPPED!');
    }
    this.ui?.updateHUD(this);
    writeSave(this.save);
  }

  mission(type, amount = 1) {
    if (this.mode === 'sandbox' || this.state === 'menu') return;
    for (const m of progressMission(this.save, type, amount)) {
      this.ui?.toast(`🎯 Mission complete: <b>${missionText(m)}</b><br><small>Claim +${m.reward} 🪙 from the main menu</small>`, 'good');
      this.audio.coin();
    }
  }

  sandboxRebuild(kind = this.sandboxKind) {
    this.startLevel(0, { sandbox: kind, themeIdx: this.levelData?.themeIdx });
  }

  toggleSandboxSlow() {
    this.sandboxSlow = !this.sandboxSlow;
    this.ui?.banner(this.sandboxSlow ? 'SLOW MOTION ON' : 'SLOW MOTION OFF');
    this.ui?.hud.querySelector('[data-act="sb-slow"]')?.classList.toggle('on', this.sandboxSlow);
  }

  // ---------------------------------------------------------------- boss core

  addCore(b) {
    b.core = true;
    const s = b.size;
    const shell = new THREE.Mesh(
      new THREE.BoxGeometry(s.x * 1.08, s.y * 1.08, s.z * 1.08),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3df0).multiplyScalar(4), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    shell.renderOrder = 4;
    this.scene.add(shell);
    this.core = { b, shell, done: false };
  }

  updateCore(dt) {
    const C = this.core;
    if (!C || C.done) return;
    const b = C.b;
    if (!b.alive) { this.coreDestroyed(b); return; }
    const t = b.body.translation(), r = b.body.rotation();
    C.shell.position.set(t.x, t.y, t.z);
    C.shell.quaternion.set(r.x, r.y, r.z, r.w);
    const k = 0.5 + 0.5 * Math.sin(this.clock.elapsedTime * 4);
    C.shell.material.opacity = 0.2 + 0.25 * k;
    C.shell.scale.setScalar(1 + 0.04 * k);
  }

  removeCore() {
    const C = this.core;
    if (!C) return;
    this.scene.remove(C.shell);
    C.shell.geometry.dispose(); C.shell.material.dispose();
    this.core = null;
  }

  coreDestroyed(b) {
    const C = this.core;
    if (!C || C.done) return;
    C.done = true;
    const at = C.shell.position.clone();
    this.removeCore();
    if (this.state !== 'playing') return;
    const bonus = Math.round(2500 * (1 + 0.1 * (this.save.upgrades.rank || 0)));
    this.score += bonus;
    this.coreBonus = bonus;
    this.save.stats.cores = (this.save.stats.cores || 0) + 1;
    this.ui?.floatText(at, `CORE +${bonus}`, 'big');
    this.ui?.banner('CORE DESTROYED');
    this.fx.ring(at, 0xff3df0, 7);
    this.explode(at, 5.5, 26, 'core');
    this.slowmo(0.3, 1.2);
    this.shake = Math.max(this.shake, 0.9);
  }

  // A falling block punches through the cloud sea: a puff of mist that spreads and rises.
  cloudSplash(t, size) {
    const now = this.clock.elapsedTime;
    if (now - (this.lastSplashT || 0) < 0.12) return;
    this.lastSplashT = now;
    // Smoke is unlit and scaled by the theme's dust level; undo that so the mist matches the lit cloud sea.
    const th = this.theme || {};
    const c = new THREE.Color(th.cloud ?? 0xffffff).multiplyScalar(0.85 / Math.max(0.3, th.exposure ?? 0.5) / Math.max(0.3, th.dust ?? 1));
    const n = Math.min(10, 4 + Math.round(size * 3));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 2.5 + size;
      this.particles.emit('smoke', {
        x: t.x, y: CLOUD_TOP + 0.5, z: t.z,
        vx: Math.cos(a) * sp, vy: 1 + Math.random() * 2.5, vz: Math.sin(a) * sp,
        size: 1.2 + size, grow: 3, life: 2 + Math.random(), alpha: 0.55,
        r: c.r, g: c.g, b: c.b, r2: c.r, g2: c.g, b2: c.b, drag: 1.2, lift: 0.3, fadeIn: 0.05,
      });
    }
  }

  // "Reduce flashing" setting: softer blast lights and lightning.
  applyCalm() {
    const calm = !!this.save.settings.calm;
    this.fx.dim = calm ? 0.25 : 1;
    if (this.env) this.env.calm = calm;
  }

  // Phone haptics for the big moments; follows the screen-shake setting.
  buzz(pattern) {
    if (this.isTouch && this.save.settings.shake) vibrate(pattern);
  }

  slowmo(scale, dur) {
    this.timeScale = Math.min(this.timeScale, scale);
    this.slowmoT = Math.max(this.slowmoT, dur);
  }

  nearestProjectile(t, maxD) {
    let best = null, bd = maxD;
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      const q = p.body.translation();
      const d = Math.hypot(q.x - t.x, q.y - t.y, q.z - t.z) - p.r;
      if (d < bd) { bd = d; best = new THREE.Vector3(q.x, q.y, q.z); }
    }
    return best;
  }

  // ---------------------------------------------------------------- simulation

  physicsStep() {
    this.airstrike.update(STEP);
    if (this.floating?.length) this.updateFloating(STEP);
    if (this.trick && !this.trick.done) this.updateTrick(STEP);
    if (this.quake && this.state === 'playing' && !this.intro) this.updateQuake(STEP);
    const w = this.world;
    for (const s of this.singularities) {
      s.t += STEP;
      const pull = s.t < s.dur;
      const attract = body => {
        const t = body.translation();
        const dx = s.pos.x - t.x, dy = s.pos.y - t.y, dz = s.pos.z - t.z;
        const d = Math.hypot(dx, dy, dz);
        if (d > s.radius || d < 0.3) return;
        const k = (1 - d / s.radius) * 26 * STEP * body.mass() / d;
        body.applyImpulse({ x: dx * k, y: dy * k + 0.2 * body.mass() * STEP * 14, z: dz * k }, true);
      };
      if (pull) {
        for (const b of this.blocks) if (b.alive) attract(b.body);
        for (const f of this.fragments) if (f.alive !== false) attract(f.body);
      }
    }
    for (let i = this.singularities.length - 1; i >= 0; i--) {
      const s = this.singularities[i];
      if (s.t >= s.dur) {
        this.scene.remove(s.mesh);
        s.mesh.material.dispose();
        s.mesh.children[0]?.material.dispose();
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
      const dvx = v.x - b.pv.x, dvy = v.y - b.pv.y - this.gravity * STEP, dvz = v.z - b.pv.z;
      let dv = Math.sqrt(dvx * dvx + dvy * dvy + dvz * dvz);
      // Solver jitter inside a loaded stack can swing velocity without any real impact:
      // only count it when the block was actually moving fast before or after.
      const sp = Math.max(Math.hypot(v.x, v.y, v.z), Math.hypot(b.pv.x, b.pv.y, b.pv.z));
      dv = Math.min(dv, sp * 1.4);
      if (this.time < 0.6 && this.shotsFired === 0) dv = 0;
      b.pv.x = v.x; b.pv.y = v.y; b.pv.z = v.z;
      const m = MATERIALS[b.mat];
      const t = body.translation();
      if (dv > 1.6) {
        const F = FRACTURE[b.mat];
        if (F && dv > F.dv && Math.min(b.size.x, b.size.y, b.size.z) > 0.12) {
          this.queueFracture(b, this.nearestProjectile(t, 1.5));
          continue;
        }
        // Hard knocks that don't break a block still weaken it: it darkens and cracks sooner next time.
        if (F && dv > F.dv * 0.45 && this.shotsFired > 0) {
          b.damage = (b.damage || 0) + (dv / F.dv) * 0.45;
          this.anyDamage = true;
          if (b.damage >= 1 && Math.min(b.size.x, b.size.y, b.size.z) > 0.12) {
            this.queueFracture(b, this.nearestProjectile(t, 1.5));
            continue;
          }
        }
        if (m.explode && dv > m.explode && !b.fuse) {
          b.fuse = true;
          this.pendingExplosions.push({ block: b, t: 0.05 });
        }
        this.audio.impact(dv, b.mat);
        if (dv > 5 && Math.random() < 0.35) {
          this.particles.dust(t, m.color, 0.35, 0.6);
          this.fx.debris(t, m.color, 2, 2.5, 0.05);
        }
      }
      if (t.y < KILL_Y && !b.scored) this.scoreBlock(b, 'knocked');
      // Dominoes count once they lie flat.
      if (b.topple && !b.scored && this.shotsFired > 0) {
        const r = body.rotation();
        if (1 - 2 * (r.x * r.x + r.z * r.z) < 0.35) this.scoreBlock(b, 'toppled');
      }
      if (t.y < CLOUD_TOP && !b.splashed) { b.splashed = true; this.cloudSplash(t, Math.max(b.size.x, b.size.y, b.size.z)); }
      if (t.y < -40) {
        b.alive = false;
        this.world.removeRigidBody(body);
      }
    }
    this.breakQueued();

    // Fragments: age out, fall away
    for (const f of this.fragments) {
      if (f.alive === false) continue;
      f.age += STEP;
      f.fresh = false;
      // Shards spawned overlapping the projectile get shoved apart by the solver; keep that from flinging them.
      if (f.age < 0.35) {
        const v = f.body.linvel();
        const sp = Math.hypot(v.x, v.y, v.z);
        if (sp > f.maxV) {
          const k = f.maxV / sp;
          f.body.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true);
          const w = f.body.angvel();
          f.body.setAngvel({ x: w.x * 0.5, y: w.y * 0.5, z: w.z * 0.5 }, true);
        }
      }
      const t = f.body.translation();
      if (t.y < -45 || f.age > f.life + 1) this.removeFragment(f);
    }
    if (this.fragments.some(f => f.alive === false)) this.fragments = this.fragments.filter(f => f.alive !== false);

    // Projectiles
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      p.age += STEP;
      const v = p.body.linvel();
      const dv = Math.hypot(v.x - p.pv.x, v.y - p.pv.y - this.gravity * STEP * p.body.gravityScale(), v.z - p.pv.z);
      // Rubber Rounds: a hit that eats most of the ball's speed gives some of it back, sending it
      // ricocheting off in its new direction (with a hop) for a few bounces.
      if (this.levelData?.modifier === 'rubber' && dv > 3 && (p.bounces || 0) < 4) {
        const before = Math.hypot(p.pv.x, p.pv.y, p.pv.z), now = Math.hypot(v.x, v.y, v.z);
        if (now < before * 0.6 && before > 5) {
          p.bounces = (p.bounces || 0) + 1;
          const dir = now > 0.5 ? new THREE.Vector3(v.x, v.y, v.z).normalize() : new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize();
          dir.y = Math.max(dir.y, 0.35);
          dir.normalize().multiplyScalar(before * 0.7);
          p.body.setLinvel(dir, true);
          v.x = dir.x; v.y = dir.y; v.z = dir.z;
          this.audio.boing();
        }
      }
      p.pv = { x: v.x, y: v.y, z: v.z };
      const t = p.body.translation();
      if (!p.impacted && dv > 4) {
        p.impacted = true;
        p.impactT = p.age;
        this.shake = Math.max(this.shake, Math.min(0.5, p.r * 0.25));
        this.particles.dust(t, 0xcfc6b5, 0.5 + p.r, 0.5 + p.r * 0.6);
        if (dv > 8) {
          for (let i = 0; i < 10; i++) {
            const d = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(4 + Math.random() * 6);
            this.particles.emit('fire', { x: t.x, y: t.y, z: t.z, vx: d.x, vy: d.y, vz: d.z, size: 0.08, grow: 0, life: 0.3 + Math.random() * 0.3, r: 1, g: 0.8, b: 0.5, r2: 1, g2: 0.4, b2: 0.1, drag: 1, lift: -10, fadeIn: 0.01 });
          }
          this.buzz(15);
        }
        if (p.type.id === 'meteor') {
          this.explode(new THREE.Vector3(t.x, t.y, t.z), p.type.explosive.radius, p.type.explosive.power, 'proj');
          this.removeProjectile(p);
          continue;
        }
        if (p.type.id === 'antigrav') {
          this.antigrav(new THREE.Vector3(t.x, t.y, t.z), 4.2);
          this.removeProjectile(p);
          continue;
        }
        if (p.type.id === 'firebomb') {
          this.ignite(new THREE.Vector3(t.x, t.y, t.z), 2.8);
          this.removeProjectile(p);
          continue;
        }
        if (p.type.id === 'singularity') {
          this.makeSingularity(new THREE.Vector3(t.x, t.y + 0.5, t.z));
          this.removeProjectile(p);
          continue;
        }
      }
      if (p.type.id === 'cluster' && !p.split && (p.age > 0.55 || (p.splitQueued && p.age >= CLUSTER_MIN_SPLIT))) {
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
      if (t.y < -40 || p.age > (this.levelData?.modifier === 'rubber' ? 7 : 14)) this.removeProjectile(p);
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
    const mesh = new THREE.Mesh(this.ballGeo, new THREE.MeshBasicMaterial({ color: 0x000000 }));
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

  // Drawing the shadows costs nearly as much as drawing the scene. While things are moving, every
  // other frame is enough; while only the clouds, balloons and floating rocks drift, every sixth.
  updateShadows() {
    const sm = this.renderer.shadowMap;
    if (sm.autoUpdate) return;
    const busy = this.moving || this.projectiles.length || this.singularities.length || this.airstrike.bomber || this.airstrike.drops.length;
    this.shadowAge = (this.shadowAge ?? 0) + 1;
    if (this.shadowAge >= (busy ? 2 : 6)) sm.needsUpdate = true;
    if (sm.needsUpdate) this.shadowAge = 0;
  }

  syncVisuals(dt) {
    this.moving = false;
    this.falling = false; // moving enough to see, not just settling
    // Things that dropped through the clouds are out of sight already.
    const seen = b => { const v = b.linvel(); return v.x * v.x + v.y * v.y + v.z * v.z > 0.09 && b.translation().y > -12; };
    for (const b of this.blocks) {
      const bm = b.bm;
      if (!b.alive) {
        if (!b.hidden) { bm.setVisibleAt(b.bid, false); b.hidden = true; this.moving = true; }
        continue;
      }
      // A block at rest is already drawn in the right place.
      const asleep = b.body.isSleeping();
      if (asleep && b.settled && b.shownDamage === b.damage) continue;
      b.settled = asleep;
      b.shownDamage = b.damage;
      if (!asleep) this.moving = true;
      bm.boundsDirty = true;
      const t = b.body.translation();
      const r = b.body.rotation();
      if (!asleep && !this.falling) this.falling = seen(b.body);
      _v.set(t.x, t.y, t.z);
      _q.set(r.x, r.y, r.z, r.w);
      _m.compose(_v, _q, _one);
      if (this.anyDamage) bm.setColorAt(b.bid, (b.damage ? _c.copy(_white).lerp(_dmg, Math.min(1, b.damage) * 0.8) : _c.copy(_white)).multiplyScalar(b.shade ?? 1));
      bm.setMatrixAt(b.bid, _m);
    }
    if (this.fragments.length) this.moving = true;
    for (const f of this.fragments) {
      if (f.alive === false) continue;
      if (!this.falling && !f.body.isSleeping()) this.falling = seen(f.body);
      const t = f.body.translation();
      const r = f.body.rotation();
      const sc = f.age > f.life ? Math.max(0.01, 1 - (f.age - f.life)) : 1;
      if (f.mesh) {
        f.mesh.position.set(t.x, t.y, t.z);
        f.mesh.quaternion.set(r.x, r.y, r.z, r.w);
        f.mesh.scale.setScalar(sc);
      } else {
        _v.set(t.x, t.y, t.z);
        _q.set(r.x, r.y, r.z, r.w);
        this.fragBatches[f.mat].bm.setMatrixAt(f.slot, _m.compose(_v, _q, _sc.setScalar(sc)));
      }
    }
    for (const fb of Object.values(this.fragBatches)) fb.bm.boundsDirty = true;
    for (const p of this.projectiles) {
      if (!this.falling) this.falling = seen(p.body);
      const t = p.body.translation();
      const r = p.body.rotation();
      p.mesh.position.set(t.x, t.y, t.z);
      if (p.mesh.userData.alignVel) {
        const lv = p.body.linvel();
        _v.set(lv.x, lv.y, lv.z);
        if (_v.lengthSq() > 1) p.mesh.quaternion.setFromUnitVectors(_zAxis, _v.normalize());
      } else p.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      if (p.type.id === 'meteor') this.particles.trail(p.mesh.position, 'fire');
      else if (p.type.id === 'drill') this.particles.trail(p.mesh.position, 'plasma');
      else if (p.type.id === 'firebomb') this.particles.trail(p.mesh.position, 'fire');
      else if (p.type.id === 'singularity') this.particles.trail(p.mesh.position, 'void');
      else if (p.type.id === 'antigrav') this.particles.trail(p.mesh.position, 'plasma');
      else if (p.type.id === 'bomb' && Math.random() < 0.7) this.particles.emit('fire', { x: t.x, y: t.y + p.r, z: t.z, vy: 1, size: 0.25, grow: -0.5, life: 0.25, r: 1, g: 0.8, b: 0.3, r2: 1, g2: 0.3, b2: 0, fadeIn: 0.01 });
      else if (!p.impacted && (this.save.trail && this.save.trail !== 'none' ? true : Math.random() < 0.6)) this.particles.cosmetic(p.mesh.position, this.save.trail || 'none', this.time);
    }
    for (const s of this.singularities) {
      const k = s.t / s.dur;
      s.mesh.scale.setScalar(0.6 + Math.sin(s.t * 30) * 0.05 + k * 0.6);
      s.mesh.rotation.y += 0.2;
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * Math.PI * 2;
        this.particles.emit('fire', {
          x: s.pos.x + Math.cos(a) * 6, y: s.pos.y + (Math.random() - 0.5) * 3, z: s.pos.z + Math.sin(a) * 6,
          vx: -Math.cos(a) * 10, vz: -Math.sin(a) * 10, drag: 0, size: 0.35, grow: -0.5, life: 0.55,
          r: 0.8, g: 0.45, b: 1, r2: 0.3, g2: 0, b2: 0.6, fadeIn: 0.05,
        });
      }
    }
    for (const r of this.floaters || []) {
      const u = r.userData;
      r.position.y = u.baseY + Math.sin(this.env.time * 0.3 + u.phase) * 0.6;
      r.rotation.y += u.spin * dt;
    }
  }

  updateAimPreview() {
    const show = this.state === 'playing' && (this.hasHover || !!this.aimPoint) && this.shotsLeft > 0 && !this.photo && !this.intro;
    this.reticle.mesh.visible = show;
    this.traj.mesh.visible = show;
    if (!show) return;
    const aim = this.computeAim();
    if (!aim) return;
    const time = this.clock.elapsedTime, hit = aim.hit !== false;
    const color = _c.setHex(hit ? AIM_ON : AIM_OFF).multiplyScalar(2.2); // lifted, since tone mapping darkens it
    this.reticle.update(aim.target, this.camera, time, hit, color);
    this.traj.mat.uniforms.color.value.copy(color);
    this.traj.mat.uniforms.time.value = time;
    // Follow the flight up to its closest pass by the target, and end exactly on it. Points sit closer
    // together near the cannon, where the camera is, so they come out evenly spaced on screen.
    const tEnd = aim.origin.distanceTo(aim.target) / Math.max(1, aim.velocity.length()) * 1.3;
    const pull = _v2.set(this.wind?.x ?? 0, this.gravity * aim.gScale, this.wind?.z ?? 0).multiplyScalar(0.5);
    let n = 0, best = Infinity;
    while (n < 42) {
      const t = tEnd * (n / 41) ** 2;
      const p = this.trajPts[n].copy(aim.origin).addScaledVector(aim.velocity, t).addScaledVector(pull, t * t);
      const d = p.distanceToSquared(aim.target);
      if (d > best) break;
      best = d;
      n++;
    }
    this.trajPts[Math.max(1, n - 1)].copy(aim.target);
    this.traj.set(this.trajPts.slice(0, Math.max(2, n)));
  }

  // ---------------------------------------------------------------- level end

  checkEnd(dt) {
    if (this.state !== 'playing') return;
    const pct = this.knocked / this.totalBlocks;
    if (this.mode === 'sandbox') return;
    if (this.mode === 'rampage') {
      if (this.waveClearT > 0) {
        this.waveClearT -= dt;
        if (this.waveClearT <= 0) this.startLevel(0, { rampage: true, wave: this.wave + 1, keep: true });
        return;
      }
      if (!this.intro) this.timeLeft -= dt;
      this.ui?.updateTimer(this);
      if (pct >= 0.75) {
        this.waveClearT = 1.3;
        const bonus = 12 + Math.min(8, this.wave);
        this.timeLeft += bonus;
        this.score += 250 * this.wave;
        this.ui?.banner(`WAVE ${this.wave} CLEARED! +${bonus}s`);
        this.audio.win(2);
      } else if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.finishLevel();
      }
      return;
    }
    const busy = this.projectiles.length > 0 || this.airstrike?.busy || this.burning.length > 0 || this.floating?.length > 0 || this.singularities.length > 0 || this.pendingExplosions.length > 0;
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
    let moving = 0;
    for (const b of this.blocks) {
      if (b.alive && !b.body.isSleeping()) {
        const v = b.body.linvel();
        if (v.x * v.x + v.y * v.y + v.z * v.z > 0.5) moving++;
      }
    }
    this.endTimer += dt;
    const since = this.time - this.lastShotT;
    if ((moving < 2 && this.endTimer > 1.5) || since > 9) this.finishLevel();
  }

  // Points for the shots left over when a level is finished early.
  shotBonus() {
    return this.shotsLeft * Math.round(150 + (this.daily ? 40 : this.levelNum) * 15);
  }

  rescueCost() {
    return rescueCost(this.daily ? 30 : this.levelNum);
  }

  buyRescue() {
    const cost = this.rescueCost();
    if (this.save.coins < cost) return false;
    this.save.coins -= cost;
    writeSave(this.save);
    this.grantRescue();
    return true;
  }

  grantRescue() {
    this.shotsLeft += 2;
    this.shotsTotal += 2;
    this.endTimer = 0;
    this.lastShotT = this.time;
    this.state = 'playing';
    this.ui?.updateHUD(this);
    this.ui?.banner('+2 SHOTS');
  }

  finishLevel() {
    if (this.state !== 'playing') return;
    this.evalTrick();
    const L = this.levelData;
    const pct = this.knocked / this.totalBlocks;
    // Narrow miss: offer two more shots once per attempt, for coins or (in the iOS app) an ad.
    if (this.mode === 'campaign' && !this.offeredRescue && pct < L.target && pct >= L.target - 0.18 && (this.save.coins >= this.rescueCost() || native?.ads.canReward())) {
      this.offeredRescue = true;
      this.state = 'paused';
      this.ui?.showRescue(pct, L.target, this.rescueCost());
      return;
    }
    this.state = 'result';
    // slow cinematic orbit around the wreckage behind the results card
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.6;
    if (this.mode === 'rampage') return this.finishRampage();
    if (this.mode === 'oneshot') return this.finishOneShot(pct);
    if (this.mode === 'gauntlet') return this.finishGauntlet(pct);
    const passed = pct >= L.target;
    let stars = 0;
    if (passed) stars = 1 + (pct >= L.stars[1] ? 1 : 0) + (pct >= L.stars[2] ? 1 : 0);
    const shotBonus = passed ? this.shotBonus() : 0;
    const finalScore = this.score + shotBonus;
    const pay = coinsFor(finalScore / 6, this.levelNum || this.save.level, this.save.upgrades.coins);
    let coins = Math.round(pay * (L.boss ? 2 : 1) * (passed ? 1 : 0.5)) + this.goldHit * MATERIALS.gold.coins;
    if (passed) coins += stars * 20;

    const s = this.save;
    const st = s.stats;
    const lostStreak = !passed && !this.daily ? s.winStreak || 0 : 0;
    st.blocks += this.knocked;
    st.tnt += this.tntHit;
    st.gold += this.goldHit;
    st.glass += this.glassHit;
    st.maxCombo = Math.max(st.maxCombo, this.bestCombo);
    if (passed && this.shotsFired === 1) st.oneShot++;
    if (passed) {
      if (L.modifier) st.twists = (st.twists || 0) + 1;
      if (L.modifier === 'giant') st.giant = (st.giant || 0) + 1;
      if (this.theme?.rain) st.storms = (st.storms || 0) + 1;
      if (this.theme?.aurora) st.auroras = (st.auroras || 0) + 1;
      if (L.modifier === 'rubber' || L.modifier === 'bullet') st.newTwists = (st.newTwists || 0) + 1;
      this.mission('levels');
      this.mission('stars', stars);
    }
    if (pct >= 0.999) st.perfect++;
    let newBest = false;
    let dailyBonus = 0;
    let chestGain = 0;
    let streakBonus = 0;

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
      // Win streak: clears in a row pay up to +50% coins; a miss resets it.
      s.winStreak = passed ? (s.winStreak || 0) + 1 : 0;
      st.bestStreak = Math.max(st.bestStreak || 0, s.winStreak);
      if (s.winStreak >= 2) {
        streakBonus = Math.round(coins * 0.1 * Math.min(5, s.winStreak - 1));
        coins += streakBonus;
      }
      if (passed) {
        st.levelsCleared++;
        chestGain = Math.max(0, stars - (s.stars[n] || 0));
        this.addChestStars(chestGain);
        s.stars[n] = Math.max(s.stars[n] || 0, stars);
        // Clearing a stage further ahead (all stages bought) counts once the player gets there.
        if (n === s.level) do s.level++; while (s.stars[s.level] > 0);
      }
      if (finalScore > (s.best[n] || 0)) {
        s.best[n] = finalScore;
        newBest = passed;
      }
    }
    s.coins += coins;
    st.coinsEarned += coins;
    const career = this.careerUpdate(this.knocked);
    const unlockedAch = this.checkAchievements();
    writeSave(s);

    if (passed) this.audio.win(0); else this.audio.lose(); // the stars bring their own notes (ui.tallyUp)
    this.ui?.showResult({
      passed, stars, pct, score: this.score, shotBonus, shotsLeft: this.shotsLeft, finalScore, coins, newBest, bestCombo: this.bestCombo,
      level: this.levelNum, daily: this.daily, boss: L.boss, dailyBonus, achievements: unlockedAch, chestGain, coreBonus: this.coreBonus, career, streak: s.winStreak || 0, streakBonus, lostStreak,
    });
  }

  // ---------------------------------------------------------------- star chests

  addChestStars(n) {
    const c = this.save.chest;
    c.stars += n;
    while (c.stars >= CHEST_STARS) { c.stars -= CHEST_STARS; c.ready++; }
  }

  openChest() {
    const s = this.save, c = s.chest;
    if (c.ready <= 0) return null;
    c.ready--;
    c.opened++;
    const lvl = Math.max(1, s.level);
    let coins = Math.round((300 + lvl * 30) * (0.8 + Math.random() * 0.5) / 10) * 10;
    const jackpot = Math.random() < 0.15;
    if (jackpot) coins *= 3;
    // Sometimes a weapon the player could already buy comes free.
    let unlock = null;
    const avail = PROJECTILES.filter(p => !hasWeapon(s, p.id) && (p.unlockLevel || 0) <= lvl);
    if (avail.length && Math.random() < 0.2) {
      unlock = avail[Math.floor(Math.random() * avail.length)];
      s.unlocked[unlock.id] = true;
      equip(s, unlock.id);
      this.loadoutChanged();
    }
    s.coins += coins;
    s.stats.coinsEarned += coins;
    this.audio.coin();
    const ach = this.checkAchievements();
    for (const a of ach) this.ui?.toast(`🏆 <b>${a.name}</b> unlocked! +${a.reward}🪙`, 'good');
    writeSave(s);
    return { coins, jackpot, unlock };
  }

  finishRampage() {
    const s = this.save;
    const st = s.stats;
    const coins = coinsFor(this.score / 5, s.level, s.upgrades.coins) + this.goldHit * MATERIALS.gold.coins;
    st.blocks += this.knockedTotal + this.knocked;
    st.tnt += this.tntHit;
    st.gold += this.goldHit;
    st.glass += this.glassHit;
    st.maxCombo = Math.max(st.maxCombo, this.bestCombo);
    this.mission('wave', this.wave);
    const newBest = this.score > s.rampage.best;
    s.rampage.best = Math.max(s.rampage.best, this.score);
    s.rampage.bestWave = Math.max(s.rampage.bestWave, this.wave);
    s.coins += coins;
    st.coinsEarned += coins;
    const career = this.careerUpdate(this.knockedTotal + this.knocked);
    const ach = this.checkAchievements();
    writeSave(s);
    this.audio.win(1);
    this.ui?.showResult({
      rampage: true, passed: true, stars: 0, pct: 0, score: this.score, shotBonus: 0, finalScore: this.score, coins, newBest,
      bestCombo: this.bestCombo, wave: this.wave, achievements: ach, career,
    });
  }

  finishOneShot(pct) {
    const L = this.levelData;
    if (pct >= L.target) {
      const bonus = 300 * this.round + (pct >= L.stars[2] ? 500 : pct >= L.stars[1] ? 200 : 0);
      this.score += bonus;
      this.ui?.banner(`ROUND ${this.round} CLEARED! +${bonus.toLocaleString()}`);
      this.audio.win(pct >= L.stars[1] ? 2 : 1);
      this.state = 'roundclear';
      const next = this.round + 1;
      this.mission('streak', this.round);
      setTimeout(() => { if (this.state === 'roundclear') this.startLevel(0, { oneshot: true, round: next, keep: true }); }, 1600);
      return;
    }
    const s = this.save;
    const st = s.stats;
    const streak = this.round - 1;
    const coins = coinsFor(40 * streak + this.score / 10, s.level, s.upgrades.coins) + this.goldHit * MATERIALS.gold.coins;
    st.blocks += this.knockedTotal + this.knocked;
    st.tnt += this.tntHit;
    st.gold += this.goldHit;
    st.glass += this.glassHit;
    st.maxCombo = Math.max(st.maxCombo, this.bestCombo);
    s.oneshotMode = s.oneshotMode || { best: 0, bestScore: 0 };
    const newBest = streak > s.oneshotMode.best;
    s.oneshotMode.best = Math.max(s.oneshotMode.best, streak);
    s.oneshotMode.bestScore = Math.max(s.oneshotMode.bestScore, this.score);
    s.coins += coins;
    st.coinsEarned += coins;
    const career = this.careerUpdate(this.knockedTotal + this.knocked);
    const ach = this.checkAchievements();
    writeSave(s);
    this.audio.lose();
    this.ui?.showResult({
      oneshot: true, passed: false, stars: 0, pct, target: L.target, score: this.score, shotBonus: 0, finalScore: this.score, coins, newBest,
      bestCombo: this.bestCombo, streak, achievements: ach, career,
    });
  }

  // Blocks just added to stats.blocks count as career XP; pays coins once per new level.
  careerUpdate(gained) {
    const s = this.save;
    const before = careerOf(s.stats.blocks - gained);
    const now = careerOf(s.stats.blocks);
    s.career = s.career || { lvl: before.lvl };
    let coins = 0;
    for (let n = s.career.lvl + 1; n <= now.lvl; n++) coins += careerReward(n);
    const up = now.lvl > s.career.lvl;
    s.career.lvl = Math.max(s.career.lvl, now.lvl);
    s.coins += coins;
    s.stats.coinsEarned += coins;
    return { gained, before, now, up, coins };
  }

  gauntletTwist() {
    return GAUNTLET_TWISTS[Math.floor(mulberry32(hashString('twist-' + weekKey()))() * GAUNTLET_TWISTS.length)];
  }

  // Gauntlet round over: clear it to carry the leftover shots (+2) into the next of five levels.
  finishGauntlet(pct) {
    const L = this.levelData;
    const s = this.save;
    const passed = pct >= L.target;
    if (passed) {
      this.mission('gauntlet', this.round);
      const bonus = 1000 * this.round + (pct >= L.stars[2] ? 1500 : pct >= L.stars[1] ? 500 : 0);
      this.score += bonus;
      this.gauntletShots = this.shotsLeft + GAUNTLET_REFILL;
    }
    if (passed && this.round < GAUNTLET_ROUNDS) {
      this.ui?.banner(`LEVEL ${this.round} OF ${GAUNTLET_ROUNDS} CLEARED! +${GAUNTLET_REFILL} SHOTS`);
      this.audio.win(2);
      this.state = 'roundclear';
      const next = this.round + 1;
      setTimeout(() => { if (this.state === 'roundclear') this.startLevel(0, { gauntlet: true, round: next, keep: true }); }, 1800);
      return;
    }
    const st = s.stats;
    const rounds = this.round - (passed ? 0 : 1);
    const won = passed;
    const week = weekKey();
    const G = s.gauntlet = s.gauntlet || { week: '', best: 0, bestRounds: 0, cleared: false };
    if (G.week !== week) Object.assign(G, { week, best: 0, bestRounds: 0, cleared: false });
    const newBest = this.score > G.best;
    G.best = Math.max(G.best, this.score);
    G.bestRounds = Math.max(G.bestRounds, rounds);
    let coins = coinsFor(this.score / 8, s.level, s.upgrades.coins) + this.goldHit * MATERIALS.gold.coins;
    // First full clear of the week pays a star chest on top.
    const chest = won && !G.cleared;
    if (won) G.cleared = true;
    if (chest) { s.chest.ready++; coins += 1500; }
    st.blocks += this.knockedTotal + this.knocked;
    st.tnt += this.tntHit;
    st.gold += this.goldHit;
    st.glass += this.glassHit;
    st.maxCombo = Math.max(st.maxCombo, this.bestCombo);
    if (won) st.gauntlets = (st.gauntlets || 0) + 1;
    s.coins += coins;
    st.coinsEarned += coins;
    const career = this.careerUpdate(this.knockedTotal + this.knocked);
    const ach = this.checkAchievements();
    writeSave(s);
    if (won) this.audio.win(3); else this.audio.lose();
    this.ui?.showResult({
      gauntlet: true, passed: won, stars: 0, pct, target: L.target, score: this.score, shotBonus: 0, finalScore: this.score, coins, newBest,
      bestCombo: this.bestCombo, rounds, chest, achievements: ach, career,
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

  buyTrail(id) {
    const t = TRAILS.find(x => x.id === id);
    const s = this.save;
    s.trails = s.trails || { none: true };
    if (!t) return false;
    if (!s.trails[id]) {
      if (s.coins < t.cost) return false;
      s.coins -= t.cost;
      s.trails[id] = true;
    }
    s.trail = id;
    writeSave(s);
    return true;
  }

  buyProjectile(id) {
    const p = PROJECTILES.find(x => x.id === id);
    if (hasWeapon(this.save, id) || this.save.level < p.unlockLevel || this.save.coins < p.cost) return false;
    this.save.coins -= p.cost;
    this.save.unlocked[id] = true;
    equip(this.save, id);
    this.loadoutChanged();
    this.checkAchievements();
    writeSave(this.save);
    this.audio.coin();
    return true;
  }

  // ---------------------------------------------------------------- main loop

  // On wide screens the menu sits on the left, so shift the view to show the fortress on the right.
  applyMenuOffset(w = window.innerWidth, h = window.innerHeight) {
    if (this.state === 'menu' && w > 900 && w > h) this.camera.setViewOffset(w, h, -w * 0.17, 0, w, h);
    else if (this.camera.view?.enabled) this.camera.clearViewOffset();
  }

  showMenuScene() {
    if (!this.world || this.state === 'playing' || this.state === 'paused') {
      // Brand-new players get a showpiece castle at golden hour rather than their tiny first level.
      if (this.save.level < 4) this.startLevel(0, { preview: true, sandbox: 'castle', themeIdx: 1 });
      else this.startLevel(Math.max(1, this.save.level), { preview: true });
    }
    this.state = 'menu';
    this.applyMenuOffset();
    this.camera.updateProjectionMatrix();
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.5;
  }

  // Shaders depend on where they draw to, so point the renderer at the composer's buffer first.
  // Compiling for the screen instead would build a second set that nothing ever uses.
  // `visibleOnly` skips whatever is hidden; three.js would otherwise build shaders for that too.
  compileFor(object, visibleOnly = false) {
    const r = this.renderer, prev = r.getRenderTarget(), found = [];
    object[visibleOnly ? 'traverseVisible' : 'traverse'](o => { found.push(o); });
    // The scene's lights are counted already: listing none here keeps them from counting twice.
    const list = { traverse: f => found.forEach(f), traverseVisible() {} };
    r.setRenderTarget(this.composer.renderTarget1);
    try { return r.compileAsync(list, this.camera, this.scene); } finally { r.setRenderTarget(prev); }
  }

  // Things the menu can do without for a moment. Each needs a big shader of its own, and on the
  // very first launch a phone spends seconds building those, so they appear once the menu is up.
  hideExtras() {
    const { birds, balloons, fx } = this;
    const groups = [[birds.mat], [balloons.envMat, balloons.basketMat, balloons.giftMat, balloons.ribbonMat, balloons.ropeMat], [this.rockMat], [fx.mesh.material]]
      .map(mats => ({ mats: new Set(mats), hidden: [] }));
    this.scene.traverse(o => {
      if (!o.material || !o.visible) return;
      const g = groups.find(g => g.mats.has(o.material));
      if (g) { o.visible = false; g.hidden.push(o); }
    });
    this.cannon.barrel.visible = false; // updateCannon shows it when a level starts
    this.extras = groups;
    // Levels wait for this: starting one now would freeze while these are built on the spot.
    this.settling = new Promise(r => { this.settled = () => { this.settling = null; r(); }; });
  }

  async showExtras() {
    // The cannon first: the player may press Play right away.
    const steps = [{ hidden: [this.cannon.barrel], keep: true }, ...(this.extras ?? [])];
    this.extras = null;
    try {
      for (const { hidden, keep } of steps) {
        try { for (const o of hidden) await this.compileFor(o); } catch (e) { /* it compiles on first use instead */ }
        if (!keep) for (const o of hidden) o.visible = true;
        await new Promise(r => setTimeout(r, 60));
      }
    } finally {
      for (const { hidden, keep } of steps) if (!keep) for (const o of hidden) o.visible = true;
      this.settled?.();
    }
  }

  // Once the menu is up, quietly build the shaders for blocks, shards and weapons that aren't in
  // view yet, one at a time, so they don't cause a hitch the first time they appear.
  async prewarm() {
    await this.showExtras();
    const geo = new THREE.BoxGeometry(), n = geo.attributes.position.count;
    const batch = (mat, tinted) => {
      const bm = new THREE.BatchedMesh(1, n, geo.index.count, mat);
      bm.addInstance(bm.addGeometry(geo));
      if (tinted) bm.setColorAt(0, new THREE.Color());
      return bm;
    };
    const jobs = [
      ...Object.values(this.blockMats).map(m => () => batch(m, true)),
      ...Object.values(this.projModels).map(m => () => m),
      () => new THREE.Mesh(geo, this.scorchMaterial()),
    ];
    // Drawing something once, far below the clouds, makes the phone finish preparing it: the
    // graphics chip leaves part of that work until the first real draw.
    const drawOnce = async o => {
      try { await this.compileFor(o); } catch (e) { /* it compiles on first use instead */ }
      const meshes = [];
      o.traverse(m => { if (m.isMesh) meshes.push([m, m.frustumCulled]); m.frustumCulled = false; if (m.isBatchedMesh) m.perObjectFrustumCulled = false; });
      o.position.y -= 5000;
      this.scene.add(o);
      await new Promise(r => setTimeout(r, 60));
      this.scene.remove(o);
      o.position.y += 5000;
      for (const [m, culled] of meshes) m.frustumCulled = culled;
    };
    for (const job of jobs) {
      const o = job();
      await drawOnce(o);
      if (o.isBatchedMesh) o.dispose();
    }
    // The shard pools are a few megabytes each: allocate and upload them now, not in a fireball.
    const shard = geo.toNonIndexed();
    shard.setAttribute('color', new THREE.BufferAttribute(new Float32Array(shard.attributes.position.count * 3).fill(1), 3));
    for (const mat of Object.keys(this.fragMats)) {
      if (this.fragBatches[mat]) continue;
      const probe = new THREE.BatchedMesh(1, shard.attributes.position.count, 0, this.fragMats[mat]);
      probe.addInstance(probe.addGeometry(shard));
      try { await this.compileFor(probe); } catch (e) { /* it compiles on first use instead */ }
      probe.dispose();
      if (this.fragBatches[mat]) continue; // a level broke something meanwhile
      const slot = this.allocShard(mat, shard), { bm, free } = this.fragBatches[mat];
      bm.setMatrixAt(slot, _m.makeTranslation(0, -5000, 0));
      bm.perObjectFrustumCulled = false;
      await new Promise(r => setTimeout(r, 60));
      bm.perObjectFrustumCulled = true;
      if (!free.includes(slot)) { bm.setVisibleAt(slot, false); free.push(slot); } // unless a new level already took it back
    }
    // Smoke, fire and debris likewise.
    const deep = new THREE.Vector3(0, -50, 0);
    for (const layer of ['smoke', 'fire']) this.particles.emit(layer, { x: 0, y: -5000, z: 0, size: 0.01, life: 0.3 });
    this.fx.debris(deep, 0xffffff, 1, 0, 0.001);
    shard.dispose();
    geo.dispose();
  }

  // Compile the scene's shaders in the background while the loading screen is still up, so the
  // first frames don't stall. Drawing waits for unfinished shaders anyway, and freezes the loading
  // screen while it does, so the time limit is only there in case the browser never reports back.
  async warmup() {
    const t0 = performance.now();
    this.hideExtras();
    try {
      const jobs = [this.compileFor(this.scene, true), this.phonePost?.compile()];
      await Promise.race([Promise.all(jobs), new Promise(r => setTimeout(r, 12000))]);
    } catch (e) { /* compiling on first draw is fine too */ }
    // One full frame uploads textures and builds the shadow, AO and post shaders too.
    await new Promise(r => setTimeout(r, 0));
    try { this.draw(0); } catch (e) { /* the loop will try again */ }
    if (this.bootTimes) this.bootTimes.warmup = Math.round(performance.now() - t0);
  }

  frame() {
    // Half the frames are plenty while nothing happens, and keep a phone cooler.
    if (this.resting() && (this.skipFrame = !this.skipFrame)) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    this.audio.frame();
    const baseScale = this.mode === 'sandbox' && this.sandboxSlow ? 0.25 : this.levelData?.modifier === 'bullet' ? 0.5 : 1;
    if (this.slowmoT > 0) {
      this.slowmoT -= dt;
      if (this.slowmoT <= 0) this.timeScale = baseScale;
    } else if (this.timeScale < baseScale) {
      this.timeScale = Math.min(baseScale, this.timeScale + dt * 2);
    } else {
      this.timeScale = baseScale;
    }
    const sdt = this.photo ? 0 : dt * this.timeScale;

    if (this.world && this.state !== 'paused') {
      if (this.state === 'playing') this.time += sdt;
      this.accum += sdt;
      let steps = 0;
      // When a phone can't keep up, a moment of slow motion beats piling on more physics per frame.
      const maxSteps = this.isTouch ? 2 : 4;
      while (this.accum >= STEP && steps < maxSteps) {
        this.physicsStep();
        this.accum -= STEP;
        steps++;
      }
      if (steps === maxSteps) this.accum = Math.min(this.accum, STEP * 0.99);
      this.syncVisuals(sdt);
      if (this.frenzyT > 0) {
        this.frenzyT -= dt;
        if (this.comboT > 0) this.comboT = Math.max(this.comboT, 0.5);
      }
      if (this.comboT > 0) {
        this.comboT -= sdt;
        if (this.comboT <= 0) {
          this.combo = 0;
          this.ui?.updateHUD(this);
        }
      }
      this.checkEnd(sdt);
    }

    if (this.intro) {
      const I = this.intro;
      I.t += dt;
      const k = Math.min(1, I.t / I.dur);
      const e = 1 - Math.pow(1 - k, 3);
      this.camera.position.lerpVectors(I.from, I.to, e);
      this.camera.lookAt(this.controls.target);
      if (k >= 1) {
        this.intro = null;
        this.controls.enabled = true;
      }
    }
    this.fx.update(sdt);
    if (this.world && this.state !== 'paused' && this.burning?.length) this.updateFire(sdt);
    this.updateFireLight(dt);
    if (this.core) this.updateCore(dt);
    if (this.wind) this.ui?.updateWind(this);
    this.birds.update(sdt, this.clock.elapsedTime);
    tickWater(this.clock.elapsedTime);
    this.balloons.update(sdt, this.clock.elapsedTime);
    if (this.balloons.list.length) {
      for (const p of this.projectiles) {
        if (!p.alive) continue;
        for (const b of this.balloons.hits(p.mesh.position, p.r)) this.popBalloon(b);
      }
    }
    this.particles.setLighting(this.env.sunDir, this.camera);
    this.particles.update(sdt);
    this.env.update(dt, this.particles, this.camera);
    if (this.chase) this.updateChase(dt);
    else if (!this.intro) this.controls.update();
    this.updateAimPreview();
    this.updateGhost();
    if (this.photo) this.updateDof();
    if (this.state === 'playing' && !this.hasHover && !this.intro && !this.chase && Math.random() < 0.2) this.computeAim();
    this.updateCannon(dt);
    this.save.stats.playTime += dt;

    const cam = this.camera;
    const saved = cam.position.clone();
    if (this.shake > 0 && this.save.settings.shake) {
      const s = this.shake * this.shake;
      cam.position.x += (Math.random() - 0.5) * s * 1.2;
      cam.position.y += (Math.random() - 0.5) * s * 1.2;
      cam.position.z += (Math.random() - 0.5) * s * 1.2;
    }
    this.shake = Math.max(0, this.shake - dt * 1.8);
    if (this.lens) {
      this.lens.uniforms.time.value = (this.lens.uniforms.time.value + dt * 7.3) % 100;
      this.updateShockwave(sdt);
    }
    this.updateShadows();
    this.autoQuality(dt); // before drawing: a new resolution clears the picture
    this.draw(dt);
    this.captureMoment();
    cam.position.copy(saved);

    if (this.hudDirty) { this.hudDirty = false; if (this.levelData) this.ui?.updateHUD(this); } // once a frame, however many blocks broke
    this.ui?.tick(dt);
  }

  // On a phone: a paused level, or the player looking and thinking. Only clouds, water, birds,
  // flames and smoke move then. Any touch, shot, falling block or camera move brings back the full rate.
  resting() {
    if (!this.isTouch) return false;
    if (this.state === 'paused') return true;
    if (this.falling || this.intro || this.chase || this.photo || this.shake > 0 || this.slowmoT > 0 || this.comboT > 0) return false;
    if (this.singularities.length || this.airstrike.bomber || this.airstrike.drops.length) return false;
    return performance.now() - this.lastTouch > 700;
  }

  autoQuality(dt) {
    if (this.save.settings.quality !== 'auto' || this.lowQuality) return;
    if (this.resting()) return; // slow on purpose
    if (this.state !== 'playing') { this.fpsSamples.length = 0; return; } // no visible changes behind an open screen
    this.fpsSamples.push(dt);
    if (this.fpsSamples.length < 150) return;
    const sorted = this.fpsSamples.slice().sort((a, b) => a - b);
    const median = sorted[sorted.length >> 1];
    this.fpsSamples.length = 0;
    if (median <= 1 / 40) return;
    // Step down gradually: ambient occlusion, then resolution, then the low preset.
    this.qualityStep = (this.qualityStep || 0) + 1;
    if (this.qualityStep === 1 && this.gtao.enabled) {
      this.gtao.enabled = false;
    } else if (this.qualityStep <= 2 && this.renderer.getPixelRatio() > 1.25) {
      this.renderer.setPixelRatio(1.25);
      this.composer.setPixelRatio(1.25);
      this.resize();
    } else if (this.isTouch && this.qualityStep <= 3 && this.renderer.getPixelRatio() > 1) {
      this.renderer.setPixelRatio(1);
      this.composer.setPixelRatio(1);
      this.resize();
    } else {
      this.setQuality(true);
    }
  }
}



