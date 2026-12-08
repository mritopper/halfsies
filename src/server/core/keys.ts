// Redis key layout. Everything is scoped to the installation's subreddit.
export const keys = {
  dayPost: (day: string) => `day:${day}:post`,
  postDay: (postId: string) => `post:${postId}:day`,
  pin: (postId: string) => `post:${postId}:pin`,
  /** Sorted set: member "user|x1,y1,x2,y2", score = timestamp. */
  cuts: (day: string, r: number) => `day:${day}:r${r}:cuts`,
  /** Sorted set: member user, score = error in percentage points. */
  errs: (day: string, r: number) => `day:${day}:r${r}:errs`,
  /** Sorted set: member user, score = total points. */
  board: (day: string) => `day:${day}:board`,
  /** Sorted set of users who started the day. */
  starters: (day: string) => `day:${day}:starters`,
  /** Hash: r0, r1, r2 → JSON of the stored cut. */
  userDay: (user: string, day: string) => `user:${user}:day:${day}`,
  /** Hash: current, best, last, played. */
  streak: (user: string) => `user:${user}:streak`,
  commented: (user: string, postId: string) => `user:${user}:commented:${postId}`,
  snoo: (user: string) => `snoo:${user}`,
};
