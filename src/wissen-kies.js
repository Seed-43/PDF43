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

// ── Annotations and pictures ────────────────────────────────────────────

/** The box of an annotation (Seed43 element, note, markup), or null. */
export function annotatieDoos(a) {
  if (!a) return null;
  if ([a.x, a.y, a.width, a.height].every(num) && (a.width > 0 || a.height > 0)) return { x: a.x, y: a.y, width: a.width, height: a.height };
  const xs = [], ys = [];
  for (const [kx, ky] of [['startX', 'startY'], ['endX', 'endY']]) if (num(a[kx]) && num(a[ky])) { xs.push(a[kx]); ys.push(a[ky]); }
  for (const p of Array.isArray(a.points) ? a.points : []) if (p && num(p.x) && num(p.y)) { xs.push(p.x); ys.push(p.y); }
  if (!xs.length) return null;
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** The annotation at (x, y) on a page: the smallest box that holds the point. */
export function annotatieOp(anns, page, x, y, marge = 2) {
  let beste = null;
  for (const a of anns || []) {
    if (!a || a.page !== page || a.type === 'redaction' || !a.id) continue;
    const d = annotatieDoos(a);
    if (!d) continue;
    if (x < d.x - marge || x > d.x + d.width + marge || y < d.y - marge || y > d.y + d.height + marge) continue;
    const opp = Math.max(d.width, 1) * Math.max(d.height, 1);
    if (!beste || opp < beste.opp) beste = { annotation: a, doos: d, opp };
  }
  return beste;
}

/**
 * The picture or drawn thing at a seed point, found from a rendered tile:
 * RGBA pixels, `w` x `h`, white paper. Marks as ink every pixel that is not
 * near white, joins ink closer than `gap` pixels, and floods from the ink
 * nearest the seed. Gives the box of that ink in pixels, or { tegroot: true }
 * when it runs to the tile's edge (it is part of something bigger), or null
 * when there is no ink by the seed.
 */
export function vlekOp(data, w, h, sx, sy, { gap = 4, zoek = 6, wit = 245 } = {}) {
  const inkt = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = data[i * 4 + 3];
    if (a < 16) continue;
    if ((data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3 < wit) inkt[i] = 1;
  }
  // The ink nearest the seed.
  let start = -1, dBest = Infinity;
  for (let y = Math.max(0, Math.floor(sy) - zoek); y <= Math.min(h - 1, Math.ceil(sy) + zoek); y++) {
    for (let x = Math.max(0, Math.floor(sx) - zoek); x <= Math.min(w - 1, Math.ceil(sx) + zoek); x++) {
      if (!inkt[y * w + x]) continue;
      const d = Math.hypot(x - sx, y - sy);
      if (d < dBest) { dBest = d; start = y * w + x; }
    }
  }
  if (start < 0) return null;
  const gezien = new Uint8Array(w * h);
  const rij = [start];
  gezien[start] = 1;
  let x0 = w, y0 = h, x1 = -1, y1 = -1, raakt = false;
  while (rij.length) {
    const i = rij.pop();
    const x = i % w, y = (i - x) / w;
    if (inkt[i]) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) raakt = true;
    }
    // Neighbours within the gap, so ink separated by less than it is one thing.
    for (let dy = -gap; dy <= gap; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= h) continue;
      for (let dx = -gap; dx <= gap; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= w) continue;
        const j = yy * w + xx;
        if (gezien[j] || !inkt[j]) continue;
        gezien[j] = 1;
        rij.push(j);
      }
    }
    if (raakt) return { tegroot: true };
  }
  if (x1 < 0) return null;
  return { doos: { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 } };
}

/**
 * The colour of the paper just outside a box, as '#rrggbb': the median of the
 * pixels in a ring `dik` pixels wide around the box (RGBA data, w x h,
 * `doos` in the same pixels). White when the ring is empty. So a removed
 * thing leaves the sheet's own background, not a white patch on pink.
 */
