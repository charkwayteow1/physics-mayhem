// Pay-off effects for the interface. They move only transform and opacity, so phones stay smooth.
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const num = n => Math.round(n).toLocaleString('en-US');

let layer;
const fx = () => { if (!layer?.isConnected) { layer = document.createElement('div'); layer.className = 'fx'; document.body.append(layer); } return layer; };
const centre = el => { if (el && !el.getBoundingClientRect) return el; const r = el?.getBoundingClientRect(); return r?.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; };

const bit = (cls, at, frames, ms, style = '') => {
  const p = document.createElement('i');
  p.className = cls;
  p.style.cssText = `left:${at.x}px;top:${at.y}px;${style}`;
  fx().append(p);
  p.animate(frames, { duration: ms, easing: 'cubic-bezier(.12,.7,.3,1)', fill: 'forwards' }).onfinish = () => p.remove();
};

const COLOURS = ['#ffc81f', '#fff', '#f0402c', '#4db4ff', '#6ee05f'];
export function burst(el, n = 12, size = 70) {
  const at = centre(el);
  if (!at || calm()) return;
  bit('ring', at, [{ opacity: 0.9, transform: 'scale(.2)' }, { opacity: 0, transform: `scale(${size / 26})` }], 420);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 360 + Math.random() * 20, d = size * (0.7 + Math.random() * 0.7);
    bit('chip', at, [{ opacity: 1, transform: `rotate(${a}deg) translateX(8px)` }, { opacity: 0, transform: `rotate(${a}deg) translateX(${d}px) scale(.3)` }], 420 + Math.random() * 320, `background:${COLOURS[i % 5]}`);
  }
}

export function confetti(n = 60) {
  if (calm()) return;
  for (let i = 0; i < n; i++) {
    const x = innerWidth * Math.random(), dx = (Math.random() - 0.5) * 160;
    bit('chip', { x, y: -12 }, [{ opacity: 1, transform: 'none' }, { opacity: 1, offset: 0.8 }, { opacity: 0, transform: `translate(${dx}px, ${innerHeight * (0.6 + Math.random() * 0.5)}px) rotate(${Math.random() * 1200}deg)` }], 1500 + Math.random() * 1300, `background:${COLOURS[i % 5]};width:13px;height:8px`);
  }
}

const coin = at => {
  const p = new Image();
  p.src = `${import.meta.env?.BASE_URL || './'}ui/coin.webp`;
  p.className = 'flycoin';
  p.style.cssText = `left:${at.x}px;top:${at.y}px`;
  fx().append(p);
  return p;
};

// Coins thrown up from an element, falling away under gravity.
export function fountain(from, n) {
  const a = centre(from);
  if (!a || calm()) return;
  for (let i = 0; i < n; i++) {
    const vx = (Math.random() - 0.5) * 420, vy = 330 + Math.random() * 330, spin = (Math.random() - 0.5) * 900, size = 0.7 + Math.random() * 0.8;
    const frames = Array.from({ length: 9 }, (_, k) => { const t = (k / 8) * 1.15; return { transform: `translate(${vx * t}px,${-vy * t + 620 * t * t}px) rotate(${spin * t}deg) scale(${size})`, opacity: k < 7 ? 1 : (8 - k) / 2 }; });
    const p = coin(a);
    p.animate(frames, { duration: 1150, delay: i * 14, fill: 'backwards' }).onfinish = () => p.remove();
  }
}

// Coins that fly from one element to another, each landing with onLand().
export function fly(from, to, n, onLand) {
  const a = centre(from), b = centre(to);
  if (!a || !b || calm()) { onLand?.(1); return; }
  for (let i = 0; i < n; i++) setTimeout(() => {
    const sx = (Math.random() - 0.5) * 90, sy = (Math.random() - 0.5) * 60 - 20;
    const p = coin(a);
    p.animate([{ transform: 'scale(.4)', opacity: 0 }, { transform: `translate(${sx}px,${sy}px) scale(1.1)`, opacity: 1, offset: 0.35 }, { transform: `translate(${b.x - a.x}px,${b.y - a.y}px) scale(.7)`, opacity: 1 }], { duration: 620, easing: 'cubic-bezier(.5,.05,.6,1)' }).onfinish = () => { p.remove(); onLand?.((i + 1) / n); };
  }, i * 45);
}

export function bump(el, k = 1.25) { if (el && !calm()) el.animate([{ transform: `scale(${k})` }, { transform: 'scale(1)' }], { duration: 280, easing: 'cubic-bezier(.2,1.5,.4,1)' }); }

// Timed steps that a tap can finish early, and that stop when their screen is gone.
export class Reveal {
  constructor(alive) { this.alive = alive; this.skipped = calm(); }
  skip() { this.skipped = true; }
  // Calls step(0..1) over `ms`, always ending on exactly 1. Resolves false if the screen went away.
  run(ms, step = () => {}) {
    return new Promise(done => {
      const t0 = performance.now();
      const tick = () => {
        if (!this.alive()) return done(false);
        const k = this.skipped ? 1 : Math.min(1, (performance.now() - t0) / ms);
        step(k);
        if (k < 1) requestAnimationFrame(tick); else done(true);
      };
      tick();
    });
  }
}
