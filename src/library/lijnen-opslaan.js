// Save Seed43 elements as PDF lines (see lijnen-pdf.js for why).
//
// The app calls a markup type's serializeToPdf({ pdfDoc, page, annotation,
// convertX, convertY }) when it saves. We build the same kind of annotation
// the app would (a /Square carrying the element as OPS_PluginData, so it opens
// again as an editable element), but with a drawing of lines as its
// appearance instead of a PNG.
//
// Two ways to get it on the page:
//  - an app with features.serializeToPdfAnnotation: we return the dictionary
//    and the app puts it on the page itself;
//  - an older app: the saver rebuilds each page's /Annots list after the
//    markups are written, so we add ours to the page just before pdf-lib
//    writes (pdfDoc.flush, which the saver calls before writing and before
//    clearing unreferenced objects). Added once; a second add is skipped.
// Anything that cannot be done (rotated page, unknown canvas call, missing
// pdf-lib parts) throws: the app then saves the element as a picture, as it
// always did.

import { recordPluginAnnotationVector } from './lijnen-pdf.js';

const MAX_DATA = 2_000_000;
const lettersVan = new WeakMap();   // pdfDoc -> Promise<{ regular, bold, italic, boldItalic }>
const wachtrij = new WeakMap();     // pdfDoc -> [{ page, ref }]

function letters(pdfDoc) {
  if (!lettersVan.has(pdfDoc)) {
    lettersVan.set(pdfDoc, (async () => {
      const regular = await pdfDoc.embedFont('Helvetica');
      const bold = await pdfDoc.embedFont('Helvetica-Bold');
      return { regular, bold, italic: regular, boldItalic: bold };
    })());
  }
  return lettersVan.get(pdfDoc);
}

/** A PDF text string: ASCII as plain hex bytes, anything else as UTF-16BE with BOM. */
export function tekstString(Hex, s) {
  s = String(s ?? '');
  if (/^[\x20-\x7E]*$/.test(s)) {
    let h = '';
    for (let i = 0; i < s.length; i++) h += s.charCodeAt(i).toString(16).padStart(2, '0');
    return Hex.of(h);
  }
  return Hex.fromText(s);
}

const num = (v) => Math.round(v * 1000) / 1000;

/** Put the queued annotations on their pages (once each). */
function zetOpPaginas(pdfDoc) {
  const lijst = wachtrij.get(pdfDoc) || [];
  wachtrij.set(pdfDoc, []);
  for (const { page, ref } of lijst) {
    const annots = page.node.Annots?.();
    const al = annots?.asArray?.().some((r) => r === ref || (r?.objectNumber === ref.objectNumber && r?.generationNumber === ref.generationNumber));
    if (!al) page.node.addAnnot(ref);
  }
}

function haakInFlush(pdfDoc) {
  if (pdfDoc.__seed43Lijnen) return;
  if (typeof pdfDoc.flush !== 'function') throw new Error('pdf-lib without flush');
  const oud = pdfDoc.flush;
  pdfDoc.flush = async function (...a) { zetOpPaginas(pdfDoc); return oud.apply(this, a); };
  pdfDoc.__seed43Lijnen = true;
}

/**
 * serializeToPdf for a Seed43 markup type. `handler` is the type itself
 * (render, getBounds); `kanTeruggeven()` says the app puts a returned
 * dictionary on the page itself.
 */
export function maakLijnenOpslag(handler, { kanTeruggeven = () => false } = {}) {
  return async function serializeToPdf({ pdfDoc, page, annotation, convertX, convertY }) {
    const rot = (((page?.getRotation?.().angle || 0) % 360) + 360) % 360;
    if (rot) throw new Error('rotated page: saved as a picture');
    const b = handler.getBounds?.(annotation) || annotation;
    const rect = [convertX(b.x), convertY(b.y + b.height), convertX(b.x + b.width), convertY(b.y)].map(num);
    if (!rect.every(Number.isFinite) || rect[2] <= rect[0] || rect[3] <= rect[1]) throw new RangeError('element without a size');
    const breed = rect[2] - rect[0], hoog = rect[3] - rect[1];
    const data = JSON.stringify(annotation);
    if (!data || data.length > MAX_DATA) throw new RangeError('element data too large');

    const f = await letters(pdfDoc);
    const Hex = f.regular.encodeText('a').constructor;
    if (typeof Hex?.of !== 'function' || typeof Hex?.fromText !== 'function') throw new Error('pdf-lib text strings not found');

    const r = recordPluginAnnotationVector(annotation, handler, breed, hoog, 0, f);
    const context = pdfDoc.context;
    const res = {};
    if (r.fonts.length) res.Font = Object.fromEntries(r.fonts.map(({ name, font }) => [name, font.ref]));
    if (r.gstates.length) {
      res.ExtGState = Object.fromEntries(r.gstates.map(({ name, which, alpha }) => [name, { Type: 'ExtGState', [which]: alpha }]));
    }
    const vorm = context.flateStream(r.contents, {
      Type: 'XObject', Subtype: 'Form', BBox: [0, 0, num(breed), num(hoog)], Resources: res,
    });
    const dict = context.obj({
      Type: 'Annot', Subtype: 'Square', Rect: rect, F: annotation.printable === false ? 0 : 4,
      AP: { N: context.register(vorm) },
    });
    const zet = (k, v) => dict.set(context.obj(k), v);
    zet('NM', tekstString(Hex, annotation.id));
    zet('Contents', tekstString(Hex, annotation.subject || ''));
    zet('OPS_Subtype', tekstString(Hex, 'plugin'));
    zet('OPS_PluginData', tekstString(Hex, data));

    if (kanTeruggeven()) return dict;
    const ref = context.register(dict);
    haakInFlush(pdfDoc);
    if (!wachtrij.has(pdfDoc)) wachtrij.set(pdfDoc, []);
    wachtrij.get(pdfDoc).push({ page, ref });
    return undefined;
  };
}
