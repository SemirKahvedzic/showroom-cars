# Phase 2: Interactive Car System (completed)

**Date:** 2026-11-16
**Scope:** full interaction system for the **first vehicle** (Argento GT). Cars 2 and 3 are still display-only Ferraris and are covered in Phase 3. Phase 1 features are preserved.

## 1. Model decision

The Phase 1 car, `ferrari.glb`, could not support the brief. Its body is **one mesh**: there are no separate doors, hood or trunk, so door animation would have meant faking geometry.

Car 1 now uses the **Khronos glTF Sample Asset "CarConcept"**:
- **Authors and licence:** Eric Chadwick / Darmstadt Graphics Group, CC-BY 4.0, based on a CC0 model by Unity Fan.
- **Source:** github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept
- **Why it fits:** it was authored for interactivity. Doors, hood and rear clamshell are separate nodes with corrected hinge pivots, and the wheels and steering wheel are separate groups. It also has dedicated head, brake and signal lamp materials, a dashboard display material, and a full interior.

The licence plate texture carries Khronos trademarks, which the CC-BY grant excludes, so the preparation script blanks it.

## 2. Tools

| Tool | Purpose |
|---|---|
| `node scripts/inspect-model.mjs <glb> [--json out] [--filter re]` | **Model inspector.** Prints the node hierarchy with local TRS, world pivots, mesh and material assignments, vertex counts and world bounding boxes. Reads Draco and meshopt files. The full dump for this model is in `docs/models/carconcept.inspect.json`. |
| `node scripts/prepare-carconcept.mjs [in] [out]` | **Preparation script** (gltf-transform; Blender is not needed — see §7). Input is `assets-src/models/CarConcept.glb`, output is `public/models/carconcept.glb`. |

What the preparation script does:
1. Splits `BodyTurnsignalsRear`, a single mesh covering both sides, into `…RearL` and `…RearR`.
2. Splits `BodyHeadlights` into inner headlight segments `BodyHeadlightsL/R` and the outer 12 cm of each strip, `BodyHeadlightsIndL/R`. The outer segments serve as **front turn signals**, because the model has no front indicator lenses.
3. Blanks the trademarked licence plate.
4. Converts textures to WebP at a maximum of 1024 px and applies Draco geometry compression. The file goes from **11.8 MB to 1.56 MB**.

> **Pivot safety:** meshopt/`quantize()` is deliberately not used. It rewrote node transforms and moved hinge pivots by up to 1.5 m, which I measured with the inspector diff. With Draco, all pivots are unchanged.

## 3. Model hierarchy and configured axes

**Model space:** +Y is up, the nose points to +Z, car-left is +X, and the length is 4.36 m.

**Root rotation:** the root `BodyUnderside` is rotated −90° about X, because the source was Z-up. Local axes are therefore not model axes, so every axis below is in **model space**. The runtime converts each one into the parent frame of the node it rotates.

| Part | Node (children move with it) | Pivot (model) | Hinge axis (model) | Angle | Duration |
|---|---|---|---|---|---|
| Driver door (left, +X) | `BodyDoorLColor1` (+ mirror, window, handles, interior trim) | (1.089, 0.643, 0.998) | (1, −0.32, 0) | 68° | 1.3 s |
| Passenger door (right) | `BodyDoorRColor1` | (−1.087, 0.643, 0.998) | (1, 0.32, 0) | 68° | 1.3 s |
| Hood (front clamshell; carries headlights) | `BodyHood` | (0, 0.176, 2.379) | (1, 0, 0) | 48° | 1.4 s |
| Trunk (rear clamshell; carries tail lamps and signals) | `BodyRearPanelsColor1` | (0, 0.423, −1.929) | (1, 0, 0) | −42° | 1.4 s |

- **Doors:** scissor/butterfly doors. The axis is tilted so the rear of the door rises and swings outward, which matches Khronos's reference screenshots.
- **Wheels:**
  - The `WheelFront{L,R}` and `WheelRear{L,R}` groups have their pivots at the wheel centres. They also carry baked spin rotations of 45–120°.
  - At runtime each wheel gets a model-aligned **steer pivot** (rotated about model Y). A **spin pivot** sits inside it, ready for rolling animation later.
  - Front wheels follow Ackermann geometry (wheelbase and track measured from the wheel pivots) with a maximum of 30°.
