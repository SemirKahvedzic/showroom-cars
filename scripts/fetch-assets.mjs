// Downloads all external assets used by the showroom and writes an asset manifest.
// Usage: npm run fetch-assets
// Sources: Poly Haven (CC0) via https://api.polyhaven.com, ambientCG (CC0) via https://ambientcg.com,
// three.js example models (see manifest).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const UA = { 'User-Agent': 'showroom-asset-fetch/1.0' };

/** Poly Haven textures: id -> target max resolution of the optimized output. */
const TEXTURES = [
  { id: 'cobblestone_pavement', role: 'Piazza stone paving', size: 2048 },
  { id: 'clay_roof_tiles_02', role: 'Piazza terracotta roofs', size: 1024 },
  { id: 'plastered_wall_03', role: 'Piazza facade plaster (tinted per building)', size: 2048 },
  { id: 'pine_bark', role: 'Umbrella pine trunks and limbs', size: 1024 },
  { id: 'roof_planks', role: 'Eaves: rafters, soffit planks, fascia, flower boxes', size: 1024 },
  { id: 'forrest_ground_01', role: 'Tree beds: soil with pine needles and twigs', size: 1024 },
  { id: 'marble_01', role: 'Villa: polished marble floor of the hall, car plinth, island top', size: 2048 },
  { id: 'oak_veneer_01', role: 'Villa: oak ceiling slats, wardrobe interiors', size: 1024 },
  { id: 'american_walnut_veneer', role: 'Villa: walnut wardrobes, plinths, sofa base', size: 1024 },
  { id: 'beige_wall_001', role: 'Villa: smooth plaster walls', size: 1024 },
  { id: 'marble_cliff_01', role: 'Villa: cliff below the terrace', size: 1024 },
  { id: 'concrete_tiles_02', role: 'Villa: large limestone-like terrace pavers', size: 2048 },
  { id: 'rough_linen', role: 'Villa: linen sofa and cushions (relief only; colour set in code)', size: 1024 },
  { id: 'velour_velvet', role: 'Villa: velvet cushions (relief only; colour set in code)', size: 1024 },
  { id: 'rocky_terrain_02', role: 'Villa: the coast around the house (grass, scrub and rock seen from above)', size: 2048 },
];
/** ambientCG materials (CC0): id → output folder under public/textures. */
const AMBIENT = [{ id: 'Carpet016', dir: 'carpet016', role: 'Villa: soft beige wool rug in the lounge', size: 1024 }];

const HDRIS = [
  { id: 'belfast_sunset_puresky', role: 'Piazza sunset: environment lighting + sky backdrop (pure sky: no ground, no objects)' },
  { id: 'sunset_fairway', role: 'Test drive track: environment lighting + sky backdrop' },
];

async function get(url) {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}
const json = async (url) => (await get(url)).json();
const buffer = async (url) => Buffer.from(await (await get(url)).arrayBuffer());

async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

async function fetchTexture({ id, size }) {
  const dir = path.join(PUB, 'textures', id);
  await fs.mkdir(dir, { recursive: true });
  const files = await json(`https://api.polyhaven.com/files/${id}`);
  const maps = { diff: files.Diffuse, nor: files.nor_gl, rough: files.Rough };
  const out = {};
  for (const [name, entry] of Object.entries(maps)) {
    if (!entry) continue;
    const target = path.join(dir, `${name}.jpg`);
    const src = (entry['2k'] ?? entry['1k']).jpg?.url ?? (entry['2k'] ?? entry['1k']).png?.url;
    out[name] = src;
    if (await exists(target)) continue;
    const raw = await buffer(src);
    await sharp(raw).resize(size, size, { fit: 'inside' }).jpeg({ quality: name === 'diff' ? 82 : 78, mozjpeg: true }).toFile(target);
    console.log('  ✓', path.relative(ROOT, target));
  }
  return out;
}

