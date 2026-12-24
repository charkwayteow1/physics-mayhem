// DOM user interface: menus, HUD, result screens, shop.
import * as THREE from 'three';
import { PROJECTILES, UPGRADES, ACHIEVEMENTS, upgradeCost, totalStars, CHEST_STARS, CANNON_SKINS, skinUnlocked, TRAILS, isHoliday, careerOf } from './data.js';
import { THEMES } from './environment.js';
import { SANDBOX_KINDS, MODIFIERS } from './level.js';
import { ensureMissions, missionText, claimableCount } from './missions.js';
import { writeSave, resetSave, todayKey, weekKey, exportSave, importSave } from './save.js';
import { icon, iconize } from './icons.js';
import { bump, burst, parseCount, Reveal, rise, showCount } from './juice.js';
import { native, WEB_URL } from './platform.js';
import { equip, loadout, SLOTS, unequip } from './loadout.js';
import { hasWeapon, modeOpen, perks, topLevel } from './perks.js';
import { PRODUCTS } from './store.js';

// Pictures of each weapon, drawn ahead of time by scripts/weapon-icons.mjs.
const WEAPON_ICONS = import.meta.glob('./weapons/*.webp', { eager: true, query: '?url', import: 'default' });

const fmt = n => Math.round(n).toLocaleString('en-US');
const h = (html) => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return iconize(t.content.firstElementChild);
};

export class UI {
  constructor(game, root) {
    this.game = game;
    this.save = game.save;
    this.root = root;
    this.floatEls = [];
    this.buildHUD();
    this.modal = null;
  }

  // ------------------------------------------------------------ HUD

  buildHUD() {
    this.hud = h(`
      <div class="hud hidden">
        <div class="hud-top">
          <div class="hud-left">
            <button class="icon-btn" data-act="pause" title="Menu">❚❚</button>
            <div class="level-tag"><span class="lvl"></span><small class="theme"></small></div>
            <div class="wind hidden" title="Wind"><span class="w-arrow">➤</span><b class="w-val"></b></div>
          </div>
          <div class="progress-wrap">
            <div class="progress"><div class="bar"></div>
              <div class="mark m0"></div><div class="mark m1"></div><div class="mark m2"></div>
            </div>
            <div class="progress-label"><span class="pct">0%</span> knocked off · target <span class="tgt"></span></div>
          </div>
          <div class="hud-right">
            <div class="score">0</div>
            <div class="coins">🪙 <span>0</span></div>
          </div>
          <button class="icon-btn fs-btn" data-act="fullscreen" title="Fullscreen">⛶</button>
        </div>
        <div class="frenzy-veil"></div>
        <div class="combo"><span class="x">x0</span><small>COMBO</small><div class="combo-bar"><div></div></div></div>
        <div class="banner"></div>
        <div class="hud-bottom">
          <div class="timer hidden"></div>
          <div class="shots"></div>
          <div class="arsenal"></div>
          <button class="fire-btn hidden" data-act="fire" aria-label="Fire">FIRE</button>
          <div class="finish hidden"><p></p><button class="finish-btn" data-act="finish"><b></b><small></small></button></div>
          <div class="sandbox-bar hidden">
            <button class="btn small" data-act="sb-rebuild" title="Rebuild (R)">↻ Rebuild</button>
            <button class="btn small" data-act="sb-pick">🧪 Structures</button>
            <button class="btn small" data-act="sb-slow" title="Slow motion (T)">🐢 Slow-mo</button>
          </div>
        </div>
      </div>`);
    this.root.appendChild(this.hud);
    this.hud.addEventListener('click', e => {
      const a = e.target.closest('[data-act]');
      if (!a) return;
      this.game.audio.click();
      if (a.dataset.act === 'pause') this.showPause();
      if (a.dataset.act === 'finish') this.game.finishLevel();
      if (a.dataset.act === 'fire') this.game.onTap();
      if (a.dataset.act === 'fullscreen') this.toggleFullscreen();
      if (a.dataset.act === 'sb-rebuild') this.game.sandboxRebuild();
      if (a.dataset.act === 'sb-pick') { this.game.state = 'paused'; this.showSandbox(); }
      if (a.dataset.act === 'sb-slow') this.game.toggleSandboxSlow();
      if (a.dataset.proj) this.game.selectProjectile(a.dataset.proj);
    });
    this.photoBar = h(`<div class="photo-bar hidden">
      <span>Photo mode · drag to frame the shot</span>
      <button class="btn small ghost" data-act="photo-dof">Blur: on</button>
      <button class="btn small primary" data-act="photo-save">📸 Save photo</button>
      <button class="btn small ghost" data-act="photo-exit">✕ Exit</button>
    </div>`);
    this.root.appendChild(this.photoBar);
    this.photoBar.addEventListener('click', e => {
      const a = e.target.closest('[data-act]');
      if (!a) return;
      e.stopPropagation();
      if (a.dataset.act === 'photo-save') this.game.savePhoto();
      if (a.dataset.act === 'photo-exit') this.game.setPhoto(false);
      if (a.dataset.act === 'photo-dof') a.textContent = `Blur: ${this.game.toggleDof() ? 'on' : 'off'}`;
    });
    this.floatLayer = h('<div class="float-layer"></div>');
    this.root.appendChild(this.floatLayer);
    this.toastLayer = h('<div class="toast-layer"></div>');
    this.root.appendChild(this.toastLayer);
  }

