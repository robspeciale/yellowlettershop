// TEMPORARY — new-ui-001 concept exploration ("generative-signal").
// Domain-warped simplex-noise field, mixed across the concept's 4-color
// accent palette, distorted toward the cursor and re-seeded by scroll
// progress. Plain THREE.ShaderMaterial subclass, instantiated directly by
// signal-scene.tsx's imperative three.js scene (no @react-three/fiber
// involved — see dynamic-canvas.tsx and NEW_UI_RESEARCH_generative-signal.md
// for why r3f's reconciler isn't usable in this Next.js 15 + React 18 repo).

import * as THREE from 'three';

const vertexShader = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Simplex noise (Ashima Arts / Stefan Gustavson, MIT) — the standard compact
// 3D implementation used across shader-art tutorials. Time is the 3rd axis
// so the field animates smoothly without a texture lookup.
const simplexNoise = /* glsl */ `
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

    vec3 i  = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);

    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);

    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;

    i = mod289(i);
    vec4 p = permute(permute(permute(
              i.z + vec4(0.0, i1.z, i2.z, 1.0))
            + i.y + vec4(0.0, i1.y, i2.y, 1.0))
            + i.x + vec4(0.0, i1.x, i2.x, 1.0));

    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;

    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);

    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);

    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);

    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);

    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));

    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);

    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;

    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec2 uMouse;
  uniform float uScroll;
  uniform vec2 uResolution;
  uniform vec3 uColorVoid;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uColorC;
  uniform vec3 uColorD;

  varying vec2 vUv;

  ${simplexNoise}

  void main() {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 uv = vUv;
    vec2 auv = (uv - 0.5) * vec2(aspect, 1.0) + 0.5;

    float t = uTime * 0.06;

    // Domain warp: fold a second noise pass into the sampling coordinates.
    vec2 p = auv * 1.6;
    float warp = snoise(vec3(p * 0.6, t)) * 0.35;
    p += warp;
    // Pull the field gently toward the cursor — this is the "reacts to you"
    // cue: the whole plasma leans into wherever the visitor is pointing.
    p += (uMouse - auv) * 0.4;

    float n1 = snoise(vec3(p, t));
    float n2 = snoise(vec3(p * 2.1 + 8.0, t * 1.3));
    // Scroll re-seeds this third octave so the field's texture visibly
    // shifts as the visitor moves through the page, not just over time.
    float n3 = snoise(vec3(p * 0.5 - 4.0, t * 0.5 + uScroll * 2.0));

    float field = n1 * 0.5 + n2 * 0.3 + n3 * 0.4;
    field = field * 0.5 + 0.5;

    vec3 col = uColorVoid;
    col = mix(col, uColorC, smoothstep(0.15, 0.45, field));
    col = mix(col, uColorA, smoothstep(0.40, 0.68, field));
    col = mix(col, uColorB, smoothstep(0.62, 0.85, field));
    col = mix(col, uColorD, smoothstep(0.80, 1.00, field) * 0.6);

    float distToMouse = distance(auv, uMouse);
    float glow = smoothstep(0.5, 0.0, distToMouse) * 0.35;
    col += glow * uColorB;

    float vignette = smoothstep(1.05, 0.25, distance(uv, vec2(0.5)));
    col = mix(uColorVoid * 0.7, col, vignette);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export class SignalMaterialImpl extends THREE.ShaderMaterial {
  constructor() {
    super({
      vertexShader,
      fragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uMouse: { value: new THREE.Vector2(0.5, 0.5) },
        uScroll: { value: 0 },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uColorVoid: { value: new THREE.Color('#0a0712') },
        uColorA: { value: new THREE.Color('#ff3d8a') },
        uColorB: { value: new THREE.Color('#23e8d6') },
        uColorC: { value: new THREE.Color('#8a6bff') },
        uColorD: { value: new THREE.Color('#ff7d3c') },
      },
      depthWrite: false,
      depthTest: false,
    });
  }

  get uTime(): number {
    return this.uniforms.uTime.value as number;
  }

  set uTime(value: number) {
    this.uniforms.uTime.value = value;
  }

  get uMouse(): THREE.Vector2 {
    return this.uniforms.uMouse.value as THREE.Vector2;
  }

  set uMouse(value: THREE.Vector2) {
    this.uniforms.uMouse.value = value;
  }

  get uScroll(): number {
    return this.uniforms.uScroll.value as number;
  }

  set uScroll(value: number) {
    this.uniforms.uScroll.value = value;
  }

  get uResolution(): THREE.Vector2 {
    return this.uniforms.uResolution.value as THREE.Vector2;
  }

  set uResolution(value: THREE.Vector2) {
    this.uniforms.uResolution.value = value;
  }
}
