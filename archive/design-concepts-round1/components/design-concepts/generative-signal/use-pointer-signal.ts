'use client';

// TEMPORARY — new-ui-001 concept exploration ("generative-signal").
// Tracks cursor position (normalized to the hero section's bounds) and the
// scroll progress of a given scrollable container, writing both into a
// single ref so the r3f render loop (useFrame) can read them every frame
// without triggering React re-renders on every pointermove/scroll event.

import * as React from 'react';

export interface PointerSignalState {
  /** Cursor X within the hero section, 0 (left) to 1 (right). */
  x: number;
  /** Cursor Y within the hero section, 0 (bottom) to 1 (top) — GL convention. */
  y: number;
  /** Scroll progress of the tracked container, 0 (top) to 1 (bottom). */
  scroll: number;
}

/**
 * `heroRef` bounds the pointer's coordinate space (the shader only cares
 * where the cursor is relative to the hero canvas). `scrollRef` is the
 * scrollable element whose progress drives the shader's "depth" — since this
 * concept page renders as a fixed full-viewport overlay (see page.tsx) with
 * its own internal scroll container, `window.scrollY` would stay at 0.
 */
export function usePointerSignal(
  heroRef: React.RefObject<HTMLElement | null>,
  scrollRef: React.RefObject<HTMLElement | null>
): React.MutableRefObject<PointerSignalState> {
  const stateRef = React.useRef<PointerSignalState>({ x: 0.5, y: 0.5, scroll: 0 });

  React.useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      const el = heroRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      stateRef.current.x = (event.clientX - rect.left) / rect.width;
      stateRef.current.y = 1 - (event.clientY - rect.top) / rect.height;
    };

    const handleScroll = () => {
      const el = scrollRef.current;
      if (!el) return;
      const max = el.scrollHeight - el.clientHeight;
      stateRef.current.scroll = max > 0 ? el.scrollTop / max : 0;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    const scrollEl = scrollRef.current;
    scrollEl?.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      scrollEl?.removeEventListener('scroll', handleScroll);
    };
  }, [heroRef, scrollRef]);

  return stateRef;
}
