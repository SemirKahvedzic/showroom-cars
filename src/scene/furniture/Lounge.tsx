'use client';
import { useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBox } from '@react-three/drei';
import { LAYOUT } from '@/config/showroom';
import { usePreset } from '../lighting/usePreset';
import { useMaterials } from '../materials/MaterialsProvider';
import { WBox } from '../utils/WBox';

/** Lounge furniture dimensions, also consumed by the collision system. */
export const LOUNGE = {
  rug: { w: 7.0, d: 5.0 },
  sofa: { w: 2.7, d: 0.98, offsetZ: -1.45 },
  armchair: { w: 1.0, d: 0.95, offsets: [[-1.65, 1.55, 0.35], [1.65, 1.55, -0.35]] as [number, number, number][] },
  table: { r: 0.72, offsetZ: 0.1 },
  sideTables: { r: 0.24, offsets: [[-1.72, -1.45], [1.72, -1.45]] as [number, number][] },
};

export function Lounge() {
  const m = useMaterials();
  const { x, z } = LAYOUT.lounge;
  return (
    <group name="lounge" position={[x, 0, z]}>
      <WBox size={[LOUNGE.rug.w, 0.016, LOUNGE.rug.d]} material={m.rug} position={[0, 0.008, 0.05]} castShadow={false} />
      {/* Sofa faces +Z (towards the front of the room) */}
      <Sofa position={[0, 0, LOUNGE.sofa.offsetZ]} />
      {LOUNGE.armchair.offsets.map(([ax, az, rot], i) => (
        <Armchair key={i} position={[ax, 0, az]} rotation-y={Math.PI + rot} />
      ))}
      <CoffeeTable position={[0, 0, LOUNGE.table.offsetZ]} />
      {LOUNGE.sideTables.offsets.map(([sx, sz], i) => (
        <SideTableLamp key={i} position={[sx, 0, sz]} withLight={i === 0 || i === 1} />
      ))}
    </group>
  );
}

function Legs({ w, d, h = 0.12 }: { w: number; d: number; h?: number }) {
  const m = useMaterials();
  return (
    <>
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
        <mesh key={i} material={m.chrome} position={[(sx * w) / 2, h / 2, (sz * d) / 2]}>
          <cylinderGeometry args={[0.015, 0.012, h, 8]} />
        </mesh>
      ))}
    </>
  );
}

function Sofa(props: { position: [number, number, number] }) {
  const m = useMaterials();
  const { w, d } = LOUNGE.sofa;
  const seatW = (w - 0.4) / 3;
  return (
    <group {...props}>
      <Legs w={w - 0.15} d={d - 0.15} />
      {/* base */}
      <RoundedBox args={[w, 0.26, d]} radius={0.04} smoothness={3} material={m.leather} position={[0, 0.25, 0]} castShadow receiveShadow />
      {/* seat cushions */}
      {[-1, 0, 1].map((i) => (
        <RoundedBox key={i} args={[seatW - 0.02, 0.16, d - 0.25]} radius={0.06} smoothness={4} material={m.leather} position={[i * seatW, 0.45, 0.1]} castShadow receiveShadow />
      ))}
      {/* back */}
      <RoundedBox args={[w - 0.02, 0.5, 0.24]} radius={0.06} smoothness={3} material={m.leather} position={[0, 0.58, -d / 2 + 0.12]} castShadow />
      {[-1, 0, 1].map((i) => (
        <RoundedBox key={i} args={[seatW - 0.03, 0.38, 0.16]} radius={0.07} smoothness={4} material={m.leather} position={[i * seatW, 0.7, -d / 2 + 0.3]} rotation-x={-0.12} castShadow />
      ))}
      {/* arms */}
      {[-1, 1].map((s) => (
        <RoundedBox key={s} args={[0.2, 0.36, d]} radius={0.05} smoothness={3} material={m.leather} position={[s * (w / 2 - 0.1), 0.48, 0]} castShadow />
      ))}
      {/* throw pillow */}
      <RoundedBox args={[0.42, 0.4, 0.13]} radius={0.06} smoothness={4} material={m.fabricGray} position={[w / 2 - 0.5, 0.72, -d / 2 + 0.45]} rotation={[-0.2, -0.25, 0.08]} castShadow />
    </group>
  );
}

