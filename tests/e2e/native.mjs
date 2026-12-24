// The iOS app's web side, tested without a Mac: boots the built game in a phone-sized browser with a
// stand-in for the native bridge, so the real Capacitor and AdMob JavaScript runs against fake ads.
//   npm run build && node tests/e2e/native.mjs [folder for screenshots] [part]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.argv[2];
const ONLY = process.argv[3]; // portrait, landscape or purchases: just that part
const PORT = 4322;
const server = await preview({ preview: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

// Runs in the page before the game: answers native calls the way the iOS plugins do.
function fakeIOS({ save, adMode, noPrices }) {
  const calls = (window.__calls = []);
  const listeners = {};
  window.__fake = { adMode, owned: [], refund: () => { window.__fake.owned = []; emit('owned', { ids: [] }); } };
  const emit = (name, data = {}) => (listeners[name] || []).forEach(cb => cb(data));
  const method = (name, rtype = 'promise') => ({ name, rtype });
  const plugin = (name, methods) => ({ name, methods: [...methods.map(m => method(m)), method('addListener', 'callback'), method('removeListener', 'callback')] });
  const info = { status: 'OBTAINED', isConsentFormAvailable: true, canRequestAds: true, privacyOptionsRequirementStatus: 'REQUIRED' };
  const store = { save };
  const native = {
    'Preferences.get': o => ({ value: store[o.key] ?? null }),
    'Preferences.set': o => { store[o.key] = o.value; },
    'Preferences.remove': o => { delete store[o.key]; },
    'AdMob.requestConsentInfo': () => ({ ...info, status: 'REQUIRED' }),
    'AdMob.showConsentForm': () => info,
    'AdMob.trackingAuthorizationStatus': () => ({ status: 'notDetermined' }),
    'AdMob.showInterstitial': () => { setTimeout(() => { emit('interstitialAdShowed'); setTimeout(() => emit('interstitialAdDismissed'), 300); }, 50); },
    'AdMob.showRewardVideoAd': () => new Promise(res => setTimeout(() => {
      emit('onRewardedVideoAdShowed');
      if (window.__fake.adMode === 'watch') { emit('onRewardedVideoAdReward', { type: 'coins', amount: 1 }); res({ type: 'coins', amount: 1 }); }
      setTimeout(() => emit('onRewardedVideoAdDismissed'), 300);
    }, 50)),
    'Store.products': o => ({ products: noPrices ? [] : o.ids.map(id => ({ id, price: { weapons: '$2.98', stages: '$2.98', noads: '$1.99', everything: '$3.98' }[id.split('.').pop()] })) }),
    'Store.owned': () => ({ ids: window.__fake.owned }),
    'Store.buy': o => {
      if (window.__fake.buyMode === 'cancel') return { status: 'cancelled', ids: window.__fake.owned };
      window.__fake.owned = [...window.__fake.owned, o.id];
      return { status: 'bought', ids: window.__fake.owned };
    },
    'Store.restore': () => ({ status: 'done', ids: window.__fake.owned }),
    'Filesystem.writeFile': o => ({ uri: 'file:///cache/' + o.path }),
  };
  window.__store = store;
  window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
  window.Capacitor = {
    isNativePlatform: () => true,
    PluginHeaders: [
      plugin('AdMob', ['initialize', 'requestConsentInfo', 'showConsentForm', 'showPrivacyOptionsForm', 'trackingAuthorizationStatus', 'requestTrackingAuthorization', 'prepareRewardVideoAd', 'showRewardVideoAd', 'prepareInterstitial', 'showInterstitial']),
      plugin('Preferences', ['get', 'set', 'remove']), plugin('Haptics', ['impact']), plugin('Share', ['share']), plugin('Filesystem', ['writeFile']), plugin('App', []), plugin('Store', ['products', 'owned', 'buy', 'restore']),
    ],
    nativePromise: async (p, m, o) => { calls.push({ call: `${p}.${m}`, o }); return (await native[`${p}.${m}`]?.(o)) ?? {}; },
    nativeCallback: (p, m, o, cb) => {
      if (m === 'addListener') (listeners[o.eventName] ??= []).push(cb);
      else if (m === 'removeListener') listeners[o.eventName] = (listeners[o.eventName] || []).filter(f => f !== cb);
      return 'cb';
    },
  };
}

async function open({ width, height, insets, save, adMode = 'watch', noPrices = false }) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
  await page.addInitScript(fakeIOS, { save: JSON.stringify(save), adMode, noPrices });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForFunction(() => window.__game?.state === 'menu' && !document.getElementById('loading'), null, { timeout: 120000 });
  // Software rendering is slow: stop the draw loop and draw only the frames that get looked at.
  await page.evaluate(() => window.__game.renderer.setAnimationLoop(null));
  const ev = (f, a) => page.evaluate(f, a);
  const shot = async name => { if (!SHOTS) return; await ev(() => { for (let i = 0; i < 3; i++) window.__game.frame(); }); await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
  const start = async (act, data = {}) => { await ev(([a, d]) => window.__game.ui.handle(a, d), [act, data]); await ev(() => { window.__game.intro = null; }); };
  const finish = share => ev(share => { const g = window.__game; g.knocked = Math.floor(g.totalBlocks * share); g.score = 900; g.finishLevel(); }, share);
  const count = name => ev(n => window.__calls.filter(c => c.call === n).length, name);
  return { page, errors, ev, shot, start, finish, count };
}

const SAVE = { level: 9, coins: 5, seenTutorial: true, newsSeen: 'gauntlet-1', lastVisit: Date.now(), stats: { shots: 50, blocks: 900 } };

async function portrait() {
  const t = await open({ width: 402, height: 874, insets: { top: 62, bottom: 34, left: 0, right: 0 }, save: SAVE });
  const { page, ev, shot, start, finish, count } = t;
  const coins = () => ev(() => window.__game.save.coins);
  const offer = act => page.locator(`.modal [data-act="${act}"]:visible`);

  assert.equal(await ev(() => window.__game.save.level), 9, 'the save comes back from native storage');
  await page.waitForFunction(() => window.__calls.some(c => c.call === 'AdMob.prepareInterstitial'));
  const order = await ev(() => window.__calls.map(c => c.call).filter(c => c.startsWith('AdMob.')));
  assert.deepEqual(order, ['AdMob.requestConsentInfo', 'AdMob.showConsentForm', 'AdMob.trackingAuthorizationStatus', 'AdMob.requestTrackingAuthorization', 'AdMob.initialize', 'AdMob.prepareRewardVideoAd', 'AdMob.prepareInterstitial'], 'consent and tracking are asked before the ad SDK starts');
  await shot('menu');

  // Daily spin, then one bonus spin for an ad.
  await start('spin-open');
  await start('spin-go');
  await offer('ad-spin').click({ timeout: 15000 });
  await page.waitForFunction(() => window.__game.save.spin.bonus && document.querySelector('[data-act="reward-spin"]'));
  assert.match(await page.locator('.reward h2').innerText(), /bonus spin/i);
  await page.waitForTimeout(900);
  await shot('reward-spin');
  await start('reward-spin');
  assert.equal(await ev(() => window.__game.ui.spinning && !window.__game.save.spin.bonus), true, 'the bonus spin starts by itself and is used up');
  await page.waitForFunction(() => !window.__game.ui.spinning, null, { timeout: 15000 });

  // Double coins, once per result.
  await start('play', { level: 3 });
  await ev(() => { const g = window.__game; g.score = 4321; g.ui.tick(1); g.ui.tick(1); });
  assert.equal(await page.locator('.score').innerText(), '4,321');
  await start('play', { level: 3 });
  assert.equal(await page.locator('.score').innerText(), '0', 'a new level starts from 0');
  await shot('hud');
  // The score adds up from 0, then the stars and coins land; the main button works all along.
  await ev(() => {
    window.__seen = [];
    const watch = () => { const b = document.querySelector('.rs-score b'); if (b) window.__seen.push([b.textContent, document.querySelectorAll('.star.on').length, document.querySelector('.rs-coins .n').textContent]); if (window.__seen.length < 900) requestAnimationFrame(watch); };
    watch();
  });
  await finish(1);
  assert.ok(await page.locator('[data-act="next"]').isVisible());
  const total = await ev(() => window.__game.ui.lastResult);
  const n = x => x.toLocaleString('en-US');
  await page.waitForFunction(() => document.querySelectorAll('.star.on').length === 3 && !document.querySelector('.later'), null, { timeout: 20000 });
  const seen = await ev(() => window.__seen);
  assert.deepEqual(seen[0], ['0', 0, '+0'], 'nothing is given away at the start');
  const scores = seen.map(x => Number(x[0].replaceAll(',', '')));
  assert.ok(new Set(scores).size > 5 && scores.every((v, i) => !i || v >= scores[i - 1]), 'the score climbs');
  assert.deepEqual(seen.at(-1), [n(total.finalScore), 3, `+${n(total.coins)}`], 'and ends on the real numbers');
  await shot('result');
  await start('shop', { back: 'result' });
  await start('back', { back: 'result' });
  assert.equal(await page.locator('.rs-score b').innerText(), n(total.finalScore), 'coming back does not count again');
  const before = await coins();
  const won = await ev(() => window.__game.ui.lastResult.coins);
  await offer('ad-double').click();
  await page.waitForFunction(() => window.__game.ui.lastResult.doubled);
  assert.equal(await coins(), before + won, 'the ad pays the level coins again');
  const shown = (won * 2).toLocaleString('en-US');
  await page.waitForFunction(t => document.querySelector('.rw-count.done b')?.textContent === t, shown, { timeout: 15000 });
  await shot('reward-coins');
  await start('reward-double');
  assert.equal(await page.locator('[data-act="ad-double"]').count(), 0, 'the offer is gone once used');

  // A tap on the card finishes the count at once.
  await start('retry');
  await finish(1);
  await page.locator('.rs-score').click();
  await page.waitForFunction(() => document.querySelectorAll('.star.on').length === 3 && !document.querySelector('.later'), null, { timeout: 2500 });
  assert.equal(await page.locator('.rs-score b').innerText(), n(await ev(() => window.__game.ui.lastResult.finalScore)));

  // Buying in the shop leaves the list where it was.
  await ev(() => { const s = window.__game.save; s.coins = 50000; s.level = 30; });
  await start('shop', { tab: 'arsenal', back: 'result' });
  const top = () => ev(() => document.querySelector('.shop-list').scrollTop);
  const buyWeapon = async id => {
    await page.locator(`[data-act="buy-proj"][data-id="${id}"]`).scrollIntoViewIfNeeded();
    const was = await top();
    await page.locator(`[data-act="buy-proj"][data-id="${id}"]`).click();
    await page.locator('.reward button').click();
    assert.equal(await top(), was, 'the list has not moved');
  };
  for (const id of ['wrecker', 'bomb', 'cluster', 'drill']) await buyWeapon(id);
  assert.equal(await page.locator('button.slot').count(), 4, 'new weapons go into free slots');
  await buyWeapon('meteor');
  assert.ok(await top() > 100);
  await shot('loadout-swap');
  await page.locator('button.slot[data-id="bomb"]').click();
  assert.deepEqual(await ev(() => window.__game.save.loadout), ['wrecker', 'meteor', 'cluster', 'drill'], 'a sixth weapon swaps in for the one tapped');
  await shot('loadout');
  await start('shop', { tab: 'upgrades', back: 'result' });
  await page.locator('[data-act="buy-up"]').last().scrollIntoViewIfNeeded();
  const upTop = await top();
  await page.locator('[data-act="buy-up"]').last().click();
  assert.ok(upTop > 0);
  assert.equal(await top(), upTop, 'nor after an upgrade');

  // A star chest: the button comes once the coins have counted up.
  await ev(() => { window.__game.save.chest.ready = 1; });
  await start('chest', { back: 'result' });
  assert.equal(await page.locator('.chest-open [data-act="back"]').isVisible(), false);
  await page.locator('.chest-open [data-act="back"]').waitFor({ state: 'visible', timeout: 8000 });
  assert.match(await page.locator('.loot .n').innerText(), /^\+[\d,]{2,}/);

  // Rescue with an ad when the player can't afford it.
  await start('retry');
  await ev(() => { window.__game.save.coins = 0; });
  await finish(await ev(() => window.__game.levelData.target - 0.05));
  await shot('rescue');
  assert.equal(await page.locator('[data-act="rescue-yes"]').count(), 0, 'no coin button without the coins');
  const shots = await ev(() => window.__game.shotsLeft);
  await offer('ad-rescue').click();
  await page.waitForSelector('[data-act="reward-shots"]');
  await page.waitForTimeout(900);
  await shot('reward-shots');
  await start('reward-shots');
  await page.waitForFunction(() => window.__game.state === 'playing');
  assert.equal(await ev(() => window.__game.shotsLeft), shots + 2, 'the ad gives two shots');

  // Closing the ad early pays nothing.
  await finish(1);
  await ev(() => { window.__fake.adMode = 'skip'; });
  const c2 = await coins();
  await offer('ad-double').click();
  await page.waitForFunction(() => !window.__game.ui.adBusy);
  assert.equal(await coins(), c2, 'a skipped ad pays nothing');

  // Interstitials have their own check in landscape() below.
  assert.equal(await count('AdMob.showInterstitial'), 0, 'none so far: the limits hold it back');

  await start('settings');
  await shot('settings');
  assert.equal(await offer('ad-privacy').count(), 1, 'privacy choices are offered where required');
  assert.equal(await page.locator('.modal [data-act="fullscreen"]').count(), 0);

  await ev(() => { window.__game.ui.lastResult ??= {}; return window.__game.ui.share(); });
  const shared = await ev(() => window.__calls.findLast(c => c.call === 'Share.share').o);
  assert.match(shared.text, /https:\/\/charkwayteow1\.github\.io\/physics-mayhem\//, 'shared links are public ones');

  await page.waitForFunction(() => JSON.parse(window.__store.save).stats.levelsCleared > 0, null, { timeout: 5000 });
  assert.deepEqual(t.errors, []);
}

async function landscape() {
  // A clock that can be wound forward, to get past the interstitial limits.
  const t = await open({ width: 874, height: 402, insets: { top: 0, bottom: 21, left: 62, right: 62 }, save: { ...SAVE, spin: { date: 'x' } }, noPrices: true });
  const { page, ev, shot, start, finish, count } = t;
  await page.waitForFunction(() => window.__calls.some(c => c.call === 'AdMob.prepareInterstitial'));
  await shot('land-menu');
  // The store before the products exist at Apple: it is drawn once and stays still.
  await ev(() => { window.__drawn = 0; const ui = window.__game.ui, show = ui.showShop; ui.showShop = function (...a) { window.__drawn++; return show.apply(this, a); }; });
  await start('shop', { tab: 'store' });
  await page.waitForTimeout(500);
  assert.equal(await ev(() => window.__drawn), 1);
  assert.match(await page.locator('.store-note').innerText(), /reached/);
  await start('play', { level: 9 });
  await shot('land-hud');
  const box = await page.locator('.hud-left').boundingBox();
  assert.ok(box.x >= 62, 'the HUD clears the notch in landscape');
  for (let i = 0; i < 3; i++) { await finish(1); if (i < 2) await start('retry'); }
  await shot('land-result');
  assert.equal(await count('AdMob.showInterstitial'), 0, 'no interstitial in the first minutes');
  await ev(() => { const real = Date.now; Date.now = () => real() + 130000; });
  await start('next');
  assert.equal(await count('AdMob.showInterstitial'), 1, 'one interstitial between levels');
  assert.equal(await ev(() => window.__game.state), 'playing', 'then the next level starts');
  assert.deepEqual(t.errors, []);
}

async function purchases() {
  const t = await open({ width: 402, height: 874, insets: { top: 62, bottom: 34, left: 0, right: 0 }, save: { ...SAVE, level: 2, missions: { date: '2020-01-01', list: [{ type: 'blocks', n: 10, progress: 10, claimed: false, reward: 300 }] } } });
  const { page, ev, shot, start, finish, count } = t;
  const buy = name => page.locator(`[data-act="store-buy"][data-id$=".${name}"]`);
  const row = name => page.locator('.shop-item', { hasText: name }).locator('button');
  await page.waitForSelector('.store-link:visible');
  assert.match(await page.locator('.store-link:visible').innerText(), /remove ads\s*\$1\.99/i);
  assert.equal(await page.locator('[data-act="gauntlet"]').count(), 0, 'the gauntlet is locked at level 2');
  await shot('store-menu');

  // Yesterday's finished mission was paid on opening. The menu says so until the first tap.
  assert.equal(await ev(() => window.__game.save.coins), 305);
  assert.match(await page.locator('.pay-strip').innerText(), /300 coins/);
  assert.match(await page.locator('.menu-stats').innerText(), /305/);

  // Backing out of Apple's sheet buys nothing.
  await start('shop', { tab: 'store' });
  assert.equal(await ev(() => window.__game.save.missions.paid), 0);
  await shot('store');
  await ev(() => { window.__fake.buyMode = 'cancel'; });
  await buy('weapons').click();
  await page.waitForFunction(() => !window.__game.ui.storeBusy);
  assert.equal(await buy('weapons').innerText(), '$2.98');
  await ev(() => { window.__fake.buyMode = 'ok'; });

  // Weapons bought from a paused level are loaded at once.
  await start('play', { level: 2 });
  await start('pause');
  await start('shop', { tab: 'arsenal', back: 'pause' });
  await shot('store-arsenal');
  await page.locator('.store-link').click();
  await buy('weapons').click();
  await page.waitForSelector('.reward');
  await page.waitForTimeout(900);
  await shot('store-bought');
  await page.locator('.reward button').click();
  await start('resume');
  await ev(() => window.__game.selectProjectile('meteor'));
  assert.equal(await ev(() => window.__game.selected), 'meteor', 'every weapon can be fired');
  assert.equal(await ev(() => !!window.__game.save.unlocked.meteor), false, 'the save does not record the purchase');

  // Stages: any of the first hundred, and progress stays where it was.
  await start('menu');
  await start('levels');
  assert.equal(await page.locator('.lvl-cell:not(.locked)').count(), 2);
  await page.locator('.store-link').click();
  await buy('stages').click();
  await page.locator('.reward button').click();
  assert.equal(await page.locator('[data-act="gauntlet"]').count(), 1, 'the modes are open');
  await start('levels');
  assert.equal(await page.locator('.lvl-cell:not(.locked)').count(), 100);
  await shot('store-levels');
  await page.locator('.lvl-cell[data-level="37"]').click();
  await page.waitForFunction(() => window.__game.levelNum === 37 && window.__game.state === 'playing');
  await finish(1);
  assert.equal(await ev(() => window.__game.save.level), 2, 'skipping ahead keeps your place');

  // No ads: the bonus stays, free, and no ad is shown.
  await start('shop', { tab: 'store', back: 'result' });
  await buy('noads').click();
  await page.locator('.reward button').click();
  assert.match(await page.locator('[data-act="ad-double"]').innerText(), /^FREE/);
  await shot('store-free-bonus');
  const ads = await count('AdMob.showRewardVideoAd');
  await page.locator('[data-act="ad-double"]').click();
  await page.waitForFunction(() => window.__game.ui.lastResult.doubled);
  assert.equal(await count('AdMob.showRewardVideoAd'), ads, 'no ad was played');
  await start('shop', { tab: 'store' });
  assert.equal(await row('Everything').innerText(), 'OWNED', 'all three together are everything');
  await shot('store-owned');
  await ev(() => { window.__toasts = []; const ui = window.__game.ui, toast = ui.toast; ui.toast = function (t, c) { window.__toasts.push(t); toast.call(this, t, c); }; });
  await page.locator('[data-act="store-restore"]').click();
  await page.waitForFunction(() => window.__toasts.includes('Purchases restored'));
  assert.equal(await ev(() => { window.__game.ui.toast('Seen?'); return getComputedStyle(document.querySelector('.toast-layer').lastChild).visibility; }), 'visible', 'messages show above an open screen');

  // A refund puts it all back.
  await ev(() => window.__fake.refund());
  assert.equal(await buy('everything').innerText(), '$3.98');
  assert.equal(await ev(() => window.__game.ui.game && window.__game.charges && document.querySelectorAll('.store .maxed').length), 0);
  await start('levels');
  assert.equal(await page.locator('.lvl-cell:not(.locked)').count(), 2);
  assert.deepEqual(t.errors, []);
}

try {
  const parts = { portrait, landscape, purchases };
  await Promise.all((ONLY ? [ONLY] : Object.keys(parts)).map(k => parts[k]()));
  console.log('iOS web layer: all checks passed');
} finally {
  await browser.close();
  await server.close();
}
