import { context, reddit, redis } from '@devvit/web/server';
import { dayNumber, puzzleFor, todayKey } from '../../shared/puzzle';
import { keys } from './keys';

const TAGLINES = [
  'Can you cut it exactly in half?',
  'One swipe. Two halves. Zero mercy.',
  'Eyeball it. Slice it. Share it.',
  'Three shapes. How fair is your knife?',
  'Split it fair. The hive is watching.',
];

/** Create (once) the post for a puzzle day and pin the score thread. */
export const ensureDailyPost = async (dayKey = todayKey()): Promise<{ id: string; created: boolean }> => {
  const existing = await redis.get(keys.dayPost(dayKey));
  if (existing) return { id: existing, created: false };

  const n = dayNumber(dayKey);
  const puzzle = puzzleFor(dayKey);
  const post = await reddit.submitCustomPost({
    subredditName: context.subredditName,
    title: `Halfsies #${n} · ${TAGLINES[(n - 1 + TAGLINES.length) % TAGLINES.length]}`,
    entry: 'default',
    postData: { dayKey },
  });
  await redis.set(keys.dayPost(dayKey), post.id);
  await redis.set(keys.postDay(post.id), dayKey);

  try {
    const twist = puzzle.rounds[2]!.target;
    const pin = await reddit.submitComment({
      id: post.id,
      text:
        `✂️ **Halfsies #${n}** — today's twist: the last shape wants a **${twist}%** slice.\n\n` +
        `Finished? Reply here with your score. Want to talk strategy? Comment at the top level (no spoilers in the first hour, please!).`,
      runAs: 'APP',
    });
    await pin.distinguish(true);
    await redis.set(keys.pin(post.id), pin.id);
  } catch (err) {
    console.error('Could not pin score thread', err);
  }
  return { id: post.id, created: true };
};
