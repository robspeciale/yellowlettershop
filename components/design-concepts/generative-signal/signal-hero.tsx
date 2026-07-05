'use client';

// TEMPORARY — new-ui-001 concept exploration ("generative-signal").
// The hero: full-viewport shader field (via DynamicCanvas + SignalScene),
// headline copy layered above it, and a small live HUD readout that mirrors
// the raw pointer/scroll signal driving the shader — a legibility cue that
// the field is actually responding to input, not just looping ambiently.

import * as React from 'react';
import dynamic from 'next/dynamic';
import { DynamicCanvas } from '@/components/design-concepts/dynamic-canvas';
import type { SignalSceneProps } from './signal-scene';
import { usePointerSignal } from './use-pointer-signal';
import layoutStyles from '@/app/design-concepts/generative-signal/generative-signal.module.css';
import styles from '@/app/design-concepts/generative-signal/generative-signal-hero.module.css';

// signal-scene.tsx owns a real WebGLRenderer (three.js, no
// @react-three/fiber — see dynamic-canvas.tsx for why). Deferring it behind
// ssr:false is technically redundant with DynamicCanvas's own gating since
// the renderer is only ever constructed inside a useEffect, but it also
// code-splits three.js's shader/geometry code out of the initial page
// bundle, so it stays worth keeping.
const SignalScene = dynamic<SignalSceneProps>(
  () => import('./signal-scene').then((mod) => mod.SignalScene),
  { ssr: false }
);

export interface SignalHeroProps {
  scrollRef: React.RefObject<HTMLDivElement | null>;
}

function SignalReadout({
  pointerRef,
}: {
  pointerRef: React.RefObject<{ x: number; y: number; scroll: number }>;
}) {
  const [display, setDisplay] = React.useState({ x: 0.5, y: 0.5, scroll: 0 });

  React.useEffect(() => {
    let raf = 0;
    let lastSample = 0;

    const tick = (time: number) => {
      if (time - lastSample > 100) {
        lastSample = time;
        const current = pointerRef.current;
        if (current) setDisplay({ ...current });
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [pointerRef]);

  return (
    <div className={styles.heroReadout} aria-hidden='true'>
      <span>X {display.x.toFixed(2)}</span>
      <span>Y {display.y.toFixed(2)}</span>
      <span>SCROLL {Math.round(display.scroll * 100)}%</span>
    </div>
  );
}

export function SignalHero({ scrollRef }: SignalHeroProps) {
  const heroRef = React.useRef<HTMLElement | null>(null);
  const pointerRef = usePointerSignal(heroRef, scrollRef);

  return (
    <section ref={heroRef} className={styles.hero}>
      <DynamicCanvas
        className={styles.heroCanvasLayer}
        fallback={<div className={styles.heroFallback} />}
      >
        <SignalScene pointerRef={pointerRef} />
      </DynamicCanvas>

      <div className={styles.heroContent}>
        <span className={styles.heroEyebrow}>Live signal — reacts to you</span>
        <h1 className={styles.heroHeadline}>
          Cut through
          <br />
          <em>the noise.</em>
        </h1>
        <p className={styles.heroSub}>
          Direct mail that gets designed like a product, not filled out like a
          form. Move your cursor — the field behind this copy is tracking
          you in real time.
        </p>
        <div className={styles.heroCtas}>
          <button type='button' className={`${layoutStyles.btn} ${layoutStyles.btnPrimary}`}>
            Start a campaign
          </button>
          <button type='button' className={`${layoutStyles.btn} ${layoutStyles.btnSecondary}`}>
            Browse templates
          </button>
        </div>
      </div>

      <SignalReadout pointerRef={pointerRef} />
    </section>
  );
}
