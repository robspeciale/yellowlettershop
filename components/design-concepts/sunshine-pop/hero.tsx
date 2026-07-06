'use client';

/**
 * TEMPORARY — dev-only concept route (sunshine-pop).
 * Nav (sliding ink underline, magnetic CTA), hero (staggered spring
 * entrance, MAIL IT signature button, fling-sticker sheet), marquee.
 */

import * as React from 'react';
import { motion, useReducedMotion, type Variants } from 'motion/react';
import { PopButton, Magnetic, Chip } from './kit';
import { Stamp, Burst, FlingSticker } from './stickers';
import { MailItButton } from './mail-it-button';
import { MARQUEE_ITEMS } from './data';
import { SPRING, INSTANT } from './tokens';
import base from './pop.module.css';

/* ---------- top nav with sliding underline ---------- */

const NAV_LINKS = ['Products', 'Pricing', 'Templates', 'Tracking'] as const;

export function PopNav() {
  const reduce = useReducedMotion();
  const [active, setActive] = React.useState(0);
  const [hovered, setHovered] = React.useState<number | null>(null);
  const target = hovered ?? active;

  return (
    <nav className={base.nav} aria-label='Concept navigation'>
      <a href='#' className={`${base.display} ${base.logoBlock}`} style={{ textDecoration: 'none', color: 'inherit' }} onClick={(e) => e.preventDefault()}>
        <span className={base.logoMark} aria-hidden='true'>
          Y!
        </span>
        <span>YELLOW LETTER SHOP</span>
      </a>
      <div className={base.navLinks} onMouseLeave={() => setHovered(null)}>
        {NAV_LINKS.map((label, i) => (
          <a
            key={label}
            href='#'
            className={base.navLink}
            data-active={i === active || undefined}
            aria-current={i === active ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              setActive(i);
            }}
            onMouseEnter={() => setHovered(i)}
            onFocus={() => setHovered(i)}
            onBlur={() => setHovered(null)}
          >
            {label}
            {target === i ? (
              <motion.span
                layoutId='sp-nav-ink'
                className={base.navInk}
                transition={reduce ? INSTANT : SPRING}
                aria-hidden='true'
              />
            ) : null}
          </a>
        ))}
      </div>
      <Magnetic strength={0.32}>
        <PopButton size='sm'>Start a campaign</PopButton>
      </Magnetic>
    </nav>
  );
}

/* ---------- hero ---------- */

const colVariants: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.04 } },
};

const popIn: Variants = {
  hidden: { opacity: 0, y: 28, rotate: -1.2, scale: 0.98 },
  show: { opacity: 1, y: 0, rotate: 0, scale: 1, transition: SPRING },
};

export function Hero() {
  const reduce = useReducedMotion();
  return (
    <header className={base.hero}>
      <motion.div
        variants={reduce ? undefined : colVariants}
        initial={reduce ? false : 'hidden'}
        animate='show'
      >
        <motion.div variants={popIn} className={base.kickerRow}>
          <span className={`${base.mono}`} style={{ fontSize: 12.5, fontWeight: 600, letterSpacing: '0.14em', border: '2px solid var(--ink)', borderRadius: 8, padding: '6px 12px', background: 'var(--ink)', color: 'var(--yl-logo)', boxShadow: '3px 3px 0 0 rgba(34,29,17,0.3)', transform: 'rotate(-1.5deg)' }}>
            DIRECT MAIL, SPRING-LOADED
          </span>
        </motion.div>
        <motion.h1 variants={popIn} className={`${base.display} ${base.h1}`}>
          Mail that <span className={base.h1Mark}>pops.</span>
          <br />
          Phones that ring.
        </motion.h1>
        <motion.p variants={popIn} className={base.sub}>
          Yellow Letter Shop prints, stuffs, stamps, and tracks personalized letters and postcards
          for real-estate pros and local businesses — CSV to mailbox in as little as 48 hours.
          Press the big button. Feel the thunk.
        </motion.p>
        <motion.div variants={popIn} className={base.ctaRow}>
          <MailItButton />
          <Magnetic strength={0.24}>
            <PopButton variant='secondary'>Browse 200+ templates</PopButton>
          </Magnetic>
        </motion.div>
        <motion.div variants={popIn} className={base.chipsRow}>
          <Chip>4.7% avg response</Chip>
          <Chip>2.1M pieces mailed</Chip>
          <Chip>CASS certified</Chip>
        </motion.div>
      </motion.div>

      <motion.div
        className={base.sheet}
        initial={reduce ? false : { opacity: 0, y: 36, rotate: 1.5, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, rotate: 0, scale: 1 }}
        transition={reduce ? INSTANT : { ...SPRING, delay: 0.28 }}
      >
        <span className={base.sheetLabel}>STICKER SHEET</span>
        <div className={base.sheetInner}>
          <FlingSticker rotate={-5} label='First class postage stamp sticker'>
            <Stamp glyph='✉' title='FIRST CLASS' sub='Forever · USA' fill='var(--yl-logo)' peel />
          </FlingSticker>
          <FlingSticker rotate={4} label='New: handwritten ink sticker'>
            <Burst text='POP!' sub='Real pen ink' fill='var(--coral)' textColor='var(--card)' size={134} />
          </FlingSticker>
          <FlingSticker rotate={3} label='2.1 million letters mailed stamp sticker'>
            <Stamp glyph='★' title='2.1M MAILED' sub='Since 2002' fill='var(--yl-400)' peel />
          </FlingSticker>
          <FlingSticker rotate={-3} label='48 hour turnaround stamp sticker'>
            <Stamp glyph='✶' title='48HR TURN' sub='Proof → post' fill='var(--yl-cta)' peel />
          </FlingSticker>
        </div>
        <span className={base.sheetHint}>grab one — fling it, it spins home</span>
      </motion.div>
    </header>
  );
}

/* ---------- marquee ---------- */

export function MarqueeStrip() {
  const items = (
    <>
      {MARQUEE_ITEMS.map((item) => (
        <span key={item} className={base.marqueeItem}>
          <span aria-hidden='true'>✦</span>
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
