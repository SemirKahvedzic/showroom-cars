// Prepares the boutique pieces for the villa's dressing room (the user's own
// models): leather handbag and suede sneaker. Simplified to a triangle budget,
// textures → WebP ≤1024 px, Draco geometry.
//
//   node scripts/prepare-boutique.mjs ["<folder with the source .glb files>"]
//
// The sources (~65 MB each) stay outside the repo; only the compressed outputs in
// public/models/villa/ are committed.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, draco, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC_DIR = process.argv[2] ?? path.join(os.homedir(), 'Desktop', '3D models');
const OUT = path.join(ROOT, 'public', 'models', 'villa');

/** output id → source file and triangle budget */
const PIECES = {
  handbag: { file: 'leather handbag 3d model.glb', tris: 9000 },
  sneaker: { file: 'beige suede sneaker 3d model.glb', tris: 7000 },
  // lighter versions for the many items on the wardrobe shelves (seen from a few metres)
  handbag_lod: { file: 'leather handbag 3d model.glb', tris: 2200, tex: 512 },
  sneaker_lod: { file: 'beige suede sneaker 3d model.glb', tris: 1800, tex: 512 },
};

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(),
  'draco3d.decoder': await draco3d.createDecoderModule(),
});

await fs.mkdir(OUT, { recursive: true });
await MeshoptSimplifier.ready;
for (const [id, { file, tris, tex = 1024 }] of Object.entries(PIECES)) {
  const kept = path.join(SRC_DIR, file);
  const doc = await io.read(kept);
  const before = countTris(doc);
  const ratio = Math.min(1, tris / before);
  await doc.transform(
    dedup(),
    weld(),
    ...(ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio, error: id.endsWith('_lod') ? 0.02 : 0.003 })] : []),
    prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [tex, tex] }),
    draco(),
  );
  const out = path.join(OUT, `${id}.glb`);
  await io.write(out, doc);
  console.log(`${id}: ${before} → ${countTris(doc)} triangles, ${((await fs.stat(kept)).size / 1e6).toFixed(1)} MB → ${((await fs.stat(out)).size / 1024).toFixed(0)} KB`);
}

function countTris(d) {
  let n = 0;
  for (const mesh of d.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) n += (prim.getIndices()?.getCount() ?? prim.getAttribute('POSITION').getCount()) / 3;
  return Math.round(n);
}
