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
