// Read area: click it, drag a box over text on the sheet (a scan, a note, a
// title block), and the OCR engine reads what is inside; a text box with that
// text is put on the page, the size of the box. Draw as many boxes as you like;
// Esc or Done stops.

import { paginaVlak, gebruikApi, volgBeeld } from '../edit/index.js';
import { leesGebied, pngVan } from './engine.js';
import { regelsVanWoorden, lettergrootteVoorRegels } from './tekst.js';
import { veldOcr } from '../koppeling.js';

const BALK = 'seed43-ocr-gebied-balk';
let actief = null;

export function stopOcrGebied() {
  const a = actief;
  if (!a) return;
  actief = null;
  try { a.opruimen(); } catch {}
}

export function startOcrGebied(api) {
  stopOcrGebied();
  gebruikApi(api);
  let sleep = null;           // { page, start:[x,y], nu:[x,y] }
  let bezig = 0;
  let melding = 'Drag a box over the text to read.';

  const el = document.createElement('div');
  el.id = BALK;
  el.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:2147483001;display:flex;align-items:center;gap:10px;padding:8px 12px;'
    + 'border-radius:8px;box-shadow:0 6px 22px rgba(0,0,0,.4);background:var(--theme-surface,#2b2d31);color:var(--theme-text,#e8e8e8);'
    + 'border:1px solid #2563eb;font:13px system-ui,Segoe UI,sans-serif;max-width:760px;';
  const tekst = document.createElement('span');
  const klaarKnop = document.createElement('button');
  klaarKnop.textContent = 'Done';
  klaarKnop.title = 'Stop reading areas';
  klaarKnop.style.cssText = 'font:inherit;padding:4px 10px;border:1px solid #6b7280;border-radius:6px;background:transparent;color:inherit;cursor:pointer;';
  klaarKnop.addEventListener('click', () => stopOcrGebied());
  el.append(tekst, klaarKnop);
  for (const e of ['pointerdown', 'mousedown', 'click', 'keydown']) el.addEventListener(e, (ev) => ev.stopPropagation());
  document.body.appendChild(el);

  const doek = document.createElement('canvas');
  doek.setAttribute('data-seed43', 'ocr-area');
  doek.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:2147482999;';
  document.body.appendChild(doek);
  const laag = document.createElement('div');
  laag.setAttribute('data-seed43', 'ocr-area-input');
  laag.style.cssText = 'position:fixed;inset:0;z-index:2147483000;cursor:crosshair;';
  const ribbon = document.querySelector('[aria-label="ribbon-container"], .ribbon-container, #ribbon');
  const boven = ribbon?.getBoundingClientRect?.().bottom || 0;
  if (boven > 0) laag.style.top = `${boven}px`;
  document.body.appendChild(laag);

  const maatDoek = () => {
    const dpr = window.devicePixelRatio || 1;
    doek.width = Math.round(window.innerWidth * dpr); doek.height = Math.round(window.innerHeight * dpr);
    doek.style.width = `${window.innerWidth}px`; doek.style.height = `${window.innerHeight}px`;
  };
  maatDoek();
  const toon = () => { tekst.textContent = bezig ? `Reading ${bezig} area${bezig > 1 ? 's' : ''}…` : melding; };
  const teken = () => {
    const ctx = doek.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, doek.width, doek.height);
    if (!sleep) return;
    const v = paginaVlak(undefined, undefined, sleep.page);
    if (!v) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const x = v.ox + Math.min(sleep.start[0], sleep.nu[0]) * v.s, y = v.oy + Math.min(sleep.start[1], sleep.nu[1]) * v.s;
    const w = Math.abs(sleep.nu[0] - sleep.start[0]) * v.s, h = Math.abs(sleep.nu[1] - sleep.start[1]) * v.s;
    ctx.fillStyle = 'rgba(37,99,235,.14)'; ctx.fillRect(x, y, w, h);
    ctx.setLineDash([6, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = '#2563eb'; ctx.strokeRect(x, y, w, h);
  };
  const punt = (e, page) => {
    laag.style.pointerEvents = 'none';
    try {
      const v = page ? paginaVlak(undefined, undefined, page) : paginaVlak(e.clientX, e.clientY);
      if (!v) return null;
      if (!page && (e.clientX < v.rect.left || e.clientX > v.rect.right || e.clientY < v.rect.top || e.clientY > v.rect.bottom)) return null;
      return { page: v.page, x: (e.clientX - v.ox) / v.s, y: (e.clientY - v.oy) / v.s, s: v.s };
    } finally { laag.style.pointerEvents = ''; }
  };

  laag.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const p = punt(e);
    if (!p) return;
    try { laag.setPointerCapture(e.pointerId); } catch {}
    sleep = { page: p.page, start: [p.x, p.y], nu: [p.x, p.y] };
    teken();
  });
  laag.addEventListener('pointermove', (e) => {
    if (!sleep) return;
    const p = punt(e, sleep.page);
    if (p) { sleep.nu = [p.x, p.y]; teken(); }
  });
  laag.addEventListener('pointerup', () => {
    const s = sleep;
    sleep = null; teken();
    if (!s) return;
    const v = paginaVlak(undefined, undefined, s.page);
    const rect = { x: Math.min(s.start[0], s.nu[0]), y: Math.min(s.start[1], s.nu[1]), width: Math.abs(s.nu[0] - s.start[0]), height: Math.abs(s.nu[1] - s.start[1]) };
    if (!v || rect.width * v.s < 8 || rect.height * v.s < 8) return;
    lees(s.page, rect);
  });
  laag.addEventListener('wheel', (e) => {
    laag.style.pointerEvents = 'none';
    document.elementFromPoint(e.clientX, e.clientY)?.dispatchEvent(new WheelEvent('wheel', e));
    laag.style.pointerEvents = '';
    e.preventDefault();
  }, { passive: false });

  const FIELD_MS = 30000;
  const metLimiet = (belofte, ms) => new Promise((ok, fout) => {
    const t = setTimeout(() => fout(new Error('timed out')), ms);
    belofte.then((v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); fout(e); });
  });

  async function lees(page, rect) {
    bezig++; toon();
    try {
      let gelezen = null, fontSize = 0, via = 'Paddle OCR', veldMis = false;
      // Field's reader first, only while it is connected with a licence; any failure falls back to Paddle.
      const dienst = veldOcr();
      if (dienst) {
        try {
          const tegel = await pngVan(api, page, rect);
          const t = await metLimiet(Promise.resolve(dienst.lees(tegel.blob, {})), FIELD_MS);
          if (typeof t !== 'string') throw new Error('no text answer');
          gelezen = t.trim(); via = 'Field';
          fontSize = lettergrootteVoorRegels(rect.height, gelezen.split('\n').length);
        } catch (e) { console.warn('[seed43] Field OCR, using Paddle:', e); veldMis = true; gelezen = null; }
      }
      if (gelezen === null) {
        const woorden = await leesGebied(api, page, rect);
        const r = regelsVanWoorden(woorden);
        gelezen = r.tekst;
        // Text about as tall as the words it came from.
        fontSize = Math.max(6, Math.min(48, Math.round(r.hoogte * 0.8 * 2) / 2));
      }
      if (!gelezen) { melding = 'No text found in that box.'; return; }
      await api.waitForPageAnnotations?.(page);
      await api.applyAnnotationBatch([{
        op: 'create',
        annotation: { type: 'textbox', page, ...rect, text: gelezen, fontSize, color: '#000000', fillColor: '#ffffff' },
      }]);
      melding = via === 'Field'
        ? 'Text box added (read by Field). Check it: that reader can misread a character. Drag another box, or Done.'
        : `${veldMis ? 'Field not available, read with Paddle OCR. ' : ''}Text box added. Drag another box, or Done.`;
    } catch (e) {
      console.warn('[seed43] read area:', e);
      melding = `Could not read it: ${String(e?.message || e).slice(0, 90)}`;
    } finally { bezig--; toon(); }
  }

  const toets = (e) => {
    if (/input|textarea|select/i.test(e.target?.tagName || '') || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stopOcrGebied(); }
  };
  window.addEventListener('keydown', toets, true);
  window.addEventListener('resize', maatDoek);
  const uit = [volgBeeld(() => teken())];
  const docId = () => { try { return api.getDocumentInfo?.()?.id ?? null; } catch { return null; } };
  const start = docId();
  const klok = setInterval(() => { if (docId() !== start) stopOcrGebied(); }, 400);
  toon();

  actief = {
    opruimen() {
      clearInterval(klok);
      for (const u of uit) { try { u(); } catch {} }
      window.removeEventListener('keydown', toets, true);
      window.removeEventListener('resize', maatDoek);
      el.remove(); doek.remove(); laag.remove();
    },
  };
}
