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

import { ringKleur, annotatieDoos, objectenInDozen } from './wissen-kies.js';

const BALK = 'seed43-wissen-balk';
let balk = null;
let behoud = true;          // Keep markups, remembered for the session
let rand = 2;               // Grow each area by this many points, so a line on the edge goes too

const merken = (api) => { try { return (api.getAnnotations?.() || []).filter((a) => a.type === 'redaction'); } catch { return []; } };

export function stopWissen(api, { wisNieuwe = false } = {}) {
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
  try { b.klaar?.(); } catch {}
}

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
async function ruimOpgevuld(api, page, dozen) {
  if (api.features?.pageObjects !== true || typeof api.readPageObjects !== 'function' || typeof api.removePageObjects !== 'function') return 0;
  const wacht = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let poging = 0; poging < 3; poging++) {
    try {
      try { await api.waitForPageAnnotations?.(page); } catch {}
      const r = await api.readPageObjects(page);
      const uit = objectenInDozen(r.objects, dozen);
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

export function startWissen(api, { klaar } = {}) {
  stopWissen(api);
  const eerder = new Set(merken(api).map((a) => a.id));
  const el = document.createElement('div');
  el.id = BALK;
  el.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:100000;display:flex;align-items:center;gap:10px;padding:8px 12px;'
    + 'border-radius:8px;box-shadow:0 6px 22px rgba(0,0,0,.4);background:var(--theme-surface,#2b2d31);color:var(--theme-text,#e8e8e8);'
    + 'border:1px solid #dc2626;font:13px system-ui,Segoe UI,sans-serif;max-width:720px;';
  const tekst = document.createElement('span');
  const label = document.createElement('label');
  label.style.cssText = 'display:inline-flex;align-items:center;gap:5px;white-space:nowrap;cursor:pointer;';
  const vink = document.createElement('input');
  vink.type = 'checkbox'; vink.checked = behoud;
  vink.addEventListener('change', () => { behoud = vink.checked; });
  label.title = 'On: only what is part of the PDF goes. Every markup, note and Seed43 element stays, even under a box. Off: markups under a box go too.';
  label.append(vink, 'Keep markups');
  const wis = document.createElement('button');
  const stop = document.createElement('button');
  const stijl = 'font:inherit;padding:4px 14px;border-radius:5px;cursor:pointer;';
  wis.style.cssText = `${stijl}border:1px solid #dc2626;background:#dc2626;color:#fff;`;
  stop.style.cssText = `${stijl}border:1px solid var(--theme-border,#666);background:transparent;color:inherit;`;
  const randLabel = document.createElement('label');
  randLabel.style.cssText = 'display:inline-flex;align-items:center;gap:5px;white-space:nowrap;';
  randLabel.title = 'Each area is made this many points bigger on every side before deleting, so a line that runs along its edge goes too. 0 = exactly the area you drew.';
  const randInv = document.createElement('input');
  randInv.type = 'number'; randInv.min = '0'; randInv.max = '20'; randInv.step = '0.5'; randInv.value = String(rand);
  randInv.style.cssText = 'width:52px;font:inherit;';
  randInv.addEventListener('change', () => { const v = Number(randInv.value); rand = Number.isFinite(v) ? Math.max(0, Math.min(20, v)) : 2; randInv.value = String(rand); });
  randLabel.append('Grow edges', randInv, 'pt');
  el.append(tekst, label, randLabel, wis, stop);
  for (const e of ['pointerdown', 'mousedown', 'click', 'keydown']) el.addEventListener(e, (ev) => ev.stopPropagation());
  document.body.appendChild(el);

  const nieuw = () => merken(api).filter((a) => !eerder.has(a.id));
  const huidig = () => { try { return api.getCurrentPage?.(); } catch { return undefined; } };
  const ververs = () => {
    const n = nieuw();
    const hier = n.filter((a) => a.page === huidig()).length;
    tekst.textContent = n.length
      ? `${hier} area${hier === 1 ? '' : 's'} on this page${n.length > hier ? ` (${n.length - hier} on other pages)` : ''}. Drag more, or delete.`
      : 'Drag boxes over what to delete from the PDF.';
    wis.textContent = hier ? `Delete ${hier} area${hier === 1 ? '' : 's'}` : 'Delete';
    wis.disabled = hier === 0;
    wis.style.opacity = hier ? '1' : '.4';
    stop.textContent = n.length ? 'Cancel' : 'Done';
  };
  balk = { el, eerder, klaar, klok: setInterval(ververs, 300) };
  stop.addEventListener('click', () => stopWissen(api, { wisNieuwe: true }));
  wis.addEventListener('click', async () => {
    const hier = nieuw().filter((a) => a.page === huidig());
    if (!hier.length) return;
    // A line along the edge of a box is only half under it: grow the boxes a little.
    const dozen = hier.map((a) => ({ x: a.x - rand, y: a.y - rand, width: a.width + 2 * rand, height: a.height + 2 * rand }));
    if (rand > 0) {
      try { api.applyAnnotationBatch(hier.map((a, i) => ({ op: 'update', id: a.id, changes: dozen[i] }))); api.redrawAnnotations?.(); } catch (e) { console.warn('[seed43] grow areas:', e); }
    }
    // The sheet's own colour, so it looks blank there, as if it was never drawn.
    try {
      const kleuren = await Promise.all(dozen.map((d) => achtergrond(api, huidig(), d)));
      api.applyAnnotationBatch(hier.map((a, i) => ({ op: 'update', id: a.id, changes: { overlayColor: kleuren[i] } })));
      api.redrawAnnotations?.();
    } catch (e) { console.warn('[seed43] delete areas:', e); }
    const pagina = huidig();
    const gelukt = behoud ? await pasBeschermd(api, pagina, dozen) : await pasToe(api);
    // The fill the redaction leaves would show in Edit as boxes to delete: take it out too.
    if (gelukt) tekst.textContent = 'Cleaning up…', await ruimOpgevuld(api, pagina, dozen);
    if (!gelukt) tekst.textContent = 'Press Apply on the Comment tab to remove the areas.';
    else if (!nieuw().length) stopWissen(api);
  });
  try { api.setTool('redaction'); } catch (e) { console.warn('[seed43] redaction tool:', e); }
  ververs();
}
