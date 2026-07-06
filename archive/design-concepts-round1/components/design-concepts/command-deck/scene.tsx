/**
 * Command Deck — the live mail-tracking scene.
 *
 * Composes the radar ground plane, the stylized US outline, the hub
 * marker, and one flight-arc + blip pair per tracked mail-flight record.
 * Selection state is lifted to the page/HUD so clicking a blip in 3D
 * updates a real 2D detail readout — the point of the whole exercise.
 */
'use client';

import * as React from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Line, PerspectiveCamera } from '@react-three/drei';
import { CameraRig } from './camera-rig';
import './radar-material';
import type { RadarGridMaterialInstance } from './radar-material';
import { PLANE_WIDTH, PLANE_DEPTH, projectLonLat, US_OUTLINE_LONLAT } from './us-outline-data';
import { HUB, MAIL_FLIGHTS } from './mail-flight-data';
import { Blip } from './blip';
import { FlightArc } from './flight-arc';

export interface CommandDeckSceneProps {
  selectedId: string | null;
  onSelect: (id: string) => void;
}

const HUB_POSITION: [number, number, number] = (() => {
  const [x, z] = projectLonLat(HUB.lon, HUB.lat);
  return [x, 0, z];
})();

const OUTLINE_POINTS: Array<[number, number, number]> = (() => {
  const pts = US_OUTLINE_LONLAT.map(([lon, lat]) => {
    const [x, z] = projectLonLat(lon, lat);
    return [x, 0.015, z] as [number, number, number];
  });
  return [...pts, pts[0]];
})();

function RadarGround() {
  const materialRef = React.useRef<RadarGridMaterialInstance>(null);

  const sweepCenter = React.useMemo(() => {
    return new THREE.Vector2(HUB_POSITION[0] / PLANE_WIDTH + 0.5, HUB_POSITION[2] / PLANE_DEPTH + 0.5);
  }, []);

  useFrame((_, delta) => {
    if (materialRef.current) materialRef.current.uTime += delta;
  });

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
      <planeGeometry args={[PLANE_WIDTH, PLANE_DEPTH]} />
      <radarGridMaterial ref={materialRef} uAspect={PLANE_WIDTH / PLANE_DEPTH} uSweepCenter={sweepCenter} />
    </mesh>
  );
}

export function CommandDeckScene({ selectedId, onSelect }: CommandDeckSceneProps) {
  return (
    <>
      <color attach="background" args={['#05070a']} />
      <ambientLight intensity={0.9} />
      <pointLight position={[0, 6, 4]} intensity={0.5} color="#2fe6c4" />
      <PerspectiveCamera makeDefault position={[0, 9, 7.4]} fov={42} near={0.1} far={100} />
      <CameraRig />

      <RadarGround />

      <Line points={OUTLINE_POINTS} color="#3a4a52" lineWidth={1.1} transparent opacity={0.85} />

      {MAIL_FLIGHTS.map((record) => {
        const [x, z] = projectLonLat(record.lon, record.lat);
        const destPosition: [number, number, number] = [x, 0, z];
        const isSelected = selectedId === record.id;
        return (
          <React.Fragment key={record.id}>
            <FlightArc record={record} start={HUB_POSITION} end={destPosition} isSelected={isSelected} />
            <Blip
              record={record}
              position={[destPosition[0], 0.02, destPosition[2]]}
              isSelected={isSelected}
              onSelect={onSelect}
            />
          </React.Fragment>
        );
      })}

      <mesh position={[HUB_POSITION[0], 0.03, HUB_POSITION[2]]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.22, 0.3, 32]} />
        <meshBasicMaterial color="#ffb13b" />
      </mesh>
    </>
  );
}
