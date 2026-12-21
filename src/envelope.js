// Gain node with a percussive envelope: exponential rise to `peak` over `attack` seconds
// (instant when attack is 0), then exponential decay to silence by t + dur.
export function envelope(ctx, t, peak, dur, attack = 0) {
  const g = ctx.createGain();
  if (attack > 0) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
  } else {
    g.gain.setValueAtTime(peak, t);
  }
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  return g;
}
