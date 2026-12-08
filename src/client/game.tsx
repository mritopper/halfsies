import './index.css';
import './game.css';

import { StrictMode, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { context, navigateTo, showLoginPrompt, showShareSheet, showToast } from '@devvit/web/client';
import type { InitResponse, LeaderboardResponse, MyRound, Streak } from '../shared/api';
import type { Line } from '../shared/geometry';
import { crossesShape } from '../shared/geometry';
import type { Puzzle, Round, Score } from '../shared/puzzle';
import {
  MAX_POINTS,
  prettyDate,
  practiceRound,
  puzzleFor,
  scoreCut,
  TIER_EMOJI,
  TIER_WORD,
} from '../shared/puzzle';
import { api } from './lib/api';
import { Board } from './components/Board';
import { Wordmark } from './components/ui';
import { fmtCountdown, msToNextDay, pct, targetLabel } from './lib/format';

const ONBOARD_KEY = 'halfsies:onboarded';
const safeGet = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const safeSet = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* storage may be unavailable */
  }
};

const buzz = (ms = 12) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* not supported */
  }
};

// ------------------------------------------------------------------ app

type View = 'play' | 'summary' | 'practice';

export const App = () => {
  const [init, setInit] = useState<InitResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rounds, setRounds] = useState<Array<MyRound | null>>([null, null, null]);
  const [streak, setStreak] = useState<Streak | null>(null);
  const [view, setView] = useState<View>('play');

  useEffect(() => {
    api
      .init()
      .then((d) => {
        setInit(d);
        setRounds(d.rounds);
        setStreak(d.streak);
        if (d.rounds.every(Boolean)) setView('summary');
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load'));
  }, []);

  const puzzle = useMemo(() => (init ? puzzleFor(init.dayKey) : null), [init]);

  if (error) {
    return (
      <Shell>
        <div className="center-col">
          <Wordmark size={44} />
          <p className="muted">Something went sideways: {error}</p>
          <button className="btn" onClick={() => location.reload()}>
            Try again
          </button>
        </div>
      </Shell>
    );
  }
  if (!init || !puzzle) {
    return (
      <Shell>
        <div className="center-col">
          <Wordmark size={44} />
          <p className="muted loading-dots">Sharpening knives</p>
        </div>
      </Shell>
    );
  }

  if (view === 'practice') return <Practice onBack={() => setView(rounds.every(Boolean) ? 'summary' : 'play')} />;

  if (view === 'summary') {
    return (
      <Summary
        init={init}
        puzzle={puzzle}
        rounds={rounds}
        streak={streak ?? init.streak}
        onPractice={() => setView('practice')}
      />
    );
  }

  return (
    <Play
      init={init}
      puzzle={puzzle}
      rounds={rounds}
      onRound={(i, r, s) => {
        setRounds((prev) => prev.map((p, k) => (k === i ? r : p)));
        if (s) setStreak(s);
      }}
      onDone={() => setView('summary')}
    />
  );
};

const Shell = ({ children }: { children: ReactNode }) => <main className="shell">{children}</main>;

// ------------------------------------------------------------------ header

const Header = ({ puzzle, rounds, current }: { puzzle: Puzzle; rounds: Array<MyRound | null>; current: number }) => (
  <header className="hdr">
    <div className="hdr-left">
      <Wordmark size={26} />
      <span className="hdr-meta">
        #{puzzle.number} · {prettyDate(puzzle.dayKey)}
      </span>
    </div>
    <ol className="steps" aria-label="Progress">
      {puzzle.rounds.map((_, i) => {
        const r = rounds[i];
        const state = r ? 'done' : i === current ? 'now' : 'todo';
        return (
          <li key={i} className={`step step--${state}`} aria-label={`Shape ${i + 1}${r ? `: ${r.points} points` : ''}`}>
            {r ? TIER_EMOJI[r.tier] : i + 1}
          </li>
        );
      })}
    </ol>
  </header>
);

// ------------------------------------------------------------------ play

type PlayProps = {
  init: InitResponse;
  puzzle: Puzzle;
  rounds: Array<MyRound | null>;
  onRound: (i: number, r: MyRound, s: Streak | null) => void;
  onDone: () => void;
};

const Play = ({ init, puzzle, rounds, onRound, onDone }: PlayProps) => {
  const firstOpen = rounds.findIndex((r) => r === null);
  const [current, setCurrent] = useState(firstOpen === -1 ? 0 : firstOpen);
  const [line, setLine] = useState<Line | null>(null);
  const [busy, setBusy] = useState(false);
  const [justCut, setJustCut] = useState<MyRound | null>(null);
  const [onboarded, setOnboarded] = useState(() => safeGet(ONBOARD_KEY) === '1');
  const round = puzzle.rounds[current]!;
  const valid = line ? crossesShape(round.shape, line) : false;

  const cut = async () => {
    if (!line || !valid || busy) return;
    setBusy(true);
    buzz(18);
    try {
      const res = await api.cut(current, line);
      setJustCut(res.round);
      onRound(current, res.round, res.streak);
      if (!onboarded) {
        safeSet(ONBOARD_KEY, '1');
        setOnboarded(true);
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Cut failed');
    } finally {
      setBusy(false);
    }
  };

  const next = () => {
    setJustCut(null);
    setLine(null);
    const after = rounds.findIndex((r, i) => r === null && i !== current);
    if (after === -1) onDone();
    else setCurrent(after);
  };

  const isLast = rounds.every((r, i) => r !== null || i === current);
  const result = justCut;

  return (
    <Shell>
      <Header puzzle={puzzle} rounds={rounds} current={current} />
      {init.todayPostId && <OldDayBanner init={init} />}
      <section className="prompt" key={current}>
        <h1 className="prompt-title pop-in">{targetLabel(round.target)}</h1>
        <p className="prompt-sub">
          Shape {current + 1} of 3 · <strong>The {round.name}</strong>
        </p>
      </section>

      <div className="stage">
        <div className="board-wrap">
          <Board
            round={round}
            line={line}
            onLine={result ? undefined : setLine}
            result={result}
            animate
            hint={!onboarded && current === 0 && !line}
          />
        </div>
      </div>

      <footer className="foot">
        {!result ? (
          <AimFooter line={line} valid={valid} busy={busy} onCut={cut} onboarded={onboarded} round={round} />
        ) : (
          <ResultPanel r={result} round={round} isLast={isLast} onNext={next} loggedIn={Boolean(init.username)} />
        )}
      </footer>
    </Shell>
  );
};

const AimFooter = ({
  line,
  valid,
  busy,
  onCut,
  onboarded,
  round,
}: {
  line: Line | null;
  valid: boolean;
  busy: boolean;
  onCut: () => void;
  onboarded: boolean;
  round: Round;
}) => {
  let tip: string;
  if (!line) tip = onboarded ? 'Drag across the shape to draw your cut' : 'Drag a line across the shape. You can redraw it as often as you like.';
  else if (!valid) tip = 'That line misses the shape. Try again!';
  else tip = round.target === 50 ? 'Happy with it? Drag the dots to fine-tune.' : 'Either side can be the small slice.';
  return (
    <div className="aim">
      <p className="tip" aria-live="polite">
        {tip}
      </p>
      <button className="btn btn--big" disabled={!valid || busy} onClick={onCut}>
        {busy ? 'Cutting…' : 'Cut ✂︎'}
      </button>
    </div>
  );
};

const ResultPanel = ({
  r,
  round,
  isLast,
  onNext,
  loggedIn,
}: {
  r: MyRound;
  round: Round;
  isLast: boolean;
  onNext: () => void;
  loggedIn: boolean;
}) => {
  const s = r.stats;
  const big = round.target === 50 ? `${r.pct.toFixed(1)} / ${(100 - r.pct).toFixed(1)}` : `${r.judged.toFixed(1)}%`;
  return (
    <div className="result pop-in">
      <div className="result-top">
        <div>
          <div className="result-word">
            {TIER_EMOJI[r.tier]} {TIER_WORD[r.tier]}
          </div>
          <div className="result-big">{big}</div>
          <div className="muted small">off by {r.err.toFixed(2)} pts</div>
        </div>
        <div className="points" aria-label={`${r.points} points`}>
          +{r.points}
        </div>
      </div>
      <ul className="facts">
        {s.players > 1 ? (
          <li>
            <span className="swatch swatch--crowd" /> Closer than <strong>{pct(s.closerThan)}</strong> of {s.players - 1} other cutter
            {s.players - 1 === 1 ? '' : 's'}
          </li>
        ) : (
          <li>
            <span className="swatch swatch--crowd" /> You're the first to cut this one. Check back to see the crowd!
          </li>
        )}
        {s.hive && (
          <li>
            <span className="swatch swatch--hive" /> Hive mind (everyone's average cut): {s.hive.judged.toFixed(1)}%, better than{' '}
            {pct(s.hive.beat)} of players
          </li>
        )}
        {!loggedIn && <li className="muted">Log in to save scores and streaks.</li>}
      </ul>
      <button className="btn btn--big" onClick={onNext}>
        {isLast ? 'See my results →' : 'Next shape →'}
      </button>
    </div>
  );
};

const OldDayBanner = ({ init }: { init: InitResponse }) => (
  <button
    className="banner"
    onClick={() =>
      init.todayPostId &&
      navigateTo(`https://www.reddit.com/r/${context.subredditName ?? ''}/comments/${init.todayPostId.replace(/^t3_/, '')}`)
    }
  >
    This is an older Halfsies. <strong>Today's shapes are live →</strong>
  </button>
);

// ------------------------------------------------------------------ summary

type SummaryProps = {
  init: InitResponse;
  puzzle: Puzzle;
  rounds: Array<MyRound | null>;
  streak: Streak;
  onPractice: () => void;
};

const Summary = ({ init, puzzle, rounds, streak, onPractice }: SummaryProps) => {
  const [lb, setLb] = useState<LeaderboardResponse | null>(null);
  const [countdown, setCountdown] = useState(msToNextDay());
  const [focus, setFocus] = useState(0);
  const done = rounds.filter((r): r is MyRound => r !== null);
  const total = done.reduce((t, r) => t + r.points, 0);
  const tiles = rounds.map((r) => (r ? TIER_EMOJI[r.tier] : '⬜')).join('');

  useEffect(() => {
    api.leaderboard().then(setLb).catch(() => setLb(null));
    const t = setInterval(() => setCountdown(msToNextDay()), 1000);
    return () => clearInterval(t);
  }, []);

  const shareText = `✂️ Halfsies #${puzzle.number} — ${total}/${MAX_POINTS}\n${tiles}`;
  const share = async () => {
    try {
      await showShareSheet({ text: shareText, title: `Halfsies #${puzzle.number}` });
    } catch {
      try {
        await navigator.clipboard.writeText(shareText);
        showToast('Copied to clipboard');
      } catch {
        showToast(shareText);
      }
    }
  };

  const fr = rounds[focus];
  const isToday = init.dayKey === init.todayKey;

  return (
    <Shell>
      <Header puzzle={puzzle} rounds={rounds} current={-1} />
      {init.todayPostId && <OldDayBanner init={init} />}
      <div className="summary">
        <section className="score card pop-in">
          <div className="score-row">
            <div>
              <div className="muted small upper">Today's score</div>
              <div className="score-big">
                {total}
                <span className="score-max">/{MAX_POINTS}</span>
              </div>
              <div className="tiles" aria-label="Round results">
                {tiles}
              </div>
            </div>
            <div className="streak" aria-label={`${streak.current} day streak`}>
              <div className="streak-num">{streak.current}</div>
              <div className="small">day streak</div>
              <div className="muted tiny">best {streak.best}</div>
            </div>
          </div>
          {lb?.me && (
            <p className="rank">
              You placed <strong>#{lb.me.rank}</strong> of {lb.finishers} cutter{lb.finishers === 1 ? '' : 's'} today
            </p>
          )}
        </section>

        <section className="review card">
          <div className="review-tabs" role="tablist">
            {puzzle.rounds.map((rd, i) => (
              <button
                key={i}
                role="tab"
                aria-selected={focus === i}
                className={`review-tab ${focus === i ? 'is-on' : ''}`}
                onClick={() => setFocus(i)}
              >
                {rounds[i] ? TIER_EMOJI[rounds[i]!.tier] : '⬜'} {rd.target === 50 ? '½' : `${rd.target}%`}
              </button>
            ))}
          </div>
          {fr && (
            <div className="review-body">
              <div className="review-board">
                <Board key={focus} round={puzzle.rounds[focus]!} result={fr} label={`Your cut on shape ${focus + 1} with everyone else's cuts`} />
              </div>
              <div className="review-facts">
                <div className="review-name">The {puzzle.rounds[focus]!.name}</div>
                <div>
                  <span className="swatch swatch--me" /> You: {fr.judged.toFixed(1)}% <span className="muted">(+{fr.points})</span>
                </div>
                {fr.stats.hive && (
                  <div>
                    <span className="swatch swatch--hive" /> Hive: {fr.stats.hive.judged.toFixed(1)}%
                  </div>
                )}
                <div>
                  <span className="swatch swatch--crowd" /> {fr.stats.players} cutter{fr.stats.players === 1 ? '' : 's'}
                </div>
              </div>
            </div>
          )}
        </section>

        <ShareRow init={init} onShare={share} />

        <section className="lb card">
          <h2 className="lb-title">Today's sharpest knives</h2>
          {!lb && <p className="muted small">Loading…</p>}
          {lb && lb.rows.length === 0 && <p className="muted small">No finishers yet. You could be first!</p>}
          {lb && (
            <ol className="lb-list">
              {lb.rows.map((row) => (
                <li key={row.username} className={row.username === init.username ? 'is-me' : ''}>
                  <span className="lb-rank">{row.rank}</span>
                  <Avatar url={row.snoovatar} name={row.username} />
                  <span className="lb-name">u/{row.username}</span>
                  <span className="lb-score">{row.score}</span>
                </li>
              ))}
              {lb.me && lb.me.rank > lb.rows.length && (
                <li className="is-me">
                  <span className="lb-rank">{lb.me.rank}</span>
                  <Avatar url={lb.me.snoovatar} name={lb.me.username} />
                  <span className="lb-name">u/{lb.me.username} (you)</span>
                  <span className="lb-score">{lb.me.score}</span>
                </li>
              )}
            </ol>
          )}
        </section>

        <section className="next card">
          <div>
            <div className="small muted upper">{isToday ? 'New shapes in' : "Today's shapes are out now"}</div>
            {isToday && <div className="countdown">{fmtCountdown(countdown)}</div>}
          </div>
          <button className="btn btn--ghost btn--small" onClick={onPractice}>
            Practice ✂︎
          </button>
        </section>
        {!init.username && (
          <button className="link" onClick={() => showLoginPrompt()}>
            Log in to keep your streak
          </button>
        )}
      </div>
    </Shell>
  );
};

const Avatar = ({ url, name }: { url: string | null; name: string }) =>
  url ? (
    <img className="avatar" src={url} alt="" loading="lazy" />
  ) : (
    <span className="avatar avatar--blank" aria-hidden>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );

const ShareRow = ({ init, onShare }: { init: InitResponse; onShare: () => void }) => {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState('');
  const [posted, setPosted] = useState(init.commented);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      await api.comment(msg);
      setPosted(true);
      setOpen(false);
      showToast('Comment posted');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not comment');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="share">
      <div className="share-row">
        <button className="btn btn--small" disabled={posted || !init.username} onClick={() => setOpen((o) => !o)}>
          {posted ? 'Score posted ✓' : 'Post my score'}
        </button>
        <button className="btn btn--ghost btn--small" onClick={onShare}>
          Share
        </button>
      </div>
      {open && !posted && (
        <div className="composer card pop-in">
          <label className="small" htmlFor="cmsg">
            Add a message (optional). Your score is posted from your account; with no message it goes in the pinned score thread.
          </label>
          <textarea
            id="cmsg"
            value={msg}
            maxLength={500}
            rows={2}
            placeholder="That crescent was rigged…"
            onChange={(e) => setMsg(e.target.value)}
          />
          <div className="share-row">
            <button className="btn btn--small" disabled={busy} onClick={submit}>
              {busy ? 'Posting…' : 'Post comment'}
            </button>
            <button className="link" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

// ------------------------------------------------------------------ practice

const Practice = ({ onBack }: { onBack: () => void }) => {
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9));
  const [line, setLine] = useState<Line | null>(null);
  const [res, setRes] = useState<(Score & { line: Line }) | null>(null);
  const [streak, setStreak] = useState(0);
  const round = useMemo(() => practiceRound(seed), [seed]);
  const valid = line ? crossesShape(round.shape, line) : false;

  const cut = () => {
    if (!line || !valid) return;
    buzz(18);
    const s = scoreCut(round, line);
    setRes({ ...s, line });
    setStreak((k) => (s.err < 1 ? k + 1 : 0));
  };
  const again = () => {
    setRes(null);
    setLine(null);
    setSeed(Math.floor(Math.random() * 1e9));
  };

  return (
    <Shell>
      <header className="hdr">
        <div className="hdr-left">
          <Wordmark size={26} />
          <span className="chip">Practice · unranked</span>
        </div>
        <button className="link" onClick={onBack}>
          ← Back
        </button>
      </header>
      <section className="prompt">
        <h1 className="prompt-title">{targetLabel(round.target)}</h1>
        <p className="prompt-sub">
          The {round.name} · within 1% streak: <strong>{streak}</strong>
        </p>
      </section>
      <div className="stage">
        <div className="board-wrap">
          <Board round={round} line={line} onLine={res ? undefined : setLine} result={res} animate />
        </div>
      </div>
      <footer className="foot">
        {!res ? (
          <div className="aim">
            <p className="tip">{!line ? 'Drag across the shape' : valid ? 'Fine-tune, then cut' : 'That line misses the shape'}</p>
            <button className="btn btn--big" disabled={!valid} onClick={cut}>
              Cut ✂︎
            </button>
          </div>
        ) : (
          <div className="result pop-in">
            <div className="result-top">
              <div>
                <div className="result-word">
                  {TIER_EMOJI[res.tier]} {TIER_WORD[res.tier]}
                </div>
                <div className="result-big">{res.judged.toFixed(1)}%</div>
                <div className="muted small">off by {res.err.toFixed(2)} pts</div>
              </div>
              <div className="points">{res.points}</div>
            </div>
            <button className="btn btn--big" onClick={again}>
              Another one →
            </button>
          </div>
        )}
      </footer>
    </Shell>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
