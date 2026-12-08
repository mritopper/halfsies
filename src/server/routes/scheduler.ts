import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { ensureDailyPost } from '../core/post';

export const scheduler = new Hono();

// Runs at 00:00 UTC: publish the new day's shapes.
scheduler.post('/daily-post', async (c) => {
  try {
    const { id, created } = await ensureDailyPost();
    console.log(`daily-post: ${created ? 'created' : 'exists'} ${id}`);
    return c.json<TaskResponse>({ status: 'ok' }, 200);
  } catch (err) {
    console.error('daily-post failed', err);
    return c.json<TaskResponse>({ status: 'ok' }, 200);
  }
});
