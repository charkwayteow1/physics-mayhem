// The rules and physics of a run, with no rendering: crane swing, drops, sway, balance, welds.
// Runs on a fixed step, so the same seed and the same taps always give the same tower.
//
// The tower is a bending column. Each loose floor adds a little of the total lean, the heavy side
// pulls it over, and it topples when the weight above any joint leaves the area where the two
// floors touch. That is the same rule a real stack follows, without the jitter of a tall pile of
// rigid bodies. Once it topples, collapse.js hands the floors to a full physics engine.
import { MATERIALS, UNIT, WIDTH } from './materials.js';
import { rng } from './rng.js';

export const STEP = 1 / 120;
export const MAX_HEARTS = 3;
const GRAVITY = 24;
const GAP = 1.55; // clear air between the hanging floor and the tower
const CABLE = 5.2;
const PERFECT = 0.07; // of the floor's width
const EDGE = 0.46;
const FLEX_FLOORS = 14; // floors further down have set hard
const RESCUE_COINS = 10;
const SETTLE = 0.2; // share of its offset each floor gives back
export const LEANING = 0.2; // of half a floor: how far over the weight sits before a counterweight helps
const TAU = Math.PI * 2;
// Storms and earthquakes: seconds of warning, seconds they last, and coins for a tower that stands through one.
export const HAZARDS = { storm: { warn: 2.6, time: 13, pay: 40 }, quake: { warn: 2.2, time: 7, pay: 40 } };
const STORM_TOP = 150; // metres: weather stays below this, earthquakes do not

