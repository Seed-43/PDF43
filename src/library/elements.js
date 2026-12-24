// Library elements on the sheet: steel and timber sections (to-scale
// outline), members drawn from point A to point B in elevation or plan, and
// bolt groups (plate, bolts and the edge / pitch checks from the library).
//
// Placing a member works like the line tool: click point A, then point B
// (press-drag-release also works). Ctrl or Shift keeps it horizontal or
// vertical, both keys together also allow 45 degrees. While placing or
// dragging a grip, points snap to other elements' grips (member ends A and
// B, midpoints and centre lines, section and bolt group centres) and to the
// drawing's own lines (tekening.js); Alt held: no snapping. A
// selected element shows its grips: drag A or B to stretch a member, the
// midpoint or centre to move. Space rotates the selected elements (each about
// its own middle), or the one being placed, by 90 degrees.

import { metNotitie, zonderNotitieBijOpslaan } from '../notities.js';
import { registreerEigenschappen, registreerMeervoud, bijEigenschappen, bijGeslotenEigenschappen } from '../eigenschappen.js';
import { formulier, kop, groep, veld, waarde, tip } from '../formulier.js';
import { maakMaatschets, maakBoutSchets } from './maatschets.js';
import { maakLijnenOpslag } from './lijnen-opslaan.js';
import { toonGids, gidsLink, toonEigenschappenHint } from './gids.js';

/**
 * Change element: a Category list and an Element list. Picking an element
 * swaps the selected one for it (`kies(cat, item)`); position, rotation,
 * view and scale stay. Fixings change only to fixings, sections and members
 * only to sections.
 */
function wisselRijen(el, e, kies) {
  const lib = geladenBibliotheek();
  if (!lib) return;
  const fixing = BEVESTIGINGEN.includes(e.shape);
  const uit = leesRegios().off;
  const cats = lib.categories.filter((c) => c.kind === 'section' && c.shape !== 'bracing'
    && BEVESTIGINGEN.includes(c.shape) === fixing && !uit.includes(regioVan(c)) && c.items.length);
  const nu = cats.find((c) => c.id === e.catId)
    || cats.find((c) => c.name === e.category && c.shape === e.shape && c.items.some((i) => i.name === e.item?.name))
    || cats.find((c) => c.name === e.category) || cats[0];
  if (!nu) return;
  const catLijst = keuze(cats.map((c) => [c.id, `${regioVan(c)} · ${c.name}`]), nu.id, () => vulItems());
  const itemLijst = document.createElement('select');
  itemLijst.style.cssText = INVOER;
  const vulItems = () => {
    const c = cats.find((x) => x.id === catLijst.value);
    itemLijst.replaceChildren();
    if (c !== nu) {
      const o = document.createElement('option'); o.value = ''; o.textContent = 'Pick an element...'; itemLijst.appendChild(o);
    }
    for (const it of c?.items || []) { const o = document.createElement('option'); o.value = it.name; o.textContent = it.name; itemLijst.appendChild(o); }
    itemLijst.value = c === nu ? (e.item?.name || '') : '';
  };
  vulItems();
  itemLijst.addEventListener('change', () => {
    const c = cats.find((x) => x.id === catLijst.value);
    const it = c?.items.find((x) => x.name === itemLijst.value);
    if (c && it && !(c === nu && it.name === e.item?.name)) kies(c, it);
  });
  groep(el, 'Change element');
  veld(el, 'Category', catLijst);
  veld(el, 'Element', itemLijst);
}

/** The dimension key of a section (no group of its own: it follows the dimensions). */
function schets(el, shape, item) {
  const cv = maakMaatschets(shape, item);
  if (!cv) return;
  const w = document.createElement('div');
  w.className = 's43f-schets';
  w.appendChild(cv);
  el.appendChild(w);
}

// Section data: each value with its name and unit, dimensions first, then
// the section properties. Large properties are shown in powers of ten.
const MATEN = [
  ['d', 'Depth', 'mm'], ['b', 'Width', 'mm'], ['tf', 'Flange thickness', 'mm'], ['tw', 'Web thickness', 'mm'],
  ['t', 'Thickness', 'mm'], ['r1', 'Root radius', 'mm'], ['r2', 'Toe radius', 'mm'], ['ro', 'Outside corner radius', 'mm'],
  ['ri', 'Inside corner radius', 'mm'], ['lip', 'Lip', 'mm'], ['e', 'Top flange', 'mm'], ['f', 'Bottom flange', 'mm'],
  ['plies', 'Plies', ''],
];
const EIGENSCHAPPEN = [
  ['mass', 'Mass', 'kg/m', 0], ['A', 'Area', 'mm²', 0],
  ['Ix', 'Second moment Ix', 'mm⁴', 6], ['Iy', 'Second moment Iy', 'mm⁴', 6],
  ['Zx', 'Elastic modulus Zx', 'mm³', 3], ['Zy', 'Elastic modulus Zy', 'mm³', 3],
  ['Sx', 'Plastic modulus Sx', 'mm³', 3], ['Sy', 'Plastic modulus Sy', 'mm³', 3],
  ['J', 'Torsion constant J', 'mm⁴', 3], ['Iw', 'Warping constant Iw', 'mm⁶', 9],
];
const MACHT = { 3: '10³', 6: '10⁶', 9: '10⁹' };

function getalTekst(v, macht = 0) {
  if (typeof v !== 'number') return String(v);
  if (macht && Math.abs(v) >= 10 ** macht) return `${(v / 10 ** macht).toLocaleString('en-NZ', { maximumFractionDigits: 3 })} × ${MACHT[macht]}`;
  return v.toLocaleString('en-NZ', { maximumFractionDigits: 3 });
}

/** Dimensions (with the key), section properties, then anything else. */
function sectieGegevens(el, shape, item) {
  const gezien = new Set(['name', 'blocking', 'view', 'check', 'mirror', 'turn']);
  groep(el, 'Dimensions');
  for (const [k, naam, eenheid] of MATEN) {
    if (item[k] == null || item[k] === '') continue;
    gezien.add(k);
    waarde(el, `${naam} (${k})`, `${getalTekst(item[k])}${eenheid ? ` ${eenheid}` : ''}`);
  }
  schets(el, shape, item);
  const eig = EIGENSCHAPPEN.filter(([k]) => item[k] != null && item[k] !== '');
  if (eig.length) {
    groep(el, 'Section properties');
    for (const [k, naam, eenheid, macht] of eig) {
      gezien.add(k);
      waarde(el, naam, `${getalTekst(item[k], macht)} ${eenheid}`);
    }
  }
  const rest = Object.entries(item).filter(([k]) => !gezien.has(k));
  if (rest.length) {
    groep(el, 'Other');
    for (const [k, v] of rest) waarde(el, k, getalTekst(v));
  }
}
import { laadBibliotheek, categorie, geladenBibliotheek, regioVan } from './store.js';
import { laadCad, cadVan, cadView, armHoek } from './cad.js';
import { leesRegios } from './window.js';
import { BRACING_STANDAARD, BRACING_CODES, BRACING_PATRONEN, bracingLengte, bracingRaak, bracingTagVanaf } from './bracing.js';
import { sectieMaat, tekenSectie, boutMaat, tekenBoutGroep, boutGroep, boutZijaanzicht, boutOpties, tekenLid, lidBounds, metLabelBounds, lidGeometrie, labelPlek, labelPlekken, boutLabelTekst, BEVESTIGINGEN, AANTAL_VORMEN, metAantal, labelNaam, UITLIJNING, sectieVorm } from './draw.js';
import { SECTIE, BOUTEN, LID, ONZE, GREEP_NAAM, grepen, zoekSnap, haaks, haaksStap, lidPunten } from './snap.js';
import { startOverlay, stopOverlay, meldStaat, ijk, naarPagina, zoomVan, teken, tekenSnap, tekenGrepen, tekenElastiek } from './overlay.js';

export { SECTIE, BOUTEN, LID };

const kopie = (x) => JSON.parse(JSON.stringify(x));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PER_MM = { mm: 1, cm: 0.1, m: 0.001, in: 1 / 25.4, inch: 1 / 25.4, ft: 1 / 304.8 };
const PT_PER_PAPER_MM = 72 / 25.4;
const SNAP_PX = 10;        // snap radius in screen pixels
const GREEP_PX = 8;        // grip pick radius in screen pixels
const SLEEP_PX = 6;        // a press that moves this far is a drag

/** Page points per real millimetre at (x, y): the sheet's scale, else 1:denom. */
export function puntenPerMm(api, page, x, y, denom = 10) {
  try {
    const s = api.getScaleAt?.(page, x, y);
    const f = s && PER_MM[String(s.unit || '').toLowerCase()];
    if (s && f && s.pixelsPerUnit > 0) {
      const ptsPerMm = s.pixelsPerUnit * f;
      // The ratio itself, e.g. "1:100 (sheet)", from the app's page or
      // document scale; worked out from the points when it gives none.
      let ratio = /^1\s*:\s*\d/.test(String(s.scaleRatio || '')) ? String(s.scaleRatio).replace(/\s+/g, '') : '';
      if (!ratio) {
        const n = PT_PER_PAPER_MM / ptsPerMm;
        const rond = Math.abs(n - Math.round(n)) < 0.01 * n ? Math.round(n) : Math.round(n * 10) / 10;
        if (rond > 0 && Number.isFinite(rond)) ratio = `1:${rond}`;
      }
      return { ptsPerMm, scaleText: ratio ? `${ratio} (sheet)` : 'sheet scale' };
    }
  } catch {}
  return { ptsPerMm: PT_PER_PAPER_MM / denom, scaleText: `1:${denom}` };
}

// ── Placing state ──────────────────────────────────────────────────────────

let plaatsing = null;   // the element being placed (tool overrides)
let lidStart = null;    // first click of a member: { x, y, page, druk: { cx, cy } | null }
let laatste = null;     // last pointer: { cx, cy, ctrlKey, shiftKey, metaKey, altKey }
let richting = null;    // locked direction with Shift / Ctrl: { stap, hoek }
let geselecteerd = null;   // id of the selected Seed43 element

/**
 * Is this element still selected? Asked of the app itself, not only of the
 * selection events (a click on empty page or Esc can clear the selection
 * without Seed43 hearing of it), so the tip cards close with the selection.
 */
function nogGeselecteerd(api, id) {
  try {
    const sel = api.getSelectedAnnotations?.();
    if (Array.isArray(sel)) return sel.some((a) => a.id === id);
  } catch {}
  return geselecteerd === id;
}
let greepSleep = null;  // grip being dragged: { id, soort, page }

const isPlaatsTool = (api) => ONZE.includes(api.getCurrentTool?.());

function snapRadius(page, s) {
  return SNAP_PX / (zoomVan(page) || s || 1.5);
}

/** A placing point: a Seed43 grip near the raw point wins, else the host's
 *  own snapped point (PDF content, grid), else the raw point. */
function kiesPunt(api, page, x, y, state, uitsluit) {
  const snap = zoekSnap(api, page, x, y, snapRadius(page, state?.docScale), uitsluit);
  if (snap) return { x: snap.x, y: snap.y, snap };
  const hx = state?.startX, hy = state?.startY;
  if (Number.isFinite(hx) && Number.isFinite(hy) && Math.hypot(hx - x, hy - y) < snapRadius(page, state?.docScale) * 1.5) return { x: hx, y: hy, snap: null };
  return { x, y, snap: null };
}

/**
 * Square to `vast` (Ctrl / Shift), but still snapping: with a snap point near
 * the pointer, the end stops where a perpendicular from that point meets the
 * square line.
 */
function haaksMetSnap(api, page, vast, x, y, stap, radius, uitsluit) {
  // The direction locks to the way the pointer first moves once Shift or
  // Ctrl is held, and stays until the keys are let go (Tab turns it).
  if (!richting || richting.stap !== stap) {
    if (Math.hypot(x - vast.x, y - vast.y) < radius) return { ...haaks(vast.x, vast.y, x, y, stap), snap: null, haaks: stap };
    const r = (stap * Math.PI) / 180;
    richting = { stap, hoek: Math.round(Math.atan2(y - vast.y, x - vast.x) / r) * r };
  }
  const ux = Math.cos(richting.hoek), uy = Math.sin(richting.hoek);
  // Along the locked line, either way from the fixed point.
  const t0 = (x - vast.x) * ux + (y - vast.y) * uy;
  let s = laatste?.altKey ? null : zoekSnap(api, page, x, y, radius, uitsluit);
  // A line of the drawing: stop where the square line meets it.
  if (s?.lijn) {
    const { x1, y1, x2, y2 } = s.lijn, n = ux * (y2 - y1) - uy * (x2 - x1);
    const op = Math.abs(n) > 0.05 * Math.hypot(x2 - x1, y2 - y1) ? ((x1 - vast.x) * (y2 - y1) - (y1 - vast.y) * (x2 - x1)) / n : null;
    s = op !== null && Math.abs(op - t0) < radius * 2 ? { ...s, x: vast.x + ux * op, y: vast.y + uy * op } : null;
  }
  if (!s) return { x: vast.x + ux * t0, y: vast.y + uy * t0, snap: null, haaks: stap };
  const t = (s.x - vast.x) * ux + (s.y - vast.y) * uy;
  return { x: vast.x + ux * t, y: vast.y + uy * t, snap: { ...s, tekst: `${s.tekst} (square)` }, haaks: stap };
}

