import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maakIndex, zoekInIndex, zoekOpTekening } from '../src/library/tekening.js';

const kruis = maakIndex({
  points: [{ x: 0, y: 100, type: 'endpoint' }, { x: 200, y: 100, type: 'endpoint' }, { x: 100, y: 100, type: 'midpoint' }],
  edges: [{ x1: 0, y1: 100, x2: 200, y2: 100 }, { x1: 60, y1: 0, x2: 60, y2: 5000 }, { x1: 0, y1: 0, x2: 90000, y2: 90000 }],
});

test('drawing snap: end, middle, crossing, along a line, nothing', () => {
  assert.equal(zoekInIndex(kruis, 3, 97, 8).tekst, 'End of line');
  assert.equal(zoekInIndex(kruis, 197, 103, 8).x, 200);
  assert.equal(zoekInIndex(kruis, 102, 98, 1.5), null);
  const x = zoekInIndex(kruis, 63, 103, 8);
  assert.deepEqual([x.x, x.y, x.tekst], [60, 100, 'Crossing']);
  const l = zoekInIndex(kruis, 30, 103, 8);
  assert.deepEqual([l.x, l.y, l.zacht], [30, 100, true]);
  assert.equal(zoekInIndex(kruis, 150, 60, 8), null);
  // A very long slanted line is found too.
  assert.ok(Math.abs(zoekInIndex(kruis, 40002, 40000, 8).x - 40001) < 0.01);
});

test('drawing snap follows the app setting and reads a page once', async () => {
  let gelezen = 0, aan = true;
  const api = { getDocumentInfo: () => ({ id: 'd1', revision: 1 }), getPreferences: () => ({ enableObjectSnap: true, snapToPdfContent: aan }),
    readPageContent: async () => { gelezen++; return { points: [{ x: 10, y: 10, type: 'endpoint' }], edges: [] }; } };
  assert.equal(zoekOpTekening(api, 1, 11, 11, 5), null);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(zoekOpTekening(api, 1, 11, 11, 5).x, 10);
  assert.equal(gelezen, 1);
  aan = false;
  await new Promise((r) => setTimeout(r, 420));
  assert.equal(zoekOpTekening(api, 1, 11, 11, 5), null);
});

test('QA colour is part of drawing: no step of its own, back after redo, late pages left alone', async () => {
  globalThis.localStorage = { getItem: () => 'c1', setItem() {} };
  const { startQa, stopQa } = await import('../src/stamps/qa.js');
  let lijst = [{ id: 'oud', page: 1, type: 'line', color: '#111111' }], stappen = 0, klaar2;
  const api = { getAnnotations: () => lijst, getDocumentInfo: () => ({ id: 'q' }), getCurrentPage: () => 1, redrawAnnotations() {},
    applyAnnotationBatch() { stappen++; }, waitForPageAnnotations: (p) => (p === 1 ? Promise.resolve([]) : new Promise((r) => { klaar2 = r; })) };
  const tik = () => new Promise((r) => setTimeout(r, 380));
  startQa(api, null, 'proef');
  await tik();
  const vers = { id: 'n', page: 1, type: 'line', color: '#000000', strokeColor: '#000000' };
  lijst.push({ ...vers }, { id: 'bestand', page: 2, type: 'line', color: '#222222' });
  await tik();
  assert.equal(lijst[1].color, '#008000');
  assert.equal(lijst[2].color, '#222222', 'a markup of the file on a page that is still loading');
  assert.equal(lijst[0].color, '#111111');
  assert.equal(stappen, 0);
  klaar2([]); await tik();
  assert.equal(lijst[2].color, '#222222');
  lijst = lijst.filter((a) => a.id !== 'n'); await tik();      // undo
  lijst.push({ ...vers }); await tik();                         // redo
  assert.equal(lijst.at(-1).color, '#008000');
  lijst.at(-1).color = '#abcdef'; await tik();                  // your own choice stays
  assert.equal(lijst.at(-1).color, '#abcdef');
  stopQa();
});

test('Space turns every selected element about its own middle', async () => {
  globalThis.window ??= { addEventListener() {}, removeEventListener() {} };
  const { gekozenElementen, draaiWijziging } = await import('../src/library/elements.js');
  const lid = (id, x, meer) => ({ id, type: 'seed43Member', page: 1, startX: x, startY: 50, endX: x + 100, endY: 50, element: { shape: 'rect', item: { d: 90, b: 45 }, view: 'elevation', ptsPerMm: 0.1 }, ...meer });
  const alle = [lid('a', 0), lid('b', 300), lid('c', 600), lid('d', 900, { locked: true }), { id: 'e', type: 'line' }];
  const api = { getAnnotations: () => alle, getSelectedAnnotations: () => [alle[0], alle[1], alle[3], alle[4]] };
  assert.deepEqual(gekozenElementen(api, null).map((a) => a.id), ['a', 'b']);
  const w = draaiWijziging(alle[1], 90);
  assert.deepEqual([w.startX, w.startY, w.endX, w.endY].map(Math.round), [350, 0, 350, 100]);
});

test('Element Library columns', async () => {
  const { leesKolommen } = await import('../src/library/window.js');
  assert.deepEqual(leesKolommen(' d, b ,,grade; d, Name'), ['d', 'b', 'grade']);
});
