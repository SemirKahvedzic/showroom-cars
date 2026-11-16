// Prepares the Khronos "CarConcept" sample for interactive use in the showroom.
//
//   node scripts/prepare-carconcept.mjs [in.glb] [out.glb]
//   defaults: assets-src/models/CarConcept.glb → public/models/carconcept.glb
//
// Source: https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept
// License: CC-BY 4.0 (Eric Chadwick / Darmstadt Graphics Group, based on a CC0 model by "Unity Fan").
//
// What it does (and why) — the node hierarchy and all pivots are preserved:
//  1. Splits `BodyTurnsignalsRear` (one mesh spanning both sides) into
//     `BodyTurnsignalsRearL` (+X, car-left) and `BodyTurnsignalsRearR` (−X, car-right)
//     so each side's indicator can blink independently.
//  2. Splits `BodyHeadlights` into inner headlight segments (`BodyHeadlightsL/R`) and the
//     outer 12 cm of each strip (`BodyHeadlightsIndL/R`), used as front turn signals.
//  3. Removes the license-plate texture (it carries Khronos trademarks, which the
//     CC-BY grant excludes) → blank dark plate.
//  4. Optimizes for the web WITHOUT flattening/joining nodes: dedup, prune unused
//     data (material variants are kept), WebP textures ≤1024 px, Draco geometry.
//     NOTE: meshopt/quantize() is deliberately NOT used — it rewrites node
//     transforms (moves pivots), which breaks door hinges and wheel axles.
//
// No Blender step is required for this model: doors, hood, rear clamshell, wheels and
// the steering wheel are already separate nodes with hinge/axle pivots (verify with
// `node scripts/inspect-model.mjs`). See docs/PHASE_2_COMPLETED.md for a Blender
// recipe if a future model needs pivots corrected.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, textureCompress, draco } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { splitBySide } from './lib/split-by-side.mjs';
import sharp from 'sharp';
import fs from 'node:fs/promises';

const IN = process.argv[2] ?? 'assets-src/models/CarConcept.glb';
const OUT = process.argv[3] ?? 'public/models/carconcept.glb';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(),
  'draco3d.decoder': await draco3d.createDecoderModule(),
});
const doc = await io.read(IN);
const root = doc.getRoot();

// Outer end of each headlight strip (|x| ≥ 0.68 m of the 0.45–0.80 m strip) becomes the
// front turn signal (switchback style) — the source model has no front indicator lenses.
const FRONT_SIGNAL_X = 0.68;

console.log('Preparing', IN);
splitBySide(doc, 'BodyTurnsignalsRear', [
  { suffix: 'L', keep: (x) => x > 0 },
  { suffix: 'R', keep: (x) => x <= 0 },
]);
splitBySide(doc, 'BodyHeadlights', [
  { suffix: 'L', keep: (x) => x > 0 && x < FRONT_SIGNAL_X },
  { suffix: 'R', keep: (x) => x <= 0 && x > -FRONT_SIGNAL_X },
  { suffix: 'IndL', keep: (x) => x >= FRONT_SIGNAL_X },
  { suffix: 'IndR', keep: (x) => x <= -FRONT_SIGNAL_X },
]);

const plate = root.listMaterials().find((m) => m.getName() === 'License');
if (plate) {
  plate.setBaseColorTexture(null).setBaseColorFactor([0.06, 0.06, 0.065, 1]).setRoughnessFactor(0.6);
  console.log('  blanked license plate (trademarked logo removed)');
}

await doc.transform(
  dedup(),
  prune({ keepLeaves: true, keepAttributes: false }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 85 }),
  draco({ method: 'edgebreaker', quantizePosition: 14 }),
);

await io.write(OUT, doc);
const { size } = await fs.stat(OUT);
console.log(`wrote ${OUT} (${(size / 1024 / 1024).toFixed(2)} MB)`);
