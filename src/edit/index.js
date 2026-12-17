// Edit PDF: work on the drawing of a sheet like CAD, at the line level.
//
// Edit (on/off) reads the page as objects through Open PDF Studio's page
// objects (lines, shapes and text runs, api.readPageObjects). Hover shows
// what is under the cursor, a click selects it (Shift adds, Ctrl toggles),
// a box selects several (left to right: what is inside; right to left: what
// it touches), Alt+click takes one piece of a line only. Delete takes the
// selection out of the PDF itself (api.removePageObjects); Move drags it to
// a new place (api.movePageObjects), arrow keys nudge it. Every change is
// one undo step in Open PDF Studio.

let api = null;
let actief = null;         // the session while Edit is on
let melder = () => {};     // tells index.js to update the ribbon buttons

const HOVER = '#f59e0b';
const KEUZE = '#2563eb';
const TOL_PX = 5;          // pick distance in screen pixels

export const kan = (a = api) => a?.features?.pageObjects === true
  && typeof a.readPageObjects === 'function' && typeof a.removePageObjects === 'function' && typeof a.movePageObjects === 'function';
export const isAan = () => !!actief;
export const aantal = () => actief?.keuze.size || 0;
export const isVerplaatsen = () => !!actief?.verplaatsModus;

// ── Screen <-> page ────────────────────────────────────────────────────────

const breedtes = new Map();
function paginaBreedte(page) {
  const k = `${api?.getDocumentInfo?.()?.id ?? ''}:${page}`;
  if (!breedtes.has(k)) {
    breedtes.set(k, 0);
    Promise.resolve(api?.getPageInfo?.(page)).then((i) => { if (i?.width > 0) { breedtes.set(k, i.width); teken(); } else breedtes.delete(k); }).catch(() => breedtes.delete(k));
  }
  return breedtes.get(k) || 0;
}

function vlakVanElement(el, page) {
  const r = el.getBoundingClientRect();
  if (!(r.width > 0)) return null;
  const pw = paginaBreedte(page);
  if (!(pw > 0)) return null;
  return { page, rect: r, s: r.width / pw, ox: r.left, oy: r.top };
}

/** The page surface under a screen point (or of a page): { page, rect, s, ox, oy }. */
function vlak(clientX, clientY, page) {
  const huidig = api?.getCurrentPage?.() || 1;
  if (clientX !== undefined) {
    const el = document.elementFromPoint(clientX, clientY);
    const cont = el?.closest?.('.canvas-container-cont');
    if (cont) {
      const p = parseInt(cont.dataset.page ?? cont.closest('.page-wrapper')?.dataset.page, 10);
      return vlakVanElement(cont, Number.isFinite(p) ? p : huidig);
    }
  } else if (page) {
    const cont = document.querySelector(`.page-wrapper[data-page="${page}"] .canvas-container-cont`);
    // A box left over from the continuous view is hidden (0 x 0): skip it and fall through to the single page canvas.
    // (No offsetParent test: a fixed-positioned page box has none although it is on screen.)
    if (cont) { const r = cont.getBoundingClientRect(); if (r.width > 0 && r.height > 0) return vlakVanElement(cont, page); }
  }
  const doekEl = document.getElementById('annotation-canvas');
  if (!doekEl || !doekEl.offsetParent) return null;
  if (page && page !== huidig) return null;
  const r = doekEl.getBoundingClientRect();
  const vp = window.__pdfViewport;
  if (vp?.active && Number(vp.zoom) > 0) return { page: huidig, rect: r, s: Number(vp.zoom), ox: r.left + (Number(vp.offsetX) || 0), oy: r.top + (Number(vp.offsetY) || 0) };
  return vlakVanElement(doekEl, huidig);
}

/** For Delete area: the page surface under a screen point (or of a page), and the app handle the mapping needs. */
export const paginaVlak = vlak;
export function gebruikApi(a) { api = a; }

/** Same as paginaVlak, but waits once for a page width that is not known yet (the first call for a page asks for it). */
export async function paginaVlakWacht(clientX, clientY, page) {
  const eerst = vlak(clientX, clientY, page);
  if (eerst) return eerst;
  let p = page;
  if (!p && clientX === undefined) p = api?.getCurrentPage?.() || 1;
  if (!p && clientX !== undefined) {   // a screen point: the page under it
    const w = document.elementFromPoint(clientX, clientY)?.closest?.('.page-wrapper');
    p = parseInt(w?.dataset?.page, 10) || 0;
  }
  if (p) { try { await api?.getPageInfo?.(p); } catch {} }
  return vlak(clientX, clientY, page);
}

