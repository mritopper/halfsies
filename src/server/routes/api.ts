import { Hono } from 'hono';
import type { Context as HonoContext } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type {
  CommentRequest,
  CommentResponse,
  CutRequest,
  CutResponse,
  ErrorResponse,
  InitResponse,
  LeaderboardResponse,
} from '../../shared/api';
import { dayNumber, MAX_POINTS, TIER_EMOJI, todayKey } from '../../shared/puzzle';
import { getStreak, leaderboard, myRounds, recordCut, snoovatar, validLine } from '../core/game';
import { keys } from '../core/keys';

export const api = new Hono();

const isCommentId = (s: string): s is `t1_${string}` => s.startsWith('t1_');

const fail = (c: HonoContext, message: string, code: 400 | 401 | 409 | 500 = 400) =>
  c.json<ErrorResponse>({ status: 'error', message }, code);

/** Which puzzle day does the current post show? */
const postDay = async (): Promise<string> => {
  const fromData = context.postData?.dayKey;
  if (typeof fromData === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fromData)) return fromData;
  if (context.postId) {
    const stored = await redis.get(keys.postDay(context.postId));
    if (stored) return stored;
  }
  return todayKey();
};

const currentUser = async (): Promise<string | null> => {
  try {
    return (await reddit.getCurrentUsername()) ?? null;
  } catch {
    return null;
  }
};

api.get('/init', async (c) => {
  const { postId } = context;
  if (!postId) return fail(c, 'postId is required but missing from context');
  try {
    const [day, user] = await Promise.all([postDay(), currentUser()]);
    const today = todayKey();
    const [rounds, streak, finishers, players, todayPost, avatar, commented] = await Promise.all([
      myRounds(user, day),
      getStreak(user),
      redis.zCard(keys.board(day)),
      redis.zCard(keys.starters(day)),
      day === today ? Promise.resolve(undefined) : redis.get(keys.dayPost(today)),
      user ? snoovatar(user) : Promise.resolve(null),
      user ? redis.get(keys.commented(user, postId)) : Promise.resolve(undefined),
    ]);
    return c.json<InitResponse>({
      type: 'init',
      postId,
      dayKey: day,
      todayKey: today,
      todayPostId: todayPost && todayPost !== postId ? todayPost : null,
      username: user,
      snoovatar: avatar,
      rounds,
      streak,
      finishers,
      players,
      commented: Boolean(commented),
    });
  } catch (error) {
    console.error('init failed', error);
    return fail(c, error instanceof Error ? error.message : 'init failed', 500);
  }
});

api.post('/cut', async (c) => {
  const body = await c.req.json<CutRequest>().catch(() => null);
  if (!body || !Number.isInteger(body.round) || body.round < 0 || body.round > 2 || !validLine(body.line)) {
    return fail(c, 'Bad cut');
  }
  const [day, user] = await Promise.all([postDay(), currentUser()]);
  const out = await recordCut(user, day, body.round, body.line, context.subredditName);
  if (!out.ok) return fail(c, out.message);
  return c.json<CutResponse>({ type: 'cut', round: out.round, total: out.total, streak: out.streak });
});

api.get('/leaderboard', async (c) => {
  const [day, user] = await Promise.all([postDay(), currentUser()]);
  const lb = await leaderboard(day, user);
  return c.json<LeaderboardResponse>({ type: 'leaderboard', ...lb });
});

api.post('/comment', async (c) => {
  const { postId } = context;
  if (!postId) return fail(c, 'No post');
  const user = await currentUser();
  if (!user) return fail(c, 'Log in to comment', 401);
  const body = await c.req.json<CommentRequest>().catch(() => ({ message: '' }));
  const message = (typeof body.message === 'string' ? body.message : '').trim().slice(0, 500);

  const day = await postDay();
  const rounds = await myRounds(user, day);
  if (rounds.some((r) => r === null)) return fail(c, 'Finish all three shapes first', 409);
  if (await redis.get(keys.commented(user, postId))) return fail(c, 'You already shared this one', 409);

  const total = rounds.reduce((t, r) => t + (r?.points ?? 0), 0);
  const tiles = rounds.map((r) => TIER_EMOJI[r!.tier]).join('');
  const misses = rounds.map((r) => `${r!.err.toFixed(1)}`).join(' · ');
  const scoreLine = `✂️ Halfsies #${dayNumber(day)} — **${total}/${MAX_POINTS}** ${tiles}  \nOff by ${misses} pts`;

  try {
    const pin = await redis.get(keys.pin(postId));
    // Score-only shares go under the pinned thread; with a message, top level.
    const text = message ? `${scoreLine}\n\n${message}` : scoreLine;
    if (!message && pin && isCommentId(pin)) {
      await reddit.submitComment({ id: pin, text, runAs: 'USER' });
    } else {
      await reddit.submitComment({ id: postId, text, runAs: 'USER' });
    }
    await redis.set(keys.commented(user, postId), '1');
    return c.json<CommentResponse>({ type: 'comment', ok: true, message: 'Comment posted' });
  } catch (err) {
    console.error('comment failed', err);
    return fail(c, 'Could not post your comment', 500);
  }
});
