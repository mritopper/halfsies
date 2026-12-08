import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { ensureDailyPost } from '../core/post';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const { id, created } = await ensureDailyPost();
    return c.json<UiResponse>(
      {
        showToast: created ? "Today's Halfsies is up!" : "Today's Halfsies already exists — taking you there",
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${id}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create post' }, 400);
  }
});