export const DEFAULTS = {
  seed: 1,
  loadout: ['concrete'],
  gifts: true, // gold deliveries
  hearts: MAX_HEARTS,
  braces: 1,
  braceTime: 3,
  weldAt: 5, // Perfects in a row that weld the tower
  width: 1, // scale of every floor
  swing: 1, // speed of the crane
  reach: 1, // width of the swing
  wind: null, // null: arrives with height. 0..1: fixed
  rock: 0, // radians: the ground rocks like a boat
  slide: 0, // world units: the ground moves from side to side
  lean: 0, // starting floors placed off to one side
  start: 0, // floors already standing
  hazards: null, // floors to build before the first storm or earthquake; null: none
  hazard: null, // which one comes first; null: chance decides
  script: [], // the first deliveries, in order
  safe: 0, // floors that have to stand before the tower can topple
  endless: true,
  tempo: 8, // set levels: crane speed as if the tower had this many floors
  zen: false,
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Sim {
  constructor(options = {}) {
    this.o = { ...DEFAULTS, ...options };
    this.random = rng(this.o.seed);
    this.fate = rng(this.o.seed + 77); // storms and earthquakes, apart from the deliveries
    this.hazard = null; // { kind, t: seconds since it struck, negative while it is only a warning }
    this.nextHazard = this.o.hazards === null ? Infinity : this.o.start + this.o.hazards;
    this.hazardsPassed = { storm: 0, quake: 0 };
    this.w = WIDTH * this.o.width;
    this.time = 0;
    this.blocks = [];
    this.weld = -1; // index of the highest floor that no longer moves
    this.theta = 0; // lean at the top, radians
    this.omega = 0;
    this.margin = 1; // 1 balanced, 0 about to topple
    this.tilting = 0;
    this.close = false; // it nearly fell, and is not safe yet
    this.rescues = 0;
    this.hearts = this.o.hearts;
    this.braces = this.o.braces;
    this.brace = 0;
    this.metres = 0;
    this.coins = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.perfects = 0;
    this.misses = 0;
    this.welds = 0;
    this.golds = 0;
    this.drops = 0;
    this.calm = 0;
    this.sinceGift = 0;
    this.delivered = 0;
    this.gust = 0;
    this.hookX = 0; // the crane follows the tower if it wanders
    this.over = false;
    this.events = [];
    for (let i = 0; i < this.o.start; i++) this.addBlock('concrete', i ? this.o.lean : 0);
    this.solve();
    this.nextBlock();
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }

  // --- crane

  pickMaterial() {
    if (this.delivered < this.o.script.length) return this.o.script[this.delivered++];
    const r = this.random();
    this.sinceGift++;
    if (this.o.gifts && this.blocks.length > 5 && this.sinceGift > 7 && r < 0.12) { this.sinceGift = 0; return 'gold'; }
    const set = this.o.loadout;
    return set[Math.floor(this.random() * set.length)];
  }

  nextBlock() {
    const mat = this.pickMaterial();
    const side = this.random() < 0.5 ? -1 : 1;
    this.hookGoal = this.topX;
    this.block = { mat, h: MATERIALS[mat].h * UNIT, state: 'arriving', t: 0, side, phase: side * Math.PI / 2, x: 0, y: 0, a: 0 };
    this.placeHanging();
  }

  get period() {
    const n = this.o.endless ? this.blocks.length : this.o.tempo;
    return (1.95 + 1.35 * Math.exp(-n / 26)) / this.o.swing;
  }

  get reach() {
    const n = this.o.endless ? this.blocks.length : this.o.tempo;
    return (2.35 - 0.45 * Math.exp(-n / 18)) * this.o.reach;
  }

  // The hook is fixed over the tower's foundation; the floor hangs under it like a pendulum.
  placeHanging() {
    const b = this.block, enter = b.state === 'arriving' ? 1 - Math.min(1, b.t / 0.42) : 0;
    const swing = Math.sin(b.phase) * this.reach + this.gust * 0.6;
    const s = clamp(swing / CABLE, -0.8, 0.8);
    this.hookY = this.topY + GAP + b.h + CABLE;
    b.x = this.hookX + swing + b.side * enter * enter * 5;
    b.y = this.hookY - Math.cos(Math.asin(s)) * CABLE - b.h; // bottom of the floor
    b.a = Math.asin(s) * 0.55;
  }

  // Returns true if this tap released the floor. Taps at any other time do nothing.
  drop() {
    if (this.over || this.block?.state !== 'hanging') return false;
    const b = this.block;
    b.state = 'falling';
    b.v = 0;
    b.a0 = b.a;
    b.t = 0;
    this.drops++;
    this.emit('release', { mat: b.mat });
    return true;
  }

  useBrace() {
    if (this.over || this.braces < 1 || this.brace > 0 || !this.blocks.length) return false;
    this.braces--;
    this.brace = this.o.braceTime;
    this.emit('brace');
    return true;
  }

  // --- tower

  addBlock(mat, off) {
    const m = MATERIALS[mat];
    const b = { mat, h: m.h * UNIT, metres: m.h, m: m.m, off, x: 0, y: 0, a: 0, i: this.blocks.length };
    this.blocks.push(b);
    this.metres += m.h;
    return b;
  }

  // Works out where every loose floor is, and how close the worst joint is to giving way.
  solve() {
    const { blocks, weld } = this, n = blocks.length;
    const root = this.root();
    let x = root.x, y = 0, a = root.a;
    const loose = n - 1 - weld;
    for (let i = Math.max(0, weld + 1 - 30); i < n; i++) {
      const b = blocks[i];
      if (i <= weld) {
        // Set floors keep their shape and move only with the ground.
        const c = Math.cos(root.a), s = Math.sin(root.a);
        b.x = root.x + b.rx * c - b.ry * s;
        b.y = b.rx * s + b.ry * c;
        b.a = b.ra + root.a;
      } else {
        if (i > 0) { const p = blocks[i - 1]; x = p.x - Math.sin(p.a) * p.h; y = p.y + Math.cos(p.a) * p.h; a = p.a; }
        b.a = (weld >= 0 ? blocks[weld].ra : 0) + root.a - this.theta * ((i - weld) / loose);
        b.x = x + b.off * Math.cos(a);
        b.y = y + b.off * Math.sin(a);
      }
    }
    const top = blocks[n - 1];
    this.topX = top ? top.x - Math.sin(top.a) * top.h : root.x;
    this.topY = top ? top.y + Math.cos(top.a) * top.h : 0;
    this.topA = top ? top.a : root.a;

    // From the top down: is the weight above each joint still over the area where the floors touch?
    let mass = 0, mx = 0, worst = 1, joint = n - 1, signed = 0;
    const half = this.w / 2;
    for (let i = n - 1; i > weld; i--) {
      const b = blocks[i];
      mass += b.m;
      mx += b.m * (b.x - Math.sin(b.a) * b.h / 2);
      const under = i > 0 ? blocks[i - 1] : null;
      const jx = under ? under.x - Math.sin(under.a) * under.h : root.x;
      const uh = under ? half : half * 1.35; // the foundation is wider than the tower
      const lo = Math.max(-uh, b.off - half), hi = Math.min(uh, b.off + half);
      const c = mx / mass - jx;
      const margin = Math.min(c - lo, hi - c) / half;
      if (margin < worst) { worst = margin; joint = i; }
      signed = c / half;
    }
    this.margin = worst;
    this.weakJoint = joint;
    this.pull = signed; // where the weight sits over the lowest loose joint, -1..1
  }

  root() {
    const t = this.time;
    return {
      x: (this.o.slide ? Math.sin(t * 0.8) * this.o.slide : 0) + this.tremor,
      a: this.o.rock ? Math.sin(t * 0.95) * this.o.rock : 0,
    };
  }

  // How far an earthquake has moved the ground right now, in world units.
  get tremor() { return Math.sin(this.time * 9.5) * 0.13 * this.force('quake'); }

  // Strength of a storm or an earthquake, 0..1: it builds up, holds, and dies away.
  force(kind) {
    const h = this.hazard;
    if (h?.kind !== kind || h.t < 0) return 0;
    return clamp(Math.min(h.t / 1.2, (HAZARDS[kind].time - h.t) / 1.5), 0, 1);
  }

  updateHazard(dt) {
    const h = this.hazard;
    if (!h) return;
    const { time, pay } = HAZARDS[h.kind], was = h.t;
    h.t += dt;
    if (was < 0 && h.t >= 0) this.emit('strike', { kind: h.kind });
    if (h.t < time) return;
    this.hazard = null;
    this.hazardsPassed[h.kind]++;
    this.coins += pay;
    this.nextHazard = this.blocks.length + 9 + Math.floor(this.fate() * 6);
    this.emit('passed', { kind: h.kind, coins: pay });
  }

  startHazard() {
    const first = !this.hazardsPassed.storm && !this.hazardsPassed.quake && this.o.hazard;
    const kind = first || (this.metres > STORM_TOP || this.fate() < 0.5 ? 'quake' : 'storm');
    this.hazard = { kind, t: -HAZARDS[kind].warn };
    this.emit('warning', { kind });
  }

  // Freeze floors up to index k in the shape they have now, relative to the ground.
  setHard(k) {
    const root = this.root(), c = Math.cos(root.a), s = Math.sin(root.a);
    for (let i = this.weld + 1; i <= k; i++) {
      const b = this.blocks[i], dx = b.x - root.x;
      b.rx = dx * c + b.y * s;
      b.ry = -dx * s + b.y * c;
      b.ra = b.a - root.a;
    }
    this.weld = Math.max(this.weld, k);
  }

  weldAll() {
    this.theta *= 0.25;
    this.omega = 0;
    this.solve();
    const from = this.weld + 1;
    this.setHard(this.blocks.length - 1);
    this.theta = 0;
    this.solve();
    this.welds++;
    this.emit('weld', { from, to: this.weld });
  }

  windLevel() {
    if (this.o.wind !== null) return this.o.wind;
    return clamp((this.metres - 60) / 140, 0, 1) * 0.8;
  }

  sway(dt) {
    const loose = this.blocks.length - 1 - this.weld;
    const wind = this.windLevel();
    // Gusts come and go rather than blow all the time, so there is always a calm moment to use.
    const g = Math.max(0, Math.sin(this.time * 0.42) * Math.sin(this.time * 0.97 + 1.3) - 0.12);
    const storm = this.force('storm'), blast = Math.sin(this.hazard ? this.hazard.t * 1.45 : 0);
    // In a storm the wind keeps coming from one side, then the other, with a lull in between.
    const blowing = storm ? Math.sign(blast) * Math.max(0, Math.abs(blast) - 0.25) * 1.1 * storm : g * wind * (Math.sin(this.time * 0.21) > 0 ? 1 : -1);
    if (blowing && !this.gust) this.emit('gust', { wind });
    this.gust = blowing;
    if (loose < 1) { this.theta = this.omega = 0; return; }
    if (this.brace > 0) {
      this.brace -= dt;
      this.theta *= Math.exp(-dt * 3.2);
      this.omega = 0;
      if (this.brace <= 0) { this.brace = 0; this.emit('braceEnd'); }
      return;
    }
    let stiff = 1;
    for (let i = this.weld + 1; i < this.blocks.length; i++) stiff *= MATERIALS[this.blocks[i].mat].stiff || 1;
    stiff = Math.max(0.45, stiff);
    const slender = Math.min(1.5, Math.sqrt(loose / 7));
    const rate = TAU / (1.15 + 0.11 * loose);
    const ease = this.calm > 0 ? 0.35 : 1;
    const rest = this.pull * 0.075 * slender * stiff;
    const breeze = Math.sin(this.time * rate * 0.97) * 0.011 * slender * ease * stiff * Math.min(1, this.blocks.length / 10);
    const shaking = Math.sin(this.time * rate) * 0.016 * this.force('quake');
    const push = (this.gust * 0.085 + shaking) * slender * stiff;
    this.omega += (rate * rate * (rest + breeze + push - this.theta) - 2 * 0.13 * rate * this.omega) * dt;
    this.theta = clamp(this.theta + this.omega * dt, -0.3, 0.3);
  }

  step(dt = STEP) {
    this.time += dt;
    if (this.over) return;
    this.updateHazard(dt);
    this.sway(dt);
    for (const b of this.sliding || []) {
      const move = Math.min(b.slide, dt * 0.7);
      b.slide -= move;
      b.off += b.dir * move;
    }
    this.sliding = this.sliding?.filter(b => b.slide > 0);
    this.solve();
    if (this.checkBalance(dt)) return;
    this.watchRescue();

    this.hookX += (this.hookGoal - this.hookX) * dt * 2.5;
    const b = this.block;
    if (!b) { if ((this.wait -= dt) <= 0) this.nextBlock(); return; }
    b.t += dt;
    if (b.state === 'falling') {
      b.v += GRAVITY * dt;
      b.y -= b.v * dt;
      b.a = b.a0 * Math.max(0, 1 - b.t / 0.22);
      const surface = this.blocks.length || Math.abs(b.x) < this.w ? this.topY : 0;
      if (b.y <= surface) this.land(b);
    } else {
      if (b.state === 'arriving' && b.t >= 0.42) b.state = 'hanging';
      b.phase += (TAU / this.period) * dt;
      this.placeHanging();
    }
  }

  // Pays for pulling a tower back from the edge. It has to stand safely again first.
  watchRescue() {
    if (this.o.zen) return;
    if (this.margin < 0.18) this.close = true;
    else if (this.close && this.margin > 0.45) {
      this.close = false;
      this.rescues++;
      this.coins += RESCUE_COINS;
      this.emit('rescue', { coins: RESCUE_COINS });
    }
  }

  checkBalance(dt) {
    if (this.o.zen || this.brace > 0 || this.blocks.length < this.o.safe || this.blocks.length <= this.weld + 1) { this.tilting = 0; return false; }
    // A joint has to stay past its edge for a moment, so a gust that passes can be survived.
    this.tilting = this.margin < 0 ? this.tilting + dt : Math.max(0, this.tilting - dt);
    if (this.tilting < 0.28) return false;
    this.collapse(this.weakJoint, Math.sign(this.pull) || 1, 'toppled');
    return true;
  }

  land(b) {
    const mat = MATERIALS[b.mat], first = !this.blocks.length;
    const dx = (b.x - this.topX) / Math.cos(this.topA);
    const off = Math.abs(dx) / this.w;
    this.block = null;
    this.wait = 0.3;
    if (!first && off > (this.o.zen ? 0.49 : mat.limit || EDGE)) return this.miss(b, dx, mat);

    const perfect = off <= PERFECT * (mat.zone || 1);
    // Friction in the first instant pulls a near-perfect floor flush.
    const placed = this.addBlock(b.mat, perfect ? 0 : dx);
    let coins = 1, heart = false, welded = false, steady = false;
    if (perfect) {
      this.combo++;
      this.perfects++;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      coins += (2 + Math.min(10, this.combo)) * (mat.perfectCoins || 1);
      if (b.mat === 'gold') { coins += 25; this.golds++; }
      this.theta *= 0.82;
      this.omega *= 0.6;
      if (mat.heals && this.hearts < MAX_HEARTS) { this.hearts++; heart = true; }
      welded = this.combo % this.o.weldAt === 0;
    } else {
      steady = !first && Math.abs(this.pull) > LEANING && dx * this.pull < 0 && off < 0.36;
      if (steady) this.steady(); else this.combo = 0;
      this.omega += (dx / this.w) * mat.m * (steady ? 0.12 : 0.34);
      if (mat.slides) {
        placed.dir = Math.sign(dx) || 1;
        placed.slide = Math.min(0.4, Math.max(0, this.w * 0.4 - Math.abs(dx)));
        (this.sliding ||= []).push(placed);
      }
    }
    if (mat.calm) { this.theta *= 0.1; this.omega = 0; this.calm = 5; } else if (this.calm > 0) this.calm--;
    if (this.hazard?.t >= 0) coins *= 2;
    this.coins += coins;
    this.solve();
    const grade = perfect ? 'perfect' : steady ? 'steady' : off < 0.2 ? 'good' : 'loose';
    this.emit('land', { grade, dx, off, block: placed, coins, heart, combo: this.combo, speed: b.v });
    if (!this.hazard && this.blocks.length >= this.nextHazard) this.startHazard();
    if (welded) this.weldAll();
    else if (this.blocks.length - 1 - this.weld > FLEX_FLOORS) this.setHard(this.blocks.length - 1 - FLEX_FLOORS);
  }

  // A floor dropped on the high side works as a counterweight: the loose floors settle back towards
  // the middle, and a row of Perfects isn't lost.
  steady() {
    this.theta *= 0.7;
    this.omega *= 0.4;
    this.coins += 2;
    this.sliding ||= [];
    for (let i = Math.max(1, this.weld + 1); i < this.blocks.length - 1; i++) {
      const b = this.blocks[i];
      if (b.slide > 0 || b.off * this.pull <= 0) continue;
      b.dir = -Math.sign(b.off);
      b.slide = Math.abs(b.off) * SETTLE;
      this.sliding.push(b);
    }
  }

  miss(b, dx, mat) {
    this.misses++;
    this.combo = 0;
    this.wait = 0.75;
    const touches = Math.abs(dx) < this.w;
    if (touches) this.omega += Math.sign(dx) * 0.05;
    if (!this.o.zen) this.hearts--;
    this.emit('miss', { block: b, dx, shatters: b.mat === 'glass' && touches, touches, hearts: this.hearts });
    if (this.hearts <= 0) this.collapse(Math.max(this.weld + 1, this.blocks.length - 6), Math.sign(dx) || 1, 'hearts');
  }

  collapse(joint, dir, why) {
    // A tower that is welded to the top still has to come down, so it breaks a few floors below.
    const from = clamp(Math.min(joint, this.blocks.length - 3), 0, Math.max(0, this.blocks.length - 1));
    this.over = true;
    this.block = null;
    this.emit('collapse', { from, dir, why });
  }

  // Second chance: every floor goes back up, straight and welded.
  revive() {
    this.over = false;
    this.hearts = Math.max(2, this.hearts);
    this.tilting = 0;
    this.close = false;
    this.hazard = null;
    this.nextHazard = this.o.hazards === null ? Infinity : this.blocks.length + 8;
    this.combo = 0;
    this.theta = this.omega = 0;
    this.sliding = [];
    this.solve();
    this.weldAll();
    this.welds--;
    this.wait = 0.6;
    this.block = null;
  }

  finish() { this.over = true; this.block = null; }
}
