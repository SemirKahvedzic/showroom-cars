'use client';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BRAND, BUNTING, CAFES, CARPET, FLAGPOLES, SQUARE, WIND } from '@/config/piazza';
import { barrierPanels, PANEL } from './layout';
import { bannerTexture, carpetTexture, flagTexture, rng } from './textures';

/** Breeze strength (≈0.4…1.15) with slow gusts — shared by every cloth element. */
export const gust = (t: number) => WIND.strength * (0.7 + 0.3 * Math.sin((t * Math.PI * 2) / WIND.gustPeriod) + 0.15 * Math.sin(t * 1.7));

export const PAVING_TEXTURES = {
  map: '/textures/cobblestone_pavement/diff.jpg',
  normalMap: '/textures/cobblestone_pavement/nor.jpg',
  roughnessMap: '/textures/cobblestone_pavement/rough.jpg',
};
/** metres covered by one repeat of the paving texture */
const PAVING_TILE = 3.2;

/** Stone paving of the whole square. */
export function Ground() {
  const tex = useTexture(PAVING_TEXTURES);
  const W = SQUARE.maxX - SQUARE.minX + 30;
  const D = SQUARE.maxZ - SQUARE.minZ + 30;
  useMemo(() => {
    for (const t of Object.values(tex)) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(W / PAVING_TILE, D / PAVING_TILE);
      t.anisotropy = 16;
    }
    tex.map.colorSpace = THREE.SRGBColorSpace;
  }, [tex, W, D]);
  return (
    <mesh rotation-x={-Math.PI / 2} receiveShadow name="paving">
      <planeGeometry args={[W, D]} />
      <meshStandardMaterial {...tex} roughness={1} normalScale={new THREE.Vector2(1.2, 1.2)} envMapIntensity={0.7} />
    </mesh>
  );
}

/** waist-high crowd barriers (≈1.1 m), as at real events */
const BANNER_H = 0.82;
const BANNER_BASE = 0.2;
const RAIL_TOP = 1.1;

