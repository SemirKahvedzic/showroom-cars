'use client';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { LAYOUT, ROOM } from '@/config/showroom';
import { useMaterials } from '../materials/MaterialsProvider';
import { WBox } from '../utils/WBox';

const H = ROOM.height;

/** Dark panelled ceiling with linear LED strips and track-light rails. */
export function Ceiling() {
  const m = useMaterials();
  const ceilingGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(ROOM.width, ROOM.depth);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ROOM.width, uv.getY(i) * ROOM.depth);
    return g;
  }, []);

  const [x0, x1] = LAYOUT.ledStripX;
  const stripLen = x1 - x0;

  return (
    <group name="ceiling">
      {/* Slab: rendered from below, casts shadows so sunlight only enters through the glass. */}
      <mesh geometry={ceilingGeo} material={m.ceiling} rotation-x={Math.PI / 2} position-y={H} receiveShadow />
      <WBox size={[ROOM.width + 1, 0.3, ROOM.depth + 1]} material={m.metalDark} position={[0, H + 0.16, 0]} castShadow receiveShadow={false} />

      {LAYOUT.ledStripsZ.map((z) => (
        <group key={z} position={[(x0 + x1) / 2, H, z]}>
          {/* recessed channel + emissive diffuser */}
          <mesh material={m.metalBlack} position-y={-0.01}>
            <boxGeometry args={[stripLen + 0.1, 0.02, 0.12]} />
          </mesh>
          <mesh material={m.led} position-y={-0.025}>
            <boxGeometry args={[stripLen, 0.012, 0.05]} />
          </mesh>
        </group>
      ))}

      <TrackLights />
    </group>
  );
}

/** Track rails with instanced spot fixtures (decorative; lighting is handled elsewhere). */
function TrackLights() {
  const m = useMaterials();
  const [x0, x1] = LAYOUT.trackRailX;
  const spacing = 1.55;
  const perRail = Math.floor((x1 - x0) / spacing) + 1;
  const count = perRail * LAYOUT.trackRailsZ.length;
  const bodies = useRef<THREE.InstancedMesh>(null);
  const lenses = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    const lensOffset = new THREE.Vector3();
    let i = 0;
    for (const z of LAYOUT.trackRailsZ) {
      // Spots aim toward the vehicle row (z≈-4) or down onto the lounge.
      const tilt = z < -4 ? 0.55 : z < 2 ? -0.55 : 0.25;
      for (let k = 0; k < perRail; k++) {
        const x = x0 + k * spacing + 0.3;
        const yaw = ((k % 3) - 1) * 0.25;
        o.position.set(x, H - 0.16, z);
        o.rotation.set(tilt, yaw, 0, 'YXZ');
        o.updateMatrix();
        bodies.current!.setMatrixAt(i, o.matrix);
        lensOffset.set(0, -0.091, 0).applyEuler(o.rotation);
        o.position.add(lensOffset);
        o.updateMatrix();
        lenses.current!.setMatrixAt(i, o.matrix);
        i++;
      }
    }
    bodies.current!.instanceMatrix.needsUpdate = true;
    lenses.current!.instanceMatrix.needsUpdate = true;
  }, [perRail, x0]);

  return (
    <group>
      {LAYOUT.trackRailsZ.map((z) => (
        <mesh key={z} material={m.metalBlack} position={[(x0 + x1) / 2, H - 0.04, z]}>
          <boxGeometry args={[x1 - x0, 0.05, 0.06]} />
        </mesh>
      ))}
      <instancedMesh ref={bodies} args={[undefined, undefined, count]} material={m.metalBlack} frustumCulled={false}>
        <cylinderGeometry args={[0.045, 0.05, 0.18, 14]} />
      </instancedMesh>
      <instancedMesh ref={lenses} args={[undefined, undefined, count]} material={m.lampBulb} frustumCulled={false}>
        <cylinderGeometry args={[0.032, 0.032, 0.005, 14]} />
      </instancedMesh>
    </group>
  );
}