/**
 * Calls `fn` whenever the sheet moves on screen: scrolling, panning, zooming
 * or fitting in Open PDF Studio's own viewport, none of which sends an event
 * an add-on can hear. Returns the function that stops it.
 */
export function volgBeeld(fn) {
  let stop = false, vorig = '', raf = 0;
  const lees = () => {
    const vp = window.__pdfViewport;
    const v = vlak(undefined, undefined, api?.getCurrentPage?.() || 1);
    const c = document.getElementById('annotation-canvas')?.getBoundingClientRect?.();
    return `${vp?.zoom}|${vp?.offsetX}|${vp?.offsetY}|${v ? `${v.ox},${v.oy},${v.s}` : ''}|${c ? `${c.left},${c.top},${c.width}` : ''}`;
  };
  const rond = () => {
    if (stop) return;
    try { const nu = lees(); if (nu !== vorig) { vorig = nu; fn(); } } catch {}
    raf = requestAnimationFrame(rond);
  };
  raf = requestAnimationFrame(rond);
  return () => { stop = true; cancelAnimationFrame(raf); };
}

function naarPagina(e) {
  const laag = actief?.laag;
  if (laag) laag.style.pointerEvents = 'none';
  try {
    const v = vlak(e.clientX, e.clientY);
    if (!v) return null;
    if (e.clientX < v.rect.left || e.clientX > v.rect.right || e.clientY < v.rect.top || e.clientY > v.rect.bottom) return null;
    return { x: (e.clientX - v.ox) / v.s, y: (e.clientY - v.oy) / v.s, page: v.page, s: v.s };
  } finally { if (laag) laag.style.pointerEvents = ''; }
}

// ── Drawing layer ──────────────────────────────────────────────────────────

function maatDoek() {
  const d = actief?.doek;
  if (!d) return;
  const dpr = window.devicePixelRatio || 1;
  d.width = Math.round(window.innerWidth * dpr); d.height = Math.round(window.innerHeight * dpr);
  d.style.width = `${window.innerWidth}px`; d.style.height = `${window.innerHeight}px`;
}

function tekenObject(ctx, o, s, kleur, sub, d = [0, 0]) {
  ctx.strokeStyle = kleur;
  ctx.fillStyle = kleur;
  if (o.kind === 'text') {
    ctx.globalAlpha = 0.18;
    ctx.beginPath();
    o.quad.forEach(([x, y], i) => (i ? ctx.lineTo(x + d[0], y + d[1]) : ctx.moveTo(x + d[0], y + d[1])));
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1; ctx.lineWidth = 1 / s; ctx.stroke();
    return;
  }
  ctx.lineWidth = Math.max(2 / s, (o.lineWidth || 0) + 1.5 / s);
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  for (const sp of o.subpaths) {
    if (sub != null && sp.index !== sub) continue;
    for (const [x1, y1, x2, y2] of sp.segments) { ctx.moveTo(x1 + d[0], y1 + d[1]); ctx.lineTo(x2 + d[0], y2 + d[1]); }
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function teken() {
  const a = actief;
  if (!a?.doek) return;
  const ctx = a.doek.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, a.doek.width, a.doek.height);
  const v = vlak(undefined, undefined, a.page);
  if (!v) return;
  const dpr = window.devicePixelRatio || 1;
  ctx.save();
  ctx.beginPath(); ctx.rect(v.rect.left * dpr, v.rect.top * dpr, v.rect.width * dpr, v.rect.height * dpr); ctx.clip();
  ctx.setTransform(dpr * v.s, 0, 0, dpr * v.s, dpr * v.ox, dpr * v.oy);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const sleep = a.sleep;
  const d = sleep?.verplaatst ? sleep.d : [0, 0];
  for (const k of a.keuze.values()) tekenObject(ctx, k.obj, v.s, KEUZE, k.sub, d);
  if (a.hover && !sleep) tekenObject(ctx, a.hover.obj, v.s, HOVER, a.hover.sub);
  if (sleep?.doos) {
    const [x0, y0] = sleep.start, [x1, y1] = sleep.nu;
    const raakt = x1 < x0;
    ctx.setLineDash(raakt ? [6 / v.s, 4 / v.s] : []);
    ctx.lineWidth = 1 / v.s;
    ctx.strokeStyle = raakt ? '#16a34a' : KEUZE;
    ctx.fillStyle = raakt ? 'rgba(22,163,74,0.08)' : 'rgba(37,99,235,0.08)';
    ctx.beginPath(); ctx.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); ctx.fill(); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

// ── Picking ────────────────────────────────────────────────────────────────

function afstandTotStuk(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2)) : 0;
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}
function inVeelhoek(pts, x, y) {
  let in_ = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) in_ = !in_;
  }
  return in_;
}
const oppervlak = (b) => Math.max(0.01, (b[2] - b[0]) * (b[3] - b[1]));

