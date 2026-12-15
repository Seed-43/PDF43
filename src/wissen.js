// Delete: remove PDF items for good, so they leave no trace.
//
// Three ways: PICK a line of text or an arrow on the page and click to delete
// just that; draw AREAS over the page (the title block, a plan key, a stamp
// that is part of the sheet) and everything inside is removed from the page
// itself, text, lines, images, with the app's own Apply Redactions (the
// content is deleted, not covered); or choose ITEMS by kind (below).
//
// Pick what to remove (Seed43 elements, stamps, drawing sheets and memos,
// notes, links, other markups), and where (the selection, this page, every
// page). Nothing is hidden or covered: the annotations are deleted, so they
// are not in the saved PDF either (name notes, links and all). One undo step.

import { tekstOp, vormOp, ruimer, annotatieOp, vlekOp, ringKleur } from './wissen-kies.js';
import { naarPagina, teken } from './library/overlay.js';

const SEED43_ELEMENTEN = ['seed43Section', 'seed43BoltGroup', 'seed43Member'];
const STEMPEL = 'seed43Stamp';
const NOTITIES = ['textbox', 'callout', 'comment'];
const LINK = 'link';

export const SOORTEN = [
  { id: 'sheets', label: 'Drawing sheets and memos', kort: 'sheets' },
  { id: 'stempels', label: 'Smart stamps', kort: 'stamps' },
  { id: 'elementen', label: 'Seed43 elements (members, sections, bolts, bracing)', kort: 'elements' },
  { id: 'notities', label: 'Notes (text boxes, callouts, comments)', kort: 'notes' },
  { id: 'links', label: 'Links', kort: 'links' },
  { id: 'markup', label: 'Other markups (lines, shapes, highlights, ...)', kort: 'markups' },
];

/** Which kind an annotation is. */
export function soortVan(a) {
  if (a.type === STEMPEL) return a.seed43Sheet ? 'sheets' : 'stempels';
  if (SEED43_ELEMENTEN.includes(a.type)) return 'elementen';
  if (NOTITIES.includes(a.type)) return 'notities';
  if (a.type === LINK) return 'links';
  return 'markup';
}

/**
 * The annotations to delete.
 * @param {Array} anns all annotations of the document
 * @param {{bereik: 'selectie'|'pagina'|'alles', soorten: string[], pagina?: number, selectie?: string[]}} o
 */
export function kiesWissen(anns, { bereik, soorten, pagina, selectie = [] }) {
  const toegestaan = new Set(soorten);
  const gekozen = new Set(selectie);
  return (anns || []).filter((a) => {
    if (!a || !a.id || !toegestaan.has(soortVan(a))) return false;
    if (bereik === 'selectie') return gekozen.has(a.id);
    if (bereik === 'pagina') return a.page === pagina;
    return true;
  });
}

/** The delete operations: a locked item (a fixed sheet) is unlocked first. */
export function wisOps(lijst) {
  const ops = [];
  for (const a of lijst) {
    if (a.locked) ops.push({ op: 'update', id: a.id, changes: { locked: false } });
    ops.push({ op: 'delete', id: a.id });
  }
  return ops;
}

// ── The window ─────────────────────────────────────────────────────────

const ID = 'seed43-wissen';
const CSS = `
#${ID}{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.25);}
#${ID} .kaart{width:400px;max-width:92vw;padding:18px 20px 14px;border-radius:8px;box-shadow:0 8px 28px rgba(0,0,0,.35);
  background:var(--theme-surface,#2b2d31);color:var(--theme-text,#e8e8e8);border:1px solid var(--theme-border,#444);font:13px/1.45 system-ui,Segoe UI,sans-serif;}
#${ID} h3{margin:0 0 4px;font-size:14px;font-weight:600;}
#${ID} .uitleg{margin:0 0 10px;opacity:.75;font-size:12px;}
#${ID} h4{margin:10px 0 4px;font-size:12px;font-weight:600;opacity:.8;}
#${ID} label{display:flex;align-items:center;gap:7px;padding:2px 0;cursor:pointer;}
#${ID} .n{margin-left:auto;opacity:.6;font-variant-numeric:tabular-nums;}
#${ID} .knoppen{display:flex;justify-content:flex-end;gap:8px;margin-top:14px;}
#${ID} button{font:inherit;padding:5px 16px;border-radius:5px;cursor:pointer;border:1px solid var(--theme-border,#666);background:transparent;color:inherit;}
#${ID} button.kiezen{width:100%;margin-bottom:6px;border-color:#dc2626;color:#fca5a5;}
#${ID} button.gebieden{width:100%;border-color:#dc2626;color:#fca5a5;}
#${ID} button.wis{border-color:#dc2626;color:#fff;background:#dc2626;}
#${ID} button.wis:disabled{opacity:.4;cursor:default;}
`;

