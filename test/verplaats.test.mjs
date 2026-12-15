import test from 'node:test';
import assert from 'node:assert/strict';
import { srcNaarApp } from '../src/verplaats.js';

// A page 300 high, y up in PDF space, y down in the app.
const naarApp = (x, y) => ({ x, y: 300 - y });
test('source box to app points', () => {
  assert.deepEqual(srcNaarApp({ x: 10, y: 20, width: 50, height: 40 }, naarApp), { x: 10, y: 240, width: 50, height: 40 });
  assert.equal(srcNaarApp({ x: NaN, y: 0, width: 1, height: 1 }, naarApp), null);
  assert.equal(srcNaarApp(null, naarApp), null);
});
test('the app box form', () => {
  assert.deepEqual(srcNaarApp({ left: 10, bottom: 20, right: 60, top: 60 }, naarApp), { x: 10, y: 240, width: 50, height: 40 });
});
