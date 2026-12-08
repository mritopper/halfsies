import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { Line, Pt, Shape } from '../../shared/geometry';
import { clipShape, crossesShape, project, centroid } from '../../shared/geometry';
import type { Round } from '../../shared/puzzle';
import type { RoundStats } from '../../shared/api';

export type BoardResult = {
  line: Line;
  pct: number;
  judged: number;
  stats?: RoundStats | null;
};

type Props = {
  round: Round;
  line?: Line | null;
  onLine?: ((l: Line | null) => void) | undefined;
  result?: BoardResult | null;
  /** Animate the cut when the result first appears. */
  animate?: boolean;
  hint?: boolean;
  label?: string;
  className?: string;
};

type Palette = { paper: string; ink: string; ink2: string; accent: string; hive: string; dot: string; font: string };

const readPalette = (el: Element): Palette => {
  const cs = getComputedStyle(el);
  const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
  return {
    paper: v('--paper', '#F6F1E7'),
    ink: v('--ink', '#1F1B16'),
    ink2: v('--ink-2', '#5C5349'),
    accent: v('--accent', '#E8553D'),
    hive: v('--hive', '#1E9E8C'),
    dot: v('--dot', 'rgba(31,27,22,0.10)'),
    font: v('--font-display', 'system-ui'),
  };
};

const HANDLE_HIT = 0.06;

const unit = (l: Line) => {
  const dx = l.b.x - l.a.x;
  const dy = l.b.y - l.a.y;
  const len = Math.hypot(dx, dy) || 1;
  return { dx: dx / len, dy: dy / len, nx: -dy / len, ny: dx / len };
};

const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

/** Mix a hex colour toward white (amt > 0) or black (amt < 0). */
const shade = (hex: string, amt: number) => {
  const n = parseInt(hex.replace('#', ''), 16);
  const f = (c: number) => Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt));
  const r = f((n >> 16) & 255);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `rgb(${r},${g},${b})`;
};