  toggleFullscreen() {
    const el = document.documentElement;
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el);
    } catch (e) { /* not allowed here */ }
  }

  onLevelStart(game) {
    const L = game.levelData;
    const q = s => this.hud.querySelector(s);
    const ramp = game.mode === 'rampage';
    const sb = game.mode === 'sandbox';
    q('.progress-wrap').classList.toggle('hidden', sb);
    q('.sandbox-bar').classList.toggle('hidden', !sb);
    q('.sandbox-bar [data-act="sb-slow"]').classList.toggle('on', !!game.sandboxSlow);
    const os = game.mode === 'oneshot';
    q('.lvl').textContent = game.mode === 'gauntlet' ? `GAUNTLET ${game.round}/5` : os ? `ONE SHOT · ROUND ${game.round}` : sb ? 'SANDBOX · ' + (SANDBOX_KINDS.find(k => k.id === game.sandboxKind)?.name || '').toUpperCase() : ramp ? `RAMPAGE · WAVE ${game.wave}` : game.daily ? 'DAILY CHALLENGE' : (L.boss ? `BOSS · LEVEL ${game.levelNum}` : `LEVEL ${game.levelNum}`);
    const mod = MODIFIERS.find(m => m.id === L.modifier);
    q('.wind').classList.toggle('hidden', !game.wind);
    if (game.wind) q('.w-val').textContent = `${Math.round(Math.hypot(game.wind.x, game.wind.z) * 6)} km/h`;
    q('.theme').textContent = THEMES[L.themeIdx].name + (mod ? ' · ' + mod.name.toLowerCase() : '');
    q('.tgt').textContent = ramp ? '75% for next wave' : Math.round(L.target * 100) + '%';
    L.stars.forEach((s, i) => { q('.m' + i).style.left = (s * 100) + '%'; q('.m' + i).classList.toggle('hidden', ramp && i > 0); });
    if (ramp) q('.m0').style.left = '75%';
    q('.timer').classList.toggle('hidden', !ramp);
    q('.shots').classList.toggle('hidden', ramp || sb);
    if (ramp) this.updateTimer(game);
    this.hud.classList.remove('hidden');
    this.updateHUD(game);
    if (!this.save.seenTutorial) this.showTutorial();
    else if (sb) this.banner('SANDBOX · INFINITE AMMO');
    else if (game.mode === 'gauntlet') this.banner(`LEVEL ${game.round}/5 · ${game.shotsLeft} SHOTS`);
    else if (mod) {
      this.banner(mod.name);
      this.toast(`<b>${mod.name}</b><br><small>${mod.desc}</small>`);
    }
    else this.banner(ramp ? `WAVE ${game.wave}` : game.daily ? 'DAILY CHALLENGE' : L.boss ? 'BOSS FORTRESS' : `LEVEL ${game.levelNum}`);
    if (game.mode === 'gauntlet' && game.round === 1) {
      const G = this.save.gauntlet;
      const best = G?.week === weekKey() && G.best ? `<br><small>This week's best: ${fmt(G.best)} (${G.bestRounds}/5). Beat it!</small>` : '';
      const tw = mod ? `<br><small>This week's twist: <b>${mod.name}</b>. ${mod.desc}</small>` : '';
      this.toast(`<b>Weekly Gauntlet</b><br><small>Five levels, one pool of 20 shots. Each clear adds 4 more, so finish early to save ammo.</small>${tw}${best}`);
    }
    if (ramp && game.wave === 1) this.toast(`<b>Rampage</b><br><small>Clear waves before time runs out. Pop balloons for +6 seconds.</small>${this.save.rampage.bestWave ? `<br><small>Your record: wave ${this.save.rampage.bestWave}, ${fmt(this.save.rampage.best)} points.</small>` : ''}`);
    if (os && game.round === 1 && this.save.oneshotMode?.best) this.toast(`<b>One Shot</b><br><small>Your best streak is ${this.save.oneshotMode.best}. Beat it!</small>`);
    const ws = this.save.winStreak || 0;
    if (game.mode === 'campaign' && !game.daily && !game.preview && ws >= 2) this.toast(`🔥 <b>Win streak ${ws}</b><br><small>Clear this level for +${Math.min(5, ws) * 10}% coins. Miss and the streak resets.</small>`);
    if (L.boss && game.core && !game.preview) this.toast('<b>Reactor core</b><br><small>Knock the glowing core off the fortress for a huge bonus.</small>');
  }

  updateTimer(game) {
    const t = Math.max(0, game.timeLeft);
    const el = this.hud.querySelector('.timer');
    el.innerHTML = `${icon('timer')} ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    el.classList.toggle('low', t < 10);
  }

  updateHUD(game) {
    const q = s => this.hud.querySelector(s);
    const pct = game.totalBlocks ? game.knocked / game.totalBlocks : 0;
    q('.bar').style.width = Math.min(100, pct * 100) + '%';
    q('.bar').classList.toggle('reached', pct >= game.levelData.target);
    q('.pct').textContent = Math.floor(pct * 100) + '%';
    if (game.score < (this.hudScore || 0)) { this.hudScore = game.score; q('.score').textContent = fmt(game.score); } // new level: no counting down
    q('.coins span').textContent = fmt(this.save.coins);
    const marks = this.hud.querySelectorAll('.mark');
    const starred = game.mode === 'campaign' || game.mode === 'daily'; // other modes don't award stars
    game.levelData.stars.forEach((s, i) => {
      const on = pct >= s;
      if (on && starred && game.state === 'playing' && !marks[i].classList.contains('on')) {
        game.audio.star(i);
        game.buzz(30);
        burst(marks[i], { n: 8, size: 46 });
      }
      marks[i].classList.toggle('on', on);
    });
    // Shots
    const shots = q('.shots');
    // A big pool (the Gauntlet) reads as a counter; a normal level as one pip per shot.
    const many = game.shotsTotal > 14;
    shots.classList.toggle('count', many);
    if (many) {
      shots.innerHTML = `<i></i><b>${game.shotsLeft}</b><small>shots left</small>`;
    } else {
      if (Number.isFinite(game.shotsTotal) && (shots.childElementCount !== game.shotsTotal || shots.querySelector('b'))) {
        shots.innerHTML = '';
        for (let i = 0; i < game.shotsTotal; i++) shots.appendChild(h('<i></i>'));
      }
      [...shots.children].forEach((el, i) => el.classList.toggle('used', i >= game.shotsLeft));
    }
    // Arsenal
    const ars = q('.arsenal');
    const state = JSON.stringify([game.selected, game.loadout.map(id => [id, String(game.charges[id])])]);
    if (ars.dataset.state !== state) {
      const scroll = ars.scrollLeft; // the row swipes sideways on phones: don't jump back to the start
      ars.dataset.state = state;
      ars.innerHTML = '';
      game.loadout.forEach((id, i) => {
        const p = PROJECTILES.find(x => x.id === id);
        const ch = p.charges == null || game.charges[p.id] === Infinity ? '∞' : game.charges[p.id];
        const b = h(`<button class="proj ${game.selected === p.id ? 'sel' : ''} ${ch === 0 ? 'empty' : ''}" data-act="proj" data-proj="${p.id}" title="${p.name} (${i + 1})">
          <span class="pi">${this.projIcon(p)}</span><span class="pn">${p.name}</span><span class="pc">${ch}</span></button>`);
        ars.appendChild(b);
      });
      ars.scrollLeft = scroll;
    }
    // Combo
    const combo = q('.combo');
    combo.classList.toggle('on', game.combo >= 3);
    combo.classList.toggle('hot', game.combo >= 20);
    q('.combo .x').textContent = 'x' + game.combo;
    if (game.combo > (this.hudCombo || 0) && game.combo >= 3) bump(q('.combo .x'), game.combo >= 20 ? 1.4 : 1.22);
    this.hudCombo = game.combo;
    // Target reached with shots to spare: say what each choice gets you.
    const fin = q('.finish'), left = game.shotsLeft;
    const canFinish = game.mode !== 'rampage' && game.mode !== 'sandbox' && game.state === 'playing' && pct >= game.levelData.target && left > 0;
    fin.classList.toggle('hidden', !canFinish);
    if (canFinish) {
      const shots = `${left} unused shot${left === 1 ? '' : 's'}`;
      const nextStar = game.levelData.stars.find(s => pct < s);
      q('.finish p').textContent = starred && nextStar ? `Target reached. Finish now, or keep firing: next star at ${Math.round(nextStar * 100)}%.` : 'Target reached. Finish now, or keep firing for more points.';
      q('.finish b').textContent = game.mode === 'gauntlet' ? 'Next level' : 'Finish level';
      q('.finish small').textContent = game.mode === 'gauntlet' ? `Your ${shots} carr${left === 1 ? 'ies' : 'y'} over`
        : game.mode === 'oneshot' ? '' : `+${fmt(game.shotBonus())} points for ${shots}`;
    }
  }

  tick(dt) {
    const g = this.game;
    if (this.hud) {
      // The score rolls up to its new value instead of jumping.
      const from = this.hudScore || 0;
      if (from !== g.score || !this.scoreEl) {
        this.scoreEl ??= this.hud.querySelector('.score');
        this.hudScore = g.score - from < 2 ? g.score : from + (g.score - from) * Math.min(1, dt * 9);
        this.scoreEl.textContent = fmt(this.hudScore);
      }
      const fr = g.state === 'playing' && g.frenzyT > 0;
      if (this.hud.classList.contains('frenzy') !== fr) this.hud.classList.toggle('frenzy', fr);
    }
    // Touch: a tap aims, FIRE shoots. The same button splits a cluster bomb in flight.
    if (this.hud && g.isTouch) {
      const fire = this.hud.querySelector('.fire-btn');
      const cluster = g.projectiles.some(p => p.type.id === 'cluster' && !p.split && p.alive);
      const show = g.state === 'playing' && !g.photo && !g.intro && (g.shotsLeft > 0 || cluster);
      if (fire.classList.contains('hidden') === show) fire.classList.toggle('hidden', !show);
      fire.classList.toggle('armed', !!g.aimPoint || cluster);
      const label = cluster ? 'SPLIT' : 'FIRE';
      if (fire.textContent !== label) fire.textContent = label;
    }
    // First-time hint: point at the tower until the player fires once.
    const hint = g.state === 'playing' && !g.intro && g.mode === 'campaign' && g.levelNum <= 2 && g.shotsFired === 0 && g.time > 1.2 && this.save.stats.shots < 3;
    if (hint) {
      if (!this.tapHint) {
        this.tapHint = h('<div class="tap-hint"><i></i><span></span></div>');
        this.floatLayer.appendChild(this.tapHint);
      }
      const aimed = g.isTouch && g.aimPoint;
      this.tapHint.classList.toggle('to-fire', !!aimed);
      this.tapHint.querySelector('span').textContent = !g.isTouch ? 'Point at the tower, click to fire'
        : aimed ? 'The arc shows where it lands. Press FIRE' : 'Tap the tower to aim';
      const T = g.controls.target.clone();
      T.y = Math.max(0.6, g.levelData.height * 0.45);
      const v = T.project(g.camera);
      this.tapHint.style.transform = `translate(${(v.x * 0.5 + 0.5) * window.innerWidth}px, ${(-v.y * 0.5 + 0.5) * window.innerHeight}px)`;
    } else if (this.tapHint) {
      this.tapHint.remove();
      this.tapHint = null;
    }
    if (g.state === 'playing' && g.comboT > 0) {
      const w = 1.4 + 0.35 * (this.save.upgrades.combo || 0);
      this.hud.querySelector('.combo-bar div').style.width = (g.comboT / w * 100) + '%';
    }
    // Float texts follow world positions
    for (let i = this.floatEls.length - 1; i >= 0; i--) {
      const f = this.floatEls[i];
      f.age += dt; f.t += dt; f.pop = Math.max(0, f.pop - dt);
      if (f.age > 1.1) {
        f.el.remove();
        this.floatEls.splice(i, 1);
        continue;
      }
      const v = f.pos.clone().project(g.camera);
      const x = (v.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-v.y * 0.5 + 0.5) * window.innerHeight - Math.min(f.t, 1.4) * 60;
      f.el.style.transform = `translate(${x}px, ${y}px) translate(-50%,-50%) scale(${1 + Math.max(0, 0.3 - f.t) + f.pop})`;
      f.el.style.opacity = String(1 - Math.max(0, f.age - 0.6) / 0.5);
    }
  }

  floatText(pos, text, cls = '', value = null) {
    const special = cls === 'gold' || cls === 'big';
    if (value != null) {
      // Roll small hits into a nearby running tally instead of a pile of labels.
      for (const f of this.floatEls) {
        if (f.value == null || f.age > 0.7 || f.pos.distanceToSquared(pos) > 9) continue;
        f.value += value;
        f.el.textContent = `+${f.value}`;
        if (cls === 'hot' || f.value >= 250) f.el.classList.add('hot');
        f.age = Math.min(f.age, 0.25);
        f.pop = Math.min(0.35, f.pop + 0.12);
        return;
      }
    }
    if (!special) {
      if (this.floatEls.length > 5) return;
      // Skip labels that would stack on top of a fresh one nearby.
      for (const f of this.floatEls) if (f.age < 0.35 && f.pos.distanceToSquared(pos) < 1.5) return;
    }
    const el = h(`<div class="float ${cls}">${text}</div>`);
    this.floatLayer.appendChild(el);
    this.floatEls.push({ el, pos: new THREE.Vector3(pos.x, Math.max(pos.y, 0.5), pos.z), age: 0, t: 0, pop: 0, value });
  }

  banner(text) {
    const b = this.hud.querySelector('.banner');
    b.textContent = text;
    iconize(b);
    b.classList.remove('show');
    void b.offsetWidth;
    b.classList.add('show');
  }

  // Wind arrow points where the wind blows, relative to the current view.
  updateWind(game) {
    const el = this._windArrow ??= this.root.querySelector('.w-arrow');
    if (!el) return;
    const c = game.camera, w = game.wind;
    const yaw = Math.atan2(c.position.x - game.controls.target.x, c.position.z - game.controls.target.z);
    // Screen-space: right = +x after removing camera yaw, up = into the screen.
    const rx = w.x * Math.cos(yaw) - w.z * Math.sin(yaw);
    const rz = w.x * Math.sin(yaw) + w.z * Math.cos(yaw);
    const ang = Math.atan2(rz, rx);
    el.style.transform = `rotate(${ang}rad)`;
  }

  toast(html, cls = '') {
    // A toast about the open screen shows above it; leftovers from play stay hidden behind it.
    const t = h(`<div class="toast ${cls} ${this.modal ? 'over' : ''}">${html}</div>`);
    this.toastLayer.appendChild(t);
    setTimeout(() => t.classList.add('out'), 3200);
    setTimeout(() => t.remove(), 3800);
  }

  // ------------------------------------------------------------ modals

  // Screens that redraw themselves after a tap pass a `key`, such as "shop:arsenal". The new copy
  // then takes over without the opening animation, scrolled to where the old one was.
  openModal(html, cls = '', key = '') {
    const old = this.modal, oldKey = old?.dataset.key || '';
    const scroller = m => m.querySelector('.shop-list') || m.querySelector('.modal');
    if (oldKey) this.scrolled = { key: oldKey, top: scroller(old).scrollTop };
    const redraw = !!key && oldKey.split(':')[0] === key.split(':')[0];
    const keep = !!key && this.scrolled?.key === key && (oldKey === key || old?.querySelector('.modal.reward')); // the "unlocked" card leads back here
    this.closeModal();
    const m = h(`<div class="modal-bg"><div class="modal ${cls}">${html}</div></div>`);
    this.root.appendChild(m);
    this.modal = m;
    m.dataset.key = key;
    if (redraw) m.classList.add('in', 'redraw');
    else if (old) m.classList.add('in', 'swap', 'enter');
    else requestAnimationFrame(() => m.classList.add('in'));
    if (old && !redraw) requestAnimationFrame(() => m.classList.remove('enter'));
    if (keep) scroller(m).scrollTop = this.scrolled.top;
    this.rollCoins();
    m.addEventListener('click', e => {
      const a = e.target.closest('[data-act]');
      if (a) {
        this.game.audio.unlock();
        this.game.audio.click();
        this.handle(a.dataset.act, a.dataset);
      }
    });
    return m;
  }

  // Coin totals count from what the player last saw to what they have now.
  rollCoins() {
    const el = this.modal.querySelector('.coin-n');
    if (!el) return;
    const root = this.modal, now = this.save.coins, was = this.shownCoins ?? now;
    this.shownCoins = now;
    if (was === now) return;
    const gain = now > was;
    let last = 0;
    new Reveal(() => this.modal === root).run(gain ? 800 : 350, k => {
      el.textContent = fmt(was + (now - was) * (1 - (1 - k) ** 3));
      if (gain && k - last > 0.09) { last = k; this.game.audio.tally(k); }
    }).then(ok => { if (ok && gain) { bump(el, 1.3); this.game.buzz(15); } });
  }

  closeModal() {
    if (this.modal) {
      this.modal.remove();
      this.modal = null;
    }
  }

  // iOS app: between runs is the one place an interstitial can appear (see ads.js for the limits).
  // The results card stays up until the ad is closed, then the button does its job.
  async handle(act, data) {
    if (this.adBusy || this.starting) return;
    // Right after the very first launch the phone is still building the cannon and scenery.
    if (this.game.settling && ['play', 'daily', 'rampage', 'oneshot', 'gauntlet', 'sb-start'].includes(act)) {
      this.starting = true;
      const btn = this.modal?.querySelector(`[data-act="${act}"]`);
      if (btn) { btn.textContent = 'Getting ready…'; btn.disabled = true; }
      await Promise.race([this.game.settling, new Promise(r => setTimeout(r, 12000))]);
      this.starting = false;
    }
    if (native && this.game.state === 'result' && ['next', 'retry', 'rampage', 'oneshot', 'gauntlet'].includes(act)) {
      this.adBusy = true;
      try { await native.ads.maybeInterstitial(this.save.level); } finally { this.adBusy = false; }
    }
    this.act(act, data);
  }

  // Asks for ad consent and preloads, but not in a new player's first minutes: they get to play first.
  startAds() {
    if (!native || this.save.level < 2) return;
    native.ads.onChange = () => this.refreshAdOffers();
    native.store.ready.then(() => native.ads.start()); // not before we know if they paid for no ads
  }

  // iOS app: purchases can change at any time (bought, restored, refunded, approved by a parent).
  watchStore() {
    if (!native) return;
    let had = {};
    const changed = () => {
      const news = Object.keys(perks).filter(k => perks[k] !== !!had[k]);
      had = { ...perks };
      if (news.includes('noads')) {
        native.ads.setAdFree(perks.noads);
        this.startAds();
      }
      if (news.includes('weapons') && perks.weapons) this.game.weaponsBought();
      if (news.includes('stages') && this.modal?.querySelector('.modal.menu')) this.showMenu(); // the modes open up
      this.refreshStoreLinks();
      const store = this.modal?.querySelector('.store');
      if (store && !this.storeBusy) this.showShop('store', store.dataset.back);
    };
    native.store.onChange = changed;
    changed();
  }

  // Runs one purchase or restore at a time, with the buttons greyed out behind Apple's own sheet.
  async withStore(job) {
    if (this.storeBusy) return null;
    this.storeBusy = true;
    this.modal?.classList.add('busy');
    try { return await job(); } finally {
      this.storeBusy = false;
      this.modal?.classList.remove('busy');
    }
  }

  async buyProduct(id, back) {
    const p = PRODUCTS.find(x => x.id === id);
    const status = await this.withStore(() => native.store.buy(id));
    if (status === 'bought') {
      this.showReward({ art: icon(p.icon), title: p.got, sub: 'Thank you for supporting the game.', button: 'Let\'s go', act: 'back', back });
    } else if (status === 'pending') this.toast('Waiting for approval. It unlocks by itself once approved.');
    else if (status === 'failed') this.toast('The purchase did not go through. You have not been charged.');
  }

  async restorePurchases(back) {
    const status = await this.withStore(() => native.store.restore());
    if (status === 'restored') { this.showShop('store', back); this.toast('Purchases restored', 'good'); }
    else if (status === 'none') this.toast('No purchases found for this Apple Account');
    else if (status === 'failed') this.toast('Could not reach the App Store. Try again in a moment.');
  }

  // A way into the store from the screens it helps with. Hidden until Apple has sent the price,
  // and once it is bought. Nothing in the browser.
  storeLink(perk, back) {
    if (!native) return '';
    const p = PRODUCTS.find(x => x.gives.length === 1 && x.gives[0] === perk);
    const price = native.store.prices[p.id];
    return `<button class="btn small store-link ${price && !perks[perk] ? '' : 'hidden'}" data-act="shop" data-tab="store" data-back="${back}" data-perk="${perk}" data-id="${p.id}">${icon('unlock')} ${p.name} <b>${price || ''}</b></button>`;
  }

  refreshStoreLinks() {
    this.modal?.querySelectorAll('.store-link').forEach(b => {
      const price = native.store.prices[b.dataset.id];
      b.classList.toggle('hidden', !price || perks[b.dataset.perk]);
      b.querySelector('b').textContent = price || '';
    });
  }

  storeList(back) {
    native.store.loadPrices();
    return PRODUCTS.map(p => {
      const price = native.store.prices[p.id];
      const btn = native.store.has(p) ? '<button class="btn buy maxed" disabled>OWNED</button>'
        : price ? `<button class="btn buy can" data-act="store-buy" data-id="${p.id}" data-back="${back}">${price}</button>`
          : '<button class="btn buy" disabled>Not available</button>';
      return `<div class="shop-item ${p.gives.length > 1 ? 'best' : ''}"><div class="si-icon">${icon(p.icon)}</div>
        <div class="si-body"><b>${p.name}</b><small>${p.desc}</small></div>${btn}</div>`;
    }).join('') + `<p class="store-note">${Object.keys(native.store.prices).length ? 'Pay once, yours for good.' : 'The App Store can\'t be reached right now.'}</p>
      <button class="btn small ghost" data-act="store-restore" data-back="${back}">Restore purchases</button>`;
  }

  // An optional ad the player taps for a reward. Hidden until an ad is loaded, and always in the browser.
  adOffer(act, label, data = '') {
    if (!native) return '';
    return `<button class="btn ad-offer ${native.ads.canReward() ? '' : 'hidden'}" data-act="${act}" ${data}><i>${native.ads.adFree ? 'FREE' : 'AD'}</i> ${label}</button>`;
  }

  refreshAdOffers() {
    const on = native.ads.canReward();
    this.modal?.querySelectorAll('.ad-offer').forEach(b => {
      b.classList.toggle('hidden', !on);
      b.querySelector('i').textContent = native.ads.adFree ? 'FREE' : 'AD';
    });
  }

  // Plays a rewarded ad, then runs `grant` if it was watched to the end.
  async watchAd(grant) {
    if (this.adBusy) return;
    this.adBusy = true;
    const modal = this.modal;
    const earned = await native.ads.reward();
    this.adBusy = false;
    if (earned) grant();
    else {
      this.toast('No reward this time: the ad was closed early or did not load');
      if (this.modal === modal) this.refreshAdOffers();
    }
  }

  // A small win in place: sparks, a chime, a tap and the amount floating up.
  cheer(el, coins = 0) {
    burst(el, { n: 14 });
    if (coins) rise(el, `+${fmt(coins)}`);
    this.game.audio.claim();
    this.game.buzz(40);
  }

  // The pay-off after a rewarded ad: the prize lands with light, sound and a tap you can feel.
  // Whatever it shows is already saved, so closing the app here loses nothing.
  showReward({ art, title, sub = '', from = 0, to = 0, unit = '', button, act, back = '', tab = '', cls = '' }) {
    const count = to ? `<div class="rw-count"><b>${fmt(from)}</b> ${unit}</div>` : '';
    this.openModal(`
      <div class="rw-stage"><div class="rw-rays"></div><div class="rw-art">${art}</div></div>
      <h2 class="win">${title}</h2>
      ${count}${sub ? `<p class="rw-sub">${sub}</p>` : ''}
      <button class="btn primary huge" data-act="${act}" data-tab="${tab}" data-back="${back}">${button}</button>
    `, `reward ${cls}`);
    const root = this.modal, g = this.game;
    g.audio.reward();
    this.confetti(90, 0.3);
    // One tap as it appears, a harder one as the prize lands.
    g.buzz(25);
    setTimeout(() => { if (this.modal === root) g.buzz([40, 40, 80]); }, 380);
    if (!to) return;
    const el = root.querySelector('.rw-count b'), t0 = performance.now() + 600, len = 1000;
    let lastTick = 0;
    const step = now => {
      if (this.modal !== root) return;
      const k = Math.min(1, Math.max(0, (now - t0) / len));
      el.textContent = fmt(from + (to - from) * (1 - (1 - k) ** 3));
      if (k > 0 && k < 1 && now - lastTick > 70) { lastTick = now; g.audio.tally(k); }
      if (k < 1) requestAnimationFrame(step);
      else { el.parentNode.classList.add('done'); g.audio.coin(); g.buzz(60); }
    };
    requestAnimationFrame(step);
  }

  doubleOffer(r) {
    return r.coins > 0 && !r.doubled ? this.adOffer('ad-double', `Double your coins: +${fmt(r.coins)} 🪙`) : '';
  }

  act(act, data) {
    const g = this.game;
    if (this.modal?.querySelector('.pay-strip')) { this.save.missions.paid = 0; writeSave(this.save); }
    switch (act) {
      case 'ad-double': {
        const r = this.lastResult;
        if (!r || r.doubled) break;
        this.watchAd(() => {
          r.doubled = true;
          this.save.coins += r.coins;
          this.save.stats.coinsEarned += r.coins;
          writeSave(this.save);
          this.showReward({ art: icon('coin'), title: 'Coins doubled!', from: r.coins, to: r.coins * 2, unit: 'coins', button: 'Collect', act: 'reward-double' });
        });
        break;
      }
      case 'reward-double': this.showResult(this.lastResult); break;
      case 'ad-rescue': this.watchAd(() => {
        const ball = `<img src="${WEAPON_ICONS['./weapons/cannonball.webp']}" alt="">`;
        this.showReward({ art: ball + ball, title: '+2 shots!', sub: 'Loaded and ready. Finish the job.', button: 'Keep firing', act: 'reward-shots' });
      }); break;
      case 'reward-shots': this.closeModal(); g.grantRescue(); break;
      case 'ad-spin': this.watchAd(() => {
        this.save.spin = { ...this.save.spin, extra: todayKey(), bonus: true };
        writeSave(this.save);
        this.showReward({ art: icon('wheel'), title: 'Bonus spin!', sub: 'One more go at the jackpot.', button: 'Spin it', act: 'reward-spin', cls: 'turning' });
      }); break;
      case 'reward-spin': this.showSpin(); this.spinWheel(); break;
      case 'ad-privacy': native.ads.showPrivacyOptions().catch(() => this.toast('Privacy choices could not open. Check your connection.')); break;
      case 'link': window.open(WEB_URL + data.page, '_blank'); break;
      case 'play': this.closeModal(); g.startLevel(Number(data.level || this.save.level)); break;
      case 'next': this.closeModal(); g.startLevel(g.levelNum + 1); break;
      case 'retry': this.closeModal(); g.mode === 'gauntlet' ? g.startLevel(0, { gauntlet: true, round: 1 }) : g.mode === 'oneshot' ? g.startLevel(0, { oneshot: true, round: 1 }) : g.mode === 'sandbox' ? g.sandboxRebuild() : g.mode === 'rampage' ? g.startLevel(0, { rampage: true, wave: 1 }) : g.daily ? g.startLevel(0, { daily: true }) : g.startLevel(g.levelNum); break;
      case 'rampage': this.closeModal(); g.startLevel(0, { rampage: true, wave: 1 }); break;
      case 'oneshot': this.closeModal(); g.startLevel(0, { oneshot: true, round: 1 }); break;
      case 'gauntlet': this.closeModal(); g.startLevel(0, { gauntlet: true, round: 1 }); break;
      case 'daily': this.closeModal(); g.startLevel(0, { daily: true }); break;
      case 'sandbox': this.showSandbox(); break;
      case 'missions': this.showMissions(); break;
      case 'share': this.share(); break;
      case 'chest': this.showChest(data.back); break;
      case 'supply': this.claimSupply(); break;
      case 'spin-open': this.showSpin(); break;
      case 'spin-go': this.spinWheel(); break;
      case 'photo': this.closeModal(); g.state = 'playing'; g.setPhoto(true); break;
      case 'rescue-yes': this.closeModal(); if (!g.buyRescue()) { g.state = 'playing'; g.finishLevel(); } break;
      case 'rescue-no': this.closeModal(); g.state = 'playing'; g.finishLevel(); break;
      case 'claim': {
        const m = ensureMissions(this.save).list[Number(data.i)];
        if (m && m.progress >= m.n && !m.claimed) {
          m.claimed = true;
          this.save.coins += m.reward;
          this.save.stats.coinsEarned += m.reward;
          writeSave(this.save);
          this.showMissions();
          const row = this.modal.querySelectorAll('.mission')[Number(data.i)];
          this.cheer(row.querySelector('.m-done'), m.reward);
          if (this.save.missions.list.every(x => x.claimed)) this.confetti(90, 0.2);
        } else this.showMissions();
        break;
      }
      case 'sb-theme': this.sandboxTheme = data.theme === '' ? null : Number(data.theme); this.showSandbox(); break;
      case 'sb-start': this.closeModal(); g.startLevel(0, { sandbox: data.kind, themeIdx: this.sandboxTheme ?? null }); break;
      case 'levels': this.showLevels(); break;
      case 'shop': if (data.tab === 'arsenal' && !this.modal?.querySelector('.modal.reward')) this.swapIn = null; this.showShop(data.tab || 'upgrades', data.back); break;
      case 'trophies': this.showTrophies(data.back); break;
      case 'settings': this.showSettings(data.back); break;
      case 'menu': this.showMenu(); break;
      case 'resume': this.closeModal(); g.state = 'playing'; break;
      case 'back': data.back === 'result' ? this.showResult(this.lastResult) : data.back === 'pause' ? this.showPause() : this.showMenu(); break;
      case 'buy-up': if (g.buyUpgrade(data.id)) {
        this.showShop('upgrades', data.back);
        const lvl = this.save.upgrades[data.id];
        const pip = this.modal.querySelectorAll('.shop-item')[UPGRADES.findIndex(u => u.id === data.id)].querySelectorAll('.pips i')[lvl - 1];
        burst(pip, { n: 12, size: 60 });
        bump(pip, 2.4);
        g.audio.upgrade(lvl);
        g.buzz(40);
      } else this.toast('Not enough coins'); break;
      case 'skin': if (CANNON_SKINS.find(k => k.id === data.id && skinUnlocked(this.save, k))) { this.save.cannonSkin = data.id; writeSave(this.save); g.setCannonSkin(data.id); this.showShop('cannons', data.back); } break;
      case 'trail': if (g.buyTrail(data.id)) { this.showShop('cannons', data.back); g.audio.coin(); } else this.toast('Not enough coins'); break;
      case 'store-buy': this.buyProduct(data.id, data.back); break;
      case 'store-restore': this.restorePurchases(data.back); break;
      case 'equip':
        if (equip(this.save, data.id)) this.changeLoadout(data.back);
        else { this.swapIn = this.swapIn === data.id ? null : data.id; this.showShop('arsenal', data.back); }
        break;
      case 'slot':
        if (this.swapIn) equip(this.save, this.swapIn, data.id); else unequip(this.save, data.id);
        this.changeLoadout(data.back);
        break;
      case 'buy-proj': if (g.buyProjectile(data.id)) {
        const p = PROJECTILES.find(x => x.id === data.id);
        const packed = loadout(this.save).includes(p.id);
        if (!packed) this.swapIn = p.id;
        this.showReward({ art: this.projIcon(p), title: `${p.name} unlocked!`, sub: p.desc, button: packed ? 'Load it up' : 'Choose what to swap', act: 'shop', tab: 'arsenal', back: data.back });
      } else this.toast('Not enough coins'); break;
      case 'toggle': {
        const s = this.save.settings;
        if (data.key === 'sound') { s.sound = !s.sound; g.audio.setEnabled(s.sound); }
        if (data.key === 'music') { s.music = s.music === false; g.audio.music.setOn(s.music); }
        if (data.key === 'shake') s.shake = !s.shake;
        if (data.key === 'shotcam') s.shotCam = !s.shotCam;
        if (data.key === 'calm') { s.calm = !s.calm; g.applyCalm(); }
        if (data.key === 'sensitivity') {
          const steps = [0.5, 0.75, 1, 1.5, 2];
          s.sensitivity = steps[(steps.indexOf(s.sensitivity ?? 1) + 1) % steps.length];
          g.controls.rotateSpeed = 0.6 * s.sensitivity;
        }
        if (data.key === 'quality') {
          s.quality = s.quality === 'auto' ? 'high' : s.quality === 'high' ? 'low' : 'auto';
          g.setQuality(s.quality === 'low');
        }
        writeSave(this.save);
        this.showSettings(data.back);
        break;
      }
      case 'fullscreen': this.toggleFullscreen(); break;
      case 'save-export': {
        writeSave(this.save);
        const code = exportSave(this.save);
        navigator.clipboard?.writeText(code).then(() => this.toast('Save code copied. Paste it on another device under Settings.', 'good'), () => prompt('Copy your save code:', code));
        if (!navigator.clipboard) prompt('Copy your save code:', code);
        break;
      }
      case 'save-import': {
        const code = prompt('Paste a save code. This replaces your current progress.');
        if (!code) break;
        try { importSave(code); location.reload(); } catch (e) { this.toast(e.message); }
        break;
      }
      case 'reset':
        if (confirm('Erase all progress? This cannot be undone.')) {
          resetSave();
          location.reload();
        }
        break;
      case 'tutorial-ok':
        this.save.seenTutorial = true;
        writeSave(this.save);
        this.closeModal();
        g.state = 'playing';
        break;
    }
  }

  // Coming back after two or more days away pays a welcome-back gift.
  welcomeBack() {
    const s = this.save, now = Date.now();
    const away = s.lastVisit ? now - s.lastVisit : 0;
    s.lastVisit = now;
    if (away >= 2 * 86400000 && s.level > 1) {
      const coins = Math.round((500 + s.level * 40) / 10) * 10;
      s.coins += coins;
      s.stats.coinsEarned += coins;
      this.welcomeGift = coins;
      if (!this.modal?.querySelector('.news')) this.showMenu();
    }
    writeSave(s);
    // Keep the visit time fresh during long sessions too.
    clearInterval(this.visitTimer);
    this.visitTimer = setInterval(() => { this.save.lastVisit = Date.now(); writeSave(this.save); }, 60000);
  }

  welcomeStrip() {
    const c = this.welcomeGift;
    if (!c) return '';
    this.welcomeGift = 0;
    return `<div class="welcome-strip"><b>Welcome back!</b> Here's ${fmt(c)} coins to get wrecking again.</div>`;
  }

  // A one-time "what's new" card for returning players after an update.
  maybeShowNews() {
    const NEWS = 'gauntlet-1';
    const s = this.save;
    if (s.newsSeen === NEWS) return;
    const returning = s.seenTutorial && (s.level > 1 || s.stats.shots > 0);
    s.newsSeen = NEWS;
    writeSave(s);
    if (!returning) return;
    this.openModal(`
      <h2>What's new</h2>
      <div class="news">
        <div>🏁 <b>Weekly Gauntlet</b>: five levels on one pool of shots, the same for everyone, new every Monday.</div>
        <div>⭐ <b>Career level</b>: every block you knock off earns XP, new titles and coins.</div>
        <div>🎡 <b>Daily spin</b>: a free prize wheel every day, with a jackpot.</div>
        <div>🔥 <b>Win streaks</b>: clear levels in a row for up to +50% coins.</div>
        <div>🎄 <b>Holiday event</b>: pop 10 gift balloons for the Candy Cane cannon, until 6 January.</div>
        <div>🎯 <b>Aim, then FIRE</b>: on phones, tap to see the flight path, then press FIRE.</div>
        <div>🌌 <b>Aurora</b>: a new polar-night world with northern lights, from level 71.</div>
        <div>✈ <b>Airstrike</b>: a new weapon from level 26. Five bombs walk across your aim point.</div>
        <div>🎯 <b>One Shot mode</b>: one cannonball per round. Clear it and the next one gets harder. How long can your streak go?</div>
        <div>🔥 <b>MAYHEM mode</b>: hit a x25 combo for a few seconds of double points.</div>
      </div>
      <button class="btn primary" data-act="menu">Let's go</button>
    `);
  }

  showMenu() {
    const s = this.save;
    ensureMissions(s); // first: a new day may pay out yesterday's missions
    this.hud.classList.add('hidden');
    this.game.showMenuScene();
    const daily = s.daily.date === todayKey();
    const affordable = UPGRADES.some(u => (s.upgrades[u.id] || 0) < u.max && s.coins >= upgradeCost(u, s.upgrades[u.id] || 0))
      || PROJECTILES.some(p => !hasWeapon(s, p.id) && s.level >= p.unlockLevel && s.coins >= p.cost);
    this.openModal(`
      <div class="logo big">PHYSICS<span>MAYHEM</span></div>
      <div class="menu-stats">🪙 <span class="coin-n">${fmt(s.coins)}</span> · ⭐ ${totalStars(s)} · Level ${s.level}</div>
      ${this.careerBadge()}
      <button class="btn primary huge" data-act="play" data-level="${s.level}">${s.level === 1 && !s.stats.shots ? 'PLAY' : 'CONTINUE · LEVEL ' + s.level}</button>
      ${this.missionStrip()}
      ${this.save.chest.ready ? `<button class="btn chest-btn pulse" data-act="chest" data-back="menu">🎁 Open star chest${this.save.chest.ready > 1 ? ` (${this.save.chest.ready})` : ''}</button>` : ''}
      ${this.missionPayStrip()}
      ${this.welcomeStrip()}
      <div class="reward-row">${this.spinStrip()}${this.supplyStrip()}</div>
      ${isHoliday() ? `<div class="holiday-strip">🎄 Holiday event to 6 Jan: gift balloons pay x2. ${(s.stats.gifts || 0) >= 10 ? 'Candy Cane cannon unlocked!' : `Candy Cane cannon <b>${s.stats.gifts || 0}/10</b>`}</div>` : ''}
      <div class="menu-grid">
        <button class="btn" data-act="levels">🗺️ Levels</button>
        <button class="btn ${daily ? '' : 'pulse'}" data-act="daily">📅 Daily ${daily ? `· best ${fmt(s.daily.best)}` : '· NEW'}</button>
        <button class="btn ${affordable ? 'pulse' : ''}" data-act="shop">🛒 Shop</button>
        <button class="btn" data-act="trophies">🏆 Trophies ${Object.keys(s.achievements).length}/${ACHIEVEMENTS.length}</button>
      </div>
      <div class="mode-grid">
      ${modeOpen(s, 5)
        ? `<button class="btn rampage" data-act="rampage">⚡ RAMPAGE <small>${s.rampage.best ? `best ${fmt(s.rampage.best)} · wave ${s.rampage.bestWave}` : 'beat the clock, endless waves'}</small></button>`
        : `<button class="btn rampage" disabled>🔒 RAMPAGE <small>unlocks at level 5</small></button>`}
      ${modeOpen(s, 4)
        ? `<button class="btn oneshot" data-act="oneshot">🎯 ONE SHOT <small>${s.oneshotMode?.best ? `best streak ${s.oneshotMode.best}` : 'one cannonball per round, how far can you go?'}</small></button>`
        : `<button class="btn oneshot" disabled>🔒 ONE SHOT <small>unlocks at level 4</small></button>`}
      ${modeOpen(s, 8)
        ? `<button class="btn gauntlet" data-act="gauntlet">🏁 WEEKLY GAUNTLET <small>${this.gauntletLine()}</small></button>`
        : `<button class="btn gauntlet" disabled>🔒 WEEKLY GAUNTLET <small>unlocks at level 8</small></button>`}
      ${modeOpen(s, 3)
        ? `<button class="btn sandbox" data-act="sandbox">🧪 SANDBOX <small>infinite ammo, pick what to wreck</small></button>`
        : `<button class="btn sandbox" disabled>🔒 SANDBOX <small>unlocks at level 3</small></button>`}
      </div>
      <div class="row"><button class="btn small ghost" data-act="settings">⚙️ Settings</button>${this.storeLink('noads', '')}</div>
      ${s.daily.streak > 1 ? `<div class="streak">🔥 ${s.daily.streak} day streak</div>` : ''}
    `, 'menu');
  }

  // The best-moment frame with a caption bar, as a JPEG blob for sharing.
  async momentCard(r) {
    const S = this.game.snap;
    if (!S?.canvas) return null;
    const src = S.canvas, w = src.width, bar = 64;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = src.height + bar;
    const x = c.getContext('2d');
    x.drawImage(src, 0, 0);
    const g = x.createLinearGradient(0, src.height, 0, c.height);
    g.addColorStop(0, '#141a33');
    g.addColorStop(1, '#0b0f22');
    x.fillStyle = g;
    x.fillRect(0, src.height, w, bar);
    x.textBaseline = 'middle';
    x.font = '900 26px Inter, system-ui, sans-serif';
    const y = src.height + bar / 2;
    x.fillStyle = '#fff';
    x.fillText('PHYSICS', 16, y);
    const pw = x.measureText('PHYSICS ').width;
    x.fillStyle = '#ffb020';
    x.fillText('MAYHEM', 16 + pw, y);
    x.font = '800 20px Inter, system-ui, sans-serif';
    x.textAlign = 'right';
    x.fillStyle = '#fff';
    const right = r.rampage ? `Wave ${r.wave} · ${fmt(r.score)}` : r.gauntlet ? `Gauntlet ${r.rounds}/5 · ${fmt(r.score)}` : r.oneshot ? `One Shot · streak ${r.streak}` : `${r.daily ? 'Daily' : `Level ${this.game.levelNum}`} · ${r.stars ? '★'.repeat(r.stars) + ' ' : ''}${fmt(r.finalScore)}`;
    x.fillText(right, w - 16, y);
    return new Promise(res => c.toBlob(res, 'image/jpeg', 0.9));
  }

  async share() {
    const r = this.lastResult;
    if (!r) return;
    const url = native ? WEB_URL : location.href.split('#')[0];
    const starText = n => `${n} of 3 stars`;
    // Daily results share as a compact, spoiler-free card.
    const dailyCard = () => {
      const pct = Math.floor(r.pct * 100);
      const day = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      return `Physics Mayhem Daily · ${day}\n${pct}% destroyed · ${starText(r.stars)}\n${fmt(r.finalScore)} points · combo x${r.bestCombo}\nCan you beat it?`;
    };
    const text = r.rampage
      ? `I reached wave ${r.wave} in Physics Mayhem Rampage with ${fmt(r.score)} points. Can you beat it?`
      : r.gauntlet
        ? `${r.rounds}/5 levels in this week's Physics Mayhem Gauntlet with ${fmt(r.score)} points. Same five levels for everyone until Monday. Can you beat it?`
      : r.oneshot
        ? `${r.streak} round${r.streak === 1 ? '' : 's'} in a row in Physics Mayhem One Shot, one cannonball each. Can you beat my streak?`
      : r.daily
        ? dailyCard()
        : `I knocked ${Math.floor(r.pct * 100)}% of Level ${this.game.levelNum} off the sky in Physics Mayhem: ${starText(r.stars)}, ${fmt(r.finalScore)} points.`;
    if (native) {
      try { await native.share({ text: `${text}\n${url}`, blob: await this.cardBlob }); } catch (e) { this.toast('Sharing is not available here'); }
      return;
    }
    try {
      const blob = navigator.canShare ? await this.cardBlob : null;
      const files = blob ? [new File([blob], 'physics-mayhem.jpg', { type: 'image/jpeg' })] : null;
      if (files && navigator.canShare({ files })) {
        await navigator.share({ title: 'Physics Mayhem', text: `${text}\n${url}`, files });
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: 'Physics Mayhem', text, url });
        return;
      }
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      this.toast('Copied to clipboard. Paste it anywhere!', 'good');
    } catch (e) {
      this.toast('Sharing is not available here');
    }
  }

  // Free coins every few hours: a reason to drop back in.
  supplyReward() {
    return Math.round((120 + this.save.level * 18) / 10) * 10;
  }

  supplyStrip() {
    const s = this.save;
    if (s.level < 2) return '';
    s.supply ??= { next: 0 };
    const left = s.supply.next - Date.now();
    if (left <= 0) return `<button class="btn supply pulse" data-act="supply">📦 Supply <b>+${fmt(this.supplyReward())}</b></button>`;
    const mins = Math.ceil(left / 60000), h = Math.floor(mins / 60), m = mins % 60;
    return `<div class="supply-wait">📦 Next supply drop in ${h ? h + 'h ' : ''}${m}m</div>`;
  }

  // Daily prize wheel: one free spin a day once the player reaches level 2.
  spinStrip() {
    const s = this.save;
    if (s.level < 2 || (s.spin?.date === todayKey() && !s.spin.bonus)) return '';
    return `<button class="btn spin-strip pulse" data-act="spin-open">🎡 Free spin</button>`;
  }

  spinPrizes() {
    const m = 1 + this.save.level * 0.03;
    const c = n => Math.round((n * m) / 10) * 10;
    // [label, coins, chest stars, weight]; order is clockwise from the top of the wheel.
    return [[`${fmt(c(150))}`, c(150), 0, 22], [`${fmt(c(300))}`, c(300), 0, 18], ['+2 ★', 0, 2, 12], [`${fmt(c(500))}`, c(500), 0, 12],
      [`${fmt(c(150))}`, c(150), 0, 18], [`${fmt(c(1000))}`, c(1000), 0, 8], [`${fmt(c(300))}`, c(300), 0, 8], ['JACKPOT', c(3000), 0, 2]];
  }

  showSpin() {
    const P = this.spinPrizes();
    const labels = P.map((p, i) => `<span style="transform:rotate(${i * 45 + 22.5}deg)"><b>${p[0]}</b>${p[2] ? '' : '<i>🪙</i>'}</span>`).join('');
    this.openModal(`
      <h2>Daily spin</h2>
      <div class="wheel-wrap"><div class="wheel-pin"></div><div class="wheel">${labels}</div></div>
      <div class="spin-msg">${this.save.spin?.bonus ? 'Bonus spin!' : 'One free spin every day.'} Jackpot pays ${fmt(P[7][1])} coins.</div>
      <button class="btn primary huge" data-act="spin-go">SPIN</button>
      <button class="btn ghost" data-act="menu">Back</button>
    `, 'spin');
  }

  spinWheel() {
    const s = this.save;
    if ((s.spin?.date === todayKey() && !s.spin.bonus) || this.spinning) return;
    const P = this.spinPrizes();
    let r = Math.random() * P.reduce((a, p) => a + p[3], 0), idx = 0;
    while (r >= P[idx][3]) r -= P[idx++][3];
    const prize = P[idx];
    // Pay out and save first, so closing the page mid-spin still counts.
    s.spin = { ...s.spin, date: todayKey(), bonus: false };
    s.coins += prize[1];
    s.stats.coinsEarned += prize[1];
    if (prize[2]) this.game.addChestStars(prize[2]);
    writeSave(s);
    this.spinning = true;
    const root = this.modal;
    const wheel = root.querySelector('.wheel');
    const btn = root.querySelector('[data-act="spin-go"]');
    btn.disabled = true;
    root.querySelector('.btn.ghost')?.classList.add('hidden');
    const turn = 360 * 6 + (360 - (idx * 45 + 22.5)) + (Math.random() - 0.5) * 30;
    wheel.style.transform = `rotate(${turn}deg)`;
    // Ticks that slow down with the wheel.
    let t = 0;
    const tick = () => { if (t > 4000 || this.modal !== root) return; this.game.audio.click(); this.game.buzz(8); const gap = 40 + 260 * Math.pow(t / 4000, 2); t += gap; setTimeout(tick, gap); };
    tick();
    setTimeout(() => {
      this.spinning = false;
      if (this.modal !== root) return;
      const won = prize[2] ? `${prize[2]} chest stars` : `${fmt(prize[1])} coins`;
      this.modal.querySelector('.spin-msg').innerHTML = `${idx === 7 ? '<b class="jackpot">JACKPOT!</b> ' : ''}You won <b class="won">${won}</b>. Come back tomorrow for another spin.`;
      const again = native && s.spin.extra !== todayKey() ? this.adOffer('ad-spin', 'One more spin') : '';
      btn.outerHTML = `<button class="btn primary huge" data-act="menu">Collect</button>${again}`;
      const wonEl = root.querySelector('.spin-msg .won'), c = parseCount(won);
      new Reveal(() => this.modal === root).run(700, k => { wonEl.textContent = showCount(c, c.n * (1 - (1 - k) ** 3)); });
      burst(root.querySelector('.wheel-pin'), { n: 18, size: 110 });
      this.game.audio.reward();
      this.game.buzz(idx === 7 ? [60, 40, 90] : 60);
      this.confetti(idx === 7 ? 140 : 40, 0.1);
    }, 4300);
  }

  claimSupply() {
    const s = this.save;
    s.supply ??= { next: 0 };
    if (Date.now() < s.supply.next) return;
    const coins = this.supplyReward();
    s.coins += coins;
    s.stats.coinsEarned += coins;
    s.supply.next = Date.now() + 4 * 3600000;
    writeSave(s);
    this.showMenu();
    this.cheer(this.modal.querySelector('.coin-n'), coins);
    this.confetti(30, 0.1);
  }

  missionPayStrip() {
    const c = this.save.missions.paid;
    return c ? `<div class="welcome-strip pay-strip"><b>Missions paid out!</b> ${fmt(c)} coins for the ones you finished but didn't claim.</div>` : '';
  }

  missionStrip() {
    const ms = ensureMissions(this.save);
    const done = ms.list.filter(m => m.progress >= m.n).length;
    const claim = claimableCount(this.save);
    return `<button class="btn mission-strip ${claim ? 'pulse' : ''}" data-act="missions">🎯 Daily missions <b>${done}/${ms.list.length}</b>${claim ? ' · <span class="claim">CLAIM REWARD</span>' : ''}</button>`;
  }

  showMissions() {
    const ms = ensureMissions(this.save);
    const now = new Date();
    const mid = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const hrs = Math.floor((mid - now) / 3600000), mins = Math.floor(((mid - now) % 3600000) / 60000);
    const rows = ms.list.map((m, i) => {
      const done = m.progress >= m.n;
      const btn = m.claimed ? '<span class="m-done">✓ Claimed</span>'
        : done ? `<button class="btn small primary" data-act="claim" data-i="${i}">Claim ${fmt(m.reward)} 🪙</button>`
          : `<span class="m-reward">${fmt(m.reward)} 🪙</span>`;
      return `<div class="mission ${done ? 'done' : ''}">
        <div class="m-text">${missionText(m)}<div class="m-bar"><div style="width:${(m.progress / m.n) * 100}%"></div></div><small>${fmt(m.progress)} / ${fmt(m.n)}</small></div>
        ${btn}</div>`;
    }).join('');
    this.openModal(`
      <h2>Daily missions</h2>
      <div class="wallet">🪙 <span class="coin-n">${fmt(this.save.coins)}</span></div>
      <p class="sub">New missions in ${hrs}h ${mins}m. Campaign, Daily and Rampage all count.</p>
      ${rows}
      <button class="btn primary" data-act="play" data-level="${this.save.level}">Play level ${this.save.level}</button>
      <button class="btn ghost" data-act="menu">Back</button>
    `, '', 'missions');
  }

  showRescue(pct, target, cost) {
    this.openModal(`
      <h2 class="lose">SO CLOSE!</h2>
      <div class="rescue-pct"><b>${Math.floor(pct * 100)}%</b> of <b>${Math.round(target * 100)}%</b> needed</div>
      <div class="progress big"><div class="bar" style="width:${Math.min(100, (pct / target) * 100)}%"></div></div>
      ${this.save.coins >= cost ? `<button class="btn primary huge" data-act="rescue-yes">+2 shots · ${fmt(cost)} 🪙</button>` : ''}
      ${this.adOffer('ad-rescue', '+2 shots, free')}
      <button class="btn ghost" data-act="rescue-no">No thanks, show results</button>
    `);
  }

  showSandbox() {
    const g = this.game;
    const inGame = g.mode === 'sandbox' && (g.state === 'paused' || g.state === 'playing');
    const th = this.sandboxTheme ?? null;
    const themes = [`<button class="chip ${th === null ? 'on' : ''}" data-act="sb-theme" data-theme="">🎲 Random</button>`]
      .concat(THEMES.map((t, i) => `<button class="chip ${th === i ? 'on' : ''}" data-act="sb-theme" data-theme="${i}">${t.name}</button>`)).join('');
    const kinds = SANDBOX_KINDS.map(k => `<button class="sb-kind" data-act="sb-start" data-kind="${k.id}"><span>${icon(k.icon)}</span>${k.name}</button>`).join('');
    this.openModal(`
      <h2>Sandbox</h2>
      <p class="sub">Infinite ammo with every weapon you own. No score pressure, just wreck things.</p>
      <div class="chips">${themes}</div>
      <div class="sb-grid">${kinds}</div>
      ${inGame ? '<button class="btn primary" data-act="resume">Back to wrecking</button>' : ''}
      <button class="btn ghost" data-act="menu">Main menu</button>
    `, 'sandbox-modal');
  }

  showPause() {
    if (this.game.state === 'playing') this.game.state = 'paused';
    this.openModal(`
      <h2>Paused</h2>
      <button class="btn primary" data-act="resume">Resume</button>
      <button class="btn" data-act="retry">Restart level</button>
      <button class="btn" data-act="shop" data-back="pause">Shop</button>
      <button class="btn" data-act="photo">📸 Photo mode${this.game.isTouch ? '' : ' (P)'}</button>
      <button class="btn" data-act="settings" data-back="pause">Settings</button>
      <button class="btn ghost" data-act="menu">Main menu</button>
    `);
  }

  // Rendered 3D weapon picture, falling back to a plain icon.
  projIcon(p) {
    const src = WEAPON_ICONS[`./weapons/${p.id}.webp`];
    return src ? `<img class="pthumb" src="${src}" alt="">` : icon('target');
  }

  setPhotoMode(on) {
    document.body.classList.toggle('photo-mode', on);
    this.photoBar.classList.toggle('hidden', !on);
  }

  showTutorial() {
    this.game.state = 'paused';
    this.openModal(`
      <h2>How to play</h2>
      <div class="tut">
        ${this.game.isTouch
          ? '<div><b>👆 Tap</b> where you want to hit: the flight path shows where the shot will land. Then press <b>FIRE</b>.</div>'
          : '<div><b>🖱️ Point</b> at the target to see the flight path, then <b>click</b> to fire. It lands exactly where you aim.</div>'}
        <div><b>✋ Drag</b> to orbit the camera, <b>pinch / scroll</b> to zoom.</div>
        <div><b>🏝️ Knock blocks off the island.</b> Reach the target % to clear the level. More % means more stars.</div>
        <div><b>⛓️ Chain reactions</b> build combos and multiply your score. TNT explodes, glass shatters, gold pays out big.</div>
        <div><b>🪙 Spend coins</b> on upgrades and new weapons between levels.</div>
      </div>
      <button class="btn primary" data-act="tutorial-ok">Let's wreck it</button>
    `);
  }

  chestStrip(gain = 0) {
    const c = this.save.chest;
    const pct = (c.stars / CHEST_STARS) * 100;
    return `<div class="chest-strip">
      <span class="ci">🎁</span>
      <div class="cb"><small>Star chest ${gain ? `<em>+${gain}★</em>` : ''}</small><div class="m-bar"><div style="width:${pct}%"></div></div></div>
      ${c.ready ? `<button class="btn small primary pulse" data-act="chest" data-back="result">Open${c.ready > 1 ? ` (${c.ready})` : ''}</button>` : `<b>${c.stars}/${CHEST_STARS}★</b>`}
    </div>`;
  }

  showChest(back = 'menu') {
    const r = this.game.openChest();
    if (!r) return back === 'result' ? this.showResult(this.lastResult) : this.showMenu();
    const more = this.save.chest.ready;
    this.openModal(`
      <div class="chest-open">
        <div class="crate">🎁</div>
        <div class="burst"></div>
        <h2 class="win">${r.jackpot ? 'JACKPOT!' : 'STAR CHEST'}</h2>
        <div class="loot"><span class="n">+0</span> 🪙</div>
        ${r.unlock ? `<div class="loot weapon"><span class="gi">${this.projIcon(r.unlock)}</span> ${r.unlock.name} unlocked!</div>` : ''}
        <div class="after">
          ${more ? `<button class="btn primary" data-act="chest" data-back="${back}">Open next (${more})</button>` : ''}
          <button class="btn ${more ? 'ghost' : 'primary'}" data-act="back" data-back="${back === 'result' ? 'result' : ''}">Collect</button>
        </div>
      </div>
    `);
    this.hud.querySelector('.coins span').textContent = fmt(this.save.coins);
    // A quick rattle, it bursts open, the coins count up, and only then the buttons. A tap skips ahead.
    const root = this.modal, g = this.game, show = new Reveal(() => this.modal === root);
    root.addEventListener('click', e => { if (!e.target.closest('[data-act]')) show.skip(); });
    let knocks = 0;
    (async () => {
      if (!await show.run(320, k => { if (k * 3 > knocks) { knocks++; g.audio.rattle(k); g.buzz(15); } })) return;
      g.audio.reward();
      g.buzz(r.jackpot ? [60, 40, 90] : 60);
      burst(root.querySelector('.crate'), { n: 20, size: 130 });
      if (r.jackpot || r.unlock) this.confetti(r.jackpot ? 140 : 60, 0);
      const n = root.querySelector('.loot .n');
      let last = 0;
      if (!await show.run(550, k => {
        n.textContent = `+${fmt(r.coins * (1 - (1 - k) ** 3))}`;
        if (k - last > 0.08) { last = k; g.audio.tally(k); }
      })) return;
      bump(n, 1.3);
      g.audio.coin();
      root.querySelector('.after').classList.add('on');
    })();
  }

  // Paper confetti over the result card, timed to land with the third star.
  confetti(n = 80, delay = 0.85) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const layer = h('<div class="confetti"></div>');
    const cols = ['#ffd34d', '#ff8a3d', '#46e08a', '#5ab4ff', '#ff5a8a', '#ffffff'];
    for (let i = 0; i < n; i++) {
      const p = document.createElement('i');
      const x = 50 + (Math.random() - 0.5) * 30, dx = (Math.random() - 0.5) * 90, dy = 40 + Math.random() * 70;
      p.style.cssText = `left:${x}vw;background:${cols[i % cols.length]};--dx:${dx}vw;--dy:${dy}vh;--r:${(Math.random() - 0.5) * 1440}deg;animation-delay:${delay + Math.random() * 0.25}s;animation-duration:${1.8 + Math.random() * 1.4}s;width:${6 + Math.random() * 6}px;height:${8 + Math.random() * 8}px`;
      layer.appendChild(p);
    }
    this.root.appendChild(layer);
    setTimeout(() => layer.remove(), 4500);
  }

  // "So close" line under the stars: how far the next star was, to tempt a replay.
  starNudge(r) {
    const th = this.game.levelData?.stars;
    if (!r.passed || r.daily || !th || r.stars >= 3) return '';
    const need = th[r.stars];
    const short = Math.max(1, Math.ceil((need - r.pct) * 100));
    const ord = ['1st', '2nd', '3rd'][r.stars];
return { close: short <= 8, text: `${ord} star at ${Math.round(need * 100)}%: ${short <= 8 ? `only ${short}% short!` : `${short}% to go`}` };
  }

  gauntletLine() {
    const G = this.save.gauntlet;
    const tw = MODIFIERS.find(m => m.id === this.game.gauntletTwist());
    const twist = tw ? ` · ${tw.name.toLowerCase()}` : '';
    if (!G || G.week !== weekKey() || !G.bestRounds && !G.best) return `5 levels, one pool of shots${twist}`;
    return G.cleared ? `cleared this week · best ${fmt(G.best)}` : `best this week: ${G.bestRounds}/5 levels`;
  }

  // Every mode's results: one fixed screen, laid out like the rest of the game, that never scrolls.
  // One headline, up to four figures, one suggestion, then the buttons in the same place each time.
  resultScreen(r, { title, win, hero, note = '', close = false, score, stats, coinNote = '', suggestion = '', main, replay = false, confetti = 0 }) {
    const icons = [
      replay && ['retry', 'retry', 'Replay'], ['shop', 'cart', 'Shop'], ['share', 'share', 'Share'], ['menu', 'home', 'Menu'],
    ].filter(Boolean).map(([act, ic, label]) => `<button class="rs-icon" data-act="${act}" data-back="result">${icon(ic)}<span>${label}</span></button>`).join('');
    const won = r.achievements.length;
    const skins = r.skins ??= this.takeNewSkins();
    if (skins.length) suggestion = `<button class="rs-line" data-act="shop" data-tab="cannons" data-back="result">🎨 <span>New cannon finish: ${skins[0].name}</span><b>Equip</b></button>`;
    const trophies = won ? `<button class="rs-line" data-act="trophies" data-back="result">🏆 <span>${won === 1 ? r.achievements[0].name : `${won} trophies earned`}</span><b>+${fmt(r.achievements.reduce((n, a) => n + a.reward, 0))} 🪙</b></button>` : '';
    this.openModal(`
      <div class="rs-top">
        <h2 class="${win ? 'win' : 'lose'}">${title}</h2>
        ${hero}
        ${note ? `<div class="star-nudge ${close ? 'close' : ''}">${note}</div>` : ''}
        <div class="rs-score"><b>${fmt(score)}</b><small>${r.newBest ? '<em>New best score</em>' : 'Score'}</small></div>
        <div class="rs-stats">${stats.filter(Boolean).map(([label, value]) => `<div><b>${value}</b><small>${label}</small></div>`).join('')}</div>
      </div>
      <div class="rs-bottom">
        <div class="rs-coins"><b><span class="n">+${fmt(r.doubled ? r.coins * 2 : r.coins)}</span> 🪙</b>${coinNote ? `<small>${coinNote}</small>` : ''}</div>
        ${this.careerStrip(r.career)}
        ${trophies}
        ${suggestion}
        ${this.doubleOffer(r)}
        ${main}
        <div class="rs-icons">${icons}</div>
      </div>
    `, 'result');
    if (!r.toasted) this.tallyUp(r, score, confetti);
    r.toasted = true; // coming back from the shop shows the final numbers straight away
    this.hud.querySelector('.coins span').textContent = fmt(this.save.coins);
  }

  // The one most useful thing to do next, if there is one.
  // Adds the result up in front of the player: the score climbs from 0, unused shots pour in on top,
  // the stars land one by one, then the coins and everything else earned. Every button works
  // throughout, and a tap anywhere else finishes it at once.
  async tallyUp(r, score, confetti) {
    const root = this.modal, g = this.game, a = g.audio;
    const q = sel => root.querySelector(sel);
    const show = new Reveal(() => this.modal === root);
    root.addEventListener('click', e => { if (!e.target.closest('[data-act]')) show.skip(); });

    const scoreEl = q('.rs-score b'), best = q('.rs-score em'), coinEl = q('.rs-coins b .n'), hero = q('.big-wave');
    const stats = [...root.querySelectorAll('.rs-stats > div')].map(box => ({ box, el: box.querySelector('b'), c: parseCount(box.querySelector('b').textContent) }));
    const bonus = r.shotBonus ? stats.find(s => s.box.textContent.includes('unused')) : null;
    const counted = stats.filter(s => s.c && s !== bonus);
    const stars = [...root.querySelectorAll('.star.on')];
    const later = [best, hero, bonus?.box, q('.star-nudge'), q('.career'), q('[data-act="trophies"].rs-line'), ...root.querySelectorAll('.goal, .chest-strip, .rs-line')].filter(Boolean);
    later.forEach(el => el.classList.add('later'));
    stars.forEach(el => el.classList.remove('on'));
    const land = el => { if (el) { el.classList.remove('later'); if (!show.skipped) el.classList.add('land'); } };
    const sound = f => { if (!show.skipped) f(); };
    // Counting with a climbing tick; `from` and `to` are where in the climb this part sits.
    const count = (ms, from, to, set) => {
      let tick = 0, tap = 0;
      return show.run(ms, k => {
        set(1 - (1 - k) ** 2.2);
        const t = k * ms;
        if (k < 1 && t - tick > 55) { tick = t; a.tally(from + (to - from) * k); }
        if (k < 1 && t - tap > 130) { tap = t; g.buzz(8); }
      });
    };

    const base = score - (r.shotBonus || 0);
    scoreEl.textContent = '0';
    coinEl.textContent = '+0';
    counted.forEach(s => { s.el.textContent = showCount(s.c, 0); });
    if (!await show.run(280)) return;

    if (!await count(Math.min(1300, 500 + base / 8), 0, 0.6, k => {
      scoreEl.textContent = fmt(base * k);
      counted.forEach(s => { s.el.textContent = showCount(s.c, s.c.n * k); });
    })) return;
    if (r.shotBonus) {
      land(bonus?.box);
      sound(() => { a.land(); g.buzz(30); burst(bonus?.box, { n: 8, size: 50 }); });
      if (!await show.run(220)) return;
      if (!await count(650, 0.6, 1, k => { scoreEl.textContent = fmt(base + r.shotBonus * k); })) return;
    }
    sound(() => { a.land(); g.buzz(40); bump(scoreEl, 1.18); });
    if (hero) { land(hero); sound(() => a.star(1)); }
    if (best) { land(best); sound(() => burst(best, { n: 10, size: 70 })); }

    for (const [i, el] of stars.entries()) {
      if (!await show.run(i ? 330 : 260)) return;
      el.classList.add('on');
      sound(() => {
        el.classList.add('land');
        a.star(i);
        g.buzz([25, 40, 70][i]);
        burst(el, { n: 10 + i * 5, size: 70 + i * 22 });
      });
    }
    land(q('.star-nudge.later'));
    if (stars.length === 3) sound(() => a.fanfare());
    if (confetti) this.confetti(confetti, 0);

    if (!await show.run(300)) return;
    const coins = r.coins;
    if (coins && !await count(600, 0.3, 1, k => { coinEl.textContent = `+${fmt(coins * k)}`; })) return;
    coinEl.textContent = `+${fmt(coins)}`;
    sound(() => { if (coins) { a.coin(); g.buzz(25); bump(coinEl, 1.25); burst(coinEl, { n: 10, size: 60 }); } });

    for (const el of root.querySelectorAll('.later')) {
      if (!await show.run(170)) return;
      land(el);
      if (el.matches('.career.up')) sound(() => { a.levelUp(); g.buzz([40, 40, 70]); burst(el, { n: 18, size: 150 }); });
      else if (el.matches('[data-act="trophies"]')) sound(() => { a.claim(); g.buzz(30); burst(el, { n: 12, size: 110 }); });
    }
    // Skipped: one chord stands in for everything that was cut short.
    if (show.skipped && r.passed) { a.star(Math.max(0, stars.length - 1)); g.buzz(40); }
  }

  suggestion(r) {
    const s = this.save;
    if (!r.daily && (s.chest.ready || r.chestGain)) return this.chestStrip(r.chestGain);
    if (!r.passed && !r.daily) return `<div class="hint">${this.hint()}</div>`;
    const goal = this.nextGoal();
    if (goal.includes('goal can')) return goal;
    if (s.level >= 2 && s.spin?.date !== todayKey()) return '<button class="rs-line" data-act="spin-open">🎡 <span>Your free daily spin is waiting</span><b>Spin</b></button>';
    return goal || (r.daily ? '' : this.chestStrip());
  }

  showGauntletResult(r) {
    const G = this.save.gauntlet;
    this.resultScreen(r, {
      title: r.passed ? 'GAUNTLET CLEARED!' : 'GAUNTLET OVER', win: r.passed, score: r.score,
      hero: `<div class="big-wave">${r.rounds} / 5 LEVELS</div>`,
      note: r.passed ? '' : this.shortfall(r), close: r.target - r.pct <= 0.08,
      stats: [['Best this week', fmt(G.best)], ['Best run', `${G.bestRounds}/5`]],
      coinNote: r.chest ? 'with 1,500 clear bonus and a star chest' : '',
      suggestion: this.save.chest.ready ? this.chestStrip() : '',
      confetti: r.passed ? 120 : 0,
      main: `<button class="btn primary huge" data-act="gauntlet">${r.passed ? 'Run it again' : 'Try again'}</button>`,
    });
  }

  shortfall(r) {
    return `Needed ${Math.round(r.target * 100)}%, you got ${Math.floor(r.pct * 100)}%`;
  }

  showOneShotResult(r) {
    this.resultScreen(r, {
      title: 'STREAK OVER', win: false, score: r.score,
      hero: `<div class="big-wave">${r.streak} ROUND${r.streak === 1 ? '' : 'S'}</div>`,
      note: this.shortfall(r), close: r.target - r.pct <= 0.08,
      stats: [['Best streak', this.save.oneshotMode?.best || 0], ['Best combo', `x${r.bestCombo}`]],
      main: '<button class="btn primary huge" data-act="oneshot">One more go</button>',
    });
  }

  showResult(r) {
    this.lastResult = r;
    if (native && !r.counted) {
      r.counted = true;
      native.ads.runFinished();
      this.startAds();
    }
    // Build the share card now so tapping Share can call navigator.share straight away.
    this.cardBlob = this.momentCard(r).catch(() => null);
    if (r.rampage) return this.showRampageResult(r);
    if (r.oneshot) return this.showOneShotResult(r);
    if (r.gauntlet) return this.showGauntletResult(r);
    const stars = [0, 1, 2].map(i => `<span class="star ${i < r.stars ? 'on' : ''}">★</span>`).join('');
    const extras = [
      r.boss && 'boss x2', r.streakBonus && `win streak x${r.streak}`, r.dailyBonus && 'daily streak bonus',
      r.lostStreak >= 2 && `win streak of ${r.lostStreak} lost`,
    ].filter(Boolean).join(', ');
    const nudge = r.passed ? this.starNudge(r) : this.shortfall({ target: this.game.levelData.target, pct: r.pct });
    this.resultScreen(r, {
      title: r.daily ? 'DAILY COMPLETE' : r.passed ? (r.boss ? 'FORTRESS DESTROYED!' : 'LEVEL CLEARED!') : 'NOT QUITE…',
      win: r.passed, score: r.finalScore, hero: `<div class="stars">${stars}</div>`, note: nudge.text ?? nudge, close: nudge.close,
      stats: [
        ['Knocked off', `${Math.floor(r.pct * 100)}%`], ['Best combo', `x${r.bestCombo}`],
        r.shotBonus && [`${r.shotsLeft} unused shot${r.shotsLeft === 1 ? '' : 's'}`, `+${fmt(r.shotBonus)}`],
        r.boss && ['Reactor core', r.coreBonus ? `+${fmt(r.coreBonus)}` : 'Missed'],
      ],
      coinNote: extras && `${extras[0].toUpperCase()}${extras.slice(1)}`,
      suggestion: this.suggestion(r), replay: r.passed,
      confetti: !r.passed ? 0 : r.stars === 3 ? 110 : r.newBest ? 40 : 0,
      main: r.daily ? '<button class="btn primary huge" data-act="menu">Main menu</button>'
        : r.passed ? '<button class="btn primary huge" data-act="next">Next level</button>'
          : '<button class="btn primary huge" data-act="retry">Try again</button>',
    });
  }

  // Career XP gained this run, with the bar sliding from where it was to where it is now.
  careerStrip(c) {
    if (!c) return '';
    const from = c.up ? 0 : c.before.frac;
    return `<div class="career ${c.up ? 'up' : ''}">
      <div class="career-top"><b>${c.up ? '<em>CAREER UP!</em> ' : 'Career '}Lv ${c.now.lvl} · ${c.now.title}</b><span>+${fmt(c.gained)} XP${c.coins ? ` · +${fmt(c.coins)} 🪙` : ''}</span></div>
      <div class="career-bar"><div style="--from:${(from * 100).toFixed(1)}%;--to:${(c.now.frac * 100).toFixed(1)}%"></div></div>
      <small>${fmt(c.now.next)} XP to level ${c.now.lvl + 1} · every block you knock off counts</small>
    </div>`;
  }

  careerBadge() {
    const c = careerOf(this.save.stats.blocks || 0);
    return `<div class="career-badge" title="${fmt(c.next)} XP to level ${c.lvl + 1}"><b>${c.title}</b><span>career lv ${c.lvl}</span><i><u style="width:${(c.frac * 100).toFixed(1)}%"></u></i></div>`;
  }

  showRampageResult(r) {
    const best = this.save.rampage;
    this.resultScreen(r, {
      title: "TIME'S UP!", win: true, score: r.score,
      hero: `<div class="big-wave">WAVE ${r.wave}</div>`,
      stats: [['Best combo', `x${r.bestCombo}`], ['Personal best', fmt(best.best)], ['Best wave', best.bestWave]],
      main: '<button class="btn primary huge" data-act="rampage">Go again</button>',
    });
  }

  // Cannon finishes earned since we last said so.
  newSkins() {
    const seen = this.save.skinsSeen || [];
    return CANNON_SKINS.filter(k => !seen.includes(k.id) && skinUnlocked(this.save, k));
  }

  takeNewSkins() {
    const fresh = this.newSkins();
    if (fresh.length) {
      this.save.skinsSeen = [...(this.save.skinsSeen || []), ...fresh.map(k => k.id)];
      writeSave(this.save);
    }
    return fresh;
  }

  nextGoal() {
    const s = this.save;
    const buyable = PROJECTILES.find(p => !hasWeapon(s, p.id) && s.level >= p.unlockLevel);
    if (buyable) {
      return s.coins >= buyable.cost
        ? `<div class="goal can"><span class="gi">${this.projIcon(buyable)}</span><span class="gt">You can buy the <b>${buyable.name}</b> now!</span><button class="btn small" data-act="shop" data-tab="arsenal" data-back="result">Shop</button></div>`
        : `<div class="goal"><span class="gi">${this.projIcon(buyable)}</span><span class="gt">Next unlock <b>${buyable.name}</b> ${fmt(s.coins)} / ${fmt(buyable.cost)} 🪙</span></div>`;
    }
    const next = PROJECTILES.find(p => !hasWeapon(s, p.id));
    if (next) return `<div class="goal"><span class="gt">🔓 <b>${next.name}</b> unlocks at level ${next.unlockLevel}</span></div>`;
    const up = UPGRADES.find(u => (s.upgrades[u.id] || 0) < u.max && s.coins >= upgradeCost(u, s.upgrades[u.id] || 0));
    if (up) return `<div class="goal can">⬆️ You can afford <b>${up.name}</b> <button class="btn small" data-act="shop" data-back="result">Shop</button></div>`;
    return '';
  }

  hint() {
    const tips = [
      'Aim low. Knocking out supports drops everything above.',
      'Hit TNT to start a chain reaction.',
      'Upgrades in the shop make every shot hit harder.',
      'Tall towers topple best when hit near the top from the side.',
      'Glass shatters on a hard hit and counts as destroyed.',
      'Push structures toward the nearest edge of the island.',
    ];
    return '💡 ' + tips[Math.floor(Math.random() * tips.length)];
  }

  showLevels() {
    const s = this.save;
    const max = Math.ceil(Math.max(s.level + 2, topLevel(s), 30) / 10) * 10;
    const hues = ['#4aa3ff', '#ff9a3c', '#9fd8ff', '#ff5a36', '#8a7dff'];
    let html = '';
    for (let c = 0; c < max / 10; c++) {
      const th = THEMES[c % THEMES.length];
      const got = Array.from({ length: 10 }, (_, j) => s.stars[c * 10 + j + 1] || 0).reduce((a, b) => a + b, 0);
      html += `<div class="chapter" style="--hue:${hues[c % hues.length]}"><div class="ch-head"><b>Chapter ${c + 1}</b><span>${th.name}</span><small>★ ${got}/30</small></div><div class="lvl-grid">`;
      for (let i = c * 10 + 1; i <= c * 10 + 10; i++) {
        const locked = i > topLevel(s);
        const st = s.stars[i] || 0;
        const tag = i % 10 === 0 ? 'BOSS' : i >= 7 && i % 7 === 0 ? 'TWIST' : '';
        html += `<button class="lvl-cell ${locked ? 'locked' : ''} ${i % 10 === 0 ? 'boss' : ''} ${i === s.level ? 'cur' : ''}" ${locked ? '' : `data-act="play" data-level="${i}"`}>
          <b>${locked ? '🔒' : i}</b><small>${locked ? '' : '★'.repeat(st) + '☆'.repeat(3 - st)}</small>${tag ? `<i>${tag}</i>` : ''}</button>`;
      }
      html += '</div></div>';
    }
    this.openModal(`<h2>Levels</h2>${this.storeLink('stages', '')}<div class="chapters">${html}</div><button class="btn ghost" data-act="menu">Back</button>`, 'wide');
    this.modal.querySelector('.lvl-cell.cur')?.scrollIntoView({ block: 'center' });
  }

  // The five weapons to bring. Tap one to take it out, or to swap it for the one just picked.
  loadoutStrip(back) {
    const ids = loadout(this.save), into = PROJECTILES.find(p => p.id === this.swapIn);
    const slots = Array.from({ length: SLOTS }, (_, i) => {
      const p = PROJECTILES.find(x => x.id === ids[i]);
      if (!p) return '<span class="slot empty"></span>';
      if (!i) return `<span class="slot fixed" title="${p.name}: always with you">${this.projIcon(p)}</span>`;
      return `<button class="slot ${into ? 'swap' : ''}" data-act="slot" data-id="${p.id}" data-back="${back}" title="${p.name}" aria-label="${into ? 'Swap out' : 'Remove'} ${p.name}">${this.projIcon(p)}</button>`;
    }).join('');
    const text = into ? `Tap a weapon to swap for <b>${into.name}</b>` : `Your weapons <b>${ids.length}/${SLOTS}</b>`;
    return `<div class="loadout"><small>${text}</small><div class="slots">${slots}</div></div>`;
  }

  changeLoadout(back) {
    this.swapIn = null;
    const now = this.game.loadoutChanged();
    this.showShop('arsenal', back);
    this.game.buzz(20);
    if (!now && back === 'pause') this.toast('Your new weapons come with you on the next level');
  }

  showShop(tab = 'upgrades', back = '') {
    const s = this.save;
    let body = '', top = '';
    if (tab !== 'arsenal') this.swapIn = null;
    if (tab === 'upgrades') {
      body = UPGRADES.map(u => {
        const lvl = s.upgrades[u.id] || 0;
        const maxed = lvl >= u.max;
        const cost = upgradeCost(u, lvl);
        const pips = Array.from({ length: u.max }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('');
        return `<div class="shop-item">
          <div class="si-icon">${icon(u.icon)}</div>
          <div class="si-body"><b>${u.name}</b><small>${u.desc}</small><div class="pips">${pips}</div></div>
          <button class="btn buy ${maxed ? 'maxed' : s.coins >= cost ? 'can' : ''}" ${maxed ? 'disabled' : `data-act="buy-up" data-id="${u.id}" data-back="${back}"`}>${maxed ? 'MAX' : fmt(cost) + ' 🪙'}</button>
        </div>`;
      }).join('');
    } else if (tab === 'cannons') {
      const fresh = this.newSkins();
      if (fresh.length) { s.skinsSeen = [...(s.skinsSeen || []), ...fresh.map(k => k.id)]; writeSave(s); }
      body = CANNON_SKINS.filter(k => !k.event || isHoliday() || skinUnlocked(this.save, k)).map(k => {
        const [have, want] = k.need(s);
        const open = have >= want;
        const on = (s.cannonSkin || 'iron') === k.id;
        const btn = on ? '<button class="btn buy maxed" disabled>EQUIPPED</button>'
          : open ? `<button class="btn buy can" data-act="skin" data-id="${k.id}" data-back="${back}">Equip</button>`
            : `<button class="btn buy" disabled>${have}/${want}</button>`;
        return `<div class="shop-item ${open ? '' : 'dim'}">
          <div class="si-icon"><i class="swatch" style="background:${k.swatch}"></i></div>
          <div class="si-body"><b>${k.name}</b><small>${k.desc}</small>${open ? '' : `<div class="skin-bar"><div style="width:${Math.round(have / want * 100)}%"></div></div>`}</div>${btn}</div>`;
      }).join('') + '<div class="shop-sub">Shot trails</div>' + TRAILS.map(t => {
        const owned = t.cost === 0 || s.trails?.[t.id];
        const on = (s.trail || 'none') === t.id;
        const btn = on ? '<button class="btn buy maxed" disabled>EQUIPPED</button>'
          : owned ? `<button class="btn buy can" data-act="trail" data-id="${t.id}" data-back="${back}">Equip</button>`
            : `<button class="btn buy ${s.coins >= t.cost ? 'can' : ''}" data-act="trail" data-id="${t.id}" data-back="${back}">${fmt(t.cost)} 🪙</button>`;
        return `<div class="shop-item"><div class="si-icon"><i class="swatch" style="background:${t.swatch}"></i></div>
          <div class="si-body"><b>${t.name}</b><small>${t.desc}</small></div>${btn}</div>`;
      }).join('');
    } else if (tab === 'store') {
      body = this.storeList(back);
    } else {
      const gear = loadout(s);
      top = this.loadoutStrip(back);
      body = this.storeLink('weapons', back) + PROJECTILES.map(p => {
        const owned = hasWeapon(s, p.id);
        const locked = s.level < p.unlockLevel;
        const btn = gear.includes(p.id) ? '<button class="btn buy maxed" disabled>EQUIPPED</button>'
          : owned ? `<button class="btn buy ${this.swapIn === p.id ? 'can' : ''}" data-act="equip" data-id="${p.id}" data-back="${back}">Equip</button>`
          : locked ? `<button class="btn buy" disabled>Level ${p.unlockLevel}</button>`
            : `<button class="btn buy ${s.coins >= p.cost ? 'can' : ''}" data-act="buy-proj" data-id="${p.id}" data-back="${back}">${fmt(p.cost)} 🪙</button>`;
        const ch = p.charges == null ? 'Unlimited' : `${p.charges + (s.upgrades.charges || 0)} per level`;
        return `<div class="shop-item ${locked && !owned ? 'dim' : ''}">
          <div class="si-icon">${this.projIcon(p)}</div>
          <div class="si-body"><b>${p.name}</b><small>${p.desc}</small><small class="ch">${ch}</small></div>${btn}</div>`;
      }).join('');
    }
    this.openModal(`
      <h2>Shop</h2>
      <div class="wallet">🪙 <span class="coin-n">${fmt(s.coins)}</span></div>
      <div class="tabs">
        <button class="tab ${tab === 'upgrades' ? 'on' : ''}" data-act="shop" data-tab="upgrades" data-back="${back}">Upgrades</button>
        <button class="tab ${tab === 'arsenal' ? 'on' : ''}" data-act="shop" data-tab="arsenal" data-back="${back}">Arsenal</button>
        <button class="tab ${tab === 'cannons' ? 'on' : ''}" data-act="shop" data-tab="cannons" data-back="${back}">Style${this.newSkins().length ? ' •' : ''}</button>
        ${native ? `<button class="tab ${tab === 'store' ? 'on' : ''}" data-act="shop" data-tab="store" data-back="${back}">Store</button>` : ''}
      </div>
      ${top}
      <div class="shop-list ${tab === 'store' ? 'store' : ''}" data-back="${back}">${body}</div>
      <button class="btn ghost" data-act="back" data-back="${back}">Back</button>
    `, 'wide', `shop:${tab}`);
  }

  showTrophies(back = '') {
    const s = this.save;
    // Nearest-to-done locked trophies first, then those without a progress bar, then the ones already won.
    const rank = a => s.achievements[a.id] ? 2 : a.prog ? -Math.min(1, a.prog(s)[0] / a.prog(s)[1]) : 0;
    const list = [...ACHIEVEMENTS].sort((a, b) => rank(a) - rank(b)).map(a => {
      const got = s.achievements[a.id];
      const pr = !got && a.prog ? a.prog(s) : null;
      const bar = pr ? `<div class="m-bar"><div style="width:${Math.min(100, (pr[0] / pr[1]) * 100)}%"></div></div><small>${fmt(Math.min(pr[0], pr[1]))} / ${fmt(pr[1])}</small>` : '';
      return `<div class="trophy ${got ? 'got' : ''}"><div class="ti">${got ? '🏆' : '🔒'}</div><div class="tt"><b>${a.name}</b><small>${a.desc}</small>${bar}</div><span>+${fmt(a.reward)}🪙</span></div>`;
    }).join('');
    const st = s.stats;
    this.openModal(`
      <h2>Trophies</h2>
      <div class="stats-row">
        <div><b>Lv ${careerOf(st.blocks || 0).lvl}</b><small>${careerOf(st.blocks || 0).title}</small></div>
        <div><b>${fmt(st.blocks)}</b><small>blocks</small></div>
        <div><b>${fmt(st.tnt)}</b><small>TNT</small></div>
        <div><b>x${st.maxCombo}</b><small>best combo</small></div>
        <div><b>${Math.floor(st.playTime / 3600) ? Math.floor(st.playTime / 3600) + 'h ' : ''}${Math.floor(st.playTime / 60) % 60}m</b><small>played</small></div>
        <div><b>${fmt(st.shots)}</b><small>shots fired</small></div>
        <div><b>${fmt(st.levelsCleared)}</b><small>levels cleared</small></div>
        <div><b>${fmt(st.gold)}</b><small>gold bars</small></div>
        <div><b>${fmt(st.glass)}</b><small>glass shattered</small></div>
        <div><b>${fmt(st.balloons || 0)}</b><small>balloons popped</small></div>
        <div><b>${fmt(st.oneShot)}</b><small>one-shot clears</small></div>
        <div><b>${fmt(s.chest?.opened || 0)}</b><small>chests opened</small></div>
        <div><b>${fmt(st.coinsEarned)}</b><small>coins earned</small></div>
        <div><b>${fmt(st.tricks || 0)}</b><small>trick shots</small></div>
        <div><b>${fmt(st.collapses || 0)}</b><small>collapses</small></div>
        <div><b>${fmt(st.burned || 0)}</b><small>blocks burned</small></div>
        <div><b>${fmt(st.cores || 0)}</b><small>cores destroyed</small></div>
        <div><b>${fmt(st.bestStreak || 0)}</b><small>best win streak</small></div>
        <div><b>${fmt(st.gauntlets || 0)}</b><small>gauntlets cleared</small></div>
        <div><b>${fmt(st.gifts || 0)}</b><small>gifts popped</small></div>
      </div>
      <div class="trophy-list">${list}</div>
      <button class="btn ghost" data-act="back" data-back="${back}">Back</button>
    `, 'wide');
  }

  showSettings(back = '') {
    const s = this.save.settings;
    this.openModal(`
      <h2>Settings</h2>
      <button class="btn" data-act="toggle" data-key="sound" data-back="${back}">Sound: ${s.sound ? 'ON' : 'OFF'}</button>
      <button class="btn" data-act="toggle" data-key="music" data-back="${back}">Music: ${s.music !== false ? 'ON' : 'OFF'}</button>
      <button class="btn" data-act="toggle" data-key="calm" data-back="${back}">Reduce flashing: ${s.calm ? 'ON' : 'OFF'}</button>
      <button class="btn" data-act="toggle" data-key="shake" data-back="${back}">${this.game.isTouch ? 'Shake and vibration' : 'Screen shake'}: ${s.shake ? 'ON' : 'OFF'}</button>
 <button class="btn" data-act="toggle" data-key="shotcam" data-back="${back}">Shot cam${this.game.isTouch ? '' : ' (C)'}: ${s.shotCam ? 'ON' : 'OFF'}</button>
      <button class="btn" data-act="toggle" data-key="quality" data-back="${back}">Graphics: ${s.quality.toUpperCase()}</button>
      <button class="btn" data-act="toggle" data-key="sensitivity" data-back="${back}">Camera speed: ${s.sensitivity ?? 1}x</button>
      ${native ? '' : '<button class="btn" data-act="fullscreen">Fullscreen</button>'}
      ${matchMedia('(pointer: fine)').matches ? '<div class="keys-help">Keys: <b>1–5</b> weapons · <b>C</b> shot cam · <b>P</b> photo mode · <b>Esc</b> pause</div>' : ''}
      <div class="row"><button class="btn small" data-act="save-export">📋 Copy save code</button><button class="btn small" data-act="save-import">📥 Load save code</button></div>
      ${native ? `<div class="row"><button class="btn small" data-act="link" data-page="privacy.html">Privacy policy</button><button class="btn small" data-act="link" data-page="support.html">Help · Report an ad</button></div>
      ${native.ads.privacyOptions && !native.ads.adFree ? '<button class="btn small" data-act="ad-privacy">Ad privacy choices</button>' : ''}` : ''}
      <button class="btn danger small" data-act="reset">Reset progress</button>
      <button class="btn ghost" data-act="back" data-back="${back}">Back</button>
    `, '', 'settings');
  }
}
