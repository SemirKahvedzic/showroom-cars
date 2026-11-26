'use client';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Track } from '@/drive/track';
import {
  asphaltTexture,
  checkerTexture,
  grassTexture,
  kerbRuns,
  kerbTexture,
  ribbon,
  treePositions,
  wall,
  wallTexture,
} from './trackMeshes';

const ROAD_Y = 0.02;
const KERB_Y = 0.035;
const LINE_Y = 0.03;
const WALL_H = 1.0;

/**
 * The test track: grass, asphalt ribbon, kerbs on the corners, barriers on both
 * sides, start/finish line with a gantry, a grandstand and trees. Everything is
 * procedural (canvas textures, generated geometry) — no extra downloads.
 */
export function TrackScene({ track }: { track: Track }) {
  const L = track.layout;
  const hw = track.halfWidth;

  const res = useMemo(() => {
    const asphalt = asphaltTexture();
    const grass = grassTexture();
    grass.repeat.set(220, 220);
    const kerb = kerbTexture();
    const wallTex = wallTexture();
    const checker = checkerTexture();

    const mats = {
      road: new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.88, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      grass: new THREE.MeshStandardMaterial({ map: grass, roughness: 1, metalness: 0 }),
      kerb: new THREE.MeshStandardMaterial({ map: kerb, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      wall: new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.75, side: THREE.DoubleSide }),
      checker: new THREE.MeshStandardMaterial({ map: checker, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
      steel: new THREE.MeshStandardMaterial({ color: '#2a2c30', roughness: 0.45, metalness: 0.8 }),
      banner: new THREE.MeshStandardMaterial({ color: '#111214', roughness: 0.5, emissive: '#e2b77a', emissiveIntensity: 0.12 }),
      concrete: new THREE.MeshStandardMaterial({ color: '#9b978f', roughness: 0.9 }),
      seats: new THREE.MeshStandardMaterial({ color: '#7a1216', roughness: 0.7 }),
      roof: new THREE.MeshStandardMaterial({ color: '#d9d6cf', roughness: 0.5, metalness: 0.2 }),
      trunk: new THREE.MeshStandardMaterial({ color: '#4a3526', roughness: 1 }),
      leaves: new THREE.MeshStandardMaterial({ color: '#2f4a22', roughness: 0.95 }),
    };

    const geos = {
      road: ribbon(track, 0, track.n, -hw, hw, ROAD_Y, 14),
      kerbs: kerbRuns(track).flatMap(([s, c]) => [
        ribbon(track, s, c, hw, hw + L.kerbWidth, KERB_Y, 2.4),
        ribbon(track, s, c, -hw - L.kerbWidth, -hw, KERB_Y, 2.4),
      ]),
      wallL: wall(track, L.wallOffset, WALL_H, 8),
      wallR: wall(track, -L.wallOffset, WALL_H, 8),
      start: ribbon(track, 0, 2, -hw, hw, LINE_Y, 2),
    };
    return { mats, geos, textures: [asphalt, grass, kerb, wallTex, checker] };
  }, [track, hw, L.kerbWidth, L.wallOffset]);

  useEffect(
    () => () => {
      Object.values(res.mats).forEach((m) => m.dispose());
      res.textures.forEach((t) => t.dispose());
      const g = res.geos;
      [g.road, g.wallL, g.wallR, g.start, ...g.kerbs].forEach((x) => x.dispose());
    },
    [res],
  );

  // start/finish frame: sample 0, driving direction +tangent, left normal
  const startFrame = useMemo(() => {
    const yaw = track.heading(0);
    return { x: track.px[0], z: track.pz[0], yaw };
  }, [track]);

  const { mats, geos } = res;
  const gantrySpan = L.wallOffset * 2 - 2;

  return (
    <group>
      {/* ground */}
      <mesh rotation-x={-Math.PI / 2} receiveShadow material={mats.grass}>
        <planeGeometry args={[2400, 2400]} />
      </mesh>
      <mesh geometry={geos.road} material={mats.road} receiveShadow />
      {geos.kerbs.map((g, i) => (
        <mesh key={i} geometry={g} material={mats.kerb} receiveShadow />
      ))}
      <mesh geometry={geos.start} material={mats.checker} receiveShadow />
      <mesh geometry={geos.wallL} material={mats.wall} castShadow receiveShadow />
      <mesh geometry={geos.wallR} material={mats.wall} castShadow receiveShadow />

      {/* start gantry over the line */}
      <group position={[startFrame.x, 0, startFrame.z]} rotation-y={startFrame.yaw}>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[(side * gantrySpan) / 2, 3.5, 0]} material={mats.steel} castShadow>
            <boxGeometry args={[0.6, 7, 0.6]} />
          </mesh>
        ))}
        <mesh position={[0, 6.6, 0]} material={mats.banner} castShadow>
          <boxGeometry args={[gantrySpan + 0.6, 1.4, 0.5]} />
        </mesh>
        <StartLights />
      </group>

      <Grandstand track={track} mats={mats} />
      <Trees track={track} trunk={mats.trunk} leaves={mats.leaves} />
    </group>
  );
}

