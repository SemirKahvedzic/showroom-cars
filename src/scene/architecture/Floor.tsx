'use client';
import { useMemo } from 'react';
import * as THREE from 'three';
import { MeshReflectorMaterial } from '@react-three/drei';
import { ROOM } from '@/config/showroom';
import { useMaterials } from '../materials/MaterialsProvider';
import { CERAMIC_TILE } from '../materials/proceduralTextures';

/**
 * Polished large-format porcelain floor (warm greige) with real-time reflections.
 * reflectionResolution = 0 → cheap glossy standard material (Performance tier).
 */
export function Floor({ reflectionResolution = 512 }: { reflectionResolution?: number }) {
  const { ceramic } = useMaterials();
  const maps = useMemo(() => {
    // one texture = 2×2 tiles
    const span = CERAMIC_TILE * 2;
    const out = { map: ceramic.map.clone(), roughnessMap: ceramic.roughnessMap.clone() };
    for (const t of Object.values(out)) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(ROOM.width / span, ROOM.depth / span);
      t.needsUpdate = true;
    }
    return out;
  }, [ceramic]);

  return (
    <mesh rotation-x={-Math.PI / 2} receiveShadow name="floor">
      <planeGeometry args={[ROOM.width, ROOM.depth]} />
      {reflectionResolution > 0 ? (
        <MeshReflectorMaterial
          key={reflectionResolution}
          {...maps}
          color="#ffffff"
          roughness={0.35}
          metalness={0.05}
          envMapIntensity={0.6}
          resolution={reflectionResolution}
          blur={[220, 70]}
          mixBlur={0.6}
          mixStrength={1.6}
          mixContrast={1.05}
          mirror={0.78}
          depthScale={0.25}
          minDepthThreshold={0.7}
          maxDepthThreshold={1.4}
        />
      ) : (
        <meshStandardMaterial {...maps} color="#ffffff" roughness={0.3} envMapIntensity={0.8} />
      )}
    </mesh>
  );
}
