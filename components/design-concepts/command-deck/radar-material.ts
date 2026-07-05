/**
 * Command Deck — radar grid shader material.
 *
 * A single ground-plane shader that renders three signals in one pass:
 *  1. a faint tactical grid (spatial reference for the map)
 *  2. a radial sweep that rotates around the fulfillment hub (the "we are
 *     actively scanning for signal" cue — this is what makes the map read
 *     as *live* rather than a static illustration)
 *  3. a soft vignette so blips/arcs pop against the edges
 *
 * Registered as the `<radarGridMaterial>` JSX intrinsic via `extend()`.
 */
'use client';

import * as THREE from 'three';
import { shaderMaterial } from '@react-three/drei';
import { extend, type MaterialNode } from '@react-three/fiber';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uAspect;
  uniform vec2 uSweepCenter;
  uniform vec3 uGridColor;
  uniform vec3 uSweepColor;
  uniform vec3 uBaseColor;
  uniform float uGridSize;
  uniform float uSweepSpeed;
  varying vec2 vUv;

  const float TWO_PI = 6.28318530718;

  void main() {
    vec2 aspectUv = vec2(vUv.x * uAspect, vUv.y);
    vec2 center = vec2(uSweepCenter.x * uAspect, uSweepCenter.y);

    vec2 gridUv = aspectUv * uGridSize;
    vec2 gridFrac = abs(fract(gridUv - 0.5) - 0.5);
    float gridLine = 1.0 - smoothstep(0.0, 0.015, min(gridFrac.x, gridFrac.y));

    vec2 delta = aspectUv - center;
    float angle = atan(delta.y, delta.x);
    float sweepAngle = mod(uTime * uSweepSpeed, TWO_PI) - 3.14159265;
    float angularDiff = mod((angle - sweepAngle) + TWO_PI, TWO_PI);
    float sweepTrail = smoothstep(1.15, 0.0, angularDiff);

    float dist = length(delta);
    float distFalloff = 1.0 - smoothstep(0.0, 1.4, dist);
    float sweep = sweepTrail * distFalloff * 0.85;

    float edge = length(vUv - 0.5) * 1.3;
    float vignette = 1.0 - smoothstep(0.5, 1.0, edge);

    vec3 color = uBaseColor;
    color += uGridColor * gridLine * 0.55 * vignette;
    color += uSweepColor * sweep;

    gl_FragColor = vec4(color, 1.0);
  }
`;

export interface RadarGridMaterialUniforms {
  uTime: number;
  uAspect: number;
  uSweepCenter: THREE.Vector2;
  uGridColor: THREE.Color;
  uSweepColor: THREE.Color;
  uBaseColor: THREE.Color;
  uGridSize: number;
  uSweepSpeed: number;
}

export type RadarGridMaterialInstance = THREE.ShaderMaterial & RadarGridMaterialUniforms;

const RadarGridMaterialImpl = shaderMaterial(
  {
    uTime: 0,
    uAspect: 1,
    uSweepCenter: new THREE.Vector2(0.5, 0.5),
    uGridColor: new THREE.Color('#2fe6c4'),
    uSweepColor: new THREE.Color('#ffb13b'),
    uBaseColor: new THREE.Color('#0b0f14'),
    uGridSize: 18,
    uSweepSpeed: 0.55,
  },
  vertexShader,
  fragmentShader
);

extend({ RadarGridMaterial: RadarGridMaterialImpl });

declare module '@react-three/fiber' {
  interface ThreeElements {
    radarGridMaterial: MaterialNode<RadarGridMaterialInstance, typeof RadarGridMaterialImpl>;
  }
}
