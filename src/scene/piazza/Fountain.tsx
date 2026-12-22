'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF, useTexture } from '@react-three/drei';
import { FOUNTAIN } from '@/config/piazza';
import { DRACO_PATH } from '../vehicles/VehicleModel';
import { PLASTER_TEXTURES } from './Buildings';
import { rng } from './textures';
import { audioProximity } from '../audioProximity';

export const LION_URL = '/models/lion_head.glb';
useGLTF.preload(LION_URL, DRACO_PATH);

const R = FOUNTAIN.radius; // pool radius (octagon circumradius)
const POOL_H = 0.7;
const WATER_Y = 0.52;
const FLOOR_Y = 0.14; // pool floor, seen through the water
const LION_Y = 1.15; // spout height above the paving
const LION_R = 0.62; // distance of the spouts from the centre
const BASIN_Y = 2.35; // upper basin rim
const BASIN_R = 1.55;
const SPOUT_REACH = 1.6; // horizontal throw of the lion jets
// overflow: water leaves the basin lip at OVERFLOW_V m/s and falls freely to the pool
const LIP_R = BASIN_R + 0.07;
const OVERFLOW_V = 0.62;
const FALL_T = Math.sqrt((2 * (BASIN_Y + 0.03 - WATER_Y)) / 9.81);
const CURTAIN_END_R = LIP_R + OVERFLOW_V * FALL_T;

// ---------------------------------------------------------------- shaders