export function ringKleur(data, w, h, doos, dik = 3) {
  const x0 = Math.floor(doos.x), y0 = Math.floor(doos.y);
  const x1 = Math.ceil(doos.x + doos.width), y1 = Math.ceil(doos.y + doos.height);
  const r = [], g = [], b = [];
  for (let y = Math.max(0, y0 - dik); y < Math.min(h, y1 + dik); y++) {
    for (let x = Math.max(0, x0 - dik); x < Math.min(w, x1 + dik); x++) {
      if (x >= x0 && x < x1 && y >= y0 && y < y1) continue;
      const i = (y * w + x) * 4;
      if (data[i + 3] < 16) continue;
      r.push(data[i]); g.push(data[i + 1]); b.push(data[i + 2]);
    }
  }
  if (!r.length) return '#ffffff';
  const med = (a) => { a.sort((p, q) => p - q); return a[a.length >> 1]; };
  const hex = (v) => v.toString(16).padStart(2, '0');
  return `#${hex(med(r))}${hex(med(g))}${hex(med(b))}`;
}

// ── Everything inside a drawn area ──────────────────────────────────────

const binnen = (d, b, m = 0.5) => d.x >= b.x - m && d.y >= b.y - m && d.x + d.width <= b.x + b.width + m && d.y + d.height <= b.y + b.height + m;
const middenIn = (d, b) => { const cx = d.x + d.width / 2, cy = d.y + d.height / 2; return cx >= b.x && cx <= b.x + b.width && cy >= b.y && cy <= b.y + b.height; };

/**
 * What can be picked inside an area `box` (page points): lines of text, shapes
 * (line segments that lie in the area, joined end to end), and annotations.
 * Pictures are found separately from the page's pixels.
 */
export function kandidaten(box, { text = [], edges = [], anns = [], page = 0 } = {}) {
  const uit = [];
  for (const t of text) {
    if (!String(t.text || '').trim()) continue;
    const d = tekstDoos(t);
    if (d && middenIn(d, box)) uit.push({ soort: 'text', doos: ruimer(d, 0.8), naam: t.text });
  }
  for (const a of anns) {
    if (!a?.id || a.page !== page || a.type === 'redaction') continue;
    const d = annotatieDoos(a);
    if (d && middenIn(d, box)) uit.push({ soort: 'annotation', id: a.id, locked: !!a.locked, doos: d });
  }
  // Segments inside the area, joined end to end.
  const bin = edges.filter((e) => binnen({ x: Math.min(e.x1, e.x2), y: Math.min(e.y1, e.y2), width: Math.abs(e.x2 - e.x1), height: Math.abs(e.y2 - e.y1) }, box, 1));
  const sleutel = (x, y) => `${Math.round(x / 0.8)},${Math.round(y / 0.8)}`;
  const aan = new Map();
  bin.forEach((e, i) => { for (const k of [sleutel(e.x1, e.y1), sleutel(e.x2, e.y2)]) { if (!aan.has(k)) aan.set(k, []); aan.get(k).push(i); } });
  const gezien = new Set();
  for (let i = 0; i < bin.length; i++) {
    if (gezien.has(i)) continue;
    gezien.add(i);
    const rij = [i], leden = [];
    while (rij.length) {
      const n = rij.pop(); leden.push(n);
      const e = bin[n];
      for (const k of [sleutel(e.x1, e.y1), sleutel(e.x2, e.y2)]) for (const j of aan.get(k) || []) if (!gezien.has(j)) { gezien.add(j); rij.push(j); }
    }
    const xs = [], ys = [];
    for (const n of leden) xs.push(bin[n].x1, bin[n].x2), ys.push(bin[n].y1, bin[n].y2);
    const x = Math.min(...xs), y = Math.min(...ys);
    uit.push({ soort: 'shape', doos: ruimer({ x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }, 1), lijnen: leden.length });
  }
  return uit;
}

/**
 * The separate pieces of ink in rendered pixels (RGBA, w x h): ink within
 * `gap` pixels is one piece. Each: its box and the rectangles that cover
 * exactly its pixels (row runs joined), or just the box when there are more
 * than `maxRect` of them. Smallest pieces (fewer than `min` pixels) are dust.
 */
