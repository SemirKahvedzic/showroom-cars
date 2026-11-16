'use client';
import { useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBox } from '@react-three/drei';
import { LAYOUT } from '@/config/showroom';
import { useMaterials } from '../materials/MaterialsProvider';
import { createLinearGlowTexture } from '../materials/proceduralTextures';
import { WBox } from '../utils/WBox';
import { mulberry32 } from '../utils/geometry';

/** Black marble reception desk with LED underglow, monitor, flowers and chair. */
export function Reception() {
  const m = useMaterials();
  const { x, z, length, depth, height } = LAYOUT.reception;
  const glowTex = useMemo(() => createLinearGlowTexture(), []);
  const front = x - depth / 2; // desk front faces -X

  return (
    <group name="reception">
      {/* plinth (recessed) */}
      <WBox size={[depth - 0.16, 0.08, length - 0.16]} material={m.metalBlack} position={[x + 0.05, 0.04, z]} />
      {/* body */}
      <WBox size={[depth, height - 0.12, length]} material={m.marble} position={[x, 0.08 + (height - 0.12) / 2, z]} />
      {/* top */}
      <WBox size={[depth + 0.06, 0.05, length + 0.06]} material={m.marble} position={[x, height - 0.015, z]} />
      {/* underglow LED strip + floor spill */}
      <mesh material={m.led} position={[front + 0.09, 0.075, z]}>
        <boxGeometry args={[0.02, 0.012, length - 0.2]} />
      </mesh>
      <mesh position={[front - 0.35, 0.004, z]} rotation={[-Math.PI / 2, 0, -Math.PI / 2]} renderOrder={2}>
        <planeGeometry args={[length - 0.1, 0.9]} />
        <meshBasicMaterial map={glowTex} transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>

      {/* monitor (generic all-in-one) */}
      <group position={[x + 0.12, height + 0.01, z - 1.2]} rotation-y={-Math.PI / 2}>
        <mesh material={m.plasticWhite} position={[0, 0.31, 0]} castShadow>
          <boxGeometry args={[0.62, 0.42, 0.02]} />
        </mesh>
        <mesh material={m.screen} position={[0, 0.33, 0.011]}>
          <planeGeometry args={[0.58, 0.33]} />
        </mesh>
        <mesh material={m.plasticWhite} position={[0, 0.07, -0.05]} rotation-x={0.2}>
          <boxGeometry args={[0.16, 0.2, 0.01]} />
        </mesh>
        <mesh material={m.plasticWhite} position={[0, 0.005, -0.02]}>
          <boxGeometry args={[0.18, 0.01, 0.15]} />
        </mesh>
      </group>
      <WBox size={[0.13, 0.008, 0.42]} material={m.plasticWhite} position={[x + 0.05, height + 0.014, z - 1.2]} />

      <FlowerVase position={[x + 0.15, height + 0.01, z + 2.2]} />
      <OfficeChair position={[x + 1.0, 0, z - 0.9]} />
    </group>
  );
}

function FlowerVase({ position }: { position: [number, number, number] }) {
  const m = useMaterials();
  const blossoms = useMemo(() => {
    const rnd = mulberry32(42);
    const out: { p: [number, number, number]; s: number }[] = [];
    for (let i = 0; i < 70; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.pow(rnd(), 0.6) * 0.32;
      out.push({ p: [Math.cos(a) * r, 0.5 + rnd() * 0.45 - r * 0.6, Math.sin(a) * r], s: 0.025 + rnd() * 0.025 });
    }
    return out;
  }, []);
  return (
    <group position={position}>
      <mesh material={m.metalBlack} position-y={0.16} castShadow>
        <cylinderGeometry args={[0.09, 0.08, 0.32, 24]} />
      </mesh>
      {[-0.08, 0, 0.07].map((dx, i) => (
        <mesh key={i} material={m.trunk} position={[dx, 0.5, dx * 0.5]} rotation-z={dx * 2}>
          <cylinderGeometry args={[0.006, 0.006, 0.4, 5]} />
        </mesh>
      ))}
      <instancedMesh
        args={[undefined, undefined, blossoms.length]}
        material={m.blossom}
        castShadow
        ref={(im) => {
          if (!im) return;
          const o = new THREE.Object3D();
          blossoms.forEach((b, i) => {
            o.position.set(...b.p);
            o.scale.setScalar(b.s);
            o.updateMatrix();
            im.setMatrixAt(i, o.matrix);
          });
          im.instanceMatrix.needsUpdate = true;
        }}
      >
        <icosahedronGeometry args={[1, 0]} />
      </instancedMesh>
    </group>
  );
}

function OfficeChair({ position }: { position: [number, number, number] }) {
  const m = useMaterials();
  return (
    <group position={position} rotation-y={Math.PI / 2}>
      <RoundedBox args={[0.55, 0.1, 0.52]} radius={0.04} material={m.metalBlack} position-y={0.5} castShadow />
      <RoundedBox args={[0.52, 0.6, 0.08]} radius={0.04} material={m.metalBlack} position={[0, 0.85, 0.26]} rotation-x={0.12} castShadow />
      <mesh material={m.chrome} position-y={0.26}>
        <cylinderGeometry args={[0.03, 0.03, 0.45, 10]} />
      </mesh>
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh key={i} material={m.metalBlack} position-y={0.05} rotation-y={(i / 5) * Math.PI * 2}>
          <boxGeometry args={[0.03, 0.03, 0.6]} />
        </mesh>
      ))}
    </group>
  );
}
