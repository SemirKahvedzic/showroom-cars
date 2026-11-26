# Asset Manifest

All third-party assets used by the showroom. Regenerate with `npm run fetch-assets`.

## Vehicles

| File | Source | Author | License |
|---|---|---|---|
| models/ferrari.glb, models/ferrari_ao.png | three.js examples (https://raw.githubusercontent.com/mrdoob/three.js/r187/examples/models/gltf/) — original: https://sketchfab.com/models/57bf6cc56931426e87494f554df1dab6 | vicent091036 | CC-BY 4.0 (attribution shown in the app UI) |
| models/carconcept.glb (car 1, interactive) | Khronos glTF Sample Assets — https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept (prepared by scripts/prepare-carconcept.mjs; source kept in assets-src/) | Eric Chadwick / Darmstadt Graphics Group, based on a CC0 model by Unity Fan | CC-BY 4.0 (Khronos trademarks excluded — licence plate blanked) |

Ferrari: cars 2 and 3 (display only); paint colors are applied at runtime from `src/config/vehicles.ts`.

## Poly Haven (CC0 1.0 — https://polyhaven.com/license)

| Asset | Use | Page | Optimized output |
|---|---|---|---|
| cobblestone_pavement | Piazza stone paving | https://polyhaven.com/a/cobblestone_pavement | public/textures/cobblestone_pavement/ (diff/nor/rough JPG, ≤2048px) |
| clay_roof_tiles_02 | Piazza terracotta roofs | https://polyhaven.com/a/clay_roof_tiles_02 | public/textures/clay_roof_tiles_02/ (diff/nor/rough JPG, ≤1024px) |
| plastered_wall_03 | Piazza facade plaster (tinted per building) | https://polyhaven.com/a/plastered_wall_03 | public/textures/plastered_wall_03/ (diff/nor/rough JPG, ≤2048px) |
| pine_bark | Umbrella pine trunks and limbs | https://polyhaven.com/a/pine_bark | public/textures/pine_bark/ (diff/nor/rough JPG, ≤1024px) |
| roof_planks | Eaves: rafters, soffit planks, fascia, flower boxes | https://polyhaven.com/a/roof_planks | public/textures/roof_planks/ (diff/nor/rough JPG, ≤1024px) |
| forrest_ground_01 | Tree beds: soil with pine needles and twigs | https://polyhaven.com/a/forrest_ground_01 | public/textures/forrest_ground_01/ (diff/nor/rough JPG, ≤1024px) |
| marble_01 | Villa: polished marble floor of the hall, car plinth, island top | https://polyhaven.com/a/marble_01 | public/textures/marble_01/ (diff/nor/rough JPG, ≤2048px) |
| oak_veneer_01 | Villa: oak ceiling slats, wardrobe interiors | https://polyhaven.com/a/oak_veneer_01 | public/textures/oak_veneer_01/ (diff/nor/rough JPG, ≤1024px) |
| american_walnut_veneer | Villa: walnut wardrobes, plinths, sofa base | https://polyhaven.com/a/american_walnut_veneer | public/textures/american_walnut_veneer/ (diff/nor/rough JPG, ≤1024px) |
| beige_wall_001 | Villa: smooth plaster walls | https://polyhaven.com/a/beige_wall_001 | public/textures/beige_wall_001/ (diff/nor/rough JPG, ≤1024px) |
| marble_cliff_01 | Villa: cliff below the terrace | https://polyhaven.com/a/marble_cliff_01 | public/textures/marble_cliff_01/ (diff/nor/rough JPG, ≤1024px) |
| concrete_tiles_02 | Villa: large limestone-like terrace pavers | https://polyhaven.com/a/concrete_tiles_02 | public/textures/concrete_tiles_02/ (diff/nor/rough JPG, ≤2048px) |
| rough_linen | Villa: linen sofa and cushions (relief only; colour set in code) | https://polyhaven.com/a/rough_linen | public/textures/rough_linen/ (diff/nor/rough JPG, ≤1024px) |
| velour_velvet | Villa: velvet cushions (relief only; colour set in code) | https://polyhaven.com/a/velour_velvet | public/textures/velour_velvet/ (diff/nor/rough JPG, ≤1024px) |
| rocky_terrain_02 | Villa: the coast around the house (grass, scrub and rock seen from above) | https://polyhaven.com/a/rocky_terrain_02 | public/textures/rocky_terrain_02/ (diff/nor/rough JPG, ≤2048px) |
| belfast_sunset_puresky | Piazza sunset: environment lighting + sky backdrop (pure sky: no ground, no objects) | https://polyhaven.com/a/belfast_sunset_puresky | public/hdri/belfast_sunset_puresky_1k.hdr (lighting), belfast_sunset_puresky_bg.jpg (4096×2048 backdrop) |
| sunset_fairway | Test drive track: environment lighting + sky backdrop | https://polyhaven.com/a/sunset_fairway | public/hdri/sunset_fairway_1k.hdr (lighting), sunset_fairway_bg.jpg (4096×2048 backdrop) |

## ambientCG (CC0 1.0 — https://docs.ambientcg.com/license/)

| Asset | Use | Page | Optimized output |
|---|---|---|---|
| Carpet016 | Villa: soft beige wool rug in the lounge | https://ambientcg.com/view?id=Carpet016 | public/textures/carpet016/ (diff/nor/rough JPG, ≤1024px) |

## Piazza: models, artworks, video

| File | Source | Author | License |
|---|---|---|---|
| models/lion_head.glb (fountain spouts) | Poly Haven — https://polyhaven.com/a/lion_head (prepared by scripts/prepare-polyhaven-models.mjs) | Poly Haven | CC0 |
| models/art/*.glb (6 sculptures) | Poly Haven — marble_bust_01 (Rico Cilliers), horse_statue_01 (Rico Cilliers), gothic_statue (Benny Weimer), bull_head (Tina), bronze_whale_statue (Tina), antique_ceramic_vase_01 (James Ray Cock) | see left | CC0 |
| art/*.jpg (6 paintings) | Wikimedia Commons (scripts/fetch-paintings.mjs): Botticelli, Leonardo da Vinci, Raphael, Caravaggio, Monet, Van Gogh | the artists | Public domain (PD-Art) |
| video/led/clip1–6.webm (stage LED wall) | Wikimedia Commons, 480p transcodes (scripts/fetch-led-video.mjs, list in video/led/clips.json) | Alexis Clips (CC BY 4.0), TP Tour / Scuderia Alfa Romeo Tirol (CC BY 3.0), VSV Viaggisportvacanze (CC BY-SA 4.0) | CC BY / CC BY-SA |
| models/villa/*.glb (villa furniture: lounge chair, ottoman, coffee tables, pendant lamp, media cabinet, plants, vase) | Poly Haven — mid_century_lounge_chair, Ottoman_01, coffee_table_round_01, modern_coffee_table_01, modern_ceiling_lamp_01, modern_wooden_cabinet, potted_plant_02, potted_plant_04, ceramic_vase_01 (scripts/prepare-polyhaven-models.mjs) | Poly Haven | CC0 |
| models/villa/handbag*.glb, sneaker*.glb (boutique) | Models supplied by the project owner (scripts/prepare-boutique.mjs) | — | All rights reserved |
| host/host.jpg (guide avatar) | Portrait of the project owner, used with permission | — | All rights reserved |

## Libraries

| File | Source | License |
|---|---|---|
| public/draco/* | three.js `examples/jsm/libs/draco/gltf` (Google Draco decoder) | Apache-2.0 |

## Procedural (generated in code, no external source)

- Piazza facades (windows, shutters, arcades), striped church front, banners, press walls, LED wall, carpets: canvas-generated in `src/scene/piazza/textures.ts`.
- Buildings, church, fountain, umbrella pines, stage, barriers, bunting, café furniture: modelled procedurally in `src/scene/piazza/`.
- Test track, kerbs, barriers, trees: generated in `src/scene/drive/`.
- Logo: original vector shape, not a real brand.
