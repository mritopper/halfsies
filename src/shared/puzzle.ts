// Deterministic daily puzzles. The same dayKey always produces the same three
// shapes on the client and the server, so scores are recomputed server-side.

import type { Line, Poly, Pt, Shape } from './geometry';
import { splitPct } from './geometry';

export type Round = {
  shape: Shape;
  /** Target share (in %) of one piece. 50 = cut it in half. */
  target: number;
  name: string;
  color: string;
  kind: string;
};

export type Puzzle = {
  dayKey: string;
  number: number;
  rounds: Round[];
};

/** Halfsies #1 is 2026-12-08 (UTC). */
const EPOCH = Date.UTC(2026, 11, 8);

export const dayKeyFor = (date: Date): string => date.toISOString().slice(0, 10);
export const todayKey = (): string => dayKeyFor(new Date());

export const dayNumber = (dayKey: string): number => {
  const [y, m, d] = dayKey.split('-').map(Number);
  return Math.round((Date.UTC(y!, m! - 1, d!) - EPOCH) / 86_400_000) + 1;
};

export const shiftDay = (dayKey: string, delta: number): string => {
  const [y, m, d] = dayKey.split('-').map(Number);
  return dayKeyFor(new Date(Date.UTC(y!, m! - 1, d! + delta)));
};

export const prettyDate = (dayKey: string): string => {
  const [y, m, d] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
};

// ---------------------------------------------------------------- random

export type Rng = () => number;

const hashString = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

export const mulberry32 = (seed: number): Rng => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const rngFor = (key: string): Rng => mulberry32(hashString(key));

const range = (r: Rng, lo: number, hi: number) => lo + (hi - lo) * r();
const pick = <T>(r: Rng, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- shape families

type Raw = { outer: Poly; holes: Poly[] };
type Family = { kind: string; nouns: readonly string[]; make: (r: Rng) => Raw };

const circle = (cx: number, cy: number, rad: number, n = 64): Poly =>
  Array.from({ length: n }, (_, i) => ({
    x: cx + Math.cos((i / n) * TAU) * rad,
    y: cy + Math.sin((i / n) * TAU) * rad,
  }));

const radial = (n: number, f: (t: number) => number): Poly =>
  Array.from({ length: n }, (_, i) => {
    const t = (i / n) * TAU;
    const rad = f(t);
    return { x: Math.cos(t) * rad, y: Math.sin(t) * rad };
  });

const blob: Family = {
  kind: 'blob',
  nouns: ['Pebble', 'Potato', 'Puddle', 'Bean', 'Cloudlet', 'Island'],
  make: (r) => {
    const waves = [2, 3, 4, 5].map((k) => ({ k, a: range(r, 0, 0.16 / Math.sqrt(k - 1)), p: range(r, 0, TAU) }));
    return { outer: radial(140, (t) => 1 + waves.reduce((s, w) => s + w.a * Math.sin(w.k * t + w.p), 0)), holes: [] };
  },
};

const drop: Family = {
  kind: 'drop',
  nouns: ['Teardrop', 'Raindrop', 'Leaf', 'Seed'],
  make: (r) => {
    const m = range(r, 1.2, 2.6);
    const pts: Poly = [];
    for (let i = 0; i < 140; i++) {
      const t = (i / 140) * TAU;
      pts.push({ x: Math.cos(t), y: Math.sin(t) * Math.pow(Math.sin(t / 2), m) });
    }
    return { outer: pts, holes: [] };
  },
};

const heart: Family = {
  kind: 'heart',
  nouns: ['Sweetheart', 'Valentine', 'Crush'],
  make: () => {
    const pts: Poly = [];
    for (let i = 0; i < 160; i++) {
      const t = (i / 160) * TAU;
      pts.push({
        x: 16 * Math.pow(Math.sin(t), 3),
        y: -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
      });
    }
    return { outer: pts, holes: [] };
  },
};

const star: Family = {
  kind: 'star',
  nouns: ['Star', 'Starfish', 'Sparkle', 'Burst'],
  make: (r) => {
    const n = Math.floor(range(r, 4, 9));
    const inner = range(r, 0.42, 0.68);
    const jitter = range(r, 0, 0.18);
    const pts: Poly = [];
    for (let i = 0; i < n * 2; i++) {
      const t = (i / (n * 2)) * TAU - Math.PI / 2;
      const rad = (i % 2 === 0 ? 1 : inner) * (1 + (r() - 0.5) * jitter);
      pts.push({ x: Math.cos(t) * rad, y: Math.sin(t) * rad });
    }
    return { outer: pts, holes: [] };
  },
};

const gear: Family = {
  kind: 'gear',
  nouns: ['Cog', 'Gear', 'Sprocket', 'Bottlecap'],
  make: (r) => {
    const teeth = Math.floor(range(r, 6, 13));
    const depth = range(r, 0.12, 0.24);
    const hole = r() < 0.55;
    const outer = radial(teeth * 16, (t) => {
      const ph = ((t / TAU) * teeth) % 1;
      return ph < 0.5 ? 1 : 1 - depth;
    });
    return { outer, holes: hole ? [circle(range(r, -0.1, 0.1), range(r, -0.1, 0.1), range(r, 0.2, 0.34))] : [] };
  },
};

const crescent: Family = {
  kind: 'crescent',
  nouns: ['Crescent', 'Moon', 'Croissant', 'Smile'],
  make: (r) => {
    const R = 1;
    const rr = range(r, 0.75, 0.95);
    const d = range(r, 0.35, 0.6);
    const ix = (R * R - rr * rr + d * d) / (2 * d);
    const iy = Math.sqrt(Math.max(0, R * R - ix * ix));
    const a0 = Math.atan2(iy, ix);
    const pts: Poly = [];
    const n = 90;
    // Outer arc: around the far (left) side of the big circle.
    for (let i = 0; i <= n; i++) {
      const t = a0 + ((TAU - 2 * a0) * i) / n;
      pts.push({ x: Math.cos(t) * R, y: Math.sin(t) * R });
    }
    // Inner arc: back along the near side of the bite circle.
    const b0 = Math.atan2(-iy, ix - d);
    const b1 = Math.atan2(iy, ix - d);
    const span = b0 - (b1 - TAU);
    for (let i = 1; i < n; i++) {
      const t = b0 - (span * i) / n;
      pts.push({ x: d + Math.cos(t) * rr, y: Math.sin(t) * rr });
    }
    return { outer: pts, holes: [] };
  },
};

const blocks: Family = {
  kind: 'blocks',
  nouns: ['Bracket', 'Staircase', 'Tetromino', 'Zigzag', 'Plus'],
  make: (r) => {
    const templates: Array<Array<[number, number]>> = [
      [[0, 0], [1, 0], [1, 2], [2, 2], [2, 3], [0, 3]], // L
      [[0, 0], [3, 0], [3, 1], [2, 1], [2, 3], [1, 3], [1, 1], [0, 1]], // T
      [[0, 0], [1, 0], [1, 2], [2, 2], [2, 0], [3, 0], [3, 3], [0, 3]], // U
      [[0, 0], [2, 0], [2, 1], [3, 1], [3, 2], [1, 2], [1, 1], [0, 1]], // Z
      [[1, 0], [2, 0], [2, 1], [3, 1], [3, 2], [2, 2], [2, 3], [1, 3], [1, 2], [0, 2], [0, 1], [1, 1]], // plus
      [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2], [3, 2], [3, 3], [0, 3]], // stairs
    ];
    const t = pick(r, templates);
    const sx = range(r, 0.8, 1.25);
    // Densify edges so the non-linear warp bends them a little.
    const pts: Poly = [];
    for (let i = 0; i < t.length; i++) {
      const [x0, y0] = t[i]!;
      const [x1, y1] = t[(i + 1) % t.length]!;
      for (let k = 0; k < 8; k++) {
        pts.push({ x: (x0 + ((x1 - x0) * k) / 8) * sx, y: y0 + ((y1 - y0) * k) / 8 });
      }
    }
    return { outer: pts, holes: [] };
  },
};

