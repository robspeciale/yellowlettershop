'use client';

/**
 * TEMPORARY — dev-only concept route (sunshine-pop).
 * THE signature moment. A multi-stage "MAIL IT" button:
 *   hover  → inflates slightly, shadow grows
 *   press  → squashes into its collapsed shadow with a stamp THUNK
 *            (scale punch + tiny rotate)
 *   release→ fires a burst of stamp/star particles (transform+opacity
 *            only) and slams a postmark "SENT" label down before
 *            springing back to rest.
 * Under prefers-reduced-motion: plain press styles, instant label swap,
 * no particles.
 */

import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { SHADOW, SPRING_POP, SPRING_THUNK, INSTANT, YELLOW, CORAL, INK } from './tokens';
import kit from './mail-it.module.css';

interface Particle {
  id: number;
  glyph: string;
  x: number;
  y: number;
  rotate: number;
  scale: number;
  color: string;
  delay: number;
}

const GLYPHS = ['★', '✦', '✉', '✶', '●', '★', '✦', '✉'] as const;
const COLORS = [YELLOW.y500, YELLOW.cta, CORAL, INK, YELLOW.y400] as const;

function makeBurst(): Particle[] {
  const count = 14;
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const dist = 90 + Math.random() * 90;
    return {
      id: i,
      glyph: GLYPHS[i % GLYPHS.length],
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist - 26,
      rotate: (Math.random() - 0.5) * 340,
      scale: 0.7 + Math.random() * 0.9,
      color: COLORS[i % COLORS.length],
      delay: Math.random() * 0.06,
    };
  });
}

export function MailItButton() {
  const reduce = useReducedMotion();
  const [sent, setSent] = React.useState(false);
  const [burst, setBurst] = React.useState<Particle[] | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const fire = () => {
    if (sent) return;
    setSent(true);
    if (!reduce) setBurst(makeBurst());
    timer.current = setTimeout(() => {
      setSent(false);
      setBurst(null);
    }, 2600);
  };

  return (
    <div className={kit.mailItWrap}>
      <motion.button
        type='button'
        className={kit.mailIt}
        data-sent={sent || undefined}
        aria-live='polite'
        style={{ boxShadow: SHADOW.heroRest }}
        whileHover={
          reduce ? undefined : { scale: 1.045, x: -3, y: -3, boxShadow: SHADOW.heroHover }
        }
        whileTap={
          reduce
            ? undefined
            : { scale: 0.94, rotate: -1.8, x: 8, y: 8, boxShadow: SHADOW.none }
        }
        whileFocus={reduce ? undefined : { boxShadow: SHADOW.heroHover, x: -2, y: -2 }}
        transition={reduce ? INSTANT : SPRING_POP}
        onClick={fire}
      >
        <AnimatePresence mode='wait' initial={false}>
          {sent ? (
            <motion.span
              key='sent'
              className={kit.mailItSent}
              initial={reduce ? { opacity: 0 } : { scale: 2.1, opacity: 0, rotate: 10 }}
              animate={{
                scale: 1,
                opacity: 1,
                rotate: -3,
                transition: reduce ? INSTANT : SPRING_THUNK,
              }}
              exit={reduce ? { opacity: 0 } : { scale: 0.6, opacity: 0, transition: { duration: 0.14 } }}
            >
              <span className={kit.postmarkRing}>SENT</span>
              <span className={kit.postmarkDate}>JUL 05 2026 · USPS FIRST-CLASS</span>
            </motion.span>
          ) : (
            <motion.span
              key='mail'
              className={kit.mailItLabel}
              initial={reduce ? { opacity: 0 } : { scale: 0.75, opacity: 0 }}
              animate={{ scale: 1, opacity: 1, transition: reduce ? INSTANT : SPRING_POP }}
              exit={reduce ? { opacity: 0 } : { scale: 0.85, opacity: 0, transition: { duration: 0.1 } }}
            >
              MAIL IT <span aria-hidden='true'>✉ →</span>
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>

      <div className={kit.burstLayer} aria-hidden='true'>
        <AnimatePresence>
          {burst?.map((p) => (
            <motion.span
              key={p.id}
              className={kit.particle}
              style={{ color: p.color }}
              initial={{ x: 0, y: 0, scale: 0.3, opacity: 1, rotate: 0 }}
              animate={{ x: p.x, y: p.y, scale: p.scale, opacity: 0, rotate: p.rotate }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.85, ease: [0.1, 0.85, 0.3, 1], delay: p.delay }}
            >
              {p.glyph}
            </motion.span>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
