'use client';

/**
 * TEMPORARY — dev-only concept route (sunshine-pop).
 * Style tile: click-to-copy swatches (all 5 brand yellows + hex labels),
 * type scale, button specimen set (hover/pressed), thunk toggle +
 * checkbox specimens, peel stamps, and a dense filterable orders table
 * proving the system goes quiet for data.
 */

import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { PopButton, PopToggle, PopCheckbox, Pill, SectionHead, Reveal, STATUS_TONE, STATUS_DOT } from './kit';
import { Stamp, Burst } from './stickers';
import { ORDERS, SWATCHES } from './data';
import { SPRING_KNOB, INSTANT } from './tokens';
import base from './pop.module.css';
import kit from './kit.module.css';
import sx from './sections.module.css';
import st from './styletile.module.css';

/* ---------- swatches: press to copy the hex ---------- */

function SwatchButton({ name, hex, brand, darkText }: (typeof SWATCHES)[number]) {
  const reduce = useReducedMotion();
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const copy = () => {
    void navigator.clipboard?.writeText(hex).catch(() => undefined);
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1100);
  };

  return (
    <button type='button' className={st.swatch} onClick={copy} aria-label={`Copy ${name} ${hex}`}>
      <span
        className={st.swatchColor}
        style={{ background: hex, color: darkText ? 'var(--ink)' : '#fff7e6', display: 'grid' }}
      >
        {brand ? <span className={st.swatchBrand}>BRAND</span> : null}
        <AnimatePresence>
          {copied ? (
            <motion.span
              className={st.swatchCopied}
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.4, rotate: -8, y: 6 }}
              animate={{ opacity: 1, scale: 1, rotate: 3, y: 0 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={reduce ? INSTANT : SPRING_KNOB}
            >
              COPIED!
            </motion.span>
          ) : null}
        </AnimatePresence>
      </span>
      <span className={st.swatchName} style={{ display: 'block' }}>
        {name}
      </span>
      <span className={st.swatchHex} style={{ display: 'block' }}>
        {hex}
      </span>
    </button>
  );
}

function SwatchPanel() {
  return (
    <Reveal className={`${st.tileCard} ${st.spanSwatches}`}>
      <span className={st.tileLabel}>Color — logo yellow leads · click a chip to copy its hex</span>
      <div className={st.swatchRow}>
        {SWATCHES.map((s) => (
          <SwatchButton key={s.hex} {...s} />
        ))}
      </div>
    </Reveal>
  );
}

/* ---------- type scale ---------- */

const TYPE_ROWS = [
  { meta: 'Display / Bricolage Grotesque 800', cls: 'typeDisplay', text: 'Mailbox money.', display: true },
  { meta: 'H2 / Bricolage Grotesque 800', cls: 'typeH2', text: 'Campaigns that compound', display: true },
  { meta: 'H3 / Bricolage Grotesque 700', cls: 'typeH3', text: 'Every letter, tracked to the door', display: true },
  {
    meta: 'Body / Figtree 500',
    cls: 'typeBody',
    text: 'Upload a list, pick a template, approve your proof. We print, stuff, stamp, and mail — you watch the calls come in.',
    display: false,
  },
  { meta: 'Data / Spline Sans Mono 600', cls: 'typeCaption', text: 'YL-30221 · 2,400 PCS · $2,280.00', display: false },
] as const;

function TypePanel() {
  return (
    <Reveal className={`${st.tileCard} ${st.spanType}`} delay={0.05}>
      <span className={st.tileLabel}>Type scale</span>
      {TYPE_ROWS.map((row) => (
        <div key={row.meta} className={st.typeRow}>
          <span className={st.typeMeta}>{row.meta}</span>
          <span className={`${row.display ? base.display : ''} ${st[row.cls]}`}>{row.text}</span>
        </div>
      ))}
    </Reveal>
  );
}

/* ---------- buttons + controls ---------- */

