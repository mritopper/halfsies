import { reddit, redis } from '@devvit/web/server';
import type { Line } from '../../shared/geometry';
import { averageLines, centroid, crossesShape, decodeLine, encodeLine, lineLength } from '../../shared/geometry';
import type { LeaderRow, MyRound, RoundStats, Streak } from '../../shared/api';
import { puzzleFor, scoreCut, shiftDay, todayKey } from '../../shared/puzzle';
import { keys } from './keys';

const CROWD_SAMPLE = 400;

type StoredCut = { line: string; pct: number; judged: number; err: number; points: number; tier: MyRound['tier'] };

export const validLine = (l: unknown): l is Line => {
  if (!l || typeof l !== 'object') return false;
  const o = l as { a?: { x?: unknown; y?: unknown }; b?: { x?: unknown; y?: unknown } };
  const nums = [o.a?.x, o.a?.y, o.b?.x, o.b?.y];
  return nums.every((n) => typeof n === 'number' && Number.isFinite(n) && n > -2 && n < 3);
};

export const roundStats = async (day: string, r: number, me: string | null, myErr: number): Promise<RoundStats> => {
  const round = puzzleFor(day).rounds[r]!;
  const [nCuts, nErrs] = await Promise.all([redis.zCard(keys.cuts(day, r)), redis.zCard(keys.errs(day, r))]);
  const [cutRows, errRows] = await Promise.all([
    nCuts ? redis.zRange(keys.cuts(day, r), Math.max(0, nCuts - CROWD_SAMPLE), nCuts - 1, { by: 'rank' }) : [],
    nErrs ? redis.zRange(keys.errs(day, r), 0, nErrs - 1, { by: 'rank' }) : [],
  ]);
  const crowd: Line[] = [];
  for (const row of cutRows) {
    const bar = row.member.lastIndexOf('|');
    if (bar < 0 || row.member.slice(0, bar) === me) continue;
    const line = decodeLine(row.member.slice(bar + 1));
    if (line) crowd.push(line);
  }
  const others = errRows.filter((e) => e.member !== me).map((e) => e.score);
  const players = others.length + (me && errRows.some((e) => e.member === me) ? 1 : 0);
  const closerThan = others.length === 0 ? 1 : others.filter((e) => e > myErr).length / others.length;

  let hive: RoundStats['hive'] = null;
  // Averaging only makes sense when everyone aims at the same split.
  if (round.target === 50 && errRows.length >= 3) {
    const all = cutRows
      .map((row) => decodeLine(row.member.slice(row.member.lastIndexOf('|') + 1)))
      .filter((l): l is Line => l !== null);
    const line = averageLines(all, centroid(round.shape.outer));
    if (line && crossesShape(round.shape, line)) {
      const s = scoreCut(round, line);
      const errs = errRows.map((e) => e.score);
      hive = { line, judged: s.judged, err: s.err, beat: errs.filter((e) => e > s.err).length / errs.length };
    }
  }
  return { players, closerThan, crowd, hive };
};

const loadMyDay = async (user: string, day: string): Promise<Array<StoredCut | null>> => {
  const h = await redis.hGetAll(keys.userDay(user, day));
  return [0, 1, 2].map((i) => {
    const raw = h[`r${i}`];
    if (!raw) return null;
    try {
      return JSON.parse(raw) as StoredCut;
    } catch {
      return null;
    }
  });
};

export const myRounds = async (user: string | null, day: string): Promise<Array<MyRound | null>> => {
  if (!user) return [null, null, null];
  const stored = await loadMyDay(user, day);
  return Promise.all(
    stored.map(async (s, i) => {
      if (!s) return null;
      const line = decodeLine(s.line);
      if (!line) return null;
      return { ...s, line, stats: await roundStats(day, i, user, s.err) };
    })
  );
};

export const getStreak = async (user: string | null): Promise<Streak> => {
  if (!user) return { current: 0, best: 0, last: null, played: 0 };
  const h = await redis.hGetAll(keys.streak(user));
  const last = h.last ?? null;
  let current = Number(h.current ?? 0);
  // A streak survives until a full day is skipped.
  if (last && last !== todayKey() && last !== shiftDay(todayKey(), -1)) current = 0;
  return { current, best: Number(h.best ?? 0), last, played: Number(h.played ?? 0) };
};

