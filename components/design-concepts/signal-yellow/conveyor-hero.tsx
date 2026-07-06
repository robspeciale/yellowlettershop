'use client';

// signal-yellow concept — the "conveyor" hero: a horizontally streaming belt
// of stylized mail pieces (pure CSS marquee transform). Hovering (or
// focusing) a piece pauses the stream, springs it off the belt (motion), and
// reveals a campaign telemetry card. Under prefers-reduced-motion the stream
// is static and the lift/reveal are instant. Dev-only.

import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { MAIL_PIECES, type MailPiece } from './mail-pieces';
import styles from './conveyor-hero.module.css';
import faces from './piece-faces.module.css';

function StatCard({ piece, visible }: { piece: MailPiece; visible: boolean }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={styles.statCard}
      initial={false}
      animate={
        visible ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 12, scale: 0.94 }
      }
      transition={
        reduced
          ? { duration: 0 }
          : { type: 'spring', stiffness: 420, damping: 28 }
      }
      aria-hidden={!visible}
    >
      <span className={styles.statCampaign}>{piece.campaign}</span>
      <span className={styles.statValue}>{piece.stat}</span>
      <span className={styles.statLabel}>{piece.statLabel}</span>
      <span className={styles.statDetail}>{piece.detail}</span>
      <span className={styles.statPointer} aria-hidden />
    </motion.div>
  );
}

function Letter({ piece }: { piece: MailPiece }) {
  return (
    <div className={faces.letter}>
      <div className={faces.letterHead}>
        <span className={faces.returnAddr}>
          YELLOW LETTER SHOP
          <br />
          DISPATCH CENTER 04
        </span>
        <span className={faces.frankZone}>
          {piece.priority ? <span className={faces.priority}>Priority</span> : null}
          <span className={faces.stamp}>
            YLS
            <b>68</b>
          </span>
          <span className={faces.postmark} />
        </span>
      </div>
      <div className={faces.addrBlock}>
        <span className={faces.addrName}>{piece.addressee}</span>
        <span>{piece.line1}</span>
        <span>{piece.line2}</span>
      </div>
      <div className={faces.pieceFoot}>
        <span className={faces.barcode} />
        <span className={faces.tracking}>{piece.tracking}</span>
      </div>
    </div>
  );
}

function Postcard({ piece }: { piece: MailPiece }) {
  return (
    <div className={faces.postcard}>
      <div className={faces.postcardFace}>
        <span className={faces.postcardWord}>{piece.face}</span>
        <span className={faces.postcardRule} aria-hidden />
      </div>
      <div className={faces.postcardBack}>
        <span className={faces.stampSmall} aria-hidden />
        <div className={faces.addrBlockSm}>
          <span className={faces.addrName}>{piece.addressee}</span>
          <span>{piece.line1}</span>
          <span>{piece.line2}</span>
        </div>
        <span className={faces.tracking}>{piece.tracking}</span>
      </div>
    </div>
  );
}

function StreamPiece({ piece, ghost }: { piece: MailPiece; ghost?: boolean }) {
  const [active, setActive] = React.useState(false);
  const reduced = useReducedMotion();

  return (
    <motion.div
      className={styles.piece}
      tabIndex={ghost ? -1 : 0}
      role={ghost ? undefined : 'button'}
      aria-label={ghost ? undefined : `${piece.campaign} — ${piece.stat} ${piece.statLabel}`}
      onHoverStart={() => setActive(true)}
      onHoverEnd={() => setActive(false)}
      onFocus={() => setActive(true)}
      onBlur={() => setActive(false)}
      animate={
        active && !reduced
          ? { y: -30, rotate: -1.4, scale: 1.04 }
          : { y: 0, rotate: 0, scale: 1 }
      }
      transition={
        reduced ? { duration: 0 } : { type: 'spring', stiffness: 340, damping: 22 }
      }
    >
      <StatCard piece={piece} visible={active} />
      {piece.kind === 'letter' ? <Letter piece={piece} /> : <Postcard piece={piece} />}
      <span className={styles.pieceShadow} aria-hidden data-lifted={active || undefined} />
    </motion.div>
  );
}

export function ConveyorHero() {
  return (
    <div className={styles.beltZone}>
      <div className={styles.beltLabel}>
        <span className={styles.beltDot} aria-hidden />
        <span>Live — pieces moving through the shop</span>
        <span className={styles.beltHint}>Hover a piece for campaign telemetry</span>
      </div>
      <div className={styles.streamWindow}>
        <div className={styles.track}>
          <div className={styles.trackSet}>
            {MAIL_PIECES.map((piece) => (
              <StreamPiece key={piece.id} piece={piece} />
            ))}
          </div>
          <div className={styles.trackSet} aria-hidden>
            {MAIL_PIECES.map((piece) => (
              <StreamPiece key={`${piece.id}-ghost`} piece={piece} ghost />
            ))}
          </div>
        </div>
      </div>
      <div className={styles.belt} aria-hidden>
        <span className={styles.beltHazard} />
        <span className={styles.beltSurface} />
      </div>
    </div>
  );
}