/** What is under a page point: { obj, sub } (sub = subpath index), or null. */
function pak(p, alleenStuk) {
  const tol = TOL_PX / p.s;
  let best = null, bestD = Infinity;
  let tekst = null, vulling = null;
  for (const o of actief.objecten) {
    const b = o.bbox;
    if (p.x < b[0] - tol || p.x > b[2] + tol || p.y < b[1] - tol || p.y > b[3] + tol) continue;
    if (o.kind === 'text') {
      if (inVeelhoek(o.quad, p.x, p.y) && (!tekst || oppervlak(b) < oppervlak(tekst.bbox))) tekst = o;
      continue;
    }
    for (const sp of o.subpaths) {
      for (const [x1, y1, x2, y2] of sp.segments) {
        const dd = afstandTotStuk(p.x, p.y, x1, y1, x2, y2);
        if (dd < bestD) { bestD = dd; best = { obj: o, sub: sp.index }; }
      }
      if (o.fill && sp.closed && !vulling) {
        const pts = sp.segments.map((s) => [s[0], s[1]]);
        if (pts.length > 2 && inVeelhoek(pts, p.x, p.y)) vulling = { obj: o, sub: sp.index };
      }
    }
  }
  if (best && bestD <= tol) return alleenStuk ? best : { obj: best.obj, sub: null };
  if (tekst) return { obj: tekst, sub: null };
  // A fill only when nothing else is there: the smallest one wins.
  if (vulling) {
    let klein = vulling;
    for (const o of actief.objecten) {
      if (o.kind !== 'path' || !o.fill || oppervlak(o.bbox) >= oppervlak(klein.obj.bbox)) continue;
      for (const sp of o.subpaths) {
        const pts = sp.segments.map((s) => [s[0], s[1]]);
        if (sp.closed && pts.length > 2 && inVeelhoek(pts, p.x, p.y)) { klein = { obj: o, sub: sp.index }; break; }
      }
    }
    return alleenStuk ? klein : { obj: klein.obj, sub: null };
  }
  return null;
}

function snijdt(ax, ay, bx, by, r) {
  // Segment against rectangle [x0, y0, x1, y1].
  const binnen = (x, y) => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3];
  if (binnen(ax, ay) || binnen(bx, by)) return true;
  const kruist = (p1, p2, p3, p4) => {
    const d = (a, b, c) => (c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0]);
    const d1 = d(p3, p4, p1), d2 = d(p3, p4, p2), d3 = d(p1, p2, p3), d4 = d(p1, p2, p4);
    return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
  };
  const A = [ax, ay], B = [bx, by];
  const h = [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];
  for (let i = 0; i < 4; i++) if (kruist(A, B, h[i], h[(i + 1) % 4])) return true;
  return false;
}

function inDoos(start, eind) {
  const r = [Math.min(start[0], eind[0]), Math.min(start[1], eind[1]), Math.max(start[0], eind[0]), Math.max(start[1], eind[1])];
  const raakt = eind[0] < start[0];
  const binnen = (b) => b[0] >= r[0] && b[1] >= r[1] && b[2] <= r[2] && b[3] <= r[3];
  const uit = [];
  for (const o of actief.objecten) {
    if (binnen(o.bbox)) { uit.push(o); continue; }
    if (!raakt) continue;
    if (o.bbox[2] < r[0] || o.bbox[0] > r[2] || o.bbox[3] < r[1] || o.bbox[1] > r[3]) continue;
    if (o.kind === 'text') { uit.push(o); continue; }
    if (o.subpaths.some((sp) => sp.segments.some(([a, b, c, d]) => snijdt(a, b, c, d, r)))) uit.push(o);
  }
  return uit;
}

