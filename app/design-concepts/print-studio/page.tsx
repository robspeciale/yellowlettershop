'use client';

/**
 * TEMPORARY — dev-only concept route, not part of the shipping app.
 * One of three parallel from-scratch UI redesign directions. Delete this
 * whole app/design-concepts/print-studio + components/design-concepts/
 * print-studio tree once a direction is chosen and the real rebuild starts.
 *
 * Direction: "Print Studio" — a high-end stationery/letterpress atelier.
 * Paper, ink, print-craft, modernized tactile minimalism. Typography-led,
 * restrained motion. See docs/temp/NEW_UI_RESEARCH_print-studio.md for the
 * full rationale.
 */

import * as React from 'react';
import { Hero } from '@/components/design-concepts/print-studio/Hero';
import { StyleTile } from '@/components/design-concepts/print-studio/StyleTile';
import { ProofViewerSection } from '@/components/design-concepts/print-studio/ProofViewerSection';
import {
  fraunces,
  workSans,
  plexMono,
} from '@/components/design-concepts/print-studio/fonts';
import tokens from '@/components/design-concepts/print-studio/print-studio-tokens.module.css';
import styles from '@/components/design-concepts/print-studio/print-studio.module.css';
import viewerStyles from '@/components/design-concepts/print-studio/print-studio-viewer.module.css';

type Theme = 'light' | 'dark';

const INK_HEX: Record<Theme, string> = {
  light: '#9c3a2c',
  dark: '#d9694f',
};

export default function PrintStudioConceptPage() {
  const [theme, setTheme] = React.useState<Theme>('light');

  React.useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    setTheme(query.matches ? 'dark' : 'light');
    const onChange = (e: MediaQueryListEvent) => setTheme(e.matches ? 'dark' : 'light');
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return (
    <div
      className={`${fraunces.variable} ${workSans.variable} ${plexMono.variable} ${tokens.tokens} ${styles.pageRoot}`}
      data-theme={theme}
      suppressHydrationWarning
    >
      <div className={styles.devBadge}>
        <span>Concept route — print-studio — not shipping UI</span>
        <button
          type="button"
          className={styles.themeToggle}
          onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        >
          {theme === 'light' ? 'Day proof' : 'Night proof'} · switch
        </button>
      </div>

      <Hero />
      <StyleTile />
      <ProofViewerSection inkHex={INK_HEX[theme]} />

      <footer className={viewerStyles.footer}>
        <span className={tokens.mono}>Print Studio — concept 1 of 3</span>
        <span className={tokens.mono}>Yellow Letter Shop, reimagined</span>
      </footer>
    </div>
  );
}
