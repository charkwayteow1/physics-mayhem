// All sound is made live with WebAudio: nothing to download.
const SCALE = [0, 2, 4, 7, 9]; // major pentatonic, so a rising streak always sounds right
const hz = n => 220 * 2 ** (n / 12);

export class Audio {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.quiet = false;
    this.band = 0;
  }

  // Browsers only allow sound after a tap, so this runs on every tap until it works.
  unlock() {
    if (!this.ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const c = this.ctx, comp = c.createDynamicsCompressor();
      comp.threshold.value = -16; comp.ratio.value = 5;
      comp.connect(c.destination);
      this.fx = c.createGain(); this.fx.connect(comp);
      this.musicBus = c.createGain(); this.musicBus.connect(comp);
      // A short synthetic hall, shared by the bells and the music.
      const len = c.sampleRate * 1.8, ir = c.createBuffer(2, len, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
      this.hall = c.createConvolver(); this.hall.buffer = ir;
      const wet = c.createGain(); wet.gain.value = 0.35;
      this.hall.connect(wet).connect(comp);
      const n = c.sampleRate * 2;
      this.noise = c.createBuffer(1, n, c.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.startWind();
      this.nextNote = c.currentTime + 0.3;
      this.beat = 0;
      this.apply();
    }
    if (this.ctx.state !== 'running' && !this.quiet) this.ctx.resume();
  }

  apply() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.fx.gain.setTargetAtTime(this.settings.sound ? 0.8 : 0, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.settings.music ? 0.34 : 0, t, 0.3);
  }

  silence(on) {
    this.quiet = on;
    if (on) this.ctx?.suspend(); else this.ctx?.resume();
  }

  get on() { return this.ctx?.state === 'running' && this.settings.sound; }

  tone(freq, dur, { type = 'sine', gain = 0.3, at = 0, attack = 0.004, to = null, wet = 0, out = this.fx } = {}) {
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    if (wet) { const w = c.createGain(); w.gain.value = wet; g.connect(w).connect(this.hall); }
    o.start(t); o.stop(t + dur + 0.02);
  }

  hiss(dur, { freq = 1000, to = null, q = 0.8, type = 'lowpass', gain = 0.4, at = 0, attack = 0.002 } = {}) {
    const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.fx);
    s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }

  startWind() {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter();
    s.buffer = this.noise; s.loop = true;
    f.type = 'bandpass'; f.frequency.value = 380; f.Q.value = 0.7;
    this.wind = c.createGain(); this.wind.gain.value = 0.015;
    this.rain = this.bed('highpass', 2600);
    this.rumble = this.bed('lowpass', 75);
    this.windF = f;
    s.connect(f).connect(this.wind).connect(this.fx);
    s.start();
  }
  // Endless noise through a filter, silent until its volume is raised.
  bed(type, freq) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true;
    f.type = type; f.frequency.value = freq;
    g.gain.value = 0;
    s.connect(f).connect(g).connect(this.fx);
    s.start();
    return g.gain;
  }
  setHazard(storm, quake) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.rain.setTargetAtTime(storm * 0.16, t, 0.4);
    this.rumble.setTargetAtTime(quake * 2.4, t, 0.15);
  }
  thunder(near = 1) {
    if (!this.on) return;
    this.hiss(0.22, { freq: 3200, to: 500, gain: 0.5 * near, at: 0.28 });
    this.hiss(2.4, { freq: 420, to: 60, gain: 0.95 * near, at: 0.36, attack: 0.06 });
    this.tone(62, 1.9, { gain: 0.4 * near, to: 30, at: 0.36, attack: 0.05 });
  }
  warn() { if (this.on) for (const at of [0, 0.42]) { this.tone(233, 0.34, { type: 'sawtooth', gain: 0.11, at, attack: 0.03 }); this.tone(349, 0.34, { type: 'sawtooth', gain: 0.08, at, attack: 0.03 }); } }
  setWind(level) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.wind.gain.setTargetAtTime(0.015 + level * 0.16, t, 0.25);
    this.windF.frequency.setTargetAtTime(340 + level * 500, t, 0.3);
  }

  // --- the game

  release() { if (this.on) { this.tone(1500, 0.05, { type: 'square', gain: 0.05 }); this.hiss(0.3, { freq: 700, to: 1900, type: 'bandpass', gain: 0.1, attack: 0.05 }); } }

  land(mat, hard = 1) {
    if (!this.on) return;
    const k = 0.75 + hard * 0.25;
    if (mat === 'timber') { this.tone(190, 0.14, { type: 'triangle', gain: 0.5 * k, to: 90 }); this.hiss(0.07, { freq: 1500, type: 'bandpass', gain: 0.5 }); }
    else if (mat === 'steel') { for (const [f, g] of [[143, 0.3], [391, 0.12], [677, 0.07]]) this.tone(f, 0.6, { gain: g * k, wet: 0.3 }); this.hiss(0.1, { freq: 900, gain: 0.5 }); }
    else if (mat === 'glass') { for (const f of [1320, 1980, 2700]) this.tone(f, 0.4, { gain: 0.05, wet: 0.4 }); this.tone(110, 0.16, { gain: 0.5 * k, to: 60 }); }
    else if (mat === 'ice') { this.hiss(0.2, { freq: 3200, to: 1200, type: 'bandpass', gain: 0.3 }); this.tone(130, 0.16, { gain: 0.5 * k, to: 60 }); }
    else if (mat === 'damper') this.tone(120, 0.35, { gain: 0.5, to: 48 });
    else { this.tone(120, 0.2, { gain: 0.75 * k, to: 45 }); this.hiss(0.12, { freq: 700, to: 200, gain: 0.7 * k }); }
  }

  perfect(combo) {
    if (!this.on) return;
    const i = Math.min(combo - 1, 14), n = SCALE[i % 5] + 12 * Math.floor(i / 5) + 12;
    this.tone(hz(n), 0.7, { type: 'triangle', gain: 0.24, wet: 0.7 });
    this.tone(hz(n) * 2, 0.5, { gain: 0.1, wet: 0.6 });
    this.tone(hz(n + 7), 0.6, { gain: 0.09, at: 0.06, wet: 0.7 });
    if (combo < 3) return;
    // From three in a row there is weight underneath and a shimmer on top.
    this.tone(110, 0.32, { gain: 0.5, to: 40 });
    for (let k = 0; k < Math.min(combo, 7); k++) this.tone(hz(n + 12 + SCALE[k % 5]), 0.22, { gain: 0.05, at: 0.08 + k * 0.045, wet: 0.8 });
  }

  steady() { if (this.on) { this.tone(294, 0.3, { type: 'triangle', gain: 0.2, to: 330, wet: 0.4 }); this.tone(440, 0.45, { type: 'triangle', gain: 0.16, at: 0.09, wet: 0.5 }); } }
  weld() {
    if (!this.on) return;
    this.hiss(0.9, { freq: 5200, type: 'highpass', gain: 0.16, attack: 0.02 });
    [0, 4, 7, 12, 16].forEach((n, i) => this.tone(hz(n + 12), 1.1, { type: 'triangle', gain: 0.16, at: i * 0.07, wet: 0.8 }));
  }

  // How far the tower is from safe, 0..1: slow creaks that get closer together.
  strain(level) {
    if (!this.on || level < 0.35 || this.ctx.currentTime < (this.nextCreak || 0)) return;
    this.nextCreak = this.ctx.currentTime + 1.5 - level * 1.05 + Math.random() * 0.25;
    const f = 70 + Math.random() * 40;
    this.tone(f, 0.45, { type: 'sawtooth', gain: 0.05 + level * 0.07, to: f * (1.2 + Math.random() * 0.3), attack: 0.12 });
  }

  miss() { if (this.on) { this.tone(196, 0.5, { type: 'triangle', gain: 0.3, to: 98 }); this.tone(185, 0.5, { type: 'triangle', gain: 0.2, to: 92, at: 0.04 }); } }
  shatter() { if (this.on) for (let i = 0; i < 9; i++) this.tone(1800 + Math.random() * 3600, 0.25, { gain: 0.06, at: Math.random() * 0.25, wet: 0.4 }); }
  brace() { if (this.on) { this.tone(90, 0.5, { type: 'sawtooth', gain: 0.16, to: 180 }); this.hiss(0.5, { freq: 300, to: 1500, type: 'bandpass', gain: 0.3, attack: 0.1 }); } }
  collapse() { if (this.on) { this.tone(70, 2.6, { gain: 0.6, to: 28, attack: 0.05 }); this.hiss(2.8, { freq: 500, to: 90, gain: 0.75, attack: 0.15 }); } }
  knock(speed) {
    if (!this.on) return;
    const t = this.ctx.currentTime;
    if (t < (this.nextKnock || 0)) return;
    this.nextKnock = t + 0.05;
    this.tone(60 + Math.random() * 70, 0.22, { gain: Math.min(0.5, speed * 0.05), to: 35 });
    this.hiss(0.16, { freq: 500 + Math.random() * 700, gain: Math.min(0.5, speed * 0.05) });
  }

  // --- menus and rewards

  tap() { if (this.on) this.tone(620, 0.06, { type: 'triangle', gain: 0.12, to: 480 }); }
  no() { if (this.on) { this.tone(150, 0.12, { type: 'triangle', gain: 0.25 }); this.tone(130, 0.16, { type: 'triangle', gain: 0.25, at: 0.09 }); } }
  tick(k = 0) { if (this.on) this.tone(700 + k * 900, 0.04, { type: 'triangle', gain: 0.08 }); }
  coin() { if (this.on) { this.tone(988, 0.08, { type: 'square', gain: 0.08 }); this.tone(1319, 0.3, { type: 'square', gain: 0.08, at: 0.07, wet: 0.2 }); } }
  star(i) { if (this.on) { this.tone(hz(12 + [0, 4, 7][i]), 0.8, { type: 'triangle', gain: 0.26, wet: 0.7 }); this.tone(hz(24 + [0, 4, 7][i]), 0.6, { gain: 0.1, wet: 0.7 }); this.tone(80, 0.15, { gain: 0.4, to: 45 }); } }
  fanfare() { if (this.on) [0, 4, 7, 12, 7, 12, 16].forEach((n, i) => this.tone(hz(n + 12), i > 5 ? 1.3 : 0.35, { type: 'triangle', gain: 0.18, at: i * 0.085, wet: 0.7 })); }

  // Calm generative music: a pad under slow plucks. The key and colour shift with height.
  frame() {
    if (this.ctx?.state !== 'running' || !this.settings.music) { if (this.ctx) this.nextNote = this.ctx.currentTime + 0.1; return; }
    const c = this.ctx, chords = [[0, 7, 12, 16], [-3, 4, 9, 12], [-7, 5, 9, 12], [-5, 2, 7, 11]];
    while (this.nextNote < c.currentTime + 0.25) {
      const at = this.nextNote - c.currentTime, b = this.beat, chord = chords[Math.floor(b / 16) % 4], lift = [0, 2, -1, -3, -5][this.band] || 0;
      if (b % 16 === 0) for (const n of chord) this.tone(hz(n + lift), 5.6, { type: 'sine', gain: 0.085, at, attack: 1.4, out: this.musicBus, wet: 0.12 });
      if ([0, 3, 6, 10, 12].includes(b % 16) && Math.random() < 0.78) this.tone(hz(chord[Math.floor(Math.random() * 4)] + 12 + lift + (Math.random() < 0.3 ? 12 : 0)), 1.1, { type: 'triangle', gain: 0.11, at, out: this.musicBus, wet: 0.16 });
      if (b % 8 === 0) this.tone(hz(chord[0] - 12 + lift), 0.9, { gain: 0.2, at, out: this.musicBus });
      this.nextNote += 0.3;
      this.beat++;
    }
  }
}