/** Value noise + fbm; x wraps with period `per` (seamless around lathes and tubes). */
const NOISE_GLSL = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p, float per) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float x0 = per > 0.0 ? mod(i.x, per) : i.x;
  float x1 = per > 0.0 ? mod(i.x + 1.0, per) : i.x + 1.0;
  float a = hash12(vec2(x0, i.y));
  float b = hash12(vec2(x1, i.y));
  float c = hash12(vec2(x0, i.y + 1.0));
  float d = hash12(vec2(x1, i.y + 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p, float per) {
  float s = 0.0, a = 0.5;
  for (int k = 0; k < 4; k++) {
    s += a * vnoise(p, per);
    p *= 2.0;
    per *= 2.0;
    a *= 0.5;
  }
  return s / 0.9375;
}`;

const FLOW_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

/**
 * Falling water. \`uSwap\` = 1 when the flow runs along uv.x (tubes). Coordinates:
 * x across the stream (wraps with uRepeat.x), y along the flow (0 at the source).
 * The pattern scrolls in sqrt(y) so it speeds up as the water falls; near the
 * source the sheet is smooth and glassy, lower down it breaks into strands
 * (uBreakup) and turns white with air.
 */
const FLOW_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSwap;
uniform vec2 uRepeat;
uniform float uSpeed;
uniform float uBreakup;
uniform float uOpacity;
uniform vec3 uTint;
uniform vec3 uHi;
uniform vec3 uSun;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
${NOISE_GLSL}
void main() {
  vec2 uv = uSwap > 0.5 ? vUv.yx : vUv;
  float s = sqrt(clamp(uv.y, 0.0, 1.0));
  vec2 q = vec2(uv.x * uRepeat.x, s * uRepeat.y - uTime * uSpeed);
  float n = fbm(q * vec2(1.0, 0.3), uRepeat.x);
  float n2 = vnoise(q * vec2(2.0, 0.55) + vec2(0.0, 7.0), uRepeat.x * 2.0);
  float strands = smoothstep(0.4, 0.66, n * 0.7 + n2 * 0.3);
  float brk = smoothstep(0.05, 0.65, uv.y) * uBreakup;
  float a = mix(0.42 + 0.3 * n, strands * (0.5 + 0.45 * n2), brk);
  // thicker at grazing angles (the sheet seen edge-on)
  float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  a *= mix(0.6, 1.0, f);
  a *= smoothstep(0.0, 0.025, uv.y) * (1.0 - smoothstep(0.93, 1.0, uv.y));
  vec3 col = mix(uTint, uHi, clamp(smoothstep(0.45, 0.9, n) * 0.7 + f * 0.35, 0.0, 1.0));
  col += uSun * pow(n2, 7.0) * 2.0;
  col = mix(col, uHi, smoothstep(0.6, 1.0, uv.y) * 0.55 * uBreakup);
  gl_FragColor = vec4(col, clamp(a * uOpacity, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const FOAM_VERT = /* glsl */ `
varying vec3 vP;
void main() {
  vP = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
/** Churning white water: a disc (uRadius = 0) or a band around radius uRadius. */
const FOAM_FRAG = /* glsl */ `
uniform float uTime;
uniform float uRadius;
uniform float uWidth;
uniform float uOpacity;
varying vec3 vP;
${NOISE_GLSL}
void main() {
  float r = length(vP.xz);
  float d = uRadius > 0.0 ? abs(r - uRadius) / uWidth : r / uWidth;
  vec2 q = uRadius > 0.0 ? vec2(atan(vP.z, vP.x) * 38.0, (r - uRadius) * 7.0) : vP.xz * 7.0;
  float n = fbm(q + vec2(uTime * 0.7, -uTime * 1.3), uRadius > 0.0 ? 239.0 : 0.0);
  float b = vnoise(q * 2.7 + vec2(-uTime * 2.1, uTime * 1.7), 0.0);
  float foam = 1.0 - smoothstep(0.25, 1.0, d + (n - 0.5) * 0.7);
  float a = foam * (0.35 + 0.65 * smoothstep(0.35, 0.75, n)) + foam * smoothstep(0.62, 0.85, b) * 0.35;
  gl_FragColor = vec4(vec3(0.93, 0.95, 0.96), clamp(a * uOpacity, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Bright, slowly moving sunlight caustics (tileable). */
const CAUSTIC_GLSL = /* glsl */ `
float caustic(vec2 uv, float t) {
  vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;
  vec2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}`;

// ---------------------------------------------------------------- textures

/** Tileable ripple normal map (sum of sines with integer frequencies → seamless). */
export function rippleNormalTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const img = g.createImageData(S, S);
  const r = rng(17);
  const waves = Array.from({ length: 11 }, () => ({ kx: Math.floor(r() * 9) - 4, ky: Math.floor(r() * 9) - 4 || 1, a: 0.3 + r(), p: r() * Math.PI * 2 }));
  const h = (x: number, y: number) => waves.reduce((s, w) => s + w.a * Math.sin(((w.kx * x + w.ky * y) / S) * Math.PI * 2 + w.p), 0);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * 6;
      const dy = (h(x, y + 1) - h(x, y - 1)) * 6;
      const n = new THREE.Vector3(-dx, -dy, 1).normalize();
      const i = (y * S + x) * 4;
      img.data[i] = (n.x * 0.5 + 0.5) * 255;
      img.data[i + 1] = (n.y * 0.5 + 0.5) * 255;
      img.data[i + 2] = (n.z * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function softDotTexture() {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
}

// ---------------------------------------------------------------- geometry

/** Flat octagonal ring (rim / step), extruded downward by `h`. */
function octRing(rOut: number, rIn: number, h: number) {
  const s = new THREE.Shape();
  const hole = new THREE.Path();
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const fn = i === 0 ? 'moveTo' : 'lineTo';
    s[fn](Math.cos(a) * rOut, Math.sin(a) * rOut);
    hole[fn](Math.cos(a) * rIn, Math.sin(a) * rIn);
  }
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2);
  return g;
}

/**
 * Box-projected UVs in metres (`tile` m per texture repeat): top/bottom faces
 * use (x, z), sides (x or z, y) by their normal. Keeps the stone grain at its
 * true scale instead of stretching one texture around the whole fountain.
 * `flat`: facet the geometry first (octagonal pieces).
 */
function stoneUV(geo: THREE.BufferGeometry, tile: number, flat: boolean, yOff = 0) {
  let g = geo;
  if (flat) {
    g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.computeVertexNormals();
  }
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i) + yOff, z = pos.getZ(i);
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    const [u, v] = ny > 0.7 ? [x, z] : nx > nz ? [z, y] : [x, y];
    uv[i * 2] = u / tile;
    uv[i * 2 + 1] = v / tile;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Parabolic jet from `p0` with horizontal direction `dir`, landing `reach` away at height `yEnd`. */
function jetCurve(p0: THREE.Vector3, dir: THREE.Vector3, reach: number, yEnd: number, lift: number) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const y = p0.y + lift * 4 * t * (1 - t) + (yEnd - p0.y) * t * t;
    pts.push(p0.clone().addScaledVector(dir, reach * t).setY(y));
  }
  return new THREE.CatmullRomCurve3(pts);
}

// ---------------------------------------------------------------- particles (GPU)

const SPRAY_VERT = /* glsl */ `
uniform float uTime;
uniform float uSize;
attribute vec3 aVel;
attribute float aPhase;
attribute float aLife;
varying float vAlpha;
void main() {
  float t = mod(uTime + aPhase, aLife);
  vec3 p = position + aVel * t + vec3(0.0, -4.9, 0.0) * t * t;
  p.y = max(p.y, ${WATER_Y.toFixed(2)});
  vAlpha = (1.0 - t / aLife) * smoothstep(0.0, 0.05, t);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uSize * (1.0 - 0.5 * t / aLife) / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const SPRAY_FRAG = /* glsl */ `
uniform sampler2D uMap;
varying float vAlpha;
void main() {
  vec4 c = texture2D(uMap, gl_PointCoord);
  gl_FragColor = vec4(vec3(0.92, 0.96, 1.0), c.a * vAlpha * 0.5);
  #include <colorspace_fragment>
}`;

/** Droplets thrown up where the water lands (positions are local to the fountain). */
function buildSpray(impacts: { p: THREE.Vector3; spread: number; up: number; count: number }[]) {
  const r = rng(5);
  const pos: number[] = [], vel: number[] = [], phase: number[] = [], life: number[] = [];
  for (const im of impacts) {
    for (let i = 0; i < im.count; i++) {
      const a = r() * Math.PI * 2;
      const sp = im.spread * (0.3 + r());
      pos.push(im.p.x + (r() - 0.5) * 0.12, im.p.y, im.p.z + (r() - 0.5) * 0.12);
      vel.push(Math.cos(a) * sp, im.up * (0.5 + r()), Math.sin(a) * sp);
      const l = 0.35 + r() * 0.4;
      life.push(l);
      phase.push(r() * l);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aVel', new THREE.Float32BufferAttribute(vel, 3));
  g.setAttribute('aPhase', new THREE.Float32BufferAttribute(phase, 1));
  g.setAttribute('aLife', new THREE.Float32BufferAttribute(life, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.5, 0), R + 1);
  return g;
}

// ---------------------------------------------------------------- materials

type Uniforms = Record<string, THREE.IUniform>;

/**
 * Pool / basin water: a clear teal surface over a visible floor. Two ripple
 * normal maps drift against each other; on the pool, rings also spread from
 * where the jets land and from the falling curtain (`impacts`, in the water
 * plane's local xy).
 */
function waterMaterial(ripple: THREE.Texture, shared: Uniforms, impacts: THREE.Vector2[] | null, opacity: number) {
  const m = new THREE.MeshStandardMaterial({
    color: '#2b4b48',
    roughness: 0.16,
    metalness: 0,
    normalMap: ripple,
    normalScale: new THREE.Vector2(0.16, 0.16),
    envMapIntensity: 0.6,
    transparent: true,
    opacity,
  });
  const uniforms = {
    uImp: { value: impacts ?? [new THREE.Vector2(99, 99), new THREE.Vector2(99, 99), new THREE.Vector2(99, 99), new THREE.Vector2(99, 99)] },
    uRingR: { value: impacts ? CURTAIN_END_R : -1 },
    uRipple: { value: impacts ? 0.11 : 0 },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPoolP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPoolP = position.xy;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform vec2 uOff2;
        uniform vec2 uImp[4];
        uniform float uRingR;
        uniform float uRipple;
        varying vec2 vPoolP;
        vec2 rippleGrad(vec2 p) {
          vec2 g = vec2(0.0);
          for (int i = 0; i < 4; i++) {
            vec2 d = p - uImp[i];
            float r = length(d) + 1e-3;
            g += d / r * cos(r * 24.0 - uTime * 7.0) * exp(-r * 2.4);
          }
          if (uRingR > 0.0) {
            float rr = max(length(p), 1e-3);
            float dr = rr - uRingR;
            g += (p / rr) * sign(dr) * cos(abs(dr) * 28.0 - uTime * 8.0) * exp(-abs(dr) * 3.2) * 0.8;
          }
          return g;
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
          vec3 mapN2 = texture2D(normalMap, vNormalMapUv * 0.57 + uOff2).xyz * 2.0 - 1.0;
          vec2 gN = (mapN.xy + mapN2.xy) * normalScale + uRipple * rippleGrad(vPoolP);
          normal = normalize(tbn * normalize(vec3(gN, 1.0)));
        #endif`,
      );
  };
  m.customProgramCacheKey = () => 'piazza-water';
  return m;
}

/** Pool floor: dark wet stone lit by moving sunlight caustics. */
function poolFloorMaterial(maps: Record<string, THREE.Texture>, shared: Uniforms) {
  const m = new THREE.MeshStandardMaterial({ ...maps, color: '#6f7a6c', roughness: 0.6 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFloorP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloorP = position.xy;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nvarying vec2 vFloorP;\n${CAUSTIC_GLSL}`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float cst = caustic(vFloorP * 0.42, uTime * 0.55) + 0.6 * caustic(vFloorP * 0.42 + 0.37, uTime * 0.55 + 7.0);
        totalEmissiveRadiance += vec3(1.0, 0.86, 0.62) * min(cst, 1.6) * 0.32;`,
      );
  };
  m.customProgramCacheKey = () => 'piazza-pool-floor';
  return m;
}

function flowMaterial(shared: Uniforms, o: { swap: boolean; repeat: [number, number]; speed: number; breakup: number; opacity: number }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uSwap: { value: o.swap ? 1 : 0 },
      uRepeat: { value: new THREE.Vector2(...o.repeat) },
      uSpeed: { value: o.speed },
      uBreakup: { value: o.breakup },
      uOpacity: { value: o.opacity },
      // sunset light: cool sky in the body of the water, warm sun in highlights
      uTint: { value: new THREE.Color('#8fa6ad') },
      uHi: { value: new THREE.Color('#fbf3ea') },
      uSun: { value: new THREE.Color('#ffd8a3') },
    },
    vertexShader: FLOW_VERT,
    fragmentShader: FLOW_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function foamMaterial(shared: Uniforms, radius: number, width: number, opacity: number) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uRadius: { value: radius }, uWidth: { value: width }, uOpacity: { value: opacity } },
    vertexShader: FOAM_VERT,
    fragmentShader: FOAM_FRAG,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
}

// ---------------------------------------------------------------- component

/**
 * Piazza fountain: octagonal travertine pool with clear, rippling water over a
 * caustic-lit floor; a pedestal with four bronze lion-head spouts (Poly Haven,
 * CC0) throwing arcs of water; an upper basin overflowing in a free-falling
 * curtain that breaks into strands; a small jet on top; foam and spray where the
 * water lands. All water motion runs in shaders — the CPU only advances time.
 */
export function Fountain() {
  const lion = useGLTF(LION_URL, DRACO_PATH);
  const plaster = useTexture(PLASTER_TEXTURES);

  const res = useMemo(() => {
    // travertine: the plaster scan, tiled in metres with its normal + roughness maps
    const stoneMaps: Record<string, THREE.Texture> = {};
    for (const [k, t] of Object.entries(plaster)) {
      const c = t.clone();
      c.wrapS = c.wrapT = THREE.RepeatWrapping;
      c.anisotropy = 8;
      c.colorSpace = k === 'map' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      c.needsUpdate = true;
      stoneMaps[k] = c;
    }
    const stone = new THREE.MeshStandardMaterial({ ...stoneMaps, color: new THREE.Color('#efe6d4').multiplyScalar(1.25), roughness: 0.85 });

    const shared: Uniforms = { uTime: { value: 0 }, uOff2: { value: new THREE.Vector2() } };
    const ripple = rippleNormalTexture();
    ripple.repeat.set(2.4, 2.4);

    // ---- geometry ----
    const pool = {
      wallOut: stoneUV(new THREE.CylinderGeometry(R, R + 0.08, POOL_H, 8, 1, true).rotateY(Math.PI / 8), 1.3, true, POOL_H / 2),
      wallIn: stoneUV(new THREE.CylinderGeometry(R - 0.32, R - 0.32, POOL_H, 8, 1, true).rotateY(Math.PI / 8), 1.3, true, POOL_H / 2),
      rim: stoneUV(octRing(R + 0.08, R - 0.4, 0.16), 1.3, true),
      step: stoneUV(octRing(R + 0.55, R - 0.1, 0.12), 1.3, true),
      water: new THREE.CircleGeometry(R - 0.32, 8).rotateZ(Math.PI / 8),
      floor: stoneUV(new THREE.CircleGeometry(R - 0.32, 8).rotateZ(Math.PI / 8).rotateX(-Math.PI / 2), 1.3, false),
    };
    // the floor's caustics run in its own plane coordinates: keep them in xy (pre-rotation) via a second copy
    pool.floor.rotateX(Math.PI / 2);
    const pedestal = stoneUV(new THREE.CylinderGeometry(0.42, 0.55, BASIN_Y - 0.4, 8).rotateY(Math.PI / 8), 1.3, true, (BASIN_Y - 0.4) / 2);
    const basin = stoneUV(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.3, -0.75),
          new THREE.Vector2(0.55, -0.6),
          new THREE.Vector2(1.1, -0.35),
          new THREE.Vector2(BASIN_R, -0.05),
          new THREE.Vector2(BASIN_R + 0.08, 0.02),
          new THREE.Vector2(BASIN_R - 0.08, 0.06),
          new THREE.Vector2(BASIN_R - 0.12, -0.08),
          new THREE.Vector2(0.2, -0.12),
        ],
        48,
      ),
      1.3,
      false,
    );
    const topBowl = stoneUV(
      new THREE.LatheGeometry(
        [new THREE.Vector2(0.12, -0.35), new THREE.Vector2(0.4, -0.2), new THREE.Vector2(0.62, 0), new THREE.Vector2(0.66, 0.04), new THREE.Vector2(0.58, 0.05), new THREE.Vector2(0.1, -0.05)],
        32,
      ),
      1.3,
      false,
    );
    const finial = stoneUV(new THREE.CylinderGeometry(0.14, 0.22, 0.75, 12), 1.3, false);
    const basinWater = new THREE.CircleGeometry(BASIN_R - 0.12, 48);
    const topWater = new THREE.CircleGeometry(0.58, 24);

    // lion spouts + their jets (4 directions)
    const lions: { pos: THREE.Vector3; yaw: number }[] = [];
    const jets: THREE.TubeGeometry[] = [];
    const impacts: { p: THREE.Vector3; spread: number; up: number; count: number }[] = [];
    for (let i = 0; i < 4; i++) {
      const yaw = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const dir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      lions.push({ pos: dir.clone().multiplyScalar(LION_R).setY(LION_Y - 0.36), yaw });
      const mouth = dir.clone().multiplyScalar(LION_R + 0.24).setY(LION_Y - 0.08);
      jets.push(new THREE.TubeGeometry(jetCurve(mouth, dir, SPOUT_REACH, WATER_Y, 0.25), 40, 0.042, 10, false));
      impacts.push({ p: mouth.clone().addScaledVector(dir, SPOUT_REACH).setY(WATER_Y), spread: 0.5, up: 1.3, count: 60 });
    }
    // basin overflow: a free-falling sheet leaving the lip horizontally (parabola), seen as a lathe
    const prof: THREE.Vector2[] = [new THREE.Vector2(LIP_R - 0.06, BASIN_Y + 0.045)];
    for (let k = 0; k <= 18; k++) {
      const t = (k / 18) ** 1.4 * FALL_T;
      prof.push(new THREE.Vector2(LIP_R + OVERFLOW_V * t, BASIN_Y + 0.03 - 4.905 * t * t));
    }
    const curtain = new THREE.LatheGeometry(prof, 96);
    for (let i = 0; i < 48; i += 2) {
      const a = (i / 48) * Math.PI * 2;
      impacts.push({ p: new THREE.Vector3(Math.cos(a) * CURTAIN_END_R, WATER_Y, Math.sin(a) * CURTAIN_END_R), spread: 0.25, up: 0.9, count: 8 });
    }
    // small top jet: a short rising stream, falling back into the top bowl
    const topY = BASIN_Y + 0.9;
    const jetUp = new THREE.CylinderGeometry(0.025, 0.04, 0.75, 12, 1, true);
    impacts.push({ p: new THREE.Vector3(0, topY + 0.75, 0), spread: 0.45, up: 0.6, count: 60 });
    const sprayGeo = buildSpray(impacts);
    // foam where the jets land and along the foot of the curtain
    const foamGeo = new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2);
    const foamRing = new THREE.RingGeometry(CURTAIN_END_R - 0.45, CURTAIN_END_R + 0.5, 96, 2).rotateX(-Math.PI / 2);

    // ---- materials ----
    const jetImpactsLocal = impacts.slice(0, 4).map((im) => new THREE.Vector2(im.p.x, -im.p.z)); // water plane: local y = −z
    const dot = softDotTexture();
    const sprayUniforms = { uTime: shared.uTime, uSize: { value: 50 }, uMap: { value: dot } };
    const mats = {
      stone,
      water: waterMaterial(ripple, shared, jetImpactsLocal, 0.8),
      basinWater: waterMaterial(ripple, shared, null, 0.9),
      floor: poolFloorMaterial(stoneMaps, shared),
      jet: flowMaterial(shared, { swap: true, repeat: [6, 10], speed: 2.6, breakup: 0.3, opacity: 0.9 }),
      curtain: flowMaterial(shared, { swap: false, repeat: [140, 7], speed: 1.9, breakup: 1, opacity: 0.95 }),
      jetUp: flowMaterial(shared, { swap: false, repeat: [8, 4], speed: 2.2, breakup: 0.45, opacity: 0.85 }),
      foamSpot: foamMaterial(shared, 0, 0.5, 0.85),
      foamRing: foamMaterial(shared, CURTAIN_END_R, 0.28, 0.6),
      spray: new THREE.ShaderMaterial({ uniforms: sprayUniforms, vertexShader: SPRAY_VERT, fragmentShader: SPRAY_FRAG, transparent: true, depthWrite: false }),
    };

    return {
      mats,
      shared,
      tex: [...Object.values(stoneMaps), ripple, dot],
      geo: { ...pool, pedestal, basin, topBowl, finial, basinWater, topWater, curtain, jetUp, sprayGeo, foamGeo, foamRing },
      jets,
      lions,
      impacts: impacts.slice(0, 4),
      topY,
    };
  }, [plaster]);

  useEffect(
    () => () => {
      Object.values(res.mats).forEach((m) => m.dispose());
      res.tex.forEach((t) => t.dispose());
      Object.values(res.geo).forEach((g) => g.dispose());
      res.jets.forEach((g) => g.dispose());
    },
    [res],
  );

  // lion head: shared bronze model, cloned per spout
  const lionScene = useMemo(() => {
    const s = lion.scene.clone(true);
    s.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    return s;
  }, [lion]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const { mats, shared } = res;
    shared.uTime.value = t;
    // ripple layers drift against each other
    mats.water.normalMap!.offset.set(t * 0.03, t * 0.021);
    (shared.uOff2.value as THREE.Vector2).set(-t * 0.024, t * 0.031);
  });

  const { geo, mats } = res;
  return (
    <group name="fountain" position={[FOUNTAIN.position[0], 0, FOUNTAIN.position[1]]}>
      {/* pool: step, walls, rim, floor, water */}
      <mesh geometry={geo.step} material={mats.stone} receiveShadow castShadow />
      <mesh geometry={geo.wallOut} material={mats.stone} position-y={POOL_H / 2} castShadow receiveShadow />
      <mesh geometry={geo.wallIn} material={mats.stone} position-y={POOL_H / 2} receiveShadow />
      <mesh geometry={geo.rim} material={mats.stone} position-y={POOL_H - 0.12} castShadow receiveShadow />
      <mesh geometry={geo.floor} material={mats.floor} position-y={FLOOR_Y} rotation-x={-Math.PI / 2} receiveShadow />
      <mesh geometry={geo.water} material={mats.water} position-y={WATER_Y} rotation-x={-Math.PI / 2} receiveShadow renderOrder={1} />
      {/* pedestal with lion-head spouts */}
      <mesh geometry={geo.pedestal} material={mats.stone} position-y={(BASIN_Y - 0.4) / 2} castShadow receiveShadow />
      {res.lions.map((l, i) => (
        <primitive key={i} object={i === 0 ? lionScene : lionScene.clone(true)} position={l.pos} rotation-y={l.yaw} scale={1.55} />
      ))}
      {res.jets.map((g, i) => (
        <mesh key={i} geometry={g} material={mats.jet} renderOrder={3} />
      ))}
      {res.impacts.map((im, i) => (
        <mesh key={i} geometry={geo.foamGeo} material={mats.foamSpot} position={[im.p.x, WATER_Y + 0.01, im.p.z]} rotation-y={i * 1.3} renderOrder={2} />
      ))}
      {/* upper basin overflowing in a free-falling curtain */}
      <mesh geometry={geo.basin} material={mats.stone} position-y={BASIN_Y} castShadow receiveShadow />
      <mesh geometry={geo.basinWater} material={mats.basinWater} position-y={BASIN_Y + 0.035} rotation-x={-Math.PI / 2} renderOrder={1} />
      <mesh geometry={geo.curtain} material={mats.curtain} renderOrder={3} />
      <mesh geometry={geo.foamRing} material={mats.foamRing} position-y={WATER_Y + 0.012} renderOrder={2} />
      {/* finial column, top bowl and a small rising jet */}
      <mesh geometry={geo.finial} material={mats.stone} position-y={BASIN_Y + 0.35} castShadow />
      <mesh geometry={geo.topBowl} material={mats.stone} position-y={res.topY} castShadow />
      <mesh geometry={geo.topWater} material={mats.basinWater} position-y={res.topY + 0.02} rotation-x={-Math.PI / 2} />
      <mesh geometry={geo.jetUp} material={mats.jetUp} position-y={res.topY + 0.38} renderOrder={3} />
      {/* droplets */}
      <points geometry={geo.sprayGeo} material={mats.spray} renderOrder={4} />
    </group>
  );
}

