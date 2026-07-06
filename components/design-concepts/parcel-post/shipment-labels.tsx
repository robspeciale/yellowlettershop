'use client';

import * as React from 'react';
import styles from './labels.module.css';
import { Barcode } from './marks';
import { SHIPMENT_LABELS, type ShipmentLabel } from './sample-data';

/**
 * TEMPORARY — dev-only concept route (round 4, "parcel-post").
 *
 * Featured shipments rendered as literal shipping labels. Micro set:
 * cards lift like peeled stickers on hover (corner fold grows, shadow
 * deepens), the barcode gets a scan-sweep light (card is the scan host),
 * and COPY ID stamps down on press then confirms.
 */

function LabelCard({ s }: { s: ShipmentLabel }) {
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<number | null>(null);

  const copy = React.useCallback(() => {
    void navigator.clipboard?.writeText(s.tracking).catch(() => undefined);
    setCopied(true);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1600);
  }, [s.tracking]);

  React.useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );

  return (
    <article className={`${styles.card} pp-scan-host`}>
      <div className={styles.head}>
        <span className={styles.service}>{s.service}</span>
        <span className={styles.headId}>{s.id}</span>
      </div>

      <div className={styles.body}>
        <div className={styles.route}>
          <div className={styles.routeCol}>
            <div className={styles.routeTag}>From</div>
            <div className={styles.routeName}>{s.from.name}</div>
            <div className={styles.routeLine}>{s.from.line}</div>
          </div>
          <div className={styles.routeCol}>
            <div className={styles.routeTag}>To</div>
            <div className={styles.routeName}>{s.to.name}</div>
            <div className={styles.routeLine}>{s.to.line}</div>
          </div>
        </div>

        <div>
          <h3 className={styles.campaign}>{s.campaign}</h3>
          <p className={styles.piece}>{s.piece}</p>
        </div>

        <Barcode code={s.tracking} height={34} />

        <div className={styles.metaRow}>
          <span className={`${styles.metaChip} ${styles.metaChipYellow}`}>
            {s.pieces} PCS
          </span>
          <span className={styles.metaChip}>WT {s.weight}</span>
          <span className={styles.metaChip}>{s.dims}</span>
          <span className={styles.metaChip}>{s.zone}</span>
        </div>

        <div className={styles.scan}>{s.scan}</div>
      </div>

      <div className={styles.foot}>
        <button type='button' className={styles.copyBtn} onClick={copy}>
          {copied ? 'Copied ✓' : 'Copy tracking'}
        </button>
        <span className={styles.status}>{s.status}</span>
      </div>
    </article>
  );
}

export function ShipmentLabels() {
  return (
    <div className={styles.grid}>
      {SHIPMENT_LABELS.map((s) => (
        <LabelCard key={s.id} s={s} />
      ))}
    </div>
  );
}
