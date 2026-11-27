/**
 * Test-drive configuration: which showroom car can be driven, its vehicle
 * dynamics data and the test track layout. Pure data — the simulation lives in
 * src/drive/physics.ts, the track builder in src/drive/track.ts.
 */

/** Showroom vehicle id offered for the test drive (Rosso Corsa · Ferrari 458 Italia). */
export const DRIVE_CAR_ID = 'rosso';

export const isDrivable = (id: string | null | undefined) => id === DRIVE_CAR_ID;

export interface DriveSpec {
  /** kg, with driver and fuel */
  mass: number;
  /** yaw moment of inertia (kg·m²) */
  inertia: number;
  /** centre-of-gravity height (m) — longitudinal load transfer */
  cgHeight: number;
  /** share of static weight on the front axle (mid-engine: rear-biased) */
  frontWeight: number;
  /** engine torque curve: [rpm, Nm] pairs, linear in between */
  torque: [number, number][];
  idleRpm: number;
  redline: number;
  /** forward gear ratios (1st … nth) */
  gears: number[];
  reverseRatio: number;
  finalDrive: number;
  drivetrainEfficiency: number;
  upshiftRpm: number;
  downshiftRpm: number;
  /** seconds of torque cut per gear change */
  shiftTime: number;
  /** peak tyre friction coefficient, front / rear */
  muFront: number;
  muRear: number;
  /** rear grip multiplier while the handbrake is pulled */
  handbrakeGrip: number;
  /** total brake force at full pedal (N), split front/rear by `brakeBias` */
  brakeForce: number;
  brakeBias: number;
  /** aerodynamic drag F = k·v² (N per (m/s)²) */
  dragK: number;
  /** downforce F = k·v² (N per (m/s)²), split evenly front/rear */
  downforceK: number;
  /** rolling resistance (N per m/s) */
  rollingK: number;
  /** maximum road-wheel steering angle at standstill (deg) */
  maxSteerDeg: number;
  /** maximum steering angle at high speed (deg) — speed-sensitive steering */
  highSpeedSteerDeg: number;
  /** speed (m/s) at which `highSpeedSteerDeg` is reached */
  highSpeedSteerAt: number;
  /** steering speed (rad/s at the road wheels) */
  steerRate: number;
}

/**
 * Ferrari 458 Italia — public figures (4.5 L V8, 570 CV @ 9000 rpm, 540 Nm @ 6000 rpm,
 * 7-speed DCT, ~1485 kg with driver, 42/58 weight distribution, 325 km/h).
 * Drag and grip are tuned so the simulated car matches 0–100 ≈ 3.2 s and ~325 km/h.
 */
export const FERRARI_458_DRIVE: DriveSpec = {
  mass: 1485,
  inertia: 2100,
  cgHeight: 0.45,
  frontWeight: 0.42,
  torque: [
    [800, 260],
    [2000, 360],
    [3500, 460],
    [6000, 540],
    [8000, 515],
    [9000, 450],
    [9400, 380],
  ],
  idleRpm: 900,
  redline: 9200,
  gears: [3.08, 2.19, 1.63, 1.29, 1.03, 0.84, 0.69],
  reverseRatio: 2.9,
  finalDrive: 4.44,
  drivetrainEfficiency: 0.88,
  upshiftRpm: 8700,
  downshiftRpm: 4200,
  shiftTime: 0.12,
  muFront: 1.2,
  muRear: 1.28,
  handbrakeGrip: 0.45,
  brakeForce: 19000,
  brakeBias: 0.62,
  dragK: 0.4,
  downforceK: 0.35,
  rollingK: 14,
  maxSteerDeg: 32,
  highSpeedSteerDeg: 5,
  highSpeedSteerAt: 65,
  steerRate: 1.6,
};

/**
 * Track layout: closed Catmull-Rom loop through these (x, z) points, in metres.
 * "Giro di Vallemira" — a country road in the spirit of the classic Italian
 * road races: through the village on the main straight, between dry-stone
 * walls, cypress avenues and olive groves. ~1.7 km, tightest bend r ≈ 34 m,
 * separate stretches stay ≥ 95 m apart (walls never overlap).
 */
export const TRACK = {
  name: 'Giro di Vallemira',
  points: [
    [-160, 0],
    [90, 0],
    [170, 25],
    [215, 95],
    [205, 175],
    [150, 215],
    [95, 190],
    [55, 140],
    [0, 130],
    [-35, 170],
    [-25, 240],
    [20, 300],
    [10, 370],
    [-60, 400],
    [-150, 385],
    [-215, 330],
    [-235, 250],
    [-275, 180],
    [-290, 100],
    [-255, 35],
  ] as [number, number][],
  /** asphalt width (m): a two-lane country road */
  width: 10,
  /** kerb width (m), painted on the tight bends only */
  kerbWidth: 1.0,
  /** distance from the centreline to the dry-stone walls (m) */
  wallOffset: 10.5,
  /** corners tighter than this radius (m) get kerbs */
  kerbRadius: 70,
  /** the car starts this many metres behind the start/finish line */
  gridOffset: 18,
};
