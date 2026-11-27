'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TREES, type TreeKind } from '@/config/piazza';
import { cypressCoreTexture, FOLIAGE_TILES, foliageAtlasTexture, palmTrunkTextures, rng } from './textures';
import { gust } from './Event';
import { PLASTER_TEXTURES } from './Buildings';

export const BARK_TEXTURES = {
  map: '/textures/pine_bark/diff.jpg',
  normalMap: '/textures/pine_bark/nor.jpg',
  roughnessMap: '/textures/pine_bark/rough.jpg',
};
/** Soil with pine needles, twigs and patchy grass (Poly Haven "forrest_ground_01", CC0). */
export const SOIL_TEXTURES = {
  map: '/textures/forrest_ground_01/diff.jpg',
  normalMap: '/textures/forrest_ground_01/nor.jpg',
  roughnessMap: '/textures/forrest_ground_01/rough.jpg',
};

/** Geometry accumulators per material. */
interface Parts {
  bark: THREE.BufferGeometry[];
  palmTrunk: THREE.BufferGeometry[];
  leaves: THREE.BufferGeometry[];
  core: THREE.BufferGeometry[];
  pot: THREE.BufferGeometry[];
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Tube along a curve with a linear radius taper; UVs in metres (u around, v along). */
function taperedTube(curve: THREE.Curve<THREE.Vector3>, r0: number, r1: number, segs = 12, radial = 8, vScale = 1.2) {
  const g = new THREE.TubeGeometry(curve, segs, 1, radial, false);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const len = curve.getLength();
  const p = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, c);
    const rad = r0 + (r1 - r0) * t;
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      p.fromBufferAttribute(pos, k).sub(c).multiplyScalar(rad).add(c);
      pos.setXYZ(k, p.x, p.y, p.z);
      uv.setXY(k, (j / radial) * Math.max(1, Math.round(rad * 8)), (t * len) / vScale);
    }
  }
  g.computeVertexNormals();
  return g;
}

/** Foliage card from atlas tile `tile`, with shade (vertex colour) and wind weight. */
function card(w: number, h: number, tile: number, shade: number, sway: number) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (tile + uv.getX(i)) / 4);
  const n = g.attributes.position.count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(shade), 3));
  g.setAttribute('aSway', new THREE.BufferAttribute(new Float32Array(n).fill(sway), 1));
  return g;
}

/** Italian stone pine: bare leaning trunk forking into limbs under a flat umbrella crown. */
function pine(P: Parts, x: number, z: number, h: number, r: () => number) {
  const leanA = r() * Math.PI * 2;
  const lean = 0.06 + r() * 0.1;
  const fork = V(x + Math.cos(leanA) * h * lean, h * (0.6 + r() * 0.06), z + Math.sin(leanA) * h * lean);
  P.bark.push(taperedTube(new THREE.CatmullRomCurve3([V(x, -0.2, z), V(x + Math.cos(leanA) * h * lean * 0.2, h * 0.3, z + Math.sin(leanA) * h * lean * 0.2), fork]), 0.3 + h * 0.01, 0.2, 14, 9));
  const R = 2.8 + h * 0.17; // crown radius: ≈4.3–4.5 m for an 9–10 m tree
  const top = h;
  const cc = V(fork.x + Math.cos(leanA) * 0.6, top, fork.z + Math.sin(leanA) * 0.6);
  const tips: THREE.Vector3[] = [];
  const limbs = 4 + Math.floor(r() * 2);
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * Math.PI * 2 + r() * 0.6;
    const end = V(cc.x + Math.cos(a) * R * (0.4 + r() * 0.25), top - 0.9 + r() * 0.4, cc.z + Math.sin(a) * R * (0.4 + r() * 0.25));
    P.bark.push(taperedTube(new THREE.CatmullRomCurve3([fork, fork.clone().lerp(end, 0.5).add(V(0, 0.5, 0)), end]), 0.17, 0.08, 8, 6));
    for (let k = 0; k < 3; k++) {
      const b = a + (r() - 0.5) * 1.6;
      const tip = V(cc.x + Math.cos(b) * R * (0.6 + r() * 0.35), top - 0.35 + r() * 0.5, cc.z + Math.sin(b) * R * (0.6 + r() * 0.35));
      P.bark.push(taperedTube(new THREE.CatmullRomCurve3([end, end.clone().lerp(tip, 0.5).add(V(0, 0.3, 0)), tip]), 0.07, 0.03, 5, 5));
      tips.push(tip);
    }
  }
  for (let i = 0; i < 140; i++) {
    let p: THREE.Vector3;
    if (i < tips.length * 3) p = tips[i % tips.length].clone().add(V((r() - 0.5) * 1.5, 0.2 + r() * 0.5, (r() - 0.5) * 1.5));
    else {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * R;
      p = V(cc.x + Math.cos(a) * d, top - 0.25 + (1 - (d / R) ** 2) * (1.3 + r() * 0.5) + (r() - 0.5) * 0.4, cc.z + Math.sin(a) * d);
    }
    const edge = Math.min(1, Math.hypot(p.x - cc.x, p.z - cc.z) / R);
    const s = 1.5 + r() * 1.3;
    const g = card(s, s, FOLIAGE_TILES.pine, 0.5 + 0.5 * Math.min(1, (p.y - (top - 0.5)) / 1.8) * (0.7 + 0.3 * edge), 0.4 + 0.6 * edge);
    g.rotateX(-Math.PI / 2 + (r() < 0.15 ? 1.2 : 0) + (r() - 0.5) * 0.5);
    g.rotateZ(edge * 0.45 * (r() < 0.5 ? 1 : -1));
    g.rotateY(r() * Math.PI * 2);
    g.translate(p.x, p.y, p.z);
    P.leaves.push(g);
  }
}

