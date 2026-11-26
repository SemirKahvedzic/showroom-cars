// Downloads Poly Haven models (CC0) used in the piazza and the villa and prepares them for the
// web: simplified to a triangle budget, WebP textures ≤1024 px, Draco geometry.
//
//   node scripts/prepare-polyhaven-models.mjs [id …]
//
// Sources are cached in assets-src/models/<id>/ ; outputs go to public/models/.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, draco, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const UA = { 'User-Agent': 'showroom-asset-fetch/1.0' };

/** id → output file and target triangle count */
const MODELS = {
  lion_head: { out: 'lion_head.glb', tris: 8500 }, // fountain spouts
  marble_bust_01: { out: 'art/marble_bust_01.glb', tris: 9000 },
  horse_statue_01: { out: 'art/horse_statue_01.glb', tris: 10000 },
  gothic_statue: { out: 'art/gothic_statue.glb', tris: 14000 },
  bull_head: { out: 'art/bull_head.glb', tris: 9000 },
  bronze_whale_statue: { out: 'art/bronze_whale_statue.glb', tris: 3816 },
  antique_ceramic_vase_01: { out: 'art/antique_ceramic_vase_01.glb', tris: 6000 },
  // villa furniture and decor
  mid_century_lounge_chair: { out: 'villa/lounge_chair.glb', tris: 6148 },
  Ottoman_01: { out: 'villa/ottoman.glb', tris: 4240 },
  coffee_table_round_01: { out: 'villa/coffee_table_round.glb', tris: 4044 },
  modern_coffee_table_01: { out: 'villa/coffee_table.glb', tris: 4504 },
  modern_ceiling_lamp_01: { out: 'villa/pendant_lamp.glb', tris: 3000 },
  modern_wooden_cabinet: { out: 'villa/media_cabinet.glb', tris: 9000 },
  potted_plant_02: { out: 'villa/plant_monstera.glb', tris: 12000, error: 0.02 },
  potted_plant_04: { out: 'villa/plant_succulent.glb', tris: 6097 },
  ceramic_vase_01: { out: 'villa/vase_white.glb', tris: 2548 },
};

async function download(id) {
  const SRC = path.join(ROOT, 'assets-src', 'models', id);
  await fs.mkdir(path.join(SRC, 'textures'), { recursive: true });
  const files = await (await fetch(`https://api.polyhaven.com/files/${id}`, { headers: UA })).json();
  const entry = files.gltf['1k'].gltf;
  const get = async (url, to) => {
    try {
      await fs.access(to);
      return;
    } catch {
      /* not cached yet */
    }
    const res = await fetch(url, { headers: UA });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    await fs.writeFile(to, Buffer.from(await res.arrayBuffer()));
  };
  const gltfPath = path.join(SRC, `${id}_1k.gltf`);
  await get(entry.url, gltfPath);
  for (const [rel, f] of Object.entries(entry.include)) {
    await fs.mkdir(path.dirname(path.join(SRC, rel)), { recursive: true });
    await get(f.url, path.join(SRC, rel));
  }
  return gltfPath;
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(),
  'draco3d.decoder': await draco3d.createDecoderModule(),
});

await MeshoptSimplifier.ready;
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(MODELS);
for (const id of ids) {
  const cfg = MODELS[id];
  if (!cfg) throw new Error(`unknown model ${id}`);
  const doc = await io.read(await download(id));
  const before = countTris(doc);
  const ratio = Math.min(1, cfg.tris / before);
  await doc.transform(
    dedup(),
    weld(),
    ...(ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio, error: cfg.error ?? 0.002 })] : []),
    prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024] }),
    draco(),
  );
  const OUT = path.join(ROOT, 'public', 'models', cfg.out);
  await fs.mkdir(path.dirname(OUT), { recursive: true });
  await io.write(OUT, doc);
  const size = (await fs.stat(OUT)).size;
  console.log(`${id}: ${before} → ${countTris(doc)} triangles, ${(size / 1024).toFixed(0)} KB → ${path.relative(ROOT, OUT)}`);
}

function countTris(d) {
  let n = 0;
  for (const mesh of d.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) n += (prim.getIndices()?.getCount() ?? prim.getAttribute('POSITION').getCount()) / 3;
  return Math.round(n);
}
