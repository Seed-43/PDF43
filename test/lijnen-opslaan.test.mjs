// node --test test/lijnen-opslaan.test.mjs
// Needs pdf-lib: PDFLIB=<path to pdf-lib/cjs/index.js> (Open PDF Studio's node_modules), else the pdf-lib parts are skipped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { PdfRecordingContext, parseCssColor, vectorBaseMatrix, recordPluginAnnotationVector } from '../src/library/lijnen-pdf.js';
import { maakLijnenOpslag, tekstString } from '../src/library/lijnen-opslaan.js';

const require = createRequire(import.meta.url);
let PDFLib = null;
try { PDFLib = require(process.env.PDFLIB || 'pdf-lib'); } catch { /* skipped below */ }

const nepLetter = { encodeText: (t) => ({ toString: () => `<${Buffer.from(t, 'latin1').toString('hex')}>` }), widthOfTextAtSize: (t, s) => t.length * s * 0.5 };
const nepLetters = { regular: nepLetter, bold: nepLetter, italic: nepLetter, boldItalic: nepLetter };

test('colours', () => {
  assert.deepEqual(parseCssColor('#ff0000'), { rgb: [1, 0, 0], a: 1 });
  assert.equal(parseCssColor('rgba(29, 78, 216, 0.18)').a, 0.18);
  assert.equal(parseCssColor('#0f08').a, 0x88 / 255);
  assert.throws(() => parseCssColor({}));
});

test('a line is mapped into the form, y flipped', () => {
  const m = vectorBaseMatrix({ x: 100, y: 200, width: 50, height: 20 }, 50, 20, 0);
  const c = new PdfRecordingContext(m, nepLetters);
  c.beginPath(); c.moveTo(100, 200); c.lineTo(150, 220); c.stroke();
  assert.match(c.contents(), /0 20 m 50 0 l S/);
});

test('dash, width and alpha scale and use a graphics state', () => {
  const c = new PdfRecordingContext([2, 0, 0, -2, 0, 100], nepLetters);
  c.lineWidth = 0.5; c.setLineDash([3, 1]); c.globalAlpha = 0.5; c.strokeStyle = '#000';
  c.beginPath(); c.moveTo(0, 0); c.lineTo(10, 0); c.stroke();
  const s = c.contents();
  assert.match(s, /\/GS0 gs/); assert.match(s, / 1 w /); assert.match(s, /\[6 2\] 0 d/);
  assert.deepEqual(c.gstates(), [{ name: 'GS0', which: 'CA', alpha: 0.5 }]);
});

test('arc, save/restore, rotate and text', () => {
  const c = new PdfRecordingContext([1, 0, 0, -1, 0, 100], nepLetters);
  c.save(); c.translate(10, 10); c.rotate(Math.PI / 2);
  c.beginPath(); c.arc(0, 0, 5, 0, Math.PI * 2); c.fill();
  c.restore();
  c.font = '7px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'top'; c.fillText('UB 203', 50, 50);
  const s = c.contents();
  assert.equal((s.match(/ c /g) || []).length + (s.match(/ c$/gm) || []).length >= 4, true);
  assert.match(s, /BT \/F0 7 Tf 0 Tr .* Tm <5542203230 ?33> Tj ET/);
});

test('things that cannot be lines throw (the app then saves a picture)', () => {
  const c = new PdfRecordingContext([1, 0, 0, 1, 0, 0], nepLetters);
  assert.throws(() => c.drawImage({}, 0, 0));
  assert.throws(() => { c.fillStyle = { gradient: 1 }; c.fillRect(0, 0, 1, 1); });
  assert.throws(() => c.stroke({}));
  c.clearRect(0, 0, 5, 5);   // nothing drawn yet: fine
  c.beginPath(); c.rect(0, 0, 1, 1); c.fillStyle = '#000'; c.fill();
  assert.throws(() => c.clearRect(0, 0, 5, 5));
});

