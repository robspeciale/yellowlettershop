'use client';

import * as React from 'react';
import { useInView } from 'motion/react';
import { FlapWord } from './flap';
import { useReducedMotionSafe } from './use-reduced-motion-safe';
import { GridLines } from './grid-lines';
import { Kicker, Reveal } from './kicker';
import {
  BOARD_ROWS,
  STATUS_CYCLE,
  STATUS_LEN,
  type BoardStatus,
} from './sample-data';
import tokens from './tokens.module.css';
import styles from './board.module.css';

/**
 * TEMPORARY — dev-only concept route (round 3, "kinetic-post").
 *
 * THE SIGNATURE MOMENT — a Solari split-flap dispatch board for mail
 * campaigns. Status cells cycle PROOF → PRINTING → IN TRANSIT → DELIVERED
 * with staggered CSS 3D half-flaps and a yellow tile flash on the row that
 * just changed. Clicking a row flips its manifest detail open (rotateX from
 * the top edge). Cycling only runs while the board is in view, skips the
 * expanded row, and never runs under prefers-reduced-motion.
 */

const CYCLE_MS = 2600;
const PROGRESS: Record<BoardStatus, number> = {
  PROOF: 0.18,
  PRINTING: 0.46,
  'IN TRANSIT': 0.74,
  DELIVERED: 1,
};

const STATUS_CLASS: Record<BoardStatus, string> = {
  PROOF: styles.stProof ?? '',
  PRINTING: styles.stPrinting ?? '',
  'IN TRANSIT': styles.stTransit ?? '',
  DELIVERED: styles.stDelivered ?? '',
};

function useClock(): string {
  const [time, setTime] = React.useState('--:--');
  React.useEffect(() => {
    const set = () =>
      setTime(
        new Date().toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }),
      );
    set();
    const id = window.setInterval(set, 30_000);
    return () => window.clearInterval(id);
  }, []);
  return time;
}

export function DispatchBoard() {
  const reduced = useReducedMotionSafe();
  const boardRef = React.useRef<HTMLDivElement>(null);
  const inView = useInView(boardRef, { amount: 0.2 });
  const clock = useClock();

  const [statuses, setStatuses] = React.useState<number[]>(() =>
    BOARD_ROWS.map((r) => r.statusIndex),
  );
  const [lastChanged, setLastChanged] = React.useState<number>(-1);
  const [expanded, setExpanded] = React.useState<number>(-1);

  const cursor = React.useRef(0);
  const expandedRef = React.useRef(expanded);
  expandedRef.current = expanded;

  React.useEffect(() => {
    if (reduced || !inView) return;
    const id = window.setInterval(() => {
      let row = cursor.current % BOARD_ROWS.length;
      if (row === expandedRef.current) row = (row + 1) % BOARD_ROWS.length;
      cursor.current = row + 1;
      setStatuses((prev) =>
        prev.map((s, i) => (i === row ? (s + 1) % STATUS_CYCLE.length : s)),
      );
      setLastChanged(row);
    }, CYCLE_MS);
    return () => window.clearInterval(id);
  }, [reduced, inView]);

  const toggle = (i: number) => setExpanded((cur) => (cur === i ? -1 : i));

  return (
    <section id='dispatch' className={`${tokens.frame} ${styles.section}`}>
      <GridLines />
      <div className={styles.head}>
        <Kicker
          text='Dispatch board — every campaign, live'
          right='IMb scan feed · statuses update automatically'
        />
      </div>

      <Reveal className={styles.boardWrap}>
        <div className={styles.board} ref={boardRef}>
          <div className={styles.marquee}>
            <span className={styles.marqueeTitle}>
              <span className={styles.blinker} aria-hidden='true' />
              YLS · Mail dispatch
            </span>
            <span className={styles.marqueeClock}>
              Updated {clock} · {reduced ? 'static (reduced motion)' : 'live'}
            </span>
          </div>

          <div className={`${styles.row} ${styles.headerRow}`} aria-hidden='true'>
            <span>Ref</span>
            <span>Campaign</span>
            <span>Dest</span>
            <span className={styles.colNum}>Pieces</span>
            <span>Drop</span>
            <span>Status</span>
            <span />
          </div>

          {BOARD_ROWS.map((row, i) => {
            const status = STATUS_CYCLE[statuses[i] ?? 0] ?? 'PROOF';
            const open = expanded === i;
            return (
              <div key={row.ref} className={styles.rowGroup} data-open={open}>
                <div
                  role='button'
                  tabIndex={0}
                  aria-expanded={open}
                  className={styles.row}
                  onClick={() => toggle(i)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggle(i);
                    }
                  }}
                >
                  <span className={styles.edge} aria-hidden='true' />
                  <span className={styles.ref}>{row.ref}</span>
                  <span className={styles.campaign}>{row.campaign}</span>
                  <span className={styles.dest}>
                    <FlapWord
                      value={row.dest}
                      reduced={reduced}
                      variant='board'
                      label={`destination ${row.dest}`}
                    />
                  </span>
                  <span className={`${styles.pieces} ${styles.colNum}`}>
                    {row.pieces}
                  </span>
                  <span className={styles.drop}>{row.drop}</span>
                  <span className={STATUS_CLASS[status]}>
                    <FlapWord
                      value={status}
                      length={STATUS_LEN}
                      flash={lastChanged === i}
                      reduced={reduced}
                      variant={status === 'DELIVERED' ? 'boardYellow' : 'board'}
                      label={`status ${status.toLowerCase()}`}
                    />
                  </span>
                  <span className={styles.chev} aria-hidden='true'>
                    +
                  </span>
                </div>

                <div className={styles.detailWrap}>
                  <div className={styles.detailClip}>
                    <div className={styles.detail}>
                      <dl className={styles.detailGrid}>
                        {(
                          [
                            ['Template', row.detail.template],
                            ['Mail class', row.detail.mailClass],
                            ['Entry facility', row.detail.facility],
                            ['Tracking', row.detail.imb],
                            ['List', row.detail.deliverable],
                          ] as const
                        ).map(([term, value]) => (
                          <div key={term} className={styles.detailPair}>
                            <dt>{term}</dt>
                            <dd>{value}</dd>
                          </div>
                        ))}
                      </dl>
                      <div className={styles.progress}>
                        <span className={styles.progressLabel}>
                          {status} · {Math.round(PROGRESS[status] * 100)}%
                        </span>
                        <span className={styles.progressTrack}>
                          <span
                            className={styles.progressBar}
                            style={{ transform: `scaleX(${PROGRESS[status]})` }}
                          />
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          <div className={styles.legend}>
            <span className={styles.legendCells} aria-hidden='true'>
              {STATUS_CYCLE.map((s) => (
                <span key={s} className={styles.legendCell}>
                  {s}
                </span>
              ))}
            </span>
            <span className={styles.legendHint}>
              Click a row for its manifest · flaps pause off-screen
            </span>
          </div>
        </div>
      </Reveal>
    </section>
  );
}