/** Italian cypress: narrow flame-shaped column of dense dark foliage around a solid core. */
function cypress(P: Parts, x: number, z: number, h: number, r: () => number) {
  const R = 0.75 + h * 0.035; // max radius ≈1.1 m
  const profile = (t: number) => R * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)), 0.8) * (t > 0.55 ? 1 - (t - 0.55) * 1.1 : 1);
  P.bark.push(taperedTube(new THREE.LineCurve3(V(x, -0.1, z), V(x, 1.2, z)), 0.18, 0.15, 2, 8));
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    pts.push(new THREE.Vector2(Math.max(0.02, profile(t) * 0.82), 0.9 + t * (h - 0.9)));
  }
  const core = new THREE.LatheGeometry(pts, 12);
  const cuv = core.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < cuv.count; i++) cuv.setXY(i, cuv.getX(i) * 4, cuv.getY(i) * (h / 1.4));
  core.translate(x, 0, z);
  P.core.push(core);
  for (let i = 0; i < 160; i++) {
    const t = Math.pow(r(), 0.85);
    const y = 0.9 + t * (h - 1.1);
    const a = r() * Math.PI * 2;
    const rad = profile(t) * (0.85 + r() * 0.2);
    const s = 0.9 + r() * 0.7;
    const g = card(s * 0.8, s * 1.3, FOLIAGE_TILES.cypress, 0.65 + 0.35 * t, 0.15 + 0.6 * t);
    g.rotateX((r() - 0.5) * 0.4);
    g.rotateY(-a + Math.PI / 2 + (r() - 0.5) * 0.6); // face outward
    g.translate(x + Math.cos(a) * rad, y, z + Math.sin(a) * rad);
    P.leaves.push(g);
  }
}

// ---------------------------------------------------------------- tree beds

/** Bed radius per kind (pines are big, cypresses narrow); olives stand in pots. */
const BED_R: Record<TreeKind, number> = { pine: 1.75, palm: 1.3, cypress: 1.05, olive: 0 };
const CURB_H = 0.3;
const CURB_W = 0.24;
const SOIL_Y = CURB_H - 0.06;

interface Beds {
  curb: THREE.BufferGeometry[];
  soil: THREE.BufferGeometry[];
  grass: THREE.BufferGeometry[];
}

/**
 * Lathe through profile points (r, y), one band per segment (crisp edges between
 * the faces), with UVs in metres: u around, v along the profile.
 */
function latheMetric(pts: [number, number][], segs: number, tile: number) {
  const parts: THREE.BufferGeometry[] = [];
  let run = 0;
  for (let k = 0; k < pts.length - 1; k++) {
    const [r0, y0] = pts[k];
    const [r1, y1] = pts[k + 1];
    const len = Math.hypot(r1 - r0, y1 - y0);
    const g = new THREE.LatheGeometry([new THREE.Vector2(r0, y0), new THREE.Vector2(r1, y1)], segs);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const circ = Math.PI * (r0 + r1);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * circ) / tile, (run + uv.getY(i) * len) / tile);
    run += len;
    parts.push(g.toNonIndexed());
    g.dispose();
  }
  const out = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  return out;
}

