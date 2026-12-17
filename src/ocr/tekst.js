// Words from the OCR engine, put back into lines of text.

/** Words {text, left, top, width, height} to { tekst, hoogte }: lines top to bottom, words left to right.
 *  `hoogte` is the typical word height in points, for choosing a font size. */
export function regelsVanWoorden(woorden) {
  const w = (woorden || []).filter((x) => x && typeof x.text === 'string' && x.text.trim() && x.height > 0);
  if (!w.length) return { tekst: '', hoogte: 0 };
  const regels = [];
  for (const x of [...w].sort((a, b) => (a.top + a.height / 2) - (b.top + b.height / 2))) {
    const mid = x.top + x.height / 2;
    // The line this word sits on: its middle falls inside the line's band.
    const r = regels.find((l) => mid >= l.top && mid <= l.bottom);
    if (r) { r.w.push(x); r.top = Math.min(r.top, x.top); r.bottom = Math.max(r.bottom, x.top + x.height); }
    else regels.push({ w: [x], top: x.top, bottom: x.top + x.height });
  }
  regels.sort((a, b) => a.top - b.top);
  const tekst = regels.map((l) => l.w.sort((a, b) => a.left - b.left).map((x) => x.text.trim()).join(' ')).join('\n');
  const h = w.map((x) => x.height).sort((a, b) => a - b);
  return { tekst, hoogte: h[Math.floor(h.length / 2)] };
}

/** A font size (pt) that fits `regels` lines in a box `hoogte` pt tall, when the engine gave no word heights. */
export function lettergrootteVoorRegels(hoogte, regels) {
  const n = Math.max(1, regels | 0);
  return Math.max(6, Math.min(48, Math.round((hoogte / (n * 1.4)) * 2) / 2));
}
