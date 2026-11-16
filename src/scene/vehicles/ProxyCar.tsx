'use client';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBox } from '@react-three/drei';
import type { VehicleConfig } from '@/config/vehicles';
import { useShowroomStore } from '@/store/useShowroomStore';
import { createCarGlassMaterial, createPaintMaterial, createRimMaterial } from '../materials/paint';
import { vehicleRegistry } from './registry';

/**
 * TEMPORARY PROCEDURAL PROXY — shown only when a vehicle GLB fails to load.
 * Clearly labelled "PROXY" on its plate so it is never mistaken for a real asset.
 */
export function ProxyCar({ config }: { config: VehicleConfig }) {
  const setStatus = useShowroomStore((s) => s.setVehicleStatus);
  const root = useRef<THREE.Group>(null);
  const mats = useMemo(
    () => ({
      paint: createPaintMaterial(config.paint),
      rim: createRimMaterial(config.rimColor),
      glass: createCarGlassMaterial(),
      tire: new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.9 }),
      label: (() => {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 64;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#f5c400';
        ctx.fillRect(0, 0, 256, 64);
        ctx.fillStyle = '#111';
        ctx.font = 'bold 40px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('PROXY', 128, 34);
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        return new THREE.MeshBasicMaterial({ map: t });
      })(),
    }),
    [config],
  );
  const L = config.targetLength;

  useEffect(() => {
    if (root.current) vehicleRegistry.setHandle(config.id, { config, root: root.current, modelRoot: root.current, nodes: {}, isProxy: true });
    setStatus(config.id, 'proxy');
    return () => vehicleRegistry.setHandle(config.id, null);
  }, [config, setStatus]);

  return (
    <group ref={root} name={`${config.id}-proxy`}>
      <RoundedBox args={[1.92, 0.62, L]} radius={0.22} smoothness={4} position-y={0.52} material={mats.paint} castShadow />
      <RoundedBox args={[1.5, 0.48, L * 0.42]} radius={0.2} smoothness={4} position={[0, 0.98, -0.15]} material={mats.glass} castShadow />
      {[[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz], i) => (
        <group key={i} position={[sx * 0.86, 0.34, sz * L * 0.32]} rotation-z={Math.PI / 2}>
          <mesh material={mats.tire} castShadow>
            <cylinderGeometry args={[0.34, 0.34, 0.26, 28]} />
          </mesh>
          <mesh material={mats.rim} position-y={sx * 0.131}>
            <cylinderGeometry args={[0.24, 0.24, 0.01, 20]} />
          </mesh>
        </group>
      ))}
      <mesh material={mats.label} position={[0, 0.45, L / 2 + 0.005]}>
        <planeGeometry args={[0.52, 0.13]} />
      </mesh>
    </group>
  );
}
