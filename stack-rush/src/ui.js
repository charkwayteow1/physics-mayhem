// Menus, HUD and rewards. Rule for every screen: it fits the phone as it is. Nothing scrolls;
// longer lists are split into pages.
import { art, icon } from './icons.js';
import { MATERIALS, OWNABLE, LOADOUT_SIZE } from './materials.js';
import { CRANES } from './crane.js';
import { CHAPTERS, CHALLENGES, countStars, starLines, twists } from './challenges.js';
import { LANDMARKS, RANKS, TROPHIES, UPGRADES, mission, rankAt } from './data.js';
import { CHEST_STARS, GIFTS, challengeOpen, chestsReady, giftReady, nextChallenge, totalStars, trophyValue, upgrade } from './progress.js';
import { HAZARDS } from './sim.js';
import { ownedFloors, perks } from './perks.js';
import { PRODUCTS } from './store.js';
import { Reveal, bump, burst, calm, confetti, fly, fountain, num } from './juice.js';
import { native } from './platform.js';

const base = import.meta.env?.BASE_URL || './';
const pic = id => `<img class="pic" src="${base}floors/${id}.webp" alt="" draggable="false">`;
const coins = n => `<span class="price">${icon('coin')}${num(n)}</span>`;
const stars = (bits, cls = '') => `<span class="stars ${cls}">${[1, 2, 4].map(b => `<b class="${bits & b ? 'on' : ''}">${icon('star')}</b>`).join('')}</span>`;
const bar = k => `<span class="bar"><i style="transform:scaleX(${Math.max(0, Math.min(1, k)).toFixed(4)})"></i></span>`;
// Bigger trophies are made of better metal.
export const metal = pay => (pay >= 1000 ? 'cup' : pay >= 300 ? 'silver' : 'bronze');
const wait = ms => new Promise(r => setTimeout(r, ms));

const PER_PAGE = 8;