const sleutel = (o, sub) => (sub == null ? o.id : `${o.id}#${sub}`);

function kies(o, sub, hoe) {
  const k = sleutel(o, sub);
  if (hoe === 'nieuw') actief.keuze.clear();
  if (hoe === 'wissel' && actief.keuze.has(k)) actief.keuze.delete(k);
  else {
    // A whole object replaces its pieces, and a piece is not added to a whole object.
    if (sub == null) {
      for (const kk of [...actief.keuze.keys()]) if (kk.startsWith(`${o.id}#`)) actief.keuze.delete(kk);
    } else if (actief.keuze.has(o.id)) return;
    actief.keuze.set(k, { obj: o, sub });
  }
}

// ── Reading and changing the page ──────────────────────────────────────────

async function lees(page) {
  const a = actief;
  if (!a) return;
  const nr = ++a.leesNr;
  meld('Reading the drawing…');
  try {
    const r = await api.readPageObjects(page);
    if (!actief || a.leesNr !== nr) return;
    a.page = page;
    a.revisie = r.revision;
    a.objecten = r.objects || [];
    meld();
  } catch (e) {
    meld(`Could not read the drawing: ${e?.message || e}`);
  }
  teken();
}

/** Read again when the document changed under us (undo, another edit). */
async function bijgewerkt(page = actief?.page) {
  if (!actief) return;
  const rev = api.getDocumentInfo?.()?.revision;
  if (page !== actief.page || (rev != null && rev !== actief.revisie)) {
    actief.keuze.clear(); actief.hover = null;
    await lees(page);
  }
}

export async function verwijder() {
  const a = actief;
  if (!a || a.bezig) return;
  if (!a.keuze.size) { meld('Select something first: click it, or drag a box.'); return; }
  const per = new Map();
  for (const { obj, sub } of a.keuze.values()) {
    const e = per.get(obj.id) || { id: obj.id, heel: false, subs: new Set() };
    if (sub == null) e.heel = true; else e.subs.add(sub);
    per.set(obj.id, e);
  }
  const lijst = [...per.values()].map((e) => (e.heel || e.subs.size >= (a.objecten.find((o) => o.id === e.id)?.subpaths?.length || Infinity)
    ? { id: e.id } : { id: e.id, subpaths: [...e.subs] }));
  a.bezig = true;
  try {
    const r = await api.removePageObjects(a.page, lijst, { revision: a.revisie });
    a.keuze.clear(); a.hover = null;
    await lees(a.page);
    const d = [];
    if (r.texts) d.push(`${r.texts} text`);
    if (r.subpaths) d.push(`${r.subpaths} line${r.subpaths === 1 ? '' : 's'}`);
    meld(`Deleted ${d.join(' and ') || 'nothing'}. Ctrl+Z undoes it.`);
  } catch (e) {
    meld(foutTekst(e));
    await bijgewerkt();
  } finally { a.bezig = false; melder(); }
}

async function verplaats(dx, dy) {
  const a = actief;
  if (!a || a.bezig || !a.keuze.size || (!dx && !dy)) return;
  const objs = [...new Map([...a.keuze.values()].map((k) => [k.obj.id, k.obj])).values()];
  a.bezig = true;
  try {
    await api.movePageObjects(a.page, objs.map((o) => ({ id: o.id, dx, dy })), { revision: a.revisie });
    await lees(a.page);
    // Ids change with every edit: find the moved objects again by shape.
    a.keuze.clear();
    for (const o of objs) {
      const n = a.objecten.find((x) => x.kind === o.kind && Math.abs(x.bbox[0] - (o.bbox[0] + dx)) < 0.05 && Math.abs(x.bbox[1] - (o.bbox[1] + dy)) < 0.05
        && Math.abs(x.bbox[2] - (o.bbox[2] + dx)) < 0.05 && Math.abs(x.bbox[3] - (o.bbox[3] + dy)) < 0.05
        && (o.kind === 'text' ? x.text === o.text : x.subpaths.length === o.subpaths.length));
      if (n) a.keuze.set(n.id, { obj: n, sub: null });
    }
    meld(`Moved ${objs.length} object${objs.length === 1 ? '' : 's'} ${fmt(dx)}, ${fmt(dy)} pt. Ctrl+Z undoes it.`);
  } catch (e) {
    meld(foutTekst(e));
    await bijgewerkt();
  } finally { a.bezig = false; teken(); melder(); }
}

