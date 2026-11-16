'use client';
import { useMemo, type ComponentProps } from 'react';
import type * as THREE from 'three';
import { worldBoxGeometry } from './geometry';

type MeshProps = Omit<ComponentProps<'mesh'>, 'args'>;

/** Box mesh with meter-based UVs (see worldBoxGeometry). */
export function WBox({
  size,
  material,
  castShadow = true,
  receiveShadow = true,
  ...rest
}: MeshProps & { size: [number, number, number]; material: THREE.Material }) {
  const [w, h, d] = size;
  const geometry = useMemo(() => worldBoxGeometry(w, h, d), [w, h, d]);
  return (
    <mesh geometry={geometry} material={material} castShadow={castShadow} receiveShadow={receiveShadow} {...rest} />
  );
}
