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

import { annotatieDoos, annotatieOp, vlekOp } from '../src/wissen-kies.js';

test('annotation boxes and the smallest under the pointer', () => {
  const anns = [
    { id: 'a', page: 1, type: 'box', x: 0, y: 0, width: 100, height: 100 },
    { id: 'b', page: 1, type: 'textbox', x: 10, y: 10, width: 20, height: 10 },
    { id: 'c', page: 1, type: 'line', startX: 50, startY: 50, endX: 90, endY: 50 },
    { id: 'd', page: 2, type: 'box', x: 0, y: 0, width: 100, height: 100 },
    { id: 'r', page: 1, type: 'redaction', x: 0, y: 0, width: 100, height: 100 },
  ];
  assert.equal(annotatieOp(anns, 1, 15, 15).annotation.id, 'b');
  assert.equal(annotatieOp(anns, 1, 70, 51).annotation.id, 'c');
  assert.equal(annotatieOp(anns, 1, 5, 90).annotation.id, 'a');
  assert.equal(annotatieOp(anns, 1, 500, 500), null);
  assert.deepEqual(annotatieDoos(anns[2]), { x: 50, y: 50, width: 40, height: 0 });
});

const vlak = (w, h, blokken) => {
  const d = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const [x0, y0, x1, y1] of blokken) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 0; }
  return d;
};
test('a picture found from pixels; ink within the gap joins, far ink does not', () => {
  const d = vlak(100, 100, [[20, 20, 40, 40], [43, 20, 60, 40], [80, 80, 90, 90]]);
  assert.deepEqual(vlekOp(d, 100, 100, 30, 30).doos, { x: 20, y: 20, width: 41, height: 21 });
  assert.deepEqual(vlekOp(d, 100, 100, 85, 85).doos, { x: 80, y: 80, width: 11, height: 11 });
  assert.equal(vlekOp(d, 100, 100, 5, 60), null);
});
test('ink running to the tile edge is too big', () => {
  const d = vlak(50, 50, [[0, 20, 49, 22]]);
  assert.deepEqual(vlekOp(d, 50, 50, 25, 21), { tegroot: true });
});

import { ringKleur } from '../src/wissen-kies.js';
test('paper colour around a box', () => {
  const w = 20, h = 20, d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { d[i * 4] = 252; d[i * 4 + 1] = 230; d[i * 4 + 2] = 232; d[i * 4 + 3] = 255; }
  for (let y = 8; y < 12; y++) for (let x = 8; x < 12; x++) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 0; }
  assert.equal(ringKleur(d, w, h, { x: 8, y: 8, width: 4, height: 4 }), '#fce6e8');
  assert.equal(ringKleur(new Uint8ClampedArray(16), 2, 2, { x: 0, y: 0, width: 2, height: 2 }), '#ffffff');
});

import { kandidaten, vlekken } from '../src/wissen-kies.js';
test('candidates inside an area', () => {
  const box = { x: 0, y: 0, width: 100, height: 100 };
  const text = [t(10, 50, 30, 8, 'NOTE'), t(300, 50, 30, 8, 'FAR')];
  const edges = [
    { x1: 10, y1: 10, x2: 40, y2: 10 }, { x1: 40, y1: 10, x2: 34, y2: 13 },      // an arrow
    { x1: 60, y1: 60, x2: 90, y2: 60 },                                           // a line
    { x1: 90, y1: 90, x2: 400, y2: 90 },                                          // runs out of the area
  ];
  const anns = [{ id: 'm', page: 1, type: 'textbox', x: 5, y: 70, width: 20, height: 10 }, { id: 'o', page: 2, type: 'box', x: 5, y: 70, width: 20, height: 10 }];
  const k = kandidaten(box, { text, edges, anns, page: 1 });
  assert.equal(k.filter((c) => c.soort === 'text').length, 1);
  assert.equal(k.filter((c) => c.soort === 'shape').length, 2);
  assert.equal(k.filter((c) => c.soort === 'annotation').map((c) => c.id).join(), 'm');
});
test('ink pieces with exact rectangles', () => {
  const d = vlak(60, 60, [[10, 10, 30, 11], [10, 12, 11, 25], [45, 45, 50, 50]]);   // an L and a square
  const v = vlekken(d, 60, 60, { gap: 2 });
  assert.equal(v.length, 2);
  const l = v.find((x) => x.doos.x === 10);
  assert.deepEqual(l.doos, { x: 10, y: 10, width: 21, height: 16 });
  assert.equal(l.rects.reduce((s, r) => s + r.w * r.h, 0), l.pixels);
});