/** Barrier panels (steel frame + printed banner) around the exhibition area. */
export function Barriers() {
  const panels = useMemo(() => barrierPanels(), []);

  const res = useMemo(() => {
    const kinds = ['blue', 'white', 'red', 'blue', 'white'] as const;
    const tex = { blue: bannerTexture('blue', 1), white: bannerTexture('white', 2), red: bannerTexture('red', 3) };
    const mats = {
      blue: new THREE.MeshStandardMaterial({ map: tex.blue, roughness: 0.8, side: THREE.DoubleSide }),
      white: new THREE.MeshStandardMaterial({ map: tex.white, roughness: 0.8, side: THREE.DoubleSide }),
      red: new THREE.MeshStandardMaterial({ map: tex.red, roughness: 0.8, side: THREE.DoubleSide }),
      // short corner panels: plain brand navy (a logo would be squeezed)
      plain: new THREE.MeshStandardMaterial({ color: BRAND.colors.blue, roughness: 0.8, side: THREE.DoubleSide }),
    };
    const steel = new THREE.MeshStandardMaterial({ color: '#b9bcc0', metalness: 0.9, roughness: 0.35 });
    const banner = new THREE.PlaneGeometry(PANEL - 0.12, BANNER_H);
    banner.translate(0, BANNER_BASE + BANNER_H / 2 + 0.03, 0);
    // frame: two posts + top and bottom rails + feet, merged into one geometry
    const frame = barrierFrame(PANEL);
    // the short panels of the rounded ring corners get a frame built at their real length (not squeezed)
    const cornerLen = panels.find((p) => p.len < 1.2)?.len ?? 0.6;
    const cornerFrame = barrierFrame(cornerLen);
    const byKind = { blue: [] as number[], white: [] as number[], red: [] as number[], plain: [] as number[] };
    let n = 0;
    panels.forEach((p, i) => (p.len < 1.2 ? byKind.plain : byKind[kinds[n++ % kinds.length]]).push(i));
    return { tex, mats, steel, banner, frame, cornerFrame, cornerLen, byKind };
  }, [panels]);
  useEffect(
    () => () => {
      Object.values(res.tex).forEach((t) => t.dispose());
      Object.values(res.mats).forEach((m) => m.dispose());
      res.steel.dispose();
      res.banner.dispose();
      res.frame.dispose();
      res.cornerFrame.dispose();
    },
    [res],
  );

  const frameRef = useRef<THREE.InstancedMesh>(null);
  const cornerFrameRef = useRef<THREE.InstancedMesh>(null);
  const corner = useMemo(() => panels.map((p, i) => (p.len < 1.2 ? i : -1)).filter((i) => i >= 0), [panels]);
  const straight = useMemo(() => panels.map((p, i) => (p.len < 1.2 ? -1 : i)).filter((i) => i >= 0), [panels]);
  const bannerRefs = { blue: useRef<THREE.InstancedMesh>(null), white: useRef<THREE.InstancedMesh>(null), red: useRef<THREE.InstancedMesh>(null), plain: useRef<THREE.InstancedMesh>(null) };
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const sc = new THREE.Vector3(1, 1, 1);
    const at = (i: number) => {
      const p = panels[i];
      return m.compose(new THREE.Vector3(p.x, 0, p.z), q.setFromAxisAngle(up, p.yaw), sc.set(p.len / PANEL, 1, 1));
    };
    straight.forEach((i, j) => frameRef.current!.setMatrixAt(j, at(i)));
    frameRef.current!.instanceMatrix.needsUpdate = true;
    frameRef.current!.computeBoundingSphere();
    // corner frames are already at their length: place them without the x stretch
    corner.forEach((i, j) => {
      const p = panels[i];
      cornerFrameRef.current!.setMatrixAt(j, m.compose(new THREE.Vector3(p.x, 0, p.z), q.setFromAxisAngle(up, p.yaw), sc.set(1, 1, 1)));
    });
    cornerFrameRef.current!.instanceMatrix.needsUpdate = true;
    cornerFrameRef.current!.computeBoundingSphere();
    for (const k of ['blue', 'white', 'red', 'plain'] as const) {
      const mesh = bannerRefs[k].current!;
      res.byKind[k].forEach((i, j) => mesh.setMatrixAt(j, at(i)));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs are stable
  }, [panels, res, corner, straight]);

  return (
    <group name="barriers">
      <instancedMesh ref={frameRef} args={[res.frame, res.steel, straight.length]} castShadow />
      <instancedMesh ref={cornerFrameRef} args={[res.cornerFrame, res.steel, corner.length]} castShadow />
      {(['blue', 'white', 'red', 'plain'] as const).map((k) => (
        <instancedMesh key={k} ref={bannerRefs[k]} args={[res.banner, res.mats[k], res.byKind[k].length]} castShadow receiveShadow />
      ))}
    </group>
  );
}

/**
 * Crowd-barrier frame of length `len`: one bent steel tube — posts rising from
 * the feet, turning through rounded top corners into the top rail — plus a
 * bottom rail welded between the posts, and flat feet.
 */
function barrierFrame(len: number) {
  const TR = 0.024; // tube radius
  const x = len / 2 - 0.04;
  const rc = Math.min(0.14, x * 0.45); // bend radius of the top corners
  const path = new THREE.CurvePath<THREE.Vector3>();
  const V = (px: number, py: number) => new THREE.Vector3(px, py, 0);
  const arc = (cx: number, cy: number, a0: number, a1: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) {
      const a = a0 + ((a1 - a0) * i) / 8;
      pts.push(V(cx + Math.cos(a) * rc, cy + Math.sin(a) * rc));
    }
    return new THREE.CatmullRomCurve3(pts);
  };
  path.add(new THREE.LineCurve3(V(-x, 0.04), V(-x, RAIL_TOP - rc)));
  path.add(arc(-x + rc, RAIL_TOP - rc, Math.PI, Math.PI / 2));
  path.add(new THREE.LineCurve3(V(-x + rc, RAIL_TOP), V(x - rc, RAIL_TOP)));
  path.add(arc(x - rc, RAIL_TOP - rc, Math.PI / 2, 0));
  path.add(new THREE.LineCurve3(V(x, RAIL_TOP - rc), V(x, 0.04)));
  const tube = new THREE.TubeGeometry(path, 80, TR, 8, false);
  const parts: THREE.BufferGeometry[] = [
    tube,
    new THREE.CylinderGeometry(0.018, 0.018, 2 * x, 8).rotateZ(Math.PI / 2).translate(0, BANNER_BASE, 0),
    // weld collars where the bottom rail meets the posts
    new THREE.CylinderGeometry(TR + 0.006, TR + 0.006, 0.05, 8).translate(-x, BANNER_BASE, 0),
    new THREE.CylinderGeometry(TR + 0.006, TR + 0.006, 0.05, 8).translate(x, BANNER_BASE, 0),
    // capped tube ends standing on the feet
    new THREE.CylinderGeometry(TR, TR, 0.03, 8).translate(-x, 0.055, 0),
    new THREE.CylinderGeometry(TR, TR, 0.03, 8).translate(x, 0.055, 0),
    new THREE.BoxGeometry(0.08, 0.04, 0.7).translate(-x, 0.02, 0),
    new THREE.BoxGeometry(0.08, 0.04, 0.7).translate(x, 0.02, 0),
  ];
  return mergeAll(parts);
}

