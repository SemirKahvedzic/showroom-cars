# Phase 1: 3D Luxury Car Showroom (completed)

**Date:** 2026-11-16
**Stack:** Next.js 16.4 (App Router, Turbopack), React 19.3, TypeScript 5.9, three r187, @react-three/fiber 9.8, @react-three/drei 10.7, @react-three/postprocessing 3.2, camera-controls 3.1, Zustand 5, GSAP 3 (easing), Tailwind CSS 4.

## 1. What was built

A real, navigable WebGL showroom built with 3D geometry, modelled on `references/showroom/scene 1–4.png`. It does not use flat backdrops or 360° panoramas for the interior.

### Space (34 × 20 × 6 m, origin at the floor center)
The width is 34 m instead of the 30 m in the brief. The extra width lets a glass meeting room sit beside the black car without crowding its platform.

| Area | Implementation |
|---|---|
| Floor | Polished concrete (Poly Haven `concrete_floor_02`, PBR) with blurred real-time reflections (`MeshReflectorMaterial`) |
| Back facade (−Z) | Full-height glass, black mullions every ~2.4 m, transom at 4.9 m |
| Left facade (−X) | Glass facade with a double glass entrance door (long chrome pull handles), entrance mat, and an exterior canopy with downlights and bollards |
| Columns | Six black steel columns along the glass lines |
| Ceiling | Dark panelled ceiling (procedural texture), 2 linear LED strips, 3 track rails with 57 instanced spot fixtures |
| Ring lights | Three suspended LED rings (housing, emissive diffuser, cables) above the platforms |
| Feature wall (+X) | Procedural black marble with veins, wood slats, vertical LED reveals and cove, chrome logo (an original design, not a real brand) |
| Reception | Black marble desk with recessed plinth, LED underglow and floor light spill, monitor, keyboard, flower vase, office chair |
| Meeting room | Glass room in the back-right corner: frames, bulkhead, wood wall and ceiling, artwork, round table and 4 chairs |
| Lounge | Leather sofa, 2 armchairs, marble coffee table with books and glass orb, 2 side tables with chrome mushroom lamps (real point lights), wool rug |
| Front wall (+Z) | Dark stone with a 14 m wood-slat feature and LED reveals |
| Plants | 6 procedural olive trees: forked trunks and about 6,600 instanced leaves in total, in stone planters |
| Exterior | Paved terrace, lawn, hedges, about 230 instanced tree lobes, distant hill silhouettes, distance haze, and the Poly Haven sunset HDRI as the sky backdrop |

### Vehicles
- There are three exhibition slots: **Argento GT** (silver, left), **Rosso Corsa** (red, center) and **Nero Notte** (black, right).
- Each sits on a platform 6.5 m across and 0.16 m high, with a warm LED band at the base, a top edge line and an additive floor-glow ring.
- **Model:** a real downloaded GLB, the three.js example `ferrari.glb` (Ferrari 458 Italia by vicent091036, CC-BY 4.0, Draco-compressed, 1.7 MB). It is credited in the UI and in the manifest.
  - The same model is loaded once and cloned per slot. Each clone gets its own clear-coat paint, rim and glass materials.
  - The baked ground-AO plane that ships with the model is used for contact shadows.
- **Loader** (`src/scene/vehicles/VehicleModel.tsx`):
  - Normalizes any GLB to `targetLength`: the longest axis is aligned to Z and the wheels are placed at y = 0.
  - Applies the materials named in `VehicleConfig.nodes`.
  - Registers a `VehicleHandle` holding every named node (wheels, steering wheel, lights) for later phases.
- **Failure handling:** if a GLB fails to load, an error boundary swaps in a procedural `ProxyCar`. The proxy has a yellow **PROXY** plate, and the UI shows a warning and marks the car's status as "proxy".

### Lighting (Golden Hour preset, `src/config/lighting.ts`)
- **Sun:** a low warm directional light. Its direction is solved from where the sun sits in the HDRI, so shadows line up with the visible sunset.
  - It uses a 2048 shadow map.
  - Because Phase 1 is static, the shadow map is redrawn only on demand (`requestShadowUpdate()`), not every frame.
- **Interior IBL:** the HDRI becomes the backdrop of a small virtual room (dark ceiling and floor, solid right and front walls, open glass sides, emissive LED strips and rings). That room is captured once into a cube map. As a result, glossy surfaces reflect a ceiling instead of open sky, and the car paint shows LED-strip reflections.
  - The sky inside reflections is dimmed to 30% of the backdrop, which mimics an interior photographer balancing exposure.
- **Other lights:** a hemisphere fill, 3 car spotlights, 2 lamp point lights, and emissive LEDs with selective bloom.
- **Post-processing:** Bloom, ACES tone mapping and a vignette.

