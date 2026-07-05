'use client';

import * as React from 'react';
import { OrbitControls, PerspectiveCamera, ContactShadows } from '@react-three/drei';
import { MailPieceCard } from './MailPieceCard';
import type { PaperStock } from './paper-stocks';

export interface MailPieceSceneProps {
  stock: PaperStock;
  flipped: boolean;
  inkHex: string;
}

const AUTO_ROTATE_RESUME_MS = 2600;

/**
 * Lighting rig + camera + orbit controls for the mail-piece proof viewer.
 *
 * Lighting is a deliberate raking three-point setup (not drei's Environment
 * preset, which fetches an HDRI from a CDN at runtime) — a strong key light
 * from upper-left is what makes the bumpMap deboss actually visible, the way
 * a letterpress impression only reads under angled light. Fully local, no
 * network dependency, deterministic across environments.
 */
export function MailPieceScene({ stock, flipped, inkHex }: MailPieceSceneProps) {
  const resumeTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [autoRotate, setAutoRotate] = React.useState(true);

  const handleStart = React.useCallback(() => {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    setAutoRotate(false);
  }, []);

  const handleEnd = React.useCallback(() => {
    resumeTimer.current = setTimeout(() => setAutoRotate(true), AUTO_ROTATE_RESUME_MS);
  }, []);

  React.useEffect(() => {
    return () => {
      if (resumeTimer.current) clearTimeout(resumeTimer.current);
    };
  }, []);

  return (
    <>
      <color attach="background" args={['#100d09']} />
      <PerspectiveCamera makeDefault position={[0, 0.15, 3.1]} fov={32} />

      <ambientLight intensity={0.42} />
      <directionalLight
        position={[-2.6, 2.4, 2.2]}
        intensity={2.1}
        castShadow
        shadow-mapSize={[1024, 1024]}
      />
      <directionalLight position={[2.2, -0.6, 1.4]} intensity={0.35} color="#8ea0bc" />
      <directionalLight position={[0, 1, -3]} intensity={0.5} color="#d9694f" />

      <MailPieceCard stock={stock} flipped={flipped} inkHex={inkHex} />

      <ContactShadows
        position={[0, -0.72, 0]}
        opacity={0.55}
        scale={6}
        blur={2.4}
        far={1.4}
        color="#0b0906"
      />

      <OrbitControls
        makeDefault
        enablePan={false}
        enableZoom
        minDistance={2.1}
        maxDistance={4.4}
        minPolarAngle={Math.PI / 3.2}
        maxPolarAngle={Math.PI / 1.6}
        autoRotate={autoRotate}
        autoRotateSpeed={0.6}
        enableDamping
        dampingFactor={0.08}
        onStart={handleStart}
        onEnd={handleEnd}
      />
    </>
  );
}
