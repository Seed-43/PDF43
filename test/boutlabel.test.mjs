import test from 'node:test';
import assert from 'node:assert/strict';
import { boutLabelTekst, labelPlek, boutMaat } from '../src/library/draw.js';

const el = () => ({ view: 'face', rows: 2, cols: 2, pitch: 70, gauge: 70, ptsPerMm: 0.5, bolt: { name: 'M16', d: 16, hole: 18 }, rotation: 0 });
test('bolt label: own text wins', () => {
  assert.equal(boutLabelTekst({ ...el(), labelTekst: 'HD BOLTS' }), 'HD BOLTS');
  assert.ok(/M16/.test(boutLabelTekst(el())));
});
test('bolt label: place, hidden, moved', () => {
  const ann = { type: 'seed43BoltGroup', x: 100, y: 100, element: el() };
  const m = boutMaat(ann.element);
  const lp = labelPlek(ann);
  assert.ok(lp && !lp.verplaatst);
  assert.ok(Math.abs(lp.x - (100 + m.w / 2)) < 1e-6 && lp.y > 100 + m.h);
  assert.equal(labelPlek({ ...ann, element: { ...ann.element, label: false } }), null);
  const v = labelPlek({ ...ann, element: { ...ann.element, labelDx: 30, labelDy: 20 } });
  assert.ok(v.verplaatst && v.doel.x <= 100 + m.w + 1e-6);
});
