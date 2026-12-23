// iOS app only (loaded by platform.js): save backup, haptics, share sheet, ads.
import { AdMob, MaxAdContentRating, RewardAdPluginEvents as R, InterstitialAdPluginEvents as I } from '@capacitor-community/admob';
import { App } from '@capacitor/app';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';
import { Ads } from './ads.js';
import { restoreSave, setSaveMirror } from './save.js';
import appConfig from '../app.config.json';

const SAVE_KEY = 'save';

// Google's public test ad units: always safe to load and tap. Used until app.config.json has real ones.
const TEST_UNITS = { interstitial: 'ca-app-pub-3940256099942544/4411468910', rewarded: 'ca-app-pub-3940256099942544/1712485313' };
const unit = kind => appConfig.admob[kind] || TEST_UNITS[kind];

// iOS may clear a web view's localStorage when the phone runs low on space, so every save is also
// written to native storage, which is kept (and included in the phone's backup).
async function backUpSaves() {
  try {
    const { value } = await Preferences.get({ key: SAVE_KEY });
    restoreSave(value);
  } catch (e) { console.warn('Could not read the save backup', e); }
  let pending;
  let timer = 0;
  const flush = () => {
    clearTimeout(timer);
    timer = 0;
    if (pending === undefined) return;
    const value = pending;
    pending = undefined;
    (value === null ? Preferences.remove({ key: SAVE_KEY }) : Preferences.set({ key: SAVE_KEY, value })).catch(() => {});
  };
  setSaveMirror(json => {
    pending = json;
    if (json === null) flush();
    else timer ||= setTimeout(flush, 1000);
  });
  App.addListener('pause', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
}

// Browser vibration patterns, mapped to taps on the haptic engine.
let lastHaptic = 0;
function haptic(pattern) {
  const ms = Array.isArray(pattern) ? Math.max(...pattern) : pattern;
  const now = performance.now();
  if (now - lastHaptic < 60) return;
  lastHaptic = now;
  const style = ms >= 60 ? ImpactStyle.Heavy : ms >= 25 ? ImpactStyle.Medium : ImpactStyle.Light;
  Haptics.impact({ style }).catch(() => {});
}

const toBase64 = blob => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result.split(',')[1]);
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});

// iOS share sheet, optionally with a picture (which also offers "Save Image").
async function share({ text, blob, name = 'physics-mayhem.jpg' }) {
  const opts = {};
  if (text) opts.text = text;
  if (blob) {
    const { uri } = await Filesystem.writeFile({ path: name, data: await toBase64(blob), directory: Directory.Cache });
    opts.files = [uri];
  }
  try {
    await Share.share(opts);
  } catch (e) {
    if (!/cancel/i.test(e?.message || '')) throw e;
  }
}

// Shows a loaded ad and waits for it to close. The plugin's own promise settles too early for
// interstitials and never settles for a skipped rewarded ad, so this follows its events instead.
async function showAd(kind, silence) {
  const ev = kind === 'rewarded' ? R : I;
  const handles = [];
  let rewarded = false;
  let done;
  const closed = new Promise(res => { done = res; });
  const on = async (name, fn) => { handles.push(await AdMob.addListener(name, fn)); };
  await Promise.all([
    on(ev.Dismissed, () => done({ shown: true, rewarded })),
    on(ev.FailedToShow, () => done({ shown: false, rewarded: false })),
    kind === 'rewarded' ? on(R.Rewarded, () => { rewarded = true; }) : null,
  ]);
  silence(true);
  try {
    const call = kind === 'rewarded' ? AdMob.showRewardVideoAd({ adId: unit(kind) }) : AdMob.showInterstitial({ adId: unit(kind) });
    call.catch(() => done({ shown: false, rewarded: false }));
    return await closed;
  } finally {
    silence(false);
    handles.forEach(x => x.remove());
  }
}

const consentResult = info => ({ canRequestAds: info.canRequestAds, privacyOptions: info.privacyOptionsRequirementStatus === 'REQUIRED' });

const adSdk = silence => ({
  // Google's consent form where the law asks for one (EEA, UK, some US states), then Apple's
  // tracking prompt. Saying no to tracking still allows ads, just not personalised ones.
  async consent() {
    let info = await AdMob.requestConsentInfo();
    if (info.status === 'REQUIRED' && info.isConsentFormAvailable) info = await AdMob.showConsentForm();
    if (info.canRequestAds) {
      const { status } = await AdMob.trackingAuthorizationStatus();
      if (status === 'notDetermined') await AdMob.requestTrackingAuthorization();
    }
    return consentResult(info);
  },
  async privacyOptions() {
    await AdMob.showPrivacyOptionsForm();
    return consentResult(await AdMob.requestConsentInfo());
  },
  // General (G) keeps ads suitable for the app's age rating.
  initialize: () => AdMob.initialize({ maxAdContentRating: MaxAdContentRating.General }),
  load: kind => (kind === 'rewarded' ? AdMob.prepareRewardVideoAd({ adId: unit(kind) }) : AdMob.prepareInterstitial({ adId: unit(kind) })),
  show: kind => showAd(kind, silence),
});

export async function createNative() {
  document.documentElement.classList.add('native');
  await backUpSaves();
  const n = { haptic, share, silence: () => {} }; // main.js sets `silence` once the audio engine exists
  n.ads = new Ads(adSdk(on => n.silence(on)));
  return n;
}