/** within this distance of the pool's edge the water is at full loudness (m) */
const EAR_NEAR = 1.5;
/** beyond this distance from the pool's edge it can no longer be heard (m) */
const EAR_FAR = 22;
const _ear = new THREE.Vector3();
const _right = new THREE.Vector3();

/**
 * The fountain's ear: every frame, how near the visitor (the camera) is to the
 * pool and on which side it is, for the running-water sound (src/ui/ambient.ts).
 * Loudness falls off smoothly with distance, so the water fades in as you walk up
 * and fades out as you leave.
 */
export function FountainEar() {
  useEffect(
    () => () => {
      audioProximity.fountain = 0;
      audioProximity.fountainPan = 0;
    },
    [],
  );
  useFrame(({ camera }) => {
    camera.getWorldPosition(_ear);
    const dx = FOUNTAIN.position[0] - _ear.x;
    const dz = FOUNTAIN.position[1] - _ear.z;
    const centre = Math.hypot(dx, dz);
    const t = THREE.MathUtils.clamp((centre - R - EAR_NEAR) / (EAR_FAR - EAR_NEAR), 0, 1);
    audioProximity.fountain = (1 - t) * (1 - t);
    // side: the fountain's direction against the camera's right vector (kept partial: both ears still hear it)
    _right.setFromMatrixColumn(camera.matrixWorld, 0);
    _right.y = 0;
    const side = centre > 1e-3 ? (_right.x * dx + _right.z * dz) / (centre * Math.max(_right.length(), 1e-3)) : 0;
    audioProximity.fountainPan = side * 0.6 * Math.min(1, centre / (R + 2));
  });
  return null;
}
