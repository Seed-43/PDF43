// Seed43 elements as PDF lines instead of a picture.
//
// Open PDF Studio saves an extension's markup that only has render(ctx, ann)
// with a PNG of that drawing: one picture per element, up to 2048 px across,
// which made drawings with many elements several times bigger, and soft when
// printed. This runs the same render against a small recording context that
// turns the canvas calls into PDF drawing operators: paths, strokes, fills,
// dashes, transparency, clipping and text in Helvetica. Anything it does not
// know (images, gradients, Path2D, characters Helvetica cannot show) throws,
// and the app then saves the picture as before.

const KAPPA_MAX_ARC = Math.PI / 2;

const NAMED = {
  black: [0, 0, 0], white: [255, 255, 255], red: [255, 0, 0], green: [0, 128, 0], blue: [0, 0, 255],
  yellow: [255, 255, 0], orange: [255, 165, 0], gray: [128, 128, 128], grey: [128, 128, 128],
  purple: [128, 0, 128], magenta: [255, 0, 255], cyan: [0, 255, 255], lime: [0, 255, 0],
  navy: [0, 0, 128], teal: [0, 128, 128], maroon: [128, 0, 0], olive: [128, 128, 0], silver: [192, 192, 192],
  brown: [165, 42, 42], pink: [255, 192, 203], darkgray: [169, 169, 169], darkgrey: [169, 169, 169],
  lightgray: [211, 211, 211], lightgrey: [211, 211, 211],
};

/** CSS colour → { rgb: [r,g,b] 0..1, a } or throws. */
export function parseCssColor(value) {
  if (typeof value !== 'string') throw new TypeError('Only colour strings can be saved as vectors');
  const s = value.trim().toLowerCase();
  if (s === 'transparent') return { rgb: [0, 0, 0], a: 0 };
  if (NAMED[s]) return { rgb: NAMED[s].map(v => v / 255), a: 1 };
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map(c => c + c).join('');
    if (h.length !== 6 && h.length !== 8) throw new RangeError(`Unknown colour ${value}`);
    const n = i => parseInt(h.slice(i, i + 2), 16);
    return { rgb: [n(0) / 255, n(2) / 255, n(4) / 255], a: h.length === 8 ? n(6) / 255 : 1 };
  }
  m = /^rgba?\(([^)]*)\)$/.exec(s);
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) throw new RangeError(`Unknown colour ${value}`);
    const kanaal = p => (p.endsWith('%') ? parseFloat(p) * 2.55 : parseFloat(p));
    const rgb = parts.slice(0, 3).map(kanaal);
    let a = 1;
    if (parts[3] != null) a = parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
    if (![...rgb, a].every(Number.isFinite)) throw new RangeError(`Unknown colour ${value}`);
    return { rgb: rgb.map(v => Math.min(255, Math.max(0, v)) / 255), a: Math.min(1, Math.max(0, a)) };
  }
  throw new RangeError(`Unknown colour ${value}`);
}

/** CSS font shorthand → { size, bold, italic }. */
export function parseCssFont(value) {
  const s = String(value || '10px sans-serif').toLowerCase();
  const m = /(\d+(?:\.\d+)?)px/.exec(s);
  const size = m ? parseFloat(m[1]) : 10;
  const bold = /\bbold\b|\b[6-9]00\b/.test(s);
  const italic = /\bitalic\b|\boblique\b/.test(s);
  return { size, bold, italic };
}

const mul = (a, b) => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];
const pt = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const n = v => {
  if (!Number.isFinite(v)) throw new RangeError('Non-finite coordinate');
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
};

const CAP = { butt: 0, round: 1, square: 2 };
const JOIN = { miter: 0, round: 1, bevel: 2 };

/**
 * A recording stand-in for CanvasRenderingContext2D. `base` maps the handler's
 * coordinates to the form XObject's. `fonts` gives { regular, bold, italic,
 * boldItalic } objects with encodeText(text) and widthOfTextAtSize(text, size).
 */