/** Five red lamps on the gantry — purely decorative. */
function StartLights() {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#200', emissive: '#ff2a12', emissiveIntensity: 2.2, toneMapped: false }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  return (
    <group position={[0, 6.6, -0.27]}>
      {[-2, -1, 0, 1, 2].map((i) => (
        <mesh key={i} position={[i * 1.1, 0, 0]} rotation-x={Math.PI / 2} material={mat}>
          <cylinderGeometry args={[0.3, 0.3, 0.06, 20]} />
        </mesh>
      ))}
    </group>
  );
}

type Mats = Record<'concrete' | 'seats' | 'roof' | 'steel', THREE.Material>;

/** Grandstand along the main straight, outside the left barrier. */
function Grandstand({ track, mats }: { track: Track; mats: Mats }) {
  // centred on the straight ~70 m after the start line
  const i = track.wrap(Math.round(70 / track.step));
  const nx = track.tz[i];
  const nz = -track.tx[i];
  const off = track.layout.wallOffset + 7;
  const x = track.px[i] + nx * off;
  const z = track.pz[i] + nz * off;
  const yaw = track.heading(i);
  const length = 90;
  const rows = 8;
  return (
    // local frame: +Z along the straight, +X away from the track
    <group position={[x, 0, z]} rotation-y={yaw}>
      {Array.from({ length: rows }, (_, r) => (
        <mesh key={r} position={[r * 1.1, 0.4 + r * 0.55, 0]} material={r % 2 ? mats.seats : mats.concrete} castShadow receiveShadow>
          <boxGeometry args={[1.1, 0.8 + r * 1.1, length]} />
        </mesh>
      ))}
      {/* roof on columns */}
      <mesh position={[rows * 0.55 - 0.5, 8.6, 0]} rotation-z={-0.08} material={mats.roof} castShadow>
        <boxGeometry args={[rows * 1.1 + 3, 0.25, length + 4]} />
      </mesh>
      {[-1, -0.5, 0, 0.5, 1].map((t) => (
        <mesh key={t} position={[rows * 1.1, 4.3, (t * length) / 2]} material={mats.steel} castShadow>
          <boxGeometry args={[0.35, 8.6, 0.35]} />
        </mesh>
      ))}
    </group>
  );
}

function Trees({ track, trunk, leaves }: { track: Track; trunk: THREE.Material; leaves: THREE.Material }) {
  const trees = useMemo(() => treePositions(track, 320, track.layout.wallOffset + 10, 420), [track]);
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const leafRef = useRef<THREE.InstancedMesh>(null);
  const leafRef2 = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    trees.forEach((t, k) => {
      q.setFromAxisAngle(up, t.r);
      const s = new THREE.Vector3(t.s, t.s, t.s);
      m.compose(new THREE.Vector3(t.x, 1.5 * t.s, t.z), q, s);
      trunkRef.current!.setMatrixAt(k, m);
      m.compose(new THREE.Vector3(t.x, 5.2 * t.s, t.z), q, s);
      leafRef.current!.setMatrixAt(k, m);
      m.compose(new THREE.Vector3(t.x, 7.6 * t.s, t.z), q, new THREE.Vector3(t.s * 0.72, t.s * 0.8, t.s * 0.72));
      leafRef2.current!.setMatrixAt(k, m);
    });
    for (const r of [trunkRef, leafRef, leafRef2]) {
      r.current!.instanceMatrix.needsUpdate = true;
      r.current!.computeBoundingSphere();
    }
  }, [trees]);

  return (
    <group>
      <instancedMesh ref={trunkRef} args={[undefined, undefined, trees.length]} material={trunk} castShadow>
        <cylinderGeometry args={[0.22, 0.32, 3, 6]} />
      </instancedMesh>
      <instancedMesh ref={leafRef} args={[undefined, undefined, trees.length]} material={leaves} castShadow>
        <coneGeometry args={[2.6, 5.5, 8]} />
      </instancedMesh>
      <instancedMesh ref={leafRef2} args={[undefined, undefined, trees.length]} material={leaves} castShadow>
        <coneGeometry args={[2.6, 4.5, 8]} />
      </instancedMesh>
    </group>
  );
}
