// The two bugs found on Windows on 24 December 2026: a click on a label with a
// white box behind it took the box, and an area over two backgrounds got one colour.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pakObject } from '../src/edit/kiezen.js';
import { gebiedenVoor } from '../src/wissen.js';
import { beeldGronden, gronden, overlap } from '../src/wissen-grond.js';
import { rechthoek, oppervlakte } from '../src/wissen-vorm.js';

const pad = (id, pts, extra = {}) => ({
  id, kind: 'path', stroke: false, fill: true, clip: false,
  bbox: [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))],
  subpaths: [{ index: 0, closed: true, segments: pts.map((p, i) => [...p, ...pts[(i + 1) % pts.length]]) }], ...extra,
});
const tekst = (id, x0, y0, x1, y1) => ({ id, kind: 'text', bbox: [x0, y0, x1, y1], quad: rechthoek(x0, y0, x1, y1) });
const label = tekst('t:1', 100, 100, 160, 108);
const CREME = [250, 240, 220], BLAUW = [150, 180, 230], WIT = [255, 255, 255];
const kruist = (...o) => o.map((obj) => ({ obj, subs: null }));

test('a label with a white box behind it: the text, at every zoom', () => {
  const o = [pad('p:0', rechthoek(98, 98, 162, 110)), label];
  for (const zoom of [0.25, 0.51, 1, 2, 3]) for (const [x, y] of [[130, 104], [101, 101], [159, 107]]) {
    assert.equal(pakObject(o, x, y, 5 / zoom).obj.id, 't:1', `zoom ${zoom} at ${x},${y}`);
  }
  assert.equal(pakObject(o, 98.5, 109.5, 1).obj.id, 'p:0', 'beside the text the box can still be picked');
});

test('a drawn frame round the label: text inside, the line itself on the line', () => {
  const o = [pad('p:0', rechthoek(96, 96, 164, 112), { stroke: true }), label];
  assert.equal(pakObject(o, 130, 104, 10).obj.id, 't:1');
  assert.equal(pakObject(o, 130, 96.5, 10).obj.id, 'p:0');
});

test('a line right through the text still wins where it is clicked', () => {
  const o = [label, pad('p:2', [[0, 104], [300, 104]], { stroke: true, fill: false })];
  assert.equal(pakObject(o, 130, 104.5, 10).obj.id, 'p:2');
  assert.equal(pakObject(o, 130, 107.5, 10).obj.id, 't:1');
});

test('an area over two backgrounds gets each colour back in its own part', () => {
  const vorm = rechthoek(100, 100, 200, 200);
  const uit = gebiedenVoor(vorm, kruist(pad('p:1', rechthoek(0, 0, 150, 300))), { kleur: '#96b4e6', lees: (x) => (x < 150 ? BLAUW : CREME) });
  assert.deepEqual(uit.map((a) => [a.fill, a.patch]), [['#faf0dc', true], ['#96b4e6', true]]);
  assert.deepEqual(uit[0].polygon, vorm);
  const xs = uit[1].polygon.map((p) => p[0]), ys = uit[1].polygon.map((p) => p[1]);
  assert.deepEqual([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], [100, 100, 150, 200]);
});

test('white beside the coloured part is not painted', () => {
  const uit = gebiedenVoor(rechthoek(100, 100, 200, 200), kruist(pad('p:1', rechthoek(0, 0, 150, 300))), { kleur: '#96b4e6', lees: (x) => (x < 150 ? BLAUW : WIT) });
  assert.deepEqual(uit.map((a) => [a.fill, a.patch]), [['#ffffff', false], ['#96b4e6', true]]);
});

test('one background, no background, or a sheet that cannot be read: one area, as before', () => {
  const vorm = rechthoek(100, 100, 200, 200), heel = kruist(pad('p:1', rechthoek(0, 0, 300, 300)));
  assert.deepEqual(gebiedenVoor(vorm, heel, { kleur: '#96b4e6', lees: () => BLAUW }), [{ polygon: vorm, fill: '#96b4e6', patch: true }]);
  assert.deepEqual(gebiedenVoor(vorm, [], { kleur: '#faf0dc', lees: () => CREME }), [{ polygon: vorm, fill: '#faf0dc', patch: false }]);
  assert.deepEqual(gebiedenVoor(vorm, heel, null), [{ polygon: vorm, fill: '#ffffff', patch: false }]);
});

