'use client';

import * as React from 'react';

// generative-signal-local variant of ../dynamic-canvas.tsx.
//
// This copy does NOT route `children` through @react-three/fiber's
// <Canvas>. r3f@8 (the React-18 line, required since this repo pins
// react@^18.3.1) is incompatible with Next.js 15's App Router client
// runtime — Next vendors its own React internals for "app-pages-browser"
// regardless of the project's installed React version, and r3f@8's
// reconciler crashes reading them ("Cannot read properties of undefined
// (reading 'ReactCurrentOwner')"), reproducibly, in both dev and production
// builds. r3f@9 fixes this but requires react@^19, a repo-wide upgrade out
// of scope here. See docs/temp/NEW_UI_RESEARCH.md for the full writeup.
//
// `children` is expected to be a plain React component that manages its own
// imperative three.js WebGLRenderer (see signal-scene.tsx) rather than an
// r3f scene graph. Kept as a separate file (not a mutation of the shared
// ../dynamic-canvas.tsx) because print-studio and command-deck's scenes ARE
// real r3f scene graphs and need the shared helper's <Canvas> wrapper to
// mount at all — overwriting the shared file would silently break them.
// The children/fallback/className contract matches the shared helper.

export interface DynamicCanvasRawProps {
  /** A plain React component managing its own WebGL rendering — not an r3f
   *  scene graph (this variant renders it directly, no r3f <Canvas>). */
  children: React.ReactNode;
  /** Static replacement shown during SSR, before hydration, and whenever
   *  the visitor has requested reduced motion. Should be visually close
   *  to the WebGL scene (e.g. a poster image or a plain CSS gradient). */
  fallback: React.ReactNode;
  /** Applied to the outer wrapper div; use it for sizing/positioning. */
  className?: string;
}

function usePrefersReducedMotion(): boolean {
  // Default true so the very first client render (pre-effect) still matches
  // the server-rendered fallback and avoids a hydration mismatch.
  const [reduced, setReduced] = React.useState(true);

  React.useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(query.matches);

    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

/**
 * generative-signal-local helper: only mounts `children` once the component
 * is hydrated on the client AND the visitor has not requested reduced
 * motion — otherwise it renders `fallback`. Unlike the shared
 * ../dynamic-canvas.tsx, it does not wrap children in an r3f <Canvas>.
 */
export function DynamicCanvasRaw({
  children,
  fallback,
  className,
}: DynamicCanvasRawProps) {
  const [mounted, setMounted] = React.useState(false);
  const reducedMotion = usePrefersReducedMotion();

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const showCanvas = mounted && !reducedMotion;

  return <div className={className}>{showCanvas ? children : fallback}</div>;
}
