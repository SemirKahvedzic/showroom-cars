// Prepares the three visitor figures (rigged Tripo models, Mixamo skeleton) for
// the piazza: textures → WebP ≤1024 px, ~7k triangles (skin weights kept), Draco geometry.
//
//   node scripts/prepare-npcs.mjs ["<folder with the source .glb files>"]
//
// Sources are copied to assets-src/models/npc/ ; outputs go to public/models/npc/.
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
const KEEP = path.join(ROOT, 'assets-src', 'models', 'npc');
const OUT = path.join(ROOT, 'public', 'models', 'npc');

/** output id → source file name */
const FIGURES = {
  woman: 'woman in suit 3d model.glb',
  man: "men's suit 3d model.glb",
  fashion: 'fashion model 3d model.glb',
};

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(),
  'draco3d.decoder': await draco3d.createDecoderModule(),
});

await fs.mkdir(KEEP, { recursive: true });
await fs.mkdir(OUT, { recursive: true });
for (const [id, file] of Object.entries(FIGURES)) {
  const kept = path.join(KEEP, `${id}.source.glb`);
  try {
    await fs.access(kept);
  } catch {
    await fs.copyFile(path.join(SRC_DIR, file), kept);
  }
  const doc = await io.read(kept);
  // the source ships an unused "FB_ngon_encoding" marker; drop unknown extras
  await MeshoptSimplifier.ready;
  // ~16k → ~7k triangles: plenty at viewing distance, and half the vertex skinning work
  await doc.transform(
    dedup(),
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: 0.4, error: 0.004 }),
    prune({ keepAttributes: true }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024] }),
    draco(),
  );
  const out = path.join(OUT, `${id}.glb`);
  await io.write(out, doc);
  console.log(`${id}: ${((await fs.stat(kept)).size / 1e6).toFixed(1)} MB → ${((await fs.stat(out)).size / 1e6).toFixed(2)} MB`);
}
