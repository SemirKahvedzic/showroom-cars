'use client';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { EDGE_Z, SITE } from '@/config/villa';
import { isTouchDevice } from '@/config/device';
import { rng } from '../piazza/textures';

/**
 * The coast around the villa: the house stands on a cliff in a wide bay — open
 * sea straight ahead (+Z), headlands curving out to the left and right, green
 * Mediterranean hills rising behind. A heightfield (cliffs where land meets the
 * sea, rolling hills inland, flat around the site so it never pokes through the
 * terrace) shaded by slope: grass and scrub on gentle ground, bare rock on the
 * steep cliffs, with surf breaking along the foot of the cliffs. Just the land —
 * the haze fades the distance.
 */

const SEA_FLOOR = -60;
/** Sea level (the villa's sea plane). */
export const SEA_LEVEL = -38;
/** The surf band: width (m) out from the foot of the cliffs. */
const SURF_W = 16;

/**
 * Surf where the sea meets the cliffs: swells roll in as bands of white water,
 * break against the rock in irregular bursts (stronger every few waves), churn
 * at the foot of the cliff and drain back; it fades out to sea.
 * uv.x = metres along the shore, uv.y = 0 at the rock … 1 out at sea.
 */
const SURF_VERT = /* glsl */ `
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const SURF_FRAG = /* glsl */ `
uniform float uTime;
uniform float uWidth;
varying vec2 vUv;
#include <fog_pars_fragment>
float sHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float sNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(sHash(i), sHash(i + vec2(1.0, 0.0)), u.x), mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float sFbm(vec2 p) { float s = 0.0, a = 0.5; for (int k = 0; k < 4; k++) { s += a * sNoise(p); p *= 2.07; a *= 0.5; } return s / 0.9375; }
void main() {
  float along = vUv.x, out_ = vUv.y * uWidth; // metres from the rock
  // the swell: a wave every ~7 s, every third one bigger; arrival shifts along the shore
  float shift = sFbm(vec2(along * 0.012, 3.1)) * 9.0;
  float cyc = (uTime + shift) / 7.0;
  float k = floor(cyc);
  float ph = fract(cyc);
  float big = mod(k, 3.0) == 0.0 ? 1.0 : 0.6 + 0.3 * sHash(vec2(k, floor(along / 40.0)));
  // incoming white-water band, travelling from 14 m out to the rock
  float front = mix(13.0, 0.0, ph);
  float band = smoothstep(2.6, 0.0, abs(out_ - front)) * (1.0 - smoothstep(0.75, 1.0, ph));
  // impact burst at the rock, then foam draining back out
  float hit = smoothstep(0.62, 0.8, ph) * (1.0 - smoothstep(0.85, 1.0, ph));
  float wash = exp(-out_ / (2.2 + 3.5 * big)) * (0.45 + 0.55 * max(hit * 1.6, 1.0 - ph * 0.7));
  float n = sFbm(vec2(along * 0.18, out_ * 0.35 - uTime * 0.25));
  float lace = smoothstep(0.42, 0.72, sFbm(vec2(along * 0.45 + uTime * 0.05, out_ * 0.9 + uTime * 0.12)));
  float foam = (band * big * (0.55 + 0.45 * n) + wash * (0.35 + 0.65 * n)) * (0.6 + 0.4 * lace);
  // lingering streaks of old foam further out
  foam += 0.18 * lace * smoothstep(0.55, 0.85, n) * (1.0 - smoothstep(4.0, uWidth, out_));
  foam *= 1.0 - smoothstep(0.55, 1.0, vUv.y);
  vec3 col = mix(vec3(0.78, 0.86, 0.88), vec3(1.0), smoothstep(0.3, 0.9, foam));
  gl_FragColor = vec4(col, clamp(foam, 0.0, 0.95));
  #include <fog_fragment>
}`;

/** Smooth value noise (seeded) and fbm for the terrain. */
function makeNoise(seed: number) {
  const r = rng(seed);
  const P = 256;
  const v = Array.from({ length: P * P }, () => r());
  const at = (i: number, j: number) => v[(((j % P) + P) % P) * P + (((i % P) + P) % P)];
  const noise = (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const u = fx * fx * (3 - 2 * fx), w = fy * fy * (3 - 2 * fy);
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - w) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * w;
  };
  return (x: number, y: number, oct = 4) => {
    let s = 0, a = 0.5, f = 1;
    for (let k = 0; k < oct; k++) {
      s += a * noise(x * f, y * f);
      f *= 2.03;
      a *= 0.5;
    }
    return s / (1 - Math.pow(0.5, oct));
  };
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

const coastNoise = makeNoise(13);
const faceNoise = makeNoise(41);
/** 0 in front of the villa (a clean, straight cliff under the terrace) … 1 along the rest of the coast. */
const awayFromVilla = (x: number) => smooth(35, 110, Math.abs(x));

/**
 * The top edge of the cliffs: z at x. The bay opens toward +Z, headlands to the
 * sides, with coves and points along the way; in front of the villa it is
 * exactly the front edge of the terrace.
 */
export const edgeZ = (x: number) =>
  EDGE_Z + 0.12 + 0.0011 * x * x + awayFromVilla(x) * ((coastNoise(x / 170, 0.37, 4) - 0.5) * 90 + (coastNoise(x / 38, 5.1, 3) - 0.5) * 22);

/** Height of the cliff top at x: level with the terrace near the villa, rising and falling elsewhere. */
const cliffTop = (x: number) => awayFromVilla(x) * (coastNoise(x / 90, 2.2, 3) - 0.25) * 18 - 0.25;

/** Seaward unit normal of the cliff line at x. */
function edgeNormal(x: number): [number, number] {
  const dz = edgeZ(x + 0.5) - edgeZ(x - 0.5);
  const l = Math.hypot(dz, 1);
  return [-dz / l, 1 / l];
}

/**
 * How far (m) the cliff face stands out from the edge line at (x, y): buttresses
 * and gullies, overhanging strata, fine broken rock, a wave-cut notch at the
 * waterline and, where the coast is gentler, a leaning slope with a debris foot.
 * Near the villa the top few metres stay plumb under the terrace.
 */
function faceOffset(x: number, y: number) {
  const top = cliffTop(x);
  const depth = top - y;
  const away = awayFromVilla(x);
  const mask = smooth(0, 5, depth) * (away + (1 - away) * smooth(2, 8, depth));
  const s = (y + (faceNoise(x / 70, 3.3, 2) - 0.5) * 6) / 3.6;
  const f = s - Math.floor(s);
  const strata = smooth(0, 0.25, f) * (1 - smooth(0.7, 1, f));
  const big = (faceNoise(x / 24, y / 30, 3) - 0.5) * 12;
  const fine = (faceNoise(x / 5, y / 4.5 + 40, 3) - 0.5) * 2.2;
  const sloping = away * Math.pow(coastNoise(x / 120, 9.3, 3), 1.6);
  const notch = -1.3 * Math.exp(-((y - SEA_LEVEL - 1.2) ** 2) / 2.5);
  const foot = away * 3.5 * smooth(9, 0, y - SEA_LEVEL);
  const D = mask * (1.2 + big + strata * 1.5 + fine + notch + foot) + sloping * Math.max(0, depth) * 0.9;
  return Math.max(-3, D);
}

/** Terrain height (m) at (x, z): the land behind the cliffs (the cliff faces themselves are a separate mesh). */
export function makeHeight(seed = 77) {
  const fbm = makeNoise(seed);
  return (x: number, z: number) => {
    const a = edgeZ(x) - z; // metres inland of the cliff edge
    if (a < 4) return SEA_FLOOR;
    // distance from the villa's site (flat there, hills start some way off)
    const dx = Math.max(SITE.minX - 2 - x, 0, x - (SITE.maxX + 2));
    const dz = Math.max(SITE.minZ - 2 - z, 0, z - (SITE.maxZ + 2));
    const site = Math.hypot(dx, dz);
    const flat = 1 - smooth(6, 60, site);
    // the land drops away behind the cliff face (hidden by it and by its top)
    const top = cliffTop(x) + 0.1;
    const land = SEA_FLOOR + (top - SEA_FLOOR) * smooth(5, 10, a);
    // rolling hills inland, rising toward the back
    const inland = Math.max(0, a - 25);
    const ridge = 0.16 * Math.min(inland, 700) * (0.55 + 0.45 * fbm(x / 260, z / 260, 3));
    const rolls = 38 * fbm(x / 140 + 11, z / 140 - 7, 5) * smooth(10, 120, inland) + 5 * fbm(x / 28, z / 28, 3) * smooth(12, 40, a);
    let h = land + (ridge + rolls) * (1 - flat);
    // around the site: a gentle shoulder just below the terrace level
    if (site < 6) h = Math.min(h, -0.2);
    return h;
  };
}

/** x positions of the coast inside the terrain grid (the edge curves out to sea toward the headlands). */
function coastXs(step: number, zMax: number) {
  const right: number[] = [];
  for (let x = step; edgeZ(x) < zMax && x < 900; x += step) right.push(x);
  const left: number[] = [];
  for (let x = -step; edgeZ(x) < zMax && x > -900; x -= step) left.push(x);
  return [...left.reverse(), 0, ...right];
}

/**
 * The cliff faces: a curtain hung from the cliff edge down below the sea, each
 * vertex pushed out by faceOffset, with a short cap folding back inland over the
 * top so the edge reads as solid rock.
 */
function cliffGeometry(xs: number[], ROWS: number) {
  const bottom = SEA_LEVEL - 6;
  const verts: number[] = [], uvs: number[] = [], idx: number[] = [];
  const perCol = ROWS + 2;
  xs.forEach((x, i) => {
    const [nx, nz] = edgeNormal(x);
    const ez = edgeZ(x);
    const top = cliffTop(x);
    // the cap: 17 m and 5 m inland, just under the land (covers where the land drops behind the face)
    for (const [a, dy] of [[17, 0.4], [5, 0.05]]) {
      verts.push(x - nx * a, top - dy, ez - nz * a);
      uvs.push(x / 26, (ez - a) / 26);
    }
    for (let j = 0; j < ROWS; j++) {
      const y = top + ((bottom - top) * j) / (ROWS - 1);
      const D = faceOffset(x, y);
      verts.push(x + nx * D, y, ez + nz * D);
      uvs.push(x / 26, y / 26);
    }
    if (i > 0) {
      for (let j = 0; j < perCol - 1; j++) {
        const a = (i - 1) * perCol + j, b = i * perCol + j;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // the cap is level ground: shade it like the land around it (not like the face it folds into)
  const nor = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < xs.length; i++) for (let j = 0; j < 2; j++) nor.setXYZ(i * perCol + j, 0, 1, 0);
  g.computeBoundingSphere();
  return g;
}

/** Grass/scrub on gentle ground, rock on steep slopes (world-space UVs, blended by the normal). */
function terrainMaterial(grass: Record<string, THREE.Texture>, rock: Record<string, THREE.Texture>) {
  const m = new THREE.MeshStandardMaterial({ map: grass.map, normalMap: grass.normalMap, roughness: 1, color: '#dcd4c2' });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uRock = { value: rock.map };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTPos;\nvarying vec3 vTNor;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvTNor = normalize(mat3(modelMatrix) * normal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uRock;\nvarying vec3 vTPos;\nvarying vec3 vTNor;')
      .replace(
        '#include <map_fragment>',
        `vec2 gUv = vTPos.xz / 26.0;
        vec3 grassC = texture2D(map, gUv).rgb * 0.6 + texture2D(map, gUv * 0.23 + 0.31).rgb * 0.4;
        // rock: triplanar (no stretching on the cliff faces), with a large-scale variation
        vec3 tw = pow(abs(vTNor), vec3(4.0)); tw /= (tw.x + tw.y + tw.z);
        vec3 rockC = texture2D(uRock, vTPos.zy / 9.0).rgb * tw.x + texture2D(uRock, vTPos.xz / 9.0).rgb * tw.y + texture2D(uRock, vTPos.xy / 9.0).rgb * tw.z;
        vec3 rockM = texture2D(uRock, vTPos.xz / 61.0 + vTPos.y / 47.0).rgb;
        // pale weathered limestone rather than the texture's orange
        rockC = mix(vec3(dot(rockC, vec3(0.3, 0.55, 0.15))), rockC, 0.35) * vec3(0.98, 0.93, 0.85);
        rockC *= 0.62 + 0.55 * rockM.g;
        float steep = smoothstep(0.82, 0.6, vTNor.y);
        vec3 ground = mix(grassC, rockC, steep);
        // streaks of runoff down the faces
        ground *= mix(1.0, 0.78 + 0.22 * texture2D(uRock, vec2(vTPos.x / 37.0 + vTPos.z / 37.0, vTPos.y / 160.0)).g, steep);
        // wet, darker rock just above the sea
        float wet = 1.0 - smoothstep(${SEA_LEVEL.toFixed(1)} + 0.4, ${SEA_LEVEL.toFixed(1)} + 3.5, vTPos.y);
        ground = mix(ground, ground * vec3(0.38, 0.42, 0.4), wet);
        diffuseColor.rgb *= ground;`,
      );
  };
  m.customProgramCacheKey = () => 'villa-terrain';
  return m;
}

export function Coast() {
  const grassT = useTexture({ map: '/textures/rocky_terrain_02/diff.jpg', normalMap: '/textures/rocky_terrain_02/nor.jpg' });
  const rockT = useTexture({ map: '/textures/marble_cliff_01/diff.jpg' });

  const res = useMemo(() => {
    const height = makeHeight();
    // terrain grid: 1800 m wide, from the far hills (z −900) to beyond the headlands (z +350)
    const W = 1800, z0 = -900, z1 = 350;
    // the cliff faces are their own mesh, so the land can be coarse (≈7 m cells; ≈10 m on phones / tablets)
    const touch = isTouchDevice();
    const geo = new THREE.PlaneGeometry(W, z1 - z0, touch ? 180 : 250, touch ? 125 : 175).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i) + (z0 + z1) / 2;
      pos.setXYZ(i, x, height(x, z), z);
    }
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    const tiled = (set: Record<string, THREE.Texture>) => {
      const o: Record<string, THREE.Texture> = {};
      for (const [k, t] of Object.entries(set)) {
        const c = t.clone();
        c.wrapS = c.wrapT = THREE.RepeatWrapping;
        c.anisotropy = touch ? 4 : 8;
        c.colorSpace = k === 'map' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        c.needsUpdate = true;
        o[k] = c;
      }
      return o;
    };
    const grass = tiled(grassT);
    const rock = tiled(rockT);
    const terrain = terrainMaterial(grass, rock);

    const xs = coastXs(touch ? 2.6 : 1.7, z1 - 12);
    const cliffGeo = cliffGeometry(xs, touch ? 30 : 44);

    // the foot of the cliffs at the waterline
    const foot = (x: number): [number, number] => {
      const [nx, nz] = edgeNormal(x);
      const D = faceOffset(x, SEA_LEVEL);
      return [x + nx * D, edgeZ(x) + nz * D];
    };

    // surf ribbon along the foot of the cliffs
    const sx = xs.filter((_, i) => i % 2 === 0);
    const verts: number[] = [], uvs: number[] = [], idx: number[] = [];
    let run = 0;
    let px = 0, pz = 0;
    sx.forEach((x, i) => {
      const [fx, fz] = foot(x);
      if (i > 0) run += Math.hypot(fx - px, fz - pz);
      px = fx;
      pz = fz;
      const [nx, nz] = edgeNormal(x);
      for (const t of [0, 1]) {
        verts.push(fx + nx * (SURF_W * t - 0.8), SEA_LEVEL + 0.06, fz + nz * (SURF_W * t - 0.8));
        uvs.push(run, t);
      }
      if (i > 0) {
        const a = (i - 1) * 2, b = i * 2;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    });
    const surfGeo = new THREE.BufferGeometry();
    surfGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    surfGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    surfGeo.setIndex(idx);
    surfGeo.computeBoundingSphere();
    const surf = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uWidth: { value: SURF_W } }]),
      vertexShader: SURF_VERT,
      fragmentShader: SURF_FRAG,
      transparent: true,
      depthWrite: false,
      fog: true,
      side: THREE.DoubleSide,
    });

    // fallen boulders at the foot of the cliffs, half in the water (none under the villa's terrace)
    const rockGeo = (() => {
      const g = new THREE.IcosahedronGeometry(1, 2);
      const p = g.attributes.position as THREE.BufferAttribute;
      const n = makeNoise(5);
      for (let i = 0; i < p.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(p, i);
        const k = 0.72 + 0.55 * n(v.x * 1.3 + 4, v.y * 1.3 + v.z * 0.9, 3);
        p.setXYZ(i, v.x * k, v.y * k * 0.7, v.z * k);
      }
      const flat = g.toNonIndexed();
      g.dispose();
      flat.computeVertexNormals();
      return flat;
    })();
    const rand = makeNoise(31);
    const boulders: THREE.Matrix4[] = [];
    {
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      for (const x of xs) {
        if (Math.abs(x) < 30) continue;
        const r = rand(x * 0.37, 1.7, 1);
        // rock falls come in groups
        if (r < 0.5 || rand(x / 40, 6.1, 2) < 0.45) continue;
        const [fx, fz] = foot(x);
        const [nx, nz] = edgeNormal(x);
        const out = 0.5 + rand(x * 0.21, 8.3, 1) * 5;
        const s = 0.6 + Math.pow(rand(x * 0.53, 3.9, 1), 2) * 4 * (0.5 + awayFromVilla(x));
        e.set(rand(x, 2, 1) * 6, rand(x, 5, 1) * 6, rand(x, 9, 1) * 6);
        q.setFromEuler(e);
        m.compose(new THREE.Vector3(fx + nx * out, SEA_LEVEL - s * 0.3, fz + nz * out), q, new THREE.Vector3(s, s, s * (0.8 + r * 0.5)));
        boulders.push(m.clone());
      }
    }
    const boulderMat = new THREE.MeshStandardMaterial({ map: rock.map, color: '#6f6a62', roughness: 0.95, flatShading: true });

    return { geo, cliffGeo, surfGeo, surf, rockGeo, boulders, mats: { terrain, boulderMat }, textures: [...Object.values(grass), ...Object.values(rock)] };
  }, [grassT, rockT]);

  useEffect(
    () => () => {
      res.geo.dispose();
      res.cliffGeo.dispose();
      res.surfGeo.dispose();
      res.rockGeo.dispose();
      res.surf.dispose();
      Object.values(res.mats).forEach((m) => m.dispose());
      res.textures.forEach((t) => t.dispose());
    },
    [res],
  );

  useFrame(({ clock }) => {
    res.surf.uniforms.uTime.value = clock.elapsedTime;
  });

  return (
    <group name="coast">
      <mesh geometry={res.geo} material={res.mats.terrain} receiveShadow />
      <mesh geometry={res.cliffGeo} material={res.mats.terrain} receiveShadow />
      {/* breaking waves along the foot of the cliffs */}
      <mesh geometry={res.surfGeo} material={res.surf} renderOrder={2} />
      <Boulders geo={res.rockGeo} mat={res.mats.boulderMat} matrices={res.boulders} />
    </group>
  );
}

function Boulders({ geo, mat, matrices }: { geo: THREE.BufferGeometry; mat: THREE.Material; matrices: THREE.Matrix4[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const im = ref.current;
    if (!im) return;
    matrices.forEach((m, i) => im.setMatrixAt(i, m));
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
  }, [matrices]);
  return <instancedMesh ref={ref} args={[geo, mat, matrices.length]} castShadow receiveShadow />;
}
