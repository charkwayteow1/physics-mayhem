import { Game } from './game.js';
import { UI } from './ui.js';
import { Audio } from './audio.js';
import { loadSave } from './save.js';
import { initNative, isNative } from './platform.js';

async function boot() {
  const native = await initNative(); // before loadSave: it may restore a backed-up save
  const save = loadSave();
  const audio = new Audio();
  audio.enabled = save.settings.sound;
  audio.music.on = save.settings.music !== false;
  if (native) native.silence = on => audio.silence(on);
  const game = new Game(document.getElementById('game'), save, audio);
  try {
    await game.init(msg => { document.querySelector('#loading .loading-text').textContent = msg; });
  } catch (e) {
    console.error(e);
    document.querySelector('#loading .loading-text').textContent = 'Your browser could not start WebGL or WebAssembly.';
    return;
  }
  const ui = new UI(game, document.getElementById('ui'));
  game.ui = ui;
  ui.watchStore();
  ui.showMenu();
  document.querySelector('#loading .loading-text').textContent = 'Almost ready…';
  await game.warmup();
  game.start();
  document.getElementById('loading').classList.add('done');
  ui.maybeShowNews();
  ui.welcomeBack();
  ui.startAds();
  setTimeout(() => game.prewarm(), 600);
  setTimeout(() => document.getElementById('loading').remove(), 800);
  window.__game = game;
  if (import.meta.env.VITE_PERF) import('./perf.js').then(m => m.runPerf(game));
}

boot();

// Cache the game for instant repeat loads and offline play (production builds only).
// The iOS app has every file on the device already.
if (import.meta.env.PROD && !isNative && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
