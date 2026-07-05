/**
 * Command Deck — camera rig (control module).
 *
 * Not user-draggable orbit controls — a fixed tactical top-down framing
 * with a small pointer-driven parallax, like leaning over a console to
 * get a better look at a sector. Uses r3f's built-in `state.pointer`
 * (already normalized -1..1) rather than tracking raw mouse events.
 */
'use client';

import * as React from 'react';
import { useFrame } from '@react-three/fiber';

const BASE_POSITION = { x: 0, y: 9, z: 7.4 };
const PARALLAX_X = 1.1;
const PARALLAX_Y = 0.45;
const DAMPING = 4;

export function CameraRig() {
  useFrame((state, delta) => {
    const { camera, pointer } = state;
    const targetX = BASE_POSITION.x + pointer.x * PARALLAX_X;
    const targetY = BASE_POSITION.y - pointer.y * PARALLAX_Y;
    const lerpFactor = 1 - Math.exp(-DAMPING * delta);

    camera.position.x += (targetX - camera.position.x) * lerpFactor;
    camera.position.y += (targetY - camera.position.y) * lerpFactor;
    camera.position.z = BASE_POSITION.z;
    camera.lookAt(0, 0, 0);
  });

  return null;
}
