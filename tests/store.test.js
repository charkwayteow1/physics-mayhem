import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Store, PRODUCTS } from '../src/store.js';
import { hasWeapon, modeOpen, perks, topLevel } from '../src/perks.js';
import { Ads } from '../src/ads.js';

const id = name => 'com.charkwayteow1.physicsmayhem.' + name;
const none = { weapons: false, stages: false, noads: false };
beforeEach(() => Object.assign(perks, none));

// A stand-in for StoreKit that remembers what is owned.
function setup(owned = []) {
  const sdk = {
    ids: [...owned], next: 'bought', offline: false,
    onOwned: async cb => { sdk.push = ids => { sdk.ids = ids; cb(ids); }; },
    owned: async () => sdk.ids,
    products: async ids => { if (sdk.offline) throw new Error('offline'); return ids.map(i => ({ id: i, price: '$1.99' })); },
    buy: async i => { if (sdk.next === 'error') throw new Error('no'); if (sdk.next === 'bought') sdk.ids.push(i); return { status: sdk.next, owned: sdk.ids }; },
    restore: async () => ({ status: sdk.next === 'cancelled' ? 'cancelled' : 'done', owned: sdk.ids }),
  };
  return { sdk, store: new Store(sdk) };
}

test('each purchase gives exactly what it says, and everything gives all three', async () => {
  for (const [name, gives] of [['weapons', { weapons: true }], ['stages', { stages: true }], ['noads', { noads: true }], ['everything', { weapons: true, stages: true, noads: true }]]) {
    Object.assign(perks, none);
    const { store } = setup();
    await store.start();
    assert.deepEqual(perks, none);
    assert.equal(await store.buy(id(name)), 'bought');
    assert.deepEqual(perks, { ...none, ...gives }, name);
  }
});

test('cancelled, pending and failed purchases give nothing', async () => {
  const { sdk, store } = setup();
  await store.start();
  for (const [next, want] of [['cancelled', 'cancelled'], ['pending', 'pending'], ['error', 'failed']]) {
    sdk.next = next;
    assert.equal(await store.buy(id('everything')), want);
    assert.deepEqual(perks, none);
  }
});

test('a refund takes the perk away, and only that one', async () => {
  const { sdk, store } = setup([id('weapons'), id('everything')]);
  await store.start();
  assert.equal(perks.noads, true);
  sdk.push([id('weapons')]);
  assert.deepEqual(perks, { ...none, weapons: true });
});

test('restore says whether it found anything', async () => {
  const { sdk, store } = setup();
  await store.start();
  assert.equal(await store.restore(), 'none');
  sdk.ids = [id('stages')];
  assert.equal(await store.restore(), 'restored');
  assert.equal(perks.stages, true);
});

test('buying the three separately counts as owning everything', async () => {
  const { store } = setup([id('weapons'), id('stages'), id('noads')]);
  await store.start();
  assert.equal(store.has(PRODUCTS.find(p => p.id === id('everything'))), true);
});

test('offline: purchases still work, and prices load on a later try', async () => {
  const { sdk, store } = setup([id('noads')]);
  sdk.offline = true;
  await store.start();
  await new Promise(r => setImmediate(r));
  assert.equal(perks.noads, true);
  assert.deepEqual(store.prices, {});
  sdk.offline = false;
  await store.loadPrices();
  assert.equal(store.prices[id('noads')], '$1.99');
});

test('no prices: the screen is not told to redraw, which would ask again forever', async () => {
  const { sdk, store } = setup();
  let asked = 0, redraws = 0;
  sdk.products = async () => { asked++; if (asked > 50) throw new Error('looping'); return []; };
  store.onChange = () => { redraws++; store.loadPrices(); }; // as the store screen does
  await store.start();
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  assert.deepEqual([asked, redraws], [1, 0]);
});

test('stages open a hundred at a time and every mode, without touching progress', () => {
  const save = { level: 5, unlocked: { cannonball: true } };
  assert.equal(topLevel(save), 5);
  assert.equal(modeOpen(save, 8), false);
  perks.stages = true;
  assert.equal(topLevel(save), 100);
  assert.equal(topLevel({ level: 100 }), 200);
  assert.equal(modeOpen(save, 8), true);
  assert.equal(hasWeapon(save, 'meteor'), false);
  perks.weapons = true;
  assert.equal(hasWeapon(save, 'meteor'), true);
  assert.deepEqual(save, { level: 5, unlocked: { cannonball: true } });
});

test('no ads: nothing is asked or loaded, rewards are free, and a refund brings ads back', async () => {
  const log = [];
  const sdk = { consent: async () => { log.push('consent'); return { canRequestAds: true }; }, initialize: async () => {}, load: async k => { log.push(k); }, show: async k => { log.push('show ' + k); return { shown: true, rewarded: true }; } };
  const ads = new Ads(sdk, { now: () => 1e9 });
  ads.openedAt = 0;
  ads.setAdFree(true);
  await ads.start();
  for (let i = 0; i < 9; i++) ads.runFinished();
  assert.equal(await ads.maybeInterstitial(50), false);
  assert.equal(ads.canReward(), true);
  assert.equal(await ads.reward(), true);
  assert.deepEqual(log, []);
  ads.setAdFree(false);
  assert.equal(ads.canReward(), false);
  await ads.start();
  await new Promise(r => setImmediate(r));
  assert.equal(await ads.maybeInterstitial(50), true);
});

test('the Xcode test store sells the same four products', () => {
  const cfg = JSON.parse(readFileSync(new URL('../ios/App/Purchases.storekit', import.meta.url)));
  assert.deepEqual(cfg.products.map(p => p.productID).sort(), PRODUCTS.map(p => p.id).sort());
  assert.ok(cfg.products.every(p => p.type === 'NonConsumable'));
});
