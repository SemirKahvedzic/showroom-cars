'use client';
import { useMemo } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { selectFocusCar, useShowroomStore } from '@/store/useShowroomStore';
import { requestShadowUpdate } from '../../lighting/Lighting';
import { vehicleRegistry } from '../registry';
import type { CarController } from './CarController';

/**
 * Shared pool of real lights for all interactive cars.
 *
 * Every light in a three.js scene is compiled into EVERY lit shader. Giving each
 * car its own head beam + tail glow + cabin light (×3 cars) made shaders large
 * and slow to compile (slow showroom start) and to run. Instead a fixed, small
 * pool is assigned each frame to the cars that request it. Priority: the car you
 * sit in, then the focused/selected car, then the car closest to the camera.
 * Lamp glow (emissive) is per car and unaffected; only the light *cast* is pooled.
 */
export const POOL = { beams: 2, tails: 1, cabins: 1 };

const tmpA = new THREE.Vector3();

function makeBeam() {
  // Low-mounted beam aimed down the road. Linear decay keeps the pool even; it casts
  // shadows so the platform blocks it (no light leaking "under" the podium). The shadow
  // map is static and refreshed only when a beam moves to another car.
  const l = new THREE.SpotLight('#e4edff', 0, 16, 0.75, 0.45, 1);
  l.castShadow = true;
  l.shadow.mapSize.set(512, 512);
  l.shadow.camera.near = 0.1;
  l.shadow.camera.far = 22;
  l.shadow.bias = -0.0006;
  l.shadow.normalBias = 0.02;
  l.name = 'PooledHeadBeam';
  return l;
}

export function VehicleLightPool() {
  const camera = useThree((s) => s.camera);
  const lights = useMemo(
    () => ({
      beams: Array.from({ length: POOL.beams }, makeBeam),
      tails: Array.from({ length: POOL.tails }, () => Object.assign(new THREE.PointLight('#ff2a1a', 0, 2.4, 2), { name: 'PooledTailGlow' })),
      cabins: Array.from({ length: POOL.cabins }, () => Object.assign(new THREE.PointLight('#ffd9a8', 0, 1.8, 2), { name: 'PooledCabin' })),
    }),
    [],
  );
  const owners = useMemo(() => ({ beams: [] as (string | null)[] }), []);

  useFrame(() => {
    const st = useShowroomStore.getState();
    const focus = selectFocusCar(st);
    const priority = (c: CarController) => {
      if (c.carId === st.occupiedCarId) return -2;
      if (c.carId === focus || c.carId === st.selectedId) return -1;
      return camera.position.distanceTo(c.toWorld([0, 0, 0], tmpA));
    };
    const ranked = vehicleRegistry.controllers().sort((a, b) => priority(a) - priority(b));

    const assign = <L extends THREE.SpotLight | THREE.PointLight>(
      pool: L[],
      want: (c: CarController) => number,
      place: (l: L, c: CarController) => void,
      track?: (string | null)[],
    ) => {
      const users = ranked.filter((c) => want(c) > 0);
      pool.forEach((l, i) => {
        const c = users[i];
        if (track && track[i] !== (c?.carId ?? null)) {
          track[i] = c?.carId ?? null;
          requestShadowUpdate(2); // beam changed car → refresh its shadow map
        }
        if (!c) {
          l.intensity = 0;
          return;
        }
        place(l, c);
        l.intensity = want(c);
      });
    };

    assign(
      lights.beams,
      (c) => c.lighting.requested.headBeam,
      (l, c) => {
        c.toWorld(c.def.lights.headBeam.position, l.position);
        c.toWorld(c.def.lights.headBeam.target, l.target.position);
        l.target.updateMatrixWorld();
      },
      owners.beams,
    );
    assign(lights.tails, (c) => c.lighting.requested.tailGlow, (l, c) => void c.toWorld(c.def.lights.tailGlow.position, l.position));
    assign(lights.cabins, (c) => c.lighting.requested.cabin, (l, c) => void c.toWorld(c.def.lights.cabin.position, l.position));
  });

  return (
    <group name="vehicle-light-pool">
      {lights.beams.map((l, i) => (
        <group key={`b${i}`}>
          <primitive object={l} />
          <primitive object={l.target} />
        </group>
      ))}
      {lights.tails.map((l, i) => (
        <primitive key={`t${i}`} object={l} />
      ))}
      {lights.cabins.map((l, i) => (
        <primitive key={`c${i}`} object={l} />
      ))}
    </group>
  );
}
