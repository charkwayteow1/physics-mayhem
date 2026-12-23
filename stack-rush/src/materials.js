// The floors the crane can deliver. Every trait is something the player can see happen.
// h: metres added. m: weight. unit: metres to world units is UNIT.
export const UNIT = 0.3;
export const WIDTH = 2.4;

export const MATERIALS = {
  concrete: { name: 'Concrete', h: 3, m: 1, cost: 0, line: 'Solid and simple. Always on site.' },
  timber: { name: 'Timber', h: 3, m: 0.5, cost: 300, line: 'Half the weight, so a sloppy drop tilts the tower less.' },
  brick: { name: 'Brick', h: 3, m: 1.1, cost: 700, zone: 1.4, line: 'Easier Perfects: the target is wider.' },
  glass: { name: 'Glass', h: 4, m: 0.8, cost: 1400, limit: 0.26, perfectCoins: 2, line: 'A Perfect pays double. A bad drop shatters it.' },
  steel: { name: 'Steel', h: 5, m: 1.6, cost: 2400, stiff: 0.82, line: 'Tall, heavy and stiff: the tower sways less.' },
  damper: { name: 'Damper', h: 2, m: 0.9, cost: 3600, calm: true, line: 'Rubber bearings stop the sway when it lands.' },
  ice: { name: 'Ice', h: 6, m: 1, cost: 5200, slides: true, line: 'The tallest floor, but it slides unless it is Perfect.' },
  garden: { name: 'Garden', h: 3, m: 1, cost: 7500, heals: true, line: 'A Perfect gives you back a heart.' },
  // Never bought: the crane brings one now and then.
  gold: { name: 'Gold', h: 3, m: 1.2, cost: 0, gift: true, line: 'A surprise delivery. A Perfect pays 25 coins.' },
};

export const OWNABLE = Object.keys(MATERIALS).filter(k => !MATERIALS[k].gift);
export const LOADOUT_SIZE = 5; // concrete plus four
