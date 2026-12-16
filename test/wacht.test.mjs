import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wachtOpPaginas } from '../src/wacht.js';

test('an edit on a page that is not ready waits and then goes through', async () => {
  const klaar = new Set();
  const gedaan = [];
  const api = {
    applyAnnotationBatch(ops) {
      for (const o of ops) if (!klaar.has(o.page)) throw new Error(`Page ${o.page} annotations are not ready; await waitForPageAnnotations(${o.page})`);
      gedaan.push(...ops); return { ok: true };
    },
    async waitForPageAnnotations(p) { await null; klaar.add(p); },
  };
  wachtOpPaginas(api);
  const uit = await api.applyAnnotationBatch([{ id: 'a', page: 3 }, { id: 'b', page: 5 }]);
  assert.deepEqual(uit, { ok: true });
  assert.equal(gedaan.length, 2);
});

test('other errors are still thrown, and a ready page is applied straight away', () => {
  const api = { applyAnnotationBatch(ops) { if (ops[0].bad) throw new Error('boom'); return 'ok'; } };
  wachtOpPaginas(api);
  assert.throws(() => api.applyAnnotationBatch([{ bad: true }]), /boom/);
  assert.equal(api.applyAnnotationBatch([{}]), 'ok');
});