/** Canvas texture: tufts of grass blades (alpha cut-out). */
function grassTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const r = rng(77);
  for (let i = 0; i < 70; i++) {
    const x0 = S * (0.15 + r() * 0.7);
    const lean = (r() - 0.5) * S * 0.5;
    const h = S * (0.45 + r() * 0.55);
    const w = 3 + r() * 5;
    const l = 22 + r() * 22;
    g.fillStyle = r() < 0.15 ? `hsl(48, 35%, ${l + 18}%)` : `hsl(${78 + r() * 30}, ${35 + r() * 25}%, ${l}%)`;
    g.beginPath();
    g.moveTo(x0 - w, S);
    g.quadraticCurveTo(x0 + lean * 0.3, S - h * 0.6, x0 + lean, S - h);
    g.quadraticCurveTo(x0 + lean * 0.3 + w * 0.4, S - h * 0.55, x0 + w, S);
    g.closePath();
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A clump of grass: two crossed cards standing on the soil, tips swaying. */
function grassTuft(x: number, y: number, z: number, size: number, r: () => number) {
  const out: THREE.BufferGeometry[] = [];
  const yaw0 = r() * Math.PI;
  const shade = 0.7 + r() * 0.35;
  for (let k = 0; k < 2; k++) {
    const g = new THREE.PlaneGeometry(size * 1.3, size).translate(0, size / 2, 0);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const n = pos.count;
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(shade), 3));
    g.setAttribute('aSway', new THREE.BufferAttribute(Float32Array.from({ length: n }, (_, i) => (pos.getY(i) > 0.01 ? 0.25 : 0)), 1));
    g.rotateY(yaw0 + k * (Math.PI / 2));
    g.translate(x, y - 0.02, z);
    out.push(g);
  }
  return out;
}

/**
 * Planted bed at the foot of a tree: a low dressed-stone curb ring filled with
 * soil mounded toward the trunk and a few grass tufts, so the trees don't grow
 * out of the paving. Olives get the soil on top of their terracotta pot.
 */
function bed(B: Beds, x: number, z: number, kind: TreeKind, r: () => number) {
  if (kind === 'olive') {
    B.soil.push(new THREE.CircleGeometry(0.59, 20).rotateX(-Math.PI / 2).translate(x, 0.88, z));
    return;
  }
  const R = BED_R[kind];
  const Ri = R - CURB_W;
  B.curb.push(
    latheMetric(
      [
        [R + 0.02, 0],
        [R, CURB_H - 0.035],
        [R - 0.035, CURB_H],
        [Ri + 0.035, CURB_H],
        [Ri, CURB_H - 0.035],
        [Ri, SOIL_Y - 0.05],
      ],
      Math.round(R * 28),
      1.2,
    ).translate(x, 0, z),
  );
  // soil, slightly domed toward the trunk
  B.soil.push(
    new THREE.LatheGeometry(
      [new THREE.Vector2(Ri + 0.01, SOIL_Y - 0.02), new THREE.Vector2(Ri * 0.6, SOIL_Y + 0.04), new THREE.Vector2(Ri * 0.2, SOIL_Y + 0.08), new THREE.Vector2(0, SOIL_Y + 0.09)],
      Math.round(R * 24),
    ).translate(x, 0, z),
  );
  const tufts = Math.round(R * R * 10);
  for (let i = 0; i < tufts; i++) {
    const a = r() * Math.PI * 2;
    const d = 0.45 + r() * (Ri - 0.6);
    const h = SOIL_Y + 0.02 + 0.07 * (1 - (d / Ri) ** 2);
    B.grass.push(...grassTuft(x + Math.cos(a) * d, h, z + Math.sin(a) * d, 0.14 + r() * 0.16, r));
  }
}