const fmt = (v) => (Math.round(v * 10) / 10).toString();
function foutTekst(e) {
  const c = e?.code || '';
  if (c === 'PAGE_OBJECTS_STALE') return 'The sheet changed: read again, select again.';
  if (c === 'PAGE_OBJECTS_FONT_UNKNOWN') return 'This text uses a font whose widths are unknown: it cannot be taken out without moving the rest of its line.';
  if (c === 'PAGE_OBJECTS_UNSUPPORTED') return `Not possible here: ${e.detail || e.message}`;
  return `Could not change the sheet: ${e?.message || e}`;
}

export function zetVerplaatsen(aan) {
  if (!actief) return false;
  actief.verplaatsModus = aan ?? !actief.verplaatsModus;
  if (actief.laag) actief.laag.style.cursor = actief.verplaatsModus ? 'move' : 'default';
  meld(actief.verplaatsModus ? (actief.keuze.size ? 'Drag to move the selection (Shift: straight). Arrow keys nudge 1 pt, Shift+arrow 10 pt.' : 'Select something first, then drag it.') : undefined);
  melder();
  return actief.verplaatsModus;
}

// ── The bar ────────────────────────────────────────────────────────────────

// Top of the page area (the scrolling view with the pages), so the bar sits
// on the paper and not on the grey bars under the ribbon.
function bovenkantPaginas(terugval) {
  let el = document.querySelector('.page-wrapper');
  while (el && el !== document.body) {
    const st = getComputedStyle(el);
    if (/(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight) return el.getBoundingClientRect().top;
    el = el.parentElement;
  }
  return terugval + 30;
}

function maakBalk(sluit, boven) {
  const b = document.createElement('div');
  b.setAttribute('data-seed43', 'edit-bar');
  b.style.cssText = `position:fixed;left:50%;top:${Math.round(boven) + 12}px;transform:translateX(-50%);z-index:2147483001;background:#fff;color:#222;border:1px solid #c8ccd1;`
    + 'border-radius:12px;box-shadow:0 4px 14px rgba(0,0,0,.18);padding:6px 8px 6px 14px;font:12px system-ui,sans-serif;display:flex;gap:10px;align-items:center;max-width:80vw;';
  const tekst = document.createElement('span');
  const knop = (t, fn, titel) => { const k = document.createElement('button'); k.textContent = t; k.title = titel || ''; k.style.cssText = 'font:inherit;padding:3px 10px;border:1px solid #c8ccd1;border-radius:7px;background:#f5f5f5;cursor:pointer;'; k.addEventListener('click', fn); return k; };
  const del = knop('Delete', () => verwijder(), 'Delete the selection from the PDF (Delete key)');
  const mv = knop('Move', () => zetVerplaatsen(), 'Drag the selection to a new place (M)');
  const gebied = knop('Delete area', () => { stopEdit(); melder(); gebiedWisser(); }, 'Draw boxes over the sheet and delete everything inside from the PDF. Keep markups leaves markups and Seed43 elements alone.');
  const x = knop('Close', sluit, 'Leave Edit PDF (Esc)');
  b.append(tekst, del, mv, gebied, x);
  document.body.appendChild(b);
  return { el: b, tekst, del, mv };
}

function meld(t) {
  const a = actief;
  if (!a?.balk) return;
  if (t) { a.bericht = t; clearTimeout(a.berichtTijd); a.berichtTijd = setTimeout(() => { a.bericht = null; meld(); }, 6000); }
  const n = a.keuze.size;
  a.balk.tekst.textContent = a.bericht || (a.verplaatsModus
    ? `Move: ${n} selected. Drag to move, arrows nudge. M or Esc stops moving.`
    : `Edit PDF: ${n ? `${n} selected` : 'click a line or text, or drag a box'}. Shift adds, Ctrl toggles, Alt takes one piece.`);
  a.balk.del.disabled = !n;
  a.balk.mv.style.background = a.verplaatsModus ? '#dbeafe' : '#f5f5f5';
}

// ── On and off ─────────────────────────────────────────────────────────────

export function zetMelder(fn) { melder = fn || (() => {}); }
let gebiedWisser = () => {};   // starts Delete area (wissen.js); set by index.js
export function zetGebiedWisser(fn) { gebiedWisser = fn || (() => {}); }

export function wisselEdit(a) {
  if (actief) { stopEdit(); return false; }
  api = a;
  if (!kan(api)) return false;
  const doek = document.createElement('canvas');
  doek.setAttribute('data-seed43', 'edit');
  doek.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:2147482999;';
  document.body.appendChild(doek);
  const laag = document.createElement('div');
  laag.setAttribute('data-seed43', 'edit-input');
  laag.style.cssText = 'position:fixed;inset:0;z-index:2147483000;cursor:default;';
  const ribbon = document.querySelector('[aria-label="ribbon-container"], .ribbon-container, #ribbon');
  const boven = ribbon?.getBoundingClientRect?.().bottom || 0;
  if (boven > 0) laag.style.top = `${boven}px`;
  document.body.appendChild(laag);
  actief = { doek, laag, page: api.getCurrentPage?.() || 1, objecten: [], revisie: null, keuze: new Map(), hover: null, sleep: null, leesNr: 0, bezig: false, verplaatsModus: false };
  actief.balk = maakBalk(() => { stopEdit(); melder(); }, bovenkantPaginas(boven));
  maatDoek();

  laag.addEventListener('pointerdown', async (e) => {
    if (e.button !== 0 || !actief || actief.bezig) return;
    e.preventDefault();
    const p = naarPagina(e);
    if (!p) return;
    await bijgewerkt(p.page);
    if (!actief) return;
    try { laag.setPointerCapture(e.pointerId); } catch {}
    const onder = pak(p, e.altKey);
    const opKeuze = onder && (actief.keuze.has(sleutel(onder.obj, onder.sub)) || actief.keuze.has(onder.obj.id));
    if (actief.keuze.size && (actief.verplaatsModus || (opKeuze && !e.shiftKey && !e.ctrlKey))) {
      actief.sleep = { start: [p.x, p.y], nu: [p.x, p.y], d: [0, 0], verplaatst: true, klik: onder, ctrl: e.ctrlKey, shift: e.shiftKey };
    } else {
      actief.sleep = { start: [p.x, p.y], nu: [p.x, p.y], doos: false, klik: onder, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, s: p.s };
    }
    teken();
  });
  laag.addEventListener('pointermove', (e) => {
    if (!actief) return;
    const p = naarPagina(e);
    const sl = actief.sleep;
    if (sl && p) {
      sl.nu = [p.x, p.y];
      if (sl.verplaatst) {
        let dx = p.x - sl.start[0], dy = p.y - sl.start[1];
        if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        sl.d = [dx, dy];
      } else if (!sl.doos && Math.hypot(p.x - sl.start[0], p.y - sl.start[1]) * p.s > 4) sl.doos = true;
      teken();
      return;
    }
    const h = p && p.page === actief.page ? pak(p, e.altKey) : null;
    const was = actief.hover;
    if ((h?.obj.id || '') + (h?.sub ?? '') !== (was?.obj.id || '') + (was?.sub ?? '')) { actief.hover = h; teken(); }
  });
  laag.addEventListener('pointerup', async () => {
    const sl = actief?.sleep;
    if (!sl) return;
    actief.sleep = null;
    if (sl.verplaatst) {
      const [dx, dy] = sl.d;
      if (Math.hypot(dx, dy) > 0.05) await verplaats(dx, dy);
      else if (sl.klik && !actief.verplaatsModus) { kies(sl.klik.obj, sl.klik.sub, 'nieuw'); }
    } else if (sl.doos) {
      const hoe = sl.ctrl ? 'wissel' : sl.shift ? 'toe' : 'nieuw';
      if (hoe === 'nieuw') actief.keuze.clear();
      for (const o of inDoos(sl.start, sl.nu)) kies(o, null, hoe === 'wissel' ? 'wissel' : 'toe');
    } else if (sl.klik) kies(sl.klik.obj, sl.klik.sub, sl.ctrl ? 'wissel' : sl.shift ? 'toe' : 'nieuw');
    else if (!sl.ctrl && !sl.shift) actief.keuze.clear();
    meld(); teken(); melder();
  });
  laag.addEventListener('pointerleave', () => { if (actief && !actief.sleep) { actief.hover = null; teken(); } });
  laag.addEventListener('wheel', (e) => {
    laag.style.pointerEvents = 'none';
    const onder = document.elementFromPoint(e.clientX, e.clientY);
    onder?.dispatchEvent(new WheelEvent('wheel', e));
    laag.style.pointerEvents = '';
    e.preventDefault();
  }, { passive: false });

  const toets = (e) => {
    if (!actief || /input|textarea|select/i.test(e.target?.tagName || '')) return;
    if (e.ctrlKey || e.metaKey) {
      // Undo and redo stay with Open PDF Studio; read the sheet again afterwards.
      if (/^[zy]$/i.test(e.key)) setTimeout(() => bijgewerkt(), 400);
      return;
    }
    const stap = e.shiftKey ? 10 : 1;
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (actief.verplaatsModus) zetVerplaatsen(false);
      else if (actief.keuze.size) { actief.keuze.clear(); meld(); teken(); melder(); }
      else { stopEdit(); melder(); }
    } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); verwijder(); }
    else if (e.key === 'm' || e.key === 'M') { e.preventDefault(); zetVerplaatsen(); }
    else if (e.key.startsWith('Arrow') && actief.keuze.size) {
      e.preventDefault(); e.stopPropagation();
      const d = { ArrowLeft: [-stap, 0], ArrowRight: [stap, 0], ArrowUp: [0, -stap], ArrowDown: [0, stap] }[e.key];
      verplaats(d[0], d[1]);
    }
  };
  window.addEventListener('keydown', toets, true);
  const opnieuw = () => teken();
  const cont = document.getElementById('pdf-container');
  cont?.addEventListener('scroll', opnieuw, { passive: true });
  const opMaat = () => { maatDoek(); teken(); };
  window.addEventListener('resize', opMaat);
  const uit = [];
  try { uit.push(api.onDocumentEvent('pageChanged', () => bijgewerkt(api.getCurrentPage?.() || actief?.page))); } catch {}
  try { uit.push(api.onDocumentEvent('scaleChanged', () => setTimeout(teken, 60))); } catch {}
  try { uit.push(api.onDocumentEvent('documentChanged', () => bijgewerkt())); } catch {}
  uit.push(volgBeeld(() => teken()));
  actief.opruimen = () => {
    window.removeEventListener('keydown', toets, true);
    cont?.removeEventListener('scroll', opnieuw);
    window.removeEventListener('resize', opMaat);
    for (const f of uit) { try { f(); } catch {} }
  };
  lees(actief.page);
  meld();
  return true;
}

