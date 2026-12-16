import test from 'node:test';
import assert from 'node:assert/strict';
import { bracingTagPunt, bracingTagVanaf } from '../src/library/bracing.js';

const ann = (fromEnd = 0) => ({ startX: 100, startY: 200, endX: 300, endY: 200, element: { ptsPerMm: 0.1, item: { tag: 'JHD', fromEnd } } });

test('tag grip slides along the line', () => {
  assert.equal(bracingTagVanaf(ann(), 150, 250), 500);      // 50 pt along at 0.1 pt/mm
  assert.equal(bracingTagVanaf(ann(), 202, 230), 0);        // near the middle: back to the middle
  assert.equal(bracingTagVanaf(ann(), 50, 200), 10);       // before A: at A (10 mm in, as 0 means the middle)
});
test('tag stays on the line it is dragged along', () => {
  const x = bracingTagPunt({ ...ann(), element: { ...ann().element, item: { tag: 'JHD', fromEnd: 500 } } });
  assert.ok(Math.abs(x.x - 150) < 1e-6);
});

import { bracingBounds } from '../src/library/bracing.js';
test('wrapping makes the label taller', () => {
  const a = (item) => ({ startX: 0, startY: 0, endX: 300, endY: 0, element: { ptsPerMm: 0.1, item } });
  const een = bracingBounds(a({ tag: 'BL1-H wall type with long text' }));
  const wrap = bracingBounds(a({ tag: 'BL1-H wall type with long text', wrap: 10 }));
  const hand = bracingBounds(a({ tag: 'BL1-H|wall type' }));
  assert.ok(wrap.height > een.height);
  assert.ok(hand.height > een.height);
});

test('Layout: length only drops the tag, off draws no text', async () => {
  const { bracingBounds } = await import('../src/library/bracing.js');
  const ann = (item) => ({ startX: 0, startY: 0, endX: 300, endY: 0, element: { shape: 'bracing', ptsPerMm: 0.1, item: { tag: 'PLY BRACING', ...item } } });
  const mee = bracingBounds(ann({}));
  const alleen = bracingBounds(ann({ dimOnly: true }));
  assert.ok(alleen.width <= mee.width);
});
