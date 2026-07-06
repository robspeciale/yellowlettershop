'use client';

import * as React from 'react';
import { motion } from 'motion/react';
import tokens from './tokens.module.css';
import tape from './tape.module.css';
import styles from './hero.module.css';
import { TapeButton } from './tape-button';
import { ThisSideUp, FragileStamp, Barcode } from './marks';
import { useReducedMotionSafe } from './use-reduced-motion-safe';

/**
 * TEMPORARY — dev-only concept route (round 4, "parcel-post").
 *
 * SIGNATURE MOMENT part 1: the hero carton TAPES ITSELF SHUT on load.
 * The yellow strip stretches across the top seam (scaleX with a 3%
 * overshoot), the tail wraps down the front, and the whole box takes a
 * tiny settle-squish when the tape lands. The primary CTA is a tape
 * strip that dispatches `pp-tear` — the manifest section below rips its
 * perforated strip open in response. Static under reduced motion.
 */

const EASE_SEAL = [0.3, 1.2, 0.4, 1] as const;

export function Hero() {
  const reduced = useReducedMotionSafe();

  const fireTear = React.useCallback(() => {
    window.dispatchEvent(new CustomEvent('pp-tear'));
  }, []);

  return (
    <section id='dock' className={styles.hero}>
      <div className={`${tokens.frame} ${styles.grid}`}>
        <motion.div
          className={styles.copy}
          initial={reduced ? false : { opacity: 0, y: 26 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
        >
          <span className={tokens.kicker}>
            <span className={tokens.kickerBox} aria-hidden='true' />
            Yellow Letter Shop — direct mail freight
          </span>

          <h1 className={styles.h1}>
            <span className={styles.h1Row}>Packed.</span>
            <span className={styles.h1Row}>Taped.</span>
            <span className={`${styles.h1Row} ${styles.h1Tape}`}>Posted.</span>
          </h1>

          <p className={styles.sub}>
            Your campaign is cargo, and this is the dock. Upload the list,
            pick the piece, and we <strong>validate, print, pack and hand
            every letter to USPS</strong> — tracked from our roller table to
            their mailbox. No subscriptions; you pay per shipment.
          </p>

          <div className={styles.ctaRow}>
            <TapeButton onClick={fireTear} href='#manifest'>
              Tear open the manifest
            </TapeButton>
            <a className={tape.stampBtn} href='#rates'>
              Rate card
            </a>
          </div>

          <div className={styles.metaRow}>
            <span>Dock 3 · Bay Shore NY</span>
            <span>Manifests daily 18:00 ET</span>
            <span>CASS + IMb on every run</span>
          </div>
        </motion.div>

        <div className={styles.stage}>
          <span className={styles.sealHint}>
            <span className={styles.sealDot} aria-hidden='true' />
            Sealing shipment YL-4812
          </span>
          <span className={`${styles.dockMark} ${styles.dockMarkA} ${tokens.stencil}`}>
            Lot 07
          </span>
          <span className={`${styles.dockMark} ${styles.dockMarkB} ${tokens.stencil}`}>
            USPS pickup →
          </span>

          <motion.div
            className={styles.box}
            initial={reduced ? false : { opacity: 0, y: 40 }}
            animate={
              reduced
                ? { opacity: 1, y: 0 }
                : { opacity: 1, y: 0, scaleY: [1, 1, 0.975, 1] }
            }
            transition={
              reduced
                ? { duration: 0 }
                : {
                    opacity: { duration: 0.5, ease: 'easeOut' },
                    y: { duration: 0.5, ease: 'easeOut' },
                    scaleY: { duration: 0.5, delay: 1.15, times: [0, 0.4, 0.7, 1] },
                  }
            }
          >
            <div className={styles.top} aria-hidden='true'>
              <motion.div
                className={styles.tapeTop}
                initial={reduced ? false : { scaleX: 0 }}
                animate={{ scaleX: reduced ? 1 : [0, 1.03, 1] }}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { duration: 0.85, delay: 0.55, ease: EASE_SEAL, times: [0, 0.82, 1] }
                }
              >
                <span className={tape.tape} style={{ position: 'absolute', inset: 0 }} />
              </motion.div>
            </div>

            <div className={styles.side} aria-hidden='true'>
              <span className={`${styles.sideStencil} ${tokens.stencil}`}>
                YL-4812
              </span>
            </div>

            <div className={styles.front}>
              <motion.div
                className={styles.tapeFront}
                aria-hidden='true'
                initial={reduced ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { duration: 0.28, delay: 1.32, ease: 'easeOut' }
                }
              >
                <span className={tape.tape} style={{ position: 'absolute', inset: 0 }} />
              </motion.div>

              <div className={styles.addr}>
                <div className={styles.addrHead}>
                  <span>Ship to</span>
                  <span>First-Class</span>
                </div>
                <div className={styles.addrRow}>
                  Dear <b>{'{{FirstName}}'}</b>,
                </div>
                <div className={styles.addrRow}>
                  about <b>{'{{PropertyAddr}}'}</b>
                </div>
                <div className={styles.addrRow}>
                  <b>{'{{City}}'}</b>, <b>{'{{State}}'}</b> <b>{'{{Zip}}'}</b>
                </div>
              </div>

              <div className={styles.sideUpSlot}>
                <ThisSideUp />
              </div>

              <div className={styles.fragileSlot}>
                <FragileStamp />
              </div>

              <div className={`${styles.barcodeSlot} pp-scan-host`}>
                <Barcode code='YL-4812-TPA' height={30} />
              </div>
            </div>

            <div className={styles.floor} aria-hidden='true' />
          </motion.div>
        </div>
      </div>
    </section>
  );
}
