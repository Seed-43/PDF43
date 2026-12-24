// Edit: mark things on the sheet itself, then Delete or Move them. Deleted is
// gone for good: not hidden, not covered, not in the saved file.
//
// Click a line, text or picture to mark it, or drag a box (or click the
// corners of any outline with Shape) to mark an area. Everything that will go
// shows in red before anything happens; Delete then removes it, on every page
// with marks, as one undo step. Markups and Seed43 elements are never touched.
//
// Lines that stick out of an area are cut at its edge or left whole ("At the
// edge"). Cutting, pictures and several pages at once need an Open PDF Studio
// with api.clearPageAreas; without it only whole things go, page by page.

import { ringKleur } from './wissen-kies.js';
import { paginaVlak, gebruikApi, volgBeeld, startVerplaatsen } from './edit/index.js';
import { pakObject, merkPlaatjes } from './edit/kiezen.js';
import { maakVersleepbaar, BALK_TEKST } from './edit/balk.js';
import { laatSchuiven, overBlad } from './edit/schuiven.js';
import { rechthoek, omlijsting, binnen, puntBij, verschuif } from './wissen-vorm.js';
import { maakPlan, tel, voorApp, sleutel, isWit } from './wissen-plan.js';
import { gronden, randKleuren, beeldGronden } from './wissen-grond.js';

const BALK = 'seed43-wissen-balk';
const OPSLAG = 'seed43.wissenRand';
const TOL_PX = 5;            // how near a line a click must be, in screen pixels
const ROOD = '#dc2626', BLAUW = '#2563eb', ORANJE = '#f59e0b';
let sessie = null;

export const isWissenAan = () => !!sessie;
export const kanWissen = (api) => api?.features?.pageObjects === true && typeof api.readPageObjects === 'function' && typeof api.removePageObjects === 'function';
/** Cutting at the edge, pictures, several pages in one step. */
export const kanKnippen = (api) => api?.features?.clearPageAreas === true && typeof api.clearPageAreas === 'function';

/** The sheet's own background colour round a box on a page, or white. */
export async function achtergrond(api, page, doos) {
  return (await leesRand(api, page, doos))?.kleur ?? '#ffffff';
}

/** The sheet round a box: its colour there, and `lees` for the colour at a page point. Null when it cannot be read. */
async function leesRand(api, page, doos) {
  try {
    let info = api.getPageInfo?.(page); if (info?.then) info = await info;
    const W = info?.width, H = info?.height;
    if (!(W > 0 && H > 0)) return null;
    const pad = 4, sc = 2;
    const rx = Math.max(0, Math.floor(doos.x - pad)), ry = Math.max(0, Math.floor(doos.y - pad));
    const rw = Math.min(W - rx, Math.ceil(doos.width + 2 * pad)), rh = Math.min(H - ry, Math.ceil(doos.height + 2 * pad));
    if (rw < 2 || rh < 2) return null;
    const tegel = await api.renderPageTile(page, { x: rx, y: ry, width: rw, height: rh }, { scale: sc });
    const bmp = await createImageBitmap(tegel.blob);
    const cv = document.createElement('canvas');
    cv.width = bmp.width; cv.height = bmp.height;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
    cx.drawImage(bmp, 0, 0);
    const d = cx.getImageData(0, 0, cv.width, cv.height);
    const kleur = ringKleur(d.data, cv.width, cv.height,
      { x: (doos.x - rx) * sc, y: (doos.y - ry) * sc, width: doos.width * sc, height: doos.height * sc }, 3);
    const lees = (x, y) => {
      const px = Math.floor((x - rx) * cv.width / rw), py = Math.floor((y - ry) * cv.height / rh);
      if (px < 0 || py < 0 || px >= cv.width || py >= cv.height) return null;
      const i = (py * cv.width + px) * 4;
      return [d.data[i], d.data[i + 1], d.data[i + 2]];
    };
    return { kleur, lees };
  } catch { return null; }
}

/**
 * The areas for the app for one outline: the outline itself in the colour of
 * the sheet round it, then each other background it lies partly on, in its own.
 */
