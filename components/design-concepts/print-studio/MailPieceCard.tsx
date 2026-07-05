'use client';

import * as React from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { PaperStock } from './paper-stocks';
import { useMailPieceTextures } from './mail-piece-textures';

export interface MailPieceCardProps {
  stock: PaperStock;
  flipped: boolean;
  inkHex: string;
}

const CARD_WIDTH = 1.8; // ~6in postcard scaled to scene units
const CARD_HEIGHT = 1.19; // ~4in

/**
 * The mail piece itself: a single BoxGeometry whose six material slots are
 * assigned individually so the front (printed design), back (address block)
 * and the four edge faces (bare paper edge, in the stock's own edge tone)
 * can each carry a different material — this is what actually sells
 * "paper," not just a flat plane. BoxGeometry's default face-group order is
 * [+x, -x, +y, -y, +z, -z]; front = +z (index 4), back = -z (index 5).
 */
export function MailPieceCard({ stock, flipped, inkHex }: MailPieceCardProps) {
  const groupRef = React.useRef<THREE.Group>(null);
  const { front, frontBump, back } = useMailPieceTextures(stock.colorHex, inkHex);

  useFrame((_, delta) => {
    const group = groupRef.current;
    if (!group) return;
    const target = flipped ? Math.PI : 0;
    group.rotation.y = THREE.MathUtils.damp(group.rotation.y, target, 5.5, delta);
  });

  const materials = React.useMemo(() => {
    const edge = new THREE.MeshStandardMaterial({
      color: stock.edgeHex,
      roughness: 0.95,
      metalness: 0,
    });
    const frontMat = new THREE.MeshPhysicalMaterial({
      map: front,
      bumpMap: frontBump,
      bumpScale: -0.012,
      color: new THREE.Color(1, 1, 1),
      roughness: stock.roughness,
      clearcoat: stock.clearcoat,
      clearcoatRoughness: stock.clearcoatRoughness,
    });
    // Back face UVs are mirrored on X by BoxGeometry's convention; flip the
    // texture's horizontal repeat so the address block reads right-way-round.
    back.wrapS = THREE.RepeatWrapping;
    back.repeat.x = -1;
    back.offset.x = 1;
    back.needsUpdate = true;
    const backMat = new THREE.MeshPhysicalMaterial({
      map: back,
      roughness: stock.roughness,
      clearcoat: stock.clearcoat,
      clearcoatRoughness: stock.clearcoatRoughness,
    });
    return [edge, edge, edge, edge, frontMat, backMat];
  }, [stock, front, frontBump, back]);

  React.useEffect(() => {
    return () => {
      materials.forEach((m) => m.dispose());
    };
  }, [materials]);

  return (
    <group ref={groupRef}>
      <mesh castShadow receiveShadow material={materials}>
        <boxGeometry args={[CARD_WIDTH, CARD_HEIGHT, stock.thickness]} />
      </mesh>
    </group>
  );
}