export function vlekken(data, w, h, { gap = 5, wit = 245, min = 6, maxRect = 40, max = 400 } = {}) {
  // Ink is what differs from the paper: the commonest colour of the area, so pink or
  // yellow rooms are paper too, not ink.
  const tel = new Map();
  for (let i = 0; i < w * h; i += 3) { const k = ((data[i * 4] >> 3) << 10) | ((data[i * 4 + 1] >> 3) << 5) | (data[i * 4 + 2] >> 3); tel.set(k, (tel.get(k) || 0) + 1); }
  let top = 0, papier = 0x7fff;
  for (const [k, n] of tel) if (n > top) { top = n; papier = k; }
  const pr = ((papier >> 10) & 31) * 8 + 4, pg = ((papier >> 5) & 31) * 8 + 4, pb = (papier & 31) * 8 + 4;
  const inkt = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (data[i * 4 + 3] < 16) continue;
    if (Math.abs(data[i * 4] - pr) + Math.abs(data[i * 4 + 1] - pg) + Math.abs(data[i * 4 + 2] - pb) > 75) inkt[i] = 1;
  }
  const gezien = new Uint8Array(w * h);
  const uit = [];
  for (let s = 0; s < w * h && uit.length < max; s++) {
    if (!inkt[s] || gezien[s]) continue;
    gezien[s] = 1;
    const rij = [s], px = [];
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    while (rij.length) {
      const i = rij.pop(), x = i % w, y = (i - x) / w;
      px.push(i);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -gap; dy <= gap; dy++) {
        const yy = y + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -gap; dx <= gap; dx++) {
          const xx = x + dx; if (xx < 0 || xx >= w) continue;
          const j = yy * w + xx;
          if (!inkt[j] || gezien[j]) continue;
          gezien[j] = 1; rij.push(j);
        }
      }
    }
    if (px.length < min) continue;
    // Row runs of the real ink, joined down while they stay the same.
    const rijen = new Map();
    for (const i of px) { const y = (i / w) | 0; if (!rijen.has(y)) rijen.set(y, []); rijen.get(y).push(i % w); }
    const rects = [];
    let open = new Map();
    for (let y = y0; y <= y1 + 1; y++) {
      const nu = new Map();
      const xs = (rijen.get(y) || []).sort((a, b) => a - b);
      for (let q = 0; q < xs.length;) {
        let e = q; while (e + 1 < xs.length && xs[e + 1] - xs[e] <= 1) e++;
        const k = `${xs[q]}-${xs[e]}`;
        const r = open.get(k);
        if (r) { r.h++; nu.set(k, r); } else { const n = { x: xs[q], y, w: xs[e] - xs[q] + 1, h: 1 }; nu.set(k, n); rects.push(n); }
        q = e + 1;
      }
      open = nu;
    }
    uit.push({ doos: { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }, pixels: px.length, rects: rects.length <= maxRect ? rects : null });
  }
  return uit;
}

/**
 * Splits the ink of one connected piece into strokes, so a line that crosses
 * another (an arrow's shaft over a door leaf) can be picked on its own: each
 * long run is a stroke, and the small bits (an arrow head, a corner) join
 * into groups with the bits next to them. `rects` are {x, y, w, h} in pixels.
 * Gives [{ rects, doos }] (doos: box of the group, in the same pixels).
 */
export function streken(rects, { lang = 10, naast = 2 } = {}) {
  const lange = [], kleine = [];
  for (const r of rects) (Math.max(r.w, r.h) >= lang ? lange : kleine).push(r);
  const uit = lange.map((r) => ({ rects: [r], doos: { x: r.x, y: r.y, width: r.w, height: r.h } }));
  // Small bits that touch (within `naast` pixels) are one group.
  const raak = (a, b) => a.x <= b.x + b.w + naast && b.x <= a.x + a.w + naast && a.y <= b.y + b.h + naast && b.y <= a.y + a.h + naast;
  const gezien = new Set();
  for (let i = 0; i < kleine.length; i++) {
    if (gezien.has(i)) continue;
    gezien.add(i);
    const rij = [i], groep = [];
    while (rij.length) {
      const n = rij.pop(); groep.push(kleine[n]);
      for (let j = 0; j < kleine.length; j++) if (!gezien.has(j) && raak(kleine[n], kleine[j])) { gezien.add(j); rij.push(j); }
    }
    const x0 = Math.min(...groep.map((r) => r.x)), y0 = Math.min(...groep.map((r) => r.y));
    const x1 = Math.max(...groep.map((r) => r.x + r.w)), y1 = Math.max(...groep.map((r) => r.y + r.h));
    uit.push({ rects: groep, doos: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } });
  }
  return uit;
}
