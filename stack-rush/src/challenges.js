// Sixty set levels in six chapters. Stars: 1 build it, 2 lose no hearts, 3 land enough Perfects.
// Each row: name, floors to build, Perfects for the third star, what is different about it.
const M = (...loadout) => ({ loadout });

export const CHAPTERS = [
  { name: 'Foundations', place: 'city', line: 'Learn the crane', levels: [
    ['First delivery', 5, 2, { swing: 0.8 }],
    ['Up we go', 8, 3, { swing: 0.85 }],
    ['Mixed load', 9, 3, { ...M('concrete', 'brick'), swing: 0.9 }],
    ['Weld it', 10, 5, {}],
    ['Light timber', 11, 4, M('timber')],
    ['Finish the job', 8, 4, { start: 6, lean: 0.13 }],
    ['Quick hook', 10, 4, { swing: 1.25 }],
    ['Red steel', 10, 4, M('steel', 'concrete')],
    ['Long arm', 12, 5, { reach: 1.12 }],
    ['Topping out', 16, 7, M('concrete', 'brick', 'timber')],
  ] },
  { name: 'Old Town', place: 'city', line: 'Narrow plots, leaning towers', levels: [
    ['Narrow plot', 8, 3, { width: 0.85 }],
    ['Red brick', 12, 6, { ...M('brick'), width: 0.85 }],
    ['The leaning tower', 9, 4, { start: 8, lean: 0.15 }],
    ['Bell tower', 12, 4, { ...M('brick', 'timber'), width: 0.8 }],
    ['One heart', 10, 4, { hearts: 1 }],
    ['Other way round', 10, 5, { start: 8, lean: -0.155 }],
    ['Glass front', 10, 5, M('glass', 'brick')],
    ['Slim timber', 14, 5, { ...M('timber'), width: 0.75 }],
    ['Fast and narrow', 11, 4, { width: 0.8, swing: 1.2 }],
    ['Cathedral', 18, 7, { ...M('brick', 'concrete', 'glass'), width: 0.85 }],
  ] },
  { name: 'High Winds', place: 'city', line: 'Wait for the gust to pass', levels: [
    ['Fresh breeze', 10, 4, { wind: 0.35 }],
    ['Weather vane', 11, 4, { wind: 0.45 }],
    ['Steel spine', 12, 5, { ...M('steel', 'concrete'), wind: 0.55 }],
    ['No brace', 10, 4, { wind: 0.4, braces: 0 }],
    ['Damped down', 13, 5, { ...M('damper', 'concrete'), wind: 0.7 }],
    ['Gale warning', 12, 4, { wind: 0.75 }],
    ['Timber in a gale', 13, 5, { ...M('timber', 'steel'), wind: 0.7 }],
    ['Leaning into it', 10, 4, { wind: 0.6, start: 8, lean: 0.12 }],
    ['Storm crane', 12, 4, { wind: 0.8, swing: 1.15 }],
    ['Eye of the storm', 18, 7, { ...M('steel', 'damper', 'concrete'), wind: 0.9 }],
  ] },
  { name: 'Harbour', place: 'harbour', line: 'Build on a rocking barge', levels: [
    ['Calm water', 8, 3, { rock: 0.012 }],
    ['Slack tide', 10, 4, { rock: 0.016 }],
    ['Loose cargo', 10, 4, { ...M('timber', 'concrete'), rock: 0.02 }],
    ['Lighthouse', 12, 5, { ...M('brick'), rock: 0.018, width: 0.88 }],
    ['Ferry wash', 10, 4, { rock: 0.026 }],
    ['Sea legs', 12, 5, { ...M('damper', 'concrete'), rock: 0.028 }],
    ['Heavy lift', 11, 4, { ...M('steel'), rock: 0.022 }],
    ['Sea breeze', 11, 4, { rock: 0.02, wind: 0.5 }],
    ['Swell', 12, 4, { rock: 0.032 }],
    ['Harbour master', 17, 7, { ...M('steel', 'damper', 'brick'), rock: 0.026, wind: 0.35 }],
  ] },
  { name: 'Moving Ground', place: 'city', line: 'The whole site slides', levels: [
    ['On rails', 8, 3, { slide: 0.35 }],
    ['Steady tram', 10, 4, { slide: 0.5 }],
    ['Moving target', 10, 5, { ...M('brick'), slide: 0.7 }],
    ['Short swing', 11, 4, { slide: 0.7, reach: 0.8 }],
    ['Glass on wheels', 10, 5, { ...M('glass', 'brick'), slide: 0.45 }],
    ['Express', 11, 4, { slide: 0.6, swing: 1.2 }],
    ['Slim on rails', 11, 4, { ...M('brick', 'timber'), slide: 0.5, width: 0.85 }],
    ['Crosswind', 12, 4, { slide: 0.6, wind: 0.6 }],
    ['Runaway site', 12, 5, { ...M('timber', 'steel'), slide: 0.95 }],
    ['End of the line', 17, 6, { ...M('concrete', 'steel', 'brick'), slide: 0.75, wind: 0.3 }],
  ] },
  { name: 'Summit', place: 'city', line: 'Start above the clouds', levels: [
    ['Above the clouds', 10, 4, { start: 20 }],
    ['First ice', 9, 4, { ...M('ice', 'concrete'), start: 20 }],
    ['Thin air', 11, 4, { start: 28, swing: 1.15 }],
    ['Sky garden', 12, 5, { ...M('garden', 'glass'), start: 28 }],
    ['Sunset shift', 12, 5, { ...M('timber', 'glass'), start: 36, wind: 0.5 }],
    ['Northern lights', 12, 5, { ...M('concrete', 'ice', 'brick'), start: 52 }],
    ['Black ice', 10, 5, { ...M('ice'), start: 52 }],
    ['Night wind', 13, 5, { ...M('steel', 'damper', 'timber'), start: 56, wind: 0.8 }],
    ['Edge of space', 13, 5, { start: 74, swing: 1.2, wind: 0.2 }],
    ['Orbital', 20, 8, { ...M('steel', 'glass', 'brick', 'damper', 'garden'), start: 76, wind: 0.4 }],
  ] },
];

