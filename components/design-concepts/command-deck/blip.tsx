/**
 * Command Deck — a single tracked mail-flight destination blip.
 *
 * Pulses at a per-instance phase so the map doesn't read as one
 * synchronized animation, brightens on hover, and reports clicks up to
 * the HUD so the operator can inspect the underlying flight record —
 * this is the interaction that makes the map a tool, not a screensaver.
 */
'use client';

import * as React from 'react';
import * as THREE from 'three';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { STATUS_COLORS, type MailFlightRecord } from './mail-flight-data';

export interface BlipProps {
  record: MailFlightRecord;
  position: [number, number, number];
  isSelected: boolean;
  onSelect: (id: string) => void;
}

export function Blip({ record, position, isSelected, onSelect }: BlipProps) {
  const haloRef = React.useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = React.useState(false);
  const phase = React.useMemo(() => Math.random() * Math.PI * 2, []);
  const color = STATUS_COLORS[record.status];
  const isDelivered = record.status === 'delivered';

  useFrame((state) => {
    const halo = haloRef.current;
    if (!halo) return;
    const pulse = 0.55 + Math.sin(state.clock.elapsedTime * 2.2 + phase) * 0.35;
    halo.scale.setScalar(1 + pulse * 0.6);
    const material = halo.material as THREE.MeshBasicMaterial;
    material.opacity = isDelivered ? 0.12 : 0.22 + pulse * 0.28;
  });

  const handleOver = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    setHovered(true);
    document.body.style.cursor = 'pointer';
  };

  const handleOut = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    setHovered(false);
    document.body.style.cursor = 'auto';
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onSelect(record.id);
  };

  const coreRadius = hovered || isSelected ? 0.115 : 0.08;

  return (
    <group position={position} onPointerOver={handleOver} onPointerOut={handleOut} onClick={handleClick}>
      <mesh ref={haloRef} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.15, 0.24, 32]} />
        <meshBasicMaterial color={color} transparent opacity={0.3} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[coreRadius, 24]} />
        <meshBasicMaterial color={color} transparent opacity={0.95} />
      </mesh>
      {isSelected && (
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.3, 0.34, 32]} />
          <meshBasicMaterial color={color} transparent opacity={0.7} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}
