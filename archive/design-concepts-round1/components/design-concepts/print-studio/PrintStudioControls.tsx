'use client';

import * as React from 'react';
import { PAPER_STOCKS, type PaperStock } from './paper-stocks';
import styles from './print-studio-viewer.module.css';

export interface PrintStudioControlsProps {
  activeStockId: string;
  onSelectStock: (id: string) => void;
  flipped: boolean;
  onToggleFlip: () => void;
}

function StockSwatch({ stock, active }: { stock: PaperStock; active: boolean }) {
  return (
    <span
      className={styles.stockSwatch}
      style={{ background: stock.colorHex, borderColor: stock.edgeHex }}
      data-active={active}
      aria-hidden
    />
  );
}

/** DOM overlay controls for the proof viewer — paper stock + flip. */
export function PrintStudioControls({
  activeStockId,
  onSelectStock,
  flipped,
  onToggleFlip,
}: PrintStudioControlsProps) {
  return (
    <div className={styles.viewerControls}>
      <div className={styles.stockPicker} role="radiogroup" aria-label="Paper stock">
        {PAPER_STOCKS.map((stock) => {
          const active = stock.id === activeStockId;
          return (
            <button
              key={stock.id}
              type="button"
              role="radio"
              aria-checked={active}
              className={styles.stockOption}
              data-active={active}
              onClick={() => onSelectStock(stock.id)}
            >
              <StockSwatch stock={stock} active={active} />
              <span className={styles.stockLabel}>{stock.label}</span>
              <span className={styles.stockCaption}>{stock.caption}</span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        className={styles.flipButton}
        onClick={onToggleFlip}
        aria-pressed={flipped}
      >
        <span aria-hidden className={styles.flipIcon}>
          ⟲
        </span>
        {flipped ? 'Show front' : 'Flip to address side'}
      </button>
    </div>
  );
}
