// Prepares the three.js example "Ferrari 458 Italia" (vicent091036, CC-BY 4.0) for
// interaction. The model has NO separate doors, hood or trunk (the body is one mesh),
// so only steering, lamps and a cabin view are supported.
//
//   node scripts/prepare-ferrari.mjs [in.glb] [out.glb]
//   defaults: assets-src/models/ferrari.source.glb → public/models/ferrari.glb
//
// What it does (hierarchy and pivots are preserved; Draco in → Draco out):
//  1. Splits `leds` (Turn_Signal_LED, one mesh covering both front corners) into
//     `ledsL` (model −X = car-left; the nose points to −Z) and `ledsR` (+X = car-right),
//     so each side's turn signal blinks independently.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { draco } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import fs from 'node:fs/promises';
import { splitBySide } from './lib/split-by-side.mjs';

const IN = process.argv[2] ?? 'assets-src/models/ferrari.source.glb';
const OUT = process.argv[3] ?? 'public/models/ferrari.glb';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(),
  'draco3d.decoder': await draco3d.createDecoderModule(),
});
const doc = await io.read(IN);
console.log('Preparing', IN);
splitBySide(doc, 'leds', [
  { suffix: 'L', keep: (x) => x < 0 },
  { suffix: 'R', keep: (x) => x >= 0 },
]);
await doc.transform(draco({ method: 'edgebreaker', quantizePosition: 14 }));
await io.write(OUT, doc);
const { size } = await fs.stat(OUT);
console.log(`wrote ${OUT} (${(size / 1024 / 1024).toFixed(2)} MB)`);
