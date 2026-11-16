import type { CarModelDefinition } from '../carModel';

/**
 * Khronos "CarConcept" (prepared by scripts/prepare-carconcept.mjs).
 * Pivots verified with scripts/inspect-model.mjs (see docs/models/carconcept.inspect.json):
 *   model space: +Y up, nose toward +Z, car-left = +X, length 4.36 m (z −1.94…2.42).
 *   BodyDoorLColor1  pivot ( 1.089, 0.643, 0.998)  front-top door hinge, left (+X)
 *   BodyDoorRColor1  pivot (−1.087, 0.643, 0.998)  front-top door hinge, right (−X)
 *   BodyHood         pivot ( 0.000, 0.176, 2.379)  front-bottom (front-hinged clamshell; carries headlights)
 *   BodyRearPanelsColor1 pivot (0, 0.423, −1.929)  rear-bottom (rear clamshell; carries tail lamps + signals)
 *   WheelFront{L,R}  pivots at wheel centres (±0.976, 0.384, 1.485)
 *   InteriorSteeringWheel0x pivot (0.001, 0.642, 0.929) — CENTRAL driving position
 */
export const CAR_CONCEPT: CarModelDefinition = {
  id: 'carconcept',
  url: '/models/carconcept.glb',
  credit: {
    text: '“Car Concept” by Eric Chadwick / DGG (Khronos glTF Sample Assets), based on a CC0 model by Unity Fan',
    href: 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept',
    license: 'CC-BY 4.0',
  },
  forwardZ: 1,
  lengthMeters: 4.36,
  paintMaterials: ['Paint 1 Carmine'],
  glassMaterials: ['Glass'],
  parts: {
    // Scissor/butterfly doors: lateral hinge axis tilted so the rear of the door
    // rises and swings slightly outward (axis × rear-of-door → up + out).
    driverDoor: {
      label: 'Driver door',
      node: 'BodyDoorLColor1',
      axis: [1, -0.32, 0],
      openAngleDeg: 68,
      durationMs: 1300,
      hotspot: [1.12, 0.72, 0.1],
    },
    passengerDoor: {
      label: 'Passenger door',
      node: 'BodyDoorRColor1',
      axis: [1, 0.32, 0],
      openAngleDeg: 68,
      durationMs: 1300,
      hotspot: [-1.12, 0.72, 0.1],
    },
    hood: {
      label: 'Front clamshell',
      node: 'BodyHood',
      axis: [1, 0, 0],
      openAngleDeg: 48,
      durationMs: 1400,
      hotspot: [0, 0.86, 1.75],
    },
    trunk: {
      label: 'Rear clamshell',
      node: 'BodyRearPanelsColor1',
      axis: [1, 0, 0],
      openAngleDeg: -42,
      durationMs: 1400,
      hotspot: [0, 1.14, -0.85],
    },
  },
  actionHotspots: {
    // each dot sits next to the part it controls
    headlights: { parent: 'BodyHood', position: [0.5, 0.72, 2.27] }, // inner headlight segment
    taillights: { parent: 'BodyRearPanelsColor1', position: [0.3, 0.99, -1.62] }, // tail lamp bar
    hazard: { parent: 'BodyRearPanelsColor1', position: [-0.3, 0.99, -1.62] }, // centre rear
    indicatorLeft: { parent: 'BodyRearPanelsColor1', position: [0.62, 1.02, -1.3] }, // rear-left signal lens
    indicatorRight: { parent: 'BodyRearPanelsColor1', position: [-0.62, 1.02, -1.3] }, // rear-right signal lens
    dashboard: { position: [0, 0.9, 1.25] }, // instrument display (seen through the windshield)
    cabin: { position: [0, 1.02, -0.05] }, // under the roof liner
    steerLeft: { position: [1.32, 0.42, 1.48] }, // front-left wheel
    steerRight: { position: [-1.32, 0.42, 1.48] }, // front-right wheel
    enter: { position: [0.55, 1.3, 0.45] }, // above the driver-door opening
  },
  notes: ['Front turn signals use the outer segment of each headlight strip (the model has no separate front lenses).'],
  unsupported: [
    { id: 'rearDoors', label: 'Rear doors', reason: 'Two-door body — the model has no rear doors.' },
  ],
  wheels: {
    nodes: { fl: 'WheelFrontL', fr: 'WheelFrontR', rl: 'WheelRearL', rr: 'WheelRearR' },
    maxSteerDeg: 30,
    steerDurationMs: 900,
  },
  steeringWheel: {
    nodes: [
      'InteriorSteeringWheel01',
      'InteriorSteeringWheel02',
      'InteriorSteeringWheel03',
      'InteriorSteeringWheel04',
      'InteriorSteeringEmblem',
    ],
    ratio: 9,
  },
  lamps: {
    head: { nodes: ['BodyHeadlightsL', 'BodyHeadlightsR'], onIntensity: 6 },
    tail: { nodes: ['BodyTaillights'], onIntensity: 3.5 },
    // Front signals = outer 12 cm of each headlight strip (split by the prep script,
    // switchback style); rear signals = the model's own Signallight lenses.
    indicatorLeft: { nodes: ['BodyTurnsignalsRearL', 'BodyHeadlightsIndL'], onIntensity: 6, color: '#ff8a1c' },
    indicatorRight: { nodes: ['BodyTurnsignalsRearR', 'BodyHeadlightsIndR'], onIntensity: 6, color: '#ff8a1c' },
    dashboard: { nodes: ['InteriorSteeringDash'], onIntensity: 2.2 },
  },
  addedLamps: { indicatorLeft: [], indicatorRight: [] },
  lights: {
    // origin just ahead of the nose (z max 2.42) so the body does not shadow its own beam
    // aimed ~2.5 m ahead so the light pool starts right in front of the car
    headBeams: {
      left: { position: [0.56, 0.62, 2.5], target: [0.85, 0, 5.2] },
      right: { position: [-0.56, 0.62, 2.5], target: [-0.85, 0, 5.2] },
    },
    tailGlow: { position: [0, 0.9, -1.8] },
    cabin: { position: [0, 1.0, 0.15] },
  },
  interior: {
    // Driver headrest front face is at z≈0.23 (measured), roof liner at y≈1.12.
    eye: [0, 0.96, 0.5],
    // just above the steering-wheel rim (rim top ≈ y 0.81 at z 0.93)
    exitButton: [0, 0.9, 1.0],
    entryDoor: 'driverDoor',
    approach: [2.3, 1.02, 0.55],
    // Through the door opening, in front of the left passenger seat (x 0.31–0.79, z ≤ 0.45).
    path: [[0.95, 0.98, 0.72]],
    yawLimitDeg: 115,
    pitchMinDeg: -55,
    pitchMaxDeg: 30,
    note: 'Central driving position (McLaren-F1-style) — the driver sits on the centreline.',
  },
};
