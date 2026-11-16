'use client';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { LAYOUT } from '@/config/showroom';
import { useMaterials } from '../materials/MaterialsProvider';
import { mulberry32 } from '../utils/geometry';

const PLANTER_H = 0.8;
const LEAVES_PER_TREE = 1100;

interface Branch {
  from: THREE.Vector3;
  to: THREE.Vector3;
  r: number;
}

/** Procedural olive tree: forked trunk + instanced slender leaves clustered at branch tips. */
function buildTree(seed: number, scale: number) {
  const rnd = mulberry32(seed);
  const branches: Branch[] = [];
  const tips: THREE.Vector3[] = [];
  const base = new THREE.Vector3(0, PLANTER_H - 0.05, 0);
  const fork = new THREE.Vector3((rnd() - 0.5) * 0.12, PLANTER_H + 0.7 * scale, (rnd() - 0.5) * 0.12);
  branches.push({ from: base, to: fork, r: 0.045 * scale });
  const n = 3 + Math.floor(rnd() * 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.8;
    const len = (0.55 + rnd() * 0.4) * scale;
    const mid = fork.clone().add(new THREE.Vector3(Math.cos(a) * len * 0.45, len * 0.7, Math.sin(a) * len * 0.45));
    branches.push({ from: fork, to: mid, r: 0.026 * scale });
    for (let k = 0; k < 2; k++) {
      const b = a + (k - 0.5) * 0.9;
      const tip = mid.clone().add(new THREE.Vector3(Math.cos(b) * 0.3 * scale, (0.25 + rnd() * 0.3) * scale, Math.sin(b) * 0.3 * scale));
      branches.push({ from: mid, to: tip, r: 0.014 * scale });
      tips.push(tip);
    }
  }
  const leaves: THREE.Matrix4[] = [];
  const o = new THREE.Object3D();
  for (let i = 0; i < LEAVES_PER_TREE; i++) {
    const tip = tips[i % tips.length];
    const dir = new THREE.Vector3(rnd() - 0.5, (rnd() - 0.4) * 0.8, rnd() - 0.5).normalize();
    const r = Math.pow(rnd(), 0.7) * 0.42 * scale;
    o.position.copy(tip).addScaledVector(dir, r);
    o.rotation.set(rnd() * Math.PI, rnd() * Math.PI * 2, rnd() * Math.PI);
    o.scale.setScalar(0.8 + rnd() * 0.5);
    o.updateMatrix();
    leaves.push(o.matrix.clone());
  }
  return { branches, leaves };
}

function leafGeometry() {
  // slender lanceolate olive leaf, ~9cm x 1.8cm
  const g = new THREE.BufferGeometry();
  const v = new Float32Array([0, 0, 0, 0.009, 0, 0.04, 0, 0, 0.09, -0.009, 0, 0.04]);
  g.setAttribute('position', new THREE.BufferAttribute(v, 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

export function Planters() {
  const m = useMaterials();
  const trees = useMemo(
    () => LAYOUT.planters.map((p, i) => ({ ...p, ...buildTree(100 + i * 17, p.scale) })),
    [],
  );
  const leafGeo = useMemo(() => leafGeometry(), []);
  const leavesRef = useRef<THREE.InstancedMesh>(null);
  const total = trees.length * LEAVES_PER_TREE;

  useLayoutEffect(() => {
    const t = new THREE.Matrix4();
    let i = 0;
    for (const tree of trees) {
      t.makeTranslation(tree.x, 0, tree.z);
      for (const leaf of tree.leaves) leavesRef.current!.setMatrixAt(i++, t.clone().multiply(leaf));
    }
    leavesRef.current!.instanceMatrix.needsUpdate = true;
    leavesRef.current!.computeBoundingSphere();
  }, [trees]);

  return (
    <group name="planters">
      {trees.map((tree, i) => (
        <group key={i} position={[tree.x, 0, tree.z]}>
          <mesh material={m.planter} position-y={PLANTER_H / 2} castShadow receiveShadow>
            <cylinderGeometry args={[LAYOUT.planterRadius, LAYOUT.planterRadius * 0.9, PLANTER_H, 36]} />
          </mesh>
          <mesh material={m.soil} position-y={PLANTER_H - 0.04}>
            <cylinderGeometry args={[LAYOUT.planterRadius - 0.03, LAYOUT.planterRadius - 0.03, 0.02, 30]} />
          </mesh>
          {tree.branches.map((b, k) => (
            <BranchMesh key={k} branch={b} material={m.trunk} />
          ))}
        </group>
      ))}
      <instancedMesh ref={leavesRef} args={[leafGeo, m.foliage, total]} castShadow />
    </group>
  );
}

function BranchMesh({ branch, material }: { branch: Branch; material: THREE.Material }) {
  const { position, quaternion, length } = useMemo(() => {
    const dir = branch.to.clone().sub(branch.from);
    const length = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return { position: branch.from.clone().lerp(branch.to, 0.5), quaternion: q, length };
  }, [branch]);
  return (
    <mesh position={position} quaternion={quaternion} material={material} castShadow>
      <cylinderGeometry args={[branch.r * 0.7, branch.r, length, 7]} />
    </mesh>
  );
}