const arc: Family = {
  kind: 'arc',
  nouns: ['Boomerang', 'Rainbow', 'Horseshoe', 'Banana'],
  make: (r) => {
    const sweep = range(r, Math.PI * 0.9, Math.PI * 1.45);
    const thick = range(r, 0.3, 0.5);
    const taper = range(r, 0, 0.5);
    const pts: Poly = [];
    const n = 80;
    for (let i = 0; i <= n; i++) {
      const t = -sweep / 2 + (sweep * i) / n;
      pts.push({ x: Math.cos(t), y: Math.sin(t) });
    }
    for (let i = n; i >= 0; i--) {
      const t = -sweep / 2 + (sweep * i) / n;
      const w = thick * (1 - taper * (i / n));
      pts.push({ x: Math.cos(t) * (1 - w), y: Math.sin(t) * (1 - w) });
    }
    return { outer: pts, holes: [] };
  },
};

const bagel: Family = {
  kind: 'bagel',
  nouns: ['Bagel', 'Donut', 'Swiss Cheese', 'Lifebuoy'],
  make: (r) => {
    const base = blob.make(r);
    const nHoles = r() < 0.5 ? 1 : 2;
    const holes: Poly[] = [];
    if (nHoles === 1) {
      holes.push(circle(range(r, -0.25, 0.25), range(r, -0.2, 0.2), range(r, 0.25, 0.4)));
    } else {
      const a = range(r, 0, TAU);
      holes.push(circle(Math.cos(a) * 0.42, Math.sin(a) * 0.42, range(r, 0.16, 0.24)));
      holes.push(circle(-Math.cos(a) * 0.38, -Math.sin(a) * 0.38, range(r, 0.12, 0.2)));
    }
    return { outer: base.outer, holes };
  },
};

