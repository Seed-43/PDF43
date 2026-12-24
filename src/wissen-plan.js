// What Delete takes from a page: the objects clicked one by one, and what the
// areas drawn over the sheet hold. Plain geometry, no page or app calls, so
// the preview and the deletion use the very same answer.

import { inVeelhoek, stukRaakt, vlakkenRaken } from './edit/kiezen.js';
import { omlijsting, vergroot } from './wissen-vorm.js';

/** A line this close outside an area's edge (pt) still counts as in it. */
export const SPELING = 2;

export const sleutel = (id, sub) => (sub == null ? id : `${id}#${sub}`);

const stukBinnen = (vorm, a, b) => inVeelhoek(vorm, a[0], a[1]) && inVeelhoek(vorm, b[0], b[1])
  && inVeelhoek(vorm, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);

/**
 * @param {object[]} objecten from api.readPageObjects
 * @param {number[][][]} vormen the outlines of the areas on this page
 * @param {Set<string>} los keys (sleutel) of what was clicked
 * @returns {{ weg: {obj: object, subs: number[]|null}[], kruist: {obj: object, subs: number[]|null}[] }}
 *   weg: goes whole (subs: only these lines of the path; null: all of it).
 *   kruist: sticks out of an area, so it is cut at the edge or left whole.
 */
export function maakPlan(objecten, vormen, los = new Set()) {
  const ruim = vormen.map((v) => vergroot(v, SPELING));
  const dozen = ruim.map(omlijsting);
  const weg = [], kruist = [];
  for (const o of objecten || []) {
    if (los.has(o.id)) { weg.push({ obj: o, subs: null }); continue; }
    const b = o.bbox;
    const bij = ruim.map((_, i) => i).filter((i) => {
      const d = dozen[i];
      return b[2] >= d.x && b[0] <= d.x + d.width && b[3] >= d.y && b[1] <= d.y + d.height;
    });
    if (o.kind !== 'path') {
      if (!bij.length) continue;
      const rond = o.quad.map((p, k) => [p, o.quad[(k + 1) % 4]]);
      if (bij.some((i) => rond.every(([p, q]) => stukBinnen(ruim[i], p, q)))) weg.push({ obj: o, subs: null });
      else if (bij.some((i) => vlakkenRaken(o.quad, vormen[i]))) kruist.push({ obj: o, subs: null });
      continue;
    }
    const gekozen = o.subpaths.filter((sp) => los.has(sleutel(o.id, sp.index))).map((sp) => sp.index);
    if (!bij.length && !gekozen.length) continue;
    const binnen = (sp) => bij.some((i) => sp.segments.every(([x1, y1, x2, y2]) => stukBinnen(ruim[i], [x1, y1], [x2, y2])));
    // A fill or clipping path is one shape: taking one of its outlines (a hole) would change the rest.
    const heel = o.fill || o.clip;
    let subs = o.subpaths.filter(binnen).map((sp) => sp.index);
    if (heel && subs.length < o.subpaths.length) subs = [];
    if (!o.clip) subs = [...new Set([...subs, ...gekozen])];
    if (subs.length === o.subpaths.length || (o.clip && gekozen.length)) { weg.push({ obj: o, subs: null }); continue; }
    if (subs.length) weg.push({ obj: o, subs });
    if (!bij.length) continue;
    const rest = o.subpaths.filter((sp) => !subs.includes(sp.index));
    const raakt = rest.filter((sp) => bij.some((i) => sp.segments.some(([x1, y1, x2, y2]) => stukRaakt(vormen[i], [x1, y1], [x2, y2]))));
    if (raakt.length) kruist.push({ obj: o, subs: heel ? null : raakt.map((sp) => sp.index) });
    else if (o.fill && rest.some((sp) => sp.segments.length > 2 && bij.some((i) => inVeelhoek(sp.segments.map((s) => [s[0], s[1]]), vormen[i][0][0], vormen[i][0][1])))) kruist.push({ obj: o, subs: null });
  }
  return { weg, kruist };
}

/** How many separate things a list holds: a line of a path counts as one, and so does a picture stored in strips. */
export function tel(lijst) {
  let n = 0;
  const gezien = new Set();
  for (const { obj, subs } of lijst) {
    if (obj.groep) { if (gezien.has(obj.groep[0])) continue; gezien.add(obj.groep[0]); }
    n += subs ? subs.length : obj.kind === 'path' && !obj.fill ? obj.subpaths.length : 1;
  }
  return n;
}

/** The selection for the app (clearPageAreas / removePageObjects). */
export const voorApp = (lijst) => lijst.map(({ obj, subs }) => (subs ? { id: obj.id, subpaths: subs } : { id: obj.id }));

/** Is a paper colour as good as white? Then an emptied area needs no patch. */
export const isWit = (hex) => { const v = parseInt(String(hex).slice(1), 16); return (v >> 16 & 255) >= 248 && (v >> 8 & 255) >= 248 && (v & 255) >= 248; };
