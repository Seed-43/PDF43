import test from 'node:test';
import assert from 'node:assert/strict';
import { tekstDoos, tekstOp, vormOp, ruimer } from '../src/wissen-kies.js';

// A horizontal line of text, 10 pt high, 50 pt wide, baseline at y = 100 (page y down).
const t = (x, y, w, h, s) => ({ text: s, x, y, width: w, height: h, transform: [h, 0, 0, -h, x, y] });

test('text box', () => {
  const d = tekstDoos(t(20, 100, 50, 10, 'NOTE'));
  assert.ok(Math.abs(d.x - 20) < 1e-6 && Math.abs(d.width - 50) < 1e-6);
  assert.ok(Math.abs(d.height - 10) < 1e-6 && Math.abs(d.y - 90) < 1e-6);
});
test('text under the pointer, smallest wins, blank skipped', () => {
  const items = [t(20, 100, 200, 12, 'WHOLE LINE'), t(30, 100, 20, 8, 'AB'), t(30, 100, 20, 8, ' ')];
  assert.equal(tekstOp(items, 35, 96).item.text, 'AB');
  assert.equal(tekstOp(items, 300, 96), null);
});
test('an arrow is the joined segments', () => {
  const e = [
    { x1: 0, y1: 0, x2: 40, y2: 0 },        // shaft
    { x1: 40, y1: 0, x2: 34, y2: 3 },       // head
    { x1: 40, y1: 0, x2: 34, y2: -3 },
    { x1: 500, y1: 500, x2: 510, y2: 500 }, // somewhere else
  ];
  const v = vormOp(e, 20, 0.5);
  assert.equal(v.lijnen, 3);
  assert.deepEqual(v.doos, { x: 0, y: -3, width: 40, height: 6 });
  assert.equal(vormOp(e, 200, 200), null);
});
test('a big connected drawing is refused', () => {
  const e = Array.from({ length: 200 }, (_, i) => ({ x1: i, y1: 0, x2: i + 1, y2: 0 }));
  assert.deepEqual(vormOp(e, 5, 0), { tegroot: true });
});
test('grown box', () => {
  assert.deepEqual(ruimer({ x: 10, y: 10, width: 5, height: 5 }, 1), { x: 9, y: 9, width: 7, height: 7 });
});
