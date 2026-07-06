'use client';

import * as React from 'react';
import { motion } from 'motion/react';
import { GridLines } from './grid-lines';
import { useReducedMotionSafe } from './use-reduced-motion-safe';
import { Kicker, Reveal } from './kicker';
import { Odometer } from './odometer';
import { KPIS, ORDER_ID, ORDER_STEPS, SCAN_WEEKS } from './sample-data';
import tokens from './tokens.module.css';
import styles from './strip.module.css';

/**
 * TEMPORARY — dev-only concept route (round 3, "kinetic-post").
 *
 * Product-proof strip on realistic data: KPI tiles with odometer numerals
 * that roll in on scroll, an order timeline whose steps respond to hover /
 * focus (marker turns, row shifts), and a USPS scan chart whose bars grow
 * in staggered (scaleY) and surface exact counts on hover. Cards lift on a
 * hard yellow offset shadow. Every element has hover, press, and
 * focus-visible states.
 */

const EASE = [0.65, 0, 0.15, 1] as const;

export function ProductStrip() {
  const reduced = useReducedMotionSafe();
  const chartRef = React.useRef<HTMLDivElement>(null);
  // The bars start at scaleY(0) — zero-area elements never report an
  // intersection ratio, so whileInView on the bar itself would never fire.
  // Observe the chart container with a plain IntersectionObserver instead.
  const [chartInView, setChartInView] = React.useState(false);

  React.useEffect(() => {
    const el = chartRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setChartInView(true);
          io.disconnect();
        }
      },
      { rootMargin: '-40px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <section id='operations' className={`${tokens.frame} ${styles.section}`}>
      <GridLines />
      <div className={styles.head}>
        <Kicker
          text='Proof of operations'
          right='Campaigns · orders · USPS tracking'
        />
      </div>

      <div className={tokens.grid12}>
        <div className={styles.kpiRow}>
          {KPIS.map((kpi, i) => (
            <Reveal key={kpi.label} delay={i * 0.09} className={styles.kpiWrap}>
              <button type='button' className={styles.kpi}>
                <span className={styles.kpiValue}>
                  <Odometer value={kpi.value} />
                </span>
                <span className={styles.kpiLabel}>{kpi.label}</span>
                <span className={styles.kpiNote}>{kpi.note}</span>
                <span className={styles.kpiBase} aria-hidden='true' />
              </button>
            </Reveal>
          ))}
        </div>

        <Reveal className={styles.orderCol} delay={0.08}>
          <article className={styles.card}>
            <header className={styles.cardHead}>
              <span className={styles.cardTitle}>Order timeline</span>
              <span className={styles.cardRef}>{ORDER_ID}</span>
            </header>
            <ol className={styles.steps}>
              {ORDER_STEPS.map((step) => (
                <li key={step.label}>
                  <button
                    type='button'
                    className={styles.step}
                    data-state={step.state}
                  >
                    <span className={styles.stepMark} aria-hidden='true' />
                    <span className={styles.stepText}>
                      <span className={styles.stepLabel}>{step.label}</span>
                      <span className={styles.stepDetail}>{step.detail}</span>
                    </span>
                    <span className={styles.stepState}>{step.state}</span>
                  </button>
                </li>
              ))}
            </ol>
          </article>
        </Reveal>

        <Reveal className={styles.trackCol} delay={0.16}>
          <article className={styles.card}>
            <header className={styles.cardHead}>
              <span className={styles.cardTitle}>Delivery scans — IMb</span>
              <span className={styles.cardRef}>4,522 of 4,812 scanned</span>
            </header>
            <div
              ref={chartRef}
              className={styles.chart}
              role='img'
              aria-label='Weekly IMb delivery scans, weeks one through eight'
            >
              {SCAN_WEEKS.map((w, i) => (
                <div
                  key={w.week}
                  className={styles.barCol}
                  tabIndex={0}
                  data-current={w.current ? 'true' : undefined}
                  aria-label={`${w.week} — ${w.scans} scans`}
                >
                  <span className={styles.barValue}>{w.scans}</span>
                  <span className={styles.barTrack}>
                    <motion.span
                      className={styles.bar}
                      initial={false}
                      animate={{
                        scaleY:
                          reduced || chartInView ? w.value / 100 : 0.001,
                      }}
                      transition={
                        reduced
                          ? { duration: 0 }
                          : { duration: 0.7, ease: EASE, delay: 0.06 * i }
                      }
                      style={{ originY: 1 }}
                    />
                  </span>
                  <span className={styles.barWeek}>
                    {w.week}
                    {w.current ? <span className={styles.live} /> : null}
                  </span>
                </div>
              ))}
            </div>
            <p className={styles.chartHint}>
              Hover a week for exact scan counts · W8 is live
            </p>
          </article>
        </Reveal>
      </div>
    </section>
  );
}
