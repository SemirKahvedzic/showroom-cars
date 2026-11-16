// Model inspector: prints the node hierarchy of a GLB/glTF with local transforms,
// world-space pivots, mesh/material assignments and world bounding boxes.
//
// Usage:
//   node scripts/inspect-model.mjs public/models/carconcept.glb
//   node scripts/inspect-model.mjs <file> --json docs/models/carconcept.inspect.json
//   node scripts/inspect-model.mjs <file> --filter Door        (only subtrees whose name matches)
//
// World values are in the GLB's own units/axes (glTF: +Y up, meters). Pivots
// reported here are what the runtime uses as hinge/steering axes — never guess them.
import fs from 'node:fs/promises';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder } from 'meshoptimizer';
import { getBounds } from '@gltf-transform/functions';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;
const filter = args.includes('--filter') ? new RegExp(args[args.indexOf('--filter') + 1], 'i') : null;
if (!file) {
  console.error('usage: node scripts/inspect-model.mjs <model.glb> [--json out.json] [--filter regex]');
  process.exit(1);
}

await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(file);
const root = doc.getRoot();

const fmt = (v, d = 3) => (v ? `(${v.map((x) => x.toFixed(d)).join(', ')})` : '');
const quatToEulerDeg = ([x, y, z, w]) => {
  // XYZ euler, degrees
  const t0 = 2 * (w * x + y * z), t1 = 1 - 2 * (x * x + y * y);
  const t2 = Math.max(-1, Math.min(1, 2 * (w * y - z * x)));
  const t3 = 2 * (w * z + x * y), t4 = 1 - 2 * (y * y + z * z);
  return [Math.atan2(t0, t1), Math.asin(t2), Math.atan2(t3, t4)].map((r) => (r * 180) / Math.PI);
};

const out = [];
const lines = [];
function visit(node, depth, parentMatched) {
  const name = node.getName() || '(unnamed)';
  const matched = parentMatched || !filter || filter.test(name);
  const mesh = node.getMesh();
  const world = node.getWorldTranslation();
  const entry = {
    name,
    depth,
    translation: node.getTranslation(),
    rotationEulerDeg: quatToEulerDeg(node.getRotation()),
    scale: node.getScale(),
    worldPivot: world,
    mesh: mesh?.getName() ?? null,
    materials: mesh ? [...new Set(mesh.listPrimitives().map((p) => p.getMaterial()?.getName() ?? '(none)'))] : [],
    vertices: mesh ? mesh.listPrimitives().reduce((n, p) => n + (p.getAttribute('POSITION')?.getCount() ?? 0), 0) : 0,
    worldBounds: null,
  };
  try {
    const b = getBounds(node);
    if (Number.isFinite(b.min[0])) entry.worldBounds = { min: b.min, max: b.max };
  } catch {
    /* empty group */
  }
  if (matched) {
    out.push(entry);
    const rot = entry.rotationEulerDeg.some((a) => Math.abs(a) > 0.01) ? ` rot°${fmt(entry.rotationEulerDeg, 1)}` : '';
    const scl = entry.scale.some((s) => Math.abs(s - 1) > 1e-4) ? ` scale${fmt(entry.scale)}` : '';
    lines.push(
      `${'  '.repeat(depth)}${name}` +
        `  pivot${fmt(world)}${rot}${scl}` +
        (mesh ? `  [mesh ${entry.mesh}, ${entry.vertices} v, mat: ${entry.materials.join(' | ')}]` : '') +
        (entry.worldBounds ? `  bbox${fmt(entry.worldBounds.min, 2)}→${fmt(entry.worldBounds.max, 2)}` : ''),
    );
  }
  for (const c of node.listChildren()) visit(c, depth + 1, matched && !!filter);
}

for (const scene of root.listScenes()) {
  lines.push(`# scene "${scene.getName()}"`);
  for (const n of scene.listChildren()) visit(n, 0, false);
}

const sceneBounds = getBounds(root.listScenes()[0]);
console.log(lines.join('\n'));
console.log(`\nscene bbox ${fmt(sceneBounds.min)} → ${fmt(sceneBounds.max)}`);
console.log(`nodes ${root.listNodes().length}, meshes ${root.listMeshes().length}, materials ${root.listMaterials().length}, textures ${root.listTextures().length}`);
console.log(`materials: ${root.listMaterials().map((m) => m.getName() || '(unnamed)').join(', ')}`);
console.log(`extensions: ${root.listExtensionsUsed().map((e) => e.extensionName).join(', ')}`);

if (jsonOut) {
  await fs.mkdir(path.dirname(jsonOut), { recursive: true });
  await fs.writeFile(
    jsonOut,
    JSON.stringify(
      { file: path.basename(file), sceneBounds, materials: root.listMaterials().map((m) => m.getName()), nodes: out },
      null,
      1,
    ),
  );
  console.log(`\nwrote ${jsonOut}`);
}
