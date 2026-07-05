'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';

// Loaded client-only: three/@react-three/fiber must never touch the server
// render or the SSR bundle. This is the ONLY file every concept worktree
// shares — keep the prop signature (children / fallback / className) stable.
//
// Used as-is by print-studio and command-deck, both of which render real
// r3f scene graphs (JSX intrinsics like <mesh>/<ambientLight>, hooks like
// useFrame) that require an r3f <Canvas> context to mount at all. The
// generative-signal direction hit a real r3f@8 + Next 15 App Router +
// React 18 incompatibility and needed a variant that renders children
// directly (no r3f Canvas) — that lives locally at
// components/design-concepts/generative-signal/dynamic-canvas-raw.tsx
// instead of mutating this shared file, so it doesn't break the other two
// directions that still need the r3f Canvas wrapper. See
// docs/temp/NEW_UI_RESEARCH.md for the full writeup.
const R3FCanvas = dynamic(
  () => import('@react-three/fiber').then((mod) => mod.Canvas),
  { ssr: false }
);

export interface DynamicCanvasProps {
  /** The r3f scene graph rendered inside <Canvas> — meshes, lights, etc. */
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
 * Shared helper for the new-UI concept explorations.
 *
 * Wraps an r3f <Canvas> in next/dynamic(ssr:false) and only mounts it once
 * the component is hydrated on the client AND the visitor has not requested
 * reduced motion — otherwise it renders `fallback`. This is the single point
 * every concept worktree should import 3D scenes through, so keep the props
 * (children, fallback, className) exactly as they are.
 */
export function DynamicCanvas({
  children,
  fallback,
  className,
}: DynamicCanvasProps) {
  const [mounted, setMounted] = React.useState(false);
  const reducedMotion = usePrefersReducedMotion();

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const showCanvas = mounted && !reducedMotion;

  return (
    <div className={className}>
      {showCanvas ? <R3FCanvas>{children}</R3FCanvas> : fallback}
    </div>
  );
}
