// Move: move things that are part of the sheet (lines, text, symbols, a title
// block) to another place, exactly as drawn.
//
// The app can cut a box of a page as a vector snippet and paste it as an
// object that can be dragged. This tool drives that: you draw the box with the
// app's Vector snippet tool, then Move pastes the copy, removes the original
// from the page for good (a redaction) and puts the copy back in the same
// spot, selected, to drag where it goes. When done it is made part of the
// page on the next save.

import { pasBeschermd, achtergrond } from './wissen.js';

const BALK = 'seed43-verplaats-balk';
let balk = null;

/** The box of a snippet's source (PDF space) as a box in page points of the app. */
export function srcNaarApp(srcBox, pdfToAnnotation) {
  if (!srcBox) return null;
  // The app gives left/bottom/right/top; a box with x/y/width/height is taken too.
  const [l, b, r, t] = [srcBox.left ?? srcBox.x, srcBox.bottom ?? srcBox.y,
    srcBox.right ?? (srcBox.x + srcBox.width), srcBox.top ?? (srcBox.y + srcBox.height)];
  if (![l, b, r, t].every(Number.isFinite)) return null;
  const p = pdfToAnnotation(l, b), q = pdfToAnnotation(r, t);
  const x = Math.min(p.x, q.x), y = Math.min(p.y, q.y);
  return { x, y, width: Math.abs(q.x - p.x), height: Math.abs(q.y - p.y) };
}

const wacht = (ms) => new Promise((r) => setTimeout(r, ms));

async function klikRibbon(tab, id) {
  const actief = document.querySelector('.ribbon-tab.active, .ribbon-tab[aria-selected="true"]');
  const t = document.querySelector(`.ribbon-tab[data-tab="${tab}"]`);
  if (t && t !== actief) t.click();
  let knop = null;
  for (let i = 0; i < 30 && !(knop = document.getElementById(id)); i++) await wacht(50);
  if (!knop || knop.disabled) return { ok: false, actief };
  knop.click();
  return { ok: true, actief };
}

export function sluitVerplaats(api) {
  if (!balk) return;
  balk.remove();
  balk = null;
  try { api?.setTool?.('select'); } catch {}
}

export function openVerplaats(api) {
  sluitVerplaats();
  document.getElementById(BALK)?.remove();
  const el = document.createElement('div');
  el.id = BALK;
  el.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:100000;display:flex;align-items:center;gap:10px;padding:8px 12px;'
    + 'border-radius:8px;box-shadow:0 6px 22px rgba(0,0,0,.4);background:var(--theme-surface,#2b2d31);color:var(--theme-text,#e8e8e8);'
    + 'border:1px solid #2563eb;font:13px system-ui,Segoe UI,sans-serif;max-width:640px;';
  const tekst = document.createElement('span');
  const knop = document.createElement('button');
  const klaar = document.createElement('button');
  const stijl = 'font:inherit;padding:4px 14px;border-radius:5px;cursor:pointer;';
  knop.style.cssText = `${stijl}border:1px solid #2563eb;background:#2563eb;color:#fff;`;
  klaar.style.cssText = `${stijl}border:1px solid var(--theme-border,#666);background:transparent;color:inherit;`;
  knop.textContent = 'Move';
  klaar.textContent = 'Cancel';
  el.append(tekst, knop, klaar);
  for (const e of ['pointerdown', 'mousedown', 'click', 'keydown']) el.addEventListener(e, (ev) => ev.stopPropagation());
  document.body.appendChild(el);
  balk = el;

  let stap = 1, kopie = null;
  const vraag = () => {
    if (stap === 1) { tekst.textContent = 'Draw a box round what to move (two clicks: one corner, then the opposite), then press Move.'; knop.style.display = ''; klaar.textContent = 'Cancel'; }
    else { tekst.textContent = 'Drag the copy to where it goes. Press Done when it is in place.'; knop.style.display = 'none'; klaar.textContent = 'Done'; }
  };
  const meld = (t) => { tekst.textContent = t; };

  klaar.addEventListener('click', () => {
    if (stap === 2 && kopie) {
      try { api.applyAnnotationBatch([{ op: 'update', id: kopie, changes: { flattened: true } }]); } catch {}
    }
    sluitVerplaats(api);
  });

  knop.addEventListener('click', async () => {
    knop.disabled = true;
    try {
      const snippets = () => (api.getAnnotations?.() || []).filter((a) => a.type === 'vectorSnippet').map((a) => a.id);
      const eerder = new Set(snippets());
      const pagina = api.getCurrentPage?.() || 1;
      meld('Moving...');
      const r = await klikRibbon('drawing', 'btn-vector-snippet-paste');
      await wacht(250);
      const nieuw = (api.getAnnotations?.() || []).find((a) => a.type === 'vectorSnippet' && !eerder.has(a.id));
      if (!r.ok || !nieuw) {
        try { r.actief?.click?.(); } catch {}
        try { api.setTool('vectorSnippet'); } catch {}
        meld('Nothing copied yet. Draw the box first (two clicks), then press Move.');
        return;
      }
      let info = api.getPageInfo?.(nieuw.page || pagina);
      if (info?.then) info = await info;
      const box = info ? srcNaarApp(nieuw.srcBox, info.pdfToAnnotation) : null;
      if (!box || box.width < 1 || box.height < 1) {
        api.applyAnnotationBatch([{ op: 'delete', id: nieuw.id }]);
        meld('Could not find where that box was. Draw it again.');
        return;
      }
      const sleutel = `s43-versch-${Date.now()}`;
      const kleur = await achtergrond(api, nieuw.page || pagina, box);
      // The copy off the page while the original is removed, so the removal cannot touch it.
      api.applyAnnotationBatch([
        { op: 'update', id: nieuw.id, changes: { x: -3000, y: -3000 } },
        { op: 'create', annotation: { id: sleutel, type: 'redaction', page: nieuw.page || pagina,
          x: box.x, y: box.y, width: box.width, height: box.height, overlayColor: kleur } },
      ]);
      api.redrawAnnotations?.();
      const gelukt = await pasBeschermd(api, nieuw.page || pagina, [box], [nieuw.id]);
      await wacht(300);
      api.applyAnnotationBatch([{ op: 'update', id: nieuw.id, changes: { x: box.x, y: box.y } }]);
      api.redrawAnnotations?.();
      try { api.setTool('select'); } catch {}
      try { document.querySelector('.ribbon-tab[data-tab="seed43.main"], .ribbon-tab[data-tab="seed43"]')?.click(); } catch {}
      kopie = nieuw.id;
      stap = 2;
      vraag();
      if (!gelukt) tekst.textContent = 'The original was not removed: press Apply on the Comment tab. ' + tekst.textContent;
    } catch (e) {
      console.warn('[seed43] move:', e);
      meld('Could not move that. Draw the box again.');
    } finally { knop.disabled = false; }
  });

  try { api.setTool('vectorSnippet'); } catch {}
  vraag();
}
