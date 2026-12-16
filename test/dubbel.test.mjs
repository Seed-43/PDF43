import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dubbeleRonde, herstelDubbeleIds } from '../src/dubbel.js';

test('shared ids: the first one is replaced by a copy without its id', () => {
  const a = [{ id: 'A', page: 1, v: 1 }, { id: 'B', page: 1 }, { id: 'A', page: 3, v: 2 }];
  const { ops, paginas } = dubbeleRonde(a);
  assert.equal(ops.length, 2);
  assert.deepEqual(ops[0], { op: 'delete', id: 'A' });
  assert.equal(ops[1].op, 'create'); assert.equal(ops[1].annotation.id, undefined); assert.equal(ops[1].annotation.v, 1);
  assert.deepEqual(paginas.sort(), [1, 3]);
  assert.equal(dubbeleRonde([{ id: 'A' }, { id: 'B' }]).ops.length, 0);
});

test('repairs until every id is unique, including three copies', async () => {
  const doc = [{ id: 'A', page: 1 }, { id: 'A', page: 2 }, { id: 'A', page: 3 }, { id: 'Z', page: 1 }];
  let n = 0;
  const api = {
    getAnnotations: () => doc,
    async waitForPageAnnotations() {},
    applyAnnotationBatch(ops) {
      for (const o of ops) {
        if (o.op === 'delete') doc.splice(doc.findIndex((x) => x.id === o.id), 1);
        else doc.push({ ...o.annotation, id: `n${n++}` });
      }
    },
  };
  const k = await herstelDubbeleIds(api);
  assert.equal(k, 2);
  assert.equal(new Set(doc.map((x) => x.id)).size, doc.length);
  assert.equal(doc.length, 4);
});