export class UI {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('ui');
    this.lock = 0;
    this.stack = []; // open panels, so "back" always goes where the player came from
    this.pages = { trophies: 0, chapter: null, shop: 'floors' };
    this.root.addEventListener('click', e => {
      const el = e.target.closest('[data-do]');
      if (!el || el.disabled || performance.now() < this.lock) return; // the second half of a double tap
      const [act, arg] = el.dataset.do.split(':');
      if (act !== 'none') game.audio.tap();
      (this[act] || game[act])?.call(this[act] ? this : game, arg, el);
    });
    // The brace answers the moment it is touched; everything else on release.
    this.root.addEventListener('pointerdown', e => { if (e.target.closest('.braceb')) game.brace(); });
    // Sideways swipes turn pages, as on a home screen.
    let sx = null;
    this.root.addEventListener('pointerdown', e => { sx = e.target.closest('[data-swipe]') ? e.clientX : null; });
    this.root.addEventListener('pointerup', e => { if (sx !== null && Math.abs(e.clientX - sx) > 50) this.turn(e.clientX < sx ? 1 : -1); sx = null; });
  }

  get save() { return this.game.save; }
  $(q) { return this.root.querySelector(q); }

  set(html, cls = '') {
    this.root.innerHTML = html;
    this.root.className = cls;
    this.screen = {};
    this.hold(260);
    return this.screen; // changes with every screen, so timed effects know when to stop
  }

  // Ignore taps for a moment: a double tap must never press something on the screen that follows.
  hold(ms) { this.lock = performance.now() + ms; }

  coinPill() { return `<button class="coins" data-do="shop:floors" aria-label="Coins">${icon('coin')}<span id="coins">${num(this.save.coins)}</span></button>`; }

  countCoins(to = this.save.coins) {
    const el = this.$('#coins');
    if (!el) return;
    const from = Number(el.textContent.replace(/\D/g, '')), scr = this.screen;
    new Reveal(() => this.screen === scr).run(500, k => { el.textContent = num(from + (to - from) * k); });
  }

  // --- home

  home() {
    this.stack = [];
    const s = this.save, next = nextChallenge(s, perks.challenges), today = this.game.day();
    const todo = giftReady(s, today) || s.missions.list.some(m => m.n >= m.goal && !m.done);
    const rank = rankAt(s.stats.metres), above = RANKS[rank + 1];
    const played = s.daily.day === today && s.daily.best;
    this.set(`
      <div class="home">
        <header><button class="rank" data-do="trophies">${icon('crown')}<span><b>${RANKS[rank][1]}</b>${bar(above ? (s.stats.metres - RANKS[rank][0]) / (above[0] - RANKS[rank][0]) : 1)}</span></button>${this.coinPill()}</header>
        <h1><span>Sway </span><span>Heights</span></h1>
        <p class="tag">${s.stats.best ? `Your best: <b>${num(s.stats.best)} m</b>` : 'How high can you build?'}</p>
        <div class="grow"></div>
        <button class="go" data-do="play:endless">Build</button>
        <div class="modes">
          <button data-do="play:daily">${icon('calendar')}<b>Daily Tower</b><small>${played ? `Today: ${num(s.daily.best)} m` : 'New today'}</small></button>
          <button data-do="challenges">${icon('map')}<b>Challenges</b><small>${s.stars[next.id] ? 'All 60 won' : `Next: level ${next.id + 1}`}</small></button>
          <button data-do="play:zen">${icon('leaf')}<b>Zen</b><small>No falling</small></button>
        </div>
        <nav>
          <button data-do="shop:floors">${icon('floors')}<span>Shop</span></button>
          <button data-do="today" class="${todo ? 'todo' : ''}">${icon('gift')}<span>Today</span>${todo ? '<em class="dot"></em>' : ''}</button>
          <button data-do="trophies">${icon('cup')}<span>Trophies</span></button>
          <button data-do="settings">${icon('gear')}<span>Settings</span></button>
        </nav>
      </div>`, 'on-home');
  }

  // --- a panel: title, body, close. `again` redraws in place, without the entrance animation.

  panel(title, body, { again = false, foot = '', cls = '', back = true } = {}) {
    this.set(`<div class="veil"></div><section class="panel ${cls} ${again ? 'still' : ''}">
      <header>${back ? `<button class="round" data-do="back" aria-label="Back">${icon('left')}</button>` : '<span></span>'}<h2>${title}</h2>${this.coinPill()}</header>
      <div class="body">${body}</div>${foot ? `<footer>${foot}</footer>` : ''}</section>`, 'on-panel');
  }

  open(name, arg) { this.stack.push([name, arg]); }
  back() {
    this.stack.pop();
    const top = this.stack.pop();
    if (top) this[top[0]](top[1]);
    else this.game.closePanels();
  }
  // Draw the panel on top of the stack again, where it is.
  redraw() { const t = this.stack.pop(); if (t) { this[t[0]](t[1], null, true); this.lock = 0; } }

  // --- shop

  shop(tab = 'floors', el, again = false) {
    const inside = this.stack.at(-1)?.[0] === 'shop';
    if (inside) this.stack.pop();
    this.open('shop', tab);
    again ||= inside;
    const s = this.save;
    const tabs = [['floors', 'Floors'], ['crane', 'Cranes'], ['upgrades', 'Upgrades'], ...(native ? [['store', 'Store']] : [])];
    const body = { floors: () => this.shopFloors(s), crane: () => this.shopCranes(s), upgrades: () => this.shopUpgrades(s), store: () => this.shopStore() }[tab]();
    this.panel('Shop', `<div class="tabs">${tabs.map(([id, n]) => `<button class="${id === tab ? 'on' : ''}" data-do="shop:${id}">${n}</button>`).join('')}</div>${body}`, { again, cls: `shop shop-${tab}` });
    if (tab === 'store' && native && !Object.keys(native.store.prices).length) {
      const scr = this.screen;
      native.store.loadPrices().then(() => { if (this.screen === scr && !Object.keys(native.store.prices).length) this.note('Prices could not be loaded. Check your connection and open this tab again.'); });
    }
  }

  shopFloors(s) {
    const owned = ownedFloors(s);
    return `<p class="hint">The crane brings a mix of what you load. <b>${s.loadout.length} of ${LOADOUT_SIZE}</b> loaded.</p>
      <div class="cards">${OWNABLE.map(id => {
        const m = MATERIALS[id], has = owned.includes(id), on = s.loadout.includes(id);
        const state = id === 'concrete' ? '<span class="state">Always loaded</span>' : has ? `<span class="state ${on ? 'on' : ''}">${on ? `${icon('check')}Loaded` : 'Tap to load'}</span>` : `<span class="state buy ${s.coins >= m.cost ? 'can' : ''}">${coins(m.cost)}</span>`;
        return `<button class="card ${on ? 'on' : ''} ${has ? '' : 'locked'}" data-do="floor:${id}" id="floor-${id}">${pic(id)}<span class="t"><b>${m.name}<i>+${m.h} m</i></b><small>${m.line}</small></span>${state}</button>`;
      }).join('')}</div>`;
  }

  shopCranes(s) {
    return `<p class="hint">A new coat of paint for your crane.</p><div class="swatches">${Object.entries(CRANES).map(([id, c]) => {
      const has = s.cranes.includes(id), on = s.crane === id;
      return `<button class="${on ? 'on' : ''}" data-do="crane:${id}" id="crane-${id}">${art(`crane-${id}`, 'rig')}<b>${c.name}</b>${on ? `<span class="state on">${icon('check')}In use</span>` : has ? '<span class="state">Tap to use</span>' : `<span class="state buy ${s.coins >= c.cost ? 'can' : ''}">${coins(c.cost)}</span>`}</button>`;
    }).join('')}</div>`;
  }

  shopUpgrades(s) {
    return `<p class="hint">Upgrades work when you press Build. The Daily Tower and challenges are the same for everyone.</p><div class="rows">${UPGRADES.map(u => {
      const n = upgrade(s, u.id), max = n >= u.costs.length;
      return `<div class="row" id="up-${u.id}">${icon(u.icon, 'lead')}<span class="t"><b>${u.name}</b><small>${u.say(n)}</small><span class="pips">${u.costs.map((_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span></span>
        ${max ? '<span class="state on">Complete</span>' : `<button class="buy ${s.coins >= u.costs[n] ? 'can' : ''}" data-do="upgrade:${u.id}">${coins(u.costs[n])}</button>`}</div>`;
    }).join('')}</div>`;
  }

  shopStore() {
    const store = native?.store;
    return `<div class="rows store">${PRODUCTS.map(p => {
      const has = store?.has(p), price = store?.prices[p.id];
      return `<div class="row">${icon(p.icon, 'lead')}<span class="t"><b>${p.name}</b><small>${p.desc}</small></span>${has ? '<span class="state on">Owned</span>' : `<button class="buy can" ${price ? '' : 'disabled'} data-do="purchase:${p.id}">${price || 'Unavailable'}</button>`}</div>`;
    }).join('')}</div><button class="plain" data-do="restore">Restore purchases</button><p class="hint" id="note">${Object.keys(store?.prices || {}).length ? 'One-time purchases. No subscriptions.' : 'Loading prices from the App Store.'}</p>`;
  }

  note(text) { const n = this.$('#note'); if (n) { n.textContent = text; bump(n, 1.05); } }

  // A purchase in the shop: the card pops, everything stays where it was.
  bought(id) { this.redraw(); this.hold(450); const el = this.$(`#${id}`); burst(el, 22, 120); bump(el, 1.08); }
  refuse(el) { this.game.audio.no(); el?.animate([0, -7, 7, -4, 4, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 260 }); }

  // --- today: gift, streak, missions

  today(arg, el, again = false) {
    this.open('today');
    const s = this.save, day = this.game.day(), ready = giftReady(s, day), at = ready ? s.gift.n % 7 : (s.gift.n - 1 + 7) % 7;
    this.panel('Today', `
      <div class="block"><h3>Daily gift</h3><div class="week">${GIFTS.map((g, i) => `<span class="${i < at || (i === at && !ready) ? 'done' : i === at ? 'now' : ''}"><small>Day ${i + 1}</small>${i < at || (i === at && !ready) ? icon('check') : icon(i === 6 ? 'gift' : i > 3 ? 'coins' : 'coin')}<b>${g}</b></span>`).join('')}</div>
        <button class="big ${ready ? '' : 'off'}" ${ready ? '' : 'disabled'} data-do="gift">${ready ? `Collect ${GIFTS[at]} coins` : 'Next gift tomorrow'}</button>${!ready && this.game.giftPaid && native?.ads.canReward() ? `<button class="big gold" data-do="doubleGift">${perks.noads ? '' : icon('video')}Double your gift</button>` : ''}</div>
      <div class="block"><h3>Missions <small>New ones every day</small></h3>${s.missions.list.map((m, i) => {
        const full = m.n >= m.goal;
        return `<div class="row mission" id="mission-${i}"><span class="t"><b>${mission(m.id).say(m.goal)}</b>${bar(m.n / m.goal)}<small>${num(Math.min(m.n, m.goal))} of ${num(m.goal)}</small></span>${m.done ? `<span class="state on">${icon('check')}Done</span>` : `<button class="buy ${full ? 'can' : ''}" ${full ? '' : 'disabled'} data-do="mission:${i}">${full ? 'Collect ' : ''}${coins(m.pay)}</button>`}</div>`;
      }).join('')}</div>
      <div class="block streak">${icon('flame', 'lead')}<span class="t"><b>${s.streak.n ? `${s.streak.n}-day streak` : 'Start a streak'}</b><small>${s.streak.freezes ? `${s.streak.freezes} freeze saved: it covers a missed day.` : 'Play every day. Each 7 days earns a freeze that covers a missed day.'}</small></span></div>`, { again, cls: 'today sheet' });
  }

  // --- challenges

  challenges(arg, el, again = false) {
    if (this.game.state === 'results') this.game.leaveResults();
    this.open('challenges');
    const s = this.save, all = perks.challenges;
    this.pages.chapter ??= nextChallenge(s, all).chapter;
    const k = this.pages.chapter, ch = CHAPTERS[k], list = CHALLENGES.filter(c => c.chapter === k), won = list.reduce((n, c) => n + countStars(s.stars[c.id] || 0), 0);
    const total = totalStars(s), chest = chestsReady(s) > 0, next = nextChallenge(s, all).id;
    this.panel('Challenges', `
      <div class="pager" data-swipe><button class="round" data-do="turn:-1" ${k ? '' : 'disabled'} aria-label="Previous chapter">${icon('left')}</button><span><b>${ch.name}</b><small>${ch.line}</small></span><button class="round" data-do="turn:1" ${k < CHAPTERS.length - 1 ? '' : 'disabled'} aria-label="Next chapter">${icon('right')}</button></div>
      <div class="levels" data-swipe>${list.map(c => {
        const open = challengeOpen(s, c.id, all);
        return `<button class="${open ? '' : 'shut'} ${c.id === next && !s.stars[c.id] ? 'next' : ''}" ${open ? '' : 'disabled'} data-do="level:${c.id}"><b>${open ? c.id + 1 : icon('lock')}</b>${stars(s.stars[c.id] || 0)}</button>`;
      }).join('')}</div>
      <p class="hint">${won} of 30 stars in this chapter</p>
      <div class="block chest">${icon('chest', 'lead')}<span class="t"><b>Star chest</b>${bar(chest ? 1 : (total % CHEST_STARS) / CHEST_STARS)}<small>${chest ? 'Ready to open' : `${CHEST_STARS - (total % CHEST_STARS)} more stars to open it`}</small></span><button class="buy ${chest ? 'can' : ''}" ${chest ? '' : 'disabled'} data-do="chest">Open</button></div>`, { again, cls: 'chal' });
  }

  turn(d) {
    const top = this.stack.at(-1)?.[0], step = Number(d);
    if (top === 'challenges') { const n = this.pages.chapter + step; if (n < 0 || n >= CHAPTERS.length) return; this.pages.chapter = n; } else if (top === 'trophies') { const n = this.pages.trophies + step; if (n < 0 || n >= Math.ceil(TROPHIES.length / PER_PAGE)) return; this.pages.trophies = n; } else return;
    this.redraw();
    this.$('.levels, .rows')?.animate([{ transform: `translateX(${step * 40}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' });
  }

  level(id) {
    this.open('level', id);
    const c = CHALLENGES[id], bits = this.save.stars[id] || 0, t = twists(c);
    this.panel(`Level ${c.id + 1}`, `
      <h3 class="name">${c.name}</h3>
      <div class="load">${c.options.loadout.map(m => `<span>${pic(m)}<small>${MATERIALS[m].name}</small></span>`).join('')}</div>
      ${t.length ? `<p class="twist">${t.join(', ')}</p>` : ''}
      <div class="goals">${starLines(c).map((l, i) => `<p class="${bits & (1 << i) ? 'on' : ''}">${icon('star')}${l}</p>`).join('')}</div>
      <button class="go" data-do="playLevel:${id}">Start</button>`, { cls: 'level sheet' });
  }

  // --- trophies and settings

  trophies(arg, el, again = false) {
    this.open('trophies');
    const s = this.save, k = this.pages.trophies, pages = Math.ceil(TROPHIES.length / PER_PAGE);
    // The next ones to win come first, then the ones already won.
    const frac = t => Math.min(1, trophyValue(s, t.stat) / t.goal);
    const list = [...TROPHIES].sort((a, b) => s.trophies.includes(a.id) - s.trophies.includes(b.id) || frac(b) - frac(a));
    const rank = rankAt(s.stats.metres), next = RANKS[rank + 1];
    this.panel('Trophies', `
      <div class="block streak">${icon('crown', 'lead')}<span class="t"><b>${RANKS[rank][1]}</b>${next ? bar((s.stats.metres - RANKS[rank][0]) / (next[0] - RANKS[rank][0])) : ''}<small>${num(s.stats.metres)} m built${next ? `. ${next[1]} at ${num(next[0])} m` : ''}</small></span></div>
      <div class="rows trophy-rows" data-swipe>${list.slice(k * PER_PAGE, k * PER_PAGE + PER_PAGE).map(t => {
        const got = s.trophies.includes(t.id);
        return `<div class="row ${got ? 'got' : ''}">${icon(metal(t.pay), 'lead')}<span class="t"><b>${t.name}</b><small>${t.text}</small></span>${got ? `<span class="state on">${icon('check')}</span>` : `<span class="state">${num(Math.min(trophyValue(s, t.stat), t.goal))} / ${num(t.goal)}</span>`}</div>`;
      }).join('')}</div>
      <div class="pager"><button class="round" data-do="turn:-1" ${k ? '' : 'disabled'} aria-label="Previous page">${icon('left')}</button><span><small>${s.trophies.length} of ${TROPHIES.length} won</small></span><button class="round" data-do="turn:1" ${k < pages - 1 ? '' : 'disabled'} aria-label="Next page">${icon('right')}</button></div>`, { again, cls: 'troph' });
  }

  settings(arg, el, again = false) {
    this.open('settings');
    const s = this.save.settings, row = (id, name, line) => `<button class="row" role="switch" aria-checked="${s[id]}" data-do="toggle:${id}"><span class="t"><b>${name}</b>${line ? `<small>${line}</small>` : ''}</span><span class="switch ${s[id] ? 'on' : ''}"></span></button>`;
    this.panel('Settings', `<div class="rows">${row('sound', 'Sound')}${row('music', 'Music')}${row('haptics', 'Vibration')}${row('laser', 'Laser guide', 'Shows where the floor will land')}${row('shake', 'Camera shake', 'Off also turns off flashes')}</div>
      ${native ? '<button class="plain" data-do="restore">Restore purchases</button>' : ''}${native?.ads.privacyOptions ? '<button class="plain" data-do="privacy">Ad privacy choices</button>' : ''}
      <button class="plain" data-do="askReset">Start over</button><p class="hint" id="note">Textures and skies by Poly Haven</p>`, { again, cls: 'sheet' });
  }

  askReset() {
    this.open('askReset');
    this.panel('Start over?', '<p class="ask">This clears your coins, records, floors and stars. It can\'t be undone.</p><button class="big danger" data-do="reset">Clear everything</button><button class="plain" data-do="back">Keep my progress</button>', { cls: 'small' });
  }

  // --- during a run

  hud(mode, { challenge } = {}) {
    this.stack = [];
    this.set(`
      <div class="hud">
        <div class="heat" id="heat"></div><div class="flash" id="flash"></div>
        <button class="hit pause" data-do="pause" aria-label="Pause"><span>${icon('pause')}</span></button>
        <div class="score"><b id="metres">0</b><i>m</i></div>
        <div class="lives" id="lives"></div>
        <div class="coins take" id="take">${icon('coin')}<b>${num(this.game.sim.coins)}</b></div>
        <p class="sub" id="sub"></p>
        ${challenge ? `<div class="goal">${bar(0)}<span id="goal"></span></div>` : ''}
        <div class="call" id="call"></div>
        <div class="banner" id="banner"></div>
        <p class="tip" id="tip"></p>
        <div class="pips weld" id="weld" aria-hidden="true"></div>
        <div class="gauge" id="gauge" aria-hidden="true"><i></i><u></u><u></u></div>
        <button class="hit braceb" data-do="none" id="brace"><span>${icon('brace')}<em></em></span><small>Brace</small></button>
      </div>`, `on-hud ${mode}`);
    this.el = Object.fromEntries(['metres', 'lives', 'sub', 'goal', 'call', 'banner', 'tip', 'gauge', 'brace', 'weld', 'take', 'heat', 'flash'].map(k => [k, this.$(`#${k}`)]));
    this.el.bubble = this.el.gauge.querySelector('i');
    this.el.goalBar = this.$('.goal .bar i');
    this.shown = {};
  }

  // Called every frame: touches the page only when a value changed.
  tickHud(sim, { mode, challenge, best }) {
    const e = this.el, was = this.shown, once = (key, v, fn) => { if (was[key] !== v) { was[key] = v; fn(v); } };
    if (!e?.metres?.isConnected) return;
    once('f', sim.combo > 2 ? Math.min(1, 0.25 + (sim.combo - 2) * 0.13) : 0, v => { e.heat.style.opacity = v; });
    once('m', sim.metres, v => { e.metres.textContent = num(v); if (was.ready) bump(e.metres, 1.3); });
    once('h', mode === 'zen' ? -1 : sim.hearts, v => { e.lives.innerHTML = v < 0 ? '' : [0, 1, 2].slice(0, sim.o.hearts).map(i => `<b class="${i < v ? 'on' : ''}">${icon('heart')}</b>`).join(''); });
    if (was.hearts > sim.hearts && mode !== 'zen') { const lost = e.lives.children[sim.hearts]; lost?.animate([{ transform: 'scale(1.9)', color: '#ff4a31' }, { transform: 'scale(1.5) rotate(-14deg)', color: '#ff4a31', offset: 0.4 }, { transform: 'none' }], 520); }
    was.hearts = sim.hearts;
    // Perfects in a row, on the way to a weld.
    once('w', sim.combo && sim.combo % sim.o.weldAt === 0 ? sim.o.weldAt : sim.combo % sim.o.weldAt, v => { e.weld.innerHTML = '<i></i>'.repeat(sim.o.weldAt); [...e.weld.children].forEach((p, i) => p.classList.toggle('on', i < v)); if (v) bump(e.weld.children[v - 1], 1.9); });
    if (challenge) {
      const n = sim.blocks.length - (sim.o.start || 0);
      once('g', n, v => { e.goal.textContent = `${Math.min(v, challenge.floors)} of ${challenge.floors} floors`; e.goalBar.style.transform = `scaleX(${Math.min(1, v / challenge.floors)})`; });
    } else {
      const mark = LANDMARKS.find(l => l[0] > sim.metres), target = best && best > sim.metres && (!mark || best < mark[0]) ? `Best ${num(best)} m` : mark ? `Next: ${mark[1]}, ${mark[0]} m` : '';
      const h = sim.hazard, left = h && Math.max(0, Math.ceil(HAZARDS[h.kind].time - Math.max(0, h.t)));
      once('s', h ? `Double coins: ${left} s` : mode === 'zen' ? '' : target, v => { e.sub.textContent = v; });
    }
    const x = Math.round(Math.max(-1, Math.min(1, sim.pull || 0)) * 40), level = sim.margin < 0.22 ? 2 : sim.margin < 0.48 ? 1 : 0;
    once('x', x, v => { e.bubble.style.transform = `translateX(${v}px)`; });
    once('l', level, v => { e.gauge.className = `gauge l${v}`; });
    once('b', `${sim.braces}${sim.brace > 0}`, () => { e.brace.classList.toggle('used', sim.braces < 1 && !(sim.brace > 0)); e.brace.classList.toggle('active', sim.brace > 0); e.brace.querySelector('em').textContent = sim.braces > 1 ? sim.braces : ''; e.brace.hidden = sim.o.braces < 1; });
    once('u', level === 2 && sim.braces > 0, v => e.brace.classList.toggle('urge', v));
    was.ready = true;
  }

  // Coins jump out of the tower and land on the counter one by one.
  pay(n, at) {
    const el = this.el?.take, goal = this.game.sim.coins;
    if (!el?.isConnected) return;
    const b = el.querySelector('b'), many = Math.min(8, Math.ceil(n / 2));
    fly(at, el.querySelector('.i'), many, k => { b.textContent = num(goal - n * (1 - k)); bump(el, 1.12); if (n > 2) this.game.audio.tick(k); });
  }
  flash(strength = 0.5) { if (!this.game.view.still) this.el?.flash.animate([{ opacity: strength }, { opacity: 0 }], { duration: 260, easing: 'ease-out' }); }

  call(text, cls, x, y, size = 0) {
    const el = this.el?.call;
    if (!el?.isConnected) return;
    el.textContent = text;
    el.className = `call ${cls}`;
    el.style.fontSize = size ? `${size}px` : '';
    // Long words on a narrow phone: smaller, and always whole. It pops to 1.25 times its size. Measured once, because each reading holds up the frame.
    const wide = el.offsetWidth * 1.25, fit = Math.min(1, (innerWidth - 24) / wide), half = (wide * fit) / 2 + 12;
    if (fit < 1) el.style.fontSize = `${parseFloat(getComputedStyle(el).fontSize) * fit}px`;
    el.style.left = `${Math.max(half, Math.min(innerWidth - half, x))}px`;
    el.style.top = `${y}px`;
    el.getAnimations().forEach(a => a.cancel());
    el.animate(calm() ? [{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }] : [
      { opacity: 0, transform: 'translate(-50%,-50%) scale(.5)' }, { opacity: 1, transform: 'translate(-50%,-60%) scale(1.25)', offset: 0.14 },
      { opacity: 1, transform: 'translate(-50%,-70%) scale(1)', offset: 0.6 }, { opacity: 0, transform: 'translate(-50%,-130%) scale(1)' }], { duration: 900, easing: 'ease-out' });
  }

  banner(title, line = '', won = false) {
    const el = this.el?.banner;
    if (!el?.isConnected) return;
    el.classList.toggle('won', won);
    el.innerHTML = `<b>${title}</b>${line ? `<small>${line}</small>` : ''}`;
    el.getAnimations().forEach(a => a.cancel());
    el.animate([{ opacity: 0, transform: 'translateY(-14px) scale(.7)' }, { opacity: 1, transform: 'scale(1.08)', offset: 0.07 }, { opacity: 1, transform: 'none', offset: 0.12 }, { opacity: 1, transform: 'none', offset: 0.82 }, { opacity: 0, transform: 'translateY(-6px)' }], { duration: 2400, easing: 'ease-out' });
  }

  tip(text) { const el = this.el?.tip; if (el?.isConnected && el.textContent !== text) { el.textContent = text; if (text && !calm()) el.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 250); } }

  paused(mode) {
    this.stack = [];
    this.set(`<div class="veil"></div><section class="panel small"><header><span></span><h2>Paused</h2><span></span></header><div class="body">
      <button class="go" data-do="resume">Keep building</button><button class="big ghost" data-do="restart">Start again</button><button class="big ghost" data-do="endRun">${mode === 'zen' ? 'Finish' : 'End run'}</button>
      <div class="pair"><button class="plain" data-do="toggle:sound">${this.save.settings.sound ? 'Sound on' : 'Sound off'}</button><button class="plain" data-do="toggle:music">${this.save.settings.music ? 'Music on' : 'Music off'}</button></div></div></section>`, 'on-panel');
  }

  // Second chance after a fall.
  offer({ metres, cost, canPay, ad, free }) {
    this.stack = [];
    this.set(`<div class="veil"></div><section class="panel small offer"><header><span></span><h2>Keep building?</h2><span></span></header><div class="body">
      <p class="figure"><b>${num(metres)}</b> m</p><p class="ask">Your tower goes back up, straight and welded, with two hearts.</p>
      ${ad ? `<button class="go" data-do="keep:ad">${free ? '' : icon('video')}${free ? 'Rebuild for free' : 'Watch an ad'}</button>` : ''}
      ${free ? '' : `<button class="big ${ad ? 'ghost' : ''}" ${canPay ? '' : 'disabled'} data-do="keep:coins">Pay ${coins(cost)}</button>`}
      <button class="plain" data-do="noThanks">No thanks</button></div></section>`, 'on-panel');
  }

  // The next floor to save up for, on the results screen.
  nextUp(next, coins) {
    if (!next || perks.floors) return '';
    const have = Math.max(0, Math.min(coins, next.cost)), can = have >= next.cost;
    return `<button class="nextup ${can ? 'can' : ''}" data-do="shop:floors">${pic(next.id)}<span class="t"><b>${can ? `Unlock ${MATERIALS[next.id].name}` : `Next: ${MATERIALS[next.id].name}`}</b>${bar(have / next.cost)}</span><span class="state">${can ? icon('right') : `${num(have)} / ${num(next.cost)}`}</span></button>`;
  }

  // --- results: everything adds up from zero, one thing after another. A tap skips ahead.

  async results(r, { challenge, canDouble, freeDouble } = {}) {
    this.stack = [];
    const quiet = r.seen; // coming back from the shop: show the end state, without the show
    r.seen = true;
    const s = this.save, won = r.mode === 'challenge' && r.stars, rank = rankAt(r.metresBefore);
    const title = r.mode === 'challenge' ? (won ? challenge.name : 'Not this time') : r.mode === 'zen' ? 'Nicely done' : r.isBest ? 'New best' : 'Tower down';
    // Everything that is paid after the wage, so the total can climb with each line.
    const trophyPay = r.trophies.reduce((n, t) => n + t.pay, 0), later = (r.streak?.pay || 0) + trophyPay + (r.rankUp?.coins || 0);
    const extra = [];
    if (r.streak?.n > 1) extra.push([icon('flame'), `${r.streak.n}-day streak${r.streak.frozen ? ', saved by a freeze' : ''}`, `+${num(r.streak.pay)}`]);
    for (const m of r.missions) extra.push([icon('gift'), mission(m.id).say(m.goal), 'Mission done']);
    if (r.trophies.length) extra.push([icon(metal(Math.max(...r.trophies.map(t => t.pay)))), r.trophies.length > 1 ? `${r.trophies.length} trophies won` : `Trophy: ${r.trophies[0].name}`, `+${num(trophyPay)}`]);
    const main = r.mode === 'challenge'
      ? (won ? (challenge.id < CHALLENGES.length - 1 ? ['nextLevel', 'Next level'] : ['challenges', 'All levels']) : ['restart', 'Try again'])
      : ['restart', 'Build again'];
    const scr = this.set(`<div class="veil"></div><section class="panel result"><div class="body">
      <h2 class="${won || r.isBest ? 'win' : ''}">${title}</h2>
      ${r.mode === 'challenge' ? stars(0, 'huge') : ''}
      <p class="figure" id="figure"><b>0</b> m</p>
      <p class="vs" id="vs">&nbsp;</p>
      <div class="stats"><span><b data-n="${r.floors}">0</b><small>Floors</small></span><span><b data-n="${r.perfects}">0</b><small>Perfects</small></span><span><b data-n="${r.combo}">0</b><small>Best streak</small></span></div>
      <div class="wage"><p class="earn" id="earn">${icon('coins')}<b>+0</b></p><span class="coins">${icon('coin')}<span id="coins">${num(quiet ? s.coins : Math.max(0, s.coins - r.coins - later))}</span></span></div>
      <div class="rankline" id="rank"><span><b>${RANKS[rank][1]}</b><small></small></span>${bar(0)}</div>
      ${this.nextUp(r.next, s.coins - r.coins)}
      <div class="extras" id="extras"></div>
      <div class="acts" id="acts">${canDouble ? `<button class="big gold" data-do="double">${freeDouble ? '' : icon('video')}Double your coins</button>` : ''}
      <button class="go" data-do="${main[0]}">${main[1]}</button>
      <div class="foot"><button data-do="${r.mode === 'challenge' ? 'challenges' : 'shareRun'}">${icon(r.mode === 'challenge' ? 'map' : 'share')}<span>${r.mode === 'challenge' ? 'Levels' : 'Share'}</span></button><button data-do="shop:floors">${icon('floors')}<span>Shop</span></button><button data-do="menu">${icon('home')}<span>Home</span></button></div></div>
      </div></section>`, 'on-panel');
    const audio = this.game.audio, rv = new Reveal(() => this.screen === scr);
    this.root.querySelector('.panel').addEventListener('pointerdown', e => { if (!e.target.closest('button')) rv.skip(); });
    const ease = k => 1 - (1 - k) ** 3;
    if (quiet) rv.skip();
    let last = -1;
    const count = (el, n, pre = '') => k => { const v = Math.round(n * ease(k)); if (v !== last) { last = v; el.textContent = pre + num(v); if (k < 1) { audio.tick(k); this.game.haptic(6); } } };

    if (!await rv.run(180)) return;
    const fig = this.$('#figure b');
    if (!await rv.run(Math.min(1300, 350 + r.metres * 8), count(fig, r.metres))) return;
    if (!quiet) { bump(fig, 1.35); burst(fig, r.isBest ? 30 : 14, r.isBest ? 150 : 100); audio.land('concrete'); this.game.haptic(30); }
    const vs = this.$('#vs');
    if (r.mode !== 'challenge' && r.mode !== 'zen') vs.textContent = r.isBest ? (r.best ? `${num(r.metres - r.best)} m higher than before` : 'Your first record') : `${num(r.best - r.metres)} m short of your best`;
    else if (r.mode === 'challenge' && !won) vs.textContent = `${r.floors} of ${challenge.floors} floors`;
    if (!quiet && r.isBest && r.metres > 20) { audio.fanfare(); confetti(90); fountain(fig, 14); if (!await rv.run(450)) return; }
    if (r.mode === 'challenge') {
      const els = this.root.querySelectorAll('.huge b');
      for (let i = 0; i < 3; i++) if (r.stars & (1 << i)) { els[i].classList.add('on'); if (quiet) continue; els[i].animate([{ transform: 'scale(4) rotate(-50deg)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.3,0,.4,1)' }); audio.star(i); this.game.haptic(40); burst(els[i], 18, 100); if (!await rv.run(300)) return; }
      if (won) vs.textContent = r.stars === 7 ? 'All three stars' : `For the next star: ${starLines(challenge)[r.stars & 2 ? 2 : 1].toLowerCase()}`;
      if (r.stars === 7 && !quiet) confetti(40);
    }
    for (const b of this.root.querySelectorAll('.stats b')) { last = -1; if (!await rv.run(b.dataset.n > 0 ? 260 : 60, count(b, Number(b.dataset.n)))) return; if (!quiet) bump(b, 1.3); }
    const earn = this.$('#earn b');
    last = -1;
    if (!await rv.run(550, count(earn, r.coins * (r.doubled ? 2 : 1), '+'))) return;
    if (!quiet) { bump(this.$('#earn'), 1.25); burst(earn, 14, 70); audio.coin(); this.game.haptic(25); fly(this.$('#earn .i'), this.$('.wage .coins .i'), 10, k => { audio.tick(k); bump(this.$('.wage .coins'), 1.14); }); if (!await rv.run(420)) return; this.countCoins(s.coins - later); }
    const up = this.$('.nextup');
    if (up) {
      const from = up.querySelector('.bar i').style.transform;
      up.outerHTML = this.nextUp(r.next, s.coins);
      if (!quiet) { const i = this.$('.nextup .bar i'); i.animate([{ transform: from }, { transform: i.style.transform }], { duration: 450, easing: 'ease-out' }); if (this.$('.nextup.can')) burst(this.$('.nextup'), 10, 80); if (!await rv.run(300)) return; }
    }

    // The bar fills from where the last run left it, through a promotion if there was one.
    const line = this.$('#rank'), fill = line.querySelector('.bar i'), label = line.querySelector('small'), name = line.querySelector('b');
    if (!await rv.run(650, k => {
      const m = r.metresBefore + (r.metresAfter - r.metresBefore) * ease(k), i = rankAt(m), next = RANKS[i + 1];
      name.textContent = RANKS[i][1];
      fill.style.transform = `scaleX(${next ? (m - RANKS[i][0]) / (next[0] - RANKS[i][0]) : 1})`;
      label.textContent = next ? `${num(next[0] - m)} m to ${next[1]}` : `${num(m)} m built`;
    })) return;
    let paid = 0;
    for (const [ic, text, pay] of extra.slice(0, innerHeight > 760 ? 3 : 2)) {
      const d = document.createElement('p');
      d.innerHTML = `${ic}<span>${text}</span><b>${pay[0] === '+' ? icon('coin') : ''}${pay}</b>`;
      this.$('#extras').append(d);
      d.animate([{ opacity: 0, transform: 'translateX(-20px)' }, { opacity: 1, transform: 'none' }], 200);
      if (!quiet) { audio.coin(); this.game.haptic(15); if (pay[0] === '+') { paid += Number(pay.replace(/\D/g, '')); this.countCoins(Math.min(s.coins, s.coins - later + paid)); } }
      if (!await rv.run(260)) return;
    }
    if (!quiet) this.countCoins(s.coins - (r.rankUp?.coins || 0));
    if (r.rankUp && !quiet) { await rv.run(250); if (this.screen === scr) await this.reward({ title: `Promoted: ${RANKS[r.rankUp.rank][1]}`, line: `${num(r.metresAfter)} m built in total`, coins: r.rankUp.coins, art: icon('crown') }); }
  }

  // A full-screen pay-off, over whatever is showing. The art lands fast (with `open` it shakes and
  // bursts open first), the number counts up, and only then does the button appear.
  reward({ title, line = '', coins: n = 0, art, open = '', img, button = 'Collect' }) {
    return new Promise(done => {
      const el = document.createElement('div');
      el.className = 'reward';
      el.innerHTML = `<div class="rays"></div><div class="art">${img ? pic(img) : art}</div><h2>${title}</h2>${n ? `<p class="figure">${icon('coin')}<b>0</b></p>` : ''}${line ? `<p class="ask">${line}</p>` : ''}<div class="slot"></div>`;
      document.body.append(el);
      const audio = this.game.audio, a = el.querySelector('.art');
      const rv = new Reveal(() => el.isConnected);
      el.addEventListener('pointerdown', e => { if (!e.target.closest('button')) rv.skip(); });
      if (!calm()) a.animate([{ transform: 'scale(0) rotate(-12deg)' }, { transform: 'scale(1.15) rotate(3deg)', offset: 0.7 }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
      audio.fanfare();
      this.game.haptic(50);
      (async () => {
        await rv.run(240);
        if (open) {
          if (!calm() && !rv.skipped) a.animate([0, -9, 9, -11, 11, -8, 0].map((d, i) => ({ transform: `rotate(${d}deg) scale(${1 + i * 0.03})` })), { duration: 380 });
          for (let i = 0; i < 4; i++) { audio.tick(i / 4); this.game.haptic(12); await rv.run(95); }
          a.innerHTML = open;
          bump(a, 1.45);
          audio.weld();
          this.game.haptic(70);
        }
        burst(a, 34, 230); confetti(60);
        if (n) fountain(a, Math.min(26, 8 + Math.round(n / 20)));
        if (n) { const b = el.querySelector('.figure b'); let last = -1; await rv.run(600, k => { const v = Math.round(n * (1 - (1 - k) ** 3)); if (v !== last) { last = v; b.textContent = num(v); audio.tick(k); } }); bump(b, 1.3); audio.coin(); this.game.haptic(30); }
        const btn = document.createElement('button');
        btn.className = 'go';
        btn.textContent = button;
        el.querySelector('.slot').append(btn);
        btn.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], 160);
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          if (n && this.$('#coins')) { fly(btn, this.$('#coins'), 14, () => { audio.tick(1); bump(this.$('#coins').parentElement, 1.14); }); await wait(420); }
          el.animate([{ opacity: 1 }, { opacity: 0 }], 160).onfinish = () => { el.remove(); this.countCoins(); done(); };
        });
      })();
    });
  }
}
