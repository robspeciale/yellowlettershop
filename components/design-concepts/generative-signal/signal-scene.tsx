'use client';

// TEMPORARY — new-ui-001 concept exploration ("generative-signal").
// Imperative three.js scene: a WebGLRenderer + a single full-viewport quad
// carrying SignalMaterialImpl, driven by a manual requestAnimationFrame
// loop. No @react-three/fiber — see dynamic-canvas-raw.tsx for why. Every frame
// it reads the pointer/scroll ref (written by use-pointer-signal.ts, in the
// parent) and eases the shader's uniforms toward it, so the field stays
// languid rather than jittery even though the source input is a raw
// mousemove/scroll event.

import * as React from 'react';
import * as THREE from 'three';
import { SignalMaterialImpl } from './signal-material';
import type { PointerSignalState } from './use-pointer-signal';

export interface SignalSceneProps {
  pointerRef: React.RefObject<PointerSignalState>;
}

const MOUSE_EASE = 0.06;
const SCROLL_EASE = 0.08;

export function SignalScene({ pointerRef }: SignalSceneProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const material = new SignalMaterialImpl();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    scene.add(quad);

    const smoothedMouse = new THREE.Vector2(0.5, 0.5);
    let frameId = 0;
    let lastTime = performance.now();

    const resize = () => {
      const { clientWidth: width, clientHeight: height } = container;
      if (width === 0 || height === 0) return;
      renderer.setSize(width, height, false);
      material.uResolution.set(width, height);
    };

    const tick = (time: number) => {
      const delta = Math.min((time - lastTime) / 1000, 1 / 30);
      lastTime = time;

      const target = pointerRef.current;
      if (target) {
        material.uTime += delta;
        smoothedMouse.x += (target.x - smoothedMouse.x) * MOUSE_EASE;
        smoothedMouse.y += (target.y - smoothedMouse.y) * MOUSE_EASE;
        material.uMouse = smoothedMouse;
        material.uScroll += (target.scroll - material.uScroll) * SCROLL_EASE;
      }

      renderer.render(scene, camera);
      frameId = requestAnimationFrame(tick);
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    resize();
    frameId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      quad.geometry.dispose();
      material.dispose();
      renderer.dispose();
      container.removeChild(renderer.domElement);
    };
  }, [pointerRef]);

  return <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />;
}