/** ambientCG: download the 1K JPG zip, unpack it and keep colour, normal (GL) and roughness. */
async function fetchAmbient({ id, dir, size }) {
  const out = path.join(PUB, 'textures', dir);
  const targets = { diff: path.join(out, 'diff.jpg'), nor: path.join(out, 'nor.jpg'), rough: path.join(out, 'rough.jpg') };
  if ((await exists(targets.diff)) && (await exists(targets.nor)) && (await exists(targets.rough))) return;
  await fs.mkdir(out, { recursive: true });
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'acg-'));
  const zip = path.join(tmp, `${id}.zip`);
  await fs.writeFile(zip, await buffer(`https://ambientcg.com/get?file=${id}_1K-JPG.zip`));
  // Windows' own tar.exe (bsdtar) reads zip — a GNU tar earlier on PATH (Git Bash) does not
  if (process.platform === 'win32') execFileSync(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', tmp]);
  else execFileSync('unzip', ['-o', '-q', zip, '-d', tmp]);
  const src = { diff: 'Color', nor: 'NormalGL', rough: 'Roughness' };
  for (const [k, suffix] of Object.entries(src)) {
    await sharp(path.join(tmp, `${id}_1K-JPG_${suffix}.jpg`))
      .resize(size, size, { fit: 'inside' })
      .jpeg({ quality: k === 'diff' ? 82 : 78, mozjpeg: true })
      .toFile(targets[k]);
    console.log('  ✓', path.relative(ROOT, targets[k]));
  }
  await fs.rm(tmp, { recursive: true, force: true });
}

async function fetchHdri({ id }) {
  const dir = path.join(PUB, 'hdri');
  await fs.mkdir(dir, { recursive: true });
  const files = await json(`https://api.polyhaven.com/files/${id}`);
  const hdrUrl = files.hdri['1k'].hdr.url;
  const hdrPath = path.join(dir, `${id}_1k.hdr`);
  if (!(await exists(hdrPath))) await fs.writeFile(hdrPath, await buffer(hdrUrl));
  // Tonemapped LDR panorama for the visible exterior backdrop (sharp, cheap).
  const tmUrl = files.tonemapped?.url;
  const bgPath = path.join(dir, `${id}_bg.jpg`);
  if (tmUrl && !(await exists(bgPath))) {
    await sharp(await buffer(tmUrl)).resize(4096, 2048).jpeg({ quality: 84, mozjpeg: true }).toFile(bgPath);
  }
  console.log('  ✓ hdri', id);
  return { hdrUrl, tmUrl };
}

const THREE_RAW = 'https://raw.githubusercontent.com/mrdoob/three.js/r187/examples';
const MODELS = [
  { file: 'ferrari.glb', url: `${THREE_RAW}/models/gltf/ferrari.glb` },
  { file: 'ferrari_ao.png', url: `${THREE_RAW}/models/gltf/ferrari_ao.png` },
];

async function fetchModels() {
  const dir = path.join(PUB, 'models');
  await fs.mkdir(dir, { recursive: true });
  for (const m of MODELS) {
    const target = path.join(dir, m.file);
    if (await exists(target)) continue;
    await fs.writeFile(target, await buffer(m.url));
    console.log('  ✓', m.file);
  }
}

async function copyDraco() {
  const src = path.join(ROOT, 'node_modules', 'three', 'examples', 'jsm', 'libs', 'draco', 'gltf');
  const dst = path.join(PUB, 'draco');
  await fs.mkdir(dst, { recursive: true });
  for (const f of await fs.readdir(src)) await fs.copyFile(path.join(src, f), path.join(dst, f));
  console.log('  ✓ draco decoder');
}