export function gebiedenVoor(vorm, kruist, rand) {
  // The sheet's own colour goes back only where a coloured ground is cut away.
  const grond = kruist.some(({ obj }) => obj.kind === 'path' && obj.fill);
  const lijst = grond && rand?.lees ? gronden(vorm, kruist) : [];
  const { rest, per } = lijst.length ? randKleuren(vorm, lijst, rand.lees) : { rest: null, per: [] };
  // Backgrounds in a picture: the app gives its pixels one colour, so the others are painted over it.
  const beeld = !lijst.length && rand?.lees && kruist.some(({ obj }) => obj.kind === 'image') ? beeldGronden(vorm, rand.lees) : null;
  const fill = beeld?.fill ?? rest ?? rand?.kleur ?? '#ffffff';
  const uit = [{ polygon: vorm, fill, patch: grond && !isWit(fill) }];
  for (const d of beeld?.delen || []) uit.push({ ...d, patch: true });
  lijst.forEach(({ polygon }, i) => {
    if (per[i] && (per[i] !== fill || uit.length > 1)) uit.push({ polygon, fill: per[i], patch: true });
  });
  return uit;
}

export function foutTekst(e) {
  const c = String(e?.code || '');
  if (c === 'PAGE_OBJECTS_STALE') return 'The sheet changed meanwhile, so nothing was deleted. Check what is red and press Delete again.';
  if (c === 'PAGE_OBJECTS_FONT_UNKNOWN') return 'Nothing deleted: one of the texts uses a font that cannot be measured, so the text beside it would move.';
  if (c === 'PAGE_OBJECTS_TEXT_EDITS') return 'Nothing deleted: save the PDF first, it has text edits that are not saved yet.';
  if (c.startsWith('REDACTION_UNSUPPORTED')) return 'Nothing deleted: something at the edge of an area cannot be cut. Choose "Leave whole", or draw the area round it.';
  return `Nothing deleted: ${e?.detail && typeof e.detail === 'string' ? e.detail : e?.message || e}`;
}

/**
 * Delete what is marked. `paginas`: [{ page, objecten, revisie, vormen, los }].
 * `knip`: cut at the edge of the areas. Returns how many things went.
 */
export async function verwijder(api, paginas, knip) {
  const metKnip = knip && kanKnippen(api);
  const werk = paginas.map((p) => ({ ...p, plan: maakPlan(p.objecten, p.vormen, p.los) }));
  let n = 0;
  if (kanKnippen(api)) {
    const maak = async (snij) => {
      const lijst = [];
      for (const { page, plan, vormen } of werk) {
        const areas = [];
        if (snij) for (const v of vormen) areas.push(...gebiedenVoor(v, plan.kruist, await leesRand(api, page, omlijsting(v))));
        // Picture pixels get the first area's colour on the whole page, so an area with another one is painted.
        if (plan.kruist.some(({ obj }) => obj.kind === 'image')) for (const a of areas) if (a.fill !== areas[0].fill) a.patch = true;
        const remove = voorApp(plan.weg);
        if (remove.length || areas.length) lijst.push({ page, remove, areas });
      }
      return lijst;
    };
    const revision = paginas[0]?.revisie;
    const kruist = werk.some(({ plan }) => plan.kruist.length);
    n = werk.reduce((t, { plan }) => t + tel(plan.weg) + (metKnip ? tel(plan.kruist.filter((w) => !w.obj.grond)) : 0), 0);
    try {
      await api.clearPageAreas(await maak(metKnip), { revision });
    } catch (e) {
      // Nothing sticks out, so there is nothing that must be cut: the whole things can still go.
      if (!metKnip || kruist || !n || !String(e?.code || '').startsWith('REDACTION_UNSUPPORTED')) throw e;
      await api.clearPageAreas(await maak(false), { revision });
    }
    return n;
  }
  let revision = paginas[0]?.revisie;
  for (const { page, plan } of werk) {
    if (!plan.weg.length) continue;
    const r = await api.removePageObjects(page, voorApp(plan.weg), { revision });
    revision = r?.revision ?? revision;
    n += tel(plan.weg);
  }
  return n;
}

export function stopWissen() {
  const b = sessie;
  if (!b) return;
  sessie = null;
  try { b.opruimen(); } catch {}
  try { b.klaar?.(); } catch {}
}

