import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './setup.js';
import { loadSave, writeSave, exportSave, importSave, resetSave, todayKey, weekKey, setSaveMirror, restoreSave } from '../src/save.js';

beforeEach(() => localStorage.clear());

test('a fresh save has sensible defaults', () => {
  const s = loadSave();
  assert.equal(s.level, 1);
  assert.equal(s.coins, 0);
  assert.equal(s.unlocked.cannonball, true);
});

test('saves round-trip and old saves gain fields added later', () => {
  localStorage.setItem('physics-mayhem-save-v1', JSON.stringify({ level: 9, coins: 120, stats: { blocks: 5 } }));
  const s = loadSave();
  assert.equal(s.level, 9);
  assert.equal(s.stats.blocks, 5);
  assert.equal(s.stats.shots, 0, 'missing nested stats are filled from defaults');
  assert.ok(s.chest && s.settings, 'missing sections are filled from defaults');
  s.coins = 500;
  writeSave(s);
  assert.equal(loadSave().coins, 500);
});

test('a corrupted save falls back to a fresh one instead of crashing', () => {
  localStorage.setItem('physics-mayhem-save-v1', '{not json');
  assert.equal(loadSave().level, 1);
});

test('save codes move progress between browsers, and bad codes are rejected', () => {
  const s = loadSave();
  s.level = 33; s.coins = 4242; s.cannonSkin = 'gold';
  const code = exportSave(s);
  resetSave();
  importSave(code);
  const t = loadSave();
  assert.equal(t.level, 33);
  assert.equal(t.coins, 4242);
  assert.equal(t.cannonSkin, 'gold');
  assert.throws(() => importSave('hello'));
  assert.throws(() => importSave('PM1.' + btoa('{"coins":1}')));
});

test('todayKey uses the local calendar date', () => {
  assert.equal(todayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('weekKey is the Monday of the week, across month and year ends', () => {
  assert.equal(weekKey(new Date(2026, 11, 23)), '2026-12-21'); // Wednesday
  assert.equal(weekKey(new Date(2026, 11, 21)), '2026-12-21'); // Monday itself
  assert.equal(weekKey(new Date(2026, 11, 27, 23, 59)), '2026-12-21'); // Sunday night
  assert.equal(weekKey(new Date(2027, 0, 1)), '2026-12-28'); // Friday after New Year
});

test('the app backup follows every save, and only fills in for a missing one', () => {
  const seen = [];
  setSaveMirror(json => seen.push(json));
  try {
    const s = loadSave();
    s.level = 7;
    writeSave(s);
    assert.equal(JSON.parse(seen.at(-1)).level, 7);
    restoreSave(JSON.stringify({ level: 3 }));
    assert.equal(loadSave().level, 7, 'a backup never overwrites a save that is still there');
    localStorage.clear();
    restoreSave(seen.at(-1));
    assert.equal(loadSave().level, 7, 'a lost save comes back');
    resetSave();
    assert.equal(seen.at(-1), null, 'reset clears the backup too');
  } finally {
    setSaveMirror(null);
  }
});
