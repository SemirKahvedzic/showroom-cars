'use client';
import type { ComponentProps } from 'react';
import type * as THREE from 'three';
import { useMaterials } from '../materials/MaterialsProvider';
import { NO_PROBE } from '../lighting/reflectionProbe';

type GroupProps = Omit<ComponentProps<'group'>, 'children'>;

/**
 * A glass pane: tinted transparent glass + an additive layer that mirrors the
 * captured interior (box-projected). Both are hidden while the reflection probe
 * renders, so glass never reflects itself.
 */
export function GlassPane({
  width,
  height,
  material,
  ...group
}: GroupProps & { width: number; height: number; material?: THREE.Material }) {
  const m = useMaterials();
  return (
    <group {...group}>
      <mesh material={material ?? m.glass} renderOrder={5} userData={{ [NO_PROBE]: true }}>
        <planeGeometry args={[width, height]} />
      </mesh>
      <mesh material={m.glassReflection} renderOrder={6} userData={{ [NO_PROBE]: true }}>
        <planeGeometry args={[width, height]} />
      </mesh>
    </group>
  );
}