export function sluitWissen() { document.getElementById(ID)?.remove(); }

export function openWissen(api) {
  sluitWissen();
  let s = document.getElementById(`${ID}-stijl`);
  if (!s) { s = document.createElement('style'); s.id = `${ID}-stijl`; document.head.appendChild(s); }
  s.textContent = CSS;

  const selectie = () => { try { return (api.getSelectedAnnotations?.() || []).map((a) => a.id); } catch { return []; } };
  const heeftSelectie = selectie().length > 0;
  let bereik = heeftSelectie ? 'selectie' : 'pagina';
  const aan = new Set(SOORTEN.map((x) => x.id));

  const laag = document.createElement('div');
  laag.id = ID;
  laag.innerHTML = `<div class="kaart" role="dialog" aria-modal="true"><h3>Delete</h3>
    <p class="uitleg">Removes the items from the PDF completely, as if they were never there: nothing is hidden or covered, and they are not in the saved file. One undo step.</p>
    <h4>Pick on the sheet</h4>
    <p class="uitleg">Click text, an arrow, a shape or a markup to pick it, or drag a box round anything (an arrow that touches other lines, say). Then delete what you picked.</p>
    <button class="kiezen">Pick things to delete...</button>
    <h4>Areas of the sheet</h4>
    <p class="uitleg">Draw boxes over what is part of the sheet, such as a title block or a key. Everything inside is removed from the page.</p>
    <button class="gebieden">Draw areas to delete...</button>
    <h4>Items</h4><h4 style="margin-top:2px;font-weight:400;opacity:.6">Where</h4><div class="waar"></div><h4>What</h4><div class="wat"></div>
    <div class="knoppen"><button class="nee">Cancel</button><button class="wis"></button></div></div>`;
  for (const e of ['pointerdown', 'mousedown', 'click', 'wheel', 'keydown']) laag.addEventListener(e, (ev) => ev.stopPropagation());

  const alle = () => { try { return api.getAnnotations?.() || []; } catch { return []; } };
  const pagina = () => { try { return api.getCurrentPage?.(); } catch { return undefined; } };
  const kies = () => kiesWissen(alle(), { bereik, soorten: [...aan], pagina: pagina(), selectie: selectie() });

  const waar = laag.querySelector('.waar');
  for (const [w, t, uit] of [['selectie', 'The selected items', !heeftSelectie], ['pagina', 'This page', false], ['alles', 'Every page', false]]) {
    const l = document.createElement('label');
    const r = document.createElement('input');
    r.type = 'radio'; r.name = 'wissen-bereik'; r.checked = bereik === w; r.disabled = uit;
    r.addEventListener('change', () => { bereik = w; ververs(); });
    l.append(r, t);
    waar.appendChild(l);
  }
  const wat = laag.querySelector('.wat');
  const tellers = {};
  for (const x of SOORTEN) {
    const l = document.createElement('label');
    const c = document.createElement('input');
    c.type = 'checkbox'; c.checked = true;
    c.addEventListener('change', () => { if (c.checked) aan.add(x.id); else aan.delete(x.id); ververs(); });
    const n = document.createElement('span');
    n.className = 'n';
    tellers[x.id] = n;
    l.append(c, x.label, n);
    wat.appendChild(l);
  }
  const wis = laag.querySelector('.wis');
  function ververs() {
    const alleSoorten = kiesWissen(alle(), { bereik, soorten: SOORTEN.map((x) => x.id), pagina: pagina(), selectie: selectie() });
    for (const x of SOORTEN) tellers[x.id].textContent = String(alleSoorten.filter((a) => soortVan(a) === x.id).length);
    const n = kies().length;
    wis.textContent = n ? `Delete ${n} item${n === 1 ? '' : 's'}` : 'Nothing to delete';
    wis.disabled = n === 0;
  }
  laag.querySelector('.nee').addEventListener('click', sluitWissen);
  laag.querySelector('.gebieden').addEventListener('click', () => { sluitWissen(); startGebieden(api); });
  laag.querySelector('.kiezen').addEventListener('click', () => { sluitWissen(); startKiezen(api); });
  laag.addEventListener('keydown', (e) => { if (e.key === 'Escape') sluitWissen(); });
  wis.addEventListener('click', () => {
    const lijst = kies();
    if (!lijst.length) return;
    try {
      api.applyAnnotationBatch(wisOps(lijst));
      api.redrawAnnotations?.();
    } catch (e) {
      console.warn('[seed43] delete:', e);
    }
    sluitWissen();
  });
  document.body.appendChild(laag);
  ververs();
  wis.focus();
}

