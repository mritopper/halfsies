# Halfsies ✂️

**A daily game of fair shares.** Every day, three new shapes. One straight cut each. How close to a perfect half can you get, and can you beat the hive mind?

Halfsies is built on Reddit's Developer Platform (Devvit Web) as an interactive post. A new post appears in the community every day at 00:00 UTC.

## How to play

1. Tap **Start cutting** on today's Halfsies post.
2. **Drag a line** across the shape. The line is infinite, so it cuts all the way through.
   - Redraw it as often as you like, or drag the end dots to fine-tune (on desktop, the arrow keys nudge the line and Shift+arrows rotate it).
3. Hit **Cut ✂︎**. The shape splits apart and shows the exact percentages.
4. Three shapes a day:
   - **Shape 1:** a friendly warm-up. Cut it in half.
   - **Shape 2:** something spiky, concave, or full of teeth. Cut it in half.
   - **Shape 3, the twist:** slice off an exact share (20–40%), sometimes from a shape with holes in it.
5. Each cut scores up to **100 points** (300 a day). Points drop the further you are from the target:

   | Error | Tile |
   |---|---|
   | < 0.25 pts | 🎯 Surgical |
   | < 1 pt | 🟩 So close |
   | < 3 pts | 🟨 Nice cut |
   | < 6 pts | 🟧 A bit lopsided |
   | ≥ 6 pts | 🟥 Yikes |

## The community part

- **The crowd's web.** After every cut you see everyone else's cuts overlaid on the shape. Where the community agrees, the lines pile up into a web.
- **The hive mind.** On the half-and-half rounds, Halfsies averages every player's cut into one "hive" cut, shown as a dashed teal line. The crowd's average is usually better than most individuals. Can you beat it?
- **Percentile.** "Closer than 83% of 412 other cutters."
- **Daily leaderboard** with snoovatars, plus your own rank.
- **Streaks.** Play on consecutive days to build a 🔥 streak. Your streak shows up as subreddit **user flair** (`✂️ 7-day streak`).
- **Post my score.** An opt-in button posts your emoji grid from your account, as a reply in the pinned score thread. If you add a message, it goes at the top level instead.
- **Share** your grid anywhere through the native share sheet.
- **Practice mode.** Endless, unranked random shapes for when once a day isn't enough.

## Daily content

Puzzles are generated deterministically from the date by a seeded generator with nine shape families: blobs, teardrops, hearts, stars, gears (some with holes), crescents, block polyominoes, boomerang arcs, and bagels with holes. Each shape gets a random shear and bend so it rarely has a symmetry axis to exploit, and a silly name ("The Smug Cog"). The twist target changes every day. That means every player worldwide gets the same three shapes, with no content pipeline to maintain.

A scheduler job (`0 0 * * *`) posts each new day automatically and pins a score thread. Moderators can also use the subreddit menu action **Post today's Halfsies**, which is idempotent.

## Fair play

The client never decides your score. It sends only the line you drew, and the server regenerates the same shape from the date, recomputes the split with polygon half-plane clipping (holes included), and stores the result once. Recutting a shape is impossible.

## Tech

- Devvit Web: React 19 + Canvas 2D client, Hono server, Redis
- `src/shared/geometry.ts`: polygon clipping, areas, line averaging (doubled-angle mean for the hive cut)
- `src/shared/puzzle.ts`: seeded shape generator, daily puzzles, scoring
- `src/server/core/game.ts`: cut recording, crowd stats, hive mind, streaks, flair, leaderboard
- `src/client/components/Board.tsx`: the cutting board (pointer and keyboard input, split animation, crowd overlay)
- Inline launch screen (`splash.html`) is a lightweight preview with no gesture capture, so it never traps feed scrolling. The game itself opens in expanded mode.

### Develop

```bash
npm install
npm run build             # build client + server
npm run dev               # devvit playtest on your test subreddit
npm run deploy            # type-check, lint, upload
```

To preview the UI without Reddit, serve `dist/client` on `localhost` and open `game.html`. A local mock with a synthetic crowd kicks in automatically (add `?day=YYYY-MM-DD` to try other days).

## Links

- App: https://developers.reddit.com/apps/halfsies0
- Play: r/halfsies0_dev

## Credits

Font: Bricolage Grotesque (SIL Open Font License). All shapes are procedurally generated.
