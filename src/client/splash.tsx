import './index.css';
import './splash.css';

import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { context, requestExpandedMode } from '@devvit/web/client';
import type { InitResponse } from '../shared/api';
import { MAX_POINTS, prettyDate, puzzleFor, TIER_EMOJI, todayKey } from '../shared/puzzle';
import { api } from './lib/api';
import { Silhouette, Wordmark } from './components/ui';

const postDayKey = (): string => {
  try {
    const d = context.postData?.dayKey;
    if (typeof d === 'string') return d;
  } catch {
    /* no Devvit context (local preview) */
  }
  return todayKey();
};

export const Splash = () => {
  const [init, setInit] = useState<InitResponse | null>(null);
  const dayKey = init?.dayKey ?? postDayKey();
  const puzzle = useMemo(() => puzzleFor(dayKey), [dayKey]);

  useEffect(() => {
    api.init().then(setInit).catch(() => setInit(null));
  }, []);

  const done = init ? init.rounds.filter(Boolean).length : 0;
  const finished = done === 3;
  const total = init ? init.rounds.reduce((t, r) => t + (r?.points ?? 0), 0) : 0;
  const tiles = init ? init.rounds.map((r) => (r ? TIER_EMOJI[r.tier] : '⬜')).join('') : '';
  const cta = finished ? 'See results' : done > 0 ? `Continue (${done}/3)` : 'Start cutting ✂︎';

  return (
    <main className="splash">
      <div className="splash-top">
        <Wordmark size={54} />
        <div className="splash-meta">
          Daily #{puzzle.number} · {prettyDate(puzzle.dayKey)}
        </div>
      </div>

      <div className="splash-shapes" aria-hidden>
        {puzzle.rounds.map((r, i) => (
          <figure key={i} className="splash-shape" style={{ animationDelay: `${i * 0.12}s` }}>
            <Silhouette round={r} size={78} />
            <figcaption>{init?.rounds[i] ? TIER_EMOJI[init.rounds[i]!.tier] : r.target === 50 ? '½' : `${r.target}%`}</figcaption>
          </figure>
        ))}
      </div>

      {finished ? (
        <p className="splash-pitch">
          You scored <strong>{total}</strong>/{MAX_POINTS} {tiles}
        </p>
      ) : (
        <p className="splash-pitch">
          Three shapes. One straight cut each.
          <br />
          How fair is your knife?
        </p>
      )}

      <button className="btn splash-cta" onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}>
        {cta}
      </button>

      <div className="splash-foot">
        {init && init.streak.current > 0 && <span className="chip">🔥 {init.streak.current}-day streak</span>}
        {init && <span className="chip">✂︎ {init.players} cutter{init.players === 1 ? '' : 's'} today</span>}
      </div>
    </main>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