// ── Areas: boxes over the sheet, removed with the app's Apply Redactions ──

const BALK = 'seed43-wissen-balk';
let balk = null;

const isMerk = (a) => a && a.type === 'redaction';
const merken = (api) => { try { return (api.getAnnotations?.() || []).filter(isMerk); } catch { return []; } };

export function stopGebieden(api, { wisNieuwe = false } = {}) {
  stopKiezen();
  const b = balk;
  if (!b) return;
  balk = null;
  clearInterval(b.klok);
  b.el.remove();
  if (wisNieuwe) {
    const nieuw = merken(api).filter((a) => !b.eerder.has(a.id));
    if (nieuw.length) { try { api.applyAnnotationBatch(nieuw.map((a) => ({ op: 'delete', id: a.id }))); api.redrawAnnotations?.(); } catch {} }
  }
  try { if (api.getCurrentTool?.() === 'redaction') api.setTool('select'); } catch {}
}

/** The app's Apply button lives on its Comment tab: open the tab, press it, come back. */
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

export async function pasToe(api) {
  const wacht = (ms) => new Promise((r) => setTimeout(r, ms));
  const actief = document.querySelector('.ribbon-tab.active, .ribbon-tab[aria-selected="true"]');
  const comment = document.querySelector('.ribbon-tab[data-tab="comment"]');
  if (comment && comment !== actief) comment.click();
  let knop = null;
  for (let i = 0; i < 30 && !(knop = document.getElementById('btn-apply-redactions')); i++) await wacht(50);
  if (!knop) return false;
  knop.click();
  // The app asks to confirm, applies, and shows its own message.
  if (actief && actief !== comment) { await wacht(400); try { actief.click(); } catch {} }
  return true;
}

export function startGebieden(api) {
  stopGebieden(api);
  const eerder = new Set(merken(api).map((a) => a.id));
  const el = document.createElement('div');
  el.id = BALK;
  el.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:100000;display:flex;align-items:center;gap:10px;padding:8px 12px;'
    + 'border-radius:8px;box-shadow:0 6px 22px rgba(0,0,0,.4);background:var(--theme-surface,#2b2d31);color:var(--theme-text,#e8e8e8);'
    + 'border:1px solid #dc2626;font:13px system-ui,Segoe UI,sans-serif;';
  const tekst = document.createElement('span');
  const wis = document.createElement('button');
  const stop = document.createElement('button');
  stop.textContent = 'Cancel';
  const stijl = 'font:inherit;padding:4px 14px;border-radius:5px;cursor:pointer;';
  wis.style.cssText = `${stijl}border:1px solid #dc2626;background:#dc2626;color:#fff;`;
  stop.style.cssText = `${stijl}border:1px solid var(--theme-border,#666);background:transparent;color:inherit;`;
  el.append(tekst, wis, stop);
  for (const e of ['pointerdown', 'mousedown', 'click', 'keydown']) el.addEventListener(e, (ev) => ev.stopPropagation());
  document.body.appendChild(el);

  const nieuw = () => merken(api).filter((a) => !eerder.has(a.id));
  const huidig = () => { try { return api.getCurrentPage?.(); } catch { return undefined; } };
  const ververs = () => {
    const n = nieuw();
    const hier = n.filter((a) => a.page === huidig()).length;
    tekst.textContent = n.length
      ? `${hier} area${hier === 1 ? '' : 's'} on this page${n.length > hier ? ` (${n.length - hier} on other pages)` : ''}. Drag more, or delete.`
      : 'Drag boxes over what to remove from the sheet.';
    wis.textContent = hier ? `Delete ${hier} area${hier === 1 ? '' : 's'}` : 'Delete';
    wis.disabled = hier === 0;
    wis.style.opacity = hier ? '1' : '.4';
    stop.textContent = n.length ? 'Cancel' : 'Done';
  };
  balk = { el, eerder, klok: setInterval(ververs, 300) };
  stop.addEventListener('click', () => stopGebieden(api, { wisNieuwe: true }));
  wis.addEventListener('click', async () => {
    const hier = nieuw().filter((a) => a.page === huidig());
    if (!hier.length) return;
    // The sheet's own colour, so it looks blank there, as if it was never drawn.
    try {
      const kleuren = await Promise.all(hier.map((a) => achtergrond(api, a.page, { x: a.x, y: a.y, width: a.width, height: a.height })));
      api.applyAnnotationBatch(hier.map((a, i) => ({ op: 'update', id: a.id, changes: { overlayColor: kleuren[i] } })));
      api.redrawAnnotations?.();
    } catch (e) { console.warn('[seed43] delete areas:', e); }
    const gelukt = await pasToe(api);
    if (!gelukt) tekst.textContent = 'Press Apply on the Comment tab to remove the areas.';
    else if (!nieuw().length) stopGebieden(api);
  });
  try { api.setTool('redaction'); } catch (e) { console.warn('[seed43] redaction tool:', e); }
  ververs();
}

