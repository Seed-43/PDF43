import test from 'node:test';
import assert from 'node:assert/strict';
import { annotatieDoos, ringKleur } from '../src/wissen-kies.js';

test('annotation boxes', () => {
  assert.deepEqual(annotatieDoos({ x: 1, y: 2, width: 3, height: 4 }), { x: 1, y: 2, width: 3, height: 4 });
  assert.deepEqual(annotatieDoos({ startX: 50, startY: 50, endX: 90, endY: 50 }), { x: 50, y: 50, width: 40, height: 0 });
  assert.equal(annotatieDoos({ id: 'x' }), null);
});
test('paper colour around a box', () => {
  const w = 20, h = 20, d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { d[i * 4] = 252; d[i * 4 + 1] = 230; d[i * 4 + 2] = 232; d[i * 4 + 3] = 255; }
  for (let y = 8; y < 12; y++) for (let x = 8; x < 12; x++) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 0; }
  assert.equal(ringKleur(d, w, h, { x: 8, y: 8, width: 4, height: 4 }), '#fce6e8');
  assert.equal(ringKleur(new Uint8ClampedArray(16), 2, 2, { x: 0, y: 0, width: 2, height: 2 }), '#ffffff');
});

test('objectenInDozen: only paths wholly inside a box', async () => {
  const { objectenInDozen } = await import('../src/wissen-kies.js');
  const dozen = [{ x: 100, y: 100, width: 50, height: 40 }];
  const objecten = [
    { id: 'p:1', kind: 'path', bbox: [100, 100, 150, 140] },      // the fill the redaction painted
    { id: 'p:2', kind: 'path', bbox: [99.5, 100, 150.4, 100.5] }, // a line along its edge
    { id: 'p:3', kind: 'path', bbox: [90, 100, 150, 140] },       // sticks out: keep
    { id: 'p:4', kind: 'path', bbox: [200, 200, 210, 210] },      // elsewhere: keep
    { id: 't:5', kind: 'text', bbox: [105, 105, 120, 115] },      // text: keep
  ];
  assert.deepEqual(objectenInDozen(objecten, dozen).map((o) => o.id), ['p:1', 'p:2']);
});
