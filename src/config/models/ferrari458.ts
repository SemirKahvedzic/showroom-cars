import type { CarModelDefinition } from '../carModel';

/**
 * three.js example "Ferrari 458 Italia" (vicent091036, CC-BY 4.0), prepared by
 * scripts/prepare-ferrari.mjs (front LEDs split per side). Verified with
 * scripts/inspect-model.mjs (docs/models/ferrari.inspect.json):
 *   model space: +Y up, nose toward −Z, car-left = −X (left-hand drive), length 4.53 m.
 *   wheel_f{l,r}  pivots (−0.843 / 0.829, 0.36, −1.155) — wheel centres
 *   steering_wheel pivot (−0.346, 0.799, −0.346)
 *   driver headrest front face z ≈ 0.27, top y ≈ 1.10 (measured)
 * The body is a single mesh: no doors, hood or trunk → those stay unsupported.
 */
export const FERRARI_458: CarModelDefinition = {
  id: 'ferrari458',
  url: '/models/ferrari.glb',
  credit: {
    text: '“Ferrari 458 Italia” by vicent091036',
    href: 'https://sketchfab.com/models/57bf6cc56931426e87494f554df1dab6',
    license: 'CC-BY 4.0',
  },
  forwardZ: -1,
  lengthMeters: 4.534,
  paintMaterials: ['Body_Color'],
  glassMaterials: ['Glass_Gray'],
  parts: {},
  actionHotspots: {
    headlights: { position: [-0.5, 0.66, -1.9] }, // left projector headlight
    taillights: { position: [-0.55, 0.92, 2.17] }, // left tail lamp
    hazard: { position: [0, 0.95, 2.18] }, // centre rear
    indicatorLeft: { position: [-0.9, 0.72, -1.55] }, // front-left LED corner
    indicatorRight: { position: [0.9, 0.72, -1.55] }, // front-right LED corner
    dashboard: { position: [-0.346, 0.86, -0.3] }, // shift-light LEDs on the steering wheel
    cabin: { position: [0.3, 0.98, -0.1] }, // passenger side of the cabin
    steerLeft: { position: [-1.2, 0.4, -1.155] }, // front-left wheel
    steerRight: { position: [1.2, 0.4, -1.155] }, // front-right wheel
    enter: { position: [-0.75, 1.35, 0.05] }, // above the driver side
    drive: { position: [0.2, 1.75, 0.55] }, // floating above the rear deck
  },
  notes: [
    'Turn signals are front-only (LED corners); the model has no rear indicator lenses.',
    'Dashboard light = shift-light LEDs on the steering wheel (no instrument display mesh).',
  ],
  unsupported: [
    { id: 'doors', label: 'Doors', reason: 'The body is a single mesh — no separate doors.' },
    { id: 'hood', label: 'Hood', reason: 'No separate hood mesh.' },
    { id: 'trunk', label: 'Trunk', reason: 'No separate trunk mesh.' },
    { id: 'rearDoors', label: 'Rear doors', reason: 'Two-door body.' },
  ],
  wheels: {
    nodes: { fl: 'wheel_fl', fr: 'wheel_fr', rl: 'wheel_rl', rr: 'wheel_rr' },
    maxSteerDeg: 32,
    steerDurationMs: 900,
  },
  steeringWheel: {
    // rim, spokes, hub and wheel-mounted LEDs (the column stays fixed)
    nodes: ['steering_carbon', 'steering_centre', 'steering_leather', 'steering_metal', 'steering_red_lights', 'steering_trim'],
    ratio: 9,
  },
  lamps: {
    head: { nodes: ['lights'], onIntensity: 5, color: '#e9f1ff' },
    tail: { nodes: ['brakes'], onIntensity: 3.5, color: '#ff1a10' },
    indicatorLeft: { nodes: ['ledsL'], onIntensity: 6, color: '#ff8a1c' },
    indicatorRight: { nodes: ['ledsR'], onIntensity: 6, color: '#ff8a1c' },
    dashboard: { nodes: ['steering_red_lights'], onIntensity: 4, color: '#ff2a12' },
  },
  addedLamps: { indicatorLeft: [], indicatorRight: [] },
  lights: {
    // origin just ahead of the nose (z min −2.27) so the body does not shadow its own beam
    // aimed ~2.5 m ahead so the light pool starts right in front of the car
    headBeams: {
      left: { position: [-0.55, 0.6, -2.35], target: [-0.85, 0, -5.1] },
      right: { position: [0.55, 0.6, -2.35], target: [0.85, 0, -5.1] },
    },
    tailGlow: { position: [0, 0.9, 2.25] },
    cabin: { position: [0, 1.0, -0.1] },
  },
  interior: {
    eye: [-0.35, 1.0, 0.1],
    // just above the steering-wheel rim (rim top ≈ y 0.96)
    exitButton: [-0.35, 1.06, -0.45],
    // convertible with no door meshes: approach from the driver side and drop in over the sill
    approach: [-2.3, 1.5, 0.0],
    path: [[-0.35, 1.32, 0.05]],
    yawLimitDeg: 115,
    pitchMinDeg: -55,
    pitchMaxDeg: 30,
    note: 'Open-top car without door meshes — you enter over the side.',
  },
};
