'use client';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BOUNDS } from '@/config/showroom';
import { useMaterials } from '../materials/MaterialsProvider';
import { mulberry32 } from '../utils/geometry';
import { usePreset } from '../lighting/usePreset';

/**
 * Exterior visible through the glass: terrace paving, lawn, hedges, instanced
 * trees and distant hills. Gives real parallax in front of the HDRI backdrop.
 */
export function Exterior() {
  const m = useMaterials();
  const { exterior } = usePreset();
  // Night: the outside gets almost no image-based light and darker albedo, so the
  // landscape reads as dark against the bright showroom.
  useEffect(() => {
    const mats = [m.grass, m.hedge, m.treeCrown, m.paving, m.exteriorTrunk, m.exteriorLamp];
    const base = mats.map((x) => x.color.clone());
    const env = mats.map((x) => ('envMapIntensity' in x ? x.envMapIntensity : 0));
    mats.forEach((x) => {
      x.color.multiplyScalar(exterior.dim);
      if ('envMapIntensity' in x) x.envMapIntensity = exterior.envIntensity;
    });
    return () =>
      mats.forEach((x, i) => {
        x.color.copy(base[i]);
        if ('envMapIntensity' in x) x.envMapIntensity = env[i];
      });
  }, [m, exterior.dim, exterior.envIntensity]);
  return (
    <group name="exterior">
      {/* terrace paving around the building */}
      <mesh rotation-x={-Math.PI / 2} position={[-6, -0.02, 0]} material={m.paving} receiveShadow>
        <planeGeometry args={[60, 44]} />
      </mesh>
      {/* lawn out to the horizon */}
      <mesh rotation-x={-Math.PI / 2} position-y={-0.06} material={m.grass} receiveShadow>
        <circleGeometry args={[260, 48]} />
      </mesh>
      <Hedges />
      <Trees />
      <Bollards />
      <Hills base={exterior.hillBase} top={exterior.hillTop} />
    </group>
  );
}

function Hedges() {
  const m = useMaterials();
  const runs: { p: [number, number, number]; s: [number, number, number] }[] = [
    { p: [-8, 0.55, -21.5], s: [42, 1.1, 1.2] },
    { p: [20, 0.55, -21.5], s: [8, 1.1, 1.2] },
    { p: [-35.5, 0.55, 2], s: [1.2, 1.1, 40] },
    { p: [-14, 0.4, -14.5], s: [6, 0.8, 0.9] },
    { p: [4, 0.4, -14.5], s: [14, 0.8, 0.9] },
  ];
  return (
    <group>
      {runs.map((r, i) => (
        <mesh key={i} position={r.p} material={m.hedge} castShadow receiveShadow>
          <boxGeometry args={r.s} />
        </mesh>
      ))}
    </group>
  );
}

function Trees() {
  const m = useMaterials();
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const crownRef = useRef<THREE.InstancedMesh>(null);
  const crownGeometry = useMemo(() => lumpyCrownGeometry(), []);
  const trees = useMemo(() => {
    const rnd = mulberry32(7);
    const out: { x: number; z: number; h: number; r: number }[] = [];
    const add = (x: number, z: number, h: number, r: number) => {
      // each tree = 3 overlapping crown lobes for a less geometric silhouette
      for (let k = 0; k < 3; k++) {
        const a = rnd() * Math.PI * 2;
        out.push({ x: x + Math.cos(a) * r * 0.45, z: z + Math.sin(a) * r * 0.45, h: h * (0.85 + rnd() * 0.25), r: r * (0.6 + rnd() * 0.25) });
      }
    };
    // a few specimen trees on the lawn beyond the hedges
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI * 0.9 + rnd() * Math.PI * 0.95;
      const d = 42 + rnd() * 16;
      add(Math.cos(a) * d - 4, Math.sin(a) * d, 5.5 + rnd() * 2.5, 1.5 + rnd() * 0.6);
    }
    // tree belts in the distance (behind and left of the building)
    for (let i = 0; i < 70; i++) {
      const a = -Math.PI * 1.0 + rnd() * Math.PI * 1.15;
      const d = 75 + rnd() * 100;
      add(Math.cos(a) * d - 4, Math.sin(a) * d, 9 + rnd() * 7, 3 + rnd() * 2.5);
    }
    return out;
  }, []);

  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    trees.forEach((t, i) => {
      o.position.set(t.x, t.h * 0.25, t.z);
      o.rotation.set(0, 0, 0);
      o.scale.set(1, t.h * 0.5, 1);
      o.updateMatrix();
      trunkRef.current!.setMatrixAt(i, o.matrix);
      o.position.set(t.x, t.h * 0.62, t.z);
      o.rotation.set(0, i * 1.7, 0);
      o.scale.set(t.r, t.h * 0.42, t.r);
      o.updateMatrix();
      crownRef.current!.setMatrixAt(i, o.matrix);
    });
    trunkRef.current!.instanceMatrix.needsUpdate = true;
    crownRef.current!.instanceMatrix.needsUpdate = true;
    trunkRef.current!.computeBoundingSphere();
    crownRef.current!.computeBoundingSphere();
  }, [trees]);

  return (
    <group>
      <instancedMesh ref={trunkRef} args={[undefined, m.exteriorTrunk, trees.length]} castShadow>
        <cylinderGeometry args={[0.12, 0.2, 1, 6]} />
      </instancedMesh>
      <instancedMesh ref={crownRef} args={[crownGeometry, m.treeCrown, trees.length]} castShadow receiveShadow />
    </group>
  );
}

/** Icosphere with low-frequency radial displacement → irregular foliage mass. */
function lumpyCrownGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n =
      0.12 * Math.sin(v.x * 3.1 + v.y * 1.7) * Math.cos(v.z * 2.9 - v.y * 1.3) +
      0.06 * Math.sin(v.x * 7.3 - v.z * 5.1 + v.y * 4.2) +
      0.03 * Math.sin(v.y * 11.0 + v.x * 9.0);
    const flatten = v.y < -0.3 ? 0.75 : 1; // flatter underside
    v.multiplyScalar(1 + n);
    v.y *= flatten;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function Bollards() {
  const m = useMaterials();
  const pts: [number, number][] = [];
  for (let z = -8; z <= 10; z += 4.5) pts.push([BOUNDS.minX - 6.2, z]);
  return (
    <group>
      {pts.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh material={m.metalBlack} position-y={0.4} castShadow>
            <cylinderGeometry args={[0.07, 0.07, 0.8, 12]} />
          </mesh>
          <mesh material={m.exteriorLamp} position-y={0.72}>
            <cylinderGeometry args={[0.072, 0.072, 0.06, 12]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Low-poly silhouette of distant hills with an atmospheric gradient. */
function Hills({ base: baseColor, top: topColor }: { base: string; top: string }) {
  const geometry = useMemo(() => {
    const segs = 220;
    const radius = 300;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const base = new THREE.Color(baseColor);
    const top = new THREE.Color(topColor);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const h =
        10 +
        9 * Math.sin(a * 3 + 1.2) +
        6 * Math.sin(a * 7 + 0.3) +
        3 * Math.sin(a * 17 + 2.1) +
        1.5 * Math.sin(a * 41);
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      pos.push(x, -2, z, x, Math.max(3, h), z);
      col.push(base.r, base.g, base.b, top.r, top.g, top.b);
      if (i < segs) {
        const k = i * 2;
        idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return g;
  }, [baseColor, topColor]);
  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial vertexColors side={THREE.DoubleSide} />
    </mesh>
  );
}
