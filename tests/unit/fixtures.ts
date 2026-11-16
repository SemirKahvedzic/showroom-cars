import * as THREE from 'three';
import { CAR_CONCEPT } from '@/config/models/carconcept';

/**
 * Synthetic stand-in for the CarConcept GLB: same node names, same pivots (from
 * the inspector), and — like the real file — everything sits under a body node
 * rotated −90° about X (Z-up source), so local axes ≠ model axes.
 */
export function buildFakeCar() {
  const root = new THREE.Group();
  root.name = 'scene';
  const body = new THREE.Group();
  body.name = 'BodyUnderside';
  body.rotation.x = -Math.PI / 2;
  root.add(body);
  root.updateMatrixWorld(true);

  const mat = (name: string, emissive = '#000000') => new THREE.MeshStandardMaterial({ name, emissive });
  /** Creates a node whose ORIGIN (pivot) is at `pivot` (model space) and attaches it under `parent`. */
  const node = (name: string, pivot: [number, number, number], parent: THREE.Object3D, meshSize?: [number, number, number], meshOffset: [number, number, number] = [0, 0, 0], m?: THREE.Material) => {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(...pivot);
    root.add(g);
    if (meshSize) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...meshSize), m ?? mat(`${name}-mat`));
      mesh.name = `${name}_mesh`;
      mesh.position.set(...meshOffset);
      g.add(mesh);
    }
    root.updateMatrixWorld(true);
    parent.attach(g);
    root.updateMatrixWorld(true);
    return g;
  };

  // doors: pivot at front-top hinge, panel extends rearward (−Z) and down
  node('BodyDoorLColor1', [1.089, 0.643, 0.998], body, [0.1, 0.9, 1.6], [0, -0.1, -0.83]);
  node('BodyDoorRColor1', [-1.087, 0.643, 0.998], body, [0.1, 0.9, 1.6], [0, -0.1, -0.83]);
  const hood = node('BodyHood', [0, 0.176, 2.379], body, [2.2, 0.1, 1.2], [0, 0.6, -0.6]);
  const rear = node('BodyRearPanelsColor1', [0, 0.423, -1.929], body, [2.2, 0.1, 1.4], [0, 0.6, 0.7]);
  const headMat = mat('Headlight', '#8abfff');
  node('BodyHeadlightsL', [0.55, 0.66, 2.2], hood, [0.2, 0.03, 0.05], [0, 0, 0], headMat);
  node('BodyHeadlightsR', [-0.55, 0.66, 2.2], hood, [0.2, 0.03, 0.05], [0, 0, 0], headMat);
  const sig = mat('Signallight', '#cc5900');
  node('BodyHeadlightsIndL', [0.74, 0.66, 2.2], hood, [0.1, 0.03, 0.05], [0, 0, 0], headMat);
  node('BodyHeadlightsIndR', [-0.74, 0.66, 2.2], hood, [0.1, 0.03, 0.05], [0, 0, 0], headMat);
  node('BodyTurnsignalsRearL', [0.6, 0.98, -1.35], rear, [0.3, 0.02, 0.1], [0, 0, 0], sig);
  node('BodyTurnsignalsRearR', [-0.6, 0.98, -1.35], rear, [0.3, 0.02, 0.1], [0, 0, 0], sig);
  node('BodyTaillights', [0, 0.96, -1.58], rear, [1.2, 0.03, 0.08], [0, 0, 0], mat('Brakelight', '#b20000'));
  node('InteriorSteeringDash', [0, 0.74, 1.4], body, [0.4, 0.1, 0.3], [0, 0, 0], mat('Dashboard', '#ff4400'));

  // wheels with baked "spin" rotations like the real file
  const wheel = (name: string, p: [number, number, number], spin: number) => {
    const w = node(name, p, body, [0.25, 0.77, 0.77]);
    w.rotateX(spin);
    root.updateMatrixWorld(true);
    return w;
  };
  wheel('WheelFrontL', [0.975, 0.384, 1.486], 2.1);
  wheel('WheelFrontR', [-0.977, 0.384, 1.484], 0.8);
  wheel('WheelRearL', [0.983, 0.384, -1.314], -1.9);
  wheel('WheelRearR', [-0.982, 0.384, -1.314], -0.96);

  // steering wheel: a tilted ring centred at (0, 0.642, 0.929); column axis tilted 22°
  const column = node('InteriorSteeringCylinder', [0.001, 0.551, 1.163], body);
  const tilt = new THREE.Euler(-0.38, 0, 0);
  CAR_CONCEPT.steeringWheel.nodes.forEach((n, i) => {
    const g = new THREE.Group();
    g.name = n;
    g.position.set(0.001, 0.642, 0.929);
    g.rotation.copy(tilt);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17 - i * 0.01, 0.015, 8, 48), mat(`sw${i}`));
    g.add(ring);
    root.add(g);
    root.updateMatrixWorld(true);
    column.attach(g);
  });
  root.updateMatrixWorld(true);
  return root;
}

export const find = (root: THREE.Object3D, name: string) => {
  let out: THREE.Object3D | null = null;
  root.traverse((o) => {
    if (!out && o.name === name) out = o;
  });
  if (!out) throw new Error(`node ${name} not found`);
  return out as THREE.Object3D;
};

/** Model-space world position of a node origin. */
export const pivotOf = (root: THREE.Object3D, name: string) => {
  root.updateMatrixWorld(true);
  return root.worldToLocal(find(root, name).getWorldPosition(new THREE.Vector3()));
};

/** Model-space AABB of a node subtree. */
export const boxOf = (root: THREE.Object3D, name: string) => {
  root.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(find(root, name), true);
  const inv = root.matrixWorld.clone().invert();
  return b.applyMatrix4(inv);
};
