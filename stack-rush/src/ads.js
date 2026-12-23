// Ad rules and flow for the iOS app. No SDK imports here: `sdk` is passed in (see native.js),
// so the rules can be unit tested in Node.
//
// Two kinds of ad:
//  - Rewarded: only ever started by the player tapping an offer (double coins, keep building, double gift).
//  - Interstitial: between runs, held back by the limits below. Never during play.

export const RULES = {
  minRuns: 6, // no interstitials until the player has finished this many runs, ever
  runsBetween: 3, // finished runs between interstitials
  minGapMs: 180000, // time since any full-screen ad, including a rewarded one
  warmupMs: 120000, // quiet time after the app opens
  maxAgeMs: 55 * 60000, // AdMob ads expire after an hour
  retryMs: 60000, // wait before asking again when no ad was available
};

export class Ads {
  constructor(sdk, { now = () => Date.now(), later = (f, ms) => setTimeout(f, ms) } = {}) {
    this.sdk = sdk;
    this.now = now;
    this.later = later;
    this.openedAt = now();
    this.lastAdAt = -Infinity;
    this.runs = 0;
    this.enabled = false; // true once consent allows ads and the SDK is up
    this.privacyOptions = false; // the consent SDK says a "privacy choices" button is required
    this.loaded = { rewarded: 0, interstitial: 0 }; // time each ad finished loading, 0 = none
    this.loading = {};
    this.showing = false;
    this.adFree = false; // bought "Remove ads": nothing loads, and the rewards are free
    this.onChange = () => {};
  }

  // Consent first, then the SDK, then preload. Safe to call repeatedly: it runs once, and
  // again only if the last attempt failed (for example, no network).
  start() {
    if (this.adFree) return Promise.resolve();
    this.starting ??= (async () => {
      try {
        const c = await this.sdk.consent();
        this.privacyOptions = !!c.privacyOptions;
        if (c.canRequestAds) await this.enable();
      } catch (e) {
        console.warn('Ads did not start', e);
        this.starting = null;
      }
    })();
    return this.starting;
  }

  async enable() {
    if (this.enabled || this.adFree) return;
    await this.sdk.initialize();
    this.enabled = true;
    this.load('rewarded');
    this.load('interstitial');
  }

  // A purchase takes effect at once; a refund brings the ads back.
  setAdFree(on) {
    if (this.adFree === on) return;
    this.adFree = on;
    if (on) {
      this.enabled = false;
      this.loaded = { rewarded: 0, interstitial: 0 };
      this.starting = null;
    }
    this.onChange();
  }

  // Lets the player change their consent answer later (Settings).
  async showPrivacyOptions() {
    const c = await this.sdk.privacyOptions();
    if (c.canRequestAds) await this.enable();
    else {
      this.enabled = false;
      this.loaded = { rewarded: 0, interstitial: 0 };
    }
    this.onChange();
  }

  async load(kind) {
    if (!this.enabled || this.loading[kind] || this.ready(kind)) return;
    this.loading[kind] = true;
    try {
      await this.sdk.load(kind);
      if (this.enabled) this.loaded[kind] = this.now();
    } catch (e) {
      console.warn(`No ${kind} ad`, e);
      this.later(() => this.load(kind), RULES.retryMs);
    } finally {
      this.loading[kind] = false;
    }
    this.onChange();
  }

  ready(kind) {
    return this.enabled && !this.showing && this.loaded[kind] > 0 && this.now() - this.loaded[kind] < RULES.maxAgeMs;
  }

  // For buttons: is a rewarded ad ready? Asks for a fresh one if not.
  canReward() {
    if (this.adFree) return true;
    if (this.ready('rewarded')) return true;
    this.load('rewarded');
    return false;
  }

  runFinished() { this.runs++; }

  interstitialDue(played) {
    const t = this.now();
    return !this.adFree && played >= RULES.minRuns && this.runs >= RULES.runsBetween
      && t - this.lastAdAt >= RULES.minGapMs && t - this.openedAt >= RULES.warmupMs;
  }

  async show(kind) {
    this.showing = true;
    this.loaded[kind] = 0;
    try {
      return await this.sdk.show(kind);
    } catch (e) {
      return { shown: false, rewarded: false };
    } finally {
      this.showing = false;
      this.load(kind);
    }
  }

  // Resolves once the ad is closed (or straight away when none is due). Never rejects, so a
  // failed ad can't block the next run.
  async maybeInterstitial(played) {
    if (this.showing || !this.interstitialDue(played)) return false;
    if (!this.ready('interstitial')) { this.load('interstitial'); return false; }
    const r = await this.show('interstitial');
    if (r.shown) { this.runs = 0; this.lastAdAt = this.now(); }
    return r.shown;
  }

  // Resolves true only if the player watched to the end.
  async reward() {
    if (this.adFree) return true;
    if (!this.ready('rewarded')) return false;
    const r = await this.show('rewarded');
    if (r.shown) { this.runs = 0; this.lastAdAt = this.now(); }
    return !!r.rewarded;
  }
}
