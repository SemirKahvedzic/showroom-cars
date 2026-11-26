'use client';
import { Suspense, useCallback } from 'react';
import type * as THREE from 'three';
import { CARPET } from '@/config/piazza';
import { activeVenueId } from '@/config/venueState';
import type { VehicleConfig } from '@/config/vehicles';
import { useShowroomStore } from '@/store/useShowroomStore';
import { AssetErrorBoundary } from '../utils/ErrorBoundary';
import { Carpet } from '../piazza/Event';
import { ProxyCar } from './ProxyCar';
import { VehicleModel } from './VehicleModel';
import { vehicleRegistry } from './registry';

/** One exhibition slot: red carpet + car (GLB or proxy fallback) + selection hit volume. */
export function Vehicle({ config }: { config: VehicleConfig }) {
  const highlight = useShowroomStore((s) => s.hoveredId === config.id || s.selectedId === config.id);
  const report = useShowroomStore((s) => s.reportAssetError);
  const hitRef = useCallback((o: THREE.Mesh | null) => vehicleRegistry.setHitTarget(config.id, o), [config.id]);

  return (
    <group name={`vehicle-${config.id}`} position={[config.position[0], config.position[1], config.position[2]]}>
      {/* piazza: red carpet under each car (the villa's car stands on its own plinth) */}
      {activeVenueId() === 'piazza' && (
        <group rotation-y={config.rotationY}>
          <Carpet highlight={highlight} />
        </group>
      )}
      <group position-y={CARPET.height} rotation-y={config.rotationY}>
        <AssetErrorBoundary
          onError={() => report(`Model for “${config.name}” failed to load — showing a procedural proxy.`)}
          fallback={<ProxyCar config={config} />}
        >
          <Suspense fallback={null}>
            <VehicleModel config={config} />
          </Suspense>
        </AssetErrorBoundary>
      </group>
      {/* invisible selection volume (raycast only) covering carpet + car */}
      <mesh ref={hitRef} position-y={0.75} rotation-y={config.rotationY} visible={false}>
        <boxGeometry args={[CARPET.width, 1.5, CARPET.length]} />
        <meshBasicMaterial />
      </mesh>
    </group>
  );
}