/** Canary palm: gently curving ringed trunk, crown of arching fronds plus a few hanging dry ones. */
function palm(P: Parts, x: number, z: number, h: number, r: () => number) {
  const a = r() * Math.PI * 2;
  const bend = 0.4 + r() * 0.5;
  const topP = V(x + Math.cos(a) * bend, h, z + Math.sin(a) * bend);
  P.palmTrunk.push(taperedTube(new THREE.CatmullRomCurve3([V(x, -0.1, z), V(x + Math.cos(a) * bend * 0.15, h * 0.45, z + Math.sin(a) * bend * 0.15), topP]), 0.36, 0.3, 16, 10, 1.0));
  // swollen crown base
  const knob = new THREE.SphereGeometry(0.5, 12, 8);
  knob.scale(1, 0.9, 1);
  knob.translate(topP.x, topP.y + 0.15, topP.z);
  P.palmTrunk.push(knob);
  const fronds = 30;
  for (let i = 0; i < fronds + 6; i++) {
    const dry = i >= fronds;
    const yaw = (i / fronds) * Math.PI * 2 + r() * 0.3;
    const L = (dry ? 2.2 : 3.0) + r() * 0.8;
    const rise = dry ? -1.2 : 0.4 + r() * 0.9; // initial upward angle
    const segs = 10;
    const g = new THREE.PlaneGeometry(1.5, L, 1, segs);
    const pos = g.attributes.position as THREE.BufferAttribute;
    // bend the strip: arc out and droop toward the tip; slight V-fold across the width
    for (let k = 0; k < pos.count; k++) {
      const u = pos.getX(k) / 0.75; // −1…1 across
      const t = (L / 2 - pos.getY(k)) / L; // 0 at base … 1 at tip (atlas: base at the bottom of the tile)
      const along = t * L;
      const ang = rise - t * t * (dry ? 0.6 : 2.3);
      const out = along * Math.cos((rise + ang) / 2);
      const up = along * Math.sin((rise + ang) / 2);
      pos.setXYZ(k, pos.getX(k) * (1 - t * 0.6), up - Math.abs(u) * 0.12 * (1 - t), out);
    }
    g.computeVertexNormals();
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setX(k, (FOLIAGE_TILES.palm + uv.getX(k)) / 4);
    const n = pos.count;
    const shade = dry ? 0.55 : 0.75 + r() * 0.25;
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, j) => (dry ? [0.95, 0.75, 0.45][j % 3] : 1) * shade), 3));
    g.setAttribute('aSway', new THREE.BufferAttribute(new Float32Array(n).fill(dry ? 0.2 : 0.9), 1));
    g.rotateY(yaw);
    g.translate(topP.x, topP.y + 0.3, topP.z);
    P.leaves.push(g);
  }
}

/**
 * Olive: gnarled split trunk and a rounded silvery crown — in a terracotta pot
 * (the square) or growing straight out of the ground (an olive grove).
 */
function olive(P: Parts, x: number, z: number, h: number, r: () => number, potted = true) {
  if (!potted) return fieldOlive(P, x, z, h, r);
  const pot = new THREE.LatheGeometry(
    [V(0, 0, 0), V(0.42, 0, 0), V(0.5, 0.1, 0), V(0.62, 0.75, 0), V(0.7, 0.85, 0), V(0.7, 0.95, 0), V(0.6, 0.95, 0), V(0.58, 0.85, 0), V(0, 0.85, 0)].map((p) => new THREE.Vector2(p.x, p.y)),
    20,
  );
  pot.translate(x, 0, z);
  P.pot.push(pot);
  const fork = V(x + (r() - 0.5) * 0.3, 1.6, z + (r() - 0.5) * 0.3);
  P.bark.push(taperedTube(new THREE.CatmullRomCurve3([V(x, 0.8, z), V(x + (r() - 0.5) * 0.25, 1.2, z + (r() - 0.5) * 0.25), fork]), 0.13, 0.1, 8, 7, 0.6));
  const cc = V(fork.x, h - 0.85, fork.z);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + r();
    const end = V(cc.x + Math.cos(a) * 0.7, cc.y + (r() - 0.3) * 0.4, cc.z + Math.sin(a) * 0.7);
    P.bark.push(taperedTube(new THREE.CatmullRomCurve3([fork, fork.clone().lerp(end, 0.5).add(V(0, 0.2, 0)), end]), 0.06, 0.025, 6, 5, 0.6));
  }
  const R = 1.15;
  for (let i = 0; i < 46; i++) {
    const dir = V(r() - 0.5, (r() - 0.35) * 0.8, r() - 0.5).normalize();
    const p = cc.clone().addScaledVector(dir, R * (0.55 + r() * 0.45));
    const s = 0.9 + r() * 0.5;
    const g = card(s, s, FOLIAGE_TILES.olive, 0.7 + 0.3 * Math.max(0, dir.y), 0.5);
    g.lookAt(dir);
    g.translate(p.x, p.y, p.z);
    P.leaves.push(g);
  }
}

