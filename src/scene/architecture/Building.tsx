'use client';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BOUNDS, LAYOUT, ROOM } from '@/config/showroom';
import { useMaterials } from '../materials/MaterialsProvider';
import { createArtworkTexture } from '../materials/proceduralTextures';
import { WBox } from '../utils/WBox';
import { GlassFacade } from './GlassFacade';
import { GlassPane } from './GlassPane';
import { Ceiling } from './Ceiling';
import { Floor } from './Floor';

const H = ROOM.height;

export function Building({ reflectionResolution = 512, exterior = true }: { reflectionResolution?: number; exterior?: boolean }) {
  return (
    <group name="building">
      <Floor reflectionResolution={reflectionResolution} />
      <Ceiling />
      {/* Back facade (landscape view) */}
      <GlassFacade axis="x" fixed={BOUNDS.minZ} from={BOUNDS.minX} to={BOUNDS.maxX} height={H} spacing={2.45} transoms={[4.9]} />
      {/* Left facade with entrance */}
      <GlassFacade
        axis="z"
        fixed={BOUNDS.minX}
        from={BOUNDS.minZ}
        to={BOUNDS.maxZ}
        height={H}
        spacing={2.5}
        transoms={[4.9]}
        openings={[{ from: LAYOUT.entrance.z - LAYOUT.entrance.width / 2, to: LAYOUT.entrance.z + LAYOUT.entrance.width / 2, height: LAYOUT.entrance.height }]}
      />
      <Entrance exterior={exterior} />
      <FrontWall />
      <FeatureWall />
      <MeetingRoom />
      <Columns />
    </group>
  );
}

function Columns() {
  const m = useMaterials();
  const s = LAYOUT.columnSize;
  return (
    <group>
      {LAYOUT.columns.map(([x, z], i) => (
        <WBox key={i} size={[s, H, s]} material={m.metalBlack} position={[x, H / 2, z]} />
      ))}
    </group>
  );
}

/** Double glass door, entrance mat and exterior canopy on the left facade. */
function Entrance({ exterior }: { exterior: boolean }) {
  const m = useMaterials();
  const { z, width, height } = LAYOUT.entrance;
  const x = BOUNDS.minX;
  const leaf = width / 2 - 0.03;
  return (
    <group name="entrance">
      {[-1, 1].map((side) => (
        <group key={side} position={[x, height / 2, z + side * (leaf / 2 + 0.015)]}>
          <GlassPane width={leaf} height={height - 0.05} rotation-y={Math.PI / 2} />
          {/* leaf frame */}
          <mesh material={m.metalBlack} position={[0, 0, side * (leaf / 2 - 0.03)]}>
            <boxGeometry args={[0.06, height - 0.05, 0.06]} />
          </mesh>
          <mesh material={m.metalBlack} position={[0, -(height / 2) + 0.06, 0]}>
            <boxGeometry args={[0.06, 0.1, leaf]} />
          </mesh>
          {/* long vertical pull handles, both sides */}
          {[-1, 1].map((face) => (
            <group key={face} position={[face * 0.09, 0.05, -side * (leaf / 2 - 0.16)]}>
              <mesh material={m.chrome}>
                <cylinderGeometry args={[0.018, 0.018, 1.6, 12]} />
              </mesh>
              {[-0.7, 0.7].map((y) => (
                <mesh key={y} material={m.chrome} position={[-face * 0.04, y, 0]} rotation-z={Math.PI / 2}>
                  <cylinderGeometry args={[0.01, 0.01, 0.08, 8]} />
                </mesh>
              ))}
            </group>
          ))}
        </group>
      ))}
      {/* Entrance mat (inside) */}
      <WBox size={[1.6, 0.012, 2.6]} material={m.mat} position={[x + 1.1, 0.006, z]} castShadow={false} />
      {/* Exterior canopy (outside the glass — hidden when the exterior is off) */}
      {exterior && (
        <>
          <WBox size={[4.2, 0.28, 13]} material={m.metalDark} position={[x - 2.1, 4.8, 2.8]} />
          {[[-4.0, -3.4], [-4.0, 9.0]].map(([dx, dz], i) => (
            <WBox key={i} size={[0.22, 4.8, 0.22]} material={m.metalBlack} position={[x + dx, 2.4, dz]} />
          ))}
          {[-1.5, 2.8, 7.0].map((dz) => (
            <mesh key={dz} material={m.exteriorLamp} position={[x - 2.1, 4.655, dz]} rotation-x={Math.PI / 2}>
              <circleGeometry args={[0.07, 16]} />
            </mesh>
          ))}
        </>
      )}
    </group>
  );
}

