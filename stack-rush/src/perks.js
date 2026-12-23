// What the player has bought in the iOS app (see store.js). Always off on the website.
// Kept apart from the save, so a reset can't lose a purchase.
import { OWNABLE } from './materials.js';

export const perks = { floors: false, challenges: false, noads: false };
export const ownedFloors = save => (perks.floors ? OWNABLE : save.floors);
