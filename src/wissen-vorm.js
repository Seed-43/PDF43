// Shapes for Delete area: a rectangle or an outline of any number of points,
// all as a list of [x, y] page points. Plain geometry, no page or app calls.

export const rechthoek = (x0, y0, x1, y1) => {
  const a = Math.min(x0, x1), b = Math.min(y0, y1), c = Math.max(x0, x1), d = Math.max(y0, y1);
  return [[a, b], [c, b], [c, d], [a, d]];
};

export function omlijsting(pts) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Signed area: positive when the points run clockwise on screen (y down). */
export function oppervlakte(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}

/** Is the point inside the outline (the border counts as inside)? */
export function binnen(pts, x, y) {
  let in_ = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    const dx = xj - xi, dy = yj - yi, l2 = dx * dx + dy * dy;
    if (l2 > 0) {
      const t = Math.max(0, Math.min(1, ((x - xi) * dx + (y - yi) * dy) / l2));
      if (Math.hypot(x - (xi + t * dx), y - (yi + t * dy)) < 1e-9) return true;
    }
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) in_ = !in_;
  }
  return in_;
}

export const verschuif = (pts, dx, dy) => pts.map(([x, y]) => [x + dx, y + dy]);

/**
 * The outline moved outwards by `d` on every side (a mitre at each corner,
 * limited to 3 d at a sharp one). Rectangles grow by exactly d.
 */
export function vergroot(pts, d) {
  if (!(d > 0) || pts.length < 3) return pts.map((p) => [p[0], p[1]]);
  const n = pts.length;
  const teken = oppervlakte(pts) >= 0 ? 1 : -1;
  const normaal = (a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [teken * dy / l, -teken * dx / l];      // outwards
  };
  return pts.map((p, i) => {
    const n1 = normaal(pts[(i + n - 1) % n], p), n2 = normaal(p, pts[(i + 1) % n]);
    const som = [n1[0] + n2[0], n1[1] + n2[1]];
    const f = 1 + (n1[0] * n2[0] + n1[1] * n2[1]);
    if (f < 1e-6) return [p[0] + n1[0] * d, p[1] + n1[1] * d];
    let v = [som[0] / f * d, som[1] / f * d];
    const l = Math.hypot(v[0], v[1]);
    if (l > 3 * d) v = [v[0] / l * 3 * d, v[1] / l * 3 * d];
    return [p[0] + v[0], p[1] + v[1]];
  });
}

/** Index of the point nearest (x, y) within `tol`, or -1. */
export function puntBij(pts, x, y, tol) {
  let best = -1, bd = tol;
  pts.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d <= bd) { bd = d; best = i; } });
  return best;
}

/** Page objects (paths) that lie wholly inside one of the outlines. Text is never taken. */
export function objectenInVormen(objecten, vormen) {
  const uit = [];
  for (const o of objecten || []) {
    if (!o || o.kind !== 'path' || !Array.isArray(o.bbox)) continue;
    const [x0, y0, x1, y1] = o.bbox;
    const hoeken = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    if (vormen.some((v) => hoeken.every(([x, y]) => binnen(v, x, y)))) uit.push(o);
  }
  return uit;
}
