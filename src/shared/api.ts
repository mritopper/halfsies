import type { Line } from './geometry';
import type { Tier } from './puzzle';

export type RoundStats = {
  /** Players who have cut this shape (including you). */
  players: number;
  /** Share of other players you were closer than, 0..1. */
  closerThan: number;
  /** A sample of other players' cuts, newest last. */
  crowd: Line[];
  /** The averaged "hive mind" cut, when enough people have played. */
  hive: { line: Line; judged: number; err: number; beat: number } | null;
};

export type MyRound = {
  line: Line;
  pct: number;
  judged: number;
  err: number;
  points: number;
  tier: Tier;
  stats: RoundStats;
};

export type Streak = { current: number; best: number; last: string | null; played: number };

export type InitResponse = {
  type: 'init';
  postId: string;
  /** Puzzle day this post belongs to. */
  dayKey: string;
  /** Today's puzzle day (UTC). */
  todayKey: string;
  /** Link to today's post, when this post is an older day. */
  todayPostId: string | null;
  username: string | null;
  snoovatar: string | null;
  rounds: Array<MyRound | null>;
  streak: Streak;
  /** Players who finished this day. */
  finishers: number;
  /** Players who started this day. */
  players: number;
  commented: boolean;
};

export type CutRequest = { round: number; line: Line };
export type CutResponse = { type: 'cut'; round: MyRound; total: number | null; streak: Streak };

export type LeaderRow = { rank: number; username: string; score: number; snoovatar: string | null };
export type LeaderboardResponse = {
  type: 'leaderboard';
  rows: LeaderRow[];
  me: LeaderRow | null;
  finishers: number;
};

export type CommentRequest = { message: string };
export type CommentResponse = { type: 'comment'; ok: boolean; message: string };

export type ErrorResponse = { status: 'error'; message: string };
