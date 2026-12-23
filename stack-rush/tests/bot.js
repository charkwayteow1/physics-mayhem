// A simulated player: taps when the floor is over the tower, a little early or late.
import { Sim, STEP } from '../src/sim.js';
import { rng } from '../src/rng.js';

export function play(options, { error, seed, until = () => false, seconds = 200 }) {
  const sim = new Sim({ ...options, seed }), r = rng(seed + 99);
  const gauss = () => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(6.283 * r());
  let wait = null, last = null;
  for (let i = 0; i < seconds / STEP && !sim.over && !until(sim); i++) {
    sim.step();
    sim.drain();
    const b = sim.block;
    if (b?.state !== 'hanging') { wait = last = null; continue; }
    const x = b.x - sim.topX, v = last === null ? 0 : (x - last) / STEP;
    last = x;
    if (wait === null && v && x * v < 0 && Math.abs(x) < 0.5) wait = -x / v + gauss() * error;
    if (wait !== null && (wait -= STEP) <= 0) { sim.drop(); wait = null; }
    if (sim.margin < 0.12 && sim.braces) sim.useBrace();
  }
  return sim;
}
