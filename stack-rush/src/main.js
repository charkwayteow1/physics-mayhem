import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import { LEANING, Sim, STEP } from './sim.js';
import { View, loadTextures } from './view.js';
import { loadPhysics } from './collapse.js';
import { UI, metal } from './ui.js';
import { Audio } from './audio.js';
import { CRANES } from './crane.js';
import { CHALLENGES } from './challenges.js';
import { LANDMARKS, landmarkPay } from './data.js';
import { MATERIALS, OWNABLE } from './materials.js';
import { BANDS, bandAt } from './sky.js';
import * as save from './save.js';
import * as prog from './progress.js';
import { ownedFloors, perks } from './perks.js';
import { PRODUCTS } from './store.js';
import { initNative, isNative, native, vibrate } from './platform.js';
import { calm, confetti, num } from './juice.js';
import { icon, loadArt } from './icons.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
// What the game shouts as a row of Perfects grows: [from, words, style].
const PRAISE = [[8, 'Legendary', 'hot max'], [5, 'Unstoppable', 'hot'], [3, 'On fire', 'hot'], [1, 'Perfect', '']];
const HAZARD_WORDS = { storm: ['Storm coming', 'You beat the storm'], quake: ['Earthquake', 'Still standing'] };
const SAVED_PAY = 25;
const BAND_LINES = ['', 'Above the clouds', 'Into the sunset', 'Northern lights', 'You are in orbit'];

class Game {
  constructor(view, backup) {
    this.view = view;
    this.save = save.load(backup);
    this.audio = new Audio(this.save.settings);
    this.ui = new UI(this);
    this.state = 'menu';
    this.acc = 0;
    this.jobs = []; // short timed effects during a run: { at, fn }
    view.onHit = (it, speed) => this.onHit(it, speed);
    this.applySettings();
    this.view.crane.setStyle(this.save.crane);

    const canvas = view.renderer.domElement;
    canvas.addEventListener('pointerdown', e => { e.preventDefault(); this.audio.unlock(); this.press(); });
    addEventListener('pointerdown', () => this.audio.unlock(), true);
    addEventListener('keydown', e => {
      if (e.repeat) return;
      this.audio.unlock();
      if ((e.code === 'Space' || e.code === 'ArrowDown') && this.state === 'play') { e.preventDefault(); this.press(); }
      else if (e.code === 'KeyB') this.brace();
      else if (e.code === 'Escape') { if (this.state === 'play') this.pause(); else if (this.state === 'paused') this.resume(); else if (this.ui.stack.length) this.ui.back(); }
    });
    addEventListener('resize', () => view.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { save.flush(); if (this.state === 'play') this.pause(); this.audio.silence(true); }
      else { this.audio.silence(false); this.newDay(); this.showOwed(); if (this.state === 'menu' && !this.ui.stack.length) this.ui.home(); }
    });
    addEventListener('pagehide', () => save.flush());
    addEventListener('contextmenu', e => e.preventDefault());

