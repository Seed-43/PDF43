// Refresh the saved form of every Seed43 element in the open PDF (and the thumbnails of pages with a title block).
//
// Open PDF Studio does not rewrite an annotation nobody changed: it keeps the
// bytes the file had. So a PDF saved before "names as notes" went off, or
// before the tag was put inside the saved picture, keeps its notes and cut-off
// tags until each element is changed. This touches every Seed43 element (a
// harmless flag on the element, set once, and its note text: empty when the
// option is off, the name when it is on) so the next save writes it afresh:
// no note when the option is off, and the tag inside the picture.

import { notitiesAan } from './notities.js';

const ELEMENT = /^seed43(Member|Section|BoltGroup)$/;
// Bump when what a save writes for an element changes, so Refresh redoes the ones already refreshed.
const VERSIE = 4;   // 4: elements are saved as PDF lines (lijnen-opslaan.js)
const naamVan = (e) => e.labelTekst || e.enkel?.name || e.item?.name || e.bolt?.name || '';

/** Touch every Seed43 element in the document. Returns how many were touched. */
export async function vernieuwElementen(api) {
  const n = api.getDocumentInfo?.()?.pageCount || 0;
  for (let p = 1; p <= n; p++) { try { await api.waitForPageAnnotations?.(p); } catch {} }
  const ops = [];
  for (const a of api.getAnnotations?.() || []) {
    // A sheet stamp (the title block): nothing to rewrite, but touching it makes the app redraw
    // that page's thumbnail, which was drawn before the page's annotations were loaded and lacks it.
    if (a.type === 'seed43Stamp') {
      if (a.ververst !== VERSIE) ops.push({ op: 'update', id: a.id, changes: { ververst: VERSIE } });
      continue;
    }
    if (!ELEMENT.test(a.type) || !a.element) continue;
    // The note text is the name: gone when the option is off, back when it is on.
    const subject = notitiesAan() ? naamVan(a.element) : '';
    if ((a.subject || '') === subject && a.element.ververst === VERSIE) continue;
    ops.push({ op: 'update', id: a.id, changes: { subject, element: { ...a.element, ververst: VERSIE } } });
  }
  for (let i = 0; i < ops.length; i += 100) api.applyAnnotationBatch(ops.slice(i, i + 100));
  try { api.redrawAnnotations?.(); } catch {}
  return ops.length;
}
