// Line icons (24px grid, drawn with currentColor) that replace emoji in the interface.
const S = (body, fill = false) => `<svg class="ic${fill ? ' fill' : ''}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  coin: S('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M9.6 9.6c.5-.9 1.4-1.3 2.4-1.3 1.5 0 2.5.8 2.5 1.9 0 2.6-5 1.4-5 4 0 1.1 1.1 1.9 2.5 1.9 1 0 2-.4 2.5-1.3"/>'),
  trophy: S('<path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v3M8.5 20h7M9.5 17h5v3h-5z"/>'),
  star: S('<path d="M12 3.2l2.6 5.5 6 .8-4.4 4.1 1.1 5.9L12 16.6l-5.3 2.9 1.1-5.9-4.4-4.1 6-.8z"/>', true),
  starO: S('<path d="M12 3.2l2.6 5.5 6 .8-4.4 4.1 1.1 5.9L12 16.6l-5.3 2.9 1.1-5.9-4.4-4.1 6-.8z"/>'),
  camera: S('<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  lock: S('<rect x="5" y="10.5" width="14" height="10" rx="1"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>'),
  unlock: S('<rect x="5" y="10.5" width="14" height="10" rx="1"/><path d="M8 10.5V8a4 4 0 0 1 7.6-1.7"/>'),
  retry: S('<path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M19.5 4v4.5H15"/>'),
  bolt: S('<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>'),
  gift: S('<rect x="4" y="9" width="16" height="11"/><path d="M3 9h18M12 9v11M12 9c-1.5-3.5-5.5-4-5.5-1.5S10 9 12 9zm0 0c1.5-3.5 5.5-4 5.5-1.5S14 9 12 9z"/>'),
  cart: S('<path d="M3 4h2.5l2.2 11h10.6l2-7.5H6.6"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>'),
  pause: S('<path d="M8.5 5v14M15.5 5v14"/>'),
  flask: S('<path d="M9.5 3h5M10.5 3v6L5 19.5h14L13.5 9V3M7.5 15h9"/>'),
  palette: S('<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.6-1 1-1.9-.7-1 0-2.3 1.2-2.3H17a3.5 3.5 0 0 0 3.5-3.5c0-5.1-3.8-9.3-8.5-9.3z"/><circle cx="7.8" cy="11" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="8" r="1"/>'),
  crate: S('<path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/>'),
  share: S('<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4M8.2 13.2l7.6 4"/>'),
  arrow: S('<path d="M5 12h13M13 6.5l5.5 5.5-5.5 5.5"/>'),
  fullscreen: S('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  slow: S('<path d="M7 3.5h10M7 20.5h10M8 3.5c0 4 8 4.5 8 8.5s-8 4.5-8 8.5M16 3.5c0 4-8 4.5-8 8.5s8 4.5 8 8.5"/>'),
  close: S('<path d="M6 6l12 12M18 6L6 18"/>'),
  timer: S('<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M9.5 2.5h5"/>'),
  burst: S('<path d="M12 2.5l1.8 5.3 5-2.3-2.3 5 5.3 1.5-5.3 1.8 2.3 5-5-2.3L12 21.5l-1.8-5.3-5 2.3 2.3-5L2.5 12l5.3-1.8-2.3-5 5 2.3z"/>'),
  moon: S('<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>'),
  map: S('<path d="M3.5 6.5l5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2z"/><path d="M9 4.5v13M15 6.5v13"/>'),
  calendar: S('<rect x="3.5" y="5" width="17" height="15.5" rx="1"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
  gear: S('<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.6M12 18.6v2.6M21.2 12h-2.6M5.4 12H2.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8M18.5 18.5l-1.8-1.8M7.3 7.3L5.5 5.5"/><circle cx="12" cy="12" r="6.5"/>'),
  flame: S('<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.6 3-5.4 3.5-9.3 2.5 1.6 3.6 3.6 3.6 5.6.9-.6 1.5-1.7 1.6-3 2.4 1.9 4.3 4.3 4.3 6.9 0 3.5-2.6 6-6.5 6z"/>'),
  target: S('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" />'),
  check: S('<path d="M4.5 12.5l5 5 10-11"/>'),
  dice: S('<rect x="4" y="4" width="16" height="16" rx="2"/><circle cx="8.5" cy="8.5" r="1"/><circle cx="15.5" cy="15.5" r="1"/><circle cx="12" cy="12" r="1"/>'),
  tap: S('<path d="M9.5 11V5a1.5 1.5 0 0 1 3 0v5.5l4.6 1a2 2 0 0 1 1.5 2.3L17.8 20H10l-4-5 1-1 2.5 1.5"/>'),
  hand: S('<path d="M7 12V6.5a1.5 1.5 0 0 1 3 0V11M10 11V4.5a1.5 1.5 0 0 1 3 0V11M13 11V5.5a1.5 1.5 0 0 1 3 0V12M16 12V8.5a1.5 1.5 0 0 1 3 0v6A6.5 6.5 0 0 1 12.5 21h-.8A6.5 6.5 0 0 1 5.5 17L4 13.5a1.4 1.4 0 0 1 2.4-1.4L7 13"/>'),
  island: S('<path d="M3 15h18l-3 5H6z"/><path d="M6.5 15l4-7 2.5 3.5L15 9l3.5 6"/>'),
  chain: S('<path d="M10 14l4-4M8.5 11.5l-2 2a3 3 0 0 0 4.2 4.2l2-2M15.5 12.5l2-2a3 3 0 0 0-4.2-4.2l-2 2"/>'),
  up: S('<path d="M12 19.5V5M6.5 10.5L12 5l5.5 5.5"/>'),
  bulb: S('<path d="M9 18h6M10 21h4M8.2 14.5A6 6 0 1 1 15.8 14.5c-.8.7-1.3 1.6-1.3 2.5H9.5c0-.9-.5-1.8-1.3-2.5z"/>'),
  clipboard: S('<rect x="5" y="4.5" width="14" height="16.5" rx="1"/><path d="M9 4.5V3h6v1.5M8.5 10h7M8.5 14h7"/>'),
  download: S('<path d="M12 3.5v12M7 11l5 5 5-5M4.5 20.5h15"/>'),
  sound: S('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
};

const MAP = {
  '🪙': 'coin', '🏆': 'trophy', '★': 'star', '⭐': 'star', '☆': 'starO', '📸': 'camera', '🔒': 'lock', '🔓': 'unlock',
  '↻': 'retry', '⚡': 'bolt', '🎁': 'gift', '🛒': 'cart', '❚❚': 'pause', '🧪': 'flask', '🎨': 'palette', '📦': 'crate',
  '📣': 'share', '➤': 'arrow', '▶': 'arrow', '⛶': 'fullscreen', '🐢': 'slow', '✕': 'close', '⏱': 'timer', '💥': 'burst',
  '🌙': 'moon', '🗺': 'map', '📅': 'calendar', '⚙': 'gear', '🔥': 'flame', '🎯': 'target', '✓': 'check', '🎲': 'dice',
  '👆': 'tap', '✋': 'hand', '🏝': 'island', '⛓': 'chain', '⬆': 'up', '💡': 'bulb', '📋': 'clipboard', '📥': 'download',
  '🔊': 'sound', '🔈': 'sound', '🎵': 'sound', '🎶': 'sound',
};
const RE = new RegExp(`(${Object.keys(MAP).sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\uFE0F?`, 'gu');

export const icon = name => ICONS[name] || '';

// Swap emoji in every text node under `root` for inline icons (attributes are left alone).
export function iconize(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const hits = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) { RE.lastIndex = 0; if (RE.test(n.nodeValue)) hits.push(n); }
  for (const n of hits) {
    const span = document.createElement('span');
    span.className = 'icw';
    const esc = n.nodeValue.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    span.innerHTML = esc.replace(RE, (m, k) => ICONS[MAP[k]] || m);
    n.replaceWith(...span.childNodes);
  }
  return root;
}