    if (native) {
      native.silence = on => this.audio.silence(on);
      native.store.onChange = () => { if (['shop', 'challenges'].includes(this.ui.stack.at(-1)?.[0])) this.ui.redraw(); };
    }
    this.newDay();
    this.toMenu();
  }

  day() { return prog.today(); }
  store() { save.store(this.save); }
  haptic(ms) { if (this.save.settings.haptics) vibrate(ms); }
  applySettings() { this.audio.apply(); this.view.still = !this.save.settings.shake || calm(); }

  newDay() {
    this.owed = prog.newDay(this.save, this.day());
    this.store();
  }
  showOwed() {
    if (this.owed) this.ui.reward({ title: 'Missions paid', line: 'You finished these last time.', coins: this.owed, art: icon('gift'), open: icon('coins') });
    this.owed = 0;
  }

  // --- menu: the crane builds a tower by itself behind it

  toMenu() {
    this.state = 'menu';
    this.result = null;
    this.sim = new Sim({ seed: (Math.random() * 1e9) | 0, loadout: OWNABLE, zen: true, wind: 0, start: 3 });
    this.view.reset('city');
    this.view.snap = true;
    this.ui.home();
  }
  menu() { this.leave(() => this.toMenu()); }
  leaveResults() { this.state = 'menu'; this.result = null; this.view.debris.clear(); this.toMenuQuietly(); }
  toMenuQuietly() { this.sim = new Sim({ seed: 5, loadout: OWNABLE, zen: true, wind: 0, start: 3 }); this.view.reset('city'); this.view.snap = true; }
  closePanels() { if (this.state === 'results') this.showResults(); else this.ui.home(); }

  // Full-screen ads only ever come between runs.
  async leave(next) {
    if (this.leaving) return;
    this.leaving = true;
    try { await native?.ads.maybeInterstitial(this.save.stats.runs); } finally { this.leaving = false; }
    next();
  }

  autopilot() {
    const s = this.sim, b = s.block;
    if (b?.state !== 'hanging' || s.blocks.length > 13) return;
    const x = b.x - s.topX, v = x - (this.lastX ?? x);
    this.lastX = x;
    if (Math.abs(x) < 0.1 && v) s.drop();
  }

  // --- a run

  play(mode) { this.start(mode); }
  playLevel(id) { this.start('challenge', CHALLENGES[id]); }
  nextLevel() { this.leave(() => this.start('challenge', CHALLENGES[Math.min(CHALLENGES.length - 1, this.challenge.id + 1)])); }
  restart() {
    if (this.state === 'paused') { this.start(this.mode, this.challenge); return; }
    this.leave(() => this.start(this.mode, this.challenge));
  }

  start(mode, challenge = null) {
    this.mode = mode;
    this.challenge = challenge;
    this.save.loadout = save.cleanLoadout(this.save.loadout, ownedFloors(this.save));
    const o = prog.runOptions(this.save, mode, { challenge, day: this.day() });
    this.lesson = !this.save.seen.drop ? 0 : null;
    this.tipEnds = 0;
    this.sim = new Sim(o);
    this.saving = mode === 'endless' && !this.save.seen.saved; // the first run opens on a leaning tower
    this.best = mode === 'endless' ? this.save.stats.best : mode === 'daily' && this.save.daily.day === this.day() ? this.save.daily.best : 0;
    this.revived = false;
    this.result = null;
    this.jobs = [];
    this.snapshot = null;
    this.speed = 1;
    this.band = bandAt(this.sim.metres);
    this.view.reset(challenge?.place || 'city');
    this.view.snap = true;
    this.state = 'play';
    this.ui.hud(mode, { challenge });
    this.record = false;
    if (this.saving) this.ui.tip('It\'s about to fall. Tap to drop the floor on the green side');
    else if (this.lesson === 0) this.ui.tip('Tap anywhere to drop the floor');
    else if (challenge) this.ui.banner(challenge.name, `Build ${challenge.floors} floors`);
    else if (mode === 'daily') this.ui.banner('Daily Tower', 'The same floors for everyone today');
    else if (mode === 'zen') this.ui.banner('Zen', 'It never falls. Stop when you like.');
  }

  press() {
    if (this.state === 'play') {
      if (this.sim.drop()) { this.haptic(8); return; }
    } else if (this.state === 'falling' && this.fallTime > 0.9) this.fallTime = 99;
  }

  brace() {
    if (this.state !== 'play') return;
    if (this.sim.useBrace()) this.save.stats.saves++;
    else if (!(this.sim.brace > 0)) this.audio.no();
  }

  pause() { if (this.state === 'play') { this.state = 'paused'; this.audio.setWind(0); this.audio.setHazard(0, 0); this.ui.paused(this.mode); } }
  resume() {
    if (this.state !== 'paused') return;
    this.state = 'play';
    this.ui.hud(this.mode, { challenge: this.challenge });
  }
  endRun() { this.sim.finish(); this.finish(); }

  later(s, fn) { this.jobs.push({ at: this.clock + s, fn }); }

  handle(e) {
    const { view, sim, audio, ui } = this, play = this.state !== 'menu';
    if (e.type === 'release') { if (play) audio.release(); return; }
    if (e.type === 'land') {
      view.landed(e.block, sim, e.grade, e.combo);
      if (!play) return;
      audio.land(e.block.mat, Math.min(1.4, e.speed / 9));
      const at = view.project(sim.topX, sim.topY);
      if (e.grade === 'perfect') {
        audio.perfect(e.combo);
        this.haptic(30);
        const [, words, style] = PRAISE.find(p => e.combo >= p[0]);
        ui.call(e.heart ? 'Heart back' : e.combo > 1 ? `${words} x${e.combo}` : words, `perfect ${style}`, at.x, at.y + 64, Math.min(48, 33 + e.combo * 2) * (words.length > 9 ? 0.86 : 1));
        // The world holds its breath for a moment and the camera leans in: a hit you can feel.
        this.freeze = calm() ? 0 : 0.035 + Math.min(e.combo, 6) * 0.006;
        view.punch = 1;
        if (e.combo >= 5) ui.flash(0.28);
      } else {
        this.haptic(18);
        if (e.grade === 'steady') { audio.steady(); ui.call('Steadier', 'steady', at.x, at.y + 64); }
        if (e.grade === 'loose') ui.call('Off centre', 'loose', at.x, at.y + 64);
      }
      ui.pay(e.coins, { x: at.x, y: at.y });
      this.teach(e);
      this.milestones();
      if (this.challenge && sim.blocks.length - (sim.o.start || 0) >= this.challenge.floors) this.win();
    } else if (e.type === 'miss') {
      const { block } = e, solid = sim.blocks.slice(-10);
      if (e.shatters) { view.fx.break(block.x, block.y + block.h / 2, 0, 'glass', 40); if (play) audio.shatter(); }
      else {
        view.debris.setSolid(solid, sim.w, 0);
        view.debris.add(block, sim.w, { vy: -block.v * 0.6, vx: Math.sign(e.dx) * 0.6, spin: -Math.sign(e.dx) * 0.8 });
      }
      if (!play) return;
      audio.miss();
      this.haptic(60);
      view.shake = 0.35;
      const at = view.project(sim.topX, sim.topY);
      ui.call(this.mode === 'zen' ? 'Missed' : e.hearts === 1 ? 'Last heart' : 'Missed', 'miss', at.x, at.y + 64);
    } else if (e.type === 'rescue') {
      if (!play) return;
      const at = view.project(sim.topX, sim.topY);
      ui.call('Saved it', 'perfect hot', at.x, at.y + 64);
      ui.pay(e.coins, at);
      audio.fanfare();
      this.haptic(60);
    } else if (e.type === 'weld') {
      const n = Math.min(12, e.to - Math.max(0, e.from) + 1);
      for (let i = 0; i < n; i++) { const b = sim.blocks[e.to - i]; this.later(i * 0.045, () => view.fx.weld(b.x, b.y, sim.w)); }
      if (play) { audio.weld(); this.haptic(50); ui.flash(0.45); view.punch = 1.6; if (sim.welds <= 2) ui.banner('Welded', 'Your tower is solid again'); }
    } else if (e.type === 'gust') { if (play && !this.gusty && !sim.hazard) { this.gusty = true; ui.banner('Wind', 'Gusts push the tower and the crane'); } }
    else if (e.type === 'warning') { if (play) { ui.banner(HAZARD_WORDS[e.kind][0], 'Hold on. Coins count double'); audio.warn(); this.haptic(60); } }
    else if (e.type === 'strike') { if (e.kind === 'storm') this.nextBolt = this.clock + 0.5; else if (play) this.haptic(100); }
    else if (e.type === 'passed') {
      if (!play) return;
      ui.banner(HAZARD_WORDS[e.kind][1], `+${e.coins} coins`, true);
      ui.pay(e.coins, view.project(sim.topX, sim.topY));
      audio.fanfare();
      this.haptic(60);
    } else if (e.type === 'brace') { audio.brace(); this.haptic(40); ui.tip(''); }
    else if (e.type === 'collapse') this.fall(e);
  }

  // A hint that goes away by itself after a few seconds.
  tip(text, seconds) { this.ui.tip(text); this.tipEnds = this.clock + seconds; }

  // One idea at a time, each shown when it matters.
  teach(e) {
    const { ui, sim } = this, seen = this.save.seen, n = sim.blocks.length;
    if (e.combo === 2 && !seen.weld) { seen.weld = true; this.tip(`${sim.o.weldAt} Perfects in a row weld the tower solid`, 4); }
    if (this.saving) { if (e.grade !== 'steady') ui.tip('The green side pulls the tower back'); else ui.tip('That helped. Once more, on the green side'); return; }
    if (this.lesson === null) return;
    this.lesson = n - (sim.o.start || 0);
    const say = { 1: 'Line the laser up with the middle', 3: 'A Perfect locks the floor flush' }[this.lesson];
    if (say) this.ui.tip(say);
    if ([2, 4, 7].includes(this.lesson)) ui.tip('');
    if (this.lesson >= 3 && !seen.drop) { seen.drop = true; this.store(); }
    if (this.lesson >= 7) this.lesson = null;
  }

  // Every frame of a run: the first rescue, a new kind of floor on the hook, storms and earthquakes.
  watch() {
    const { sim, ui, audio, view } = this, { seen } = this.save, b = sim.block;
    if (this.saving && Math.abs(sim.pull) < 0.28 && sim.blocks.length > sim.o.start) {
      this.saving = false;
      seen.saved = seen.drop = true;
      this.lesson = null;
      this.store();
      sim.coins += SAVED_PAY;
      this.tip('Now line the laser up with the middle', 4);
      ui.banner('You saved it', `+${SAVED_PAY} coins`, true);
      ui.pay(SAVED_PAY, view.project(sim.topX, sim.topY));
      audio.fanfare();
      this.haptic(60);
      confetti(40);
    }
    if (this.tipEnds && this.clock > this.tipEnds) { this.tipEnds = 0; ui.tip(''); }
    view.fx.showAid(this.saving && b && Math.abs(sim.pull) > LEANING ? -Math.sign(sim.pull) : 0, { x: sim.topX, y: sim.topY, a: sim.topA }, sim.w, 1 / 60);
    if (b && b !== this.hanging) {
      this.hanging = b;
      const key = `floor-${b.mat}`, m = MATERIALS[b.mat];
      if (b.mat !== 'concrete' && !seen[key]) { seen[key] = true; this.tip(`${m.name}: ${m.line}`, 4.5); }
    }
    const storm = sim.force('storm');
    audio.setHazard(storm, sim.force('quake'));
    if (storm && this.clock > this.nextBolt) {
      this.nextBolt = this.clock + 2.8 + Math.random() * 2;
      view.weather.strike(view.camera);
      audio.thunder(0.6 + Math.random() * 0.4);
      this.later(0.36, () => this.haptic(30));
    }
  }

  milestones() {
    const m = this.sim.metres, before = m - this.sim.blocks.at(-1).metres;
    if (this.mode === 'challenge') return;
    const band = bandAt(m);
    if (band > this.band) { this.band = band; this.ui.banner(BAND_LINES[band], `${BANDS[band].at} m`, true); this.audio.fanfare(); this.haptic(50); return; }
    if (this.best && !this.record && m > this.best) { this.record = true; this.ui.banner('New best', `${num(m)} m and climbing`, true); this.ui.flash(0.4); confetti(50); this.audio.fanfare(); this.haptic(60); return; }
    const i = LANDMARKS.findIndex(l => before < l[0] && m >= l[0]);
    if (i < 0) return;
    if (this.mode === 'zen') { this.ui.banner(`Taller than ${LANDMARKS[i][1]}`, `${LANDMARKS[i][0]} m`); return; }
    const pay = landmarkPay(i), { x, y } = this.view.project(this.sim.topX, this.sim.topY);
    this.sim.coins += pay;
    this.ui.banner(`Taller than ${LANDMARKS[i][1]}`, `+${pay} coins`, true);
    this.ui.pay(pay, { x, y });
    this.audio.fanfare();
    this.haptic(50);
  }

  win() {
    this.sim.finish();
    this.state = 'won';
    this.audio.fanfare();
    this.haptic(70);
    this.view.fx.spray(this.sim.topX, this.sim.topY, 0, 50, { speed: 6, up: 8, life: 1.4, size: 0.16 });
    wait(900).then(() => { if (this.state === 'won') this.finish(); });
  }

  fall(e) {
    this.takeSnapshot = true;
    this.state = 'falling';
    this.fallTime = 0;
    this.crashAt = Infinity;
    this.view.startFall(this.sim, e.from, e.dir);
    this.view.fx.showAid(0);
    this.audio.collapse();
    this.audio.setWind(0);
    this.audio.setHazard(0, 0);
    this.haptic(100);
    this.ui.tip('');
    this.ui.root.classList.add('falling');
  }

  onHit(it, speed) {
    if (this.state === 'falling' && it.y < 2.5 && speed > 5 && this.crashAt === Infinity) { this.crashAt = this.fallTime; this.view.shake = 0.6; this.haptic(100); }
    if (this.hits > 3 || this.state === 'menu') return;
    this.hits++;
    const { view } = this;
    this.audio.knock(speed);
    view.fx.cloud(it.x, it.y, it.z, 2, 0.8);
    if ((it.mat === 'glass' || it.mat === 'ice') && speed > 3) {
      view.fx.break(it.x, it.y, it.z, it.mat, 34, it.vx * 0.5, it.vy * 0.3);
      if (this.state === 'falling') this.audio.shatter();
      view.debris.remove(it);
    } else if (it.hits < 5) view.fx.break(it.x, it.y, it.z, it.mat, 7, it.vx * 0.4, it.vy * 0.3);
  }

  afterFall() {
    const { sim } = this, ads = native?.ads, metres = sim.metres, cost = 100 + Math.round(metres / 10) * 10;
    const ad = !!ads?.canReward(), canPay = this.save.coins >= cost;
    if (!this.revived && this.mode !== 'zen' && this.mode !== 'challenge' && metres >= 30 && (ad || canPay)) {
      this.state = 'offer';
      this.ui.offer({ metres, cost, canPay, ad, free: perks.noads });
      this.cost = cost;
    } else this.finish();
  }
  noThanks() { this.finish(); }
  async keep(how, el) {
    if (this.state !== 'offer') return;
    if (how === 'coins') {
      if (this.save.coins < this.cost) { this.ui.refuse(el); return; }
      this.save.coins -= this.cost;
    } else {
      this.state = 'ad';
      const ok = await native.ads.reward();
      this.state = 'offer';
      if (!ok) return;
    }
    this.revived = true;
    this.view.fall = null;
    this.view.debris.clear();
    this.sim.revive();
    this.state = 'play';
    this.ui.hud(this.mode, { challenge: this.challenge });
    this.ui.banner('Back up', `${num(this.sim.metres)} m, straight and welded`);
    this.audio.fanfare();
    this.haptic(60);
    for (const b of this.sim.blocks.slice(-10)) { this.view.squash.set(b, 0); this.view.fx.puff(b.x, b.y, 0.6, this.sim.w); }
  }

  finish() {
    this.view.fx.showAid(0);
    this.audio.setHazard(0, 0);
    native?.ads.runFinished();
    const streak = this.sim.blocks.length > (this.sim.o.start || 0) ? prog.touchStreak(this.save, this.day()) : null;
    this.result = { ...prog.finishRun(this.save, this.sim, this.mode, { challenge: this.challenge, day: this.day() }), streak };
    this.store();
    this.state = 'results';
    this.showResults();
  }
  showResults() {
    const r = this.result, ads = native?.ads;
    this.ui.results(r, { challenge: this.challenge, canDouble: !r.doubled && r.coins >= 15 && !!ads?.canReward(), freeDouble: perks.noads });
  }
  async double(arg, el) {
    const r = this.result;
    if (!r || r.doubled || el.disabled) return;
    el.disabled = true;
    if (!await native.ads.reward()) { el.disabled = false; return; }
    r.doubled = true;
    this.save.coins += r.coins;
    this.store();
    await this.ui.reward({ title: 'Coins doubled', line: `${num(r.coins)} became ${num(r.coins * 2)}`, coins: r.coins, art: icon('coins') });
    if (this.result === r) this.showResults();
  }

  // --- menus: everything that changes the save

  floor(id, el) {
    const s = this.save;
    if (!ownedFloors(s).includes(id)) {
      if (!prog.buyFloor(s, id)) { this.ui.refuse(el); return; }
      this.audio.coin(); this.audio.perfect(5); this.haptic(40);
      this.ui.bought(`floor-${id}`);
      const m = MATERIALS[id];
      this.ui.reward({ title: `${m.name} unlocked`, line: m.line, img: id, button: 'Continue' }).then(() => this.trophies());
    } else {
      const r = prog.toggleFloor(s, id, ownedFloors(s));
      if (r === 'full') { this.ui.refuse(el); const h = this.ui.$('.hint'); h.innerHTML = 'Five is the most the crane can load. <b>Tap one to take it off.</b>'; return; }
      if (r === 'fixed') return;
      this.audio.land(r === 'on' ? id : 'damper', 0.6); this.haptic(15);
      this.ui.redraw();
    }
    this.store();
  }
  crane(id, el) {
    const had = this.save.cranes.includes(id);
    if (!prog.buyCrane(this.save, id, CRANES[id].cost)) { this.ui.refuse(el); return; }
    this.view.crane.setStyle(id);
    if (had) this.ui.redraw(); else { this.audio.coin(); this.audio.perfect(5); this.haptic(40); this.ui.bought(`crane-${id}`); }
    this.store();
  }
  upgrade(id, el) {
    if (!prog.buyUpgrade(this.save, id)) { this.ui.refuse(el); return; }
    this.audio.coin(); this.audio.perfect(3 + this.save.up[id]); this.haptic(40);
    this.ui.bought(`up-${id}`);
    this.store();
  }
  trophies() {
    const won = prog.takeTrophies(this.save);
    if (won.length) this.ui.reward({ title: won[0].name, line: won[0].text, coins: won.reduce((n, t) => n + t.pay, 0), art: icon(metal(Math.max(...won.map(t => t.pay)))) });
  }

  async gift() {
    const n = prog.takeGift(this.save, this.day());
    if (!n) return;
    this.store();
    this.giftPaid = n; // may be doubled once
    await this.ui.reward({ title: 'Daily gift', coins: n, art: icon('gift'), open: icon('coins') });
    this.ui.redraw();
  }
  async doubleGift(arg, el) {
    const n = this.giftPaid;
    if (!n || el.disabled) return;
    el.disabled = true;
    if (!await native.ads.reward()) { el.disabled = false; return; }
    this.giftPaid = 0;
    this.save.coins += n;
    this.store();
    await this.ui.reward({ title: 'Gift doubled', line: `${num(n)} became ${num(n * 2)}`, coins: n, art: icon('coins') });
    this.ui.redraw();
  }
  async mission(i) {
    const n = prog.claimMission(this.save, Number(i));
    if (!n) return;
    this.store();
    await this.ui.reward({ title: 'Mission done', coins: n, art: icon('coins') });
    this.ui.redraw();
  }
  async chest() {
    const n = prog.openChest(this.save);
    if (!n) return;
    this.store();
    await this.ui.reward({ title: 'Star chest', coins: n, art: icon('chest'), open: icon('chestopen') });
    this.ui.redraw();
  }

  toggle(id) {
    const s = this.save.settings;
    s[id] = !s[id];
    this.applySettings();
    this.store();
    if (id === 'haptics') this.haptic(40);
    if (this.state === 'paused') this.ui.paused(this.mode); else this.ui.redraw();
  }
  reset() {
    this.save = save.fresh();
    this.audio.settings = this.save.settings;
    this.applySettings();
    this.view.crane.setStyle(this.save.crane);
    this.newDay();
    this.store();
    this.toMenu();
  }

  async purchase(id, el) {
    el.disabled = true;
    const r = await native.store.buy(id), p = PRODUCTS.find(x => x.id === id);
    if (r === 'bought') { native.ads.setAdFree(perks.noads); await this.ui.reward({ title: p.got, line: 'Thank you', art: icon(p.icon), button: 'Continue' }); this.ui.redraw(); } else { el.disabled = false; this.ui.note({ pending: 'Waiting for approval. It unlocks by itself.', failed: 'That did not go through. You were not charged.' }[r] || ''); }
  }
  async restore() {
    const r = await native.store.restore();
    native.ads.setAdFree(perks.noads);
    if (this.ui.stack.at(-1)?.[0] === 'shop') this.ui.redraw();
    this.ui.note({ restored: 'Purchases restored.', none: 'There is nothing to restore on this Apple Account.', failed: 'The App Store could not be reached. Try again later.' }[r] || '');
  }
  privacy() { native.ads.showPrivacyOptions().catch(() => {}); }

  async shareRun() {
    const m = num(this.result.metres), text = `I built a ${m} m tower in Sway Heights.`, blob = await this.card(m);
    if (native) { await native.share({ text, blob }).catch(() => {}); return; }
    const file = blob && new File([blob], 'sway-heights.jpg', { type: 'image/jpeg' });
    try {
      if (file && navigator.canShare?.({ files: [file] })) await navigator.share({ text, files: [file] });
      else if (navigator.share) await navigator.share({ text, url: location.href });
      else throw new Error('no share sheet');
    } catch (e) {
      if (e.name === 'AbortError') return;
      const ok = await navigator.clipboard?.writeText(text).then(() => true, () => false), vs = this.ui.$('#vs');
      if (vs) vs.textContent = ok ? 'Copied, ready to paste' : 'Sharing is not available here';
    }
  }
  // The moment before the fall, with the height on it.
  async card(m) {
    if (!this.snapshot) return null;
    const c = document.createElement('canvas'), W = 1080, H = 1350, g = c.getContext('2d'), s = this.snapshot;
    c.width = W; c.height = H;
    const k = Math.max(W / s.width, H / s.height);
    g.drawImage(s, (W - s.width * k) / 2, (H - s.height * k) * 0.45, s.width * k, s.height * k);
    const shade = g.createLinearGradient(0, 0, 0, 520);
    shade.addColorStop(0, 'rgba(12,20,28,.62)'); shade.addColorStop(1, 'rgba(12,20,28,0)');
    g.fillStyle = shade; g.fillRect(0, 0, W, 520);
    g.fillStyle = '#fff'; g.textAlign = 'left';
    g.font = "850 220px 'Archivo Variable', sans-serif"; g.fillText(`${m} m`, 60, 250);
    g.font = "700 54px 'Archivo Variable', sans-serif"; g.fillText('Sway Heights', 68, 335);
    return new Promise(r => c.toBlob(r, 'image/jpeg', 0.88));
  }

  // --- every frame

  frame(dt) {
    const { sim, view, audio, ui } = this;
    this.clock = (this.clock || 0) + dt;
    this.hits = 0;
    let slow = 1;
    if (this.state === 'falling') {
      this.fallTime += dt;
      slow = this.fallTime < 0.9 ? 0.32 : Math.min(1.25, 0.32 + (this.fallTime - 0.9) * 1.8);
      // Wait for the crash itself, then a moment to enjoy it.
      if (this.fallTime > Math.min(this.sim.topY > 26 ? 3.2 : 6, Math.max(2.4, this.crashAt + 1.7))) this.afterFall();
    }
    const running = this.state === 'play' || this.state === 'menu';
    if (this.freeze > 0) this.freeze -= dt;
    else if (running) {
      this.acc = Math.min(this.acc + dt, 0.1);
      while (this.acc >= STEP) { this.acc -= STEP; if (this.state === 'menu') this.autopilot(); sim.step(); }
      for (const e of sim.drain()) this.handle(e);
    }
    if (this.jobs.length) this.jobs = this.jobs.filter(j => j.at > this.clock || (j.fn(), false));
    const menu = this.state === 'menu';
    const still = this.state === 'paused';
    view.frame(sim, still ? 0 : dt, still ? 0 : dt * slow, { guide: this.state === 'play' && this.save.settings.laser, menu });
    if (this.takeSnapshot) { this.takeSnapshot = false; this.snapshot = this.grab(); }
    if (this.state === 'play') {
      this.watch();
      ui.tickHud(sim, { mode: this.mode, challenge: this.challenge, best: this.best });
      audio.setWind(Math.abs(sim.gust) * 1.6);
      audio.strain(1 - sim.margin);
      if (!this.saving && !this.tipEnds && sim.margin < 0.6 && !this.save.seen.gauge && !this.save.seen.brace) { this.save.seen.gauge = true; this.tip('The bubble shows the lean. Drop a little to the other side to level it.', 6); }
      if (!this.saving && sim.margin < 0.25 && sim.braces && !this.save.seen.brace) { this.save.seen.brace = true; this.tip('About to tip. Tap Brace to hold it still.', 4); }
    }
    audio.band = view.lookBand = bandAt(sim.metres);
    audio.frame();
  }

  grab() {
    const src = this.view.renderer.domElement, k = Math.min(1, 1100 / src.height), c = document.createElement('canvas');
    c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
}