- **Steering wheel:**
  - Parts: `InteriorSteeringWheel01–04` and `InteriorSteeringEmblem`.
  - The pivot and column axis are **computed** by fitting a plane (PCA) to the rim vertices, so they are not guessed. The axis points toward the driver, so a positive angle turns the wheel counter-clockwise from the driver's view.
  - The steering wheel turns 9° for every 1° of road-wheel angle.
- **Lamps:**

  | Lamp | Nodes |
  |---|---|
  | Headlights | `BodyHeadlightsL/R` |
  | Tail lights | `BodyTaillights` |
  | Left indicators | `BodyTurnsignalsRearL` + `BodyHeadlightsIndL` |
  | Right indicators | `BodyTurnsignalsRearR` + `BodyHeadlightsIndR` |
  | Dashboard | `InteriorSteeringDash` (emissive display texture) |

- **Interior:**
  - **Central driving position**, McLaren-F1 style: the driver seat is on the centreline and two passenger seats sit behind it.
  - **Eye point:** (0, 0.96, 0.50). The driver headrest front is at z ≈ 0.23, measured, and the roof liner is at y ≈ 1.12.
  - **Entry path:** approach point (2.3, 1.02, 0.55), then a waypoint at (0.95, 0.98, 0.72) in front of the left passenger seat, so the camera does not pass through its headrest.

All of this lives in `src/config/models/carconcept.ts`. Types are in `src/config/carModel.ts`.

## 4. Architecture

```
src/config/carModel.ts                 CarModelDefinition (parts, axes, lamps, wheels, interior, hotspots)
src/config/models/carconcept.ts        mapping for this model (data only)
src/scene/vehicles/interaction/
  CarPartRegistry.ts   resolves nodes → hinge/steer/spin rigs, per-car lamp materials, localized lights,
                       hotspot anchors, capabilities; fully reversible dispose()
  CarController.ts     facade per car instance: update(), isSettled(), snapshot(), toWorld()
  DoorController.ts    continuous progress per part → interruption-safe, sine-eased, frame-rate independent
  SteeringController.ts  critically damped spring (sub-stepped), Ackermann, steering-wheel sync
  LightingController.ts  head/tail/dashboard/cabin with ~150 ms fades + localized lights
  IndicatorController.ts 1.5 Hz / 55 % duty, hazard override + restore, wall-clock driven
  CarInteractionSystem.tsx  React glue: frame loop + 3D hotspots
src/scene/camera/CameraRig.tsx          + 'interior' mode, enter/exit waypoint flights, proximity focus
src/scene/camera/proximity.ts           "near and looking at a car" detection with hysteresis
src/store/useShowroomStore.ts           per-car CarState (isolated by id), enter/exit commands, nearbyCarId
```

Design properties:
- **Per-car isolation:**
  - Every interactive car instance clones its own materials.
  - Lamp groups clone again per group, so the left and right signals never share a material.
  - Interaction state is keyed by car id.
- **Fixed light count:**
  - Each car has 1 head beam, 1 tail glow and 1 cabin light. They exist permanently and only their intensity changes, so toggling never triggers a shader recompile.
- **Wall-clock timing:**
  - Door, steering and indicator timing uses `performance.now()`, so on slow or stalling GPUs durations and blink frequency stay correct.
- **Phase 3:**
  - Another car only needs a `CarModelDefinition` and `model:` set in `src/config/vehicles.ts`. No code changes are required.

## 5. Supported interactions (car 1)

| Feature | Status | Notes |
|---|---|---|
| Driver door, passenger door | ✅ | Real hinged rotation |
| Hood (front clamshell) | ✅ | |
| Trunk (rear clamshell) | ✅ | |
| Rear doors | ❌ disabled | Two-door body; the control is disabled with the reason in its tooltip |
| Headlights | ✅ | Emissive lens + localized spot beam |
| Tail lights | ✅ | Emissive + small red glow light |
| Dashboard | ✅ | The model's own instrument display texture |
| Cabin light | ✅ | Localized point light. The model has no dome-lamp mesh, so there is no lens |
| Left / right indicators, hazard, off | ✅ | Front and rear of a side blink together at 1.5 Hz. Hazard restores the previous side when turned off |
| Steering left / right / centre | ✅ | Front wheels about their own axes, Ackermann, synced steering wheel. Rear wheels never steer |
| Enter car / exit car / Esc | ✅ | Opens the driver door, flies in along the waypoints, look-around (yaw ±115°, pitch −55…+30°, scroll zoom 38–78° FOV). Exit reverses the path; if the door was closed while inside, it opens for the exit and closes again |
| Reset interactions | ✅ | |
| 3D hotspots (the only car UI) | ✅ | 14 dots, each next to what it controls: both doors, hood, trunk, headlights (inner headlight), tail lights (tail bar), left/right indicator (rear signal lenses), hazard (centre rear), dashboard (instrument display), cabin light (under the roof), steer left/right (front wheels; press again to centre), enter car. They follow moving parts |
| State preserved across modes | ✅ | Explore, inspect and interior all read the same store state |

