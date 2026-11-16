'use client';
import { useMemo } from 'react';
import * as THREE from 'three';
import { LAYOUT, ROOM } from '@/config/showroom';
import { VEHICLES } from '@/config/vehicles';
import type { LightingPreset } from '@/config/lighting';
import { useMaterials } from '../materials/MaterialsProvider';

/**
 * Suspended circular LED ring above each platform + one real spotlight per
 * vehicle (the only real lights on the cars; the rest is IBL + emissive bloom).
 */
export function DisplayLights({ preset }: { preset: LightingPreset }) {
  return (
    <group name="display-lights">
      {VEHICLES.map((v) => (
        <RingLight key={v.id} position={[v.position[0], LAYOUT.ringHeight, v.position[2]]} preset={preset} />
      ))}
    </group>
  );
}

function RingLight({ position, preset }: { position: [number, number, number]; preset: LightingPreset }) {
  const m = useMaterials();
  const r = LAYOUT.ringRadius;
  const target = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(position[0], 0.4, position[2]);
    return o;
  }, [position]);
  const cableLen = ROOM.height - position[1];
  return (
    <group>
      <group position={position}>
        {/* housing */}
        <mesh material={m.metalBlack} rotation-x={Math.PI / 2} scale-z={0.7}>
          <torusGeometry args={[r, 0.06, 12, 128]} />
        </mesh>
        {/* downward-facing LED diffuser */}
        <mesh material={m.led} position-y={-0.045} rotation-x={Math.PI / 2}>
          <ringGeometry args={[r - 0.035, r + 0.035, 128]} />
        </mesh>
        {/* suspension cables */}
        {[0, 1, 2].map((i) => {
          const a = (i / 3) * Math.PI * 2 + 0.4;
          return (
            <mesh key={i} material={m.metalBlack} position={[Math.cos(a) * r, cableLen / 2, Math.sin(a) * r]}>
              <cylinderGeometry args={[0.004, 0.004, cableLen, 4]} />
            </mesh>
          );
        })}
      </group>
      <primitive object={target} />
      <spotLight
        position={[position[0], ROOM.height - 0.25, position[2] + 1.6]}
        target={target}
        color={preset.carSpot.color}
        intensity={preset.carSpot.intensity}
        angle={preset.carSpot.angle}
        penumbra={preset.carSpot.penumbra}
        distance={14}
        decay={2}
      />
    </group>
  );
}