export class PdfRecordingContext {
  constructor(base, fonts) {
    this._base = base;
    this._fonts = fonts;
    this._ops = [];
    this._path = [];
    this._hasPoint = false;
    this._start = null;
    this._usedFonts = new Map();
    this._gstates = new Map();
    this._drew = false;
    this._stack = [];
    this._s = {
      m: [1, 0, 0, 1, 0, 0], strokeStyle: '#000000', fillStyle: '#000000', lineWidth: 1, dash: [], dashOffset: 0,
      lineCap: 'butt', lineJoin: 'miter', miterLimit: 10, globalAlpha: 1, font: '10px sans-serif',
      textAlign: 'start', textBaseline: 'alphabetic', clips: 0,
    };
    this.canvas = { width: 0, height: 0 };
  }

  // ── state ──
  get strokeStyle() { return this._s.strokeStyle; } set strokeStyle(v) { this._s.strokeStyle = v; }
  get fillStyle() { return this._s.fillStyle; } set fillStyle(v) { this._s.fillStyle = v; }
  get lineWidth() { return this._s.lineWidth; } set lineWidth(v) { if (Number.isFinite(v) && v > 0) this._s.lineWidth = v; }
  get lineCap() { return this._s.lineCap; } set lineCap(v) { if (v in CAP) this._s.lineCap = v; }
  get lineJoin() { return this._s.lineJoin; } set lineJoin(v) { if (v in JOIN) this._s.lineJoin = v; }
  get miterLimit() { return this._s.miterLimit; } set miterLimit(v) { if (Number.isFinite(v) && v > 0) this._s.miterLimit = v; }
  get lineDashOffset() { return this._s.dashOffset; } set lineDashOffset(v) { if (Number.isFinite(v)) this._s.dashOffset = v; }
  get globalAlpha() { return this._s.globalAlpha; } set globalAlpha(v) { if (Number.isFinite(v) && v >= 0 && v <= 1) this._s.globalAlpha = v; }
  get font() { return this._s.font; } set font(v) { this._s.font = String(v); }
  get textAlign() { return this._s.textAlign; } set textAlign(v) { this._s.textAlign = v; }
  get textBaseline() { return this._s.textBaseline; } set textBaseline(v) { this._s.textBaseline = v; }
  get globalCompositeOperation() { return 'source-over'; }
  set globalCompositeOperation(v) { if (v !== 'source-over') throw new Error('Composite operations cannot be saved as vectors'); }

  setLineDash(d) { this._s.dash = Array.isArray(d) && d.every(Number.isFinite) ? (d.length % 2 ? [...d, ...d] : [...d]) : []; }
  getLineDash() { return [...this._s.dash]; }

  save() { this._stack.push({ ...this._s, m: [...this._s.m], dash: [...this._s.dash], clips: 0 }); this._s.clips = 0; }
  restore() {
    if (!this._stack.length) return;
    for (let i = 0; i < this._s.clips; i++) this._ops.push('Q');
    this._s = this._stack.pop();
  }

  // ── transforms ──
  transform(a, b, c, d, e, f) { this._s.m = mul(this._s.m, [a, b, c, d, e, f]); }
  setTransform(a, b, c, d, e, f) {
    if (typeof a === 'object' && a) ({ a, b, c, d, e, f } = a);
    if (a === undefined) { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; }
    this._s.m = [a, b, c, d, e, f];
  }
  resetTransform() { this._s.m = [1, 0, 0, 1, 0, 0]; }
  getTransform() { const [a, b, c, d, e, f] = this._s.m; return { a, b, c, d, e, f }; }
  translate(x, y) { this.transform(1, 0, 0, 1, x, y); }
  scale(x, y) { this.transform(x, 0, 0, y, 0, 0); }
  rotate(r) { const c = Math.cos(r), s = Math.sin(r); this.transform(c, s, -s, c, 0, 0); }