/** Tab: turn the locked direction to the next one (90, or 45 with both keys). */
function draaiRichting() {
  if (!richting) return false;
  richting.hoek += (richting.stap * Math.PI) / 180;
  return true;
}

/** What a placed element takes over from the placing choice: pieces, label text, line position, label. */
function extraVan(keuze) {
  const x = {};
  if (keuze.enkel) x.enkel = kopie(keuze.enkel);
  if (keuze.aantal > 1) x.aantal = keuze.aantal;
  if (keuze.labelTekst) x.labelTekst = keuze.labelTekst;
  if (keuze.catId) x.catId = keuze.catId;
  if (keuze.label === false) x.label = false;
  if (keuze.showLength === false) x.showLength = false;
  return x;
}

function nieuwElement(api, soort, keuze, page, x, y) {
  const schaal = puntenPerMm(api, page, x, y);
  if (soort === SECTIE) return { category: keuze.category, shape: keuze.shape, item: kopie(keuze.item), rotation: keuze.rotation || 0, label: true, ...extraVan(keuze), ...schaal };
  // A bolt group made like a selected one keeps its layout.
  if (keuze.sjabloon) return { ...kopie(keuze.sjabloon), rotation: keuze.rotation || 0, ...schaal };
  return { bolt: kopie(keuze.item), rows: 2, cols: 2, pitch: 70, gauge: 70, edgeX: 35, edgeY: 35, rotation: keuze.rotation || 0, plate: true,
    view: ['elevation', 'plan'].includes(keuze.view) ? keuze.view : 'face', grip: 20, along: 'gauge', ...schaal };
}

function plaatsingsType(api, soort) {
  const maat = soort === SECTIE ? sectieMaat : boutMaat;
  return {
    drawMode: 'click',
    cursor: 'copy',
    create(x, y, _x2, _y2, e, state) {
      const keuze = state?.toolOverrides?.seed43Element;
      if (!keuze?.item) return null;
      const page = state.currentPage || 1;
      meldStaat(state); ijk(e, x, y, page);
      const p = kiesPunt(api, page, x, y, state);
      const element = nieuwElement(api, soort, keuze, page, p.x, p.y);
      const m = maat(element);
      try { telGebruik(keuze); } catch {}
      return { type: soort, x: p.x - m.w / 2, y: p.y - m.h / 2, width: m.w, height: m.h, element, ...metNotitie(element.item?.name || element.bolt?.name) };
    },
    render(ctx, ann) { zonderNotitieBijOpslaan(ctx, ann); (soort === SECTIE ? tekenSectie : tekenBoutGroep)(ctx, ann); },
    getBounds(ann) {
      const m = ann.element ? maat(ann.element) : { w: ann.width || 0, h: ann.height || 0 };
      return metLabelBounds(ann, { x: ann.x, y: ann.y, width: m.w, height: m.h });
    },
    hitTest(px, py, ann, tol = 2) {
      const m = ann.element ? maat(ann.element) : { w: ann.width || 0, h: ann.height || 0 };
      const b = { x: ann.x, y: ann.y, width: m.w, height: m.h };
      return px >= b.x - tol && px <= b.x + b.width + tol && py >= b.y - tol && py <= b.y + b.height + tol;
    },
  };
}

function lidAnnotatie(api, keuze, page, a, b) {
  const schaal = puntenPerMm(api, page, a.x, a.y);
  const ann = {
    type: LID, startX: a.x, startY: a.y, endX: b.x, endY: b.y,
    element: { category: keuze.category, shape: keuze.shape, item: kopie(keuze.item), view: keuze.view || 'elevation', label: true,
      ...(keuze.uitlijn && keuze.uitlijn !== 'centre' ? { uitlijn: keuze.uitlijn } : {}), ...extraVan(keuze), ...schaal },
    ...metNotitie(labelNaam(keuze)),
  };
  const bb = lidBounds(ann);
  return { ...ann, x: bb.x, y: bb.y, width: bb.width, height: bb.height };
}

/** Second point of a member: square to the first with Ctrl / Shift, else snapped. */
function tweedePunt(api, page, p1, x, y, mods, state) {
  const stap = haaksStap(mods);
  if (stap) return haaksMetSnap(api, page, p1, x, y, stap, snapRadius(page, state?.docScale));
  return kiesPunt(api, page, x, y, state);
}

/** A member from point A to point B: click A, then click B (or press at A
 *  and release at B), with a live preview in between. */
function lidType(api) {
  return {
    drawMode: 'click',
    cursor: 'crosshair',
    create(x, y, _x2, _y2, e, state) {
      const keuze = state?.toolOverrides?.seed43Element;
      if (!keuze?.item) return null;
      const page = state.currentPage || 1;
      meldStaat(state); ijk(e, x, y, page);
      if (!lidStart || lidStart.page !== page) {
        const p = kiesPunt(api, page, x, y, state);
        lidStart = { x: p.x, y: p.y, page, druk: e ? { cx: e.clientX, cy: e.clientY } : null };
        herteken(api);
        return null;
      }
      const p2 = tweedePunt(api, page, lidStart, x, y, e, state);
      if (Math.hypot(p2.x - lidStart.x, p2.y - lidStart.y) < 1) return null;   // same point: wait for B
      const { a, b } = lidPunten(keuze.greep, lidStart, p2);
      lidStart = null;
      richting = null;
      herteken(api);
      try { telGebruik(keuze); } catch {}
      return lidAnnotatie(api, keuze, page, a, b);
    },
    preview(ctx, sx, sy, cx, cy, state) {
      const keuze = state?.toolOverrides?.seed43Element;
      if (!keuze?.item || Math.hypot(cx - sx, cy - sy) < 2) return;
      tekenLid(ctx, lidAnnotatie(api, keuze, state.currentPage || 1, { x: sx, y: sy }, { x: cx, y: cy }));
    },
    render(ctx, ann) { zonderNotitieBijOpslaan(ctx, ann); tekenLid(ctx, ann); },
    getBounds(ann) { return ann.element ? metLabelBounds(ann, lidBounds(ann)) : { x: ann.x, y: ann.y, width: ann.width || 0, height: ann.height || 0 }; },
    hitTest(px, py, ann, tol = 2) {
      if (!ann.element) return false;
      // A bracing line: the line or its tag text.
      if (ann.element.shape === 'bracing') return bracingRaak(px, py, ann, tol);
      const g = lidGeometrie(ann);
      const t = (px - g.ax) * g.ux + (py - g.ay) * g.uy;
      const n = Math.abs((px - g.ax) * g.nx + (py - g.ay) * g.ny);
      return t >= -tol && t <= g.L + tol && n <= (g.p.breedte * g.k) / 2 + tol;
    },
  };
}

// ── Live layer: preview, snap marker, grips ────────────────────────────────

function geselecteerdeAnn(api) {
  if (!geselecteerd) return null;
  return api.getAnnotations().find((a) => a.id === geselecteerd && ONZE.includes(a.type)) || null;
}

/** The element with one grip moved to (x, y): the changes for the host. */
function greepWijziging(ann, soort, x, y) {
  // The label grip: keep the label's offset from its own place (back near it: in its place again).
  if (soort === 'label') {
    // Near its usual place or the other side: it snaps there, without an arrow.
    const plek = labelPlekken(ann).find((p) => Math.hypot(x - p.x, y - p.y) < 6);
    if (plek) return { element: { ...ann.element, labelOm: plek.om, labelDx: 0, labelDy: 0 } };
    const lp = labelPlek(ann);
    if (!lp) return {};
    return { element: { ...ann.element, labelDx: Math.round((x - lp.thuis.x) * 100) / 100, labelDy: Math.round((y - lp.thuis.y) * 100) / 100 } };
  }
  if (soort === 'tag' && ann.type === LID) {
    // The bracing tag slides along its line.
    const element = { ...ann.element, item: { ...ann.element.item, fromEnd: bracingTagVanaf(ann, x, y) } };
    const b = lidBounds({ ...ann, element });
    return { element, x: b.x, y: b.y, width: b.width, height: b.height };
  }
  if (ann.type === LID) {
    const c = {};
    if (soort === 'A') Object.assign(c, { startX: x, startY: y });
    else if (soort === 'B') Object.assign(c, { endX: x, endY: y });
    else {
      const dx = x - (ann.startX + ann.endX) / 2, dy = y - (ann.startY + ann.endY) / 2;
      Object.assign(c, { startX: ann.startX + dx, startY: ann.startY + dy, endX: ann.endX + dx, endY: ann.endY + dy });
    }
    const b = lidBounds({ ...ann, ...c });
    return Object.assign(c, { x: b.x, y: b.y, width: b.width, height: b.height });
  }
  const m = (ann.type === SECTIE ? sectieMaat : boutMaat)(ann.element);
  return { x: x - m.w / 2, y: y - m.h / 2 };
}

/** Where a dragged grip goes: snapped, or square to the fixed end with Ctrl / Shift. */
function greepPunt(api, ann, soort, p) {
  if (soort === 'label' || soort === 'tag') return { x: p.x, y: p.y, snap: null };   // a label or tag goes where it is put
  const stap = haaksStap(laatste);
  if (stap && ann.type === LID && (soort === 'A' || soort === 'B')) {
    const vast = soort === 'A' ? { x: ann.endX, y: ann.endY } : { x: ann.startX, y: ann.startY };
    return haaksMetSnap(api, ann.page, vast, p.x, p.y, stap, SNAP_PX / p.s, ann.id);
  }
  const snap = laatste?.altKey ? null : zoekSnap(api, ann.page, p.x, p.y, SNAP_PX / p.s, ann.id);
  return snap ? { x: snap.x, y: snap.y, snap } : { x: p.x, y: p.y, snap: null };
}

function tekenTekst(c, s, x, y, tekst) {
  c.save();
  c.font = `${11 / s}px Arial, sans-serif`;
  c.textBaseline = 'top';
  const w = c.measureText(tekst).width, pad = 3 / s;
  c.fillStyle = 'rgba(17, 24, 39, 0.78)';
  c.fillRect(x + 14 / s - pad, y + 14 / s - pad, w + 2 * pad, 11 / s + 2 * pad);
  c.fillStyle = '#fff';
  c.fillText(tekst, x + 14 / s, y + 14 / s);
  c.restore();
}

