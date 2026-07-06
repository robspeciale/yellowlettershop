'use client';

import * as React from 'react';
import { motion, useInView } from 'motion/react';
import styles from './dials.module.css';
import { DIAL_KPIS, type DialKpi } from './sample-data';
import { useReducedMotionSafe } from './use-reduced-motion-safe';

/**
 * TEMPORARY — dev-only concept route (round 4, "parcel-post").
 *
 * KPI count-ups styled as freight-scale WEIGHT DIALS. When a dial scrolls
 * into view (and the manifest is torn open) the needle spring-wobbles up
 * to its mark while the mono readout rolls to the value via a rAF
 * count-up. Static final values under reduced motion.
 */

function format(value: number, decimals: number): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function useCountUp(target: number, decimals: number, run: boolean): string {
  const [text, setText] = React.useState(format(0, decimals));
  const done = React.useRef(false);

  React.useEffect(() => {
    if (!run || done.current) return;
    done.current = true;
    const t0 = performance.now();
    const dur = 1500;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min((now - t0) / dur, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setText(format(target * eased, decimals));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, target, decimals]);

  return text;
}

function Dial({ kpi, index, active }: { kpi: DialKpi; index: number; active: boolean }) {
  const reduced = useReducedMotionSafe();
  const ref = React.useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: '-40px' });
  const run = active && inView;
  const rolling = useCountUp(kpi.value, kpi.decimals, run && !reduced);
  const text = reduced ? kpi.display : rolling;
  const needleDeg = kpi.sweep * 180 - 90;

  return (
    <div
      ref={ref}
      className={styles.dial}
      style={{ ['--sweep' as string]: kpi.sweep }}
    >
      <div className={styles.dialHead}>
        <span className={styles.dialLabel}>{kpi.label}</span>
        <span className={styles.dialUnit}>{kpi.unit}</span>
      </div>

      <div className={styles.gauge} aria-hidden='true'>
        <div className={styles.ring} />
        <div className={styles.arc} />
        <motion.div
          className={styles.needle}
          initial={false}
          animate={{ rotate: reduced || run ? needleDeg : -90 }}
          transition={
            reduced
              ? { duration: 0 }
              : {
                  type: 'spring',
                  stiffness: 55,
                  damping: 7.5,
                  delay: 0.15 + index * 0.12,
                }
          }
        />
        <div className={styles.hub} />
      </div>

      <div className={styles.readout} aria-label={`${kpi.display} ${kpi.unit}`}>
        {text}
      </div>
      <div className={styles.note}>{kpi.note}</div>
    </div>
  );
}

export function WeightDials({ active }: { active: boolean }) {
  return (
    <div className={styles.row}>
      {DIAL_KPIS.map((kpi, i) => (
        <Dial key={kpi.label} kpi={kpi} index={i} active={active} />
      ))}
    </div>
  );
}
