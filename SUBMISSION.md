# Devpost submission draft: Halfsies

**Deadline: Tue Dec 8, 2026, 6:00pm PST (8:00pm Austin)**

## Fields

- **Project name:** Halfsies
- **Tagline (elevator pitch):** Three new shapes every day. One straight cut each. How close to a perfect half can you get, and can you beat the hive mind?
- **App listing:** https://developers.reddit.com/apps/halfsies  ← confirm after `devvit upload` (the name may need a suffix if it's taken)
- **Demo subreddit:** r/<playtest sub>  ← from `devvit playtest` output
- **Demo post:** https://www.reddit.com/r/<sub>/comments/<id>  ← today's Halfsies post
- **Repo (optional):** https://github.com/mritopper/halfsies  ← if you want it public
- **Video (optional, < 1 min):** YouTube link
- **Built with:** devvit, devvit-web, react, typescript, canvas, hono, redis
- **Port?** No. This is a new game.

## Description (paste into "About the project")

### Inspiration
Everyone has argued over the last slice of cake. "You cut, I choose" is the oldest fairness algorithm there is, and nobody is actually good at it. Halfsies turns that tiny, universal moment into a daily ritual, and then shows you how the rest of the community cut the same cake.

### What it does
Every day at midnight UTC, Halfsies posts three fresh shapes to the community:

1. **A warm-up:** a friendly blob, teardrop or heart. Cut it in half.
2. **The tricky one:** a star, gear, crescent, boomerang or block shape. Cut it in half.
3. **The twist:** slice off an exact share (20–40%), sometimes from a shape with holes in it.

You drag one straight line across each shape, fine-tune it if you like, and hit **Cut**. The shape pops apart into its two pieces with the exact percentages. Each cut is worth up to 100 points, and you get a Wordle-style tile: 🎯 🟩 🟨 🟧 🟥.

Then the community shows up:
- **The crowd's web:** every other player's cut is overlaid on the shape. Where the community agrees, the lines pile into a glowing web.
- **The hive mind:** Halfsies averages everyone's cut into one dashed "hive" line. The crowd's average usually beats most individuals, and beating the hive is a daily flex.
- **Percentile, daily leaderboard with snoovatars, and streaks.** Your streak becomes subreddit flair (`✂️ 7-day streak`).
- **Post my score:** an opt-in button replies to the pinned score thread from your account. Add a message and it posts at the top level, which kicks off the "that crescent was rigged" conversation.
- **Practice mode:** endless, unranked shapes for when once a day isn't enough.

### How we built it
- **Devvit Web:** React 19 with a Canvas 2D board, a Hono server and Redis, all in an interactive post. The inline launch screen is a lightweight preview (today's three silhouettes, your streak and the player count) that never captures gestures, so the feed always scrolls. The game opens in expanded mode.
- **Procedural daily content:** a seeded generator with nine shape families, plus a random shear and bend so shapes rarely have a symmetry axis to exploit. Each shape gets a silly name ("The Smug Cog"). The same date always produces the same puzzle on the client and the server, so there's no content pipeline to maintain and every player worldwide gets the same shapes.
- **Fair scoring:** the client only sends the line you drew. The server rebuilds the shape, clips it with the line (Sutherland–Hodgman half-plane clipping, with holes subtracted) and stores the result exactly once. You can't recut or fake a score.
- **The hive cut:** cut lines have no direction, so we average them with a doubled-angle mean, through the mean of each line's closest point to the shape's centroid.
- **Scheduler** posts each day and pins a score thread. A moderator menu action does the same on demand and is idempotent.

### Challenges
- Making concave shapes and shapes with holes split correctly, so the percentages are exact on gears, crescents and bagels.
- Keeping difficulty fair. Shapes are warped so you can't just eyeball a symmetry axis, but every day stays solvable. We checked that every puzzle for the next 60 days has an exact solution.
- Designing a social layer that's meaningful but never spammy. Score comments are opt-in, posted as the player, and threaded under a pinned prompt.

### What we learned
Wisdom of the crowd is real and very visible. Even when individual cuts are all over the place, the averaged hive cut usually lands within about half a percent.

### What's next
Community-submitted shapes ("Shape of the Week"), weekly leagues per subreddit, and themed days (Pizza Friday: cut it into thirds).