## 6. Late additions (owner feedback during Phase 2)

- **Lighting:**
  - New default preset **Night**: moonlit golf-course HDRI (Poly Haven `moonlit_golf`, CC0) with everything beyond the glass at **0.04** visibility (backdrop, exterior materials, IBL share, outdoor lamps); `exterior.visible: false` in the preset removes the outside entirely. Glass interior reflections were toned down to ~9 % (`glass.reflection #55575b`); so almost nothing is visible beyond the glass; spotlights above the cars reduced (110 → 60). **Brighter interior**: The interior gets a virtual-room ceiling glow, broad light panels in the IBL, a stronger hemisphere fill, LEDs and spots.
  - Golden Hour remains available as a preset.
- **Glass reflections:**
  - A static **reflection probe** at the room centre captures the real interior into a cube map. It recaptures on load and when vehicles or the preset change.
  - All glazing (facades, entrance doors, meeting room) has an additive, **box-projected** reflection layer, so the windows mirror the lit showroom with correct parallax.
- **Floor:** procedural large-format **polished porcelain tiles**, 120×120 cm, in a warm greige with a matte grout roughness map. It has stronger, sharper real-time reflections. The concrete texture has been removed.
- **Walk-up interaction:**
  - Walking up to an interactive car (≤ 6.8 m and looking within 32°) focuses it and the option dots appear on the car, without entering inspect mode.
  - Hysteresis keeps the focus until 8.2 m or 55°.
- **Control pop-up removed** (owner decision): the 3D option dots on the car are the only car UI, on desktop and mobile. Every option has its own dot next to the part it controls (see §5).
- **Mobile (touch):**
  - The HUD is minimal: option dots on the car, the walk joystick, a compact top bar, and an exit button while seated. The info panel, vehicle selector and hints are hidden.
  - **Landscape is mandatory**: portrait shows a rotate overlay.
  - **Fullscreen:**
    - Requested as soon as the showroom has loaded.
    - Browsers only allow fullscreen from a user gesture, so if it is refused it happens on the first touch anywhere.
    - Landscape orientation is locked where supported (Android). iOS Safari has no element fullscreen or orientation lock, so only the rotate overlay applies there.
- **Fix:** Argento GT appeared to float above its platform.
  - **Cause:** non-precise bounding boxes of the rotated wheel nodes.
  - **Fix:** a precise bounding box. The lowest tyre point now measures y = 0.160, exactly the platform top.
- **Interior camera:** in-car **EXIT button floats above the steering wheel** (model-space anchor `interior.exitButton`), on all devices; Esc still works. Touch look-around fixed: drag deltas now come from `clientX/Y` (touch pointer events report `movementX = 0`) and the whole app sets `touch-action: none` (the browser previously cancelled the drag with `pointercancel`). This also fixes touch look-around in walk mode.
- **Branding:** "Motor Gallery" → **"Car Showroom"**.
- **Assets:** the 11.8 MB source GLB moved out of `public/` into `assets-src/`, so deployed assets went from 22 MB to 11 MB.

## 7. Tests

**Unit tests** (Vitest, `npm test`, about 1.5 s). There are 27 tests in `tests/unit/`, running against a synthetic model with the same node names, pivots and −90° root rotation as the GLB. They cover:
- **Hinges:** for all 4 parts, the pivot stays fixed, the configured angle is reached, and the part closes again.
- **Doors:** a mid-way reversal has no jump, the result is the same at 10 and 120 fps, and the door swings outward.
- **Steering:** Ackermann geometry, steering-wheel sync and axis direction, wheels turn about their centres, right/centre/no rear steer, and stability at 2 fps.
- **Lighting:** only the configured lamps light, and localized lights follow.
- **Indicators:** 1.5 Hz with 55 % duty starting lit, front and rear in one group, hazard sync and restore, and off.
- **Registry:** dispose restores the hierarchy and materials, the controller can be rebuilt (StrictMode), and materials stay isolated per instance.
- **Store:** parts, indicator rules, steering clamp, reset, enter/exit commands, and focus selection.
- **Proximity:** enter/exit and hysteresis.
- **Collisions:** platforms and room bounds.
- **Plane fit:** recovers the normal of a tilted ring.

