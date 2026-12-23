// The iOS app's web side, tested without a Mac: boots the built game in a phone-sized browser with a
// stand-in for the native bridge, so the real Capacitor and AdMob JavaScript runs against fake ads.
//   npm run build && node tests/e2e/native.mjs [folder for screenshots]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.argv[2];
const PORT = 4322;
const server = await preview({ preview: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

// Runs in the page before the game: answers native calls the way the iOS plugins do.
function fakeIOS({ save, adMode }) {
  const calls = (window.__calls = []);
  const listeners = {};
  window.__fake = { adMode };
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
    'Filesystem.writeFile': o => ({ uri: 'file:///cache/' + o.path }),
  };
  window.__store = store;
  window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
  window.Capacitor = {
    isNativePlatform: () => true,
    PluginHeaders: [
      plugin('AdMob', ['initialize', 'requestConsentInfo', 'showConsentForm', 'showPrivacyOptionsForm', 'trackingAuthorizationStatus', 'requestTrackingAuthorization', 'prepareRewardVideoAd', 'showRewardVideoAd', 'prepareInterstitial', 'showInterstitial']),
      plugin('Preferences', ['get', 'set', 'remove']), plugin('Haptics', ['impact']), plugin('Share', ['share']), plugin('Filesystem', ['writeFile']), plugin('App', []),
    ],
    nativePromise: async (p, m, o) => { calls.push({ call: `${p}.${m}`, o }); return (await native[`${p}.${m}`]?.(o)) ?? {}; },
    nativeCallback: (p, m, o, cb) => {
      if (m === 'addListener') (listeners[o.eventName] ??= []).push(cb);
      else if (m === 'removeListener') listeners[o.eventName] = (listeners[o.eventName] || []).filter(f => f !== cb);
      return 'cb';
    },
  };
}

async function open({ width, height, insets, save, adMode = 'watch' }) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
  await page.addInitScript(fakeIOS, { save: JSON.stringify(save), adMode });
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
  await shot('hud');
  await finish(1);
  await shot('result');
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
  const t = await open({ width: 874, height: 402, insets: { top: 0, bottom: 21, left: 62, right: 62 }, save: { ...SAVE, spin: { date: 'x' } } });
  const { page, ev, shot, start, finish, count } = t;
  await page.waitForFunction(() => window.__calls.some(c => c.call === 'AdMob.prepareInterstitial'));
  await shot('land-menu');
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

try {
  await Promise.all([portrait(), landscape()]);
  console.log('iOS web layer: all checks passed');
} finally {
  await browser.close();
  await server.close();
}