  _full() { return mul(this._base, this._s.m); }
  _p(x, y) { return pt(this._full(), x, y); }

  // ── paths ──
  beginPath() { this._path = []; this._hasPoint = false; this._start = null; }
  moveTo(x, y) {
    const [X, Y] = this._p(x, y);
    this._path.push(`${n(X)} ${n(Y)} m`);
    this._hasPoint = true; this._start = [X, Y]; this._last = [X, Y];
  }
  lineTo(x, y) {
    if (!this._hasPoint) { this.moveTo(x, y); return; }
    const [X, Y] = this._p(x, y);
    this._path.push(`${n(X)} ${n(Y)} l`);
    this._last = [X, Y];
  }
  bezierCurveTo(x1, y1, x2, y2, x, y) {
    if (!this._hasPoint) this.moveTo(x1, y1);
    const a = this._p(x1, y1), b = this._p(x2, y2), c = this._p(x, y);
    this._path.push(`${n(a[0])} ${n(a[1])} ${n(b[0])} ${n(b[1])} ${n(c[0])} ${n(c[1])} c`);
    this._last = c;
  }
  quadraticCurveTo(cx, cy, x, y) {
    if (!this._hasPoint) this.moveTo(cx, cy);
    const p0 = this._last, q = this._p(cx, cy), p = this._p(x, y);
    const c1 = [p0[0] + 2 / 3 * (q[0] - p0[0]), p0[1] + 2 / 3 * (q[1] - p0[1])];
    const c2 = [p[0] + 2 / 3 * (q[0] - p[0]), p[1] + 2 / 3 * (q[1] - p[1])];
    this._path.push(`${n(c1[0])} ${n(c1[1])} ${n(c2[0])} ${n(c2[1])} ${n(p[0])} ${n(p[1])} c`);
    this._last = p;
  }
  closePath() {
    if (!this._hasPoint) return;
    this._path.push('h');
    if (this._start) this._last = this._start;
  }
  rect(x, y, w, h) {
    this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath();
    this.moveTo(x, y);
    this._path.pop();   // the trailing moveTo only sets the current point
    this._hasPoint = true;
  }
  arc(x, y, r, a0, a1, ccw = false) { this.ellipse(x, y, r, r, 0, a0, a1, ccw); }
  ellipse(x, y, rx, ry, rot, a0, a1, ccw = false) {
    if (!(rx >= 0 && ry >= 0)) throw new RangeError('Negative radius');
    const tau = Math.PI * 2;
    let sweep = a1 - a0;
    if (!ccw) {
      if (sweep >= tau) sweep = tau;
      else { sweep %= tau; if (sweep < 0) sweep += tau; }
    } else {
      if (sweep <= -tau) sweep = -tau;
      else { sweep %= tau; if (sweep > 0) sweep -= tau; }
    }
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const at = t => {
      const ex = rx * Math.cos(t), ey = ry * Math.sin(t);
      return [x + ex * cr - ey * sr, y + ex * sr + ey * cr];
    };
    const d = t => {
      const ex = -rx * Math.sin(t), ey = ry * Math.cos(t);
      return [ex * cr - ey * sr, ex * sr + ey * cr];
    };
    const p0 = at(a0);
    if (this._hasPoint) this.lineTo(p0[0], p0[1]); else this.moveTo(p0[0], p0[1]);
    if (sweep === 0) return;
    const segs = Math.max(1, Math.ceil(Math.abs(sweep) / KAPPA_MAX_ARC - 1e-9));
    const step = sweep / segs;
    const k = 4 / 3 * Math.tan(step / 4);
    let t = a0;
    for (let i = 0; i < segs; i++) {
      const t2 = t + step;
      const pa = at(t), pb = at(t2), da = d(t), db = d(t2);
      this.bezierCurveTo(pa[0] + k * da[0], pa[1] + k * da[1], pb[0] - k * db[0], pb[1] - k * db[1], pb[0], pb[1]);
      t = t2;
    }
  }