export function startWissen(api, { klaar } = {}) {
  stopWissen();
  if (!kanWissen(api) || !api.getDocumentInfo?.()) return false;
  gebruikApi(api);
  const knipKan = kanKnippen(api);
  let knip = knipKan;
  try { if (localStorage.getItem(OPSLAG) === 'heel') knip = false; } catch {}
  const gebieden = [];          // { page, pts, rect }
  const paginas = new Map();    // page -> { objecten, revisie, los:Set, klaar }
  let sel = -1;
  let modus = 'rect';           // 'rect' (click, drag boxes) | 'vorm' (click the corners of an outline)
  let nieuwVorm = null;         // { page, pts, nu } while an outline is being clicked
  let sleep = null;
  let hover = null;             // { page, obj, sub }
  let bezig = false;
  let melding = '';

  // ── The bar ──
  const el = document.createElement('div');
  el.id = BALK;
  el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);z-index:2147483001;display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:5px 8px 5px 12px;'
    + 'border-radius:10px;box-shadow:0 4px 16px rgba(0,0,0,.25);background:#fff;color:#222;border:1px solid #c8ccd1;font:13px system-ui,Segoe UI,sans-serif;max-width:94vw;box-sizing:border-box;';
  const tekst = document.createElement('span');
  tekst.style.cssText = BALK_TEKST;
  tekst.setAttribute('role', 'status');
  const KNOP = 'font:inherit;padding:4px 10px;border:1px solid #c8ccd1;border-radius:7px;background:#f5f5f5;color:inherit;cursor:pointer;white-space:nowrap;';
  const knop = (t, titel, fn) => { const k = document.createElement('button'); k.type = 'button'; k.textContent = t; k.title = titel; k.style.cssText = KNOP; k.addEventListener('click', () => { fn(); k.blur(); }); return k; };
  const bRect = knop('Click or box', 'Click a line, text or picture, or drag a box round things', () => { nieuwVorm = null; modus = 'rect'; wijzig(); });
  const bVorm = knop('Shape', 'Click the corners of any outline; double-click, Enter or the first point closes it', () => { sel = -1; modus = 'vorm'; wijzig(); });
  const randLabel = document.createElement('label');
  randLabel.style.cssText = 'display:inline-flex;align-items:center;gap:5px;white-space:nowrap;';
  const randKeuze = document.createElement('select');
  randKeuze.style.cssText = 'font:inherit;padding:3px 4px;border:1px solid #c8ccd1;border-radius:7px;background:#fff;color:#222;';
  for (const [v, t] of [['knip', 'Cut lines'], ['heel', 'Leave whole']]) { const o = document.createElement('option'); o.value = v; o.textContent = t; randKeuze.appendChild(o); }
  randKeuze.value = knip ? 'knip' : 'heel';
  randKeuze.disabled = !knipKan;
  randKeuze.addEventListener('change', () => { knip = randKeuze.value === 'knip'; try { localStorage.setItem(OPSLAG, randKeuze.value); } catch {} randKeuze.blur(); melding = ''; wijzig(); });
  randLabel.title = knipKan ? 'What to do with lines that stick out of an area' : 'Cutting at the edge needs a newer Open PDF Studio';
  randLabel.append('At the edge', randKeuze);
  const wis = knop('Delete', 'Take everything red off the sheet (Delete key)', () => uitvoeren());
  const schuif = knop('Move', 'Drag what is marked to a new place (M)', () => naarVerplaatsen());
  const stop = knop('Close', 'Leave Edit (Esc)', () => stopWissen());
  el.append(tekst, bRect, bVorm, randLabel, wis, schuif, stop);
  for (const e of ['pointerdown', 'mousedown', 'click']) el.addEventListener(e, (ev) => ev.stopPropagation());
  document.body.appendChild(el);

  // ── The layers over the sheet ──
  const doek = document.createElement('canvas');
  doek.setAttribute('data-seed43', 'delete-area');
  doek.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:2147482999;';
  document.body.appendChild(doek);
  const laag = document.createElement('div');
  laag.setAttribute('data-seed43', 'delete-area-input');
  laag.style.cssText = 'position:fixed;inset:0;z-index:2147483000;cursor:crosshair;touch-action:none;';
  const ribbon = document.querySelector('[aria-label="ribbon-container"], .ribbon-container, #ribbon');
  const boven = ribbon?.getBoundingClientRect?.().bottom || 0;
  if (boven > 0) laag.style.top = `${boven}px`;
  const losBalk = maakVersleepbaar(el, tekst, 'seed43.wissenBalk', Math.round(boven) + 32);
  document.body.appendChild(laag);

  const huidig = () => { try { return api.getCurrentPage?.() || 1; } catch { return 1; } };
  const documentInfo = () => { try { return api.getDocumentInfo?.() || {}; } catch { return {}; } };
  const docId = documentInfo().id ?? null;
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

  // ── What is on the page ──
  const lezen = new Map();
  /** The objects of a page, read again when the document changed since. */
  async function lees(page) {
    const rev = documentInfo().revision ?? null;
    const al = paginas.get(page);
    if (al && al.revisie === rev) return al;
    const sl = `${page}|${rev}`;
    if (lezen.has(sl)) return lezen.get(sl);
    const werk = (async () => {
      const r = await api.readPageObjects(page, { images: knipKan });
      const maat = await Promise.resolve(api.getPageInfo?.(page)).catch(() => null);
      const p = { objecten: merkPlaatjes(r.objects || [], maat?.width, maat?.height), revisie: r.revision ?? rev, los: new Set(), plan: null };
      if (sessie === zelf) { paginas.set(page, p); if (hover?.page === page) hover = null; wijzig(); }
      return p;
    })().finally(() => lezen.delete(sl));
    lezen.set(sl, werk);
    return werk;
  }
  const leesStil = (page) => { lees(page).catch((e) => { melding = `Could not read the sheet: ${e?.message || e}`; ververs(); }); };
  const vormenOp = (page) => {
    const v = gebieden.filter((g) => g.page === page).map((g) => g.pts);
    if (sleep?.kind === 'nieuw' && sleep.doos && sleep.page === page) v.push(rechthoek(...sleep.start, ...sleep.nu));
    return v;
  };
  const gemerkt = () => [...new Set([...gebieden.map((g) => g.page), ...[...paginas].filter(([, p]) => p.los.size).map(([n]) => n)])].sort((a, b) => a - b);
  const plannen = new Map();     // page -> plan, worked out again after each change
  const planVan = (page) => {
    if (!plannen.has(page)) { const p = paginas.get(page); plannen.set(page, p ? maakPlan(p.objecten, vormenOp(page), p.los) : null); }
    return plannen.get(page);
  };

  // ── Drawing ──
  const baan = (ctx, P) => { ctx.beginPath(); P.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); };
  /** One object in a colour, in page points (the context is scaled by s). */
  const tekenObject = (ctx, s, { obj, subs }, kleur) => {
    ctx.strokeStyle = ctx.fillStyle = kleur;
    if (obj.kind !== 'path') {
      baan(ctx, obj.quad); ctx.globalAlpha = 0.28; ctx.fill(); ctx.globalAlpha = 1; ctx.lineWidth = 1 / s; ctx.stroke();
      return;
    }
    ctx.beginPath();
    for (const sp of obj.subpaths) {
      if (subs && !subs.includes(sp.index)) continue;
      let vx = null, vy = null;
      for (const [x1, y1, x2, y2] of sp.segments) { if (x1 !== vx || y1 !== vy) ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); vx = x2; vy = y2; }
    }
    if (obj.fill) { ctx.globalAlpha = 0.28; ctx.fill('evenodd'); ctx.globalAlpha = 1; }
    ctx.lineWidth = Math.max(1.6 / s, (obj.stroke ? obj.lineWidth || 0 : 0) + 0.8 / s);
    ctx.stroke();
  };
  const teken = () => {
    const ctx = doek.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, doek.width, doek.height);
    const zien = new Set([...gemerkt(), ...(hover ? [hover.page] : []), ...(sleep?.page ? [sleep.page] : [])]);
    for (const page of zien) {
      const v = vlakVan(page);
      if (!v) continue;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.beginPath(); ctx.rect(v.rect.left, v.rect.top, v.rect.width, v.rect.height); ctx.clip();
      ctx.setTransform(dpr * v.s, 0, 0, dpr * v.s, dpr * v.ox, dpr * v.oy);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const plan = planVan(page);
      if (plan) {
        for (const w of plan.weg) tekenObject(ctx, v.s, w, ROOD);
        if (knip && plan.kruist.length) {
          ctx.save();
          ctx.beginPath();
          for (const pts of vormenOp(page)) { pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); }
          ctx.clip();
          // The paper itself is cut too, but painting it red would hide what matters.
          for (const w of plan.kruist) if (!w.obj.grond) tekenObject(ctx, v.s, w, ROOD);
          ctx.restore();
        }
      }
      if (hover?.page === page && !sleep) {
        const bij = hover.stuk ? null : hover.obj.groep;
        for (const o of bij ? paginas.get(page).objecten.filter((x) => bij.includes(x.id)) : [hover.obj]) tekenObject(ctx, v.s, { obj: o, subs: hover.sub == null ? null : [hover.sub] }, ORANJE);
      }
      ctx.restore();
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    gebieden.forEach((g, i) => {
      const v = vlakVan(g.page);
      if (!v) return;
      const P = g.pts.map((p) => scherm(v, p));
      baan(ctx, P);
      ctx.fillStyle = 'rgba(220,38,38,.07)'; ctx.fill();
      ctx.lineWidth = i === sel ? 2 : 1.5; ctx.setLineDash([7, 4]);
      ctx.strokeStyle = i === sel ? BLAUW : ROOD; ctx.stroke(); ctx.setLineDash([]);
      if (i !== sel || bezig) return;
      ctx.fillStyle = '#fff'; ctx.strokeStyle = BLAUW;
      for (const p of P) { ctx.fillRect(p[0] - 4, p[1] - 4, 8, 8); ctx.strokeRect(p[0] - 4, p[1] - 4, 8, 8); }
      const k = kruisPos(i);
      if (!k) return;
      ctx.beginPath(); ctx.arc(k[0], k[1], 9, 0, Math.PI * 2); ctx.fillStyle = '#4b5563'; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.beginPath();
      ctx.moveTo(k[0] - 3.5, k[1] - 3.5); ctx.lineTo(k[0] + 3.5, k[1] + 3.5); ctx.moveTo(k[0] + 3.5, k[1] - 3.5); ctx.lineTo(k[0] - 3.5, k[1] + 3.5); ctx.stroke();
    });
    if (nieuwVorm) {
      const v = vlakVan(nieuwVorm.page);
      if (v) {
        const P = nieuwVorm.pts.map((p) => scherm(v, p));
        if (nieuwVorm.nu) P.push(scherm(v, nieuwVorm.nu));
        ctx.beginPath(); P.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        ctx.lineWidth = 2; ctx.strokeStyle = ROOD; ctx.setLineDash([7, 4]); ctx.stroke(); ctx.setLineDash([]);
        nieuwVorm.pts.forEach((p, i) => { const q = scherm(v, p); ctx.beginPath(); ctx.arc(q[0], q[1], i === 0 && nieuwVorm.pts.length >= 3 ? 6 : 3.5, 0, Math.PI * 2); ctx.fillStyle = i === 0 ? BLAUW : ROOD; ctx.fill(); });
      }
    }
    if (sleep?.kind === 'nieuw' && sleep.doos) {
      const v = vlakVan(sleep.page);
      if (v) {
        const a = scherm(v, sleep.start), b = scherm(v, sleep.nu);
        ctx.lineWidth = 1.5; ctx.setLineDash([7, 4]); ctx.strokeStyle = ROOD; ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); ctx.setLineDash([]);
      }
    }
  };

  /** How many things are marked: { n, geknipt, paginas, leest }. */
  const stand = () => {
    const pag = gemerkt();
    let n = 0, geknipt = 0, over = 0, leest = false, grond = false;
    for (const page of pag) {
      const plan = planVan(page);
      if (!plan) { leest = true; continue; }
      n += tel(plan.weg);
      // The paper (a page-wide picture or fill) is not counted as a thing.
      const papier = (w) => w.obj.grond;
      const ding = plan.kruist.filter((w) => !papier(w));
      if (knip) { geknipt += tel(ding); grond ||= plan.kruist.some((w) => papier(w) && w.obj.kind === 'image'); } else over += tel(ding);
    }
    return { n: n + geknipt, geknipt, over, grond, paginas: pag.length, leest };
  };
  const ververs = () => {
    const s = stand();
    const ding = (k) => `${k} thing${k === 1 ? '' : 's'}`;
    let t = melding;
    if (!t && nieuwVorm) t = `Click the corners (${nieuwVorm.pts.length}). Double-click, Enter or the first point closes it.`;
    if (!t && modus === 'vorm') t = 'Click the first corner of the outline.';
    if (!t && s.leest) t = 'Reading the sheet…';
    if (!t && s.paginas) {
      t = s.n ? `${ding(s.n)} marked${s.paginas > 1 ? ` on ${s.paginas} pages` : ''}${s.geknipt ? `. Delete cuts ${s.geknipt} at the edge` : ''}.` : s.grond ? 'Nothing separate here.' : 'Nothing in the area to delete.';
      if (s.grond) t += ' The picture under it is cleared there too.';
      if (s.over) t += ` ${ding(s.over)} sticking out stay${s.over === 1 ? 's' : ''}.`;
    }
    if (!t) t = 'Click things or drag a box, then Delete or Move. Markups stay.';
    if (tekst.textContent !== t) tekst.textContent = t;
    const label = s.n ? `Delete ${s.n}` : 'Delete';
    if (wis.textContent !== label) wis.textContent = label;
    const kan = (s.n > 0 || s.grond) && !bezig;
    wis.disabled = !kan;
    wis.style.cssText = `${KNOP}min-width:96px;background:${ROOD};border-color:${ROOD};color:#fff;opacity:${kan ? 1 : 0.45};`;
    schuif.disabled = !s.n || bezig;
    schuif.style.opacity = schuif.disabled ? 0.45 : 1;
    for (const [b, aan] of [[bRect, modus === 'rect'], [bVorm, modus === 'vorm']]) { b.style.background = aan ? '#dbeafe' : '#f5f5f5'; b.setAttribute('aria-pressed', String(aan)); }
    laag.style.cursor = bezig ? 'progress' : hover && modus === 'rect' ? 'pointer' : 'crosshair';
  };
  const wijzig = () => { plannen.clear(); teken(); ververs(); };
  let gepland = 0;
  const straks = () => { if (!gepland) gepland = requestAnimationFrame(() => { gepland = 0; if (sessie === zelf) wijzig(); }); };
  const verwijderSel = () => { if (sel >= 0) { gebieden.splice(sel, 1); sel = -1; wijzig(); } };

  // ── Outline: closing ──
  const sluit = () => {
    const v = nieuwVorm;
    if (!v) return;
    const pts = v.pts.filter((p, i) => i === 0 || Math.hypot(p[0] - v.pts[i - 1][0], p[1] - v.pts[i - 1][1]) > 0.5);
    nieuwVorm = null;
    if (pts.length >= 3 && Math.abs(oppervlakteVan(pts)) > 1) {
      gebieden.push({ page: v.page, pts, rect: false });
      sel = gebieden.length - 1;
    } else melding = 'An outline needs at least three corners.';
    modus = 'rect';
    wijzig();
    leesStil(v.page);
  };
  const oppervlakteVan = (pts) => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

  // ── Pointer ──
  laag.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || bezig) return;
    e.preventDefault();
    melding = '';
    const p = punt(e);
    if (!p) { sel = -1; wijzig(); return; }
    leesStil(p.page);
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
    sleep = { kind: 'nieuw', page: p.page, start: [p.x, p.y], nu: [p.x, p.y], doos: false, alt: e.altKey, s: p.s };
    wijzig();
  });
  laag.addEventListener('pointermove', (e) => {
    if (bezig) return;
    if (nieuwVorm) {
      const p = punt(e, nieuwVorm.page);
      if (p) { nieuwVorm.nu = [p.x, p.y]; teken(); }
      return;
    }
    if (!sleep) {
      const p = modus === 'rect' ? punt(e) : null;
      const pg = p && paginas.get(p.page);
      if (p && !pg) leesStil(p.page);
      const inGebied = p && gebieden.some((g) => g.page === p.page && binnen(g.pts, p.x, p.y));
      const h = pg && !inGebied ? pakObject(pg.objecten, p.x, p.y, TOL_PX / p.s, e.altKey) : null;
      if (h?.obj !== hover?.obj || h?.sub !== hover?.sub || (h && e.altKey !== hover.stuk)) { hover = h ? { page: p.page, stuk: e.altKey, ...h } : null; teken(); ververs(); }
      return;
    }
    const p = punt(e, sleep.page);
    if (!p) return;
    if (sleep.kind === 'nieuw') {
      sleep.nu = [p.x, p.y];
      if (!sleep.doos && Math.hypot(p.x - sleep.start[0], p.y - sleep.start[1]) * p.s > 4) sleep.doos = true;
      if (!sleep.doos) return;
    } else if (sleep.kind === 'verplaats') gebieden[sel].pts = verschuif(sleep.orig, p.x - sleep.start[0], p.y - sleep.start[1]);
    else if (sleep.kind === 'punt') {
      const g = gebieden[sel];
      if (g.rect) g.pts = rechthoek(sleep.vast[0], sleep.vast[1], p.x, p.y);
      else g.pts = g.pts.map((q, i) => (i === sleep.h ? [p.x, p.y] : q));
    }
    straks();
  });
  laag.addEventListener('pointerup', async () => {
    const s = sleep;
    sleep = null;
    if (s?.kind === 'nieuw' && s.doos) {
      const v = vlakVan(s.page);
      const klein = !v || Math.abs(s.nu[0] - s.start[0]) * v.s < 4 || Math.abs(s.nu[1] - s.start[1]) * v.s < 4;
      if (!klein) { gebieden.push({ page: s.page, pts: rechthoek(s.start[0], s.start[1], s.nu[0], s.nu[1]), rect: true }); sel = gebieden.length - 1; hover = null; }
    } else if (s?.kind === 'nieuw') {
      let pg = null;
      try { pg = await lees(s.page); } catch { return; }
      if (sessie !== zelf || bezig) return;
      const h = pakObject(pg.objecten, s.start[0], s.start[1], TOL_PX / s.s, s.alt);
      if (h) {
        const k = sleutel(h.obj.id, h.sub);
        // A second click puts it back; the whole object and its pieces are not marked twice.
        const had = pg.los.has(k) || pg.los.has(h.obj.id);
        for (const x of [...pg.los]) if (x === k || x === h.obj.id || (h.sub == null && x.startsWith(`${h.obj.id}#`))) pg.los.delete(x);
        if (!had) pg.los.add(k);
        // A picture stored in strips is one picture (Alt: only the strip).
        if (!s.alt) for (const id of h.obj.groep || []) { if (had) pg.los.delete(id); else pg.los.add(id); }
      }
    }
    wijzig();
  });
  laag.addEventListener('pointercancel', () => { sleep = null; wijzig(); });
  laag.addEventListener('pointerleave', () => { if (hover && !sleep) { hover = null; teken(); } });
  laag.addEventListener('dblclick', (e) => { if (nieuwVorm) { e.preventDefault(); sluit(); } });
  laag.addEventListener('wheel', (e) => {
    laag.style.pointerEvents = 'none';
    document.elementFromPoint(e.clientX, e.clientY)?.dispatchEvent(new WheelEvent('wheel', e));
    laag.style.pointerEvents = '';
    e.preventDefault();
  }, { passive: false });
  laatSchuiven(laag);

  const wisMerken = () => { gebieden.length = 0; for (const p of paginas.values()) p.los.clear(); sel = -1; hover = null; };
  const toets = (e) => {
    if (/input|textarea|select/i.test(e.target?.tagName || '') || e.target?.isContentEditable || e.ctrlKey || e.metaKey) return;
    const pak = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === 'Escape') {
      pak();
      if (bezig) return;
      melding = '';
      if (nieuwVorm) { nieuwVorm = null; modus = 'rect'; wijzig(); }
      else if (gemerkt().length) { wisMerken(); wijzig(); }
      else stopWissen();
    } else if (e.key === 'Enter' && nieuwVorm) { pak(); sluit(); }
    else if (/^m$/i.test(e.key) && !nieuwVorm) { pak(); naarVerplaatsen(); }
    else if (e.key === 'Delete') { pak(); if (!nieuwVorm) uitvoeren(); }
    else if (e.key === 'Backspace') {
      pak();
      if (nieuwVorm) { nieuwVorm.pts.pop(); if (!nieuwVorm.pts.length) nieuwVorm = null; wijzig(); } else verwijderSel();
    }
  };
  window.addEventListener('keydown', toets, true);
  const cont = document.getElementById('pdf-container');
  const opnieuw = () => teken();
  cont?.addEventListener('scroll', opnieuw, { passive: true });
  const opMaat = () => { maatDoek(); wijzig(); };
  window.addEventListener('resize', opMaat);
  const uit = [];
  try { uit.push(api.onDocumentEvent('pageChanged', () => { leesStil(huidig()); wijzig(); })); } catch {}
  try { uit.push(api.onDocumentEvent('scaleChanged', () => setTimeout(wijzig, 60))); } catch {}
  uit.push(volgBeeld(() => teken()));
  uit.push(overBlad(laag, doek));
  // The marks belong to this document: another tab, or this one closed, ends
  // Delete. After an undo or another edit the sheet is read again; clicked
  // things are forgotten then (their ids changed), areas stay.
  const klok = setInterval(() => {
    const d = documentInfo();
    if ((d.id ?? null) !== docId) { stopWissen(); return; }
    if (bezig) return;
    const oud = [...paginas].filter(([, p]) => p.revisie !== (d.revision ?? null)).map(([n]) => n);
    if (!oud.length) return;
    for (const n of oud) paginas.delete(n);
    hover = null;
    melding = '';
    for (const n of new Set([huidig(), ...gebieden.map((g) => g.page)])) leesStil(n);
    wijzig();
  }, 400);

  // ── Move ──
  /** Whole things only: a line drawn as part of a bigger shape cannot move on its own. */
  function naarVerplaatsen() {
    if (bezig || sleep || nieuwVorm) return;
    if (!stand().n) { melding = 'Mark something first: click it, or drag a box round it.'; ververs(); return; }
    const nu = huidig();
    const page = gemerkt().includes(nu) ? nu : gemerkt()[0];
    const plan = page && planVan(page);
    if (!plan) return;
    const heel = plan.weg.filter((w) => !w.subs).map((w) => w.obj.id);
    if (!heel.length) { melding = 'Nothing here can move on its own: it is part of a bigger shape, or sticks out of the box. Click the whole thing instead.'; ververs(); return; }
    stopWissen();
    startVerplaatsen(api, { page, ids: heel }, () => startWissen(api, { klaar })).then(() => { try { klaar?.(); } catch {} });
  }

  // ── Delete ──
  async function uitvoeren() {
    const st = stand();
    if (bezig || sleep || st.leest || !(st.n || st.grond)) return;
    bezig = true; melding = 'Deleting…'; hover = null; wijzig();
    try {
      const rev = documentInfo().revision ?? null;
      const werk = [];
      for (const page of gemerkt()) {
        const p = paginas.get(page);
        // Clicked things of an older revision cannot be found again: show the sheet as it is now first.
        if (!p || p.revisie !== rev) { await lees(page); throw Object.assign(new Error('stale'), { code: 'PAGE_OBJECTS_STALE' }); }
        werk.push({ page, objecten: p.objecten, revisie: p.revisie, vormen: vormenOp(page), los: p.los });
      }
      const n = await verwijder(api, werk, knip);
      wisMerken();
      paginas.clear();
      melding = `${n ? `Deleted ${n} thing${n === 1 ? '' : 's'}` : 'Cleared'}. Ctrl+Z puts ${n > 1 ? 'them' : 'it'} back.`;
    } catch (err) {
      console.warn('[seed43] delete:', err);
      melding = foutTekst(err);
    } finally { bezig = false; }
    if (sessie !== zelf) return;
    wijzig();
    leesStil(huidig());
  }

  const zelf = {
    klaar,
    opruimen: () => {
      clearInterval(klok);
      losBalk();
      cancelAnimationFrame(gepland);
      window.removeEventListener('keydown', toets, true);
      window.removeEventListener('resize', opMaat);
      cont?.removeEventListener('scroll', opnieuw);
      for (const f of uit) { try { f(); } catch {} }
      el.remove(); doek.remove(); laag.remove();
    },
  };
  sessie = zelf;
  wijzig();
  leesStil(huidig());
  return true;
}
