// Procedural sound effects with WebAudio. No asset files needed.
import { Music } from './music.js';
import { envelope } from './envelope.js';

export class Audio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.lastImpact = 0;
    this.impactsThisFrame = 0;
    this.music = new Music(this);
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
    // Shared noise buffer
    const len = this.ctx.sampleRate * 1.5;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.startAmbience();
    this.music.start();
  }

  // Everything off while a full-screen ad plays, then back as it was.
  silence(on) {
    if (on) this.ctx?.suspend();
    else this.ctx?.resume();
  }

  // Soft looping wind bed for atmosphere.
  startAmbience() {
    if (!this.ctx || this.wind) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 420;
    f.Q.value = 0.6;
    const g = this.ctx.createGain();
    g.gain.value = 0.0;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 220;
    lfo.connect(lfoGain).connect(f.frequency);
    src.connect(f).connect(g).connect(this.master);
    src.start();
    lfo.start();
    g.gain.linearRampToValueAtTime(this.enabled ? this.windLevel() : 0, this.ctx.currentTime + 3);
    this.wind = g;
    // Rain hiss layer, silent until a storm level.
    const rs = this.ctx.createBufferSource();
    rs.buffer = this.noise;
    rs.loop = true;
    rs.playbackRate.value = 0.9;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1400;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 7000;
    const rg = this.ctx.createGain();
    rg.gain.value = 0;
    rs.connect(hp).connect(lp).connect(rg).connect(this.master);
    rs.start();
    this.rainGain = rg;
    this.applyWeather();
  }

  windLevel() { return 0.07 + 0.11 * (this.weather?.wind || 0); }

  // wind: 0..1 extra gustiness, rain: boolean
  setWeather(wind = 0, rain = false, night = false) {
    this.weather = { wind, rain, night };
    this.applyWeather();
  }

  applyWeather() {
    if (!this.ctx || !this.wind) return;
    const t = this.ctx.currentTime;
    this.wind.gain.setTargetAtTime(this.enabled ? this.windLevel() : 0, t, 0.8);
    this.rainGain?.gain.setTargetAtTime(this.enabled && this.weather?.rain ? 0.06 : 0, t, 0.8);
  }

  crackle() {
    if (!this.ok) return;
    this._noise(0.03 + Math.random() * 0.05, { type: 'highpass', freq: 2200 + Math.random() * 2000, gain: 0.05 + Math.random() * 0.07, attack: 0.001 });
  }

  setEnabled(on) {
    this.enabled = on;
    this.applyWeather();
    this.music.apply();
  }

  get ok() {
    return this.enabled && this.ctx && this.ctx.state === 'running';
  }

  frame() {
    this.impactsThisFrame = 0;
    if (this.weather?.night && !this.weather.rain && this.ok) this.crickets();
  }

  // Night ambience: little trains of high chirps from a few crickets at different distances.
  crickets() {
    const ctx = this.ctx, t = ctx.currentTime;
    if (this.nextChirp && t < this.nextChirp) return;
    this.nextChirp = t + 0.5 + Math.random() * 1.4;
    const freq = 4200 + Math.random() * 900, gain = 0.004 + Math.random() * 0.008;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    osc.frequency.value = freq;
    g.gain.value = 0;
    const pulses = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < pulses; i++) {
      const s0 = t + i * 0.055;
      g.gain.setValueAtTime(0, s0);
      g.gain.linearRampToValueAtTime(gain, s0 + 0.008);
      g.gain.linearRampToValueAtTime(0, s0 + 0.035);
    }
    osc.connect(g);
    if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; g.connect(pan); pan.connect(this.master); } else g.connect(this.master);
    osc.start(t);
    osc.stop(t + pulses * 0.055 + 0.05);
  }

  _noise(dur, { type = 'lowpass', freq = 1000, endFreq = null, q = 1, gain = 0.5, attack = 0.002 } = {}) {
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    f.Q.value = q;
    const g = envelope(this.ctx, t, gain, dur, attack);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  _tone(freq, dur, { type = 'sine', gain = 0.3, endFreq = null, delay = 0, attack = 0.005 } = {}) {
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    const g = envelope(this.ctx, t, gain, dur, attack);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  shoot(power = 1) {
    if (!this.ok) return;
    this._tone(140, 0.25, { type: 'sine', gain: 0.6, endFreq: 40 });
    this._noise(0.22, { freq: 1800 * power, endFreq: 200, gain: 0.35 });
  }

  impact(strength, material) {
    if (!this.ok) return;
    const now = this.ctx.currentTime;
    if (this.impactsThisFrame > 3 || now - this.lastImpact < 0.012) return;
    this.impactsThisFrame++;
    this.lastImpact = now;
    const s = Math.min(1, strength / 12);
    if (s < 0.08) return;
    const gain = 0.05 + s * 0.3;
    if (material === 'stone' || material === 'metal' || material === 'gold') {
      this._noise(0.12 + s * 0.1, { freq: material === 'stone' ? 700 : 2200, q: material === 'stone' ? 1 : 6, type: 'bandpass', gain: gain * 1.3 });
      if (material !== 'stone') this._tone(400 + Math.random() * 600, 0.25, { type: 'triangle', gain: gain * 0.3 });
    } else {
      this._noise(0.1 + s * 0.08, { freq: 500 + Math.random() * 300, q: 2, type: 'bandpass', gain: gain * 1.5 });
      this._tone(90 + Math.random() * 40, 0.08, { gain: gain * 0.6 });
    }
  }

  pop() {
    if (!this.ok) return;
    this._noise(0.12, { type: 'bandpass', freq: 900, q: 1.5, gain: 0.6, attack: 0.001 });
    this._tone(320, 0.1, { type: 'sine', gain: 0.25, endFreq: 120 });
  }

  shatter() {
    if (!this.ok) return;
    this._noise(0.35, { type: 'highpass', freq: 3000, gain: 0.25 });
    for (let i = 0; i < 3; i++) this._tone(2000 + Math.random() * 3000, 0.15 + Math.random() * 0.2, { type: 'sine', gain: 0.04, delay: Math.random() * 0.08 });
  }

  crack(material, volume = 0.5) {
    if (!this.ok) return;
    const big = Math.min(1, 0.4 + volume);
    if (material === 'wood') {
      // splintering: a few sharp crackles plus a hollow knock
      for (let i = 0; i < 4; i++) {
        const d = i * (0.015 + Math.random() * 0.03);
        setTimeout(() => this.ok && this._noise(0.05 + Math.random() * 0.05, { type: 'bandpass', freq: 1800 + Math.random() * 2500, q: 4, gain: 0.25 * big }), d * 1000);
      }
      this._tone(180 + Math.random() * 60, 0.12, { type: 'triangle', gain: 0.25 * big, endFreq: 90 });
    } else {
      // stone: gritty crumble with a low thud
      this._noise(0.45, { type: 'lowpass', freq: 2200, endFreq: 300, gain: 0.4 * big });
      this._tone(70, 0.25, { gain: 0.45 * big, endFreq: 40 });
    }
  }

  explosion(size = 1) {
    if (!this.ok) return;
    this.music.excite(0.2 + 0.25 * size);
    this._noise(1.2 * size, { freq: 1600, endFreq: 60, gain: 0.9, attack: 0.004 });
    this._tone(80, 0.9 * size, { type: 'sine', gain: 0.8, endFreq: 25 });
  }

  thunder(delay = 1) {
    if (!this.ok) return;
    setTimeout(() => {
      this._noise(3.2, { freq: 900, endFreq: 40, gain: 0.5, attack: 0.08 });
      this._tone(45, 2.6, { type: 'sine', gain: 0.35, endFreq: 28, attack: 0.15 });
    }, delay * 1000);
  }

  combo(n) {
    if (!this.ok) return;
    this.music.excite(0.06);
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const step = scale[Math.min(scale.length - 1, Math.floor(n / 3))];
    this._tone(440 * Math.pow(2, step / 12), 0.12, { type: 'square', gain: 0.05 });
  }

  coin() {
    if (!this.ok) return;
    this._tone(988, 0.08, { type: 'square', gain: 0.06 });
    this._tone(1319, 0.25, { type: 'square', gain: 0.06, delay: 0.07 });
  }

  // Ad reward: a quick rising run into a held chord, with a low thump as the prize lands.
  reward() {
    if (!this.ok) return;
    [523, 659, 784, 1047].forEach((f, i) => this._tone(f, 0.18, { type: 'triangle', gain: 0.16, delay: i * 0.075 }));
    this._tone(110, 0.5, { type: 'sine', gain: 0.5, endFreq: 45, delay: 0.34 });
    [1047, 1319, 1568, 2093].forEach(f => this._tone(f, 1.1, { type: 'triangle', gain: 0.09, delay: 0.36 }));
  }

  // Coins counting up: the pitch climbs with progress k (0 to 1).
  tally(k) {
    if (!this.ok) return;
    this._tone(700 + 900 * k, 0.05, { type: 'square', gain: 0.03 });
  }

  // The three stars: each lands on a higher chord.
  star(i) {
    if (!this.ok) return;
    const f = [523, 659, 784][i];
    this._tone(120, 0.18, { type: 'sine', gain: 0.4, endFreq: 50 });
    [1, 1.5, 2].forEach((m, j) => this._tone(f * m, 0.55, { type: 'triangle', gain: 0.17 / (j + 1), delay: j * 0.02 }));
  }

  // All three: a bright held chord.
  fanfare() {
    if (!this.ok) return;
    [1047, 1319, 1568, 2093].forEach((f, i) => this._tone(f, 1.2, { type: 'triangle', gain: 0.09, delay: 0.18 + i * 0.05 }));
  }

  // A total settling into place.
  land() {
    if (!this.ok) return;
    this._tone(150, 0.16, { type: 'sine', gain: 0.4, endFreq: 60 });
    this._tone(1175, 0.18, { type: 'triangle', gain: 0.1 });
  }

  claim() {
    if (!this.ok) return;
    [784, 988, 1319].forEach((f, i) => this._tone(f, 0.25, { type: 'triangle', gain: 0.15, delay: i * 0.06 }));
  }

  // Upgrades step up the scale as they get stronger.
  upgrade(level) {
    if (!this.ok) return;
    const f = 440 * Math.pow(2, [0, 2, 4, 7, 9, 12, 14, 16][Math.min(7, level - 1)] / 12);
    this._noise(0.08, { type: 'bandpass', freq: 2600, q: 5, gain: 0.3, attack: 0.001 });
    this._tone(f, 0.2, { type: 'triangle', gain: 0.17 });
    this._tone(f * 1.5, 0.4, { type: 'triangle', gain: 0.14, delay: 0.09 });
  }

  levelUp() {
    if (!this.ok) return;
    [392, 523, 659, 784, 1047].forEach((f, i) => this._tone(f, i === 4 ? 0.8 : 0.16, { type: 'triangle', gain: 0.15, delay: i * 0.07 }));
  }

  // The star chest shaking, harder as it is about to open.
  rattle(k) {
    if (!this.ok) return;
    this._noise(0.09, { type: 'bandpass', freq: 500 + 700 * k, q: 2, gain: 0.3 + 0.2 * k, attack: 0.001 });
    this._tone(130 + 90 * k, 0.09, { type: 'triangle', gain: 0.25 });
  }

  // Rubber ricochet: a springy pitch bend up then down.
  boing() {
    if (!this.ok) return;
    this._tone(180, 0.09, { type: 'sine', gain: 0.35, endFreq: 520 });
    this._tone(520, 0.22, { type: 'triangle', gain: 0.18, endFreq: 140, delay: 0.08 });
  }

  click() {
    if (!this.ok) return;
    this._tone(660, 0.05, { type: 'triangle', gain: 0.12 });
  }

  win(stars) {
    if (!this.ok) return;
    const notes = [523, 659, 784, 1047, 1319];
    notes.slice(0, 2 + stars).forEach((f, i) => this._tone(f, 0.35, { type: 'triangle', gain: 0.18, delay: i * 0.12 }));
  }

  lose() {
    if (!this.ok) return;
    [392, 330, 262].forEach((f, i) => this._tone(f, 0.4, { type: 'triangle', gain: 0.15, delay: i * 0.18 }));
  }

  // Propeller bomber passing overhead: a rough low drone that swells and fades.
  flyover(dur = 2.4) {
    if (!this.ok) return;
    this._tone(78, dur, { type: 'sawtooth', gain: 0.12, endFreq: 62, attack: dur * 0.45 });
    this._tone(156, dur, { type: 'square', gain: 0.04, endFreq: 120, attack: dur * 0.45 });
    this._noise(dur, { type: 'lowpass', freq: 500, endFreq: 260, gain: 0.2, attack: dur * 0.45 });
  }

  whoosh() {
    if (!this.ok) return;
    this._noise(0.6, { type: 'bandpass', freq: 300, endFreq: 3000, q: 3, gain: 0.25, attack: 0.3 });
  }

  hum(dur) {
    if (!this.ok) return;
    this._tone(55, dur, { type: 'sawtooth', gain: 0.12, endFreq: 220, attack: 0.3 });
  }
}
