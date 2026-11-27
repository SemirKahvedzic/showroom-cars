'use client';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { walkPoint } from './virtualInput';

const Y = 0.025;

/**
 * Rings on the ground for point-and-click / tap-to-walk: a faint one under the
 * mouse (where a click would go) and a gold, softly pulsing one at the spot the
 * visitor is walking to.
 */
export function WalkMarker() {
  const hover = useRef<THREE.Mesh>(null);
  const target = useRef<THREE.Mesh>(null);
  const geo = useMemo(() => new THREE.RingGeometry(0.22, 0.3, 48).rotateX(-Math.PI / 2), []);
  const dot = useMemo(() => new THREE.CircleGeometry(0.06, 24).rotateX(-Math.PI / 2), []);
  const mat = (color: string, opacity: number) =>
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 });
  const hoverMat = useMemo(() => mat('#ffffff', 0.55), []);
  const targetMat = useMemo(() => mat('#e2b77a', 0.9), []);

  useFrame(({ clock }) => {
    const h = walkPoint.hover;
    const t = walkPoint.target;
    if (hover.current) {
      hover.current.visible = !!h && !t;
      if (h) hover.current.position.set(h.x, Y, h.z);
    }
    if (target.current) {
      target.current.visible = !!t;
      if (t) {
        target.current.position.set(t.x, Y, t.z);
        const pulse = 1 + Math.sin(clock.elapsedTime * 6) * 0.08;
        target.current.scale.setScalar(pulse);
      }
    }
  });

  return (
    <>
      <mesh ref={hover} geometry={geo} material={hoverMat} visible={false} renderOrder={10}>
        <mesh geometry={dot} material={hoverMat} />
      </mesh>
      <mesh ref={target} geometry={geo} material={targetMat} visible={false} renderOrder={10}>
        <mesh geometry={dot} material={targetMat} />
      </mesh>
    </>
  );
}
