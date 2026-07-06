'use client';

import * as React from 'react';
import { motion } from 'motion/react';
import styles from './table.module.css';
import { MANIFEST_ROWS, type ManifestRow, type ServiceClass } from './sample-data';
import { useReducedMotionSafe } from './use-reduced-motion-safe';

/**
 * TEMPORARY — dev-only concept route (round 4, "parcel-post").
 *
 * The live manifest: filter chips (service class) + a label-printer
 * filter input (tape underline on focus) driving a dense USPS tracking
 * table. Rows slide a tape edge in on hover, click (or Enter/Space)
 * pins a row, and filtered result sets re-stack with a stagger.
 */

const FILTERS = ['ALL', 'FIRST-CLASS', 'STANDARD', 'EDDM'] as const;
type Filter = (typeof FILTERS)[number];

const STATUS_CLASS: Record<ManifestRow['status'], string> = {
  PACKED: '',
  'IN TRANSIT': 'statusTransit',
  'OUT FOR DELIVERY': 'statusOut',
  DELIVERED: 'statusDelivered',
};

export function TrackingTable() {
  const reduced = useReducedMotionSafe();
  const [filter, setFilter] = React.useState<Filter>('ALL');
  const [query, setQuery] = React.useState('');
  const [pinned, setPinned] = React.useState<string | null>(null);

  const rows = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return MANIFEST_ROWS.filter((r) => {
      const byClass = filter === 'ALL' || r.service === (filter as ServiceClass);
      const byText =
        q === '' ||
        r.campaign.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        r.facility.toLowerCase().includes(q);
      return byClass && byText;
    });
  }, [filter, query]);

  const togglePin = (id: string) =>
    setPinned((cur) => (cur === id ? null : id));

  return (
    <div>
      <div className={styles.toolbar}>
        <div className={styles.chips} role='group' aria-label='Filter by mail class'>
          {FILTERS.map((f) => (
            <button
              key={f}
              type='button'
              className={`${styles.chip} ${filter === f ? styles.chipActive : ''}`}
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>

        <div className={styles.search}>
          <span className={styles.searchIcon} aria-hidden='true'>
            *
          </span>
          <input
            className={styles.searchInput}
            type='text'
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='Filter manifest…'
            aria-label='Filter manifest rows'
          />
          <span className={styles.searchTape} aria-hidden='true' />
        </div>
      </div>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Manifest №</th>
              <th>Campaign</th>
              <th>Pieces</th>
              <th>Class</th>
              <th>Entry facility</th>
              <th>Last scan</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody key={`${filter}|${query}`}>
            {rows.map((r, i) => (
              <motion.tr
                key={r.id}
                className={`${styles.row} ${pinned === r.id ? styles.rowSelected : ''}`}
                tabIndex={0}
                aria-selected={pinned === r.id}
                onClick={() => togglePin(r.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    togglePin(r.id);
                  }
                }}
                initial={reduced ? false : { opacity: 0, x: -14 }}
                animate={{ opacity: 1, x: 0 }}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { duration: 0.32, delay: i * 0.045, ease: 'easeOut' }
                }
              >
                <td className={`${styles.edgeCell} ${styles.mono}`}>
                  <span className={styles.edge} aria-hidden='true' />
                  {r.id}
                </td>
                <td className={styles.campaignCell}>{r.campaign}</td>
                <td className={styles.mono}>{r.pieces}</td>
                <td className={`${styles.mono} ${styles.dim}`}>{r.service}</td>
                <td className={styles.dim}>{r.facility}</td>
                <td className={`${styles.mono} ${styles.dim}`}>{r.lastScan}</td>
                <td>
                  <span
                    className={`${styles.statusChip} ${
                      STATUS_CLASS[r.status] ? styles[STATUS_CLASS[r.status]] : ''
                    }`}
                  >
                    {r.status}
                  </span>
                </td>
              </motion.tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? (
          <div className={styles.empty}>No shipments match — dock is clear.</div>
        ) : null}
      </div>

      <div className={styles.tally}>
        {rows.length} of {MANIFEST_ROWS.length} shipments · click a row to pin it
      </div>
    </div>
  );
}