**End-to-end tests** (`npm run test:e2e -- <url>`, Playwright with a real GPU, `tests/phase2.e2e.mjs`):
- **What they check:** 50 checks using the real UI buttons, with scene-level and pixel-level assertions:
  - node world transforms and hinge pivots;
  - emissive and light intensities;
  - per-frame continuity of an interrupted door;
  - blink edges on the 667 ms grid;
  - headlight, tail-light and amber indicator pixels in the rendered image;
  - camera at the eye point inside the cabin;
  - exterior restored and state preserved after exit;
  - Esc exit with a closed door;
  - reset;
  - no console errors.
- **Result:** **50/50 on three consecutive runs** against the production build, before the late additions in §6.
- **When to run:** by agreement with the owner, only before larger deploys. They were **not** re-run after §6.
- **Needs updating before the next run:** the suite clicks the control pop-up buttons (`data-control=…`), which were removed. It must be switched to the hotspots (`data-hotspot=…`) and store actions.
- **Reliability:** the test machine (integrated GPU, headless) shows GPU/compositor stalls of 0.5–3 s with no main-thread long tasks. Timing-sensitive checks therefore wait for state to settle and retry only when their measurement precondition fails.

## 8. Known limitations

- **Car 1 is no longer a coupé.** It is a mid-engine concept with scissor doors and a central driving position, chosen because it is the only authorized model with separable, correctly pivoted doors. Cars 2 and 3 are still single-mesh Ferraris with no interactions (Phase 3).
- **Hinge kinematics.** Door hinges are single-axis rotations. Real scissor doors often use multi-link kinematics, so the lower front edge of the door moves forward about 13 cm. It stays clear of the fender visually.
- **Front indicators** are the outer headlight segments (switchback style), not separate lenses.
- **Cabin light** is a light only. There is no dome-lamp mesh in the model.
- **Static reflection probe.** It does not update while doors or the steering move, so glass reflections show the state at the last capture.
- **Open item:** a faint bright arc on the floor near the start view (lower left) was seen once in a screenshot. Isolation was inconclusive because the headless canvas did not re-render during the check, so it needs a visual check on a real display.
- **Pointer lock and hotspots.** While pointer lock is active, the HTML hotspots cannot be clicked. Press Esc first, or click the car to inspect it.
- **Mobile.** There is no rolling-wheel or drive animation, by design.

## 9. If a future model needs pivot or geometry work (Blender recipe)

1. Import the GLB in Blender 4.x.
2. **Pivots.** For each moving part, select it and set the 3D cursor on the hinge line (snap to the hinge vertices). Then use *Object → Set Origin → Origin to 3D Cursor*.
3. **Separating parts.** If a part is merged into the body, enter Edit Mode, select its faces (L for linked), then press *P → Selection*. Rename the new object.
4. **Hierarchy.** Parent child meshes (window, mirror, trim) to the part with Ctrl+P → *Object (Keep Transform)*.
5. **Apply scale** (Ctrl+A → Scale), but keep rotations if the model relies on them.
6. **Export** as glTF Binary with *+Y Up*. Do not apply modifiers that merge meshes.
7. **Verify** with `node scripts/inspect-model.mjs <file>`, put the pivots and axes into a `CarModelDefinition`, and run `npm test`.

## 10. Commands

```bash
npm run dev            # http://localhost:3000
npm test               # unit tests (fast)
npm run test:e2e -- http://localhost:3000   # E2E (before larger deploys)
npm run build && npm start
node scripts/inspect-model.mjs public/models/carconcept.glb --filter Door
node scripts/prepare-carconcept.mjs
```

Phase 3 was not started.

## 11. Follow-up: interactions on all three cars

By owner decision the two Ferraris (cars 2 and 3) are kept and given **every interaction their model supports**:

- **Mapping:** `src/config/models/ferrari458.ts` (verified with the inspector; dump in `docs/models/ferrari.inspect.json`). Model space differs from CarConcept — nose at **−Z**, car-left at −X, left-hand drive — so `CarModelDefinition` gained `forwardZ` (steering-wheel axis direction, interior look direction and entry heading follow it).
- **Preparation:** `scripts/prepare-ferrari.mjs` splits the front LED mesh `leds` into `ledsL`/`ledsR` (by model-space X via the shared `scripts/lib/split-by-side.mjs`, which now uses the node's world matrix because `leds` sits under a parent rotated −90° about Y). Source kept in `assets-src/models/ferrari.source.glb`.
- **Supported on the Ferraris:** steering (Ackermann front wheels + steering wheel), headlights (`lights`), tail lights (`brakes`), left/right/hazard turn signals (front LED corners), dashboard light (shift-light LEDs on the steering wheel), cabin light, ENTER/EXIT car — open top, entry over the driver side (`entryDoor` is optional), EXIT floats above the steering wheel.
- **Not supported (single body mesh):** doors, hood, trunk; rear turn signals (no rear indicator lenses in the model). These have no dots.
- **Headlight beams on the floor:** each car's headlight spot now throws a visible, even light pool ahead of the car onto the platform and floor (linear decay, aimed ~10 m ahead, no shadows; one light per car, so light count is unchanged).
- **Tests:** `tests/unit/model-defs.test.ts` checks that every node referenced by both mappings exists in the prepared GLBs, that every option has a hotspot, that headlight beams point forward and down, and that all three showroom cars are interactive (36 unit tests).

## 12. Follow-up: homepage, exit, loading

- **Routes:** `/` is a homepage (cinematic night render of the showroom as background — rendered from our own scene, `public/home/hero.jpg` — logo and **ENTER SHOWROOM**). The 3D showroom lives at **`/showroom`**. The homepage prefetches the HDR, both GLBs and the Draco decoder in the background.
- **Mobile fullscreen:** the ENTER click is a user gesture, so fullscreen + landscape lock (where supported) are requested right there, before navigating.
- **Exit showroom:** icon-only button at the end of the top bar → back to the homepage. Leaving resets the per-visit session (loader, camera mode, selection) so re-entering starts clean; car interaction state is kept.
- **"Lights take a few seconds to switch on" — fixed.** Measured cause: a load waterfall (textures → then the HDR → then models via nested Suspense) let the loader finish while the HDR was still downloading, so the scene appeared dark and brightened ~2–3 s later; shaders also compiled progressively after reveal, and the auto-quality governor started judging during that compile. Fixes: all critical assets are **preloaded in parallel**; the loader now waits for **lighting ready** (HDR + interior environment captured) and **shader warm-up** (`gl.compileAsync`); auto-quality starts only after the reveal. Measured on the production build: brightness is constant from the moment the loader disappears.
- **Headlight beams** now cast shadows (the platform blocks the beam, so no light "from under" the podium), originate just ahead of the nose, and are slightly softer. **Overhead car spots** reduced (60 → 30) because they were too bright from the driver seat.
- **E2E:** the suite now opens `/showroom`; it still needs switching from the removed control pop-up to the hotspots before the next run (see §7).

## 13. Follow-up: faster lighting start, headlight pool, podium

- **Why the showroom took long to light up (measured, production, cold start):** almost all of the time was **shader compilation**, not downloads. The first rendered frame compiled ~40 programs synchronously (≈8 s blocked on the test iGPU), and every lit shader contained all **17 lights** in the scene: after all three cars became interactive, each car had its own head beam (with shadow), tail glow and cabin light.
- **Fixes:**
  - **Shared vehicle light pool** (`src/scene/vehicles/interaction/VehicleLightPool.tsx`): 2 shadowed head beams, 1 tail glow, 1 cabin light, assigned per frame to the cars that request them (priority: occupied car → focused/selected car → nearest). Lamp glow stays per car. Scene lights 17 → 11.
  - **No rendering until shaders are compiled:** the Canvas runs with `frameloop="never"` until `gl.compileAsync` (parallel driver compilation) has compiled every program — started as soon as the room and all cars are mounted — so the page never freezes and nothing pops in.
  - **Night preset skips the HDR** entirely (sky contributes 0 to reflections), saving a 1.7 MB download and its PMREM processing.
- **Result:** time to a fully lit, revealed showroom 13.3 s → **8.4 s** on the (slow, integrated) test GPU; shader compile 11.4 s → 6.4 s. Faster GPUs scale down proportionally.
- **Headlight pool:** beams aimed ~2.5 m ahead with a wider cone, so the light pool starts right in front of the car on the podium and continues onto the floor.
- **Podium light −50 %:** new preset field `platformLed` (0.5 at night) scales the platform LED edge and floor glow.