/** Olive in a grove: thick twisted trunk from the ground, wide crown (crown size follows h). */
function fieldOlive(P: Parts, x: number, z: number, h: number, r: () => number) {
  const fork = V(x + (r() - 0.5) * 0.5, h * 0.36, z + (r() - 0.5) * 0.5);
  P.bark.push(taperedTube(new THREE.CatmullRomCurve3([V(x, -0.1, z), V(x + (r() - 0.5) * 0.4, h * 0.18, z + (r() - 0.5) * 0.4), fork]), 0.26, 0.17, 8, 8, 0.6));
  const R = h * 0.36;
  const cc = V(fork.x, h - R * 0.9, fork.z);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + r();
    const end = V(cc.x + Math.cos(a) * R * 0.6, cc.y + (r() - 0.3) * R * 0.4, cc.z + Math.sin(a) * R * 0.6);
    P.bark.push(taperedTube(new THREE.CatmullRomCurve3([fork, fork.clone().lerp(end, 0.5).add(V(0, 0.3, 0)), end]), 0.1, 0.04, 6, 5, 0.6));
  }
  for (let i = 0; i < 70; i++) {
    const dir = V(r() - 0.5, (r() - 0.3) * 0.7, r() - 0.5).normalize();
    const p = cc.clone().addScaledVector(dir, R * (0.5 + r() * 0.5));
    const s = (0.9 + r() * 0.6) * (R / 1.4);
    const g = card(s, s, FOLIAGE_TILES.olive, 0.7 + 0.3 * Math.max(0, dir.y), 0.5);
    g.lookAt(dir);
    g.translate(p.x, p.y, p.z);
    P.leaves.push(g);
  }
}

const BUILDERS: Record<TreeKind, (P: Parts, x: number, z: number, h: number, r: () => number) => void> = { pine, cypress, palm, olive };

