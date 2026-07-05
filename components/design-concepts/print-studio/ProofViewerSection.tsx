'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { DynamicCanvas } from '@/components/design-concepts/dynamic-canvas';
import { ProofViewerFallback } from './ProofViewerFallback';
import { PrintStudioControls } from './PrintStudioControls';
import { getStockById, DEFAULT_STOCK_ID } from './paper-stocks';
import tokens from './print-studio-tokens.module.css';
import styles from './print-studio.module.css';
import viewerStyles from './print-studio-viewer.module.css';

// The scene graph touches @react-three/fiber hooks/three at module scope,
// so it is loaded through next/dynamic(ssr:false) same as the Canvas itself
// — belt-and-suspenders with DynamicCanvas's own mount gate.
const MailPieceScene = dynamic(
  () => import('./MailPieceScene').then((m) => m.MailPieceScene),
  { ssr: false }
);

export interface ProofViewerSectionProps {
  inkHex: string;
}

export function ProofViewerSection({ inkHex }: ProofViewerSectionProps) {
  const [stockId, setStockId] = React.useState(DEFAULT_STOCK_ID);
  const [flipped, setFlipped] = React.useState(false);
  const stock = getStockById(stockId);

  return (
    <section className={styles.section} aria-labelledby="proof-viewer-heading">
      <div className={styles.sectionHead}>
        <span className={tokens.eyebrow}>No. 03 — The Signature Moment</span>
        <h2 id="proof-viewer-heading" className={tokens.h2}>
          Inspect the piece before it ships
        </h2>
        <p className={`${tokens.bodyLg} ${styles.sectionLede}`}>
          Every stock swap here changes real physical properties — caliper,
          surface roughness, sheen — not just a swatch color. Drag to orbit,
          scroll to move in close on the deboss, and flip it over to check
          the address block reads clean before a single piece prints.
        </p>
      </div>

      <div className={viewerStyles.viewerLayout}>
        <div className={viewerStyles.viewerStage}>
          <DynamicCanvas
            className={viewerStyles.canvasWrap}
            fallback={<ProofViewerFallback stock={stock} />}
          >
            <MailPieceScene stock={stock} flipped={flipped} inkHex={inkHex} />
          </DynamicCanvas>
        </div>

        <PrintStudioControls
          activeStockId={stockId}
          onSelectStock={setStockId}
          flipped={flipped}
          onToggleFlip={() => setFlipped((f) => !f)}
        />
      </div>

      <p className={viewerStyles.viewerFootnote}>
        Why this matters, not just looks nice: a JPEG mockup can&rsquo;t show
        a client that 32pt duplex feels substantial in the hand, or that
        18pt cotton keeps postage costs down. This preview answers &ldquo;what
        am I actually about to mail&rdquo; before the print run is committed.
      </p>
    </section>
  );
}