const bumpStreak = async (user: string, day: string): Promise<Streak> => {
  const s = await getStreak(user);
  const played = s.played + 1;
  // Only finishing today's puzzle on the day extends a streak.
  if (day !== todayKey() || s.last === day) {
    await redis.hSet(keys.streak(user), { played: String(played) });
    return { ...s, played };
  }
  const current = s.last === shiftDay(day, -1) ? s.current + 1 : 1;
  const best = Math.max(s.best, current);
  await redis.hSet(keys.streak(user), {
    current: String(current),
    best: String(best),
    last: day,
    played: String(played),
  });
  return { current, best, last: day, played };
};

export type CutOutcome =
  | { ok: true; round: MyRound; total: number | null; streak: Streak }
  | { ok: false; message: string };

export const recordCut = async (
  user: string | null,
  day: string,
  r: number,
  line: Line,
  subredditName: string
): Promise<CutOutcome> => {
  const puzzle = puzzleFor(day);
  const round = puzzle.rounds[r];
  if (!round) return { ok: false, message: 'No such round' };
  if (lineLength(line) < 0.02 || !crossesShape(round.shape, line)) {
    return { ok: false, message: 'That line misses the shape' };
  }
  const score = scoreCut(round, line);
  const stored: StoredCut = {
    line: encodeLine(line),
    pct: score.pct,
    judged: score.judged,
    err: score.err,
    points: score.points,
    tier: score.tier,
  };

  // Logged-out players still get a result, but nothing is saved.
  if (!user) {
    return {
      ok: true,
      round: { ...stored, line, stats: await roundStats(day, r, null, score.err) },
      total: null,
      streak: await getStreak(null),
    };
  }

  const first = await redis.hSetNX(keys.userDay(user, day), `r${r}`, JSON.stringify(stored));
  if (!first) {
    // Already cut: return the original result instead of letting them re-roll.
    const mine = (await myRounds(user, day))[r];
    if (!mine) return { ok: false, message: 'Could not load your cut' };
    return { ok: true, round: mine, total: null, streak: await getStreak(user) };
  }

  const now = Date.now();
  await Promise.all([
    redis.zAdd(keys.cuts(day, r), { member: `${user}|${stored.line}`, score: now }),
    redis.zAdd(keys.errs(day, r), { member: user, score: score.err }),
    redis.zAdd(keys.starters(day), { member: user, score: now }),
  ]);

  const all = await loadMyDay(user, day);
  let total: number | null = null;
  let streak = await getStreak(user);
  if (all.every((c) => c !== null)) {
    total = all.reduce((t, c) => t + (c?.points ?? 0), 0);
    await redis.zAdd(keys.board(day), { member: user, score: total });
    streak = await bumpStreak(user, day);
    await setFlair(user, subredditName, streak);
  }
  return {
    ok: true,
    round: { ...stored, line, stats: await roundStats(day, r, user, score.err) },
    total,
    streak,
  };
};

const setFlair = async (user: string, subredditName: string, s: Streak) => {
  try {
    const text = s.current >= 2 ? `✂️ ${s.current}-day streak` : `✂️ ${s.played} cut${s.played === 1 ? '' : 's'}`;
    await reddit.setUserFlair({
      subredditName,
      username: user,
      text,
      backgroundColor: '#F2B544',
      textColor: 'dark',
    });
  } catch (err) {
    console.error('setUserFlair failed', err);
  }
};

const snoovatar = async (user: string): Promise<string | null> => {
  const cached = await redis.get(keys.snoo(user));
  if (cached !== undefined) return cached || null;
  let url: string;
  try {
    url = (await reddit.getSnoovatarUrl(user)) ?? '';
  } catch {
    url = '';
  }
  await redis.set(keys.snoo(user), url);
  await redis.expire(keys.snoo(user), 60 * 60 * 24);
  return url || null;
};

export const leaderboard = async (day: string, user: string | null) => {
  const [top, finishers] = await Promise.all([
    redis.zRange(keys.board(day), 0, 9, { by: 'rank', reverse: true }),
    redis.zCard(keys.board(day)),
  ]);
  const rows: LeaderRow[] = await Promise.all(
    top.map(async (t, i) => ({ rank: i + 1, username: t.member, score: t.score, snoovatar: await snoovatar(t.member) }))
  );
  let me: LeaderRow | null = null;
  if (user) {
    const [rank, score] = await Promise.all([redis.zRank(keys.board(day), user), redis.zScore(keys.board(day), user)]);
    if (rank !== undefined && score !== undefined) {
      me = { rank: finishers - rank, username: user, score, snoovatar: await snoovatar(user) };
    }
  }
  return { rows, me, finishers };
};

export { snoovatar };
