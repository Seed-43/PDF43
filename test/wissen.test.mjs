// The deletion itself, against a stand-in for the app: one call, and nothing
// else touched when the app says no.
import test from 'node:test';
import assert from 'node:assert/strict';
import { verwijder, foutTekst } from '../src/wissen.js';

const doos = [[100, 100], [200, 100], [200, 200], [100, 200]];
const lijn = (id, x1, y1, x2, y2) => ({ id, kind: 'path', stroke: true, fill: false, clip: false, lineWidth: 1, bbox: [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)], subpaths: [{ index: 0, closed: false, segments: [[x1, y1, x2, y2]] }] });
const pagina = (page, objecten, extra = {}) => ({ page, objecten, revisie: 7, vormen: [doos], los: new Set(), ...extra });
const app = (nieuw, faal = []) => {
  const log = [];
  return { log, features: { pageObjects: true, ...(nieuw ? { clearPageAreas: true } : {}) },
    getPageInfo: () => ({ width: 0 }),
    applyAnnotationBatch: () => { log.push('MARKUPS TOUCHED'); }, getAnnotations: () => { log.push('MARKUPS READ'); return []; },
    clearPageAreas: async (p, o) => { log.push(['clear', p, o]); const f = faal.shift(); if (f) throw Object.assign(new Error(f), { code: f }); return { revision: 8 }; },
    removePageObjects: async (page, sel, o) => { log.push(['remove', page, sel, o.revision]); return { revision: o.revision + 1 }; } };
};
const objs = [lijn('p:1', 110, 110, 190, 110), lijn('p:2', 0, 150, 400, 150)];

test('all pages go in one call, markups are not touched', async () => {
  const a = app(true);
  assert.equal(await verwijder(a, [pagina(1, objs), pagina(3, objs)], true), 4);
  assert.equal(a.log.length, 1);
  const [, p, o] = a.log[0];
  assert.deepEqual(p.map((x) => [x.page, x.remove, x.areas.length]), [[1, [{ id: 'p:1' }], 1], [3, [{ id: 'p:1' }], 1]]);
  assert.equal(o.revision, 7);
});

test('leave whole: no areas are sent, crossing lines are not counted', async () => {
  const a = app(true);
  assert.equal(await verwijder(a, [pagina(1, objs)], false), 1);
  assert.deepEqual(a.log[0][1], [{ page: 1, remove: [{ id: 'p:1' }], areas: [] }]);
});

test('refused at the edge: it says so and does not delete a part', async () => {
  const a = app(true, ['REDACTION_UNSUPPORTED_FONT']);
  await assert.rejects(verwijder(a, [pagina(1, objs)], true));
  assert.equal(a.log.length, 1);
  assert.match(foutTekst({ code: 'REDACTION_UNSUPPORTED_FONT' }), /^Nothing deleted/);
});

test('refused, but nothing sticks out: the whole things still go', async () => {
  const a = app(true, ['REDACTION_UNSUPPORTED_FONT']);
  assert.equal(await verwijder(a, [pagina(1, [objs[0]])], true), 1);
  assert.deepEqual(a.log[1][1], [{ page: 1, remove: [{ id: 'p:1' }], areas: [] }]);
});

test('an app without clearPageAreas: whole things, page by page', async () => {
  const a = app(false);
  assert.equal(await verwijder(a, [pagina(1, objs), pagina(2, objs)], true), 2);
  assert.deepEqual(a.log, [['remove', 1, [{ id: 'p:1' }], 7], ['remove', 2, [{ id: 'p:1' }], 8]]);
});
