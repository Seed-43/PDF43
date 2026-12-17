// Delete: click it, draw boxes over what is part of the sheet (a title block,
// a key, an arrow), and everything inside the boxes is removed from the PDF
// itself, for good: not hidden, not covered, not in the saved file. The cleared
// spot takes the colour of the sheet around it.
//
// "Keep markups" (on by default): only the PDF's own content goes; every
// markup, note and Seed43 element on the page stays, even where a box crosses
// it. Off: markups under a box go too.
//
// The boxes are the app's own redaction areas (its tool draws them, hatched
// red); Apply is the app's, pressed here.

import { ringKleur, annotatieDoos } from './wissen-kies.js';
import { paginaVlak, gebruikApi, volgBeeld } from './edit/index.js';
import { rechthoek, omlijsting, binnen, vergroot, puntBij, verschuif, objectenInVormen } from './wissen-vorm.js';

const BALK = 'seed43-wissen-balk';
let balk = null;
let behoud = true;          // Keep markups, remembered for the session
let rand = 2;               // Grow each area by this many points, so a line on the edge goes too

/** The sheet's own background colour round a box on a page, or white. */
export async function achtergrond(api, page, doos) {
  try {
    let info = api.getPageInfo?.(page); if (info?.then) info = await info;
    const W = info?.width, H = info?.height;
    if (!(W > 0 && H > 0)) return '#ffffff';
    const pad = 4, sc = 2;
    const rx = Math.max(0, Math.floor(doos.x - pad)), ry = Math.max(0, Math.floor(doos.y - pad));
    const rw = Math.min(W - rx, Math.ceil(doos.width + 2 * pad)), rh = Math.min(H - ry, Math.ceil(doos.height + 2 * pad));
    if (rw < 2 || rh < 2) return '#ffffff';
    const tegel = await api.renderPageTile(page, { x: rx, y: ry, width: rw, height: rh }, { scale: sc });
    const bmp = await createImageBitmap(tegel.blob);
    const cv = document.createElement('canvas');
    cv.width = bmp.width; cv.height = bmp.height;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
    cx.drawImage(bmp, 0, 0);
    const d = cx.getImageData(0, 0, cv.width, cv.height);
    return ringKleur(d.data, cv.width, cv.height,
      { x: (doos.x - rx) * sc, y: (doos.y - ry) * sc, width: doos.width * sc, height: doos.height * sc }, 3);
  } catch { return '#ffffff'; }
}

/**
 * Apply the area marks without losing other annotations. The app's Apply
 * deletes every annotation whose bounding box touches a mark, so a long
 * diagonal line or a bracing line is lost if a mark crosses its box. Those
 * that are not meant to go are put aside before and put back after.
 * `doosjes`: the marks' boxes; `blijf`: ids that may go (picked for deletion).
 */
export async function pasBeschermd(api, page, doosjes, blijf = []) {
  const raakt = (d) => doosjes.some((r) => d.x < r.x + r.width + 0.5 && d.x + d.width > r.x - 0.5 && d.y < r.y + r.height + 0.5 && d.y + d.height > r.y - 0.5);
  // Put aside by moving them far off the page and back: the same annotations, nothing deleted or re-made.
  let opzij = [];
  try {
    opzij = (api.getAnnotations?.() || []).filter((a) => {
      if (!a?.id || a.page !== page || a.type === 'redaction' || blijf.includes(a.id)) return false;
      const d = annotatieDoos(a);
      return !d || raakt(d);
    }).map((a) => ({ id: a.id, x: a.x, sx: a.startX, ex: a.endX }));
  } catch { opzij = []; }
  if (opzij.length) {
    try { api.applyAnnotationBatch(opzij.map((a) => ({ op: 'update', id: a.id, changes: { x: -20000, ...(Number.isFinite(a.sx) && Number.isFinite(a.ex) ? { startX: a.sx - 20000, endX: a.ex - 20000 } : {}) } }))); } catch (e) { console.warn('[seed43] set aside:', e); opzij = []; }
  }
  let gelukt = false;
  try { gelukt = await pasToe(api); } finally {
    if (opzij.length) {
      const wacht = (ms) => new Promise((r) => setTimeout(r, ms));
      for (let poging = 0; poging < 6; poging++) {
        await wacht(poging ? 500 : 800);
        try { await api.waitForPageAnnotations?.(page); } catch {}
        try {
          const nu = new Map((api.getAnnotations?.() || []).map((a) => [a.id, a]));
          const terug = opzij.filter((a) => nu.has(a.id) && nu.get(a.id).x !== a.x);
          if (!terug.length) break;
          api.applyAnnotationBatch(terug.map((a) => ({ op: 'update', id: a.id, changes: { x: a.x, ...(Number.isFinite(a.sx) && Number.isFinite(a.ex) ? { startX: a.sx, endX: a.ex } : {}) } })));
          api.redrawAnnotations?.();
        } catch (e) { console.warn('[seed43] put back:', e); }
      }
    }
  }
  return gelukt;
}

