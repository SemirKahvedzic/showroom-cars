# Aurum Car Showroom: 3D Car Showroom

This is an interactive WebGL luxury car showroom built with Next.js, React Three Fiber and three.js. You can walk through the gallery (WASD and mouse) and click any of the three cars to orbit around it.

```bash
npm install
npm run dev      # http://localhost:3000 (homepage) → /showroom
npm run build    # production build (Vercel-ready, zero config)
```

- Phase 1 report, test results and the Phase 2 handoff: [`docs/PHASE_1_COMPLETED.md`](docs/PHASE_1_COMPLETED.md)
- Asset sources and licenses: [`public/assets/ASSET_MANIFEST.md`](public/assets/ASSET_MANIFEST.md)

**Controls:**

| Input | Action |
|---|---|
| WASD | Walk |
| Shift | Run |
| Drag | Look around |
| Click empty space | Mouse-look (pointer lock) |
| Click a car or press 1–3 | Inspect |
| Esc | Back to Explore |
| R | Reset camera |
| F | Fullscreen |
| Q | Render quality |
| H | Help |

## Test drive (`/drive`)

Inspect **Rosso Corsa** (Ferrari 458 Italia) and press **TEST DRIVE** to drive it on the *Aurum Ring*, a procedural 1.1 km circuit with kerbs, barriers, a start gantry and lap timing (your best lap is kept in localStorage).

- Vehicle dynamics (`src/drive/physics.ts`): a bicycle model with tyre slip curves, load transfer, friction circles, ABS, and traction and stability control. It also models the 458's torque curve, an automatic 7-speed gearbox, drag and downforce. It runs in fixed 240 Hz steps. Data is in `src/config/drive.ts`.
- Track (`src/drive/track.ts`, `src/scene/drive/`): a closed Catmull-Rom centreline. The road, kerbs, walls, scenery and the HUD map are all generated from it.
- It reuses the showroom car rig, so the wheels steer and spin, the steering wheel turns and the brake lights and headlights work. The engine and tyre sound are synthesized with Web Audio.

| Input | Action |
|---|---|
| W / ↑ · S / ↓ | Throttle · brake (hold at a standstill to reverse) |
| A D / ← → | Steer |
| Space | Handbrake |
| C | Camera: chase, far chase, cockpit, bonnet |
| R | Put the car back on the track |
| L · M · T | Headlights · mute · traction/stability control |
| Esc / P | Pause menu (restart, back to the showroom) |
| Gamepad | Stick to steer, RT/LT for throttle and brake, A for handbrake, Y for camera, X to reset |

Touch devices get on-screen pedals and steering buttons.

Car model: “Ferrari 458 Italia” by vicent091036, CC-BY 4.0. Textures and HDRI: Poly Haven (CC0).
