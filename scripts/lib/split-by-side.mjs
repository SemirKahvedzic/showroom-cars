/**
 * Splits a node's mesh into sibling nodes by the triangle centroid's MODEL-SPACE X
 * (scene frame, i.e. the car's lateral axis), regardless of parent rotations.
 * Transforms/pivots of the new nodes are copied from the original node as-is.
 *
 * @param {import('@gltf-transform/core').Document} doc
 * @param {string} nodeName
 * @param {{ suffix: string, keep: (x: number) => boolean }[]} parts
 */
export function splitBySide(doc, nodeName, parts) {
  const root = doc.getRoot();
  const node = root.listNodes().find((n) => n.getName() === nodeName);
  if (!node) throw new Error(`node ${nodeName} not found`);
  const mesh = node.getMesh();
  const parent = node.getParentNode();
  const owner = parent ?? root.listScenes()[0];
  const M = node.getWorldMatrix(); // mesh-local → model space
  const modelX = (a, b, c) => {
    const x = (a[0] + b[0] + c[0]) / 3, y = (a[1] + b[1] + c[1]) / 3, z = (a[2] + b[2] + c[2]) / 3;
    return M[0] * x + M[4] * y + M[8] * z + M[12];
  };
  for (const { suffix, keep } of parts) {
    const m = doc.createMesh(`${mesh.getName()}${suffix}`);
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      const idx = prim.getIndices();
      const src = idx ? idx.getArray() : Array.from({ length: pos.getCount() }, (_, i) => i);
      const out = [];
      const a = [], b = [], c = [];
      for (let t = 0; t < src.length; t += 3) {
        pos.getElement(src[t], a);
        pos.getElement(src[t + 1], b);
        pos.getElement(src[t + 2], c);
        if (keep(modelX(a, b, c))) out.push(src[t], src[t + 1], src[t + 2]);
      }
      const p = prim.clone();
      p.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(out)).setBuffer(root.listBuffers()[0]));
      m.addPrimitive(p);
    }
    const n = doc
      .createNode(`${nodeName}${suffix}`)
      .setMesh(m)
      .setTranslation(node.getTranslation())
      .setRotation(node.getRotation())
      .setScale(node.getScale());
    owner.addChild(n);
  }
  node.dispose();
  mesh.dispose();
  console.log(`  split ${nodeName} → ${parts.map((p) => nodeName + p.suffix).join(' / ')}`);
}
