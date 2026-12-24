import test from 'node:test';
import assert from 'node:assert/strict';
import { maakPlan, tel, voorApp, isWit } from '../src/wissen-plan.js';
import { pakObject, inDoos, merkPlaatjes } from '../src/edit/kiezen.js';
import { rechthoek } from '../src/wissen-vorm.js';

const lijn = (index, x1, y1, x2, y2) => ({ index, closed: false, segments: [[x1, y1, x2, y2]] });
const vierkant = (index, x0, y0, x1, y1) => ({ index, closed: true, segments: [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]] });
const pad = (id, subpaths, extra = {}) => {
  const xs = subpaths.flatMap((s) => s.segments.flatMap((g) => [g[0], g[2]])), ys = subpaths.flatMap((s) => s.segments.flatMap((g) => [g[1], g[3]]));
  return { id, kind: 'path', stroke: true, fill: false, clip: false, lineWidth: 1, subpaths, bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], ...extra };
};
const vlak = (id, kind, x0, y0, x1, y1) => ({ id, kind, quad: rechthoek(x0, y0, x1, y1), bbox: [x0, y0, x1, y1] });
const doos = rechthoek(100, 100, 200, 200);
const plan = (objs, vormen = [doos], los) => { const p = maakPlan(objs, vormen, los); return { weg: voorApp(p.weg), kruist: voorApp(p.kruist) }; };

test('inside goes whole, sticking out is crossing, elsewhere is left', () => {
  assert.deepEqual(plan([
    pad('p:1', [lijn(0, 110, 110, 190, 190)]),
    pad('p:2', [lijn(0, 50, 150, 150, 150)]),
    pad('p:3', [lijn(0, 0, 150, 400, 150)]),     // right through, no end inside
    pad('p:4', [lijn(0, 0, 50, 400, 50)]),
    vlak('t:5', 'text', 120, 120, 150, 130), vlak('t:6', 'text', 180, 120, 230, 130), vlak('i:7', 'image', 110, 150, 140, 180),
  ]), { weg: [{ id: 'p:1' }, { id: 't:5' }, { id: 'i:7' }], kruist: [{ id: 'p:2', subpaths: [0] }, { id: 'p:3', subpaths: [0] }, { id: 't:6' }] });
});

test('a line on the edge of the area goes with it', () => {
  assert.deepEqual(plan([pad('p:1', [vierkant(0, 99, 99, 201, 201)])]).weg, [{ id: 'p:1' }]);
});

test('many lines in one path: only the ones inside go', () => {
  const p = pad('p:1', [lijn(0, 110, 110, 190, 110), lijn(1, 300, 300, 400, 300), lijn(2, 150, 150, 300, 150)]);
  assert.deepEqual(plan([p]), { weg: [{ id: 'p:1', subpaths: [0] }], kruist: [{ id: 'p:1', subpaths: [2] }] });
});

test('a fill with a hole is one shape: its hole is not taken on its own', () => {
  const p = pad('p:1', [vierkant(0, 0, 0, 400, 400), vierkant(1, 120, 120, 150, 150)], { fill: true, stroke: false });
  assert.deepEqual(plan([p]), { weg: [], kruist: [{ id: 'p:1' }] });
});

test('a coloured ground that covers the whole area is crossing', () => {
  assert.deepEqual(plan([pad('p:1', [vierkant(0, 0, 0, 400, 400)], { fill: true })]).kruist, [{ id: 'p:1' }]);
  assert.deepEqual(plan([pad('p:1', [vierkant(0, 0, 0, 400, 400)])]).kruist, [], 'an outline round it is not');
});

test('clicked things go without any area; a clipping path only whole', () => {
  const p = pad('p:1', [lijn(0, 0, 0, 10, 0), lijn(1, 0, 5, 10, 5)]);
  assert.deepEqual(plan([p], [], new Set(['p:1'])).weg, [{ id: 'p:1' }]);
  assert.deepEqual(plan([p], [], new Set(['p:1#1'])).weg, [{ id: 'p:1', subpaths: [1] }]);
  assert.deepEqual(plan([p], [], new Set(['p:1#0', 'p:1#1'])).weg, [{ id: 'p:1' }]);
  assert.deepEqual(plan([{ ...p, clip: true }], [], new Set(['p:1#1'])).weg, [{ id: 'p:1' }]);
});

test('an L-shaped outline does not take what is in its notch', () => {
  const L = [[0, 0], [200, 0], [200, 100], [100, 100], [100, 200], [0, 200]];
  assert.deepEqual(plan([pad('p:1', [lijn(0, 120, 150, 180, 150)]), pad('p:2', [lijn(0, 120, 50, 180, 50)])], [L]).weg, [{ id: 'p:2' }]);
});

test('counting and white', () => {
  assert.equal(tel(maakPlan([pad('p:1', [lijn(0, 110, 110, 190, 110), lijn(1, 110, 120, 190, 120)]), vlak('t:1', 'text', 120, 120, 130, 130)], [doos]).weg), 3);
  assert.ok(isWit('#fdfefe')); assert.ok(!isWit('#fce6e8'));
});

test('picking: line, then text, then the smallest fill or picture', () => {
  const o = [pad('p:0', [vierkant(0, 0, 0, 400, 400)], { fill: true }), vlak('i:1', 'image', 100, 100, 200, 200), vlak('t:2', 'text', 110, 110, 150, 120), pad('p:3', [lijn(0, 100, 150, 200, 150), lijn(1, 100, 300, 200, 300)])];
  assert.equal(pakObject(o, 130, 151, 3).obj.id, 'p:3');
  assert.deepEqual([pakObject(o, 130, 151, 3, true).sub, pakObject(o, 130, 299, 3, true).sub], [0, 1]);
  assert.equal(pakObject(o, 130, 115, 3).obj.id, 't:2');
  assert.equal(pakObject(o, 180, 180, 3).obj.id, 'i:1');
  assert.equal(pakObject(o, 350, 250, 3).obj.id, 'p:0');
  assert.equal(pakObject(o, 500, 500, 3), null);
  assert.deepEqual(inDoos(o, [90, 90], [210, 210], false).map((x) => x.id), ['i:1', 't:2']);
  assert.deepEqual(inDoos(o, [90, 90], [210, 210], true).map((x) => x.id), ['i:1', 't:2', 'p:3']);
});

test('strips of one picture belong together; a page-wide one is the paper', () => {
  const tegels = [vlak('i:1', 'image', 0, 0, 500, 1000), vlak('i:2', 'image', 500, 0, 1000, 1000)];
  const strips = [vlak('i:3', 'image', 100, 100, 300, 150), vlak('i:4', 'image', 120, 150.2, 300, 200)];
  const apart = vlak('i:5', 'image', 310, 100, 400, 200);
  const o = merkPlaatjes([...tegels, ...strips, apart], 1000, 1000);
  assert.deepEqual(o.map((x) => !!x.grond), [true, true, false, false, false]);
  assert.deepEqual(o.map((x) => x.groep), [['i:1', 'i:2'], ['i:1', 'i:2'], ['i:3', 'i:4'], ['i:3', 'i:4'], undefined]);
  assert.equal(pakObject(o, 800, 800, 3), null, 'a click on the paper picks nothing');
  assert.equal(pakObject(o, 800, 800, 3, true).obj.id, 'i:2');
  assert.equal(pakObject(o, 200, 120, 3).obj.id, 'i:3');
  const p = maakPlan(o, [rechthoek(450, 50, 600, 300)]);
  assert.deepEqual([tel(p.weg), tel(p.kruist)], [0, 1], 'a box still clears the paper under it');
});