function ButtonPanel() {
  return (
    <Reveal className={`${st.tileCard} ${st.spanButtons}`} delay={0.1}>
      <span className={st.tileLabel}>Buttons &amp; controls — press everything</span>
      <div className={st.buttonCol}>
        <PopButton>Approve proof →</PopButton>
        <PopButton variant='secondary'>Download CSV</PopButton>
        <PopButton variant='coral' size='sm'>
          Cancel order
        </PopButton>
        <button type='button' className={`${kit.btn} ${kit.btnStaticPressed}`}>
          Pressed state (held)
        </button>
        <span className={st.buttonNote}>
          Hover inflates, press squashes 5px into the collapsed shadow, release springs back with
          overshoot. Instant under reduced motion.
        </span>
        <div className={st.controlSpecimens}>
          <PopToggle label='Springy switch' defaultOn />
          <PopCheckbox label='Thunk checkbox' defaultOn />
        </div>
      </div>
    </Reveal>
  );
}

/* ---------- badges + stickers ---------- */

function BadgePanel() {
  return (
    <Reveal className={`${st.tileCard} ${st.spanBadges}`} delay={0.05}>
      <span className={st.tileLabel}>Badges &amp; stickers — hover a stamp to peel its corner</span>
      <div className={st.badgeShelf}>
        <div className={st.badgeWrap}>
          <Pill tone='y400'>IN PRODUCTION</Pill>
          <Pill tone='logo'>DELIVERING</Pill>
          <Pill tone='ink'>DELIVERED</Pill>
          <Pill tone='outline'>DRAFT</Pill>
          <Pill tone='coral'>ON HOLD</Pill>
          <Pill tone='ink' sticker>
            PROOF READY
          </Pill>
        </div>
        <div className={st.badgeWrapLoose}>
          <Burst text='POP!' fill='var(--coral)' textColor='var(--card)' size={96} rotate={-6} />
          <Stamp glyph='✉' title='FIRST CLASS' sub='Forever · USA' fill='var(--yl-logo)' rotate={3} peel />
          <Stamp title='PROOFED' sub='Jul 05 2026' fill='var(--yl-400)' rotate={-2} peel />
        </div>
      </div>
    </Reveal>
  );
}

/* ---------- dense, filterable orders table ---------- */

function OrdersTable() {
  const [query, setQuery] = React.useState('');
  const rows = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ORDERS;
    return ORDERS.filter((o) =>
      [o.id, o.campaign, o.format, o.status].join(' ').toLowerCase().includes(q)
    );
  }, [query]);

  return (
    <Reveal className={`${st.tileCard} ${st.spanTable}`} delay={0.05}>
      <div className={st.tableHead}>
        <span className={st.tileLabel} style={{ marginBottom: 0 }}>
          Dense table — the quiet proof · rows nudge 4px on hover
        </span>
        <input
          type='search'
          id='sp-order-filter'
          name='sp-order-filter'
          className={st.filterInput}
          placeholder='Filter orders… try "yellow"'
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label='Filter orders'
        />
      </div>
      <div className={st.tableScroll}>
        <table className={st.table}>
          <thead>
            <tr>
              <th>Order</th>
              <th>Campaign</th>
              <th style={{ textAlign: 'right' }}>Pieces</th>
              <th>Format</th>
              <th>Status</th>
              <th>Mail date</th>
              <th style={{ textAlign: 'right' }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id}>
                <td className={st.tdId}>{o.id}</td>
                <td>{o.campaign}</td>
                <td className={st.tdNum}>{o.pieces}</td>
                <td>{o.format}</td>
                <td>
                  <span
                    className={st.statusDot}
                    style={{ background: STATUS_DOT[STATUS_TONE[o.status] ?? 'outline'] }}
                    aria-hidden='true'
                  />
                  {o.status}
                </td>
                <td>{o.mailDate}</td>
                <td className={st.tdNum}>{o.total}</td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', fontWeight: 700, padding: 18 }}>
                  No orders match “{query}” — the mailbox is empty.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className={st.tableFoot}>
        {rows.length} of {ORDERS.length} orders · $11,496.45 in flight — 1px rules, mono numerals,
        zero stickers. The system knows when to shut up.
      </div>
    </Reveal>
  );
}

export function StyleTile() {
  return (
    <section className={sx.section} aria-label='Style tile'>
      <SectionHead
        index='02'
        title='The system.'
        note='One loud, spring-loaded kit: logo yellow as fill, ink borders, hard shadows, a single coral pop — and a table that goes quiet for data.'
      />
      <div className={st.tileGrid}>
        <SwatchPanel />
        <TypePanel />
        <ButtonPanel />
        <BadgePanel />
        <OrdersTable />
      </div>
    </section>
  );
}
