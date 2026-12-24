// Two kinds of picture, and no emoji anywhere: they look different on every phone.
// Controls (back, close, share) are drawn lines on a 24 grid. Things (coins, trophies, gifts) are
// photographs of 3D models, made by scripts/render-art.mjs.
export const ART = {
  coin: 'coin', coins: 'coins', star: 'star', heart: 'heart', gift: 'gift', chest: 'chest', chestopen: 'chestopen', cup: 'gold', silver: 'silver', bronze: 'bronze', brace: 'brace', plus: 'spare', spark: 'torch',
  gear: 'gear', calendar: 'calendar', map: 'flag', leaf: 'zen', flame: 'flame', crown: 'crown', noads: 'noads', lock: 'lock', floors: 'stack',
};
const base = import.meta.env?.BASE_URL || './';
export const art = (file, cls = '') => `<img class="i ${cls}" src="${base}ui/${file}.webp" alt="" draggable="false">`;
// Fetched while the game loads, so no menu ever fills in piece by piece.
export const loadArt = () => Promise.all(Object.values(ART).map(file => { const i = new Image(); i.src = `${base}ui/${file}.webp`; return i.decode().catch(() => {}); }));

const P = {
  pause: '<path d="M8 5v14M16 5v14"/>',
  play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/>',
  home: '<path d="m3.5 11.5 8.5-7.5 8.5 7.5M6 9.5V20h12V9.5M10 20v-5.5h4V20"/>',
  share: '<path d="M12 15V3.5M7.8 7.3 12 3.3l4.2 4M6 11.5H4.5V20.5h15v-9H18"/>',
  again: '<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4.5 4v4.5H9"/>',
  left: '<path d="m15 5-7 7 7 7"/>', right: '<path d="m9 5 7 7-7 7"/>',
  check: '<path d="m4.5 12.5 5 5 10-11"/>',
  video: '<path d="M3 6h12.500v12H3zM15.5 10.5 21 7.500v9l-5.5-3z"/>',
};
export const icon = (name, cls = '') => (ART[name] ? art(ART[name], cls)
  : `<svg class="i ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name]}</svg>`);