  // ── painting ──
  _scaleFactor() { const m = this._full(); return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); }

  _gs(alpha, which) {
    if (alpha >= 1) return '';
    const key = `${which}${Math.round(alpha * 1000)}`;
    if (!this._gstates.has(key)) this._gstates.set(key, { name: `GS${this._gstates.size}`, which, alpha: Math.round(alpha * 1000) / 1000 });
    return `/${this._gstates.get(key).name} gs `;
  }

  _strokeSetup() {
    const c = parseCssColor(this._s.strokeStyle);
    const a = c.a * this._s.globalAlpha;
    if (a <= 0) return null;
    const k = this._scaleFactor();
    const dash = this._s.dash.length ? `[${this._s.dash.map(v => n(v * k)).join(' ')}] ${n(this._s.dashOffset * k)} d ` : '';
    return `${this._gs(a, 'CA')}${c.rgb.map(n).join(' ')} RG ${n(this._s.lineWidth * k)} w ${CAP[this._s.lineCap]} J ${JOIN[this._s.lineJoin]} j ${n(this._s.miterLimit)} M ${dash}`;
  }

  _fillSetup() {
    const c = parseCssColor(this._s.fillStyle);
    const a = c.a * this._s.globalAlpha;
    if (a <= 0) return null;
    return `${this._gs(a, 'ca')}${c.rgb.map(n).join(' ')} rg `;
  }

  stroke(path) {
    if (path !== undefined) throw new TypeError('Path2D cannot be saved as vectors');
    if (!this._path.length) return;
    const setup = this._strokeSetup();
    if (setup == null) return;
    this._ops.push(`q ${setup}${this._path.join(' ')} S Q`);
    this._drew = true;
  }

  fill(a, b) {
    if ((a !== undefined && typeof a !== 'string') || b !== undefined) throw new TypeError('Path2D cannot be saved as vectors');
    if (!this._path.length) return;
    const setup = this._fillSetup();
    if (setup == null) return;
    this._ops.push(`q ${setup}${this._path.join(' ')} ${a === 'evenodd' ? 'f*' : 'f'} Q`);
    this._drew = true;
  }

  clip(a, b) {
    if ((a !== undefined && typeof a !== 'string') || b !== undefined) throw new TypeError('Path2D cannot be saved as vectors');
    this._ops.push(`q ${this._path.join(' ')} ${a === 'evenodd' ? 'W*' : 'W'} n`);
    this._s.clips++;
  }

  _withTempPath(fn) {
    const saved = [this._path, this._hasPoint, this._start, this._last];
    this.beginPath();
    try { fn(); } finally { [this._path, this._hasPoint, this._start, this._last] = saved; }
  }
  strokeRect(x, y, w, h) { this._withTempPath(() => { this.rect(x, y, w, h); this.stroke(); }); }
  fillRect(x, y, w, h) { this._withTempPath(() => { this.rect(x, y, w, h); this.fill(); }); }
  clearRect() {
    // Clearing an empty drawing changes nothing; clearing drawn parts cannot be done with vectors.
    if (this._drew) throw new Error('clearRect over drawn content cannot be saved as vectors');
  }

  // ── text ──
  _font() {
    const f = parseCssFont(this._s.font);
    const key = f.bold ? (f.italic ? 'boldItalic' : 'bold') : (f.italic ? 'italic' : 'regular');
    const font = this._fonts?.[key];
    if (!font) throw new Error('No font for vector text');
    if (!this._usedFonts.has(key)) this._usedFonts.set(key, { name: `F${this._usedFonts.size}`, font });
    return { ...f, font, name: this._usedFonts.get(key).name };
  }

  measureText(text) {
    const f = this._font();
    return { width: f.font.widthOfTextAtSize(String(text), f.size) };
  }

  _text(text, x, y, mode) {
    text = String(text ?? '');
    if (!text) return;
    const f = this._font();
    const hex = f.font.encodeText(text);   // throws on characters the font cannot show
    const w = f.font.widthOfTextAtSize(text, f.size);
    const al = this._s.textAlign;
    const rtl = false;
    let dx = 0;
    if (al === 'center') dx = -w / 2;
    else if (al === 'right' || (al === 'end' && !rtl)) dx = -w;
    const bl = this._s.textBaseline;
    let dy = 0;   // canvas y is down: a positive dy moves the baseline down
    if (bl === 'top' || bl === 'hanging') dy = 0.78 * f.size;
    else if (bl === 'middle') dy = 0.35 * f.size;
    else if (bl === 'bottom' || bl === 'ideographic') dy = -0.21 * f.size;
    const setup = mode === 'fill' ? this._fillSetup() : this._strokeSetup();
    if (setup == null) return;
    // Glyph space is y-up: flip it into the handler's y-down space.
    const tm = mul(this._full(), [1, 0, 0, -1, x + dx, y + dy]);
    this._ops.push(`q ${setup}BT /${f.name} ${n(f.size)} Tf ${mode === 'fill' ? 0 : 1} Tr ${tm.map(n).join(' ')} Tm ${hex.toString()} Tj ET Q`);
    this._drew = true;
  }
  fillText(text, x, y) { this._text(text, x, y, 'fill'); }
  strokeText(text, x, y) { this._text(text, x, y, 'stroke'); }

  /** The content stream text, closing clips that were never restored. */
  contents() {
    while (this._stack.length) this.restore();
    const close = Array(this._s.clips).fill('Q');
    return [...this._ops, ...close].join('\n');
  }
  usedFonts() { return [...this._usedFonts.values()]; }
  gstates() { return [...this._gstates.values()]; }
}

