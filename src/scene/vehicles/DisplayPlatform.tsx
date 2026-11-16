'use client';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { PLATFORM } from '@/config/showroom';
import { usePreset } from '../lighting/usePreset';
import { useMaterials } from '../materials/MaterialsProvider';
import { createRingGlowTexture } from '../materials/proceduralTextures';

const GLOW_MARGIN = 1.3;

/** Low circular display platform with warm LED edge lighting and floor light spill. */
export function DisplayPlatform({ highlight }: { highlight: boolean }) {
  const m = useMaterials();
  const { radius: R, height: h } = PLATFORM;
  const preset = usePreset();
  const glowTex = useMemo(() => createRingGlowTexture(R / (R + GLOW_MARGIN)), [R]);
  // Per-platform LED material so hover/selection can brighten it independently.
  const led = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(preset.led.color), toneMapped: false }), [preset.led.color]);
  const glowMat = useMemo(
    () => new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    [glowTex],
  );
  const level = useRef(1);
  const base = useMemo(() => new THREE.Color(preset.led.color), [preset.led.color]);

  useFrame((_, dt) => {
    const target = highlight ? 1.7 : 1;
    level.current += (target - level.current) * Math.min(1, dt * 6);
    led.color.copy(base).multiplyScalar(preset.led.intensity * preset.platformLed * level.current);
    glowMat.opacity = 0.75 * preset.platformLed * level.current;
  });

  return (
    <group name="platform">
      {/* body */}
      <mesh material={m.platformSide} position-y={h / 2 + 0.02} castShadow receiveShadow>
        <cylinderGeometry args={[R, R, h - 0.04, 96, 1, true]} />
      </mesh>
      <mesh material={m.platformTop} position-y={h} rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[R, 96]} />
      </mesh>
      {/* recessed LED band at the base (the platform appears to float) */}
      <mesh material={m.metalBlack} position-y={0.012}>
        <cylinderGeometry args={[R - 0.06, R - 0.06, 0.024, 96, 1, true]} />
      </mesh>
      <mesh material={led} position-y={0.022} rotation-x={Math.PI / 2}>
        <torusGeometry args={[R - 0.04, 0.012, 6, 128]} />
      </mesh>
      {/* thin top edge highlight */}
      <mesh material={led} position-y={h + 0.001} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[R - 0.025, R, 128]} />
      </mesh>
      {/* additive floor glow */}
      <mesh material={glowMat} position-y={0.003} rotation-x={-Math.PI / 2} renderOrder={1}>
        <planeGeometry args={[(R + GLOW_MARGIN) * 2, (R + GLOW_MARGIN) * 2]} />
      </mesh>
    </group>
  );
}