export async function pasToe(api) {
  const wacht = (ms) => new Promise((r) => setTimeout(r, ms));
  const actief = document.querySelector('.ribbon-tab.active, .ribbon-tab[aria-selected="true"]');
  const comment = document.querySelector('.ribbon-tab[data-tab="comment"]');
  if (comment && comment !== actief) comment.click();
  let knop = null;
  for (let i = 0; i < 30 && !(knop = document.getElementById('btn-apply-redactions')); i++) await wacht(50);
  if (!knop) return false;
  knop.click();
  // The app applies and shows its own message ("N redaction areas applied"): close it, it blocks the sheet.
  for (let i = 0; i < 60; i++) {
    await wacht(100);
    const ok = document.querySelector('.message-dialog-overlay .pref-btn-primary, .message-dialog .pref-btn-primary');
    if (ok) { ok.click(); break; }
  }
  // The app asks to confirm, applies, and shows its own message.
  if (actief && actief !== comment) { await wacht(400); try { actief.click(); } catch {} }
  return true;
}


/** Remove what the redaction itself left on the page: its fill and edge lines. */
async function ruimOpgevuld(api, page, vormen) {
  if (api.features?.pageObjects !== true || typeof api.readPageObjects !== 'function' || typeof api.removePageObjects !== 'function') return 0;
  const wacht = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let poging = 0; poging < 3; poging++) {
    try {
      try { await api.waitForPageAnnotations?.(page); } catch {}
      const r = await api.readPageObjects(page);
      // A line is a little wider than its centre line: allow a point of play, as the box was grown by the same.
      const uit = objectenInVormen(r.objects, vormen.map((v) => vergroot(v, 1.5)));
      if (!uit.length) return 0;
      await api.removePageObjects(page, uit.map((o) => ({ id: o.id })), { revision: r.revision });
      return uit.length;
    } catch (e) {
      if (poging === 2) console.warn('[seed43] clean up after delete area:', e);
      await wacht(300);
    }
  }
  return 0;
}

export function stopWissen() {
  const b = balk;
  if (!b) return;
  balk = null;
  try { b.opruimen(); } catch {}
  try { b.klaar?.(); } catch {}
}

/**
 * Placement: the areas are Seed43's own until Delete is pressed. A drag draws
 * a rectangle, Shape lets you click the corners of any outline (double-click,
 * Enter or the first point closes it). Click an area to select it: drag to
 * move it, drag a corner to reshape it, the x or the Delete key removes it.
 */
