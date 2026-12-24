// Small helpers for Delete (wissen.js), pure so they can be tested.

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
