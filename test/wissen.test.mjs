import test from 'node:test';
import assert from 'node:assert/strict';
import { kiesWissen, soortVan, wisOps } from '../src/wissen.js';

const anns = [
  { id: '1', type: 'seed43Stamp', page: 1, seed43Sheet: true, locked: true },
  { id: '2', type: 'seed43Stamp', page: 1 },
  { id: '3', type: 'seed43Member', page: 2 },
  { id: '4', type: 'textbox', page: 1 },
  { id: '5', type: 'link', page: 2 },
  { id: '6', type: 'line', page: 1 },
];
const alle = ['sheets', 'stempels', 'elementen', 'notities', 'links', 'markup'];

test('kinds', () => {
  assert.deepEqual(anns.map(soortVan), ['sheets', 'stempels', 'elementen', 'notities', 'links', 'markup']);
});
test('page and kind filter', () => {
  assert.deepEqual(kiesWissen(anns, { bereik: 'pagina', soorten: alle, pagina: 1 }).map((a) => a.id), ['1', '2', '4', '6']);
  assert.deepEqual(kiesWissen(anns, { bereik: 'alles', soorten: ['links', 'elementen'] }).map((a) => a.id), ['3', '5']);
});
test('selection only', () => {
  assert.deepEqual(kiesWissen(anns, { bereik: 'selectie', soorten: alle, selectie: ['2', '6'] }).map((a) => a.id), ['2', '6']);
  assert.deepEqual(kiesWissen(anns, { bereik: 'selectie', soorten: ['markup'], selectie: ['2', '6'] }).map((a) => a.id), ['6']);
});
test('locked sheet is unlocked, then deleted', () => {
  assert.deepEqual(wisOps([anns[0], anns[1]]), [
    { op: 'update', id: '1', changes: { locked: false } }, { op: 'delete', id: '1' }, { op: 'delete', id: '2' }]);
});