function herteken(api) {
  const p = laatste ? naarPagina({ clientX: laatste.cx, clientY: laatste.cy }) : null;
  const tool = api.getCurrentTool?.();

  // Dragging a grip of the selected element
  if (greepSleep) {
    const ann = api.getAnnotations().find((a) => a.id === greepSleep.id);
    if (!ann || !p || p.page !== ann.page) { teken(ann?.page || greepSleep.page, () => {}); return; }
    const q = greepPunt(api, ann, greepSleep.soort, p);
    const nieuw = { ...ann, ...greepWijziging(ann, greepSleep.soort, q.x, q.y) };
    teken(ann.page, (c, s) => {
      c.globalAlpha = 0.75;
      (ann.type === LID ? tekenLid : ann.type === SECTIE ? tekenSectie : tekenBoutGroep)(c, nieuw);
      c.globalAlpha = 1;
      tekenGrepen(c, s, grepen(nieuw), null);
      tekenSnap(c, s, q.snap);
      if (ann.type === LID) {
        const L = Math.hypot(nieuw.endX - nieuw.startX, nieuw.endY - nieuw.startY) / (ann.element.ptsPerMm || 1);
        tekenTekst(c, s, q.x, q.y, `${GREEP_NAAM[greepSleep.soort]}  L=${Math.round(L)}`);
      }
    });
    return;
  }

  // Placing an element
  if (ONZE.includes(tool) && plaatsing?.item) {
    if (lidStart && tool !== LID) lidStart = null;
    if (!p) { teken(lidStart?.page, lidStart ? (c, s) => tekenSnap(c, s, { ...lidStart, soort: 'A' }) : null); return; }
    const page = p.page;
    teken(page, (c, s) => {
      if (tool === LID) {
        if (lidStart && lidStart.page === page) {
          const q = tweedePunt(api, page, lidStart, p.x, p.y, laatste, { docScale: s });
          const { a, b } = lidPunten(plaatsing.greep, lidStart, q);
          if (Math.hypot(b.x - a.x, b.y - a.y) > 0.5) {
            c.globalAlpha = 0.8;
            tekenLid(c, lidAnnotatie(api, plaatsing, page, a, b));
            c.globalAlpha = 1;
          }
          tekenElastiek(c, s, lidStart, q);
          tekenSnap(c, s, q.snap);
          const L = Math.hypot(b.x - a.x, b.y - a.y) / (puntenPerMm(api, page, a.x, a.y).ptsPerMm || 1);
          const naam = plaatsing.greep === 'B' ? 'point A' : plaatsing.greep === 'mid' ? 'an end' : 'point B';
          const lijn = plaatsing.uitlijn && plaatsing.uitlijn !== 'centre' ? `  J: ${UITLIJNING[plaatsing.uitlijn]}` : '  J: centre';
          tekenTekst(c, s, q.x, q.y, `L=${Math.round(L)}  Click ${naam}${q.haaks ? '  Tab: turn' : '  (Ctrl/Shift: square)'}${plaatsing.shape === 'bracing' ? '  Space: flip side' : lijn}`);
        } else {
          const q = kiesPunt(api, page, p.x, p.y, { docScale: s });
          tekenSnap(c, s, q.snap);
          const naam = plaatsing.greep === 'B' ? 'point B' : plaatsing.greep === 'mid' ? 'the midpoint' : 'point A';
          tekenTekst(c, s, q.x, q.y, plaatsing.shape === 'bracing' ? `Click ${naam} of ${labelNaam(plaatsing)}  (Space: flip side)` : `Click ${naam} of ${labelNaam(plaatsing)}  (J: ${(UITLIJNING[plaatsing.uitlijn || 'centre'] || 'Centre').toLowerCase()})`);
        }
      } else {
        const q = kiesPunt(api, page, p.x, p.y, { docScale: s });
        const soort = tool === SECTIE ? SECTIE : BOUTEN;
        const element = nieuwElement(api, soort, plaatsing, page, q.x, q.y);
        const m = (soort === SECTIE ? sectieMaat : boutMaat)(element);
        c.globalAlpha = 0.55;
        (soort === SECTIE ? tekenSectie : tekenBoutGroep)(c, { x: q.x - m.w / 2, y: q.y - m.h / 2, element });
        c.globalAlpha = 1;
        tekenSnap(c, s, q.snap);
        if (soort === SECTIE && BEVESTIGINGEN.includes(plaatsing.shape)) tekenTekst(c, s, q.x, q.y, `Click to place ${labelNaam(plaatsing)}  (Space: turn  F: flip)`);
      }
    });
    return;
  }
  if (lidStart && !ONZE.includes(tool)) lidStart = null;

  // Grips of the selected element
  const ann = tool === 'select' ? geselecteerdeAnn(api) : null;
  if (!ann) { teken(null); return; }
  let actief = null;
  if (p && p.page === ann.page) {
    let best = GREEP_PX / p.s;
    for (const g of grepen(ann)) { const d = Math.hypot(g.x - p.x, g.y - p.y); if (d <= best) { best = d; actief = g; } }
  }
  teken(ann.page, (c, s) => tekenGrepen(c, s, grepen(ann), actief));
}

let lusAan = false;
function startLus(api) {
  if (lusAan) return;
  lusAan = true;
  const stap = () => {
    if (!lusAan) return;
    const bezig = greepSleep || lidStart || geselecteerd || (isPlaatsTool(api) && laatste);
    herteken(api);
    if (bezig) requestAnimationFrame(stap); else lusAan = false;
  };
  requestAnimationFrame(stap);
}

function onthoudAanwijzer(e) {
  laatste = { cx: e.clientX, cy: e.clientY, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, metaKey: e.metaKey, altKey: e.altKey };
}

function luisteraars(api) {
  const beweeg = (e) => {
    onthoudAanwijzer(e);
    if (greepSleep) { e.stopPropagation(); e.preventDefault(); }
    startLus(api);
  };
  const druk = (e) => {
    if (e.button !== 0) return;
    onthoudAanwijzer(e);
    if (api.getCurrentTool?.() !== 'select') return;
    const p = naarPagina(e);
    if (!p) return;
    const ann = geselecteerdeAnn(api);
    if (ann && ann.page === p.page && !e.ctrlKey && !e.altKey) {
      let best = GREEP_PX / p.s, greep = null;
      for (const g of grepen(ann)) { const d = Math.hypot(g.x - p.x, g.y - p.y); if (d <= best) { best = d; greep = g; } }
      if (greep) {
        greepSleep = { id: ann.id, soort: greep.soort, page: ann.page };
        e.stopImmediatePropagation(); e.preventDefault();
        startLus(api);
        return;
      }
    }
    // A press elsewhere on the sheet: the host reports the new selection
    // (the same element again if it is pressed).
    geselecteerd = null;
  };
  const los = (e) => {
    if (greepSleep) {
      e.stopImmediatePropagation(); e.preventDefault();
      onthoudAanwijzer(e);
      const sl = greepSleep;
      greepSleep = null;
      const ann = api.getAnnotations().find((a) => a.id === sl.id);
      const p = naarPagina(e);
      if (ann && p && p.page === ann.page) {
        const q = greepPunt(api, ann, sl.soort, p);
        try { api.applyAnnotationBatch([{ op: 'update', id: ann.id, changes: greepWijziging(ann, sl.soort, q.x, q.y) }]); api.redrawAnnotations?.(); }
        catch (err) { console.warn('[seed43] grip drag:', err); }
      }
      startLus(api);
      return;
    }
    // Press at A, drag, release at B: place the member in one gesture.
    if (lidStart?.druk && api.getCurrentTool?.() === LID && plaatsing?.item) {
      const d = lidStart.druk;
      lidStart.druk = null;
      if (Math.hypot(e.clientX - d.cx, e.clientY - d.cy) < SLEEP_PX) return;   // a click: wait for B
      const p = naarPagina(e);
      if (!p || p.page !== lidStart.page) return;
      const q = tweedePunt(api, p.page, lidStart, p.x, p.y, e, { docScale: p.s });
      const { a, b } = lidPunten(plaatsing.greep, lidStart, q);
      const ann = lidAnnotatie(api, plaatsing, p.page, a, b);
      lidStart = null;
      richting = null;
      try { api.applyAnnotationBatch([{ op: 'create', annotation: { ...ann, page: p.page, seed43Element: plaatsing } }]); api.redrawAnnotations?.(); telGebruik(plaatsing); }
      catch (err) { console.warn('[seed43] member not placed:', err); }
      startLus(api);
    }
  };
  const toets = (e) => {
    if (e.key === 'Control' || e.key === 'Shift' || e.key === 'Meta') {
      if (laatste) { laatste.ctrlKey = e.ctrlKey; laatste.shiftKey = e.shiftKey; laatste.metaKey = e.metaKey; }
      // Keys let go (or the other one added): the direction is free again.
      if (e.type === 'keyup' || haaksStap(e) !== richting?.stap) richting = null;
      startLus(api);
      return;
    }
    // Alt while dragging a grip: free of snapping.
    if (e.key === 'Alt' && laatste) {
      laatste.altKey = e.type === 'keydown';
      if (greepSleep) { e.preventDefault(); startLus(api); }
      return;
    }
    if (e.type !== 'keydown') return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName) || t.closest?.('.s43d-lade, .s43l, .s43v'))) return;
    // Tab: the locked direction turns (vertical / horizontal, or 45s).
    if (e.key === 'Tab' && (lidStart || greepSleep) && draaiRichting()) {
      e.preventDefault(); e.stopPropagation();
      startLus(api);
      return;
    }
    // J: where the line sits on a member being placed (centre or an edge).
    if ((e.key === 'j' || e.key === 'J') && !e.ctrlKey && !e.altKey && !e.metaKey && api.getCurrentTool?.() === LID && plaatsing && plaatsing.shape !== 'bracing') {
      const volg = Object.keys(UITLIJNING);
      plaatsing.uitlijn = volg[(volg.indexOf(plaatsing.uitlijn || 'centre') + 1) % volg.length];
      try { localStorage.setItem(UITLIJN_OPSLAG, plaatsing.uitlijn); } catch {}
      api.setToolOverrides({ seed43Element: plaatsing });
      e.preventDefault(); e.stopPropagation();
      startLus(api);
      return;
    }
    // Enter: place another of the selected element (like Create Similar).
    if (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && geselecteerd && !lidStart && !greepSleep
        && !isPlaatsTool(api) && maakZoals(api)) {
      e.preventDefault(); e.stopPropagation();
      return;
    }
    if (e.key === 'Escape') {
      if (greepSleep) { greepSleep = null; e.stopPropagation(); }
      lidStart = null;
      richting = null;
      startLus(api);
    }
  };
  return { beweeg, druk, los, toets };
}

// ── Properties panels ──────────────────────────────────────────────────────

const INVOER = '';

// Header icons in the Properties table.
const ICOON_SECTIE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M5 4h14M5 20h14M12 4v16"/></svg>';
const ICOON_LID = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="9" width="18" height="6" rx="1"/><path d="M3 12h18" opacity=".5"/></svg>';
const ICOON_BOUT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="8" cy="8" r="2.5"/><circle cx="16" cy="8" r="2.5"/><circle cx="8" cy="16" r="2.5"/><circle cx="16" cy="16" r="2.5"/></svg>';
const ICOON_BRACING = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 16h18" stroke-dasharray="3 2"/><path d="M7 9h10"/></svg>';

function getal(waarde, wijzig, stap = 1) {
  const i = document.createElement('input');
  i.type = 'number'; i.step = String(stap); i.value = waarde; i.style.cssText = INVOER;
  i.addEventListener('change', () => wijzig(Number(i.value)));
  return i;
}

/** Any angle: type it, or pick a common one from the list. Space also turns by 90. */
function hoekVeld(waarde, wijzig) {
  const i = document.createElement('input');
  i.type = 'number'; i.step = '1'; i.value = waarde; i.style.cssText = INVOER;
  if (!document.getElementById('seed43-hoeken')) {
    const lijst = document.createElement('datalist');
    lijst.id = 'seed43-hoeken';
    for (const h of [0, 15, 30, 45, 60, 90, 135, 180, 225, 270, 315]) { const o = document.createElement('option'); o.value = h; lijst.appendChild(o); }
    document.body.appendChild(lijst);
  }
  i.setAttribute('list', 'seed43-hoeken');
  i.title = 'Type any angle or pick one; Space turns the selected element by 90 degrees';
  i.addEventListener('change', () => { const v = Number(i.value); if (Number.isFinite(v)) wijzig(((v % 360) + 360) % 360); });
  return i;
}

function keuze(opties, waarde, wijzig) {
  const s = document.createElement('select');
  s.style.cssText = INVOER;
  for (const [v, t] of opties) { const o = document.createElement('option'); o.value = v; o.textContent = t; s.appendChild(o); }
  s.value = String(waarde);
  s.addEventListener('change', () => wijzig(s.value));
  return s;
}

/** A tick box for the Properties form. `waarde` true, false or null (mixed). */
function vink(tekst, waarde, wijzig) {
  const l = document.createElement('label');
  l.style.cssText = 'display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;';
  const c = document.createElement('input');
  c.type = 'checkbox';
  c.checked = waarde === true;
  c.indeterminate = waarde === null;
  c.addEventListener('change', () => wijzig(c.checked));
  l.appendChild(c); l.appendChild(document.createTextNode(tekst));
  return l;
}

/** A small button for the Properties form. */
function knopje(tekst, actie) {
  const b = document.createElement('button');
  b.textContent = tekst;
  b.style.cssText = 'font:inherit;font-size:12px;padding:2px 8px;cursor:pointer;';
  b.addEventListener('click', (e) => { e.preventDefault(); actie(); });
  return b;
}

/** Change the element, keeping its centre where it is. */
function werkBij(ann, update, maat, wijzig) {
  const oud = maat(ann.element);
  const cx = ann.x + oud.w / 2, cy = ann.y + oud.h / 2;
  const element = kopie(ann.element);
  wijzig(element);
  const m = maat(element);
  update('element', element);
  update('x', cx - m.w / 2); update('y', cy - m.h / 2);
  update('width', m.w); update('height', m.h);
}

function schaalVeld(el, ann, update, maat) {
  const huidig = Math.round(PT_PER_PAPER_MM / (ann.element.ptsPerMm || 1));
  const i = getal(huidig, (n) => {
    if (!(n > 0)) return;
    werkBij(ann, update, maat, (e) => { e.ptsPerMm = PT_PER_PAPER_MM / n; e.scaleText = `1:${n}`; });
  });
  veld(el, 'Scale 1:', i);
}

