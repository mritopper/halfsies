// Plane geometry for Halfsies. Everything lives in normalised board space:
// the board is the unit square, x to the right, y downwards.

export type Pt = { x: number; y: number };
export type Poly = Pt[];
export type Shape = { outer: Poly; holes: Poly[] };
/** An infinite cutting line through a and b. */
export type Line = { a: Pt; b: Pt };

export const polyArea = (poly: Poly): number => {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    s += p.x * q.y - q.x * p.y;
  }
  return Math.abs(s) / 2;
};

export const shapeArea = (shape: Shape): number =>
  polyArea(shape.outer) - shape.holes.reduce((t, h) => t + polyArea(h), 0);

/** Signed side of p relative to the line: > 0 is "left" (side A). */
export const side = (line: Line, p: Pt): number =>
  (line.b.x - line.a.x) * (p.y - line.a.y) - (line.b.y - line.a.y) * (p.x - line.a.x);

/**
 * Sutherland–Hodgman clip of a (possibly concave) polygon against one
 * half-plane. Concave inputs can come back with zero-width bridges, which
 * leave the area and the even-odd fill unchanged.
 */
export const clipPoly = (poly: Poly, line: Line, keep: 1 | -1): Poly => {
  const out: Poly = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const cur = poly[i]!;
    const prev = poly[(i + n - 1) % n]!;
    const sc = side(line, cur) * keep;
    const sp = side(line, prev) * keep;
    if (sc >= 0) {
      if (sp < 0) out.push(intersect(prev, cur, sp, sc));
      out.push(cur);
    } else if (sp >= 0) {
      out.push(intersect(prev, cur, sp, sc));
    }
  }
  return out;
};

const intersect = (p: Pt, q: Pt, sp: number, sq: number): Pt => {
  const t = sp / (sp - sq);
  return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
};

export const clipShape = (shape: Shape, line: Line, keep: 1 | -1): Shape => ({
  outer: clipPoly(shape.outer, line, keep),
  holes: shape.holes.map((h) => clipPoly(h, line, keep)).filter((h) => h.length >= 3),
});

/** Percentage of the shape's area on side A (left) of the line. */
export const splitPct = (shape: Shape, line: Line): number => {
  const total = shapeArea(shape);
  if (total <= 0) return 0;
  const a = shapeArea(clipShape(shape, line, 1));
  return Math.max(0, Math.min(100, (a / total) * 100));
};

export const centroid = (poly: Poly): Pt => {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const c = p.x * q.y - q.x * p.y;
    a += c;
    cx += (p.x + q.x) * c;
    cy += (p.y + q.y) * c;
  }
  if (Math.abs(a) < 1e-9) {
    const n = Math.max(1, poly.length);
    return {
      x: poly.reduce((t, p) => t + p.x, 0) / n,
      y: poly.reduce((t, p) => t + p.y, 0) / n,
    };
  }
  return { x: cx / (3 * a), y: cy / (3 * a) };
};

export const lineLength = (l: Line): number => Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y);

/** Point on the line closest to p. */
export const project = (l: Line, p: Pt): Pt => {
  const dx = l.b.x - l.a.x;
  const dy = l.b.y - l.a.y;
  const len2 = dx * dx + dy * dy || 1;
  const t = ((p.x - l.a.x) * dx + (p.y - l.a.y) * dy) / len2;
  return { x: l.a.x + dx * t, y: l.a.y + dy * t };
};

/** Does the line actually pass through the shape (both sides non-empty)? */
export const crossesShape = (shape: Shape, line: Line): boolean => {
  const pct = splitPct(shape, line);
  return pct > 0.05 && pct < 99.95;
};

/**
 * Average many cut lines into one "hive" line: mean direction by
 * doubled-angle averaging (direction is sign-free), through the mean of each
 * line's closest point to the shape centroid.
 */
export const averageLines = (lines: Line[], anchor: Pt): Line | null => {
  if (lines.length === 0) return null;
  let c = 0;
  let s = 0;
  let px = 0;
  let py = 0;
  for (const l of lines) {
    const ang = Math.atan2(l.b.y - l.a.y, l.b.x - l.a.x);
    c += Math.cos(2 * ang);
    s += Math.sin(2 * ang);
    const p = project(l, anchor);
    px += p.x;
    py += p.y;
  }
  const ang = Math.atan2(s, c) / 2;
  const p = { x: px / lines.length, y: py / lines.length };
  return {
    a: { x: p.x - Math.cos(ang) * 0.5, y: p.y - Math.sin(ang) * 0.5 },
    b: { x: p.x + Math.cos(ang) * 0.5, y: p.y + Math.sin(ang) * 0.5 },
  };
};

export const encodeLine = (l: Line): string =>
  [l.a.x, l.a.y, l.b.x, l.b.y].map((v) => v.toFixed(4)).join(',');

export const decodeLine = (s: string): Line | null => {
  const v = s.split(',').map(Number);
  if (v.length !== 4 || v.some((n) => !Number.isFinite(n))) return null;
  return { a: { x: v[0]!, y: v[1]! }, b: { x: v[2]!, y: v[3]! } };
};