export const Board = ({ round, line = null, onLine, result = null, animate = false, hint = false, label, className }: Props) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ mode: 'new' | 'a' | 'b' | 'move'; start: Pt; orig: Line | null } | null>(null);
  const animStart = useRef<number>(0);
  const lineRef = useRef<Line | null>(line);
  useLayoutEffect(() => {
    lineRef.current = line;
  }, [line]);
  const interactive = Boolean(onLine) && !result;

  useEffect(() => {
    animStart.current = animate ? performance.now() : performance.now() - 10_000;
  }, [result, animate]);

  const draw = useCallback(
    (now: number): boolean => {
      const canvas = canvasRef.current;
      if (!canvas) return false;
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;
      const dpr = window.devicePixelRatio || 1;
      const cssW = canvas.clientWidth;
      if (cssW === 0) return false;
      if (canvas.width !== Math.round(cssW * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssW * dpr);
      }
      const S = canvas.width;
      const px = S / cssW; // device px per css px
      const P = readPalette(canvas);
      const X = (x: number) => x * S;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, S, S);

      // Dot grid.
      ctx.fillStyle = P.dot;
      const step = S / 20;
      for (let gx = step / 2; gx < S; gx += step) {
        for (let gy = step / 2; gy < S; gy += step) {
          ctx.beginPath();
          ctx.arc(gx, gy, 1.1 * px, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const tracePoly = (poly: Pt[], off: Pt = { x: 0, y: 0 }) => {
        poly.forEach((p, i) => {
          const x = X(p.x + off.x);
          const y = X(p.y + off.y);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
      };
      const traceShape = (s: Shape, off?: Pt) => {
        ctx.beginPath();
        tracePoly(s.outer, off);
        s.holes.forEach((h) => tracePoly(h, off));
      };
      const fillShape = (s: Shape, fill: string, off?: Pt, stroke = true) => {
        if (s.outer.length < 3) return;
        // Paper-cut drop shadow.
        traceShape(s, { x: (off?.x ?? 0) + 0.006, y: (off?.y ?? 0) + 0.01 });
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        ctx.fill('evenodd');
        traceShape(s, off);
        ctx.fillStyle = fill;
        ctx.fill('evenodd');
        if (stroke) {
          ctx.lineWidth = 2.2 * px;
          ctx.lineJoin = 'round';
          ctx.strokeStyle = P.ink;
          ctx.stroke();
        }
      };
      const strokeInfinite = (l: Line, color: string, width: number, dash: number[] = []) => {
        const u = unit(l);
        ctx.beginPath();
        ctx.moveTo(X(l.a.x - u.dx * 3), X(l.a.y - u.dy * 3));
        ctx.lineTo(X(l.a.x + u.dx * 3), X(l.a.y + u.dy * 3));
        ctx.setLineDash(dash.map((d) => d * px));
        ctx.lineWidth = width * px;
        ctx.strokeStyle = color;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.setLineDash([]);
      };
      const pill = (at: Pt, text: string, bg: string, fg: string, size = Math.max(10, Math.min(15, cssW * 0.042))) => {
        ctx.font = `700 ${size * px}px ${P.font}`;
        const w = ctx.measureText(text).width + size * 0.95 * px;
        const h = size * 1.65 * px;
        const x = Math.max(4 * px, Math.min(S - w - 4 * px, X(at.x) - w / 2));
        const y = Math.max(4 * px, Math.min(S - h - 4 * px, X(at.y) - h / 2));
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, h / 2);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.lineWidth = 1.5 * px;
        ctx.strokeStyle = P.ink;
        ctx.stroke();
        ctx.fillStyle = fg;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x + w / 2, y + h / 2 + 1 * px);
      };

      let animating = false;

      if (!result) {
        fillShape(round.shape, round.color);
        const l = lineRef.current;
        if (l) {
          const ok = crossesShape(round.shape, l);
          strokeInfinite(l, ok ? P.ink : P.ink2, 2.2, [9, 7]);
          for (const h of [l.a, l.b]) {
            ctx.beginPath();
            ctx.arc(X(h.x), X(h.y), 9 * px, 0, Math.PI * 2);
            ctx.fillStyle = P.paper;
            ctx.fill();
            ctx.lineWidth = 2.2 * px;
            ctx.strokeStyle = P.ink;
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(X(h.x), X(h.y), 3 * px, 0, Math.PI * 2);
            ctx.fillStyle = P.accent;
            ctx.fill();
          }
        } else if (hint) {
          // Ghost finger demonstrating the swipe (never along a real answer).
          const t = ((now % 2600) / 2600) * 1.4;
          const k = easeInOut(clamp01(t));
          const a = { x: 0.08, y: 0.2 };
          const b = { x: 0.92, y: 0.3 };
          const cur = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
          const alpha = t > 1.15 ? 1 - (t - 1.15) / 0.25 : 1;
          ctx.globalAlpha = Math.max(0, alpha) * 0.85;
          ctx.beginPath();
          ctx.moveTo(X(a.x), X(a.y));
          ctx.lineTo(X(cur.x), X(cur.y));
          ctx.setLineDash([9 * px, 7 * px]);
          ctx.lineWidth = 2.2 * px;
          ctx.strokeStyle = P.ink;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(X(cur.x), X(cur.y), 13 * px, 0, Math.PI * 2);
          ctx.fillStyle = P.accent;
          ctx.globalAlpha *= 0.55;
          ctx.fill();
          ctx.globalAlpha = 1;
          animating = true;
        }
      } else {
        const t = (now - animStart.current) / 1000;
        animating = t < 2.2;
        const l = result.line;
        const u = unit(l);
        // Pop apart, hold, settle back to a hairline gap.
        const gap =
          t < 0.35 ? easeOutBack(clamp01(t / 0.35)) * 0.04 : t < 0.9 ? 0.04 : 0.04 - easeInOut(clamp01((t - 0.9) / 0.45)) * 0.034;
        const A = clipShape(round.shape, l, 1);
        const B = clipShape(round.shape, l, -1);
        const judgedIsA = Math.abs(result.pct - result.judged) < 1e-6;
        const twist = round.target !== 50;
        const colA = twist && !judgedIsA ? shade(round.color, 0.45) : round.color;
        const colB = twist ? (judgedIsA ? shade(round.color, 0.45) : round.color) : shade(round.color, -0.12);
        fillShape(A, colA, { x: u.nx * gap, y: u.ny * gap });
        fillShape(B, colB, { x: -u.nx * gap, y: -u.ny * gap });

        // The crowd's cuts, clipped to the shape, fading in after the pop.
        const crowd = result.stats?.crowd ?? [];
        const crowdFade = clamp01((t - 1.1) / 0.6);
        if (crowd.length && crowdFade > 0) {
          ctx.save();
          traceShape(round.shape);
          ctx.clip('evenodd');
          ctx.globalAlpha = crowdFade * Math.max(0.07, Math.min(0.4, 5 / crowd.length));
          for (const c of crowd) strokeInfinite(c, P.ink, 1.4);
          ctx.restore();
          ctx.globalAlpha = 1;
        }
        const hive = result.stats?.hive;
        if (hive && crowdFade > 0) {
          ctx.globalAlpha = crowdFade;
          strokeInfinite(hive.line, P.hive, 2.6, [3, 6]);
          ctx.globalAlpha = 1;
        }
        strokeInfinite(l, P.accent, 3.2);

        const labelIn = clamp01((t - 0.25) / 0.3);
        if (labelIn > 0) {
          const mid = project(l, centroid(round.shape.outer));
          ctx.globalAlpha = labelIn;
          const off = cssW < 260 ? 0.15 : 0.11;
          const a = result.pct;
          const fmt = (v: number) => `${v.toFixed(1)}%`;
          pill({ x: mid.x + u.nx * off, y: mid.y + u.ny * off }, fmt(a), P.paper, P.ink);
          pill({ x: mid.x - u.nx * off, y: mid.y - u.ny * off }, fmt(100 - a), P.paper, P.ink);
          ctx.globalAlpha = 1;
        }
      }
      return animating;
    },
    [round, result, hint]
  );

  // Redraw on prop change, keep animating while needed.
  useEffect(() => {
    let raf = 0;
    const loop = (now: number) => {
      if (draw(now)) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [draw, line]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver(() => draw(performance.now() + 10_000));
    ro.observe(canvas);
    void document.fonts?.ready.then(() => draw(performance.now() + 10_000));
    return () => ro.disconnect();
  }, [draw]);

  const toBoard = (e: PointerEvent<HTMLCanvasElement>): Pt => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  const onDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toBoard(e);
    const l = lineRef.current;
    if (l) {
      const da = Math.hypot(p.x - l.a.x, p.y - l.a.y);
      const db = Math.hypot(p.x - l.b.x, p.y - l.b.y);
      if (Math.min(da, db) < HANDLE_HIT) {
        drag.current = { mode: da < db ? 'a' : 'b', start: p, orig: l };
        return;
      }
    }
    drag.current = { mode: 'new', start: p, orig: l };
    onLine?.({ a: p, b: p });
  };

  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d || !interactive) return;
    const p = toBoard(e);
    const l = lineRef.current;
    if (!l) return;
    if (d.mode === 'new' || d.mode === 'b') onLine?.({ a: l.a, b: p });
    else if (d.mode === 'a') onLine?.({ a: p, b: l.b });
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    const l = lineRef.current;
    if (d && l && Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y) < 0.03) onLine?.(d.mode === 'new' ? d.orig : l);
  };

  // Keyboard fine-tuning: arrows slide, shift+arrows / [ ] rotate.
  const onKey = (e: KeyboardEvent<HTMLCanvasElement>) => {
    const l = lineRef.current;
    if (!interactive || !l) return;
    const u = unit(l);
    const shift = (d: number): Line => ({
      a: { x: l.a.x + u.nx * d, y: l.a.y + u.ny * d },
      b: { x: l.b.x + u.nx * d, y: l.b.y + u.ny * d },
    });
    const rotate = (ang: number): Line => {
      const c = { x: (l.a.x + l.b.x) / 2, y: (l.a.y + l.b.y) / 2 };
      const r = (p: Pt) => ({
        x: c.x + (p.x - c.x) * Math.cos(ang) - (p.y - c.y) * Math.sin(ang),
        y: c.y + (p.x - c.x) * Math.sin(ang) + (p.y - c.y) * Math.cos(ang),
      });
      return { a: r(l.a), b: r(l.b) };
    };
    const map: Record<string, () => Line> = {
      ArrowUp: () => (e.shiftKey ? rotate(-0.01) : shift(-0.004)),
      ArrowLeft: () => (e.shiftKey ? rotate(-0.01) : shift(-0.004)),
      ArrowDown: () => (e.shiftKey ? rotate(0.01) : shift(0.004)),
      ArrowRight: () => (e.shiftKey ? rotate(0.01) : shift(0.004)),
      '[': () => rotate(-0.01),
      ']': () => rotate(0.01),
    };
    const f = map[e.key];
    if (f) {
      e.preventDefault();
      onLine?.(f());
    }
  };

  return (
    <canvas
      ref={canvasRef}
      className={`board ${interactive ? 'board--live' : ''} ${className ?? ''}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onKeyDown={onKey}
      tabIndex={interactive ? 0 : -1}
      role="img"
      aria-label={label ?? (interactive ? 'Cutting board. Drag across the shape to draw your cut.' : 'Cut result')}
    />
  );
};
