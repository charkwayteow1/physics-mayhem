// Small pay-off effects for the interface: numbers that count up, bursts and rising labels.
// They only move elements (transform and opacity), so they stay cheap on phones.

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const COLORS = ['#f2a93b', '#ffd76a', '#ffffff', '#e2581f'];
let layer = null;
const fxLayer = () => {
  if (!layer?.isConnected) {
    layer = document.createElement('div');
    layer.className = 'fx-layer';
    document.body.appendChild(layer);
  }
  return layer;
};

function centre(el) {
  const r = el?.getBoundingClientRect();
  return r?.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
}

// Sparks and a ring flying out from the middle of `el`.
export function burst(el, { n = 12, size = 80 } = {}) {
  const at = centre(el);
  if (!at || calm()) return;
  const root = fxLayer();
  const add = (cls, from, to, ms, color) => {
    const p = document.createElement('i');
    p.className = cls;
    p.style.cssText = `left:${at.x}px;top:${at.y}px;${color ? `background:${color}` : ''}`;
    root.appendChild(p);
    const a = p.animate([{ opacity: 1, transform: from }, { opacity: 0, transform: to }], { duration: ms, easing: 'cubic-bezier(.1,.75,.3,1)', fill: 'forwards' });
    a.onfinish = () => p.remove();
  };
  add('fx-ring', 'scale(.2)', `scale(${size / 32})`, 480);
  for (let i = 0; i < n; i++) {
    const angle = (i / n) * 360 + Math.random() * 20;
    add('fx-spark', `rotate(${angle}deg) translateX(8px)`, `rotate(${angle}deg) translateX(${size * (0.7 + Math.random() * 0.6)}px) scaleX(.2)`, 450 + Math.random() * 350, COLORS[i % COLORS.length]);
  }
}

// A label such as "+320" that floats up from `el` and fades.
export function rise(el, text) {
  const at = centre(el);
  if (!at) return;
  const p = document.createElement('b');
  p.className = 'fx-rise';
  p.textContent = text;
  p.style.cssText = `left:${at.x}px;top:${at.y}px`;
  fxLayer().appendChild(p);
  const up = calm() ? 0 : -70;
  p.animate([
    { opacity: 0, transform: 'translate(-50%,-50%) scale(.6)' },
    { opacity: 1, transform: `translate(-50%,-50%) translateY(${up * 0.35}px) scale(1.15)`, offset: 0.2 },
    { opacity: 1, transform: `translate(-50%,-50%) translateY(${up * 0.7}px)`, offset: 0.7 },
    { opacity: 0, transform: `translate(-50%,-50%) translateY(${up}px)` },
  ], { duration: 1300, easing: 'ease-out' }).onfinish = () => p.remove();
}

export function bump(el, scale = 1.25) {
  if (el && !calm()) el.animate([{ transform: `scale(${scale})` }, { transform: 'scale(1)' }], { duration: 260, easing: 'cubic-bezier(.2,1.4,.4,1)' });
}

// Splits "+7,755" or "x14" into the number and what surrounds it; null when there is no number.
export function parseCount(text) {
  const m = /^(\D*)(\d[\d,]*)(.*)$/.exec(text);
  return m && { pre: m[1], n: Number(m[2].replaceAll(',', '')), post: m[3] };
}
export const showCount = (c, n) => c.pre + Math.round(n).toLocaleString('en-US') + c.post;

// A series of timed steps that a tap can finish early, and that stops when its screen is gone.
export class Reveal {
  constructor(alive) {
    this.alive = alive;
    this.skipped = calm();
  }

  skip() { this.skipped = true; }

  // Calls step(k) with k from 0 to 1 over `ms`. Always ends on exactly 1.
  // Resolves false if the screen went away, and nothing should follow.
  run(ms, step = () => {}) {
    return new Promise(done => {
      const t0 = performance.now();
      const frame = () => {
        if (!this.alive()) return done(false);
        const k = this.skipped ? 1 : Math.min(1, (performance.now() - t0) / ms);
        step(k);
        if (k < 1) requestAnimationFrame(frame);
        else done(true);
      };
      frame();
    });
  }
}