async function main() {
  console.log('Textures');
  const texSources = {};
  for (const t of TEXTURES) texSources[t.id] = await fetchTexture(t);
  for (const a of AMBIENT) await fetchAmbient(a);
  console.log('HDRI');
  let hdri;
  for (const h of HDRIS) hdri = await fetchHdri(h);
  console.log('Models');
  await fetchModels();
  await copyDraco();

  const lines = [
    '# Asset Manifest',
    '',
    'All third-party assets used by the showroom. Regenerate with `npm run fetch-assets`.',
    '',
    '## Vehicles',
    '',
    '| File | Source | Author | License |',
    '|---|---|---|---|',
    `| models/ferrari.glb, models/ferrari_ao.png | three.js examples (${THREE_RAW}/models/gltf/) — original: https://sketchfab.com/models/57bf6cc56931426e87494f554df1dab6 | vicent091036 | CC-BY 4.0 (attribution shown in the app UI) |`,
    '| models/carconcept.glb (car 1, interactive) | Khronos glTF Sample Assets — https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept (prepared by scripts/prepare-carconcept.mjs; source kept in assets-src/) | Eric Chadwick / Darmstadt Graphics Group, based on a CC0 model by Unity Fan | CC-BY 4.0 (Khronos trademarks excluded — licence plate blanked) |',
    '',
    'Ferrari: cars 2 and 3 (display only); paint colors are applied at runtime from `src/config/vehicles.ts`.',
    '',
    '## Poly Haven (CC0 1.0 — https://polyhaven.com/license)',
    '',
    '| Asset | Use | Page | Optimized output |',
    '|---|---|---|---|',
    ...TEXTURES.map((t) => `| ${t.id} | ${t.role} | https://polyhaven.com/a/${t.id} | public/textures/${t.id}/ (diff/nor/rough JPG, ≤${t.size}px) |`),
    ...HDRIS.map((h) => `| ${h.id} | ${h.role} | https://polyhaven.com/a/${h.id} | public/hdri/${h.id}_1k.hdr (lighting), ${h.id}_bg.jpg (4096×2048 backdrop) |`),
    '',
    '## ambientCG (CC0 1.0 — https://docs.ambientcg.com/license/)',
    '',
    '| Asset | Use | Page | Optimized output |',
    '|---|---|---|---|',
    ...AMBIENT.map((a) => `| ${a.id} | ${a.role} | https://ambientcg.com/view?id=${a.id} | public/textures/${a.dir}/ (diff/nor/rough JPG, ≤${a.size}px) |`),
    '',
    '## Piazza: models, artworks, video',
    '',
    '| File | Source | Author | License |',
    '|---|---|---|---|',
    '| models/lion_head.glb (fountain spouts) | Poly Haven — https://polyhaven.com/a/lion_head (prepared by scripts/prepare-polyhaven-models.mjs) | Poly Haven | CC0 |',
    '| models/art/*.glb (6 sculptures) | Poly Haven — marble_bust_01 (Rico Cilliers), horse_statue_01 (Rico Cilliers), gothic_statue (Benny Weimer), bull_head (Tina), bronze_whale_statue (Tina), antique_ceramic_vase_01 (James Ray Cock) | see left | CC0 |',
    '| art/*.jpg (6 paintings) | Wikimedia Commons (scripts/fetch-paintings.mjs): Botticelli, Leonardo da Vinci, Raphael, Caravaggio, Monet, Van Gogh | the artists | Public domain (PD-Art) |',
    '| video/led/clip1–6.webm (stage LED wall) | Wikimedia Commons, 480p transcodes (scripts/fetch-led-video.mjs, list in video/led/clips.json) | Alexis Clips (CC BY 4.0), TP Tour / Scuderia Alfa Romeo Tirol (CC BY 3.0), VSV Viaggisportvacanze (CC BY-SA 4.0) | CC BY / CC BY-SA |',
    '| models/villa/*.glb (villa furniture: lounge chair, ottoman, coffee tables, pendant lamp, media cabinet, plants, vase) | Poly Haven — mid_century_lounge_chair, Ottoman_01, coffee_table_round_01, modern_coffee_table_01, modern_ceiling_lamp_01, modern_wooden_cabinet, potted_plant_02, potted_plant_04, ceramic_vase_01 (scripts/prepare-polyhaven-models.mjs) | Poly Haven | CC0 |',
    '| models/villa/handbag*.glb, sneaker*.glb (boutique) | Models supplied by the project owner (scripts/prepare-boutique.mjs) | — | All rights reserved |',
    '| host/host.jpg (guide avatar) | Portrait of the project owner, used with permission | — | All rights reserved |',
    '',
    '## Libraries',
    '',
    '| File | Source | License |',
    '|---|---|---|',
    '| public/draco/* | three.js `examples/jsm/libs/draco/gltf` (Google Draco decoder) | Apache-2.0 |',
    '',
    '## Procedural (generated in code, no external source)',
    '',
    '- Piazza facades (windows, shutters, arcades), striped church front, banners, press walls, LED wall, carpets: canvas-generated in `src/scene/piazza/textures.ts`.',
    '- Buildings, church, fountain, umbrella pines, stage, barriers, bunting, café furniture: modelled procedurally in `src/scene/piazza/`.',
    '- Test track, kerbs, barriers, trees: generated in `src/scene/drive/`.',
    '- Logo: original vector shape, not a real brand.',
    '',
  ];
  await fs.mkdir(path.join(PUB, 'assets'), { recursive: true });
  await fs.writeFile(path.join(PUB, 'assets', 'ASSET_MANIFEST.md'), lines.join('\n'));
  console.log('Manifest written.', Object.keys(texSources).length, 'textures,', hdri ? 'hdri ok' : '');
}

main().catch((e) => { console.error(e); process.exit(1); });
