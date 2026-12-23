// The four one-time purchases in the iOS app. No StoreKit here: `sdk` is passed in (see native.js),
// so the rules can be unit tested in Node. Prices always come from Apple, in the player's currency.
import { perks } from './perks.js';

const ID = 'com.charkwayteow1.physicsmayhem.';

export const PRODUCTS = [
  { id: ID + 'everything', icon: 'crown', name: 'Everything', desc: 'Every weapon, stage and mode, and no more ads.', got: 'Everything is yours!', gives: ['weapons', 'stages', 'noads'] },
  { id: ID + 'weapons', icon: 'burst', name: 'All weapons', desc: 'The whole arsenal, ready to fire.', got: 'All weapons unlocked!', gives: ['weapons'] },
  { id: ID + 'stages', icon: 'map', name: 'All stages', desc: 'Pick any level, a hundred at a time, and play every mode.', got: 'All stages unlocked!', gives: ['stages'] },
  { id: ID + 'noads', icon: 'bolt', name: 'Remove ads', desc: 'No ads at all. Bonuses that needed an ad are free.', got: 'No more ads!', gives: ['noads'] },
];

export class Store {
  constructor(sdk) {
    this.sdk = sdk;
    this.prices = {}; // product id -> price as Apple words it, e.g. "$1.99"
    this.onChange = () => {};
  }

  // Resolves once we know what is owned. Never rejects: a store problem must not stop the game.
  start() {
    this.ready ??= (async () => {
      try {
        await this.sdk.onOwned(ids => this.setOwned(ids));
        this.setOwned(await this.sdk.owned());
      } catch (e) { console.warn('Purchases could not be read', e); }
      this.loadPrices();
    })();
    return this.ready;
  }

  // Safe to call again: the first try fails when the phone is offline.
  async loadPrices() {
    if (this.loading || Object.keys(this.prices).length) return;
    this.loading = true;
    try {
      const list = await this.sdk.products(PRODUCTS.map(p => p.id));
      this.prices = Object.fromEntries(list.map(p => [p.id, p.price]));
    } catch (e) {
      console.warn('No prices', e);
    } finally {
      this.loading = false;
    }
    // Only when there is something new to show: the store screen asks again each time it is drawn.
    if (Object.keys(this.prices).length) this.onChange();
  }

  // `ids` is the full list Apple says is owned now, so a refund switches its perks back off.
  setOwned(ids) {
    const next = PRODUCTS.filter(p => ids.includes(p.id)).flatMap(p => p.gives);
    let changed = false;
    for (const k of Object.keys(perks)) {
      const on = next.includes(k);
      if (perks[k] !== on) { perks[k] = on; changed = true; }
    }
    if (changed) this.onChange();
  }

  // True too when other purchases already cover everything this one gives.
  has(product) { return product.gives.every(k => perks[k]); }

  // 'bought', 'cancelled', 'pending' (a parent has to approve it) or 'failed'.
  async buy(id) {
    try {
      const { status, owned } = await this.sdk.buy(id);
      if (owned) this.setOwned(owned);
      return status;
    } catch (e) {
      console.warn('Purchase failed', e);
      return 'failed';
    }
  }

  // 'restored', 'none' (nothing to bring back), 'cancelled' or 'failed'.
  async restore() {
    try {
      const { status, owned } = await this.sdk.restore();
      this.setOwned(owned);
      return status === 'cancelled' ? status : Object.values(perks).some(Boolean) ? 'restored' : 'none';
    } catch (e) {
      console.warn('Restore failed', e);
      return 'failed';
    }
  }
}