/** Wind sway in the vertex shader (world-space phase; weight from the aSway attribute). */
function addSway(m: THREE.Material, uniforms: { uTime: { value: number }; uGust: { value: number } }) {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uGust = uniforms.uGust;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uGust;\nattribute float aSway;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float ph = position.x * 0.35 + position.z * 0.27 + position.y * 0.2;
        transformed.x += aSway * uGust * (0.1 * sin(uTime * 1.3 + ph) + 0.04 * sin(uTime * 3.1 + ph * 2.0));
        transformed.z += aSway * uGust * 0.08 * sin(uTime * 1.1 + ph * 1.3);
        transformed.y += aSway * uGust * 0.035 * sin(uTime * 2.2 + ph);`,
      );
  };
  m.customProgramCacheKey = () => 'tree-sway';
}

/**
 * Trees (default: the square's): stone pines, cypresses, palms and olives (merged per material).
 * `beds={false}`: no curbed beds or pots — the trees grow straight out of the ground (countryside).
 */
export function Trees({ trees = TREES, beds = true }: { trees?: [number, number, TreeKind, number][]; beds?: boolean }) {
  const bark = useTexture(BARK_TEXTURES);
  const soilTex = useTexture(SOIL_TEXTURES);
  const plaster = useTexture(PLASTER_TEXTURES);
  const res = useMemo(() => {
    for (const t of Object.values(bark)) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
    }
    bark.map.colorSpace = THREE.SRGBColorSpace;
    const P: Parts = { bark: [], palmTrunk: [], leaves: [], core: [], pot: [] };
    trees.forEach(([x, z, kind, h], i) => (kind === 'olive' ? olive(P, x, z, h, rng(311 + i * 97), beds) : BUILDERS[kind](P, x, z, h, rng(311 + i * 97))));
    const B: Beds = { curb: [], soil: [], grass: [] };
    if (beds) trees.forEach(([x, z, kind], i) => bed(B, x, z, kind, rng(907 + i * 31)));
    const merge = (list: THREE.BufferGeometry[]) => {
      // nothing of this kind (e.g. no palms, or no beds in the countryside): an empty mesh with the attributes the code below touches
      if (!list.length) {
        const empty = new THREE.BufferGeometry();
        for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) empty.setAttribute(name, new THREE.BufferAttribute(new Float32Array(0), size));
        return empty;
      }
      const g = mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x)));
      list.forEach((x) => x.dispose());
      return g;
    };
    const geos = { bark: merge(P.bark), palmTrunk: merge(P.palmTrunk), leaves: merge(P.leaves), core: merge(P.core), pot: merge(P.pot), curb: merge(B.curb), soil: merge(B.soil), grass: merge(B.grass) };
    // soil: planar UVs in metres (≈1.6 m per tile) so neighbouring beds don't repeat in step
    const suv = geos.soil.attributes.uv as THREE.BufferAttribute;
    const spos = geos.soil.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < suv.count; i++) suv.setXY(i, spos.getX(i) / 1.6, spos.getZ(i) / 1.6);
    // tiling copies of the shared textures (the originals keep their own settings)
    const tiled = (set: Record<string, THREE.Texture>) => {
      const o: Record<string, THREE.Texture> = {};
      for (const [k, t] of Object.entries(set)) {
        const c = t.clone();
        c.wrapS = c.wrapT = THREE.RepeatWrapping;
        c.anisotropy = 8;
        c.colorSpace = k === 'map' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        c.needsUpdate = true;
        o[k] = c;
      }
      return o;
    };
    const soilMaps = tiled(soilTex);
    const stoneMaps = tiled(plaster);
    const grassTex = grassTexture();
    const grass = new THREE.MeshStandardMaterial({ map: grassTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, roughness: 1 });
    const atlas = foliageAtlasTexture();
    const palmTex = palmTrunkTextures();
    const coreTex = cypressCoreTexture();
    const uniforms = { uTime: { value: 0 }, uGust: { value: 1 } };
    const leaves = new THREE.MeshStandardMaterial({ map: atlas, alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, roughness: 0.9 });
    addSway(leaves, uniforms);
    const leavesDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlas, alphaTest: 0.45 });
    addSway(leavesDepth, uniforms);
    addSway(grass, uniforms);
    return {
      geos,
      uniforms,
      tex: [atlas, palmTex.map, palmTex.normalMap, coreTex, grassTex, ...Object.values(soilMaps), ...Object.values(stoneMaps)],
      mats: {
        bark: new THREE.MeshStandardMaterial({ ...bark, roughness: 1 }),
        palmTrunk: new THREE.MeshStandardMaterial({ map: palmTex.map, normalMap: palmTex.normalMap, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.95 }),
        leaves,
        core: new THREE.MeshStandardMaterial({ map: coreTex, roughness: 1 }),
        pot: new THREE.MeshStandardMaterial({ color: '#b5653f', roughness: 0.85 }),
        // dark garden soil; dressed travertine curb
        soil: new THREE.MeshStandardMaterial({ ...soilMaps, color: '#b9a58c', roughness: 1, normalScale: new THREE.Vector2(1.2, 1.2) }),
        curb: new THREE.MeshStandardMaterial({ ...stoneMaps, color: '#e4d8c2', roughness: 0.85 }),
        grass,
      },
      leavesDepth,
    };
  }, [bark, soilTex, plaster, trees, beds]);
  useEffect(
    () => () => {
      Object.values(res.geos).forEach((g) => g.dispose());
      res.tex.forEach((t) => t.dispose());
      Object.values(res.mats).forEach((m) => m.dispose());
      res.leavesDepth.dispose();
    },
    [res],
  );
  useFrame(({ clock }) => {
    res.uniforms.uTime.value = clock.elapsedTime;
    res.uniforms.uGust.value = gust(clock.elapsedTime);
  });
  const { geos, mats } = res;
  return (
    <group name="trees">
      <mesh geometry={geos.bark} material={mats.bark} castShadow receiveShadow />
      <mesh geometry={geos.palmTrunk} material={mats.palmTrunk} castShadow receiveShadow />
      <mesh geometry={geos.core} material={mats.core} castShadow receiveShadow />
      <mesh geometry={geos.pot} material={mats.pot} castShadow receiveShadow />
      <mesh geometry={geos.curb} material={mats.curb} castShadow receiveShadow />
      <mesh geometry={geos.soil} material={mats.soil} receiveShadow />
      <mesh geometry={geos.grass} material={mats.grass} receiveShadow />
      <mesh geometry={geos.leaves} material={mats.leaves} customDepthMaterial={res.leavesDepth} castShadow receiveShadow />
    </group>
  );
}