/** A tag box with a ▼ that opens the full list of codes. The text stays as it is
 *  when you click in it, so you can edit it; the list is a button beside it (a
 *  datalist only shows what matches the text, and clearing the box to show the
 *  rest made the current tag impossible to edit). Returns the element to add. */
function codeLijst(tag) {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:relative;width:100%;';
  tag.style.paddingRight = '22px';
  const knop = document.createElement('button');
  knop.type = 'button';
  knop.textContent = '▼';
  knop.title = 'Pick a tag from the list';
  knop.style.cssText = 'position:absolute;right:2px;top:50%;transform:translateY(-50%);border:0;background:transparent;color:inherit;font-size:10px;cursor:pointer;padding:2px 4px;';
  let lijst = null;
  const sluit = () => { lijst?.remove(); lijst = null; document.removeEventListener('mousedown', buiten, true); };
  const buiten = (e) => { if (lijst && !lijst.contains(e.target) && e.target !== knop) sluit(); };
  knop.addEventListener('click', () => {
    if (lijst) { sluit(); return; }
    lijst = document.createElement('div');
    lijst.style.cssText = 'position:absolute;left:0;right:0;top:100%;z-index:10;max-height:220px;overflow-y:auto;background:#2b2b2b;color:#eee;border:1px solid #555;border-radius:4px;box-shadow:0 4px 12px rgba(0,0,0,.4);';
    for (const c of BRACING_CODES) {
      const r = document.createElement('div');
      r.textContent = c;
      r.style.cssText = 'padding:4px 8px;cursor:pointer;font-size:12px;';
      r.addEventListener('mouseenter', () => { r.style.background = '#444'; });
      r.addEventListener('mouseleave', () => { r.style.background = ''; });
      r.addEventListener('click', () => { tag.value = c; tag.dispatchEvent(new Event('change', { bubbles: true })); sluit(); });
      lijst.appendChild(r);
    }
    wrap.appendChild(lijst);
    document.addEventListener('mousedown', buiten, true);
  });
  wrap.append(tag, knop);
  return wrap;
}