function mergeAll(parts: THREE.BufferGeometry[]) {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  // minimal merge (positions + normals) without pulling in extra utils
  let count = 0;
  for (const g of flat) count += g.attributes.position.count;
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  let o = 0;
  for (const g of flat) {
    pos.set(g.attributes.position.array as Float32Array, o * 3);
    nor.set(g.attributes.normal.array as Float32Array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  parts.forEach((g) => g.dispose());
  flat.forEach((g) => g.dispose());
  return out;
}

/** Strings of little flags across the square. */
export function Bunting() {
  const flags = useMemo(() => {
    const r = rng(12);
    const out: { p: THREE.Vector3; yaw: number; color: THREE.Color; phase: number; along: number }[] = [];
    const lines: THREE.Vector3[][] = [];
    const palette = ['#d4262c', '#f4f2ee', '#1d3364', '#2f8a4a', '#f2b632'].map((c) => new THREE.Color(c));
    for (const [a, b] of BUNTING) {
      const A = new THREE.Vector3(...a);
      const B = new THREE.Vector3(...b);
      const len = A.distanceTo(B);
      const n = Math.floor(len / 0.55);
      const yaw = Math.atan2(B.x - A.x, B.z - A.z) + Math.PI / 2;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p = A.clone().lerp(B, t);
        p.y -= Math.sin(t * Math.PI) * len * 0.035; // sag
        pts.push(p);
        if (i > 0 && i < n) out.push({ p, yaw, color: palette[Math.floor(r() * palette.length)], phase: r() * Math.PI * 2, along: i * 0.55 });
      }
      lines.push(pts);
    }
    return { out, lines };
  }, []);
  const res = useMemo(() => {
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.17, 0, 0, 0.17, 0, 0, 0, -0.38, 0], 3));
    tri.computeVertexNormals();
    const rope = new THREE.BufferGeometry().setFromPoints(flags.lines.flatMap((pts) => pts.slice(1).flatMap((p, i) => [pts[i], p])));
    return {
      tri,
      rope,
      mat: new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 }),
      ropeMat: new THREE.LineBasicMaterial({ color: '#3a3330' }),
    };
  }, [flags]);
  useEffect(() => () => Object.values(res).forEach((x) => x.dispose()), [res]);
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    flags.out.forEach((f, i) => {
      q.setFromEuler(e.set(0, f.yaw, 0));
      m.compose(f.p, q, new THREE.Vector3(1, 1, 1));
      ref.current!.setMatrixAt(i, m);
      ref.current!.setColorAt(i, f.color);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    if (ref.current!.instanceColor) ref.current!.instanceColor.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [flags]);

  // wind: each pennant swings about its string; a travelling wave runs along each string
  const tmp = useMemo(
    () => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), q2: new THREE.Quaternion(), X: new THREE.Vector3(1, 0, 0), Y: new THREE.Vector3(0, 1, 0), one: new THREE.Vector3(1, 1, 1) }),
    [],
  );
  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = clock.elapsedTime;
    const g = gust(t);
    flags.out.forEach((f, i) => {
      const swing = g * (0.42 * Math.sin(t * 2.3 - f.along * 0.35 + f.phase * 0.3) + 0.14 * Math.sin(t * 6.1 + f.phase)) + 0.2 * g;
      const twist = 0.12 * g * Math.sin(t * 3.7 + f.phase);
      tmp.q.setFromAxisAngle(tmp.Y, f.yaw + twist);
      tmp.q2.setFromAxisAngle(tmp.X, swing);
      tmp.q.multiply(tmp.q2);
      mesh.setMatrixAt(i, tmp.m.compose(f.p, tmp.q, tmp.one));
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <group name="bunting">
      <instancedMesh ref={ref} args={[res.tri, res.mat, flags.out.length]} />
      <lineSegments geometry={res.rope} material={res.ropeMat} />
    </group>
  );
}

