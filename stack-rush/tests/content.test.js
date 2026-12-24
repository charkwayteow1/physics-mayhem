import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { MATERIALS } from '../src/materials.js';
import { CRANES } from '../src/crane.js';
import { ART, icon } from '../src/icons.js';

const src = new URL('../src/', import.meta.url);
const files = readdirSync(src).map(f => [f, readFileSync(new URL(f, src), 'utf8')]);

test('no emoji anywhere in the game', () => {
  for (const [f, text] of [...files, ['index.html', readFileSync(new URL('../index.html', import.meta.url), 'utf8')]]) {
    assert.equal(text.match(/\p{Extended_Pictographic}/u)?.[0], undefined, f);
  }
});

test('every icon that is asked for is drawn', () => {
  for (const [f, text] of files) for (const m of text.matchAll(/(?:icon\(|icon: )'([a-z]+)'/g)) assert.match(icon(m[1]), /<(path|img)/, `${m[1]} in ${f}`);
});

test('every kind of floor, crane and menu object has its picture', () => {
  for (const file of [...Object.values(ART), ...Object.keys(CRANES).map(id => `crane-${id}`)]) assert.ok(existsSync(new URL(`../public/ui/${file}.webp`, import.meta.url)), file);
  for (const id of Object.keys(MATERIALS)) assert.ok(existsSync(new URL(`../public/floors/${id}.webp`, import.meta.url)), id);
});
