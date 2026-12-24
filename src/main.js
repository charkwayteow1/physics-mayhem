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
  // Only the first launch takes long: the phone keeps the finished shaders after that.
  const slow = setTimeout(() => { document.querySelector('#loading .loading-text').textContent = 'Setting up the graphics, first time only…'; }, 1500);
  await game.warmup();
  clearTimeout(slow);
  game.start();
  document.getElementById('loading').classList.add('done');
  ui.maybeShowNews();
  ui.welcomeBack();
  ui.startAds();
  setTimeout(() => game.prewarm(), 100);
  setTimeout(() => document.getElementById('loading').remove(), 800);
  window.__game = game;
  if (import.meta.env.VITE_PERF) import('./perf.js').then(m => m.runPerf(game));
}

boot();
