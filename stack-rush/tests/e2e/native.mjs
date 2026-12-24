// The iOS app's web side, tested without a Mac: boots the built game in a phone-sized browser with a
// stand-in for the native bridge, so the real Capacitor and AdMob JavaScript runs against fake ads.
//   npm run build && npm run test:e2e:ios
import assert from 'node:assert/strict';
import { open, start, stop } from './page.mjs';

// Runs in the page before the game: answers native calls the way the iOS plugins do.
function fakeIOS({ save, adMode = 'watch', noPrices }) {
  const calls = (window.__calls = []), listeners = {}, store = (window.__store = { save });
  const emit = (name, data = {}) => (listeners[name] || []).forEach(cb => cb(data));
  const fake = (window.__fake = { adMode, owned: [], refund: () => { fake.owned = []; emit('owned', { ids: [] }); } });
  const method = (name, rtype = 'promise') => ({ name, rtype });
  const plugin = (name, methods) => ({ name, methods: [...methods.map(m => method(m)), method('addListener', 'callback'), method('removeListener', 'callback')] });
  const info = { status: 'OBTAINED', isConsentFormAvailable: true, canRequestAds: true, privacyOptionsRequirementStatus: 'REQUIRED' };
  const PRICES = { floors: '$2.98', challenges: '$2.98', noads: '$1.99', everything: '$3.98' };
  const native = {
    'Preferences.get': o => ({ value: store[o.key] ?? null }),
    'Preferences.set': o => { store[o.key] = o.value; },
    'AdMob.requestConsentInfo': () => ({ ...info, status: 'REQUIRED' }),
    'AdMob.showConsentForm': () => info,
    'AdMob.trackingAuthorizationStatus': () => ({ status: 'notDetermined' }),
    'AdMob.showInterstitial': () => { setTimeout(() => { emit('interstitialAdShowed'); setTimeout(() => emit('interstitialAdDismissed'), 200); }, 50); },
    'AdMob.showRewardVideoAd': () => new Promise(res => setTimeout(() => {
      emit('onRewardedVideoAdShowed');
      if (fake.adMode === 'watch') { emit('onRewardedVideoAdReward', { type: 'coins', amount: 1 }); res({ type: 'coins', amount: 1 }); }
      setTimeout(() => emit('onRewardedVideoAdDismissed'), 200);
    }, 50)),
    'Store.products': o => ({ products: noPrices ? [] : o.ids.map(id => ({ id, price: PRICES[id.split('.').pop()] })) }),
    'Store.owned': () => ({ ids: fake.owned }),
    'Store.buy': o => {
      if (fake.buyMode === 'cancel') return { status: 'cancelled', ids: fake.owned };
      fake.owned = [...fake.owned, o.id];
      return { status: 'bought', ids: fake.owned };
    },
    'Store.restore': () => ({ status: 'done', ids: fake.owned }),
    'Filesystem.writeFile': o => ({ uri: 'file:///cache/' + o.path }),
  };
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

const PHONE = { width: 402, height: 874, insets: { top: 62, bottom: 34, left: 0, right: 0 } };
async function phone(save, options = {}) {
  const t = await open({ ...PHONE, before: fakeIOS, arg: { save: JSON.stringify(save), ...options } });
  t.count = name => t.ev(n => window.__calls.filter(c => c.call === n).length, name);
  t.collect = async title => {
    await t.page.waitForFunction(re => new RegExp(re, 'i').test(document.querySelector('.reward h2')?.textContent), title);
    await t.page.locator('.slot button').click({ timeout: 8000 });
    await t.page.waitForFunction(() => !document.querySelector('.reward'));
  };
  // Builds a few floors, then loses every heart.
  t.crash = (skill = 0.05, floors = 14) => t.ev(([skill, floors]) => {
    run(40, { skill, until: `game.sim.blocks.length >= ${floors}` });
    for (let i = 0; i < 9 && game.state === 'play'; i++) { run(3, { until: "game.sim.block?.state === 'hanging'" }); game.sim.block.x = 9; game.press(); run(1.5); }
    return run(8, { until: "!['play', 'falling'].includes(game.state)" });
  }, [skill, floors]);
  return t;
}
const SAVE = { coins: 5, seen: { drop: true, brace: true }, stats: { best: 88, runs: 4 } };

async function ads() {
  const t = await phone(SAVE), { page, ev, tap, count, crash, collect } = t, coins = () => ev(() => game.save.coins);
  assert.match(await page.locator('.tag').innerText(), /88 m/, 'the save comes back from native storage');
  await page.waitForFunction(() => window.__calls.some(c => c.call === 'AdMob.prepareInterstitial'));
  const order = await ev(() => window.__calls.map(c => c.call).filter(c => c.startsWith('AdMob.')));
  assert.deepEqual(order, ['AdMob.requestConsentInfo', 'AdMob.showConsentForm', 'AdMob.trackingAuthorizationStatus', 'AdMob.requestTrackingAuthorization', 'AdMob.initialize', 'AdMob.prepareRewardVideoAd', 'AdMob.prepareInterstitial'], 'consent and tracking are asked before the ad SDK starts');

  // The daily gift, doubled once.
  await tap('[data-do="today"]');
  await tap('[data-do="gift"]');
  await collect('daily gift');
  assert.equal(await coins(), 65);
  await tap('[data-do="doubleGift"]');
  await collect('gift doubled');
  assert.equal(await coins(), 125);
  assert.equal(await page.locator('[data-do="doubleGift"]').count(), 0);
  await tap('[data-do="back"]');

  // Keep building after a fall, once per run.
  await tap('.go');
  assert.equal(await crash(), 'offer');
  const before = await ev(() => game.sim.metres);
  await tap('[data-do="keep:ad"]');
  await page.waitForFunction(() => game.state === 'play');
  assert.deepEqual(await ev(() => [game.sim.metres, game.sim.over]), [before, false]);
  assert.equal(await crash(0.05, 18), 'results');

  // Double coins, once per result; a skipped ad pays nothing.
  await page.waitForTimeout(300);
  await page.locator('#figure').click();
  await ev(() => { __fake.adMode = 'skip'; });
  const c = await coins(), won = await ev(() => game.result.coins);
  await tap('[data-do="double"]');
  await page.waitForTimeout(700);
  assert.equal(await coins(), c);
  await ev(() => { __fake.adMode = 'watch'; });
  await tap('[data-do="double"]');
  await collect('coins doubled');
  assert.equal(await coins(), c + won);
  assert.equal(await page.locator('[data-do="double"]').count(), 0);
  assert.equal(await page.locator('#earn b').innerText(), `+${(won * 2).toLocaleString('en-US')}`);

  await tap('[data-do="shareRun"]');
  await page.waitForFunction(() => window.__calls.some(x => x.call === 'Share.share'));
  assert.match(await ev(() => window.__calls.find(x => x.call === 'Share.share').o.files[0]), /sway-heights\.jpg/);
  await page.waitForFunction(() => JSON.parse(window.__store.save).stats.runs === 5, null, { timeout: 5000 });
  assert.deepEqual(t.errors, []);
  await t.close();
}

// Full-screen ads: never early, never during a run, one between runs once the limits are past.
async function interstitials() {
  const t = await phone({ ...SAVE, stats: { best: 88, runs: 40 } }), { ev, tap, count, page } = t;
  const over = async () => { await ev(() => { game.sim.finish(); game.finish(); }); };
  await page.waitForFunction(() => window.__calls.some(c => c.call === 'AdMob.prepareInterstitial'));
  await tap('.go');
  for (let i = 0; i < 3; i++) { await t.run(4, { skill: 0.05 }); await over(); await tap('[data-do="restart"]'); await page.waitForFunction(() => game.state === 'play'); }
  assert.equal(await count('AdMob.showInterstitial'), 0, 'none in the first minutes');
  await over();
  await ev(() => { const real = Date.now; Date.now = () => real() + 200000; });
  await tap('[data-do="restart"]');
  await page.waitForFunction(() => game.state === 'play');
  assert.equal(await count('AdMob.showInterstitial'), 1, 'one between runs, then the next run starts');
  assert.deepEqual(t.errors, []);
  await t.close();
}

async function purchases() {
  const t = await phone(SAVE), { page, ev, tap, count, collect } = t;
  const store = async () => { await ev(() => game.ui.shop('store')); };
  await store();
  assert.deepEqual(await page.locator('.store .buy').allInnerTexts(), ['$3.98', '$2.98', '$2.98', '$1.99']);
  await ev(() => { __fake.buyMode = 'cancel'; });
  await tap('[data-do$=".floors"]');
  await page.waitForTimeout(300);
  assert.deepEqual(await ev(() => [game.save.floors.length, document.querySelector('[data-do$=".floors"]').disabled]), [1, false], 'backing out buys nothing');
  await ev(() => { __fake.buyMode = ''; });
  await tap('[data-do$=".floors"]');
  await collect('all floors');
  await ev(() => game.ui.shop('floors'));
  await tap('#floor-garden');
  assert.deepEqual(await ev(() => [game.save.loadout.includes('garden'), game.save.floors.length]), [true, 1], 'usable at once, and not written into the save');
  await store();
  await tap('[data-do$=".challenges"]');
  await collect('all challenges');
  await ev(() => game.ui.challenges());
  assert.equal(await page.locator('.levels .shut').count(), 0);
  await store();
  await tap('[data-do$=".noads"]');
  await collect('no more ads');
  assert.equal(await page.locator('.store .state.on').count(), 4, 'all three together are everything');

  // No ads: the bonus stays, free, and no ad is shown.
  await ev(() => { game.play('endless'); });
  await t.run(20, { skill: 0.05, until: 'game.sim.coins > 30' });
  await ev(() => { game.sim.finish(); game.finish(); });
  await tap('[data-do="double"]');
  await collect('coins doubled');
  assert.equal(await count('AdMob.showRewardVideoAd'), 0);

  // A refund takes everything back, and restoring says so.
  await ev(() => __fake.refund());
  await store();
  assert.equal(await page.locator('.store .state.on').count(), 0);
  await tap('[data-do="restore"]');
  await page.waitForFunction(() => /nothing to restore/i.test(document.getElementById('note').textContent));
  assert.deepEqual(t.errors, []);
  await t.close();
}

// Before the products exist at Apple, or offline: the tab is drawn once and stays still.
async function noPrices() {
  const t = await phone(SAVE, { noPrices: true }), { page, ev } = t;
  await ev(() => { window.__drawn = 0; const ui = game.ui, show = ui.shopStore; ui.shopStore = function () { window.__drawn++; return show.apply(this); }; ui.shop('store'); });
  await page.waitForTimeout(800);
  assert.equal(await ev(() => window.__drawn), 1);
  assert.match(await page.locator('#note').innerText(), /could not be loaded/);
  assert.deepEqual(t.errors, []);
  await t.close();
}

const parts = { ads, interstitials, purchases, noPrices }, only = process.argv[2];
await start();
try {
  for (const [name, part] of Object.entries(parts)) if (!only || only === name) { await part(); console.log('ok', name); }
} finally { await stop(); }