export const CHALLENGES = CHAPTERS.flatMap((c, k) => c.levels.map(([name, floors, perfects, o], i) => ({
  id: k * 10 + i, chapter: k, name, floors, perfects, place: c.place,
  options: { loadout: ['concrete'], gifts: false, endless: false, wind: 0, tempo: 6 + k * 7 + i, seed: 1000 + k * 10 + i, ...o },
})));

// Plain words for what makes a level different, for its card.
export function twists({ options: o }) {
  const t = [];
  if (o.start) t.push(o.lean ? 'Starts on a leaning tower' : `Starts ${o.start * 3} m up`);
  if (o.rock) t.push('Rocking barge');
  if (o.slide) t.push('Moving ground');
  if (o.wind >= 0.3) t.push(o.wind > 0.7 ? 'Strong gusts' : 'Gusts');
  if (o.width) t.push('Narrow floors');
  if (o.swing > 1) t.push('Fast crane');
  if (o.reach > 1) t.push('Wide swing');
  if (o.hearts === 1) t.push('One heart');
  if (o.braces === 0) t.push('No brace');
  return t;
}

export const starLines = c => [`Build ${c.floors} floors`, 'Lose no hearts', `Land ${c.perfects} Perfects`];

export function starsFor(c, sim) {
  if (sim.blocks.length - (c.options.start || 0) < c.floors) return 0;
  return 1 | (sim.misses === 0 ? 2 : 0) | (sim.perfects >= c.perfects ? 4 : 0);
}
export const countStars = bits => (bits & 1) + ((bits >> 1) & 1) + ((bits >> 2) & 1);
