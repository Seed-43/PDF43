// Which backgrounds an emptied area lies on. A box half on a blue room and
// half on cream paper must get blue back in the room and cream beside it, not
// one colour all over. Plain geometry, no page or app calls.

import { inVeelhoek } from './edit/kiezen.js';
import { oppervlakte, vergroot } from './wissen-vorm.js';

/** A fill is ground (not a thing on it) when at least this much of the area's edge lies on it, */
export const GROND_DEEL = 0.2;
/** or this much when the fill is broad: a room of which the area takes a corner. A wall or a beam is not. */
export const GROND_HOEK = 0.03;
const NET_BUITEN = 1.5;      // pt outside the edge: where the colours are read

/** Points spread evenly along a closed outline. */
export function langsRand(pts, aantal = 240) {
  const zijden = pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; return [p, q, Math.hypot(q[0] - p[0], q[1] - p[1])]; });
  const stap = zijden.reduce((t, z) => t + z[2], 0) / aantal;
  if (!(stap > 0)) return [];
  const uit = [];
  let over = stap / 2;
  for (const [p, q, l] of zijden) {
    for (; over < l; over += stap) uit.push([p[0] + (q[0] - p[0]) * over / l, p[1] + (q[1] - p[1]) * over / l]);
    over -= l;
  }
  return uit;
}

const draai = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Drops double points and points in the middle of a straight side. */
function schoon(pts) {
  let uit = pts.filter((p, i) => { const q = pts[(i + pts.length - 1) % pts.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.01; });
  uit = uit.filter((p, i) => Math.abs(draai(uit[(i + uit.length - 1) % uit.length], p, uit[(i + 1) % uit.length])) > 1e-4);
  return uit.length >= 3 && Math.abs(oppervlakte(uit)) > 0.05 ? uit : null;
}

/** Turns the same way at every corner, and goes round once. */
export function isBol(pts) {
  let teken = 0, som = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], c = pts[(i + 2) % pts.length];
    const k = draai(a, b, c);
    if (Math.abs(k) < 1e-9) continue;
    if (teken && Math.sign(k) !== teken) return false;
    teken = Math.sign(k);
    som += Math.atan2(k, (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]));
  }
  return teken !== 0 && Math.abs(som) < 2 * Math.PI + 0.01;
}

/** Do no two sides cross or lie on each other? The app refuses an outline that does. */
function isEnkelvoudig(pts) {
  const n = pts.length;
  const op = (a, b, p) => Math.abs(draai(a, b, p)) < 1e-6 && p[0] >= Math.min(a[0], b[0]) - 1e-6 && p[0] <= Math.max(a[0], b[0]) + 1e-6
    && p[1] >= Math.min(a[1], b[1]) - 1e-6 && p[1] <= Math.max(a[1], b[1]) + 1e-6;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const a = pts[i], b = pts[i + 1], c = pts[j], d = pts[(j + 1) % n];
    if (op(a, b, c) || op(a, b, d) || op(c, d, a) || op(c, d, b)) return false;
    if ((draai(a, b, c) > 0) !== (draai(a, b, d) > 0) && (draai(c, d, a) > 0) !== (draai(c, d, b) > 0)) return false;
  }
  return true;
}

/** The part of outline `p` inside the convex outline `bol`. */
function knipBinnen(p, bol) {
  const t = Math.sign(oppervlakte(bol));
  let uit = p;
  for (let i = 0; i < bol.length && uit.length; i++) {
    const a = bol[i], b = bol[(i + 1) % bol.length], vorig = uit;
    uit = [];
    vorig.forEach((q, k) => {
      const s = vorig[(k + vorig.length - 1) % vorig.length];
      const dq = draai(a, b, q) * t, ds = draai(a, b, s) * t;
      if ((dq >= 0) !== (ds >= 0)) { const f = ds / (ds - dq); uit.push([s[0] + (q[0] - s[0]) * f, s[1] + (q[1] - s[1]) * f]); }
      if (dq >= 0) uit.push(q);
    });
  }
  return uit;
}

/** What two outlines share as one plain outline, or null (nothing, or too intricate to say). */
export function overlap(p, q) {
  const uit = isBol(q) ? knipBinnen(p, q) : isBol(p) ? knipBinnen(q, p) : [];
  const s = uit.length >= 3 ? schoon(uit) : null;
  return s && isEnkelvoudig(s) ? s : null;
}