/** Turn a pole brace bracket's strap, keeping the bracket still on the sheet. */
function draaiArm(ann, update, hoek) {
  const e = ann.element, k = e.ptsPerMm || 1;
  const oud = sectieVorm(e.shape, e.item), om = sectieMaat(e);
  const element = kopie(e);
  element.item = { ...element.item, turn: hoek };
  const nieuw = sectieVorm(element.shape, element.item), nm = sectieMaat(element);
  const r = ((e.rotation || 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  const dx = ((nieuw.anker?.[0] || 0) - (oud.anker?.[0] || 0)) * k, dy = ((nieuw.anker?.[1] || 0) - (oud.anker?.[1] || 0)) * k;
  const cx = ann.x + om.w / 2 - (dx * c - dy * s), cy = ann.y + om.h / 2 - (dx * s + dy * c);
  update('element', element);
  update('x', cx - nm.w / 2); update('y', cy - nm.h / 2);
  update('width', nm.w); update('height', nm.h);
}

function sectiePaneel() {
  return (ann, update) => {
    if (!ann) return document.createElement('div');   // the host calls this on deselect too
    const e = ann.element;
    const el = formulier();
    if (!e) return el;
    kop(el, e.item.name, `${e.category} section, ${e.scaleText || ''}`, '#1d4ed8', ICOON_SECTIE);
    wisselRijen(el, e, (c, it) => {
      werkBij(ann, update, sectieMaat, (x) => {
        x.item = kopie(it); delete x.enkel;
        if (BEVESTIGINGEN.includes(c.shape)) x.item.view = e.item?.view || 'section';
        x.category = c.name; x.shape = c.shape; x.catId = c.id;
        metAantal(x, e.aantal || 1);
      });
      update('subject', it.name);
    });
    groep(el, 'Display');
    if (!BEVESTIGINGEN.includes(e.shape)) {
      // Section, or the same element as a member in elevation or plan.
      veld(el, 'View', keuze([['section', 'Section (end on)'], ['elevation', 'Elevation (member)'], ['plan', 'Plan (member)']], 'section',
        (v) => { if (v !== 'section') wisselVorm(ann, v); }));
    }
    veld(el, 'Rotation °', hoekVeld(e.rotation || 0, (v) => werkBij(ann, update, sectieMaat, (x) => { x.rotation = v; })));
    schaalVeld(el, ann, update, sectieMaat);
    veld(el, 'Label', keuze([['1', 'Show'], ['0', 'Hide']], e.label === false ? '0' : '1',
      (v) => werkBij(ann, update, sectieMaat, (x) => { x.label = v === '1'; })));
    if (e.labelDx || e.labelDy || e.labelOm) {
      veld(el, 'Label place', knopje('Put label back', () => werkBij(ann, update, sectieMaat, (x) => { delete x.labelDx; delete x.labelDy; delete x.labelOm; })));
    }
    if (AANTAL_VORMEN.includes(e.shape)) {
      veld(el, 'Members', keuze([1, 2, 3, 4, 5, 6].map((n) => [String(n), n === 1 ? 'Single' : `${n} side by side (${n}/)`]), String(e.aantal || 1),
        (v) => ((w) => werkBij(ann, update, sectieMaat, w))((x) => { metAantal(x, Number(v)); })));
    }
    const eigen = document.createElement('input');
    eigen.type = 'text';
    eigen.value = e.labelTekst || '';
    eigen.placeholder = labelNaam({ ...e, labelTekst: '' });
    eigen.title = 'Your own label, e.g. DS for a double stud. Empty: the automatic label.';
    eigen.addEventListener('change', () => ((w) => werkBij(ann, update, sectieMaat, w))((x) => { const v = eigen.value.trim(); if (v) x.labelTekst = v; else delete x.labelTekst; }));
    veld(el, 'Label text', eigen);
    veld(el, 'Mask element', vink('Hide what is behind the section', !!e.maskBody, (c) => werkBij(ann, update, sectieMaat, (x) => { x.maskBody = c; })));
    veld(el, 'Mask tag', vink('White box behind the tag', !!e.maskTag, (c) => werkBij(ann, update, sectieMaat, (x) => { x.maskTag = c; })));

    if (BEVESTIGINGEN.includes(e.shape)) {
      // With a maker's drawing: its own views (Plan, Front, Side, 3D…).
      const cad = cadVan({ ...e.item, drawing: undefined });
      if (cad && e.item.drawing !== 'simple') {
        const nu = cadView(cad, e.item.view)?.id;
        veld(el, 'View', keuze(cad.map((v) => [v.id, v.name]), nu,
          (v) => werkBij(ann, update, sectieMaat, (x) => { x.item = { ...x.item, view: v }; })));
        // A pole brace bracket's strap turns around its pivot bolt.
        const vw = cadView(cad, e.item.view);
        if (vw?.turn) {
          const i = getal(e.item.turn == null ? vw.turn.angle : armHoek(e.item.turn), (n) => { if (Number.isFinite(n)) draaiArm(ann, update, armHoek(n)); });
          i.min = '-90'; i.max = '90';
          i.title = 'Angle of the strap toward the pivot bolt: 0 = east, 90 = north, -90 = south (-90 to 90). Mirrored: as seen mirrored.';
          veld(el, 'Strap angle °', i);
        }
        // A strap (Multi-Brace) is as long as it needs to be.
        if (vw?.stretch) {
          veld(el, 'Length (mm)', getal(Math.round(Number(e.item.lengthMm) || vw.h), (n) => {
            if (n > 20) werkBij(ann, update, sectieMaat, (x) => { x.item = { ...x.item, lengthMm: n }; });
          }));
        }
      } else {
        veld(el, 'View', keuze([['section', 'Section (end on)'], ['elevation', 'Elevation (side on)']], e.item.view === 'elevation' ? 'elevation' : 'section',
          (v) => werkBij(ann, update, sectieMaat, (x) => { x.item = { ...x.item, view: v }; })));
      }
      veld(el, 'Flip', keuze([['0', 'As drawn'], ['1', 'Mirrored']], e.item.mirror ? '1' : '0',
        (v) => werkBij(ann, update, sectieMaat, (x) => { x.item = { ...x.item, mirror: v === '1' }; })));
      if (cad && e.shape !== 'cad') {
        veld(el, 'Drawing', keuze([['maker', "Maker's drawing (MiTek CAD)"], ['simple', 'Simple outline']], e.item.drawing === 'simple' ? 'simple' : 'maker',
          (v) => werkBij(ann, update, sectieMaat, (x) => {
            x.item = { ...x.item }; if (v === 'simple') { x.item.drawing = 'simple'; x.item.view = /side|elevation/.test(x.item.view) ? 'elevation' : 'section'; } else delete x.item.drawing;
          })));
      }
    }
    if (e.shape === 'rect') {
      // Sawn timber: a cross for a member in section, one diagonal for blocking.
      veld(el, 'Look', keuze([['0', 'Timber (cross)'], ['1', 'Blocking (diagonal)']], e.item.blocking ? '1' : '0',
        (v) => werkBij(ann, update, sectieMaat, (x) => { x.item = { ...x.item }; if (v === '1') x.item.blocking = true; else delete x.item.blocking; })));
    }
    sectieGegevens(el, e.shape, e.item);
    el.appendChild((() => { const t = tip('Drag the centre grip to move it; it snaps to other elements and the drawing\'s lines (Alt: free). Space turns it 90°, Enter places another the same.'); t.appendChild(gidsLink('sectie-sel')); return t; })());
    return el;
  };
}

function boutPaneel(api) {
  return (ann, update) => {
    if (!ann) return document.createElement('div');   // the host calls this on deselect too
    const e = ann.element;
    const el = formulier();
    if (!e) return el;
    const g = boutGroep(e);
    kop(el, `${g.rows * g.cols}-${e.bolt?.name || 'bolt'}`, `Bolt group, ${e.scaleText || ''}`, '#0f766e', ICOON_BOUT);
    groep(el, 'Bolt');
    const status = document.createElement('div');
    status.style.cssText = 'margin-top:4px;padding:4px 6px;border-radius:3px;';
    const toonStatus = () => {
      const x = ann.element, h = boutGroep(x);
      if (h.fouten.length) { status.style.background = 'rgba(220,38,38,.12)'; status.textContent = `Check fails: ${h.fouten.join('; ')}`; }
      else if (h.ongecontroleerd) { status.style.background = 'rgba(234,179,8,.15)'; status.textContent = `Not checked: set minEdge and minPitch for ${x.bolt?.name || 'this bolt'} in the Element Library.`; }
      else { status.style.background = 'rgba(22,163,74,.12)'; status.textContent = `OK: edge ≥ ${x.bolt.minEdge}, pitch ≥ ${x.bolt.minPitch}`; }
    };
    const wb = (wijzig) => { werkBij(ann, update, boutMaat, wijzig); toonStatus(); };
    // Bolt choice from the library
    const bouten = document.createElement('select');
    bouten.style.cssText = INVOER;
    veld(el, 'Bolt', bouten);
    laadBibliotheek(api).then((lib) => {
      for (const c of lib.categories.filter((c) => c.kind === 'bolt')) {
        for (const it of c.items) { const o = document.createElement('option'); o.value = `${c.id}|${it.name}`; o.textContent = it.name; bouten.appendChild(o); }
      }
      const huidig = [...bouten.options].find((o) => o.textContent === e.bolt?.name);
      if (huidig) bouten.value = huidig.value;
    });
    bouten.addEventListener('change', async () => {
      const [cid, naam] = bouten.value.split('|');
      const lib = await laadBibliotheek(api);
      const it = categorie(lib, cid)?.items.find((i) => i.name === naam);
      if (it) wb((x) => { x.bolt = kopie(it); });
    });
    // Face (plan) or elevation (side on, through the plies).
    const zij = e.view === 'elevation';
    groep(el, 'View');
    veld(el, 'View', keuze([['face', 'Face (holes)'], ['plan', 'Plan (heads)'], ['elevation', 'Elevation (side on)']], ['elevation', 'plan'].includes(e.view) ? e.view : 'face',
      (v) => { wb((x) => { x.view = v; }); }));
    // Bolt or threaded rod, nuts and washers.
    const o = boutOpties(e);
    groep(el, 'Bolt, nuts and washers');
    veld(el, 'Kind', keuze([['bolt', 'Bolt (hex head)'], ['rod', 'Threaded rod']], o.kind, (v) => wb((x) => { x.kind = v; })));
    veld(el, 'Nuts', keuze(o.kind === 'rod'
      ? [['0', 'None'], ['1', 'One end'], ['2', 'Both ends'], ['1d', 'Double nuts, one end'], ['2d', 'Double nuts, both ends']]
      : [['0', 'None (bolt only)'], ['1', 'Nut'], ['2', 'Double nut']], o.dubbel ? `${o.nuts}d` : String(o.nuts),
      (v) => wb((x) => { x.nuts = v.endsWith('d') ? v : Number(v); })));
    veld(el, 'Ends', keuze([['0', o.kind === 'rod' ? 'As placed' : 'Head on top'], ['1', o.kind === 'rod' ? 'Swapped (other side)' : 'Swapped (nut on top)']],
      o.flip ? '1' : '0', (v) => wb((x) => { x.flip = v === '1'; })));
    veld(el, 'Washers', keuze([['round', 'Round'], ['square', 'Square'], ['none', 'None']], o.washer, (v) => wb((x) => { x.washer = v; })));
    if (o.washer !== 'none') {
      veld(el, 'Washer at', keuze([['nut', 'Nut side only'], ['both', o.kind === 'rod' ? 'Both ends' : 'Under the head too']], o.washerAt,
        (v) => wb((x) => { x.washerAt = v; })));
    }
    if (zij) {
      const z = boutZijaanzicht(e);
      veld(el, 'Grip (mm)', getal(z.grip, (n) => wb((x) => { x.grip = Math.max(1, n); }), 1));
      veld(el, 'Bolts seen', keuze([['gauge', 'Across the gauge (columns)'], ['pitch', 'Along the pitch (rows)']], e.along === 'pitch' ? 'pitch' : 'gauge',
        (v) => wb((x) => { x.along = v; })));
      const lengte = document.createElement('span');
      lengte.textContent = `${z.L} mm (grip + washer + nut + thread)`;
      veld(el, 'Bolt length', lengte);
    }
    groep(el, 'Layout');
    veld(el, 'Rows', getal(g.rows, (n) => wb((x) => { x.rows = Math.max(1, Math.round(n)); })));
    veld(el, 'Columns', getal(g.cols, (n) => wb((x) => { x.cols = Math.max(1, Math.round(n)); })));
    veld(el, 'Pitch, p (mm)', getal(g.pitch, (n) => wb((x) => { x.pitch = n; }), 5));
    veld(el, 'Gauge, g (mm)', getal(g.gauge, (n) => wb((x) => { x.gauge = n; }), 5));
    veld(el, 'Edge across, ex (mm)', getal(g.ex, (n) => wb((x) => { x.edgeX = n; }), 5));
    veld(el, 'Edge along, ey (mm)', getal(g.ey, (n) => wb((x) => { x.edgeY = n; }), 5));
    {
      const cv = maakBoutSchets(e);
      if (cv) { const w = document.createElement('div'); w.className = 's43f-schets'; w.appendChild(cv); el.appendChild(w); }
    }
    groep(el, 'Display');
    veld(el, 'Rotation °', hoekVeld(e.rotation || 0, (v) => wb((x) => { x.rotation = v; })));
    veld(el, 'Plate', keuze([['1', 'Show'], ['0', 'Hide']], e.plate === false ? '0' : '1', (v) => wb((x) => { x.plate = v === '1'; })));
    schaalVeld(el, ann, update, boutMaat);
    veld(el, 'Label', keuze([['1', 'Show'], ['0', 'Hide']], e.label === false ? '0' : '1', (v) => wb((x) => { x.label = v === '1'; })));
    if (e.labelDx || e.labelDy || e.labelOm) {
      veld(el, 'Label place', knopje('Put label back', () => wb((x) => { delete x.labelDx; delete x.labelDy; delete x.labelOm; })));
    }
    const eigenTekst = document.createElement('input');
    eigenTekst.type = 'text';
    eigenTekst.value = e.labelTekst || '';
    eigenTekst.placeholder = boutLabelTekst({ ...e, labelTekst: '' });
    eigenTekst.title = 'Your own label text. Empty: the automatic label.';
    eigenTekst.addEventListener('change', () => wb((x) => { const v = eigenTekst.value.trim(); if (v) x.labelTekst = v; else delete x.labelTekst; }));
    veld(el, 'Label text', eigenTekst);
    veld(el, 'Mask element', vink('Hide what is behind the bolts', !!e.maskBody, (c) => wb((x) => { x.maskBody = c; })));
    veld(el, 'Mask tag', vink('White box behind the tag', !!e.maskTag, (c) => wb((x) => { x.maskTag = c; })));
    toonStatus();
    el.appendChild(status);
    el.appendChild((() => { const t = tip('Drag the centre grip to move the group; it snaps to member ends, edges and corners. Enter places another with the same layout.'); t.appendChild(gidsLink('bout-sel')); return t; })());
    return el;
  };
}

function lidPaneel() {
  return (ann, update) => {
    if (!ann) return document.createElement('div');   // the host calls this on deselect too
    const e = ann.element;
    const el = formulier();
    if (!e) return el;
    const g = lidGeometrie(ann);
    if (e.shape === 'bracing') { bracingPaneel(el, ann, update, e, g); return el; }
    kop(el, e.item.name, `${e.category} member, ${e.view === 'plan' ? 'plan' : 'elevation'}, ${e.scaleText || ''}`, '#1d4ed8', ICOON_LID);
    const zet = (wijzig) => {
      const x = kopie(ann.element); wijzig(x); update('element', x);
      const b = lidBounds(ann); update('x', b.x); update('y', b.y); update('width', b.width); update('height', b.height);
    };
    wisselRijen(el, e, (c, it) => {
      zet((x) => { x.item = kopie(it); delete x.enkel; x.category = c.name; x.shape = c.shape; x.catId = c.id; metAantal(x, e.aantal || 1); });
      update('subject', it.name);
    });
    groep(el, 'Member');
    veld(el, 'View', keuze([['elevation', 'Elevation'], ['plan', 'Plan'], ['section', 'Section (end on)']], e.view || 'elevation',
      (v) => { if (v === 'section') wisselVorm(ann, 'section'); else zet((x) => { x.view = v; }); }));
    const lengte = document.createElement('span');
    lengte.textContent = `${Math.round(g.L / g.k)} mm`;
    veld(el, 'Length', lengte);
    veld(el, 'Line at', keuze(Object.entries(UITLIJNING), e.uitlijn || 'centre', (v) => zet((x) => { if (v === 'centre') delete x.uitlijn; else x.uitlijn = v; })));
    veld(el, 'Label', keuze([['1', 'Name and length'], ['n', 'Name only'], ['0', 'Hide']], e.label === false ? '0' : e.showLength === false ? 'n' : '1',
      (v) => zet((x) => { x.label = v !== '0'; x.showLength = v === '1'; })));
    if (e.labelDx || e.labelDy || e.labelOm) {
      veld(el, 'Label place', knopje('Put label back', () => zet((x) => { delete x.labelDx; delete x.labelDy; delete x.labelOm; })));
    }
    if (AANTAL_VORMEN.includes(e.shape)) {
      veld(el, 'Members', keuze([1, 2, 3, 4, 5, 6].map((n) => [String(n), n === 1 ? 'Single' : `${n} side by side (${n}/)`]), String(e.aantal || 1),
        (v) => zet((x) => { metAantal(x, Number(v)); })));
    }
    const eigen = document.createElement('input');
    eigen.type = 'text';
    eigen.value = e.labelTekst || '';
    eigen.placeholder = labelNaam({ ...e, labelTekst: '' });
    eigen.title = 'Your own label, e.g. DS for a double stud. Empty: the automatic label.';
    eigen.addEventListener('change', () => zet((x) => { const v = eigen.value.trim(); if (v) x.labelTekst = v; else delete x.labelTekst; }));
    veld(el, 'Label text', eigen);
    veld(el, 'Mask element', vink('Hide what is behind the member', !!e.maskBody, (c) => zet((x) => { x.maskBody = c; })));
    veld(el, 'Mask tag', vink('White box behind the tag', !!e.maskTag, (c) => zet((x) => { x.maskTag = c; })));

    const huidig = Math.round(PT_PER_PAPER_MM / (e.ptsPerMm || 1));
    veld(el, 'Scale 1:', getal(huidig, (n) => { if (n > 0) zet((x) => { x.ptsPerMm = PT_PER_PAPER_MM / n; x.scaleText = `1:${n}`; }); }));
    sectieGegevens(el, e.shape, e.item);
    el.appendChild((() => { const t = tip('Drag end A or B to stretch it (Shift keeps it square, Tab turns the direction), the midpoint to move it; grips snap to ends, edges and corners. J: line on the centre or an edge. Space turns it 90°, Enter places another the same.'); t.appendChild(gidsLink('lid-sel')); return t; })());
    return el;
  };
}

// ── Bracing legend tag ──────────────────────────────────────────────────

let laatsteBracing = { ...BRACING_STANDAARD };

function bracingPaneel(el, ann, update, e, g) {
  const it = { ...BRACING_STANDAARD, ...e.item };
  el.style.borderTopColor = '#2563eb';
  kop(el, `${it.tag || 'Bracing'} (${bracingLengte(g.L / g.k, it.round05).tekst})`, `Bracing line, ${e.scaleText || ''}`, '#2563eb', ICOON_BRACING);
  groep(el, 'Identity');
  const zet = (wijzig) => {
    const x = kopie(ann.element);
    x.item = { ...BRACING_STANDAARD, ...x.item };
    wijzig(x.item);
    x.item.name = x.item.tag || 'Bracing';
    laatsteBracing = { ...x.item };
    update('element', x);
    const b = lidBounds({ ...ann, element: x }); update('x', b.x); update('y', b.y); update('width', b.width); update('height', b.height);
  };
  const tag = document.createElement('input');
  tag.value = it.tag || '';
  tag.style.cssText = 'width:100%;box-sizing:border-box;';
  const tagKist = codeLijst(tag);
  tag.addEventListener('change', () => zet((x) => { x.tag = tag.value.trim(); }));
  tag.title = 'The tag text. A | starts a new line.';
  veld(el, 'Tag', tagKist);
  const lengte = document.createElement('span');
  lengte.textContent = `${Math.round(g.L / g.k)} mm, shown as ${bracingLengte(g.L / g.k, it.round05).tekst}`;
  veld(el, 'Length', lengte);
  groep(el, 'Tag');
  veld(el, 'Round down to', keuze([['0', '0.01 m'], ['1', '0.05 m']], it.round05 ? '1' : '0', (v) => zet((x) => { x.round05 = v === '1'; })));
  veld(el, 'Layout', keuze([['0', `${it.tag || 'TAG'} (2.81m)`], ['1', 'Tag above length'], ['2', 'Tag only (no length)'], ['4', 'Length only (no tag)'], ['3', 'Off (no tag, no length)']], it.noText ? '3' : it.dimOnly ? '4' : it.tagOnly ? '2' : it.above ? '1' : '0',
    (v) => zet((x) => { x.noText = v === '3'; x.dimOnly = v === '4'; x.tagOnly = v === '2'; x.above = v === '1'; })));
  veld(el, 'Tag turned', keuze([['0', 'Normal'], ['1', 'Turned 180°']], it.turn ? '1' : '0', (v) => zet((x) => { x.turn = v === '1'; })));
  const omslag = getal(it.wrap || 0, (n) => zet((x) => { x.wrap = Math.max(0, Math.round(n)); }), 1);
  omslag.title = 'Wrap the tag onto a new line after this many characters (0 = no wrapping). A | in the tag always starts a new line.';
  veld(el, 'Wrap after (characters)', omslag);
  veld(el, 'Side', keuze([['0', 'Normal'], ['1', 'Flipped']], it.flip ? '1' : '0', (v) => zet((x) => { x.flip = v === '1'; })));
  veld(el, 'Both sides', keuze([['0', 'No'], ['1', 'Yes (line each side)']], it.both ? '1' : '0', (v) => zet((x) => { x.both = v === '1'; })));
  groep(el, 'Line');
  const kleurInv = document.createElement('input');
  kleurInv.type = 'color';
  kleurInv.value = /^#[0-9a-f]{6}$/i.test(it.colour || '') ? it.colour : '#2563eb';
  kleurInv.style.cssText = 'width:48px;height:22px;padding:0;border:none;background:none;cursor:pointer;';
  kleurInv.addEventListener('change', () => zet((x) => { x.colour = kleurInv.value; }));
  const standaard = knopje('Standard', () => zet((x) => { x.colour = ''; }));
  standaard.title = 'Back to the standard blue'; standaard.style.marginLeft = '6px';
  const kleurRij = document.createElement('span');
  kleurRij.style.cssText = 'display:inline-flex;align-items:center;';
  kleurRij.append(kleurInv, standaard);
  veld(el, 'Colour', kleurRij);
  veld(el, 'Pattern', keuze(BRACING_PATRONEN, it.pattern || '', (v) => zet((x) => { x.pattern = v; })));
  const dikte = getal(it.weight || 0, (n) => zet((x) => { x.weight = Math.max(0, Math.min(20, n)); }), 0.25);
  dikte.title = 'Line width in points. 0 = the standard thin line. Try 2 to 4 for a wide bracing line.';
  veld(el, 'Line width (pt, 0 = standard)', dikte);
  veld(el, 'Tag colour', keuze([['0', 'Black'], ['1', 'Same as line']], it.tagColour ? '1' : '0', (v) => zet((x) => { x.tagColour = v === '1'; })));
  veld(el, 'Mask text', keuze([['0', 'No'], ['1', 'Yes (white box behind the tag)']], it.mask ? '1' : '0', (v) => zet((x) => { x.mask = v === '1'; })));
  groep(el, 'Placement');
  veld(el, 'Wall offset (paper mm)', getal(it.wallOffset, (n) => zet((x) => { x.wallOffset = n; }), 0.5));
  veld(el, 'Tag offset (paper mm)', getal(it.tagOffset, (n) => zet((x) => { x.tagOffset = n; }), 0.5));
  const huidig = Math.round(PT_PER_PAPER_MM / (e.ptsPerMm || 1));
  groep(el, 'Scale');
  veld(el, 'Scale 1:', getal(huidig, (n) => { if (n > 0) { const x = kopie(ann.element); x.ptsPerMm = PT_PER_PAPER_MM / n; x.scaleText = `1:${n}`; update('element', x); } }));
  el.appendChild((() => { const t = tip('Drag end A or B to change the braced length (Shift keeps it square, Tab turns it); drag the round grip by the tag to slide it along the line; Space flips it to the other side. New bracing lines take the last tag and settings; Enter places another.'); t.appendChild(gidsLink('bracing-sel')); return t; })());
}

/** Arm the bracing line tool: click A, then B along the braced wall. */
export function plaatsBracing(api) {
  const item = { ...laatsteBracing, name: laatsteBracing.tag || 'Bracing' };
  plaatsing = { category: 'Bracing', shape: 'bracing', item, view: 'elevation', rotation: 0, greep: 'A' };
  lidStart = null;
  api.setTool(LID);
  api.setToolOverrides({ seed43Element: plaatsing });
  startLus(api);
  toonGids('bracing', { nogBezig: () => api.getCurrentTool?.() === LID });
}

// ── Space bar: turn the selected element (or the one being placed) ────────

/** The selected Seed43 elements: one or several, never locked ones. */
export function gekozenElementen(api, enkel) {
  let sel = null;
  try { sel = api.getSelectedAnnotations?.(); } catch {}
  const ids = new Set(Array.isArray(sel) && sel.length ? sel.map((a) => a.id) : enkel ? [enkel] : []);
  return ids.size ? api.getAnnotations().filter((a) => ids.has(a.id) && ONZE.includes(a.type) && a.element && !a.locked) : [];
}

/** Turn all of them in one undo step, each about its own middle. */
function draaiGeselecteerd(api, stap) {
  const ops = gekozenElementen(api, geselecteerd).map((ann) => ({ op: 'update', id: ann.id, changes: draaiWijziging(ann, stap) }));
  if (!ops.length) return false;
  api.applyAnnotationBatch(ops);
  api.redrawAnnotations?.();
  return true;
}

/** What turning one element by `stap` degrees changes. */
export function draaiWijziging(ann, stap) {
  const changes = {};
  // A bracing line flips to the other side instead of turning.
  if (ann.type === LID && ann.element.shape === 'bracing') {
    const element = kopie(ann.element);
    element.item = { ...element.item, flip: !element.item?.flip };
    return { element };
  }
  if (ann.type === LID) {
    const mx = (ann.startX + ann.endX) / 2, my = (ann.startY + ann.endY) / 2;
    const r = (stap * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
    const om = (x, y) => [mx + (x - mx) * c - (y - my) * s, my + (x - mx) * s + (y - my) * c];
    [changes.startX, changes.startY] = om(ann.startX, ann.startY);
    [changes.endX, changes.endY] = om(ann.endX, ann.endY);
    const b = lidBounds({ ...ann, ...changes });
    Object.assign(changes, { x: b.x, y: b.y, width: b.width, height: b.height });
  } else {
    const maat = ann.type === SECTIE ? sectieMaat : boutMaat;
    const oud = maat(ann.element);
    const cx = ann.x + oud.w / 2, cy = ann.y + oud.h / 2;
    const element = kopie(ann.element);
    element.rotation = ((((element.rotation || 0) + stap) % 360) + 360) % 360;
    const m = maat(element);
    Object.assign(changes, { element, x: cx - m.w / 2, y: cy - m.h / 2, width: m.w, height: m.h });
  }
  return changes;
}

/** F: mirror a fixing (the one being placed, or the selected one). */
function spiegelFixing(api) {
  if (api.getCurrentTool?.() === SECTIE && plaatsing && BEVESTIGINGEN.includes(plaatsing.shape)) {
    plaatsing.item = { ...plaatsing.item, mirror: !plaatsing.item.mirror };
    api.setToolOverrides({ seed43Element: plaatsing });
    startLus(api);
    return true;
  }
  const ann = geselecteerd && api.getAnnotations().find((a) => a.id === geselecteerd);
  if (ann?.type !== SECTIE || !BEVESTIGINGEN.includes(ann.element?.shape)) return false;
  const oud = sectieMaat(ann.element);
  const element = kopie(ann.element);
  element.item = { ...element.item, mirror: !element.item.mirror };
  const m = sectieMaat(element);
  const cx = ann.x + oud.w / 2, cy = ann.y + oud.h / 2;
  api.applyAnnotationBatch([{ op: 'update', id: ann.id, changes: { element, x: cx - m.w / 2, y: cy - m.h / 2, width: m.w, height: m.h } }]);
  api.redrawAnnotations?.();
  return true;
}

function spatieToets(api) {
  return (e) => {
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName))) return;
    if (e.code === 'KeyF' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
      if (spiegelFixing(api)) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    if (e.code !== 'Space' || e.ctrlKey || e.altKey || e.metaKey) return;
    const stap = e.shiftKey ? -90 : 90;
    // Placing a bracing line: Space flips the line and tag to the other side
    // (and new bracing lines keep that side).
    if (api.getCurrentTool?.() === LID && plaatsing?.shape === 'bracing') {
      plaatsing.item = { ...plaatsing.item, flip: !plaatsing.item.flip };
      laatsteBracing = { ...laatsteBracing, flip: plaatsing.item.flip };
      api.setToolOverrides({ seed43Element: plaatsing });
      e.preventDefault(); e.stopPropagation();
      startLus(api);
      return;
    }
    // Placing: turn the element that is about to be placed.
    if ([SECTIE, BOUTEN].includes(api.getCurrentTool?.())) {
      if (plaatsing) {
        plaatsing.rotation = ((((plaatsing.rotation || 0) + stap) % 360) + 360) % 360;
        api.setToolOverrides({ seed43Element: plaatsing });
        e.preventDefault(); e.stopPropagation();
        startLus(api);
      }
      return;
    }
    if (api.getCurrentTool?.() === 'select' && draaiGeselecteerd(api, stap)) { e.preventDefault(); e.stopPropagation(); }
  };
}

let toets = null;
let apiRef = null;   // for forms that change an element's kind

/**
 * Swap a section for a member in elevation or plan, or a member for a
 * section. The app cannot change an annotation's type, so the old one is
 * deleted and the new one created in one batch (one undo step). Same element
 * and scale: a section becomes a 1 m member through its centre, a member a
 * section at its midpoint.
 */
function wisselVorm(ann, naar) {
  const api = apiRef;
  const e = ann?.element;
  if (!api || !e) return;
  const basis = { category: e.category, shape: e.shape, item: kopie(e.item), ptsPerMm: e.ptsPerMm, scaleText: e.scaleText,
    ...extraVan(e), label: e.label !== false };
  let nieuw;
  if (ann.type === SECTIE && (naar === 'elevation' || naar === 'plan')) {
    const cx = ann.x + (ann.width || 0) / 2, cy = ann.y + (ann.height || 0) / 2;
    const half = 500 * (e.ptsPerMm || 1);
    const lid = { type: LID, startX: cx - half, startY: cy, endX: cx + half, endY: cy, element: { ...basis, view: naar }, ...metNotitie(e.item?.name) };
    const bb = lidBounds(lid);
    nieuw = { ...lid, x: bb.x, y: bb.y, width: bb.width, height: bb.height };
  } else if (ann.type === LID && naar === 'section') {
    const mx = (ann.startX + ann.endX) / 2, my = (ann.startY + ann.endY) / 2;
    const element = { ...basis, rotation: 0 };
    const m = sectieMaat(element);
    nieuw = { type: SECTIE, x: mx - m.w / 2, y: my - m.h / 2, width: m.w, height: m.h, element, ...metNotitie(e.item?.name) };
  } else return;
  try {
    const uit = api.applyAnnotationBatch([{ op: 'delete', id: ann.id }, { op: 'create', annotation: { ...nieuw, page: ann.page } }]);
    api.redrawAnnotations?.();
    const id = uit?.createdIds?.[0];
    if (id) { try { api.selectAnnotations?.({ ids: [id] }); } catch {} }
  } catch (err) { console.warn('[seed43] change view:', err); }
}
let pointer = null;

export function startElementen(api) {
  apiRef = api;
  // Load the library now, so Change element can list it straight away.
  laadBibliotheek(api).catch(() => {});
  // Maker's drawings for fixings; redraw what is on the page once they are in.
  laadCad(api, () => { try { api.redrawAnnotations?.(); } catch {} });
  registreerCatalogus(api);
  registreerVeel(api);
  // Saved as PDF lines, not a picture per element (lijnen-opslaan.js).
  const metLijnen = (t) => ({ ...t, serializeToPdf: maakLijnenOpslag(t, { kanTeruggeven: () => api.features?.serializeToPdfAnnotation === true }) });
  api.registerAnnotationType(SECTIE, metLijnen(plaatsingsType(api, SECTIE)));
  api.registerAnnotationType(BOUTEN, metLijnen(plaatsingsType(api, BOUTEN)));
  api.registerAnnotationType(LID, metLijnen(lidType(api)));
  // The forms go to the Seed43 Properties window (eigenschappen.js).
  registreerEigenschappen(api, SECTIE, sectiePaneel());
  registreerEigenschappen(api, BOUTEN, boutPaneel(api));
  registreerEigenschappen(api, LID, lidPaneel());
  registreerMeervoud(api, ONZE, meervoudPaneel);
  // Selected while Seed43 Properties is closed or off: say it has properties.
  // Only for library elements: a sheet or stamp is a Seed43 item too, and
  // fell through to the member guide, which then shut as nothing was selected.
  bijGeslotenEigenschappen((ann, open) => {
    if (!ONZE.includes(ann?.type)) return;
    const naam = ann.element ? (ann.element.shape === 'bracing' ? 'This bracing line' : labelNaam(ann.element) || ann.element.bolt?.name || 'This element') : 'This element';
    toonEigenschappenHint({ naam, open, nogBezig: () => nogGeselecteerd(api, ann.id) });
  });
  // The editing guide for the selected kind, when its properties are on show.
  bijEigenschappen((ann) => {
    if (!ONZE.includes(ann?.type)) return;
    const soort = ann.type === BOUTEN ? 'bout-sel' : ann.type === SECTIE ? 'sectie-sel'
      : ann.element?.shape === 'bracing' ? 'bracing-sel' : 'lid-sel';
    toonGids(soort, { nogBezig: () => nogGeselecteerd(api, ann.id) });
  });
  for (const type of ONZE) api.registerSelectionListener(type, (ann) => { geselecteerd = ann?.id || null; startLus(api); });
  stopElementen();
  startOverlay(api);
  toets = spatieToets(api);
  window.addEventListener('keydown', toets, true);
  pointer = luisteraars(api);
  window.addEventListener('pointermove', pointer.beweeg, true);
  window.addEventListener('pointerdown', pointer.druk, true);
  window.addEventListener('pointerup', pointer.los, true);
  window.addEventListener('keydown', pointer.toets, true);
  window.addEventListener('keyup', pointer.toets, true);
}

export function stopElementen() {
  if (toets) window.removeEventListener('keydown', toets, true);
  toets = null;
  if (pointer) {
    window.removeEventListener('pointermove', pointer.beweeg, true);
    window.removeEventListener('pointerdown', pointer.druk, true);
    window.removeEventListener('pointerup', pointer.los, true);
    window.removeEventListener('keydown', pointer.toets, true);
    window.removeEventListener('keyup', pointer.toets, true);
  }
  pointer = null;
  lusAan = false;
  lidStart = null; greepSleep = null;
  stopOverlay();
}

/** Place-by grips for a member: A (click A then B), the midpoint (click the
 *  middle, then an end) or B (click B then A). */
export const PLAATS_GREPEN = [['A', 'End A'], ['mid', 'Midpoint'], ['B', 'End B']];

/** Arm the placing tool for a library item: view 'section' (click), or
 *  'elevation' / 'plan' (click point A, then point B). Bolts: click.
 *  greep: the grip a member is placed by ('A', 'mid' or 'B'). */
// How often each element is placed: { 'catId|name': { n, laatst } }. The
// Elements tab lists the 20 most used when its search is empty.
const GEBRUIK = 'seed43.library.gebruik';
export function leesGebruik() {
  try { const v = JSON.parse(localStorage.getItem(GEBRUIK) || 'null'); if (v && typeof v === 'object') return v; } catch {}
  return {};
}
function telGebruik(keuze) {
  if (!keuze?.catId || !keuze.item?.name) return;
  const g = leesGebruik();
  const k = `${keuze.catId}|${keuze.item.name}`;
  g[k] = { n: (g[k]?.n || 0) + 1, laatst: Date.now() };
  // Keep it small: the 200 most used.
  const sleutels = Object.keys(g);
  if (sleutels.length > 200) {
    sleutels.sort((a, b) => (g[b].n - g[a].n) || (g[b].laatst - g[a].laatst)).slice(200).forEach((s) => delete g[s]);
  }
  try { localStorage.setItem(GEBRUIK, JSON.stringify(g)); } catch {}
}

const UITLIJN_OPSLAG = 'seed43.uitlijn';
function leesUitlijn() {
  try { const v = localStorage.getItem(UITLIJN_OPSLAG); return UITLIJNING[v] ? v : 'centre'; } catch { return 'centre'; }
}

/**
 * Enter on a selected Seed43 element: start placing another one like it, the
 * same element, view, pieces, label and line position (Create Similar).
 */
function maakZoals(api) {
  const ann = api.getAnnotations?.().find((a) => a.id === geselecteerd && ONZE.includes(a.type));
  const e = ann?.element;
  if (!e) return false;
  if (ann.type === LID && e.shape === 'bracing') {
    laatsteBracing = { ...BRACING_STANDAARD, ...(e.item || {}) };
    plaatsBracing(api);
    return true;
  }
  if (ann.type === BOUTEN) {
    plaatsing = { category: 'Bolts', shape: 'bolt', item: kopie(e.bolt), view: e.view, rotation: e.rotation || 0, greep: 'A', sjabloon: kopie(e) };
  } else {
    plaatsing = {
      category: e.category, shape: e.shape, item: kopie(e.item), view: ann.type === SECTIE ? 'section' : (e.view || 'elevation'),
      rotation: ann.type === SECTIE ? (e.rotation || 0) : 0, greep: 'A', uitlijn: e.uitlijn || leesUitlijn(), ...extraVan(e),
    };
  }
  lidStart = null;
  richting = null;
  api.setTool(ann.type);
  api.setToolOverrides({ seed43Element: plaatsing });
  startLus(api);
  return true;
}

export function plaats(api, cat, it, view = 'section', greep = 'A') {
  // Fixings are placed by a click in either view; the view sets their look.
  const fixing = BEVESTIGINGEN.includes(cat.shape);
  const soort = cat.kind === 'bolt' ? BOUTEN : (view === 'section' || fixing) ? SECTIE : LID;
  const item = kopie(it);
  if (fixing) item.view = ['section', 'elevation', 'plan'].includes(view) ? view : 'section';
  plaatsing = { category: cat.name, catId: cat.id, shape: cat.shape, item, view: fixing ? 'section' : view, rotation: 0, greep: ['A', 'mid', 'B'].includes(greep) ? greep : 'A',
    uitlijn: leesUitlijn() };
  richting = null;
  lidStart = null;
  api.setTool(soort);
  api.setToolOverrides({ seed43Element: plaatsing });
  startLus(api);
  toonGids(soort === LID ? 'lid' : soort === BOUTEN ? 'bout' : 'sectie', { nogBezig: () => ONZE.includes(api.getCurrentTool?.()) });
}

// ── Several Seed43 items selected: one shared form ─────────────────────────

/** The new element and bounds of `ann` after `wijzig(element)`, in place. */
function herzien(ann, wijzig) {
  const element = kopie(ann.element);
  wijzig(element, ann);
  if (ann.type === LID) {
    const b = lidBounds({ ...ann, element });
    // The app refuses a batch with any non-finite number, so a bad size is left out.
    if (![b.x, b.y, b.width, b.height].every(Number.isFinite)) return { element };
    return { element, x: b.x, y: b.y, width: b.width, height: b.height };
  }
  const maat = ann.type === SECTIE ? sectieMaat : boutMaat;
  const oud = maat(ann.element);
  const cx = ann.x + oud.w / 2, cy = ann.y + oud.h / 2;
  const m = maat(element);
  return { element, x: cx - m.w / 2, y: cy - m.h / 2, width: m.w, height: m.h };
}

/** A list with 'Mixed' first when the items differ. */
function gedeeld(waarden, opties, wijzig) {
  const een = waarden.every((v) => v === waarden[0]);
  const lijst = een ? opties : [['', 'Mixed'], ...opties];
  return keuze(lijst, een ? waarden[0] : '', (v) => { if (v !== '') wijzig(v); });
}

function meervoudPaneel(api, anns, opnieuw) {
  const el = formulier();
  const telSoort = (t) => anns.filter((a) => a.type === t).length;
  const delen = [[SECTIE, 'section'], [LID, 'member'], [BOUTEN, 'bolt group']]
    .map(([t, n]) => [telSoort(t), n]).filter(([n]) => n).map(([n, w]) => `${n} ${w}${n > 1 ? 's' : ''}`);
  kop(el, `${anns.length} elements`, `${delen.join(', ')}. Changes apply to all of them.`, '#1d4ed8',
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1" opacity=".5"/></svg>');
  const pas = (wijzig) => {
    // Work from the elements as they are right now, not from the snapshot the
    // form was built with, so a text change followed by a colour change adds up.
    const ids = anns.map((a) => a.id);
    const vers = new Map((api.getAnnotations?.() || []).filter((a) => ids.includes(a.id)).map((a) => [a.id, a]));
    const ops = anns.map((a) => ({ op: 'update', id: a.id, changes: herzien(vers.get(a.id) || a, wijzig) }));
    let mislukt = 0, laatsteFout = '';
    try {
      const uit = api.applyAnnotationBatch(ops);
      // Waiting for a reloaded page: finish the redraw and the form once it is through.
      if (uit && typeof uit.then === 'function') uit.then(() => { try { api.redrawAnnotations?.(); } catch {} opnieuw(); }).catch((e) => console.warn('[seed43] several:', e));
    } catch (err) {
      // One bad annotation must not stop the others: apply them one by one.
      console.warn('[seed43] several (batch failed, going one by one):', err);
      for (const op of ops) { try { api.applyAnnotationBatch([op]); } catch (e2) { mislukt++; laatsteFout = String(e2?.message || e2); console.warn('[seed43] several:', op.id, e2); } }
    }
    try { api.redrawAnnotations?.(); } catch {}
    if (mislukt) console.warn(`[seed43] ${mislukt} of ${ops.length} elements could not be changed`);
    opnieuw();
    if (mislukt) setTimeout(() => {
      const f = document.querySelector('.s43d-lade .s43d-lijf, .s43d-lade');
      if (!f) return;
      const n = document.createElement('div');
      n.style.cssText = 'background:#fee2e2;color:#991b1b;padding:6px 10px;font-size:12px;';
      n.textContent = `${mislukt} of ${ops.length} elements could not be changed${laatsteFout ? `: ${laatsteFout}` : ''}. Select one at a time.`;
      f.prepend(n);
    }, 50);
  };

  groep(el, 'Shared');
  // Scale: typed in, applied to all.
  const schalen = anns.map((a) => Math.round(PT_PER_PAPER_MM / (a.element.ptsPerMm || 1)));
  const schaal = document.createElement('input');
  schaal.type = 'number'; schaal.step = '1';
  if (schalen.every((v) => v === schalen[0])) schaal.value = schalen[0]; else schaal.placeholder = 'Mixed';
  schaal.addEventListener('change', () => {
    const n = Number(schaal.value);
    if (n > 0) pas((x) => { x.ptsPerMm = PT_PER_PAPER_MM / n; x.scaleText = `1:${n}`; });
  });
  veld(el, 'Scale 1:', schaal);
  if (!anns.every((a) => a.element.shape === 'bracing')) {
  veld(el, 'Label', gedeeld(anns.map((a) => (a.element.label === false ? '0' : '1')), [['1', 'Show'], ['0', 'Hide']],
    (v) => pas((x) => { x.label = v === '1'; })));
  }

  // Bracing lines: their tag settings, for all selected bracing lines at once.
  const brLijnen = anns.filter((a) => a.type === LID && a.element.shape === 'bracing');
  if (brLijnen.length) {
    const itemsBr = brLijnen.map((a) => ({ ...BRACING_STANDAARD, ...(a.element.item || {}) }));
    // Only the bracing lines change; anything else selected is left alone.
    const brPas = (wijzig) => pas((x) => {
      if (x.shape !== 'bracing') return;
      x.item = { ...BRACING_STANDAARD, ...x.item };
      wijzig(x.item);
      x.item.name = x.item.tag || 'Bracing';
      laatsteBracing = { ...x.item };
    });
    const gelijk = (f) => itemsBr.every((i) => f(i) === f(itemsBr[0]));
    groep(el, `Bracing (${brLijnen.length})`);
    const tag = document.createElement('input');
    tag.style.cssText = 'width:100%;box-sizing:border-box;';
    const tagKist = codeLijst(tag);
    if (gelijk((i) => i.tag || '')) tag.value = itemsBr[0].tag || ''; else tag.placeholder = 'Mixed';
    tag.addEventListener('change', () => { const v = tag.value.trim(); if (v) brPas((i) => { i.tag = v; }); });
    veld(el, 'Tag', tagKist);
    const ja = (f) => (f ? '1' : '0');
    veld(el, 'Round down to', gedeeld(itemsBr.map((i) => ja(i.round05)), [['0', '0.01 m'], ['1', '0.05 m']], (v) => brPas((i) => { i.round05 = v === '1'; })));
    veld(el, 'Layout', gedeeld(itemsBr.map((i) => (i.noText ? '3' : i.dimOnly ? '4' : i.tagOnly ? '2' : i.above ? '1' : '0')), [['0', 'TAG (2.81m)'], ['1', 'Tag above length'], ['2', 'Tag only (no length)'], ['4', 'Length only (no tag)'], ['3', 'Off (no tag, no length)']],
      (v) => brPas((i) => { i.noText = v === '3'; i.dimOnly = v === '4'; i.tagOnly = v === '2'; i.above = v === '1'; })));
    veld(el, 'Tag turned', gedeeld(itemsBr.map((i) => ja(i.turn)), [['0', 'Normal'], ['1', 'Turned 180°']], (v) => brPas((i) => { i.turn = v === '1'; })));
    veld(el, 'Side', gedeeld(itemsBr.map((i) => ja(i.flip)), [['0', 'Normal'], ['1', 'Flipped']], (v) => brPas((i) => { i.flip = v === '1'; })));
    veld(el, 'Both sides', gedeeld(itemsBr.map((i) => ja(i.both)), [['0', 'No'], ['1', 'Yes (line each side)']], (v) => brPas((i) => { i.both = v === '1'; })));
    const kl = itemsBr.map((i) => (/^#[0-9a-f]{6}$/i.test(i.colour || '') ? i.colour : ''));
    const kleurInv = document.createElement('input');
    kleurInv.type = 'color';
    kleurInv.value = kl.every((v) => v === kl[0]) && kl[0] ? kl[0] : '#2563eb';
    kleurInv.style.cssText = 'width:48px;height:22px;padding:0;border:none;background:none;cursor:pointer;';
    kleurInv.addEventListener('change', () => brPas((i) => { i.colour = kleurInv.value; }));
    const standaard = knopje('Standard', () => brPas((i) => { i.colour = ''; }));
    standaard.title = 'Back to the standard blue'; standaard.style.marginLeft = '6px';
    const kleurRij = document.createElement('span');
    kleurRij.style.cssText = 'display:inline-flex;align-items:center;';
    kleurRij.append(kleurInv, standaard);
    veld(el, 'Colour', kleurRij);
    veld(el, 'Pattern', gedeeld(itemsBr.map((i) => i.pattern || ''), BRACING_PATRONEN, (v) => brPas((i) => { i.pattern = v; })));
    veld(el, 'Tag colour', gedeeld(itemsBr.map((i) => ja(i.tagColour)), [['0', 'Black'], ['1', 'Same as line']], (v) => brPas((i) => { i.tagColour = v === '1'; })));
    veld(el, 'Mask text', gedeeld(itemsBr.map((i) => ja(i.mask)), [['0', 'No'], ['1', 'Yes (white box behind the tag)']], (v) => brPas((i) => { i.mask = v === '1'; })));
    const getalGedeeld = (sleutel, stap, wijzig) => {
      const w = itemsBr.map((i) => i[sleutel] ?? 0);
      const inp = getal(w.every((v) => v === w[0]) ? w[0] : '', wijzig, stap);
      if (!w.every((v) => v === w[0])) inp.placeholder = 'Mixed';
      return inp;
    };
    veld(el, 'Line width (pt, 0 = standard)', getalGedeeld('weight', 0.25, (n) => brPas((i) => { i.weight = Math.max(0, Math.min(20, n)); })));
    veld(el, 'Wrap after (characters)', getalGedeeld('wrap', 1, (n) => brPas((i) => { i.wrap = Math.max(0, Math.round(n)); })));
    veld(el, 'Wall offset (paper mm)', getalGedeeld('wallOffset', 0.5, (n) => brPas((i) => { i.wallOffset = n; })));
    veld(el, 'Tag offset (paper mm)', getalGedeeld('tagOffset', 0.5, (n) => brPas((i) => { i.tagOffset = n; })));
  }

  const vlak = anns.every((a) => a.type === SECTIE || a.type === BOUTEN);
  if (vlak) {
    const draai = anns.map((a) => a.element.rotation || 0);
    const hoek = hoekVeld(draai.every((v) => v === draai[0]) ? draai[0] : '', (v) => pas((x) => { x.rotation = v; }));
    if (!draai.every((v) => v === draai[0])) hoek.placeholder = 'Mixed';
    veld(el, 'Rotation °', hoek);
  }
  const leden = anns.every((a) => a.type === LID && a.element.shape !== 'bracing');
  if (leden) {
    groep(el, 'Members');
    veld(el, 'View', gedeeld(anns.map((a) => a.element.view || 'elevation'), [['elevation', 'Elevation'], ['plan', 'Plan']],
      (v) => pas((x) => { x.view = v; })));
    veld(el, 'Line at', gedeeld(anns.map((a) => a.element.uitlijn || 'centre'), Object.entries(UITLIJNING),
      (v) => pas((x) => { if (v === 'centre') delete x.uitlijn; else x.uitlijn = v; })));
  }
  if (anns.every((a) => a.type !== BOUTEN && AANTAL_VORMEN.includes(a.element.shape))) {
    groep(el, 'Timber');
    veld(el, 'Members', gedeeld(anns.map((a) => String(a.element.aantal || 1)),
      [1, 2, 3, 4, 5, 6].map((n) => [String(n), n === 1 ? 'Single' : `${n} side by side (${n}/)`]),
      (v) => pas((x) => { metAantal(x, Number(v)); })));
  }
  if (anns.every((a) => a.element.shape !== 'bracing')) {
    const teksten = anns.map((a) => a.element.labelTekst || '');
    const eigen = document.createElement('input');
    eigen.type = 'text';
    if (teksten.every((v) => v === teksten[0])) eigen.value = teksten[0]; else eigen.placeholder = 'Mixed';
    eigen.title = 'Your own label for all of them, e.g. DS. Empty: the automatic labels.';
    eigen.addEventListener('change', () => { const v = eigen.value.trim(); pas((x) => { if (v) x.labelTekst = v; else delete x.labelTekst; }); });
    veld(el, 'Label text', eigen);
    const tri = (f) => { const v = anns.map((a) => !!a.element[f]); return v.every((x) => x === v[0]) ? v[0] : null; };
    veld(el, 'Mask element', vink('Hide what is behind the element', tri('maskBody'), (c) => pas((x) => { x.maskBody = c; })));
    veld(el, 'Mask tag', vink('White box behind the tag', tri('maskTag'), (c) => pas((x) => { x.maskTag = c; if (x.shape === 'bracing') x.mask = c; })));
  }
  el.appendChild(tip('Select one element to see all its properties.'));
  return el;
}

// ── Catalogue sheet: every maker's drawing in every view ───────────────────
//
// A command (Seed43 › MCP tool ext_…__place_maker_drawings) that lays out each
// fixing with a maker's drawing (MiTek CAD) in all its views, one product per
// block, row by row, flowing onto the next pages. For checking the drawings.

const CATALOGUS = 'place_maker_drawings';

async function plaatsCatalogus(api, { scale = 5, startPage = 1, region } = {}) {
  const lib = await laadBibliotheek(api);
  await laadCad(api);
  const n = Math.max(1, Math.round(scale));
  const schaal = { ptsPerMm: PT_PER_PAPER_MM / n, scaleText: `1:${n}` };
  const producten = [];
  const gezien = new Set();
  for (const c of lib?.categories || []) {
    if (!BEVESTIGINGEN.includes(c.shape)) continue;
    if (region && regioVan(c) !== region) continue;
    for (const it of c.items) {
      const cad = cadVan(it);
      if (!cad) continue;
      const sleutel = cad;   // one block per drawing (SS and DG share one)
      if (gezien.has(sleutel)) continue;
      gezien.add(sleutel);
      producten.push({ c, it, cad });
    }
  }
  const pages = api.getPageCount();
  let page = Math.max(1, Math.min(pages, startPage));
  let info = await api.getPageInfo(page);
  const MARGE = 20 * PT_PER_PAPER_MM, TUSSEN = 8 * PT_PER_PAPER_MM;
  let x = MARGE, y = MARGE, rijH = 0;
  const ops = [];
  const over = [];
  for (const { c, it, cad } of producten) {
    const delen = cad.map((v) => {
      const element = { category: c.name, shape: c.shape, item: { ...kopie(it), view: v.id }, rotation: 0, label: true, catId: c.id, ...schaal };
      return { element, m: sectieMaat(element) };
    });
    const blokW = delen.reduce((s, d) => s + d.m.w, 0) + TUSSEN * (delen.length - 1);
    const blokH = Math.max(...delen.map((d) => d.m.h));
    if (x > MARGE && x + blokW > info.width - MARGE) { x = MARGE; y += rijH + TUSSEN * 2; rijH = 0; }
    if (y + blokH > info.height - MARGE) {
      if (page >= pages) { over.push(it.name); continue; }
      page += 1; info = await api.getPageInfo(page); x = MARGE; y = MARGE; rijH = 0;
    }
    for (const { element, m } of delen) {
      ops.push({ op: 'create', annotation: { type: SECTIE, page, x, y, width: m.w, height: m.h, element, ...metNotitie(it.name) } });
      x += m.w + TUSSEN;
    }
    x += TUSSEN * 2;
    rijH = Math.max(rijH, blokH);
  }
  for (const p of new Set(ops.map((o) => o.annotation.page))) await api.waitForPageAnnotations?.(p);
  if (ops.length) api.applyAnnotationBatch(ops);
  api.redrawAnnotations?.();
  return { ok: true, products: producten.length - over.length, drawings: ops.length, lastPage: page, notPlaced: over };
}

function registreerCatalogus(api) {
  if (typeof api.registerCommand !== 'function') return;
  try { api.unregisterCommand?.(CATALOGUS); } catch {}
  try {
    api.registerCommand({
      name: CATALOGUS,
      title: "Place all maker's drawings",
      description: "Lay out every fixing that has a maker's drawing (MiTek CAD), in every view (plan, front, side…), on the open PDF: one product per block, row by row from the start page, flowing onto the next pages. For checking the drawings. Products that do not fit on the remaining pages are listed in notPlaced.",
      effect: 'mutate',
      timeoutMs: 60000,
      inputSchema: {
        type: 'object', additionalProperties: false,
        properties: {
          scale: { type: 'number', description: 'Drawing scale 1:n (default 5).' },
          startPage: { type: 'integer', description: 'First page to use (default 1).' },
          region: { type: 'string', description: 'Only this library region, for example "New Zealand".' },
        },
      },
      outputSchema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' }, products: { type: 'integer' }, drawings: { type: 'integer' },
          lastPage: { type: 'integer' }, notPlaced: { type: 'array', items: { type: 'string' } },
        },
      },
      handler: (args) => plaatsCatalogus(api, args),
    });
  } catch (e) { console.warn('[seed43] catalogue command:', e); }
}

// ── Test command: many elements for a file-size test ───────────────────────
//
// Seed43 › MCP tool ext_…__place_elements_test: lays `count` elements over the
// first `pages` pages in a grid (sections, members and bolt groups from the
// New Zealand library, one after another), one undo step. For checking how big
// a saved PDF gets with many elements.

const VEEL = 'place_elements_test';

async function plaatsVeel(api, { count = 500, pages = 20, scale = 20 } = {}) {
  const lib = await laadBibliotheek(api);
  await laadCad(api);
  const nz = (lib?.categories || []).filter((c) => !/^(au|za|uk)-/.test(c.id) && c.items?.length);
  const secties = nz.filter((c) => c.kind === 'section');
  const bouten = nz.find((c) => c.kind === 'bolt');
  const n = Math.max(1, Math.min(5000, Math.round(count)));
  const blz = Math.max(1, Math.min(api.getPageCount(), Math.round(pages)));
  const schaal = { ptsPerMm: PT_PER_PAPER_MM / Math.max(1, scale), scaleText: `1:${Math.max(1, scale)}` };
  const perBlad = Math.ceil(n / blz), kol = Math.ceil(Math.sqrt(perBlad * 1.4)), rij = Math.ceil(perBlad / kol);
  const ops = [], soorten = { section: 0, member: 0, bolts: 0 };
  for (let i = 0; i < n; i++) {
    const page = 1 + (i % blz), plek = Math.floor(i / blz);
    const info = await api.getPageInfo(page);
    const vakW = info.width / kol, vakH = info.height / rij;
    const x0 = (plek % kol) * vakW + vakW * 0.15, y0 = Math.floor(plek / kol) * vakH + vakH * 0.15;
    const c = secties[i % secties.length], it = c.items[Math.floor(i / secties.length) % c.items.length];
    if (i % 10 === 9 && bouten) {
      const element = { bolt: kopie(bouten.items[i % bouten.items.length]), rows: 2, cols: 2, pitch: 70, gauge: 70, edgeX: 35, edgeY: 35, rotation: 0, plate: true, view: 'face', grip: 20, along: 'gauge', ...schaal };
      const m = boutMaat(element);
      ops.push({ op: 'create', annotation: { type: BOUTEN, page, x: x0, y: y0, width: m.w, height: m.h, element, ...metNotitie(element.bolt.name) } });
      soorten.bolts++;
    } else if (i % 3 === 1 && !BEVESTIGINGEN.includes(c.shape)) {
      const keuze = { category: c.name, shape: c.shape, item: it, view: 'elevation', greep: 'A' };
      const ann = lidAnnotatie(api, keuze, page, { x: x0, y: y0 + vakH * 0.3 }, { x: x0 + vakW * 0.7, y: y0 + vakH * 0.3 });
      ops.push({ op: 'create', annotation: { ...ann, page } });
      soorten.member++;
    } else {
      const element = { category: c.name, shape: c.shape, item: kopie(it), rotation: 0, label: true, catId: c.id, ...schaal };
      const m = sectieMaat(element);
      ops.push({ op: 'create', annotation: { type: SECTIE, page, x: x0, y: y0, width: m.w, height: m.h, element, ...metNotitie(it.name) } });
      soorten.section++;
    }
  }
  for (let p = 1; p <= blz; p++) await api.waitForPageAnnotations?.(p);
  api.applyAnnotationBatch(ops);
  api.redrawAnnotations?.();
  return { ok: true, placed: ops.length, pages: blz, ...soorten };
}

function registreerVeel(api) {
  if (typeof api.registerCommand !== 'function') return;
  try { api.unregisterCommand?.(VEEL); } catch {}
  try {
    api.registerCommand({
      name: VEEL,
      title: 'Place many elements (test)',
      description: 'For a file-size test: lays `count` Seed43 elements (sections, members, bolt groups from the New Zealand library) over the first `pages` pages of the open PDF in a grid, as one undo step.',
      effect: 'mutate',
      timeoutMs: 120000,
      inputSchema: {
        type: 'object', additionalProperties: false,
        properties: {
          count: { type: 'integer', description: 'How many elements (default 500).' },
          pages: { type: 'integer', description: 'Over how many pages, from page 1 (default 20).' },
          scale: { type: 'number', description: 'Drawing scale 1:n (default 20).' },
        },
      },
      outputSchema: { type: 'object', additionalProperties: true, properties: { ok: { type: 'boolean' }, placed: { type: 'integer' } } },
      handler: (args) => plaatsVeel(api, args),
    });
  } catch (e) { console.warn('[seed43] many-elements command:', e); }
}
