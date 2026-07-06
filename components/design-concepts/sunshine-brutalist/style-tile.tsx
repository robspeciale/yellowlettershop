'use client';

/**
 * TEMPORARY — dev-only concept route (sunshine-brutalist).
 * Style tile: swatches, type scale, buttons (incl. pressed state),
 * badges/stickers, and a dense orders table proving the style can be
 * quiet where it must be.
 */

import * as React from 'react';
import { BrutButton, Stamp, Burst, Pill, SectionHead, STATUS_TONE } from './brut-kit';
import type { PillTone } from './brut-kit';
import { ORDERS, SWATCHES } from './data';
import base from './sunshine.module.css';
import sx from './sections.module.css';
import st from './styletile.module.css';

const DOT_COLOR: Record<PillTone, string> = {
  yellow: 'var(--yl-400)',
  sky: 'var(--sky)',
  leaf: 'var(--leaf)',
  coral: 'var(--coral)',
  outline: 'var(--ground)',
  ink: 'var(--ink)',
};

function SwatchPanel() {
  return (
    <div className={`${st.tileCard} ${st.spanSwatches}`}>
      <span className={st.tileLabel}>Color — logo yellow leads</span>
      <div className={st.swatchRow}>
        {SWATCHES.map((s) => (
          <div key={s.hex} className={st.swatch}>
            <div
              className={st.swatchColor}
              style={{ background: s.hex, color: s.darkText ? 'var(--ink)' : '#fff7e6' }}
            >
              {s.brand ? <span className={st.swatchBrand}>BRAND</span> : null}
            </div>
            <div className={st.swatchName}>{s.name}</div>
            <div className={st.swatchHex}>{s.hex}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

const TYPE_ROWS = [
  { meta: 'Display / Gabarito 800', cls: 'typeDisplay', text: 'Mailbox money.', display: true },
  { meta: 'H2 / Gabarito 800', cls: 'typeH2', text: 'Campaigns that compound', display: true },
  { meta: 'H3 / Gabarito 700', cls: 'typeH3', text: 'Every letter, tracked to the door', display: true },
  {
    meta: 'Body / Figtree 500',
    cls: 'typeBody',
    text: 'Upload a list, pick a template, approve your proof. We print, stuff, stamp, and mail — you watch the calls come in.',
    display: false,
  },
  { meta: 'Caption / Figtree 700', cls: 'typeCaption', text: 'CASS certified · First-class postage', display: false },
] as const;

function TypePanel() {
  return (
    <div className={`${st.tileCard} ${st.spanType}`}>
      <span className={st.tileLabel}>Type scale</span>
      {TYPE_ROWS.map((row) => (
        <div key={row.meta} className={st.typeRow}>
          <span className={st.typeMeta}>{row.meta}</span>
          <span className={`${row.display ? base.display : ''} ${st[row.cls]}`}>{row.text}</span>
        </div>
      ))}
    </div>
  );
}

function ButtonPanel() {
  return (
    <div className={`${st.tileCard} ${st.spanButtons}`}>
      <span className={st.tileLabel}>Buttons — press one</span>
      <div className={st.buttonCol}>
        <BrutButton>Approve proof →</BrutButton>
        <BrutButton variant='secondary'>Download CSV</BrutButton>
        <button type='button' className={`${base.btn} ${base.btnStaticPressed}`}>
          Pressed state (held)
        </button>
        <span className={st.buttonNote}>
          Live buttons squash 3px into their hard shadow on press — springs, no blur, instant under
          reduced motion.
        </span>
      </div>
    </div>
  );
}

function BadgePanel() {
  return (
    <div className={`${st.tileCard} ${st.spanBadges}`}>
      <span className={st.tileLabel}>Badges &amp; stickers</span>
      <div className={st.badgeShelf}>
        <div className={st.badgeWrap}>
          <Pill tone='yellow'>IN PRODUCTION</Pill>
          <Pill tone='sky'>DELIVERING</Pill>
          <Pill tone='leaf'>DELIVERED</Pill>
          <Pill tone='outline'>DRAFT</Pill>
          <Pill tone='coral'>ON HOLD</Pill>
          <Pill tone='ink' sticker>
            PROOF READY
          </Pill>
        </div>
        <div className={st.badgeWrapLoose}>
          <Burst text='NEW!' fill='var(--coral)' size={96} rotate={-6} />
          <Stamp glyph='✉' title='FIRST CLASS' sub='Forever · USA' fill='var(--yl-logo)' rotate={3} />
          <Stamp title='PROOFED' sub='Jul 05 2026' fill='var(--yl-400)' rotate={-2} />
        </div>
      </div>
    </div>
  );
}

function OrdersTable() {
  return (
    <div className={`${st.tileCard} ${st.spanTable}`}>
      <span className={st.tileLabel}>Dense table — the quiet proof</span>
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
            {ORDERS.map((o) => (
              <tr key={o.id}>
                <td className={st.tdId}>{o.id}</td>
                <td>{o.campaign}</td>
                <td className={st.tdNum}>{o.pieces}</td>
                <td>{o.format}</td>
                <td>
                  <span
                    className={sx.trackDot}
                    style={{
                      display: 'inline-block',
                      verticalAlign: 'middle',
                      marginRight: 7,
                      background: DOT_COLOR[STATUS_TONE[o.status] ?? 'outline'],
                    }}
                    aria-hidden='true'
                  />
                  {o.status}
                </td>
                <td>{o.mailDate}</td>
                <td className={st.tdNum}>{o.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={st.tableFoot}>
        7 orders · $11,496.45 in flight — 1px rules and small type inside one loud frame.
      </div>
    </div>
  );
}

export function StyleTile() {
  return (
    <section className={sx.section} aria-label='Style tile'>
      <SectionHead
        index='02'
        title='The system.'
        note='One loud, honest kit: logo yellow as fill, ink borders, hard shadows — and a table that knows when to shut up.'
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
