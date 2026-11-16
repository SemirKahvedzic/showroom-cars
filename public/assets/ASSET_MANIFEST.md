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
| smoked_walnut_veneer | Wood slat panels / accents | https://polyhaven.com/a/smoked_walnut_veneer | public/textures/smoked_walnut_veneer/ (diff/nor/rough JPG, ≤1024px) |
| brown_leather | Leather lounge furniture | https://polyhaven.com/a/brown_leather | public/textures/brown_leather/ (diff/nor/rough JPG, ≤1024px) |
| poly_wool_herringbone | Lounge rug | https://polyhaven.com/a/poly_wool_herringbone | public/textures/poly_wool_herringbone/ (diff/nor/rough JPG, ≤1024px) |
| brushed_concrete | Planters / exterior paving detail | https://polyhaven.com/a/brushed_concrete | public/textures/brushed_concrete/ (diff/nor/rough JPG, ≤1024px) |
| sunset_fairway | Golden hour preset: environment lighting + exterior backdrop | https://polyhaven.com/a/sunset_fairway | public/hdri/sunset_fairway_1k.hdr (lighting), sunset_fairway_bg.jpg (4096×2048 backdrop) |
| moonlit_golf | Night preset (default): dark exterior backdrop + reflections | https://polyhaven.com/a/moonlit_golf | public/hdri/moonlit_golf_1k.hdr (lighting), moonlit_golf_bg.jpg (4096×2048 backdrop) |

## Libraries

| File | Source | License |
|---|---|---|
| public/draco/* | three.js `examples/jsm/libs/draco/gltf` (Google Draco decoder) | Apache-2.0 |

## Procedural (generated in code, no external source)

- Polished ceramic floor tiles (warm greige, 120×120 cm): canvas-generated in `src/scene/materials/proceduralTextures.ts`.
- Black marble (feature wall, reception desk, coffee table): canvas-generated veined texture in `src/scene/materials/proceduralTextures.ts`.
- Furniture, olive trees, planters, architecture, exterior trees/hedges/hills: modelled procedurally in `src/scene/`.
- Logo: original vector shape, not a real brand.