/** Café umbrellas with tables and chairs outside the barriers (merged per material). */
export function Cafes() {
  const res = useMemo(() => {
    const canopy: THREE.BufferGeometry[] = [];
    const wood: THREE.BufferGeometry[] = [];
    const metal: THREE.BufferGeometry[] = [];
    for (const [x, z] of CAFES) {
      // the umbrella stands beside the table on its own weighted base; the canopy still shades it
      const ux = x, uz = z + 0.95;
      canopy.push(new THREE.ConeGeometry(1.6, 0.55, 8, 1, true).translate(ux, 2.55, uz));
      wood.push(new THREE.CylinderGeometry(0.03, 0.035, 2.75, 8).translate(ux, 1.42, uz));
      wood.push(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 8).translate(ux, 2.3, uz)); // runner under the canopy
      wood.push(new THREE.SphereGeometry(0.045, 8, 6).translate(ux, 2.85, uz)); // finial
      metal.push(new THREE.CylinderGeometry(0.26, 0.3, 0.08, 20).translate(ux, 0.04, uz)); // cast base
      metal.push(new THREE.CylinderGeometry(0.06, 0.08, 0.22, 10).translate(ux, 0.19, uz)); // socket
      metal.push(new THREE.CylinderGeometry(0.45, 0.45, 0.03, 16).translate(x, 0.74, z));
      metal.push(new THREE.CylinderGeometry(0.04, 0.04, 0.74, 6).translate(x, 0.37, z));
      for (const s of [-1, 1]) {
        // chair: seat, backrest and four legs, facing the table
        const cx = x + s * 0.85;
        metal.push(new THREE.BoxGeometry(0.42, 0.04, 0.42).translate(cx, 0.46, z));
        metal.push(new THREE.BoxGeometry(0.04, 0.45, 0.42).translate(cx + s * 0.2, 0.7, z));
        for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) metal.push(new THREE.BoxGeometry(0.03, 0.46, 0.03).translate(cx + lx, 0.23, z + lz));
      }
    }
    const merge = (list: THREE.BufferGeometry[]) => {
      const g = mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x)));
      list.forEach((x) => x.dispose());
      return g;
    };
    return {
      canopyGeo: merge(canopy),
      woodGeo: merge(wood),
      metalGeo: merge(metal),
      canopy: new THREE.MeshStandardMaterial({ color: '#efe6d4', roughness: 0.85, side: THREE.DoubleSide }),
      pole: new THREE.MeshStandardMaterial({ color: '#5b4a3a', roughness: 0.7 }),
      table: new THREE.MeshStandardMaterial({ color: '#2b2b2d', roughness: 0.5, metalness: 0.4 }),
    };
  }, []);
  useEffect(() => () => Object.values(res).forEach((x) => x.dispose()), [res]);
  return (
    <group name="cafes">
      <mesh geometry={res.canopyGeo} material={res.canopy} castShadow />
      <mesh geometry={res.woodGeo} material={res.pole} castShadow />
      <mesh geometry={res.metalGeo} material={res.table} castShadow receiveShadow />
    </group>
  );
}

/** Red carpet under a car (rendered in the car's local frame). */
export function Carpet({ highlight }: { highlight: boolean }) {
  const res = useMemo(() => {
    const t = carpetTexture();
    t.repeat.set(CARPET.length / 1.2, CARPET.width / 1.2);
    return { t, mat: new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, color: '#ffffff' }) };
  }, []);
  useEffect(() => () => [res.t, res.mat].forEach((x) => x.dispose()), [res]);
  useEffect(() => {
    res.mat.emissive.set(highlight ? '#3a0508' : '#000000');
  }, [highlight, res]);
  return (
    <mesh material={res.mat} position-y={CARPET.height / 2} receiveShadow name="carpet">
      <boxGeometry args={[CARPET.width, CARPET.height, CARPET.length]} />
    </mesh>
  );
}

