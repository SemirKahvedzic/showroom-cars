'use client';
import { Suspense, useCallback } from 'react';
import type * as THREE from 'three';
import { PLATFORM } from '@/config/showroom';
import type { VehicleConfig } from '@/config/vehicles';
import { useShowroomStore } from '@/store/useShowroomStore';
import { AssetErrorBoundary } from '../utils/ErrorBoundary';
import { DisplayPlatform } from './DisplayPlatform';
import { ProxyCar } from './ProxyCar';
import { VehicleModel } from './VehicleModel';
import { vehicleRegistry } from './registry';

/** One exhibition slot: platform + car (GLB or proxy fallback) + selection hit volume. */
export function Vehicle({ config }: { config: VehicleConfig }) {
  const highlight = useShowroomStore((s) => s.hoveredId === config.id || s.selectedId === config.id);
  const report = useShowroomStore((s) => s.reportAssetError);
  const hitRef = useCallback((o: THREE.Mesh | null) => vehicleRegistry.setHitTarget(config.id, o), [config.id]);

  return (
    <group name={`vehicle-${config.id}`} position={[config.position[0], 0, config.position[2]]}>
      <DisplayPlatform highlight={highlight} />
      <group position-y={PLATFORM.height} rotation-y={config.rotationY}>
        <AssetErrorBoundary
          onError={() => report(`Model for “${config.name}” failed to load — showing a procedural proxy.`)}
          fallback={<ProxyCar config={config} />}
        >
          <Suspense fallback={null}>
            <VehicleModel config={config} />
          </Suspense>
        </AssetErrorBoundary>
      </group>
      {/* invisible selection volume (raycast only) covering platform + car */}
      <mesh ref={hitRef} position-y={0.75} visible={false}>
        <cylinderGeometry args={[PLATFORM.radius, PLATFORM.radius, 1.5, 24]} />
        <meshBasicMaterial />
      </mesh>
    </group>
  );
}