export function stopEdit() {
  const a = actief;
  if (!a) return;
  actief = null;
  try { a.opruimen?.(); } catch {}
  clearTimeout(a.berichtTijd);
  a.doek?.remove(); a.laag?.remove(); a.balk?.el.remove();
}

/**
 * For testing without a mouse (the MCP command): select by a box or a point
 * on a page, then delete or move. Resolves to what happened.
 */
export async function proef(a, { page, box, point, alt, action, dx = 0, dy = 0 }) {
  if (!actief && !wisselEdit(a)) return { ok: false, error: 'page objects are not available in this Open PDF Studio' };
  melder();
  await lees(page);
  actief.keuze.clear();
  if (box) for (const o of inDoos([box[0], box[1]], [box[2], box[3]])) kies(o, null, 'toe');
  if (point) { const h = pak({ x: point[0], y: point[1], s: 2 }, !!alt); if (h) kies(h.obj, h.sub, 'toe'); }
  const gekozen = [...actief.keuze.values()].map((k) => ({ id: k.obj.id, kind: k.obj.kind, ...(k.sub != null ? { sub: k.sub } : {}), ...(k.obj.text ? { text: k.obj.text } : {}) }));
  teken(); meld();
  if (action === 'delete') await verwijder();
  else if (action === 'move') await verplaats(dx, dy);
  return { ok: true, selected: gekozen, message: actief?.bericht || '' };
}