### Navigation
- **Explore mode:**
  - WASD or arrow keys to walk at 2.4 m/s, Shift to run at 5.5 m/s, with smoothed acceleration and eye height 1.7 m.
  - Drag to look. Clicking empty space turns on pointer-lock mouse look; Esc releases it, and while locked a crosshair can be used to pick cars.
  - Touch devices get an on-screen walk joystick plus drag-to-look.
- **Collision:** 2D circle-versus-collider resolution with sliding. It covers walls, all 3 platforms and cars, the sofa, armchairs, coffee and side tables, the reception desk, the meeting room, columns and planters.
- **Inspect mode:**
  - Clicking or tapping a car (or using the selector, or keys 1–3) flies the camera to it in 1.6 s. The flight is timed by wall clock, so it takes the same time on slow GPUs.
  - Orbiting uses camera-controls: drag to orbit, scroll or pinch to zoom (3.2–10 m), polar angle clamped above the floor, panning disabled. Invisible wall and ceiling colliders keep the camera inside the room.
- **Leaving Inspect:** "Explore" or Esc flies back to the exact pose saved before inspecting. Reset (R) returns to the start view, which matches the composition of reference scene 4.
- **No control conflicts:** only one controller drives the camera per frame (`explore` → walker, `transition` → flight, `inspect` → orbit).

### UI (`src/ui/`)
- **Brand mark:** logo and title "AURUM Motor Gallery".
- **Top bar:** Explore, Inspect, Reset, Fullscreen, Quality (Auto/High/Balanced/Performance) and Help.
- **Vehicle selector:** color swatches and status.
- **Inspect panel:** name, specs and a back button.
- **Feedback:** hover hints, crosshair, loading screen with progress and file name, asset-error toasts, help dialog, and credits line.
- **Keyboard:**

  | Key | Action |
  |---|---|
  | H | Help |
  | F | Fullscreen |
  | Q | Quality |
  | R | Reset |
  | 1–3 | Inspect car |
  | Esc | Back to Explore |

- **Responsive:** works down to 390 px wide. Without WebGL 2, a fallback message is shown.

### Render quality tiers (`src/config/quality.ts`)

| Tier | DPR cap | Floor reflections | Post FX | Measured FPS* |
|---|---|---|---|---|
| High | 1.5 | 512 px | Bloom + MSAA ×4 | 23–25 |
| Balanced | 1.0 | 256 px | Bloom | 30–34 |
| Performance | 0.85 | off (glossy PBR) | off (renderer ACES) | 54 |

\*Intel UHD (integrated) GPU, 1280×720, headless Chromium. Discrete GPUs will run much faster.

**Auto** (the default) starts at High and steps down when FPS stays below 26. It steps back up when FPS stays above 57, and changes tier at most 4 times.

## 2. Asset sources
The full list is in `public/assets/ASSET_MANIFEST.md`, generated by `npm run fetch-assets` (`scripts/fetch-assets.mjs`). Total `public/` size is 8.3 MB.

- **Poly Haven (CC0):**
  - Textures: `concrete_floor_02`, `smoked_walnut_veneer`, `brown_leather`, `poly_wool_herringbone`, `brushed_concrete`. Fetched as diffuse, normal and roughness maps and resized to 1–2k JPG.
  - HDRI: `sunset_fairway`, as a 1k HDR for lighting plus a 4096×2048 tonemapped JPG backdrop.
- **three.js examples:**
  - `ferrari.glb` and `ferrari_ao.png`: Ferrari 458 Italia by vicent091036, **CC-BY 4.0**. Attribution is required and is shown in the UI.
  - Draco decoder (Apache-2.0), copied into `public/draco` so nothing is fetched from a CDN at runtime.
- **Procedural (made in code):**
  - Black marble (Poly Haven has no black marble), ceiling panels and glow textures.
  - All furniture, olive trees, architecture, exterior trees and hills, the proxy car and the logo.

## 3. Test results
These were automated with Playwright and headless Chromium on a real GPU (ANGLE/D3D11) against both `next dev` and the production `next start`. The scripts are kept outside the repo.

| Check | Result |
|---|---|
| `npm run build` (production, Turbopack) | ✅ passes; `/` prerendered static |
| `tsc --noEmit`, `eslint .` | ✅ 0 errors, 0 warnings |
| Scene loads, all 3 GLB cars "ready" | ✅ about 6 s on localhost |
| All three cars visible from the start view | ✅ |
| WASD walk | ✅ moved 2.1 m in 2.5 s |
| Collision | ✅ sprinting at the lounge stops at the sofa (z = 3.99); clamped at walls |
| Drag look and Reset | ✅ |
| Clicking the car in 3D → Inspect | ✅ mode `inspect`, camera framed on the car |
| Orbit drag, wheel zoom | ✅ camera moves around the car and stays inside the room |
| Switching cars from the UI (red → black) | ✅ |
| Esc → Explore (restores the saved pose), Help dialog | ✅ |
| Console errors during a normal session (production) | ✅ none |
| GLB, texture and HDR blocked on purpose | ✅ 3 proxy cars, flat materials, studio fallback env, 5 warnings in UI |
| Mobile 390×844 (touch) | ✅ header fits, joystick walks (3.6 m), inspect works |
| Transition time on a slow GPU | ✅ about 1.7 s (it was about 6 s before switching to wall-clock timing) |

