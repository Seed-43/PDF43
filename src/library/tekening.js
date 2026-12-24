// Snapping to the drawing itself: the ends, middles and crossings of the
// sheet's own lines, and any place on a line. The app gives a page's lines
// (readPageContent); they are read once per page, in the background, and
// kept in a grid so a pointer move only looks at what is close by.
//
// The app's own settings count: Object snap and Snap to PDF content.

const CEL = 48;            // grid cell, page points
const MAX_CELLEN = 400;    // a longer line goes on the list that is always checked
const NAAM = { endpoint: 'End of line', midpoint: 'Middle of line' };

let docId = null;
const paginas = new Map();   // page -> { revisie, tijd, index, bezig, mislukt }

const sleutel = (a, b) => `${a},${b}`;
const cel = (v) => Math.floor(v / CEL);

/** A grid over a page's points and lines. */
export function maakIndex({ points = [], edges = [] } = {}) {
  const punten = new Map(), lijnen = new Map(), groot = [];
  const zet = (m, k, v) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  for (const p of points) if (Number.isFinite(p?.x) && Number.isFinite(p?.y)) zet(punten, sleutel(cel(p.x), cel(p.y)), p);
  for (const e of edges) {
    if (![e?.x1, e?.y1, e?.x2, e?.y2].every(Number.isFinite)) continue;
    const a = cel(Math.min(e.x1, e.x2)), b = cel(Math.max(e.x1, e.x2)), c = cel(Math.min(e.y1, e.y2)), d = cel(Math.max(e.y1, e.y2));
    if ((b - a + 1) * (d - c + 1) > MAX_CELLEN) { groot.push(e); continue; }
    for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) zet(lijnen, sleutel(i, j), e);
  }
  return { punten, lijnen, groot };
}

function* cellen(x, y, r) {
  for (let i = cel(x - r); i <= cel(x + r); i++) for (let j = cel(y - r); j <= cel(y + r); j++) yield sleutel(i, j);
}

function opLijn(e, x, y) {
  const dx = e.x2 - e.x1, dy = e.y2 - e.y1, L2 = dx * dx + dy * dy;
  if (!(L2 > 1e-6)) return null;
  const t = Math.max(0, Math.min(1, ((x - e.x1) * dx + (y - e.y1) * dy) / L2));
  const px = e.x1 + t * dx, py = e.y1 + t * dy;
  return { x: px, y: py, d: Math.hypot(px - x, py - y) };
}

function kruising(a, b) {
  const ax = a.x2 - a.x1, ay = a.y2 - a.y1, bx = b.x2 - b.x1, by = b.y2 - b.y1;
  const n = ax * by - ay * bx;
  if (Math.abs(n) < 0.03 * Math.hypot(ax, ay) * Math.hypot(bx, by)) return null;   // (nearly) parallel
  const t = ((b.x1 - a.x1) * by - (b.y1 - a.y1) * bx) / n, u = ((b.x1 - a.x1) * ay - (b.y1 - a.y1) * ax) / n;
  if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) return null;
  return { x: a.x1 + t * ax, y: a.y1 + t * ay };
}

/**
 * The best place on the drawing near (x, y): an end, middle or crossing, else
 * the nearest place on a line ({ zacht: true, lijn }), else null.
 */
export function zoekInIndex(index, x, y, radius) {
  if (!index) return null;
  let best = null, bestD = radius;
  for (const k of cellen(x, y, radius)) for (const p of index.punten.get(k) || []) {
    const d = Math.hypot(p.x - x, p.y - y);
    // An end wins from a middle at the same distance.
    if (d < bestD || (d === bestD && best?.soort === 'mid')) { best = { x: p.x, y: p.y, soort: p.type === 'midpoint' ? 'mid' : 'A', tekst: NAAM[p.type] || NAAM.endpoint }; bestD = d; }
  }
  const dichtbij = [];
  const gezien = new Set();
  const kijk = (e) => {
    if (gezien.has(e)) return;
    gezien.add(e);
    const q = opLijn(e, x, y);
    if (q && q.d <= radius) dichtbij.push({ ...q, e });
  };
  for (const k of cellen(x, y, radius)) for (const e of index.lijnen.get(k) || []) kijk(e);
  index.groot.forEach(kijk);
  dichtbij.sort((a, b) => a.d - b.d);
  const paar = dichtbij.slice(0, 40);
  for (let i = 0; i < paar.length; i++) for (let j = i + 1; j < paar.length; j++) {
    const q = kruising(paar[i].e, paar[j].e);
    const d = q ? Math.hypot(q.x - x, q.y - y) : Infinity;
    if (d < bestD - 1e-6) { best = { ...q, soort: 'kruis', tekst: 'Crossing' }; bestD = d; }
  }
  if (best) return best;
  const l = dichtbij[0];
  return l && l.d <= radius * 0.7 ? { x: l.x, y: l.y, soort: 'line', tekst: 'On line', zacht: true, lijn: l.e } : null;
}

function magSnappen(api) {
  try { const p = api.getPreferences?.(); return !p || (p.enableObjectSnap !== false && p.snapToPdfContent !== false); } catch { return true; }
}

function lees(api, page, revisie) {
  const was = paginas.get(page);
  const vak = { revisie, tijd: Date.now(), index: was?.index || null, bezig: true };
  paginas.set(page, vak);
  const id = docId;
  Promise.resolve().then(() => api.readPageContent(page)).then((c) => {
    if (docId !== id || paginas.get(page) !== vak) return;
    vak.index = maakIndex(c);
  }).catch(() => {}).finally(() => { vak.bezig = false; vak.tijd = Date.now(); });
}

let gevraagd = { tijd: 0, page: 0, mag: true };

/** Snap to the drawing on a page. Reads the page the first time (null until it is in). */
export function zoekOpTekening(api, page, x, y, radius) {
  if (typeof api.readPageContent !== 'function') return null;
  const nu = Date.now();
  // The document, the settings and changes to the sheet: looked at a few times a second.
  if (nu - gevraagd.tijd > 400 || gevraagd.page !== page) {
    const info = api.getDocumentInfo?.();
    if (!info) return null;
    if (info.id !== docId) { docId = info.id; paginas.clear(); }
    gevraagd = { tijd: nu, page, mag: magSnappen(api) };
    const vak = paginas.get(page);
    if (gevraagd.mag && (!vak || (!vak.bezig && vak.revisie !== info.revision && nu - vak.tijd > 1500))) lees(api, page, info.revision);
  }
  return gevraagd.mag ? zoekInIndex(paginas.get(page)?.index, x, y, radius) : null;
}