test('nothing drawn throws', () => {
  assert.throws(() => recordPluginAnnotationVector({ x: 0, y: 0, width: 1, height: 1 }, { render() {} }, 1, 1, 0, nepLetters));
});

// ── with pdf-lib ──
const soort = {
  getBounds: (a) => ({ x: a.x, y: a.y, width: a.width, height: a.height }),
  render(ctx, a) {
    ctx.save(); ctx.strokeStyle = '#1d4ed8'; ctx.fillStyle = 'rgba(29, 78, 216, 0.18)'; ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.rect(a.x, a.y, a.width, a.height - 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1d4ed8'; ctx.font = '7px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText(a.subject, a.x + a.width / 2, a.y + a.height - 9);
    ctx.restore();
  },
};
const ann = { id: 'el-1', type: 'seed43:section', x: 100, y: 100, width: 80, height: 40, subject: '150PFC — 18 kg/m', element: { item: { name: '150PFC', d: 150 } } };

async function nieuwDoc(rot = 0) {
  const doc = await PDFLib.PDFDocument.create();
  const page = doc.addPage([1190.52, 841.92]);
  if (rot) page.setRotation(PDFLib.degrees(rot));
  const ch = page.getCropBox();
  return { doc, page, convertX: (x) => x + ch.x, convertY: (y) => ch.y + ch.height - y };
}

test('text strings: ASCII as hex bytes, other text as UTF-16', { skip: !PDFLib }, () => {
  assert.equal(tekstString(PDFLib.PDFHexString, 'ab').decodeText(), 'ab');
  assert.equal(tekstString(PDFLib.PDFHexString, '150PFC — 18').decodeText(), '150PFC — 18');
});

test('old app: added to the page at flush, reopens with the element data and no picture', { skip: !PDFLib }, async () => {
  const { doc, page, convertX, convertY } = await nieuwDoc();
  const uit = await maakLijnenOpslag(soort)({ pdfDoc: doc, page, annotation: ann, convertX, convertY });
  assert.equal(uit, undefined);
  // The saver replaces /Annots after the markups are written.
  page.node.set(PDFLib.PDFName.of('Annots'), doc.context.obj([]));
  await doc.flush();
  await doc.flush();   // a second flush adds nothing
  const bytes = await doc.save();
  const terug = await PDFLib.PDFDocument.load(bytes);
  const annots = terug.getPage(0).node.Annots().asArray().map((r) => terug.context.lookup(r));
  assert.equal(annots.length, 1);
  const d = annots[0];
  assert.equal(d.get(PDFLib.PDFName.of('Subtype')).toString(), '/Square');
  assert.equal(d.lookup(PDFLib.PDFName.of('OPS_Subtype')).decodeText(), 'plugin');
  assert.deepEqual(JSON.parse(d.lookup(PDFLib.PDFName.of('OPS_PluginData')).decodeText()), ann);
  const ap = d.lookup(PDFLib.PDFName.of('AP')).lookup(PDFLib.PDFName.of('N'));
  const res = ap.dict.lookup(PDFLib.PDFName.of('Resources'));
  assert.ok(!res.lookup(PDFLib.PDFName.of('XObject')), 'no picture');
  assert.ok(res.lookup(PDFLib.PDFName.of('Font')));
  assert.ok(bytes.length < 6000, `small file: ${bytes.length} bytes`);
});

test('new app: the dictionary is returned, nothing queued', { skip: !PDFLib }, async () => {
  const { doc, page, convertX, convertY } = await nieuwDoc();
  const d = await maakLijnenOpslag(soort, { kanTeruggeven: () => true })({ pdfDoc: doc, page, annotation: ann, convertX, convertY });
  assert.ok(d instanceof PDFLib.PDFDict);
  await doc.flush();
  assert.equal(page.node.Annots(), undefined);
});

test('rotated page throws (the app saves a picture)', { skip: !PDFLib }, async () => {
  const { doc, page, convertX, convertY } = await nieuwDoc(90);
  await assert.rejects(maakLijnenOpslag(soort)({ pdfDoc: doc, page, annotation: ann, convertX, convertY }));
});
