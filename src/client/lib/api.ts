import type {
  CommentResponse,
  CutResponse,
  InitResponse,
  LeaderboardResponse,
  MyRound,
  RoundStats,
} from '../../shared/api';
import type { Line, Shape } from '../../shared/geometry';
import { averageLines, centroid, splitPct } from '../../shared/geometry';
import { mulberry32, puzzleFor, scoreCut, todayKey } from '../../shared/puzzle';

/**
 * On Reddit the client talks to the Devvit server. When the page is opened
 * from a local dev server (vite preview), a small in-memory mock with a
 * synthetic crowd stands in so the UI can be exercised without Reddit.
 */
const LOCAL = typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname);

const getJson = async <T>(url: string, init?: RequestInit): Promise<T> => {
  const res = await fetch(url, init);
  const data = (await res.json().catch(() => ({}))) as T & { message?: string; status?: string };
  if (!res.ok || data.status === 'error') throw new Error(data.message ?? `HTTP ${res.status}`);
  return data;
};

const post = <T>(url: string, body: unknown) =>
  getJson<T>(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const api = {
  init: (): Promise<InitResponse> => (LOCAL ? mockApi().init() : getJson<InitResponse>('/api/init')),
  cut: (round: number, line: Line): Promise<CutResponse> =>
    LOCAL ? mockApi().cut(round, line) : post<CutResponse>('/api/cut', { round, line }),
  leaderboard: (): Promise<LeaderboardResponse> =>
    LOCAL ? mockApi().leaderboard() : getJson<LeaderboardResponse>('/api/leaderboard'),
  comment: (message: string): Promise<CommentResponse> =>
    LOCAL
      ? Promise.resolve({ type: 'comment', ok: true, message: 'Comment posted (mock)' })
      : post<CommentResponse>('/api/comment', { message }),
};

// ---------------------------------------------------------------- local mock

/** A line at the given angle whose split of the shape hits `target` %. */
export const lineFor = (shape: Shape, angle: number, target: number): Line => {
  const c = centroid(shape.outer);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const nx = -dy;
  const ny = dx;
  const at = (o: number): Line => ({
    a: { x: c.x + nx * o - dx, y: c.y + ny * o - dy },
    b: { x: c.x + nx * o + dx, y: c.y + ny * o + dy },
  });
  let lo = -1;
  let hi = 1;
  const f = (o: number) => splitPct(shape, at(o)) - target;
  const increasing = f(hi) > f(lo);
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0 === increasing) hi = mid;
    else lo = mid;
  }
  return at((lo + hi) / 2);
};

const createMock = () => {
  const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
  const day = params.get('day') ?? todayKey();
  const puzzle = puzzleFor(day);
  const mine: Array<MyRound | null> = [null, null, null];
  const rng = mulberry32(42);

  const crowdFor = (r: number) => {
    const round = puzzle.rounds[r]!;
    return Array.from({ length: 140 }, () => {
      const base = lineFor(round.shape, rng() * Math.PI, round.target + (rng() - 0.5) * 2 * (2 + rng() * 6));
      return base;
    });
  };
  const crowds = [0, 1, 2].map(crowdFor);
  const errs = crowds.map((lines, r) => lines.map((l) => scoreCut(puzzle.rounds[r]!, l).err));

  const stats = (r: number, myErr: number): RoundStats => {
    const round = puzzle.rounds[r]!;
    const others = errs[r]!;
    let hive: RoundStats['hive'] = null;
    if (round.target === 50) {
      const line = averageLines(crowds[r]!, centroid(round.shape.outer));
      if (line) {
        const s = scoreCut(round, line);
        hive = { line, judged: s.judged, err: s.err, beat: others.filter((e) => e > s.err).length / others.length };
      }
    }
    return {
      players: others.length + 1,
      closerThan: others.filter((e) => e > myErr).length / others.length,
      crowd: crowds[r]!,
      hive,
    };
  };

  const streak = { current: 2, best: 5, last: null, played: 9 };

  return {
    init: async (): Promise<InitResponse> => ({
      type: 'init',
      postId: 't3_mock',
      dayKey: day,
      todayKey: todayKey(),
      todayPostId: day === todayKey() ? null : 't3_today',
      username: 'local_cutter',
      snoovatar: null,
      rounds: [...mine],
      streak,
      finishers: 140,
      players: 163,
      commented: false,
    }),
    cut: async (r: number, line: Line): Promise<CutResponse> => {
      await new Promise((res) => setTimeout(res, 250));
      const s = scoreCut(puzzle.rounds[r]!, line);
      const round: MyRound = { line, ...s, stats: stats(r, s.err) };
      mine[r] = round;
      const done = mine.every(Boolean);
      return {
        type: 'cut',
        round,
        total: done ? mine.reduce((t, m) => t + (m?.points ?? 0), 0) : null,
        streak: done ? { ...streak, current: 3, played: 10 } : streak,
      };
    },
    leaderboard: async (): Promise<LeaderboardResponse> => {
      const names = ['knife_whisperer', 'halfwit_42', 'equal_parts', 'sliceofbread', 'symmetry_sam', 'pi_guy', 'fairshare', 'okayishcuts', 'ruler_rule', 'tangent'];
      const rows = names.map((username, i) => ({ rank: i + 1, username, score: 296 - i * 9 - (i * i) % 5, snoovatar: null }));
      const total = mine.reduce((t, m) => t + (m?.points ?? 0), 0);
      return { type: 'leaderboard', rows, me: { rank: 23, username: 'local_cutter', score: total, snoovatar: null }, finishers: 141 };
    },
  };
};

let mockInstance: ReturnType<typeof createMock> | null = null;
const mockApi = () => (mockInstance ??= createMock());
