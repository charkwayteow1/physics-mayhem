import { test } from 'node:test';
import assert from 'node:assert/strict';
import './setup.js';
import { loadSave } from '../src/save.js';
import { ensureMissions, progressMission, claimableCount } from '../src/missions.js';

test('three distinct missions per day, the same for everyone on that day', () => {
  const a = ensureMissions(loadSave()), b = ensureMissions(loadSave());
  assert.equal(a.list.length, 3);
  assert.equal(new Set(a.list.map(m => m.type)).size, 3);
  assert.deepEqual(a.list.map(m => m.type), b.list.map(m => m.type));
});

test('progress accumulates, "best" missions keep the max, and completion is reported once', () => {
  const s = loadSave();
  s.missions = { date: ensureMissions(s).date, list: [
    { type: 'blocks', n: 10, progress: 0, claimed: false, reward: 100 },
    { type: 'combo', n: 15, progress: 0, claimed: false, reward: 100 },
  ] };
  assert.equal(progressMission(s, 'blocks', 6).length, 0);
  assert.equal(progressMission(s, 'blocks', 6).length, 1);
  assert.equal(s.missions.list[0].progress, 10, 'progress is capped at the goal');
  assert.equal(progressMission(s, 'blocks', 6).length, 0, 'a finished mission does not complete again');
  progressMission(s, 'combo', 12);
  progressMission(s, 'combo', 4);
  assert.equal(s.missions.list[1].progress, 12, 'max-type missions keep the best value, not the sum');
  assert.equal(claimableCount(s), 1);
});

test('a new day pays finished missions that were never claimed, once', () => {
  const s = loadSave();
  s.coins = 50;
  const earned = s.stats.coinsEarned;
  s.missions = { date: '2020-01-01', list: [
    { type: 'blocks', n: 10, progress: 10, claimed: false, reward: 300 },
    { type: 'combo', n: 15, progress: 15, claimed: true, reward: 100 },
    { type: 'glass', n: 25, progress: 24, claimed: false, reward: 200 },
  ] };
  assert.equal(ensureMissions(s).paid, 300, 'not the claimed one, nor the unfinished one');
  assert.equal(s.coins, 350);
  assert.equal(s.stats.coinsEarned, earned + 300);
  assert.equal(ensureMissions(s).list.length, 3);
  assert.equal(s.coins, 350, 'only once');
});