async function boot() {
  const fill = document.querySelector('#loading i');
  const [textures] = await Promise.all([loadTextures(k => { fill.style.transform = `scaleX(${k})`; }), initNative(), loadArt()]);
  const view = new View(document.getElementById('game'), textures);
  const game = new Game(view, native?.backup);
  if (isNative || new URLSearchParams(location.search).has('debug')) globalThis.game = game;
  await view.warm();
  let last = performance.now();
  view.renderer.setAnimationLoop(now => {
    const ms = now - last;
    last = now;
    view.watchSpeed(ms);
    game.frame(Math.min(0.05, ms / 1000));
  });
  document.getElementById('loading').classList.add('done');
  setTimeout(() => { document.getElementById('loading')?.remove(); game.showOwed(); }, 400);
  loadPhysics().catch(e => console.warn('Physics did not load; falls use simple motion', e));
  if (import.meta.env.VITE_PERF) { import('./perf.js').then(m => (import.meta.env.VITE_PERF === 'cost' ? m.runCost : m.runPerf)(game)); return; } // no ads during a speed test
  if (native) { native.ads.setAdFree(perks.noads); native.ads.start(); }
}

boot().catch(e => {
  console.error(e);
  document.getElementById('loading').innerHTML = '<p>This device could not start the game. Restart the app, or try another browser.</p>';
});
