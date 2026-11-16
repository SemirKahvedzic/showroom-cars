import * as THREE from 'three';

/** Rotation of `obj` relative to `root` (both must have up-to-date world matrices). */
export function quatRelativeTo(obj: THREE.Object3D, root: THREE.Object3D): THREE.Quaternion {
  const qRoot = root.getWorldQuaternion(new THREE.Quaternion());
  const qObj = obj.getWorldQuaternion(new THREE.Quaternion());
  return qRoot.invert().multiply(qObj);
}

/** Converts a model-space point into `obj`'s local frame. */
export function modelToLocal(root: THREE.Object3D, obj: THREE.Object3D, p: THREE.Vector3Like): THREE.Vector3 {
  const world = root.localToWorld(new THREE.Vector3(p.x, p.y, p.z));
  return obj.worldToLocal(world);
}

/** Converts a model-space direction into `obj`'s local frame (rotation only). */
export function modelDirToLocal(root: THREE.Object3D, obj: THREE.Object3D, d: THREE.Vector3Like): THREE.Vector3 {
  return new THREE.Vector3(d.x, d.y, d.z).applyQuaternion(quatRelativeTo(obj, root).invert()).normalize();
}

/** Collects all mesh vertices under `objs` in model space. */
export function verticesInModelSpace(root: THREE.Object3D, objs: THREE.Object3D[]): THREE.Vector3[] {
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const out: THREE.Vector3[] = [];
  const m = new THREE.Matrix4();
  for (const o of objs) {
    o.traverse((c) => {
      const mesh = c as THREE.Mesh;
      if (!mesh.isMesh) return;
      const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
      m.multiplyMatrices(inv, mesh.matrixWorld);
      for (let i = 0; i < pos.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m));
    });
  }
  return out;
}

/**
 * Principal component analysis of a point cloud: returns the centroid and the
 * axis of least variance (the plane normal for a disc such as a steering wheel).
 */
export function planeFit(points: THREE.Vector3[]) {
  const c = new THREE.Vector3();
  for (const p of points) c.add(p);
  c.divideScalar(Math.max(1, points.length));
  const a = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (const p of points) {
    const d = [p.x - c.x, p.y - c.y, p.z - c.z];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) a[i][j] += d[i] * d[j];
  }
  const { values, vectors } = jacobiEigen(a);
  let min = 0;
  for (let i = 1; i < 3; i++) if (values[i] < values[min]) min = i;
  const normal = new THREE.Vector3(vectors[0][min], vectors[1][min], vectors[2][min]).normalize();
  return { centroid: c, normal, eigenvalues: values };
}

/** Jacobi eigen-decomposition for a symmetric 3×3 matrix. Columns of `vectors` are eigenvectors. */
function jacobiEigen(input: number[][]) {
  const a = input.map((r) => [...r]);
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (let sweep = 0; sweep < 50; sweep++) {
    let off = 0;
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) off += a[i][j] * a[i][j];
    if (off < 1e-18) break;
    for (let p = 0; p < 3; p++) {
      for (let q = p + 1; q < 3; q++) {
        if (Math.abs(a[p][q]) < 1e-20) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < 3; k++) {
          const akp = a[k][p], akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < 3; k++) {
          const apk = a[p][k], aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < 3; k++) {
          const vkp = v[k][p], vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq;
          v[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  return { values: [a[0][0], a[1][1], a[2][2]], vectors: v };
}

export const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;
