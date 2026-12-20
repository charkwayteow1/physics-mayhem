// Generative soundtrack: warm pads, a drifting arpeggio and bass, with drums that swell in when
// the action heats up (explosions, big combos) and fade back out when things calm down.
// Everything is synthesised on the fly, so there are no audio files to download.

const STEP = 60 / 84 / 2; // eighth notes at 84 BPM
const LOOKAHEAD = 0.4;

// Chords as semitone offsets from A2 (110 Hz). Two progressions, alternated every few loops.
const PROGRESSIONS = [
  [[0, 7, 12, 15, 19], [-4, 3, 7, 12, 16], [3, 10, 15, 19, 22], [-2, 5, 10, 14, 17]], // Am9 Fmaj7 Cmaj7 G6
  [[5, 12, 15, 20, 24], [0, 7, 12, 15, 19], [-4, 3, 7, 12, 19], [-5, 2, 7, 11, 14]],  // Dm7 Am Fmaj7 E7sus
];

const hz = semi => 110 * Math.pow(2, semi / 12);

export class Music {
  constructor(audio) {
    this.audio = audio;
    this.on = true;
    this.intensity = 0;
    this.step = 0;
    this.started = false;
    this.rand = 1;
  }

  // Deterministic little PRNG so each loop varies but never sounds random-walk chaotic.
  rnd() {
    this.rand = (this.rand * 16807) % 2147483647;
    return this.rand / 2147483647;
  }

  start() {
    const A = this.audio, ctx = A.ctx;
    if (!ctx || this.started) return;
    this.started = true;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(A.master);
    // Reverb: a convolver fed with a decaying stereo noise impulse.
    const len = Math.floor(ctx.sampleRate * 2.8);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    this.verb = ctx.createConvolver();
    this.verb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    this.verb.connect(wet).connect(this.bus);
    // Dotted-eighth echo for the arpeggio.
    this.delay = ctx.createDelay(1);
    this.delay.delayTime.value = STEP * 1.5;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const dl = ctx.createBiquadFilter();
    dl.type = 'lowpass';
    dl.frequency.value = 2400;
    this.delay.connect(dl).connect(fb).connect(this.delay);
    dl.connect(this.bus);
    this.next = ctx.currentTime + 0.2;
    this.timer = setInterval(() => this.tick(), 120);
    this.apply();
  }

  setOn(on) {
    this.on = on;
    this.apply();
  }

  apply() {
    if (!this.bus) return;
    const t = this.audio.ctx.currentTime;
    this.bus.gain.cancelScheduledValues(t);
    this.bus.gain.setTargetAtTime(this.on && this.audio.enabled ? 2 : 0, t, 0.6);
  }

  // Push the soundtrack toward its energetic arrangement. Decays on its own.
  excite(amount) {
    this.intensity = Math.min(1, this.intensity + amount);
  }

  tick() {
    const A = this.audio, ctx = A.ctx;
    if (!ctx || ctx.state !== 'running') { if (ctx) this.next = ctx.currentTime + 0.1; return; }
    if (!this.on || !A.enabled) { this.next = ctx.currentTime + 0.1; return; }
    if (this.next < ctx.currentTime - 0.2) this.next = ctx.currentTime + 0.05; // tab was asleep
    while (this.next < ctx.currentTime + LOOKAHEAD) {
      this.play(this.step, this.next);
      this.next += STEP;
      this.step++;
      this.intensity = Math.max(0, this.intensity - 0.012);
    }
  }

  play(step, t) {
    const loop = Math.floor(step / 64);
    const prog = PROGRESSIONS[Math.floor(loop / 2) % 2];
    const chord = prog[Math.floor(step / 16) % 4];
    const s16 = step % 16, s8 = step % 8;
    const I = this.intensity;
    if (s16 === 0) this.pad(chord, t, STEP * 16);
    if (s8 === 0 || s8 === 3 || (s8 === 6 && this.rnd() < 0.6)) this.bass(chord[0] - 12, t, s8 === 0 ? 0.06 : 0.04);
    // Arpeggio: denser and brighter as intensity rises.
    if (this.rnd() < 0.38 + I * 0.45 || s8 === 0) {
      const n = chord[1 + Math.floor(this.rnd() * (chord.length - 1))] + 12 + (this.rnd() < 0.25 ? 12 : 0);
      this.pluck(n, t, 0.075 + I * 0.03);
    }
    if (I > 0.12) {
      if (s8 === 0 || s8 === 4 || (I > 0.6 && s8 === 7)) this.kick(t, 0.28 * Math.min(1, I * 1.4));
      if (step % 2 === 1) this.hat(t, 0.035 * I);
      if (I > 0.45 && s8 === 4) this.snare(t, 0.09 * I);
    }
  }

  voice(type, freq, t, dur, gain, { attack = 0.01, cutoff = 2000, send = 0.4, echo = 0, detune = 0 } = {}) {
    const ctx = this.audio.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g);
    g.connect(this.bus);
    if (send) { const s = ctx.createGain(); s.gain.value = send; g.connect(s).connect(this.verb); }
    if (echo) { const e = ctx.createGain(); e.gain.value = echo; g.connect(e).connect(this.delay); }
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  pad(chord, t, dur) {
    for (const n of chord.slice(0, 4)) {
      for (const dt of [-7, 7]) {
        this.voice('sawtooth', hz(n), t, dur + 1.2, 0.012, { attack: 1.4, cutoff: 650 + this.intensity * 500, send: 0.8, detune: dt });
      }
    }
  }

  bass(n, t, gain) {
    this.voice('sine', hz(n), t, STEP * 2.2, gain, { attack: 0.015, cutoff: 400, send: 0.1 });
    this.voice('triangle', hz(n), t, STEP * 1.2, gain * 0.6, { attack: 0.01, cutoff: 900, send: 0 });
  }

  pluck(n, t, gain) {
    this.voice('triangle', hz(n), t, 0.6, gain, { attack: 0.004, cutoff: 3200, send: 0.5, echo: 0.45 });
  }

  kick(t, gain) {
    const ctx = this.audio.ctx;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + 0.35);
  }

  noise(t, dur, gain, type, freq, send = 0.1) {
    const ctx = this.audio.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.audio.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.bus);
    if (send) { const s = ctx.createGain(); s.gain.value = send; g.connect(s).connect(this.verb); }
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  hat(t, gain) { this.noise(t, 0.05, gain, 'highpass', 7500, 0.05); }

  snare(t, gain) { this.noise(t, 0.18, gain, 'bandpass', 1900, 0.4); }
}