export function startWissen(api, { klaar } = {}) {
  stopWissen();
  gebruikApi(api);
  const vormKan = api.features?.redactionPolygons === true;
  const gebieden = [];          // { id, page, pts, rect }
  let sel = -1;
  let modus = 'rect';           // 'rect' (draw, select, move) | 'vorm' (click the corners of an outline)
  let nieuwVorm = null;         // { page, pts, nu } while an outline is being clicked
  let sleep = null;
  let bezig = false;
  let nr = 0;
  let melding = '';

  // ── The bar ──
  const el = document.createElement('div');
  el.id = BALK;
  el.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:2147483001;display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding:8px 12px;'
    + 'border-radius:8px;box-shadow:0 6px 22px rgba(0,0,0,.4);background:var(--theme-surface,#2b2d31);color:var(--theme-text,#e8e8e8);'
    + 'border:1px solid #dc2626;font:13px system-ui,Segoe UI,sans-serif;max-width:860px;';
  const tekst = document.createElement('span');
  tekst.style.cssText = 'max-width:300px;';
  const knop = (t, titel, fn) => { const k = document.createElement('button'); k.textContent = t; k.title = titel; k.style.cssText = 'font:inherit;padding:4px 10px;border:1px solid #6b7280;border-radius:6px;background:transparent;color:inherit;cursor:pointer;'; k.addEventListener('click', fn); return k; };
  const bRect = knop('Rectangle', 'Drag a box over the sheet', () => { nieuwVorm = null; modus = 'rect'; wijzig(); });
  const bVorm = knop('Shape', vormKan ? 'Click the corners of any outline; double-click, Enter or the first point closes it' : 'Needs the newer Open PDF Studio', () => { sel = -1; modus = 'vorm'; wijzig(); });
  if (!vormKan) { bVorm.disabled = true; bVorm.style.opacity = '.4'; }
  const label = document.createElement('label');
  label.style.cssText = 'display:inline-flex;align-items:center;gap:5px;white-space:nowrap;cursor:pointer;';
  const vink = document.createElement('input');
  vink.type = 'checkbox'; vink.checked = behoud;
  vink.addEventListener('change', () => { behoud = vink.checked; });
  label.append(vink, 'Keep markups');
  label.title = 'On: only the PDF\'s own content goes; markups, notes and Seed43 elements stay, even under an area. Off: markups under an area go too.';
  const randLabel = document.createElement('label');
  randLabel.style.cssText = 'display:inline-flex;align-items:center;gap:5px;white-space:nowrap;';
  const randVeld = document.createElement('input');
  randVeld.type = 'number'; randVeld.min = '0'; randVeld.max = '20'; randVeld.step = '0.5'; randVeld.value = String(rand);
  randVeld.style.cssText = 'width:52px;font:inherit;padding:2px 4px;';
  randVeld.addEventListener('change', () => { const n = Number(randVeld.value); rand = Number.isFinite(n) && n >= 0 ? Math.min(n, 20) : 2; });
  randLabel.append('Grow edges', randVeld, 'pt');
  randLabel.title = 'Each area is made this much bigger on every side before it deletes, so a line on its edge goes too. 0 = exactly what you drew.';
  const wis = knop('Delete', 'Delete what is inside the areas on this page', () => uitvoeren());
  wis.style.cssText += 'background:#dc2626;border-color:#dc2626;color:#fff;';
  const stop = knop('Cancel', 'Close without deleting anything', () => stopWissen());
  el.append(tekst, bRect, bVorm, label, randLabel, wis, stop);
  for (const e of ['pointerdown', 'mousedown', 'click', 'keydown']) el.addEventListener(e, (ev) => ev.stopPropagation());
  document.body.appendChild(el);

  // ── The layers over the sheet ──
  const doek = document.createElement('canvas');
  doek.setAttribute('data-seed43', 'delete-area');
  doek.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:2147482999;';
  document.body.appendChild(doek);
  const laag = document.createElement('div');
  laag.setAttribute('data-seed43', 'delete-area-input');
  laag.style.cssText = 'position:fixed;inset:0;z-index:2147483000;cursor:crosshair;';
  const ribbon = document.querySelector('[aria-label="ribbon-container"], .ribbon-container, #ribbon');
  const boven = ribbon?.getBoundingClientRect?.().bottom || 0;
  if (boven > 0) laag.style.top = `${boven}px`;
  document.body.appendChild(laag);

  const huidig = () => { try { return api.getCurrentPage?.(); } catch { return undefined; } };
  const maatDoek = () => {
    const dpr = window.devicePixelRatio || 1;
    doek.width = Math.round(window.innerWidth * dpr); doek.height = Math.round(window.innerHeight * dpr);
    doek.style.width = `${window.innerWidth}px`; doek.style.height = `${window.innerHeight}px`;
  };
  maatDoek();
  const vlakVan = (page) => paginaVlak(undefined, undefined, page);
  const scherm = (v, p) => [v.ox + p[0] * v.s, v.oy + p[1] * v.s];
  /** The page point under the pointer: of `page` when it is given (a drag in progress), else of the page under it. */
  const punt = (e, page) => {
    laag.style.pointerEvents = 'none';
    try {
      const v = page ? vlakVan(page) : paginaVlak(e.clientX, e.clientY);
      if (!v) return null;
      if (!page && (e.clientX < v.rect.left || e.clientX > v.rect.right || e.clientY < v.rect.top || e.clientY > v.rect.bottom)) return null;
      return { page: v.page, x: (e.clientX - v.ox) / v.s, y: (e.clientY - v.oy) / v.s, s: v.s };
    } finally { laag.style.pointerEvents = ''; }
  };
  const kruisPos = (i) => {
    const g = gebieden[i]; const v = g && vlakVan(g.page);
    if (!v) return null;
    const P = g.pts.map((p) => scherm(v, p));
    return [Math.max(...P.map((p) => p[0])) + 14, Math.min(...P.map((p) => p[1])) - 14];
  };

  const teken = () => {
    const ctx = doek.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, doek.width, doek.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const baan = (P) => { ctx.beginPath(); P.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); };
    gebieden.forEach((g, i) => {
      const v = vlakVan(g.page);
      if (!v) return;
      const P = g.pts.map((p) => scherm(v, p));
      baan(P);
      ctx.fillStyle = 'rgba(220,38,38,.22)'; ctx.fill();
      ctx.lineWidth = i === sel ? 2 : 1.5; ctx.setLineDash([7, 4]);
      ctx.strokeStyle = i === sel ? '#2563eb' : '#dc2626'; ctx.stroke(); ctx.setLineDash([]);
      if (i === sel) {
        ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2563eb';
        for (const p of P) { ctx.fillRect(p[0] - 4, p[1] - 4, 8, 8); ctx.strokeRect(p[0] - 4, p[1] - 4, 8, 8); }
        const k = kruisPos(i);
        if (k) {
          ctx.beginPath(); ctx.arc(k[0], k[1], 9, 0, Math.PI * 2); ctx.fillStyle = '#dc2626'; ctx.fill();
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath();
          ctx.moveTo(k[0] - 3.5, k[1] - 3.5); ctx.lineTo(k[0] + 3.5, k[1] + 3.5); ctx.moveTo(k[0] + 3.5, k[1] - 3.5); ctx.lineTo(k[0] - 3.5, k[1] + 3.5); ctx.stroke();
        }
      }
    });
    if (nieuwVorm) {
      const v = vlakVan(nieuwVorm.page);
      if (v) {
        const P = nieuwVorm.pts.map((p) => scherm(v, p));
        if (nieuwVorm.nu) P.push(scherm(v, nieuwVorm.nu));
        ctx.beginPath(); P.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        ctx.lineWidth = 2; ctx.strokeStyle = '#dc2626'; ctx.setLineDash([7, 4]); ctx.stroke(); ctx.setLineDash([]);
        nieuwVorm.pts.forEach((p, i) => { const q = scherm(v, p); ctx.beginPath(); ctx.arc(q[0], q[1], i === 0 && nieuwVorm.pts.length >= 3 ? 6 : 3.5, 0, Math.PI * 2); ctx.fillStyle = i === 0 ? '#2563eb' : '#dc2626'; ctx.fill(); });
      }
    }
    if (sleep?.kind === 'nieuw') {
      const v = vlakVan(sleep.page);
      if (v) {
        const a = scherm(v, sleep.start), b = scherm(v, sleep.nu);
        ctx.fillStyle = 'rgba(220,38,38,.18)'; ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
        ctx.lineWidth = 1.5; ctx.setLineDash([7, 4]); ctx.strokeStyle = '#dc2626'; ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); ctx.setLineDash([]);
      }
    }
  };

  const ververs = () => {
    const hier = gebieden.filter((g) => g.page === huidig()).length;
    const elders = gebieden.length - hier;
    tekst.textContent = melding
      || (nieuwVorm ? `Click the corners (${nieuwVorm.pts.length}). Double-click, Enter or the first point closes it; Esc cancels.`
        : modus === 'vorm' ? 'Click the first corner of the outline.'
          : gebieden.length ? `${hier} area${hier === 1 ? '' : 's'} on this page${elders ? ` (${elders} on other pages)` : ''}. Click one to move or reshape it; Delete key removes it.`
            : 'Drag a box over what to delete, or click Shape for any outline.');
    wis.textContent = hier ? `Delete ${hier} area${hier === 1 ? '' : 's'}` : 'Delete';
    wis.disabled = hier === 0 || bezig;
    wis.style.opacity = hier && !bezig ? '1' : '.4';
    const actief = (b, aan) => { b.style.background = aan ? '#374151' : 'transparent'; b.style.borderColor = aan ? '#9ca3af' : '#6b7280'; };
    actief(bRect, modus === 'rect'); actief(bVorm, modus === 'vorm');
    laag.style.cursor = 'crosshair';
  };
  const wijzig = () => { teken(); ververs(); };
  const verwijderSel = () => { if (sel >= 0) { gebieden.splice(sel, 1); sel = -1; wijzig(); } };

  // ── Outline: closing ──
  const sluit = () => {
    const v = nieuwVorm;
    if (!v) return;
    const pts = v.pts.filter((p, i) => i === 0 || Math.hypot(p[0] - v.pts[i - 1][0], p[1] - v.pts[i - 1][1]) > 0.5);
    nieuwVorm = null;
    if (pts.length >= 3 && Math.abs(oppervlakteVan(pts)) > 1) {
      gebieden.push({ id: `a${++nr}`, page: v.page, pts, rect: false });
      sel = gebieden.length - 1;
    } else melding = 'An outline needs at least three corners.';
    modus = 'rect';
    wijzig();
  };
  const oppervlakteVan = (pts) => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

  // ── Pointer ──
  laag.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || bezig) return;
    e.preventDefault();
    melding = '';
    const p = punt(e);
    if (!p) return;
    try { laag.setPointerCapture(e.pointerId); } catch {}
    if (modus === 'vorm') {
      if (!nieuwVorm) nieuwVorm = { page: p.page, pts: [[p.x, p.y]], nu: [p.x, p.y] };
      else if (p.page === nieuwVorm.page) {
        if (nieuwVorm.pts.length >= 3 && puntBij(nieuwVorm.pts, p.x, p.y, 10 / p.s) === 0) { sluit(); return; }
        nieuwVorm.pts.push([p.x, p.y]);
      }
      wijzig();
      return;
    }
    if (sel >= 0) {
      const k = kruisPos(sel);
      if (k && Math.hypot(e.clientX - k[0], e.clientY - k[1]) <= 11) { verwijderSel(); return; }
      const g = gebieden[sel];
      if (g.page === p.page) {
        const h = puntBij(g.pts, p.x, p.y, 9 / p.s);
        if (h >= 0) { sleep = { kind: 'punt', page: g.page, h, vast: g.pts[(h + 2) % g.pts.length] }; return; }
      }
    }
    for (let i = gebieden.length - 1; i >= 0; i--) {
      if (gebieden[i].page === p.page && binnen(gebieden[i].pts, p.x, p.y)) {
        sel = i; sleep = { kind: 'verplaats', page: p.page, start: [p.x, p.y], orig: gebieden[i].pts };
        wijzig();
        return;
      }
    }
    sel = -1;
    sleep = { kind: 'nieuw', page: p.page, start: [p.x, p.y], nu: [p.x, p.y] };
    wijzig();
  });
  laag.addEventListener('pointermove', (e) => {
    if (nieuwVorm) {
      const p = punt(e, nieuwVorm.page);
      if (p) { nieuwVorm.nu = [p.x, p.y]; teken(); }
      return;
    }
    if (!sleep) return;
    const p = punt(e, sleep.page);
    if (!p) return;
    if (sleep.kind === 'nieuw') sleep.nu = [p.x, p.y];
    else if (sleep.kind === 'verplaats') gebieden[sel].pts = verschuif(sleep.orig, p.x - sleep.start[0], p.y - sleep.start[1]);
    else if (sleep.kind === 'punt') {
      const g = gebieden[sel];
      if (g.rect) g.pts = rechthoek(sleep.vast[0], sleep.vast[1], p.x, p.y);
      else g.pts = g.pts.map((q, i) => (i === sleep.h ? [p.x, p.y] : q));
    }
    teken();
  });
  laag.addEventListener('pointerup', () => {
    const s = sleep;
    sleep = null;
    if (s?.kind === 'nieuw') {
      const v = vlakVan(s.page);
      const klein = !v || Math.abs(s.nu[0] - s.start[0]) * v.s < 4 || Math.abs(s.nu[1] - s.start[1]) * v.s < 4;
      if (!klein) { gebieden.push({ id: `a${++nr}`, page: s.page, pts: rechthoek(s.start[0], s.start[1], s.nu[0], s.nu[1]), rect: true }); sel = gebieden.length - 1; }
    }
    wijzig();
  });
  laag.addEventListener('dblclick', (e) => { if (nieuwVorm) { e.preventDefault(); sluit(); } });
  laag.addEventListener('wheel', (e) => {
    laag.style.pointerEvents = 'none';
    document.elementFromPoint(e.clientX, e.clientY)?.dispatchEvent(new WheelEvent('wheel', e));
    laag.style.pointerEvents = '';
    e.preventDefault();
  }, { passive: false });

  const toets = (e) => {
    if (/input|textarea|select/i.test(e.target?.tagName || '') || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (nieuwVorm) { nieuwVorm = null; modus = 'rect'; wijzig(); } else if (sel >= 0) { sel = -1; wijzig(); } else stopWissen(); }
    else if (e.key === 'Enter' && nieuwVorm) { e.preventDefault(); e.stopPropagation(); sluit(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault(); e.stopPropagation();
      if (nieuwVorm) { nieuwVorm.pts.pop(); if (!nieuwVorm.pts.length) { nieuwVorm = null; } wijzig(); } else verwijderSel();
    }
  };
  window.addEventListener('keydown', toets, true);
  const opnieuw = () => teken();
  const cont = document.getElementById('pdf-container');
  cont?.addEventListener('scroll', opnieuw, { passive: true });
  const opMaat = () => { maatDoek(); wijzig(); };
  window.addEventListener('resize', opMaat);
  const uit = [];
  try { uit.push(api.onDocumentEvent('pageChanged', () => wijzig())); } catch {}
  try { uit.push(api.onDocumentEvent('scaleChanged', () => setTimeout(wijzig, 60))); } catch {}
  uit.push(volgBeeld(() => teken()));
  // The areas belong to this document: another tab, or this one closed, ends Delete area.
  const docId = () => { try { return api.getDocumentInfo?.()?.id ?? null; } catch { return null; } };
  const start = docId();
  const klok = setInterval(() => { if (docId() !== start) stopWissen(); else ververs(); }, 400);

  // ── Delete ──
  async function uitvoeren() {
    const pagina = huidig();
    const hier = gebieden.filter((g) => g.page === pagina);
    if (!hier.length || bezig) return;
    bezig = true; sel = -1; melding = 'Deleting…'; wijzig();
    // A line along the edge of an area is only half under it: grow the areas a little.
    const vormen = hier.map((g) => vergroot(g.pts, rand));
    const dozen = vormen.map(omlijsting);
    let gemaakt = [];
    try {
      // The sheet's own colour, so it looks blank there, as if it was never drawn.
      const kleuren = await Promise.all(dozen.map((d) => achtergrond(api, pagina, d)));
      const r = await api.applyAnnotationBatch(hier.map((g, i) => ({
        op: 'create',
        annotation: { type: 'redaction', page: pagina, ...dozen[i], overlayColor: kleuren[i], ...(g.rect ? {} : { polygon: vormen[i] }) },
      })));
      gemaakt = r?.createdIds || [];
      const gelukt = behoud ? await pasBeschermd(api, pagina, dozen) : await pasToe(api);
      if (!gelukt) throw new Error('Press Apply on the Comment tab to remove the areas.');
      melding = 'Cleaning up…'; ververs();
      await ruimOpgevuld(api, pagina, vormen);
      for (const g of hier) gebieden.splice(gebieden.indexOf(g), 1);
      melding = '';
    } catch (err) {
      console.warn('[seed43] delete area:', err);
      melding = `Could not delete: ${err?.message || err}`;
      // Do not leave the marks behind in the document.
      try {
        const nog = new Set((api.getAnnotations?.() || []).map((a) => a.id));
        const weg = gemaakt.filter((id) => nog.has(id));
        if (weg.length) { api.applyAnnotationBatch(weg.map((id) => ({ op: 'delete', id }))); api.redrawAnnotations?.(); }
      } catch {}
    } finally { bezig = false; }
    if (!gebieden.length && !melding) stopWissen(); else wijzig();
  }

  balk = {
    klaar,
    opruimen: () => {
      clearInterval(klok);
      window.removeEventListener('keydown', toets, true);
      window.removeEventListener('resize', opMaat);
      cont?.removeEventListener('scroll', opnieuw);
      for (const f of uit) { try { f(); } catch {} }
      el.remove(); doek.remove(); laag.remove();
    },
  };
  wijzig();
}
