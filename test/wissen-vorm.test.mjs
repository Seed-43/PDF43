import test from 'node:test';
import assert from 'node:assert/strict';
import { rechthoek, omlijsting, binnen, vergroot, puntBij, objectenInVormen, verschuif } from '../src/wissen-vorm.js';

test('rechthoek and omlijsting round trip, whichever corner is dragged first', () => {
  const r = rechthoek(50, 40, 10, 20);
  assert.deepEqual(r, [[10, 20], [50, 20], [50, 40], [10, 40]]);
  assert.deepEqual(omlijsting(r), { x: 10, y: 20, width: 40, height: 20 });
});

test('binnen: concave outline, border counts as inside', () => {
  const L = [[0, 0], [20, 0], [20, 10], [10, 10], [10, 20], [0, 20]];
  assert.ok(binnen(L, 5, 5));
  assert.ok(binnen(L, 15, 5));
  assert.ok(!binnen(L, 15, 15));      // the notch
  assert.ok(binnen(L, 10, 15));       // on the border
});

test('vergroot: a rectangle grows by exactly d on every side, either winding', () => {
  const r = rechthoek(10, 10, 30, 20);
  assert.deepEqual(omlijsting(vergroot(r, 2)), { x: 8, y: 8, width: 24, height: 14 });
  assert.deepEqual(omlijsting(vergroot(r.slice().reverse(), 2)), { x: 8, y: 8, width: 24, height: 14 });
  assert.deepEqual(vergroot(r, 0), r);
});

test('vergroot: a triangle gets bigger and keeps its corners outside the old one', () => {
  const t = [[0, 0], [10, 0], [0, 10]];
  const g = vergroot(t, 1);
  assert.ok(t.every(([x, y]) => binnen(g, x, y)));
  assert.ok(!g.some(([x, y]) => binnen(t, x, y)));
});

test('puntBij and verschuif', () => {
  const r = rechthoek(0, 0, 10, 10);
  assert.equal(puntBij(r, 9.5, 0.4, 2), 1);
  assert.equal(puntBij(r, 5, 5, 2), -1);
  assert.deepEqual(verschuif(r, 1, 2)[0], [1, 2]);
});

test('objectenInVormen: only paths wholly inside, inside the outline and not just its box', () => {
  const L = [[0, 0], [20, 0], [20, 10], [10, 10], [10, 20], [0, 20]];
  const objecten = [
    { id: 'p:1', kind: 'path', bbox: [1, 1, 5, 5] },
    { id: 'p:2', kind: 'path', bbox: [12, 12, 18, 18] },   // in the notch
    { id: 'p:3', kind: 'path', bbox: [1, 1, 19, 9] },
    { id: 't:4', kind: 'text', bbox: [1, 1, 5, 5] },
  ];
  assert.deepEqual(objectenInVormen(objecten, [L]).map((o) => o.id), ['p:1', 'p:3']);
});

import { metLabelBounds } from '../src/library/draw.js';

test('the saved bounds of an element cover its label, which sits outside the body', () => {
  const ann = { type: 'seed43Section', x: 100, y: 100, width: 20, height: 20,
    element: { shape: 'ub', item: { name: '300PFC', d: 300, bf: 90, tf: 13, tw: 8 }, view: 'plan', label: true, rotation: 0, ptsPerMm: 0.05 } };
  const body = { x: 100, y: 100, width: 20, height: 20 };
  const b = metLabelBounds(ann, body);
  assert.ok(b.y + b.height > body.y + body.height || b.x < body.x || b.x + b.width > body.x + body.width, 'grows to hold the label');
  assert.deepEqual(metLabelBounds({ ...ann, element: { ...ann.element, label: false } }, body), body);
});