const FLAG_W = 2.6;
const FLAG_H = 1.6;
const POLE_H = 8;

const FLAG_HEAD = /* glsl */ `#include <common>
uniform float uTime;
uniform float uGust;
float flagWave(vec3 p) {
  float k = p.x / ${FLAG_W.toFixed(2)};
  return uGust * k * (0.32 * sin(p.x * 2.6 - uTime * 5.2 + p.y * 0.6) + 0.1 * sin(p.x * 6.0 - uTime * 9.0 + p.y * 2.0));
}`;
const FLAG_NORMAL = /* glsl */ `float e = 0.02;
float dzdx = (flagWave(position + vec3(e, 0.0, 0.0)) - flagWave(position - vec3(e, 0.0, 0.0))) / (2.0 * e);
float dzdy = (flagWave(position + vec3(0.0, e, 0.0)) - flagWave(position - vec3(0.0, e, 0.0))) / (2.0 * e);
vec3 objectNormal = normalize(vec3(-dzdx, -dzdy, 1.0));
#ifdef USE_TANGENT
vec3 objectTangent = vec3(tangent.xyz);
#endif`;
const FLAG_BEGIN = /* glsl */ `vec3 transformed = vec3(position);
transformed.z += flagWave(position);
float kk = position.x / ${FLAG_W.toFixed(2)};
transformed.y -= uGust * 0.06 * kk * kk;`;

/**
 * Cloth flags on poles, waving in the breeze. The wave is computed in the vertex
 * shader (anchored at the pole, growing toward the free edge) with matching
 * normals, so it costs nothing on the CPU.
 */
export function Flags() {
  const res = useMemo(() => {
    const geo = new THREE.PlaneGeometry(FLAG_W, FLAG_H, 28, 10);
    geo.translate(FLAG_W / 2, 0, 0); // x = 0 at the pole
    const uniforms = { uTime: { value: 0 }, uGust: { value: 1 } };
    const make = (map: THREE.Texture) => {
      const m = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.85 });
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = uniforms.uTime;
        shader.uniforms.uGust = uniforms.uGust;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', FLAG_HEAD)
          .replace('#include <beginnormal_vertex>', FLAG_NORMAL)
          .replace('#include <begin_vertex>', FLAG_BEGIN);
      };
      m.customProgramCacheKey = () => 'piazza-flag';
      return m;
    };
    const tex = { brand: flagTexture('brand'), italy: flagTexture('italy') };
    return {
      geo,
      uniforms,
      tex,
      mats: { brand: make(tex.brand), italy: make(tex.italy) },
      pole: new THREE.MeshStandardMaterial({ color: '#d9dadc', metalness: 0.85, roughness: 0.3 }),
    };
  }, []);
  useEffect(
    () => () => {
      res.geo.dispose();
      Object.values(res.tex).forEach((t) => t.dispose());
      Object.values(res.mats).forEach((m) => m.dispose());
      res.pole.dispose();
    },
    [res],
  );
  useFrame(({ clock }) => {
    res.uniforms.uTime.value = clock.elapsedTime;
    res.uniforms.uGust.value = gust(clock.elapsedTime);
  });
  return (
    <group name="flags">
      {FLAGPOLES.map(([x, z, kind], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh material={res.pole} position-y={POLE_H / 2} castShadow>
            <cylinderGeometry args={[0.05, 0.07, POLE_H, 10]} />
          </mesh>
          <mesh material={res.pole} position-y={POLE_H + 0.06}>
            <sphereGeometry args={[0.09, 12, 8]} />
          </mesh>
          {/* flags stream roughly the same way (prevailing breeze) */}
          <mesh geometry={res.geo} material={res.mats[kind]} position={[0.05, POLE_H - FLAG_H / 2 - 0.15, 0]} rotation-y={i % 2 ? 0.25 : -0.2} />
        </group>
      ))}
    </group>
  );
}