const EASY = [blob, drop, heart, blob, drop] as const;
const HARD = [star, gear, crescent, blocks, arc] as const;
const TWIST = [blob, star, crescent, blocks, arc, bagel, bagel, gear] as const;

const ADJECTIVES = [
  'Wobbly', 'Smug', 'Sleepy', 'Lopsided', 'Brave', 'Shy', 'Grumpy', 'Jolly', 'Sneaky', 'Dizzy',
  'Proud', 'Fancy', 'Humble', 'Cheeky', 'Restless', 'Tipsy', 'Polite', 'Feral', 'Cozy', 'Bashful',
];

const PALETTE = ['#F2B544', '#7FB8A4', '#E9897E', '#9AA9E8', '#C9A4E3', '#8FC46A', '#F09E5C', '#6CC3D5', '#E6A3C1', '#D8C25A'];

// ---------------------------------------------------------------- normalisation

/** Shear + gentle bend so shapes rarely have an exact symmetry axis. */
const warp = (raw: Raw, r: Rng, strength: number): Raw => {
  const sh = range(r, -0.25, 0.25) * strength;
  const bend = range(r, -0.18, 0.18) * strength;
  const squash = 1 + range(r, -0.2, 0.2) * strength;
  const rot = range(r, 0, TAU);
  const f = (p: Pt): Pt => {
    const x = (p.x + sh * p.y + bend * p.y * p.y) * squash;
    const y = p.y / squash;
    return { x: x * Math.cos(rot) - y * Math.sin(rot), y: x * Math.sin(rot) + y * Math.cos(rot) };
  };
  return { outer: raw.outer.map(f), holes: raw.holes.map((h) => h.map(f)) };
};

/** Fit into the board, leaving a margin so there's room to start a swipe. */
const fit = (raw: Raw, margin = 0.14): Shape => {
  const xs = raw.outer.map((p) => p.x);
  const ys = raw.outer.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const s = (1 - 2 * margin) / Math.max(maxX - minX, maxY - minY);
  const ox = (1 - (maxX - minX) * s) / 2 - minX * s;
  const oy = (1 - (maxY - minY) * s) / 2 - minY * s;
  const f = (p: Pt): Pt => ({ x: p.x * s + ox, y: p.y * s + oy });
  return { outer: raw.outer.map(f), holes: raw.holes.map((h) => h.map(f)) };
};

const makeRound = (r: Rng, families: readonly Family[], target: number, warpStrength: number): Round => {
  const fam = pick(r, families);
  const shape = fit(warp(fam.make(r), r, warpStrength));
  return {
    shape,
    target,
    kind: fam.kind,
    name: `${pick(r, ADJECTIVES)} ${pick(r, fam.nouns)}`,
    color: pick(r, PALETTE),
  };
};

export const TWIST_TARGETS = [20, 25, 30, 35, 40] as const;

export const puzzleFor = (dayKey: string): Puzzle => {
  const r = rngFor(`halfsies:${dayKey}`);
  return {
    dayKey,
    number: dayNumber(dayKey),
    rounds: [
      makeRound(r, EASY, 50, 0.7),
      makeRound(r, HARD, 50, 1),
      makeRound(r, TWIST, pick(r, TWIST_TARGETS), 1),
    ],
  };
};

/** Endless, unranked practice shapes. */
export const practiceRound = (seed: number): Round => {
  const r = mulberry32(seed);
  const t = r();
  if (t < 0.35) return makeRound(r, EASY, 50, 0.8);
  if (t < 0.75) return makeRound(r, HARD, 50, 1);
  return makeRound(r, TWIST, pick(r, TWIST_TARGETS), 1);
};

// ---------------------------------------------------------------- scoring

export type Score = {
  /** % of area on side A. */
  pct: number;
  /** The share of the piece that was judged against the target. */
  judged: number;
  /** Absolute error in percentage points. */
  err: number;
  points: number;
  tier: Tier;
};

export type Tier = 'perfect' | 'great' | 'good' | 'meh' | 'oops';

export const tierFor = (err: number): Tier =>
  err < 0.25 ? 'perfect' : err < 1 ? 'great' : err < 3 ? 'good' : err < 6 ? 'meh' : 'oops';

export const TIER_EMOJI: Record<Tier, string> = {
  perfect: '🎯',
  great: '🟩',
  good: '🟨',
  meh: '🟧',
  oops: '🟥',
};

export const TIER_WORD: Record<Tier, string> = {
  perfect: 'Surgical!',
  great: 'So close!',
  good: 'Nice cut',
  meh: 'A bit lopsided',
  oops: 'Yikes',
};

export const scoreCut = (round: Round, line: Line): Score => {
  const pct = splitPct(round.shape, line);
  const other = 100 - pct;
  // Either piece may be the one aimed at the target.
  const judged = Math.abs(pct - round.target) <= Math.abs(other - round.target) ? pct : other;
  const err = Math.abs(judged - round.target);
  const points = Math.round(100 * Math.exp(-err / 4));
  return { pct, judged, err, points, tier: tierFor(err) };
};

export const MAX_POINTS = 300;
