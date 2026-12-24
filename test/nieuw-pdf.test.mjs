import test from 'node:test';
import assert from 'node:assert/strict';
import { kiesPad, voorstelNaam, zelfdePad, mapVan, naamVan } from '../src/stamps/nieuw-pdf.js';

const maak = (antwoorden, { bestaat = [], temp = '/tmp', docs = '/home/a/Documents' } = {}) => {
  const vragen = [];
  return { vragen, T: {
    path: { tempDir: async () => temp, documentDir: async () => docs },
    core: { invoke: async () => true }, fs: { exists: async (p) => bestaat.includes(p) },
    dialog: { save: async (o) => { vragen.push(o.defaultPath); return antwoorden.shift() ?? null; } } } };
};
const geheugen = (v = {}) => ({ v, getItem: (k) => v[k] ?? null, setItem: (k, w) => { v[k] = w; } });
const open = (voor, alle = voor ? [voor] : []) => ({ voor, alle });

test('starts in the folder of the open drawing, and remembers the chosen one', async () => {
  const opslag = geheugen();
  const { T, vragen } = maak(['/jobs/B/x.pdf', '/jobs/B/y.pdf']);
  assert.equal(await kiesPad(T, 'n.pdf', { open: open('/jobs/A/plan.pdf'), opslag }), '/jobs/B/x.pdf');
  await kiesPad(T, 'n.pdf', { open: open(null), opslag });
  assert.deepEqual(vragen, ['/jobs/A/n.pdf', '/jobs/B/n.pdf']);
});
test('never starts in the temp folder; Documents when nothing is known', async () => {
  const { T, vragen } = maak([null]);
  assert.equal(await kiesPad(T, 'n.pdf', { open: open('/tmp/old.pdf'), opslag: geheugen() }), null, 'cancel makes nothing');
  assert.deepEqual(vragen, ['/home/a/Documents/n.pdf']);
});
test('an open file is refused and asked again', async () => {
  const gezegd = [];
  const { T, vragen } = maak(['c:/jobs/PLAN.pdf', 'C:\\jobs\\new.pdf'], { temp: 'C:\\Temp', docs: 'C:\\Docs' });
  assert.equal(await kiesPad(T, 'n.pdf', { open: open('C:\\jobs\\plan.pdf'), opslag: geheugen(), zeg: (t) => gezegd.push(t) }), 'C:\\jobs\\new.pdf');
  assert.equal(vragen[0], 'C:\\jobs\\n.pdf'); assert.match(gezegd[0], /is open now/);
});
test('.pdf is added, but never over an existing file', async () => {
  const gezegd = [];
  const { T } = maak(['/j/a', '/j/b'], { bestaat: ['/j/a.pdf'] });
  assert.equal(await kiesPad(T, 'n.pdf', { open: open(null), opslag: geheugen(), zeg: (t) => gezegd.push(t) }), '/j/b.pdf');
  assert.match(gezegd[0], /already exists/);
});
test('names and paths', () => {
  assert.equal(voorstelNaam('Memo A/B', new Date(2026, 11, 24, 1)), 'Memo A_B - 2026-12-24.pdf');
  assert.equal(mapVan('/x.pdf'), '/'); assert.equal(naamVan('C:\\a\\b.pdf'), 'b.pdf');
  assert.ok(!zelfdePad('/a/B.pdf', '/a/b.pdf'));
});
test('suggests a free name when today\'s is taken', async () => {
  const { T, vragen } = maak([null], { bestaat: ['/j/n.pdf', '/j/n (2).pdf'] });
  await kiesPad(T, 'n.pdf', { open: open('/j/plan.pdf'), opslag: geheugen() });
  assert.deepEqual(vragen, ['/j/n (3).pdf']);
});