/** About how wide a shape is: near its width for a strip, half its side for a square. */
const breedte = (pts) => 2 * Math.abs(oppervlakte(pts)) / pts.reduce((t, p, i) => { const q = pts[(i + 1) % pts.length]; return t + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);

/**
 * The fills under part of an area's edge that count as background there, in
 * the order they are painted. A fill under the whole edge is left out: then
 * the area simply has that one colour.
 * @param {number[][]} vorm the area
 * @param {{obj: object}[]} kruist what sticks out of it (maakPlan)
 * @returns {{ omtrek: number[][], polygon: number[][] }[]} omtrek: the whole fill; polygon: its part in the area
 */
export function gronden(vorm, kruist) {
  const rand = langsRand(vergroot(vorm, NET_BUITEN));
  const uit = [];
  for (const { obj } of kruist || []) {
    if (obj.kind !== 'path' || !obj.fill) continue;
    // Outline by outline, the largest first: a hole then lies on top, with the colour seen in it.
    // Many programs end a rectangle with an empty outline of one point; that one drops out here.
    const delen = obj.subpaths.map(({ segments: s }) => (s.length < 2 ? null : schoon([...s.map((g) => [g[0], g[1]]), [s[s.length - 1][2], s[s.length - 1][3]]])))
      .filter(Boolean).sort((p, q) => Math.abs(oppervlakte(q)) - Math.abs(oppervlakte(p)));
    for (const omtrek of delen) {
      const n = rand.filter(([x, y]) => inVeelhoek(omtrek, x, y)).length;
      if (n === rand.length || n < (breedte(omtrek) >= breedte(vorm) ? GROND_HOEK : GROND_DEEL) * rand.length) continue;
      const polygon = overlap(omtrek, vorm);
      if (polygon) uit.push({ omtrek, polygon });
    }
  }
  return uit;
}

/**
 * The colour beside each ground and beside the rest of the area.
 * @param {(x: number, y: number) => number[]|null} lees the sheet's colour at a page point
 * @returns {{ rest: string|null, per: (string|null)[] }} null: nowhere to be seen along the edge
 */
export function randKleuren(vorm, lijst, lees) {
  const bak = lijst.map(() => []), rest = [];
  for (const [x, y] of langsRand(vergroot(vorm, NET_BUITEN))) {
    const k = lees(x, y);
    if (!k) continue;
    let i = lijst.length - 1;                       // the last one painted is on top
    while (i >= 0 && !inVeelhoek(lijst[i].omtrek, x, y)) i--;
    (i < 0 ? rest : bak[i]).push(k);
  }
  const midden = (b) => (b.length ? `#${[0, 1, 2].map((c) => b.map((k) => k[c]).sort((p, q) => p - q)[b.length >> 1].toString(16).padStart(2, '0')).join('')}` : null);
  return { rest: midden(rest), per: bak.map(midden) };
}

const hex = (k) => `#${k.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const scheelt = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

/**
 * The same for backgrounds that are pixels of a picture (many programs flatten
 * the coloured rooms of a plan into one): there are no outlines to go by, so
 * the picture itself is read. Colours along at least GROND_DEEL of the edge
 * are backgrounds; each spot in the area gets the nearest one that shows
 * there, so lines, texts and small things vanish and the rooms stay.
 * @returns {{ fill: string, delen: { polygon: number[][], fill: string }[] } | null}
 *   fill: the most common one, for the whole area; delen: the others, as
 *   rectangles. Null: fewer than two backgrounds, or too ragged to rebuild.
 */
export function beeldGronden(vorm, lees) {
  const rand = langsRand(vergroot(vorm, NET_BUITEN)).map(([x, y]) => lees(x, y)).filter(Boolean);
  const groepen = [];
  for (const k of rand) { const g = groepen.find((q) => scheelt(q[0], k) <= 14); if (g) g.push(k); else groepen.push([k]); }
  const palet = groepen.filter((g) => g.length >= GROND_DEEL * rand.length).sort((a, b) => b.length - a.length)
    .map((g) => [0, 1, 2].map((c) => g.map((k) => k[c]).sort((p, q) => p - q)[g.length >> 1]));
  if (palet.length < 2) return null;
  const xs = vorm.map((p) => p[0]), ys = vorm.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  let vak = Math.max(0.5, Math.sqrt(w * h / 60000));
  for (let poging = 0; poging < 4; poging++, vak *= 1.8) {
    const nx = Math.max(1, Math.round(w / vak)), ny = Math.max(1, Math.round(h / vak));
    const rechthoeken = inRechthoeken(kaart(palet, nx, ny, x0, y0, w / nx, h / ny, lees), nx, ny);
    if (rechthoeken.length > 200) continue;
    const delen = [];
    for (const r of rechthoeken) {
      const a = x0 + r.x * w / nx, b = y0 + r.y * h / ny, c = x0 + (r.x + r.w) * w / nx, d = y0 + (r.y + r.h) * h / ny;
      const polygon = overlap(vorm, [[a, b], [c, b], [c, d], [a, d]]);
      if (polygon) delen.push({ polygon, fill: hex(palet[r.k]) });
    }
    return { fill: hex(palet[0]), delen };
  }
  return null;
}

/** Which background (index in `palet`) each of nx x ny spots has. */
function kaart(palet, nx, ny, x0, y0, bx, by, lees) {
  const n = nx * ny, k = new Int8Array(n).fill(-1), donker = new Uint8Array(n), start = [];
  const sx = Math.max(1, Math.min(4, Math.round(bx * 2))), sy = Math.max(1, Math.min(4, Math.round(by * 2)));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const tel = palet.map(() => 0); let zwart = 0;
    for (let v = 0; v < sy; v++) for (let u = 0; u < sx; u++) {
      const p = lees(x0 + (i + (u + 0.5) / sx) * bx, y0 + (j + (v + 0.5) / sy) * by);
      const q = p ? palet.findIndex((kl) => scheelt(kl, p) <= 10) : -1;
      if (q >= 0) tel[q]++; else if (p && p[0] + p[1] + p[2] < 540) zwart++;
    }
    const best = tel.indexOf(Math.max(...tel));
    if (tel[best] * 2 >= sx * sy) { k[j * nx + i] = best; start.push(j * nx + i); } else if (zwart * 2 >= sx * sy) donker[j * nx + i] = 1;
  }
  const buren = (c, f) => { const i = c % nx; if (i) f(c - 1); if (i < nx - 1) f(c + 1); if (c >= nx) f(c - nx); if (c < n - nx) f(c + nx); };
  if (!start.length) return k.fill(0);
  // The other spots take the nearest background. Dark ones count for more: a
  // white stair belongs to the room it is in, not to the one behind the wall.
  const golf = [start], kosten = new Float64Array(n).fill(Infinity);
  for (const c of start) kosten[c] = 0;
  for (let d = 0; d < golf.length; d++) for (const c of golf[d] || []) {
    if (kosten[c] !== d) continue;
    buren(c, (b) => { const e = d + (donker[b] ? 20 : 1); if (e < kosten[b]) { kosten[b] = e; k[b] = k[c]; (golf[e] ||= []).push(b); } });
  }
  // Smooth the edges: each spot takes the colour most spots round it have.
  for (let ronde = 0; ronde < 2; ronde++) {
    const oud = k.slice();
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const tel = palet.map(() => 0);
      for (let v = Math.max(0, j - 2); v <= Math.min(ny - 1, j + 2); v++) for (let u = Math.max(0, i - 2); u <= Math.min(nx - 1, i + 2); u++) tel[oud[v * nx + u]]++;
      const m = Math.max(...tel), c = j * nx + i;
      if (tel[oud[c]] < m) k[c] = tel.indexOf(m);
    }
  }
  // What does not reach the edge of the area lay wholly in it, so it goes: it takes the colour round it.
  const gezien = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (gezien[s]) continue;
    const groep = [s], rond = palet.map(() => 0); let rand = false; gezien[s] = 1;
    for (let q = 0; q < groep.length; q++) {
      const c = groep[q], i = c % nx;
      if (!i || i === nx - 1 || c < nx || c >= n - nx) rand = true;
      buren(c, (b) => { if (k[b] === k[s]) { if (!gezien[b]) { gezien[b] = 1; groep.push(b); } } else rond[k[b]]++; });
    }
    if (rand && groep.length >= 0.002 * n) continue;
    const naar = rond.indexOf(Math.max(...rond));
    if (rond[naar]) for (const c of groep) k[c] = naar;
  }
  return k;
}

/** The spots that are not colour 0 as rectangles, equal rows joined. */
function inRechthoeken(k, nx, ny) {
  const uit = [];
  let open = new Map();
  for (let j = 0; j < ny; j++) {
    const nu = new Map();
    for (let i = 0; i < nx;) {
      const c = k[j * nx + i]; let e = i + 1;
      while (e < nx && k[j * nx + e] === c) e++;
      if (c > 0) {
        const s = `${i},${e},${c}`, r = open.get(s) || { x: i, y: j, w: e - i, h: 0, k: c };
        if (!r.h) uit.push(r);
        r.h++; nu.set(s, r);
      }
      i = e;
    }
    open = nu;
  }
  return uit;
}