test('a narrow fill that pokes into the area is a thing, not a background', () => {
  assert.equal(gronden(rechthoek(100, 100, 200, 200), kruist(pad('p:1', rechthoek(0, 140, 150, 150)))).length, 0);
});

test('an L-shaped room; and a shape the app would refuse is left out', () => {
  const L = [[0, 0], [150, 0], [150, 150], [300, 150], [300, 300], [0, 300]];
  assert.equal(Math.abs(oppervlakte(overlap(L, rechthoek(100, 100, 200, 200)))), 7500);
  const U = [[0, 0], [120, 0], [120, 250], [180, 250], [180, 0], [300, 0], [300, 300], [0, 300]];
  assert.equal(overlap(U, rechthoek(100, 100, 200, 200)), null);
});

test('a rectangle that ends with an empty outline, and a hole in a fill', () => {
  const vorm = rechthoek(100, 100, 200, 200), leeg = { index: 1, closed: true, segments: [[0, 0, 0, 0]] };
  const kamer = pad('p:1', rechthoek(0, 0, 150, 300), { stroke: true });
  kamer.subpaths.push(leeg);
  assert.equal(gebiedenVoor(vorm, kruist(kamer), { kleur: '#96b4e6', lees: (x) => (x < 150 ? BLAUW : CREME) }).length, 2);
  // The hole comes first in the file: its own colour must still end up on top.
  const gat = pad('p:2', rechthoek(150, 50, 260, 250)), rond = pad('p:3', rechthoek(0, 0, 400, 400));
  gat.subpaths.push({ ...rond.subpaths[0], index: 1 });
  const uit = gebiedenVoor(vorm, kruist(gat), { kleur: '#96b4e6', lees: (x) => (x < 150 ? BLAUW : CREME) });
  assert.deepEqual([uit.at(-1).fill, Math.min(...uit.at(-1).polygon.map((p) => p[0]))], ['#faf0dc', 150]);
});

test('a corner of a room is background, the end of a wall is not', () => {
  const vorm = rechthoek(100, 100, 200, 200);
  assert.equal(gronden(vorm, kruist(pad('p:1', rechthoek(-100, -100, 120, 120)))).length, 1);
  assert.equal(gronden(vorm, kruist(pad('p:1', rechthoek(140, -300, 155, 150)))).length, 0);
});

test('rooms in a picture: each colour stays, a wall, a hatch and an island do not', () => {
  const vorm = rechthoek(100, 100, 220, 200), ROZE = [253, 230, 232], GEEL = [255, 247, 200], GRIJS = [120, 120, 120];
  const lees = (x, y) => {
    if (Math.abs(y - 150) < 3 || (x > 130 && x < 150 && y > 110 && y < 130)) return GRIJS;     // a wall, a bed
    if (x > 160 && x < 178 && y > 153 && y < 185) return [255, 255, 255];                      // a white stair against the wall
    if (y > 150 && Math.abs(x % 12) < 0.6) return GRIJS;                                       // hatch lines
    if (x > 180 && x < 195 && y > 110 && y < 125) return GEEL;                                 // yellow, wholly inside
    return y < 150 ? ROZE : GEEL;
  };
  const uit = beeldGronden(vorm, lees);
  const kleur = (x, y) => uit.delen.findLast((d) => { const xs = d.polygon.map((p) => p[0]), ys = d.polygon.map((p) => p[1]); return x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys); })?.fill ?? uit.fill;
  for (const [x, y] of [[105, 105], [140, 120], [187, 117], [215, 144]]) assert.equal(kleur(x, y), '#fde6e8', `${x},${y}`);
  for (const [x, y] of [[105, 156], [144, 170], [169, 155], [215, 195]]) assert.equal(kleur(x, y), '#fff7c8', `${x},${y}`);
  assert.equal(beeldGronden(vorm, () => ROZE), null, 'one background needs no parts');
});
