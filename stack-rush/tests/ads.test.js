import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Ads, RULES } from '../src/ads.js';

// A fake ad SDK and clock, so the rules run without a phone.
function setup({ canRequestAds = true, privacyOptions = false, result = { shown: true, rewarded: true } } = {}) {
  const log = [];
  const sdk = {
    failLoads: false,
    consent: async () => { log.push('consent'); return { canRequestAds, privacyOptions }; },
    privacyOptions: async () => ({ canRequestAds: false, privacyOptions }),
    initialize: async () => { log.push('init'); },
    load: async kind => { log.push('load ' + kind); if (sdk.failLoads) throw new Error('no fill'); },
    show: async kind => { log.push('show ' + kind); return result; },
  };
  const clock = { t: 1e6 };
  const timers = [];
  const ads = new Ads(sdk, { now: () => clock.t, later: (fn, ms) => timers.push({ fn, ms }) });
  return { ads, sdk, log, clock, timers };
}
const settle = () => new Promise(r => setImmediate(r));
const playRuns = (ads, n) => { for (let i = 0; i < n; i++) ads.runFinished(); };

test('consent comes before the SDK starts or any ad loads', async () => {
  const { ads, log } = setup();
  await ads.start();
  await ads.start();
  await settle();
  assert.deepEqual(log, ['consent', 'init', 'load rewarded', 'load interstitial']);
});

test('without consent nothing loads and no offer is made', async () => {
  const { ads, log } = setup({ canRequestAds: false });
  await ads.start();
  await settle();
  assert.deepEqual(log, ['consent']);
  assert.equal(ads.canReward(), false);
  playRuns(ads, 10);
  assert.equal(await ads.maybeInterstitial(50), false);
});

test('interstitials wait for the first runs, runs, warm-up and the gap between ads', async () => {
  const { ads, clock } = setup();
  await ads.start();
  await settle();
  playRuns(ads, RULES.runsBetween);
  assert.equal(await ads.maybeInterstitial(20), false, 'too soon after opening');
  clock.t += RULES.warmupMs;
  assert.equal(await ads.maybeInterstitial(RULES.minRuns - 1), false, 'too early in the game');
  assert.equal(await ads.maybeInterstitial(20), true);
  await settle();
  playRuns(ads, RULES.runsBetween);
  assert.equal(await ads.maybeInterstitial(20), false, 'too soon after the last ad');
  clock.t += RULES.minGapMs;
  assert.equal(await ads.maybeInterstitial(20), true);
  await settle();
  clock.t += RULES.minGapMs;
  playRuns(ads, RULES.runsBetween - 1);
  assert.equal(await ads.maybeInterstitial(20), false, 'too few runs');
});

test('watching a rewarded ad also buys a break from interstitials', async () => {
  const { ads, clock } = setup();
  await ads.start();
  await settle();
  clock.t += RULES.warmupMs;
  playRuns(ads, RULES.runsBetween);
  assert.equal(await ads.reward(), true);
  await settle();
  playRuns(ads, RULES.runsBetween);
  assert.equal(await ads.maybeInterstitial(20), false);
});

test('closing a rewarded ad early gives nothing', async () => {
  const { ads } = setup({ result: { shown: true, rewarded: false } });
  await ads.start();
  await settle();
  assert.equal(await ads.reward(), false);
});

test('an ad that breaks never blocks the game', async () => {
  const { ads, sdk, clock } = setup();
  await ads.start();
  await settle();
  sdk.show = async () => { throw new Error('boom'); };
  clock.t += RULES.warmupMs;
  playRuns(ads, RULES.runsBetween);
  assert.equal(await ads.maybeInterstitial(20), false);
  assert.equal(ads.showing, false);
});

test('a failed load retries later, and an expired ad is replaced', async () => {
  const { ads, sdk, clock, timers, log } = setup();
  sdk.failLoads = true;
  await ads.start();
  await settle();
  assert.equal(ads.canReward(), false);
  sdk.failLoads = false;
  assert.equal(timers[0].ms, RULES.retryMs);
  await settle();
  timers.forEach(t => t.fn());
  await settle();
  assert.equal(ads.canReward(), true);
  clock.t += RULES.maxAgeMs;
  log.length = 0;
  assert.equal(ads.canReward(), false);
  await settle();
  assert.deepEqual(log, ['load rewarded']);
  assert.equal(ads.canReward(), true);
});

test('withdrawing consent stops ads', async () => {
  const { ads } = setup({ privacyOptions: true });
  await ads.start();
  await settle();
  assert.equal(ads.privacyOptions, true);
  await ads.showPrivacyOptions();
  assert.equal(ads.canReward(), false);
});
