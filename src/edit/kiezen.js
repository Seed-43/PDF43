// Picking page objects (lines, shapes, text runs, pictures): what is under a
// point, in a box, or in an outline. Shared by Edit and Delete. Plain
// geometry on the objects of api.readPageObjects: no page or app calls.

export function afstandTotStuk(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2)) : 0;
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

export function inVeelhoek(pts, x, y) {
  let in_ = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) in_ = !in_;
  }
  return in_;
}

const oppervlak = (b) => Math.max(0.01, (b[2] - b[0]) * (b[3] - b[1]));
const letterhoogte = ({ quad: q }) => Math.min(Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1]));
const puntenVan = (sp) => sp.segments.map((s) => [s[0], s[1]]);

/**
 * What is under a page point: { obj, sub } (sub = subpath index, or null for
 * the whole object), or null. A line wins, then text, then the smallest fill
 * or picture. `tol`: how far from a line still counts, in page points. With
 * text under the point only a drawn line right at it wins: the edge of the
 * white box behind a label cannot be seen, and zoomed out both it and a frame
 * round the label are always near. A page-wide background (merkPlaatjes) is
 * only taken with `alleenStuk` (Alt).
 */
export function pakObject(objecten, x, y, tol, alleenStuk = false) {
  let best = null, bestD = Infinity, lijn = null, lijnD = Infinity, tekst = null, vlak = null;
  const vlakBeter = (o) => !vlak || oppervlak(o.bbox) < oppervlak(vlak.obj.bbox);
  for (const o of objecten || []) {
    if (o.grond && !alleenStuk) continue;
    const b = o.bbox;
    if (x < b[0] - tol || x > b[2] + tol || y < b[1] - tol || y > b[3] + tol) continue;
    if (o.kind === 'text') {
      if (inVeelhoek(o.quad, x, y) && (!tekst || oppervlak(b) < oppervlak(tekst.bbox))) tekst = o;
    } else if (o.kind === 'image') {
      if (inVeelhoek(o.quad, x, y) && vlakBeter(o)) vlak = { obj: o, sub: null };
    } else {
      for (const sp of o.subpaths) {
        for (const [x1, y1, x2, y2] of sp.segments) {
          const d = afstandTotStuk(x, y, x1, y1, x2, y2);
          if (d < bestD) { bestD = d; best = { obj: o, sub: sp.index }; }
          if (o.stroke && d < lijnD) { lijnD = d; lijn = { obj: o, sub: sp.index }; }
        }
        if (o.fill && sp.closed && vlakBeter(o)) {
          const pts = puntenVan(sp);
          if (pts.length > 2 && inVeelhoek(pts, x, y)) vlak = { obj: o, sub: sp.index };
        }
      }
    }
  }
  let uit = best && bestD <= tol ? best : vlak;
  if (tekst) uit = lijn && lijnD <= Math.min(tol * 0.4, letterhoogte(tekst) / 4) ? lijn : { obj: tekst, sub: null };
  if (!uit) return null;
  return alleenStuk ? uit : { obj: uit.obj, sub: null };
}

const kruist = (a, b, c, d) => {
  const k = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return (k(c, d, a) > 0) !== (k(c, d, b) > 0) && (k(a, b, c) > 0) !== (k(a, b, d) > 0);
};

/** Does the piece a-b touch the outline (partly inside, or through it)? */
export function stukRaakt(vorm, a, b) {
  if (inVeelhoek(vorm, a[0], a[1]) || inVeelhoek(vorm, b[0], b[1])) return true;
  return vorm.some((p, i) => kruist(a, b, p, vorm[(i + 1) % vorm.length]));
}

/** Do two filled outlines overlap? */
export function vlakkenRaken(p, q) {
  return p.some((a, i) => stukRaakt(q, a, p[(i + 1) % p.length])) || inVeelhoek(p, q[0][0], q[0][1]);
}

/** Objects in a box: wholly inside, or with `raakt` also what it touches. */
export function inDoos(objecten, start, eind, raakt) {
  const r = [Math.min(start[0], eind[0]), Math.min(start[1], eind[1]), Math.max(start[0], eind[0]), Math.max(start[1], eind[1])];
  const vorm = [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];
  return (objecten || []).filter((o) => {
    if (o.grond) return false;
    const b = o.bbox;
    if (b[0] >= r[0] && b[1] >= r[1] && b[2] <= r[2] && b[3] <= r[3]) return true;
    if (!raakt || b[2] < r[0] || b[0] > r[2] || b[3] < r[1] || b[1] > r[3]) return false;
    if (o.kind !== 'path') return vlakkenRaken(o.quad, vorm);
    return o.subpaths.some((sp) => sp.segments.some(([x1, y1, x2, y2]) => stukRaakt(vorm, [x1, y1], [x2, y2])));
  });
}

/**
 * Many programs store one picture as a row of strips or tiles, and flatten a
 * page's background into them. Marks each picture that joins up with others
 * with `groep` (the ids of all its pieces), and a picture or plain fill that
 * covers (nearly) the whole page with `grond`: that is the paper, not a thing
 * on it. Changes and returns `objecten`.
 */
export function merkPlaatjes(objecten, breedte, hoogte) {
  const P = (objecten || []).filter((o) => o.kind === 'image');
  const ouder = P.map((_, i) => i);
  const top = (i) => { while (ouder[i] !== i) i = ouder[i] = ouder[ouder[i]]; return i; };
  const bijna = (a, b) => Math.abs(a - b) <= 0.5;
  const naast = (a, b, x) => {   // sides touch along axis x, and at least half of the shorter one lies against the other
    const y = 1 - x;
    if (!bijna(a[x + 2], b[x]) && !bijna(b[x + 2], a[x])) return false;
    return Math.min(a[y + 2], b[y + 2]) - Math.max(a[y], b[y]) >= 0.5 * Math.min(a[y + 2] - a[y], b[y + 2] - b[y]);
  };
  if (P.length <= 3000) for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    if (naast(P[i].bbox, P[j].bbox, 0) || naast(P[i].bbox, P[j].bbox, 1)) ouder[top(j)] = top(i);
  }
  const groepen = new Map();
  P.forEach((o, i) => { const t = top(i); if (!groepen.has(t)) groepen.set(t, []); groepen.get(t).push(o); });
  const paginaGroot = breedte > 0 && hoogte > 0
    ? (b) => (Math.min(b[2], breedte) - Math.max(b[0], 0)) * (Math.min(b[3], hoogte) - Math.max(b[1], 0)) >= 0.9 * breedte * hoogte
    : () => false;
  for (const g of groepen.values()) {
    const vol = paginaGroot([Math.min(...g.map((o) => o.bbox[0])), Math.min(...g.map((o) => o.bbox[1])), Math.max(...g.map((o) => o.bbox[2])), Math.max(...g.map((o) => o.bbox[3]))]);
    const ids = g.map((o) => o.id);
    for (const o of g) { if (g.length > 1) o.groep = ids; if (vol) o.grond = true; }
  }
  for (const o of objecten || []) if (o.kind === 'path' && o.fill && !o.stroke && o.subpaths.length === 1 && paginaGroot(o.bbox)) o.grond = true;
  return objecten;
}