function Armchair(props: { position: [number, number, number]; 'rotation-y': number }) {
  const m = useMaterials();
  const { w, d } = LOUNGE.armchair;
  return (
    <group position={props.position} rotation-y={props['rotation-y']}>
      <Legs w={w - 0.1} d={d - 0.1} h={0.14} />
      <RoundedBox args={[w, 0.24, d]} radius={0.05} smoothness={3} material={m.leather} position={[0, 0.26, 0]} castShadow receiveShadow />
      <RoundedBox args={[w - 0.36, 0.15, d - 0.25]} radius={0.06} smoothness={4} material={m.leather} position={[0, 0.45, 0.1]} castShadow />
      <RoundedBox args={[w, 0.52, 0.22]} radius={0.06} smoothness={3} material={m.leather} position={[0, 0.62, -d / 2 + 0.11]} castShadow />
      {[-1, 1].map((s) => (
        <RoundedBox key={s} args={[0.18, 0.32, d]} radius={0.05} smoothness={3} material={m.leather} position={[s * (w / 2 - 0.09), 0.5, 0]} castShadow />
      ))}
      <RoundedBox args={[0.44, 0.38, 0.13]} radius={0.06} smoothness={4} material={m.fabricGray} position={[0, 0.7, -d / 2 + 0.3]} rotation-x={-0.18} castShadow />
    </group>
  );
}

function CoffeeTable(props: { position: [number, number, number] }) {
  const m = useMaterials();
  const { r } = LOUNGE.table;
  const orb = useMemo(
    () => new THREE.MeshPhysicalMaterial({ color: '#d8dde0', roughness: 0.02, metalness: 0.1, transparent: true, opacity: 0.35, envMapIntensity: 2 }),
    [],
  );
  return (
    <group {...props}>
      <mesh material={m.marble} position-y={0.2} castShadow receiveShadow>
        <cylinderGeometry args={[r, r, 0.4, 56]} />
      </mesh>
      <mesh material={m.metalBlack} position-y={0.015}>
        <cylinderGeometry args={[r - 0.05, r - 0.05, 0.03, 40]} />
      </mesh>
      {/* coffee-table books */}
      <WBox size={[0.36, 0.035, 0.26]} material={m.book} position={[-0.2, 0.418, 0.08]} rotation-y={0.2} />
      <WBox size={[0.3, 0.03, 0.22]} material={m.metalDark} position={[-0.2, 0.45, 0.08]} rotation-y={0.32} />
      {/* glass orb */}
      <mesh material={orb} position={[0.22, 0.53, -0.08]}>
        <sphereGeometry args={[0.13, 32, 16]} />
      </mesh>
      <mesh material={m.chrome} position={[0.22, 0.41, -0.08]}>
        <cylinderGeometry args={[0.05, 0.06, 0.02, 20]} />
      </mesh>
    </group>
  );
}

/** Black side table with a chrome mushroom lamp (real warm point light). */
export function SideTableLamp({ position, withLight }: { position: [number, number, number]; withLight?: boolean }) {
  const m = useMaterials();
  const preset = usePreset();
  return (
    <group position={position}>
      <mesh material={m.metalBlack} position-y={0.29} castShadow receiveShadow>
        <cylinderGeometry args={[LOUNGE.sideTables.r, LOUNGE.sideTables.r, 0.58, 32]} />
      </mesh>
      <group position-y={0.58}>
        <mesh material={m.chrome} position-y={0.02}>
          <cylinderGeometry args={[0.07, 0.08, 0.04, 20]} />
        </mesh>
        <mesh material={m.chrome} position-y={0.17}>
          <cylinderGeometry args={[0.012, 0.012, 0.28, 8]} />
        </mesh>
        <mesh material={m.chrome} position-y={0.3} castShadow>
          <sphereGeometry args={[0.15, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
        <mesh material={m.lampBulb} position-y={0.29} rotation-x={Math.PI / 2}>
          <circleGeometry args={[0.14, 24]} />
        </mesh>
        {withLight && (
          <pointLight
            position-y={0.2}
            color={preset.lamps.color}
            intensity={preset.lamps.intensity}
            distance={4}
            decay={2}
          />
        )}
      </group>
    </group>
  );
}