const FRONT_SLAT_COUNT = 70;
const FRONT_SLAT_SPAN = [-7, 7] as const;

/** Solid front wall: dark stone with a warm wood slat panel and LED cove. */
function FrontWall() {
  const m = useMaterials();
  const z = BOUNDS.maxZ;
  const slats = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    const step = (FRONT_SLAT_SPAN[1] - FRONT_SLAT_SPAN[0]) / (FRONT_SLAT_COUNT - 1);
    for (let i = 0; i < FRONT_SLAT_COUNT; i++) {
      o.position.set(FRONT_SLAT_SPAN[0] + i * step, H / 2, z - 0.2);
      o.updateMatrix();
      slats.current!.setMatrixAt(i, o.matrix);
    }
    slats.current!.instanceMatrix.needsUpdate = true;
  }, [z]);
  return (
    <group name="front-wall">
      <WBox size={[ROOM.width, H, 0.3]} material={m.wallStone} position={[0, H / 2, z + 0.15]} />
      <WBox size={[14.4, H, 0.06]} material={m.metalDark} position={[0, H / 2, z - 0.05]} />
      <instancedMesh ref={slats} args={[undefined, undefined, FRONT_SLAT_COUNT]} material={m.wood} castShadow receiveShadow>
        <boxGeometry args={[0.07, H, 0.09]} />
      </instancedMesh>
      {/* vertical LED reveals either side of the slat panel */}
      {[-7.3, 7.3].map((x) => (
        <mesh key={x} material={m.led} position={[x, H / 2, z - 0.04]}>
          <boxGeometry args={[0.03, H, 0.02]} />
        </mesh>
      ))}
    </group>
  );
}

/** Right wall: black marble feature wall, wood slats, LED reveals and the brand logo. */
function FeatureWall() {
  const m = useMaterials();
  const x = BOUNDS.maxX;
  const { minZ, maxZ } = LAYOUT.featureWall;
  const len = maxZ - minZ;
  const zc = (minZ + maxZ) / 2;
  const slatBands: [number, number][] = [
    [minZ - 1.1, minZ - 0.12],
    [maxZ + 0.12, BOUNDS.maxZ - 0.3],
  ];
  const slats = useRef<THREE.InstancedMesh>(null);
  const positions = useMemo(() => {
    const p: number[] = [];
    for (const [a, b] of slatBands) for (let s = a; s <= b; s += 0.11) p.push(s);
    return p;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    positions.forEach((zz, i) => {
      o.position.set(x - 0.22, H / 2, zz);
      o.updateMatrix();
      slats.current!.setMatrixAt(i, o.matrix);
    });
    slats.current!.instanceMatrix.needsUpdate = true;
  }, [positions, x]);

  return (
    <group name="feature-wall">
      {/* structural wall */}
      <WBox size={[0.3, H, ROOM.depth]} material={m.wallStone} position={[x + 0.15, H / 2, 0]} />
      {/* wood backing behind slats */}
      <WBox size={[0.04, H, ROOM.depth - (LAYOUT.meetingRoom.maxZ - BOUNDS.minZ)]} material={m.metalDark} position={[x - 0.02, H / 2, (LAYOUT.meetingRoom.maxZ + BOUNDS.maxZ) / 2]} />
      {/* marble panel */}
      <WBox size={[0.14, H, len]} material={m.marble} position={[x - 0.2, H / 2, zc]} />
      <instancedMesh ref={slats} args={[undefined, undefined, positions.length]} material={m.wood} castShadow receiveShadow>
        <boxGeometry args={[0.1, H, 0.06]} />
      </instancedMesh>
      {/* LED reveals at marble edges + top cove */}
      {[minZ - 0.06, maxZ + 0.06].map((z) => (
        <mesh key={z} material={m.led} position={[x - 0.2, H / 2, z]}>
          <boxGeometry args={[0.02, H, 0.025]} />
        </mesh>
      ))}
      <mesh material={m.ledSoft} position={[x - 0.29, H - 0.06, zc]}>
        <boxGeometry args={[0.02, 0.02, len]} />
      </mesh>
      <Logo position={[x - 0.31, 4.0, zc - 1.2]} />
    </group>
  );
}

