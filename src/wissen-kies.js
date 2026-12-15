// Delete › pick: what is under the pointer on the page itself, as a box.
// A line of text is one box; an arrow (or any small drawn shape) is the set
// of lines joined end to end, found from the page's line segments. Pure
// functions on what api.readPageContent returns, so they can be tested.

const num = Number.isFinite;

/** The box (x, y, width, height) around one text item of readPageContent. */
export function tekstDoos(t) {
  const m = t.transform;
  if (!m || !num(t.x) || !num(t.y)) return null;
  const breedte = num(t.width) ? t.width : 0;
  const lengteAs = Math.hypot(m[0], m[1]) || 1;
  const ux = m[0] / lengteAs, uy = m[1] / lengteAs;
  // The ascent direction, scaled to the glyph height.
  const hoogte = Math.hypot(m[2], m[3]) || t.height || 0;
  const vx = m[2], vy = m[3];
  const xs = [t.x, t.x + ux * breedte, t.x + vx, t.x + ux * breedte + vx];
  const ys = [t.y, t.y + uy * breedte, t.y + vy, t.y + uy * breedte + vy];
  if (!hoogte || !breedte) return null;
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** The text item at (x, y), the smallest box wins. Empty text is skipped. */
export function tekstOp(items, x, y, marge = 1) {
  let beste = null;
  for (const t of items || []) {
    if (!String(t.text || '').trim()) continue;
    const d = tekstDoos(t);
    if (!d) continue;
    if (x < d.x - marge || x > d.x + d.width + marge || y < d.y - marge || y > d.y + d.height + marge) continue;
    if (!beste || d.width * d.height < beste.doos.width * beste.doos.height) beste = { item: t, doos: d };
  }
  return beste;
}

const afstandTotSegment = (px, py, e) => {
  const dx = e.x2 - e.x1, dy = e.y2 - e.y1;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - e.x1) * dx + (py - e.y1) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (e.x1 + t * dx), py - (e.y1 + t * dy));
};

/**
 * The drawn shape at (x, y): the line segment nearest the point (within
 * `marge`) and every segment joined to it end to end. Too big to be one small
 * object (more than `maxLijnen` segments or wider than `maxMaat`) gives
 * { tegroot: true }: that is part of the drawing, use a box instead.
 */
export function vormOp(edges, x, y, { marge = 2, maxLijnen = 80, maxMaat = 220, knoop = 0.8 } = {}) {
  const lijst = edges || [];
  let eerste = -1, best = marge;
  for (let i = 0; i < lijst.length; i++) {
    const d = afstandTotSegment(x, y, lijst[i]);
    if (d <= best) { best = d; eerste = i; }
  }
  if (eerste < 0) return null;
  // Segments by their end points, rounded to a grid, to join them quickly.
  const sleutel = (px, py) => `${Math.round(px / knoop)},${Math.round(py / knoop)}`;
  const aan = new Map();
  lijst.forEach((e, i) => {
    for (const k of [sleutel(e.x1, e.y1), sleutel(e.x2, e.y2)]) {
      if (!aan.has(k)) aan.set(k, []);
      aan.get(k).push(i);
    }
  });
  const gezien = new Set([eerste]);
  const rij = [eerste];
  while (rij.length) {
    const e = lijst[rij.pop()];
    for (const k of [sleutel(e.x1, e.y1), sleutel(e.x2, e.y2)]) {
      for (const j of aan.get(k) || []) {
        if (gezien.has(j)) continue;
        gezien.add(j);
        if (gezien.size > maxLijnen) return { tegroot: true };
        rij.push(j);
      }
    }
  }
  const xs = [], ys = [];
  for (const i of gezien) { xs.push(lijst[i].x1, lijst[i].x2); ys.push(lijst[i].y1, lijst[i].y2); }
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const doos = { x: x0, y: y0, width: Math.max(...xs) - x0, height: Math.max(...ys) - y0 };
  if (Math.max(doos.width, doos.height) > maxMaat) return { tegroot: true };
  return { doos, lijnen: gezien.size };
}

/** A box grown a little, so the hairline edge of a shape is inside it. */
export function ruimer(d, r = 1) {
  return { x: d.x - r, y: d.y - r, width: d.width + 2 * r, height: d.height + 2 * r };
}
