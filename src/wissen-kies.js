// Small helpers for Delete (wissen.js), pure so they can be tested.

const num = Number.isFinite;

/** The box of an annotation (x, y, width, height), or from its end points; null when it has none. */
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

/**
 * The colour of the paper just outside a box, as '#rrggbb': the median of the
 * pixels in a ring `dik` pixels wide around the box (RGBA data, w x h, `doos`
 * in the same pixels). White when the ring is empty. So a removed thing leaves
 * the sheet's own background, not a white patch on pink.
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

/** Page objects (paths) that lie wholly inside one of the boxes, give or take
 *  `marge` pt. After a redaction only the fill it paints is left in there, so
 *  these are exactly what the redaction itself added. Text is never taken. */
export function objectenInDozen(objecten, dozen, marge = 1.5) {
  const uit = [];
  for (const o of objecten || []) {
    if (!o || o.kind !== 'path' || !Array.isArray(o.bbox)) continue;
    const [x0, y0, x1, y1] = o.bbox;
    const binnen = (d) => x0 >= d.x - marge && y0 >= d.y - marge && x1 <= d.x + d.width + marge && y1 <= d.y + d.height + marge;
    if ((dozen || []).some(binnen)) uit.push(o);
  }
  return uit;
}