/** Original abstract "swoosh" logo — not a real brand. */
function Logo({ position }: { position: [number, number, number] }) {
  const m = useMaterials();
  const geometry = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-1.3, -0.05);
    s.bezierCurveTo(-0.9, 0.25, -0.2, 0.42, 0.4, 0.38);
    s.bezierCurveTo(0.85, 0.35, 1.2, 0.22, 1.35, 0.08);
    s.bezierCurveTo(1.1, 0.18, 0.8, 0.24, 0.4, 0.26);
    s.bezierCurveTo(-0.2, 0.28, -0.8, 0.12, -1.3, -0.05);
    const s2 = new THREE.Shape();
    s2.moveTo(-1.1, -0.2);
    s2.bezierCurveTo(-0.5, 0.0, 0.3, 0.05, 1.1, -0.06);
    s2.bezierCurveTo(0.4, -0.0, -0.4, -0.06, -1.1, -0.2);
    const g = new THREE.ExtrudeGeometry([s, s2], { depth: 0.03, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 24 });
    g.center();
    return g;
  }, []);
  return <mesh geometry={geometry} material={m.chrome} position={position} rotation-y={-Math.PI / 2} castShadow />;
}

/** Glass meeting room in the back-right corner. */
function MeetingRoom() {
  const m = useMaterials();
  const { minX, maxX, minZ, maxZ, height } = LAYOUT.meetingRoom;
  const w = maxX - minX;
  const d = maxZ - minZ;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const art = useMemo(() => createArtworkTexture(), []);
  return (
    <group name="meeting-room">
      {/* glass partitions (front + side) */}
      <GlassPane width={w} height={height} material={m.glassInterior} position={[cx, height / 2, maxZ]} />
      <GlassPane width={d} height={height} material={m.glassInterior} position={[minX, height / 2, cz]} rotation-y={Math.PI / 2} />
      {/* frames */}
      {[
        [minX, cz, 0.06, d],
        [cx, maxZ, w, 0.06],
      ].map(([px, pz, sx, sz], i) => (
        <group key={i}>
          <mesh material={m.metalBlack} position={[px, height, pz]}>
            <boxGeometry args={[sx + 0.06, 0.08, sz + 0.06]} />
          </mesh>
          <mesh material={m.metalBlack} position={[px, 0.03, pz]}>
            <boxGeometry args={[sx + 0.06, 0.06, sz + 0.06]} />
          </mesh>
        </group>
      ))}
      {[[minX, maxZ], [minX, cz - 0.3], [cx, maxZ]].map(([px, pz], i) => (
        <mesh key={i} material={m.metalBlack} position={[px, height / 2, pz]}>
          <boxGeometry args={[0.07, height, 0.07]} />
        </mesh>
      ))}
      {/* bulkhead above the glass */}
      <WBox size={[w, H - height, 0.2]} material={m.metalDark} position={[cx, height + (H - height) / 2, maxZ]} />
      <WBox size={[0.2, H - height, d]} material={m.metalDark} position={[minX, height + (H - height) / 2, cz]} />
      {/* room ceiling with warm downlight */}
      <WBox size={[w, 0.06, d]} material={m.wood} position={[cx, height + 0.03, cz]} />
      <mesh material={m.lampBulb} position={[cx, height - 0.005, cz]} rotation-x={Math.PI / 2}>
        <circleGeometry args={[0.12, 20]} />
      </mesh>
      {/* wood back wall */}
      <WBox size={[0.06, height, d]} material={m.wood} position={[maxX - 0.33, height / 2, cz]} />
      {/* artwork */}
      <group position={[maxX - 0.37, 1.75, cz]} rotation-y={-Math.PI / 2}>
        <mesh material={m.metalBlack}>
          <boxGeometry args={[1.5, 1.04, 0.04]} />
        </mesh>
        <mesh position-z={0.022}>
          <planeGeometry args={[1.38, 0.92]} />
          <meshStandardMaterial map={art} roughness={0.4} />
        </mesh>
      </group>
      {/* table + chairs */}
      <mesh material={m.marble} position={[cx - 0.2, 0.74, cz]} castShadow receiveShadow>
        <cylinderGeometry args={[0.75, 0.75, 0.04, 40]} />
      </mesh>
      <mesh material={m.metalBlack} position={[cx - 0.2, 0.37, cz]} castShadow>
        <cylinderGeometry args={[0.06, 0.25, 0.72, 16]} />
      </mesh>
      {[0, 1, 2, 3].map((i) => {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        return (
          <group key={i} position={[cx - 0.2 + Math.cos(a) * 1.05, 0, cz + Math.sin(a) * 1.05]} rotation-y={-a - Math.PI / 2}>
            <WBox size={[0.5, 0.08, 0.5]} material={m.leather} position={[0, 0.47, 0]} />
            <WBox size={[0.5, 0.45, 0.06]} material={m.leather} position={[0, 0.72, -0.24]} />
            <mesh material={m.metalBlack} position={[0, 0.22, 0]}>
              <cylinderGeometry args={[0.025, 0.2, 0.44, 10]} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
