import type { CSSProperties } from 'react';
import type { Round } from '../../shared/puzzle';

export const Wordmark = ({ size = 40 }: { size?: number }) => (
  <span className="wordmark" style={{ fontSize: size }} aria-label="Halfsies">
    <span className="wm-a" aria-hidden>
      Halfsies
    </span>
    <span className="wm-b" aria-hidden>
      Halfsies
    </span>
  </span>
);

/** Small static silhouette of a round's shape (used on the launch screen). */
export const Silhouette = ({ round, size = 64, style }: { round: Round; size?: number; style?: CSSProperties }) => {
  const d = (pts: { x: number; y: number }[]) =>
    'M' + pts.map((p) => `${(p.x * 100).toFixed(1)},${(p.y * 100).toFixed(1)}`).join('L') + 'Z';
  const path = [d(round.shape.outer), ...round.shape.holes.map(d)].join(' ');
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={style} aria-hidden>
      <path d={path} transform="translate(1.2 2)" fill="rgba(0,0,0,0.16)" fillRule="evenodd" />
      <path d={path} fill={round.color} fillRule="evenodd" stroke="var(--ink)" strokeWidth={2.6} strokeLinejoin="round" />
    </svg>
  );
};
