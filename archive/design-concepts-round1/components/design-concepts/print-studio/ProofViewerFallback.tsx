import * as React from 'react';
import type { PaperStock } from './paper-stocks';
import styles from './print-studio-viewer.module.css';

export interface ProofViewerFallbackProps {
  stock: PaperStock;
}

/**
 * Shown during SSR, before hydration, and whenever the visitor has
 * requested reduced motion — a flat CSS approximation of the same card,
 * carrying the stock's own color/edge tone so the fallback still teaches
 * something even without WebGL.
 */
export function ProofViewerFallback({ stock }: ProofViewerFallbackProps) {
  return (
    <div className={styles.fallbackStage}>
      <div
        className={styles.fallbackCard}
        style={{
          background: stock.colorHex,
          borderColor: stock.edgeHex,
          boxShadow: `0 1px 0 ${stock.edgeHex} inset, 0 22px 46px -20px rgba(10, 8, 6, 0.55)`,
        }}
      >
        <p className={styles.fallbackHeadline}>Dear Neighbor,</p>
        <div className={styles.fallbackRule} />
        <div className={styles.fallbackRule} style={{ width: '78%' }} />
        <div className={styles.fallbackRule} style={{ width: '64%' }} />
        <span className={styles.fallbackSig}>— Rob, Yellow Letter Shop</span>
      </div>
      <p className={styles.fallbackCaption}>
        Static proof shown — enable motion to rotate the piece in 3D.
      </p>
    </div>
  );
}
