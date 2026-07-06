'use client';

/**
 * TEMPORARY — dev-only concept route (sunshine-brutalist).
 * Nav, hero with the signature "sticker sheet" (drag a stamp, it springs
 * back), and the marquee strip. Drag/springs go instant-or-off under
 * prefers-reduced-motion.
 */

import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { BrutButton, Stamp, Burst, Pill } from './brut-kit';
import { MARQUEE_ITEMS } from './data';
import base from './sunshine.module.css';

/* ---------- top nav ---------- */

const NAV_LINKS = ['Products', 'Pricing', 'Templates', 'Tracking'] as const;

export function ConceptNav() {
  return (
    <nav className={base.nav} aria-label='Concept navigation'>
      <div className={`${base.display} ${base.logoBlock}`}>
        <span className={base.logoMark} aria-hidden='true'>
          Y!
        </span>
        <span>YELLOW LETTER SHOP</span>
      </div>
      <div className={base.navLinks}>
        {NAV_LINKS.map((label) => (
          <a key={label} href='#' className={base.navLink} onClick={(e) => e.preventDefault()}>
            {label}
          </a>
        ))}
      </div>
      <BrutButton size='sm'>Start a campaign</BrutButton>
    </nav>
  );
}

/* ---------- draggable sticker wrapper ---------- */

interface DraggableStickerProps {
  children: React.ReactNode;
  rotate: number;
  label: string;
}

function DraggableSticker({ children, rotate, label }: DraggableStickerProps) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      role='img'
      aria-label={label}
      drag={!reduce}
      dragSnapToOrigin
      dragTransition={{ bounceStiffness: 380, bounceDamping: 15 }}
      whileDrag={{ scale: 1.08, rotate: 0, zIndex: 8, cursor: 'grabbing' }}
      whileHover={reduce ? undefined : { scale: 1.05 }}
      style={{ rotate, cursor: reduce ? 'default' : 'grab', touchAction: 'none' }}
    >
      {children}
    </motion.div>
  );
}

/* ---------- hero ---------- */

export function Hero() {
  return (
    <header className={base.hero}>
      <div>
        <div className={base.kickerRow}>
          <Pill tone='ink' sticker>
            DIRECT MAIL, MINUS THE HEADACHES
          </Pill>
        </div>
        <h1 className={`${base.display} ${base.h1}`}>
          Mail that gets <span className={base.h1Mark}>answered.</span>
        </h1>
        <p className={base.sub}>
          Yellow Letter Shop prints, stuffs, stamps, and tracks personalized letters and postcards
          for real-estate pros and local businesses — from CSV upload to mailbox in as little as 48
          hours. No minimums that hurt. No software to learn.
        </p>
        <div className={base.ctaRow}>
          <BrutButton>Start a campaign →</BrutButton>
          <BrutButton variant='secondary'>Browse 200+ templates</BrutButton>
        </div>
        <div className={base.chipsRow}>
          <span className={base.chip}>
            <span className={base.chipDot} aria-hidden='true' /> 4.7% avg response
          </span>
          <span className={base.chip}>
            <span className={base.chipDot} aria-hidden='true' /> 2.1M pieces mailed
          </span>
          <span className={base.chip}>
            <span className={base.chipDot} aria-hidden='true' /> CASS certified
          </span>
        </div>
      </div>

      <div className={base.sheet}>
        <span className={base.sheetLabel}>STICKER SHEET</span>
        <div className={base.sheetInner}>
          <DraggableSticker rotate={-5} label='First class postage stamp sticker'>
            <Stamp glyph='✉' title='FIRST CLASS' sub='Forever · USA' fill='var(--yl-logo)' />
          </DraggableSticker>
          <DraggableSticker rotate={4} label='New: handwritten ink sticker'>
            <Burst text='NEW!' sub='Real pen ink' fill='var(--coral)' size={134} />
          </DraggableSticker>
          <DraggableSticker rotate={3} label='2.1 million letters mailed stamp sticker'>
            <Stamp glyph='★' title='2.1M MAILED' sub='Since 2002' fill='var(--sky)' />
          </DraggableSticker>
          <DraggableSticker rotate={-3} label='48 hour turnaround stamp sticker'>
            <Stamp glyph='✶' title='48HR TURN' sub='Proof → post' fill='var(--yl-cta)' />
          </DraggableSticker>
        </div>
        <span className={base.sheetHint}>peel &amp; drag — they snap back</span>
      </div>
    </header>
  );
}

/* ---------- marquee ---------- */

export function MarqueeStrip() {
  const items = (
    <>
      {MARQUEE_ITEMS.map((item) => (
        <span key={item} className={base.marqueeItem}>
          <span aria-hidden='true'>★</span>
          {item}
        </span>
      ))}
    </>
  );
  return (
    <div className={base.marquee} aria-label='Yellow Letter Shop service highlights'>
      <div className={base.marqueeTrack}>
        {items}
        <span aria-hidden='true' style={{ display: 'contents' }}>
          {items}
        </span>
      </div>
    </div>
  );
}
