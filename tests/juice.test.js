import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCount, showCount } from '../src/juice.js';

test('numbers on the results card split, count and come back exactly as written', () => {
  for (const text of ['+7,755', '82%', 'x14', '3/5', '1,234,567', '0']) {
    const c = parseCount(text);
    assert.equal(showCount(c, c.n), text);
  }
  assert.equal(showCount(parseCount('+7,755'), 0), '+0');
  assert.equal(parseCount('Missed'), null);
});
