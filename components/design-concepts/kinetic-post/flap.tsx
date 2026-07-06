'use client';

import * as React from 'react';
import styles from './flap.module.css';

/**
 * TEMPORARY — dev-only concept route (round 3, "kinetic-post").
 *
 * Split-flap primitives. A FlapChar is one Solari tile: the character is
 * halved, and on change the top half of the OLD glyph folds down (rotateX
 * 0 → −90°, origin bottom) while the bottom half of the NEW glyph folds in
 * behind it (rotateX 90° → 0, origin top) — pure CSS 3D transforms, no
 * layout work. FlapWord staggers a fixed-length row of tiles left to right.
 * useFlapShuffle feeds a word through random characters before settling,
 * so tokens "shuffle in like flap cards". Everything renders a static tile
 * under prefers-reduced-motion.
 */

const CHARSET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

interface FlapCharProps {
  char: string;
  delayMs: number;
  flash: boolean;
  reduced: boolean;
}

interface FlapState {
  prev: string;
  curr: string;
  gen: number;
}

export function FlapChar({ char, delayMs, flash, reduced }: FlapCharProps) {
  const [state, setState] = React.useState<FlapState>({
    prev: char,
    curr: char,
    gen: 0,
  });

  if (state.curr !== char) {
    setState({ prev: state.curr, curr: char, gen: state.gen + 1 });
  }

  const glyph = (c: string) => (c === ' ' ? ' ' : c);
  const styleVar = { '--fd': `${delayMs}ms` } as React.CSSProperties;

  if (reduced) {
    return (
      <span className={styles.tile} aria-hidden='true'>
        <span className={styles.still}>{glyph(state.curr)}</span>
        <span className={styles.gap} />
      </span>
    );
  }

  return (
    <span className={styles.tile} style={styleVar} aria-hidden='true'>
      <span className={styles.halfTop}>
        <span className={styles.glyph}>{glyph(state.curr)}</span>
      </span>
      <span className={styles.halfBottom}>
        <span className={styles.glyph}>{glyph(state.prev)}</span>
      </span>
      {state.gen > 0 ? (
        <React.Fragment key={state.gen}>
          <span className={styles.flapTop}>
            <span className={styles.glyph}>{glyph(state.prev)}</span>
          </span>
          <span className={styles.flapBottom}>
            <span className={styles.glyph}>{glyph(state.curr)}</span>
          </span>
          {flash ? <span className={styles.flash} /> : null}
        </React.Fragment>
      ) : null}
      <span className={styles.gap} />
    </span>
  );
}

export interface FlapWordProps {
  value: string;
  /** Pad/truncate to a fixed tile count so board columns stay aligned. */
  length?: number;
  flash?: boolean;
  reduced: boolean;
  staggerMs?: number;
  /** Visual variants — sized/colored in flap.module.css. */
  variant?: 'board' | 'boardYellow' | 'token';
  label?: string;
}

const VARIANT_CLASS: Record<NonNullable<FlapWordProps['variant']>, string> = {
  board: styles.wordBoard ?? '',
  boardYellow: `${styles.wordBoard ?? ''} ${styles.wordYellow ?? ''}`,
  token: styles.wordToken ?? '',
};

export function FlapWord({
  value,
  length,
  flash = false,
  reduced,
  staggerMs = 46,
  variant = 'board',
  label,
}: FlapWordProps) {
  const width = length ?? value.length;
  const chars = Array.from({ length: width }, (_, i) => value[i] ?? ' ');

  return (
    <span
      className={`${styles.word} ${VARIANT_CLASS[variant]}`}
      role='text'
      aria-label={label ?? value.trim()}
    >
      {chars.map((c, i) => (
        <FlapChar
          key={i}
          char={c}
          delayMs={i * staggerMs}
          flash={flash}
          reduced={reduced}
        />
      ))}
    </span>
  );
}

/**
 * Shuffles toward `target`: every step, unsettled positions show a random
 * charset glyph; position i settles after 2 + i*0.9 steps (left → right).
 * Runs on mount and whenever `target` changes; no-ops under reduced motion.
 */
export function useFlapShuffle(
  target: string,
  reduced: boolean,
  stepMs = 88,
): string {
  const [display, setDisplay] = React.useState(target);

  React.useEffect(() => {
    if (reduced) {
      setDisplay(target);
      return;
    }
    let step = 0;
    const id = window.setInterval(() => {
      step += 1;
      let done = true;
      const next = Array.from({ length: target.length }, (_, i) => {
        const settleAt = 2 + Math.floor(i * 0.9);
        if (step >= settleAt) return target[i] ?? ' ';
        done = false;
        return CHARSET[Math.floor(Math.random() * CHARSET.length)] ?? 'A';
      }).join('');
      setDisplay(next);
      if (done) window.clearInterval(id);
    }, stepMs);
    return () => window.clearInterval(id);
  }, [target, reduced, stepMs]);

  return display;
}
