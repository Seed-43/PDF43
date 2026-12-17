import test from 'node:test';
import assert from 'node:assert/strict';
import { regelsVanWoorden, lettergrootteVoorRegels } from '../src/ocr/tekst.js';

const w = (text, left, top, height = 10) => ({ text, left, top, width: text.length * 6, height });

test('words become lines, top to bottom, left to right', () => {
  const r = regelsVanWoorden([w('world', 40, 2), w('Second', 0, 20), w('Hello', 0, 0), w('line', 40, 21)]);
  assert.equal(r.tekst, 'Hello world\nSecond line');
});

test('a slightly higher word stays on its line', () => {
  assert.equal(regelsVanWoorden([w('A', 0, 0), w('B', 20, -2), w('C', 40, 3)]).tekst, 'A B C');
});

test('typical height is the middle one', () => {
  assert.equal(regelsVanWoorden([w('a', 0, 0, 8), w('b', 10, 0, 10), w('c', 20, 0, 40)]).hoogte, 10);
});

test('nothing read gives empty text', () => {
  assert.deepEqual(regelsVanWoorden([]), { tekst: '', hoogte: 0 });
  assert.deepEqual(regelsVanWoorden([w('  ', 0, 0)]), { tekst: '', hoogte: 0 });
});

test('font size follows the box height and the number of lines', () => {
  assert.equal(lettergrootteVoorRegels(140, 10), 10);
  assert.equal(lettergrootteVoorRegels(20, 1), 14.5);
  assert.equal(lettergrootteVoorRegels(5, 3), 6);
  assert.equal(lettergrootteVoorRegels(900, 1), 48);
});