/**
 * Matrix from the handler's coordinates to a form XObject of `width` x
 * `height` PDF units, matching how the PNG appearance was placed (including
 * the page rotation turn of the image).
 */
export function vectorBaseMatrix(bounds, width, height, pageRotation = 0) {
  const rotation = ((pageRotation % 360) + 360) % 360;
  if (![0, 90, 180, 270].includes(rotation)) throw new RangeError('Unsupported page rotation');
  const W = bounds.width, H = bounds.height;
  // handler → unrotated image (y down, W x H)
  let m = [1, 0, 0, 1, -bounds.x, -bounds.y];
  let iw = W, ih = H;
  // the same turn renderPluginAnnotationPng gives the image
  if (rotation === 90) { m = mul([0, -1, 1, 0, 0, W], m); iw = H; ih = W; }
  else if (rotation === 180) { m = mul([-1, 0, 0, -1, W, H], m); }
  else if (rotation === 270) { m = mul([0, 1, -1, 0, H, 0], m); iw = H; ih = W; }
  // image (y down) → form (y up)
  return mul([width / iw, 0, 0, -height / ih, 0, height], m);
}

/**
 * Record a plugin's render handler as PDF drawing operators. Returns
 * { contents, fonts: [{name, font}], gstates: [{name, which, alpha}] }, or
 * throws when the drawing cannot be saved as vectors.
 */
export function recordPluginAnnotationVector(annotation, handler, width, height, pageRotation, fonts) {
  if (typeof handler?.render !== 'function') throw new Error('Persistent plugin annotation needs a render handler');
  const bounds = handler.getBounds?.(annotation) || annotation;
  if (![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite) ||
      bounds.width <= 0 || bounds.height <= 0) throw new RangeError('Plugin annotation needs finite bounds');
  const ctx = new PdfRecordingContext(vectorBaseMatrix(bounds, width, height, pageRotation), fonts);
  handler.render(ctx, annotation);
  const contents = ctx.contents();
  if (!contents.trim()) throw new Error('Nothing drawn');
  return { contents, fonts: ctx.usedFonts(), gstates: ctx.gstates() };
}
