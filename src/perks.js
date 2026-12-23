// What the player has bought in the iOS app (see store.js). Always off on the website.
// Kept apart from the save, so a save code can't carry a purchase and a reset can't lose one.
export const perks = { weapons: false, stages: false, noads: false };

export const hasWeapon = (save, id) => perks.weapons || !!save.unlocked[id];

// The highest level that can be picked. With every stage bought there are always at least a
// hundred open, and another hundred each time the player gets through those.
export const topLevel = save => (perks.stages ? Math.ceil((save.level + 1) / 100) * 100 : save.level);

export const modeOpen = (save, level) => perks.stages || save.level >= level;