## 4. Known limitations
- **One car model for all three cars.** All three slots use the same Ferrari 458 Spider GLB, recoloured. To use different cars, drop GLBs into `public/models/` and change `modelUrl` and `nodes` in `src/config/vehicles.ts`.
- **No separate door meshes.** The GLB's `body` is a single mesh. Wheels (`wheel_fl`…`wheel_rr`), `steering_wheel`, and the lights (`lights`, `lights_red`, `leds`) *are* separate nodes. **Door animation in Phase 2 needs a model with separate door nodes**, or the existing body mesh split in Blender.
- **Furniture and trees are procedural**, not scanned assets. The exterior trees read as stylized silhouettes up close.
- **Fixed environment.** The IBL cube map is captured once, so moving objects will not appear in reflections. Car reflections show the room's LEDs and windows, not the other cars.
- **Glass.** It is a cheap transparent material with no transmission or refraction, chosen for performance.
- **Orbit edges.** Orbit collision uses invisible boxes, so near the back glass the camera can sit right against the glazing.
- **Logged errors when assets fail.** If an asset fails, three's loader still logs the failed request as an uncaught promise rejection even though the UI recovers.
- **Library warning.** R3F 9.8 on three r187 logs "THREE.Clock … deprecated". It comes from the library and does no harm.
- **Debug hook.** Adding `?debug` to the URL exposes `window.__showroom` (camera, scene, renderer, store) for automated tests. `?quality=high|balanced|performance` forces a quality tier.

## 5. Running and deploying
```bash
npm install
npm run dev          # http://localhost:3000
npm run build && npm start
npm run fetch-assets # re-download / re-optimize assets (already committed under public/)
```
**Vercel:** import the repository. No configuration is needed; the framework is detected as Next.js and Node ≥ 20.9 is required. `next.config.ts` sends long immutable cache headers for `/models`, `/textures`, `/hdri` and `/draco`.

## 6. Architecture map (for Phase 2+)
```
src/config/      showroom.ts (layout, the single source for scene + colliders)
                 vehicles.ts (VehicleConfig, node maps)
                 lighting.ts (presets + sky solver)
                 quality.ts (tiers)
src/store/       useShowroomStore.ts (mode, selection, camera commands, quality, asset status)
src/scene/       Experience.tsx (Canvas, tiers, post FX)
  architecture/  Building, Floor, Ceiling, GlassFacade
  furniture/     Lounge, Reception, Planters
  exterior/      Exterior
  lighting/      Lighting (InteriorEnvironment, sun, ShadowBaker), DisplayLights
  materials/     MaterialsProvider (PBR library + flat fallback), paint.ts, proceduralTextures.ts
  vehicles/      Vehicle, VehicleModel (GLB loader), DisplayPlatform, ProxyCar, registry.ts (VehicleHandle + picking)
  camera/        CameraRig (explore / transition / inspect), collision.ts, virtualInput.ts
src/ui/          ShowroomApp, HUD (+HelpPanel), LoadingScreen, TouchJoystick, icons
```

## 7. Instructions for Phase 2 (door animations, interior cameras, wheels, lights)
1. **Get a door-capable model.** Use a GLB with separate door, hood and trunk nodes whose pivots sit at the hinges. Add their names to `VehicleConfig.nodes.doors`.
2. **Animate through `VehicleHandle`.** Get it with `vehicleRegistry.getHandle(id).nodes[name]`. Build a `useVehicleAnimator(id)` hook on top of it, using GSAP timelines or spring damping.
3. **Refresh shadows while parts move.** Call `requestShadowUpdate()` during any movement, since the shadow map does not update automatically. If animation runs continuously, consider turning `gl.shadowMap.autoUpdate` back on while a door is moving.
4. **Add an interior camera mode.** Add `'interior'` to `CameraMode` and a `{ kind: 'interior', id }` command in the store. In `CameraRig`, fly to a seat anchor stored in `VehicleConfig`, for example `interiorCamera: { position, target }` in model space. Then attach a constrained look-around controller.
5. **Wheels and steering.** These are already separate nodes: `wheel_fl/fr/rl/rr` and `steering_wheel`. Rotate the front wheel groups around Y and the steering wheel around its own axis.
6. **Lights and turn signals.** Use `nodes.lights` (head: `lights`, tail: `lights_red`, indicators: `leds`). Swap in emissive materials (`toneMapped: false`, intensity > 1.25 so bloom picks them up) and blink indicators with a timer.
7. **Collision with open doors.** When doors open, enlarge or add a collider in `buildColliders()`, or turn colliders into a store-driven list.
8. **Showroom editing (Phase 4).** Lighting presets, layout and vehicle configs are plain data, so an editor can mutate them in the store and the scene re-renders from config.