// ── Pick: click a line of text or an arrow on the page ──────────────────

let kies = null;

export function stopKiezen() {
  const k = kies;
  if (!k) return;
  kies = null;
  clearInterval(k.klok);
  for (const e of k.luisteraars) document.removeEventListener(e[0], e[1], true);
  k.el.remove();
  try { teken(null); } catch {}
}

export function startKiezen(api, { verplaats = false } = {}) {
  stopKiezen();
  stopGebieden(api);
  const el = document.createElement('div');
  el.id = 'seed43-wissen-kies';
  el.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:100000;display:flex;align-items:center;gap:10px;padding:8px 12px;'
    + 'border-radius:8px;box-shadow:0 6px 22px rgba(0,0,0,.4);background:var(--theme-surface,#2b2d31);color:var(--theme-text,#e8e8e8);'
    + 'border:1px solid #dc2626;font:13px system-ui,Segoe UI,sans-serif;';
  const tekst = document.createElement('span');
  const wis = document.createElement('button');
  const klaar = document.createElement('button');
  const stijl = 'font:inherit;padding:4px 14px;border-radius:5px;cursor:pointer;';
  wis.style.cssText = `${stijl}border:1px solid #dc2626;background:#dc2626;color:#fff;`;
  klaar.style.cssText = `${stijl}border:1px solid var(--theme-border,#666);background:transparent;color:inherit;`;
  klaar.textContent = 'Done';
  el.append(tekst, wis, klaar);
  for (const e of ['pointerdown', 'mousedown', 'click', 'keydown']) el.addEventListener(e, (ev) => ev.stopPropagation());
  document.body.appendChild(el);

  const k = { el, verplaats, page: 0, inhoud: null, geladen: 0, gekozen: [], hover: null, melding: '', luisteraars: [] };
  kies = k;
  const ververs = () => {
    const n = k.gekozen.length;
    tekst.textContent = k.melding || (n ? `${n} picked. Click more, or delete. Click a picked one to unpick it.` : 'Click text, an arrow, a shape or a markup, or drag a box round what to delete.');
    wis.textContent = n ? `Delete ${n}` : 'Delete';
    wis.disabled = n === 0;
    wis.style.opacity = n ? '1' : '.4';
  };
  const teker = () => {
    try {
      if (!k.page) { teken(null); return; }
      teken(k.page, (c, sc) => {
        c.save();
        c.lineWidth = 1.2 / sc;
        for (const g of k.gekozen) {
          c.fillStyle = 'rgba(220,38,38,.28)'; c.strokeStyle = '#dc2626';
          c.fillRect(g.doos.x, g.doos.y, g.doos.width, g.doos.height);
          c.strokeRect(g.doos.x, g.doos.y, g.doos.width, g.doos.height);
        }
        if (k.band) {
          c.strokeStyle = '#dc2626'; c.setLineDash([4 / sc, 3 / sc]);
          c.strokeRect(k.band.x, k.band.y, k.band.width, k.band.height);
        }
        if (k.hover) {
          c.strokeStyle = '#f59e0b'; c.setLineDash([3 / sc, 2 / sc]);
          c.strokeRect(k.hover.doos.x, k.hover.doos.y, k.hover.doos.width, k.hover.doos.height);
        }
        c.restore();
      });
    } catch {}
  };
  // The page's text and lines; asked again when the page changes.
  const laad = async (page) => {
    if (k.page === page && k.inhoud) return;
    k.page = page; k.inhoud = null; k.gekozen = []; k.hover = null;
    const nr = ++k.geladen;
    try {
      const i = await api.readPageContent(page);
      if (kies === k && nr === k.geladen) k.inhoud = i;
    } catch (e) { k.melding = 'The page could not be read.'; console.warn('[seed43] pick:', e); }
    ververs(); teker();
  };
  const alleAnn = () => { try { return api.getAnnotations?.() || []; } catch { return []; } };
  // Anything that is not text or joined lines (a picture, a logo, a filled shape):
  // look at the page itself around the click and take the ink that hangs together.
  const uitBeeld = async (p) => {
    let info = null;
    try { info = api.getPageInfo?.(p.page); if (info?.then) info = await info; } catch {}
    const W = info?.width, H = info?.height;
    if (!(W > 0 && H > 0)) return null;
    const zijde = Math.min(360, W, H), sc = 2;
    const rx = Math.min(Math.max(0, p.x - zijde / 2), W - zijde), ry = Math.min(Math.max(0, p.y - zijde / 2), H - zijde);
    const tegel = await api.renderPageTile(p.page, { x: rx, y: ry, width: zijde, height: zijde }, { scale: sc });
    const bmp = await createImageBitmap(tegel.blob);
    const cv = document.createElement('canvas');
    cv.width = bmp.width; cv.height = bmp.height;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
    cx.drawImage(bmp, 0, 0);
    const d = cx.getImageData(0, 0, cv.width, cv.height);
    const r = vlekOp(d.data, cv.width, cv.height, (p.x - rx) * sc, (p.y - ry) * sc, { gap: 4 });
    if (!r || r.tegroot) return r;
    return { doos: ruimer({ x: rx + r.doos.x / sc, y: ry + r.doos.y / sc, width: r.doos.width / sc, height: r.doos.height / sc }, 0.8) };
  };
  const onder = (e) => {
    const p = naarPagina(e);
    if (!p) return null;
    if (p.page !== k.page) { laad(p.page); return { p, treffer: null }; }
    if (!k.inhoud) return { p, treffer: null };
    if (!k.verplaats) {
      const an = annotatieOp(alleAnn(), p.page, p.x, p.y, Math.max(1.5, 3 / p.s));
      if (an) return { p, treffer: { soort: 'annotation', id: an.annotation.id, locked: !!an.annotation.locked, doos: an.doos } };
    }
    const t = tekstOp(k.inhoud.text, p.x, p.y, 1.5 / p.s);
    if (t) return { p, treffer: { soort: 'text', doos: ruimer(t.doos, 0.8), naam: t.item.text } };
    const v = vormOp(k.inhoud.edges, p.x, p.y, { marge: Math.max(1.5, 4 / p.s) });
    if (v?.tegroot) return { p, treffer: null, tegroot: true };
    if (v) return { p, treffer: { soort: 'shape', doos: ruimer(v.doos, 1) } };
    return { p, treffer: null };
  };
  const bijBeweging = (e) => {
    if (el.contains(e.target)) return;
    if (k.sleep) {
      const q = naarPagina(e);
      if (q && q.page === k.sleep.p.page) {
        k.band = { x: Math.min(k.sleep.p.x, q.x), y: Math.min(k.sleep.p.y, q.y), width: Math.abs(q.x - k.sleep.p.x), height: Math.abs(q.y - k.sleep.p.y) };
        k.hover = null; teker();
      }
      return;
    }
    const o = onder(e);
    const nieuw = o?.treffer || null;
    const oud = k.hover;
    if ((nieuw?.doos.x ?? null) !== (oud?.doos.x ?? null) || (nieuw?.doos.y ?? null) !== (oud?.doos.y ?? null)) { k.hover = nieuw; teker(); }
  };
  const bijDruk = (e) => {
    if (e.button !== 0 || el.contains(e.target)) return;
    const o = onder(e);
    if (!o) return;                       // not on the page: leave it to the app
    e.stopPropagation(); e.preventDefault();
    if (e.type !== 'pointerdown') return;
    k.sleep = { p: o.p, cx: e.clientX, cy: e.clientY, o };
    k.band = null;
  };
  const bijLos = (e) => {
    const sl = k.sleep;
    if (!sl) return;
    k.sleep = null;
    const band = k.band;
    k.band = null;
    e.stopPropagation(); e.preventDefault();
    k.melding = '';
    const zet = (t) => {
      const i = k.gekozen.findIndex((g) => g.doos.x === t.doos.x && g.doos.y === t.doos.y);
      if (i >= 0) k.gekozen.splice(i, 1); else k.gekozen.push(t);
    };
    // Dragged: everything inside the box is picked as one area.
    if (Math.hypot(e.clientX - sl.cx, e.clientY - sl.cy) > 6 && band && band.width > 1 && band.height > 1) {
      zet({ soort: 'area', doos: band });
      ververs(); teker();
      return;
    }
    const o = sl.o;
    if (o.treffer) zet(o.treffer);
    else {
      // Not text, not a small drawn shape: a picture or fill. Look at the page itself.
      k.melding = 'Looking...'; ververs();
      uitBeeld(o.p).then((r) => {
        if (kies !== k) return;
        k.melding = '';
        if (r?.doos) zet({ soort: 'picture', doos: r.doos });
        else k.melding = r?.tegroot ? 'That is part of a larger drawing. Use "Draw areas" for it.' : 'Nothing found there.';
        ververs(); teker();
      }).catch((err) => { console.warn('[seed43] pick picture:', err); k.melding = 'Could not read the page there.'; ververs(); });
      return;
    }
    ververs(); teker();
  };
  const stopAndere = (e) => { if (!el.contains(e.target) && naarPagina(e)) { e.stopPropagation(); e.preventDefault(); } };
  k.luisteraars = [['pointermove', bijBeweging], ['pointerdown', bijDruk], ['pointerup', bijLos], ['mousedown', stopAndere], ['mouseup', stopAndere], ['click', stopAndere],
    ['keydown', (e) => { if (e.key === 'Escape') stopKiezen(); }]];
  for (const e of k.luisteraars) document.addEventListener(e[0], e[1], true);
  k.klok = setInterval(() => {
    let nu = 0; try { nu = api.getCurrentPage?.() || 0; } catch {}
    if (nu && nu !== k.page) laad(nu);
  }, 400);

  klaar.addEventListener('click', stopKiezen);
  wis.addEventListener('click', async () => {
    if (!k.gekozen.length || !k.page) return;
    const ann = k.gekozen.filter((g) => g.soort === 'annotation');
    const pagina = k.gekozen.filter((g) => g.soort !== 'annotation');
    if (ann.length) {
      try { api.applyAnnotationBatch(wisOps(ann.map((g) => ({ id: g.id, locked: g.locked })))); api.redrawAnnotations?.(); }
      catch (e) { console.warn('[seed43] pick delete:', e); k.melding = 'Could not delete them.'; ververs(); return; }
    }
    k.gekozen = []; k.hover = null; teker();
    if (pagina.length) {
      const kleuren = await Promise.all(pagina.map((g) => achtergrond(api, k.page, g.doos)));
      const ops = pagina.map((g, i) => ({ op: 'create', annotation: {
        id: `s43-wis-${Date.now()}-${i}`, type: 'redaction', page: k.page,
        x: g.doos.x, y: g.doos.y, width: g.doos.width, height: g.doos.height, overlayColor: kleuren[i] } }));
      try { api.applyAnnotationBatch(ops); api.redrawAnnotations?.(); } catch (e) { console.warn('[seed43] pick delete:', e); k.melding = 'Could not mark them.'; ververs(); return; }
      const gelukt = await pasToe(api);
      if (!gelukt) { k.melding = 'Press Apply on the Comment tab to remove them.'; }
    }
    k.inhoud = null; k.page = 0;          // the page changed: read it again
    ververs();
    let nu = 0; try { nu = api.getCurrentPage?.() || 0; } catch {}
    if (nu) laad(nu);
  });
  try { api.setTool('select'); } catch {}
  ververs();
  const nu = (() => { try { return api.getCurrentPage?.() || 0; } catch { return 0; } })();
  if (nu) laad(nu);
}
