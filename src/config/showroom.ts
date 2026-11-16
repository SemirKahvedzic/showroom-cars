/**
 * Showroom layout — single source of truth for architecture, furniture placement,
 * colliders and camera presets. Units are meters. Origin = floor center.
 * +X = right (feature wall / reception), -X = left (glass entrance),
 * -Z = back (glass facade facing the landscape), +Z = front (lounge side).
 */
export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

export const ROOM = { width: 34, depth: 20, height: 6 } as const;
export const BOUNDS = {
  minX: -ROOM.width / 2,
  maxX: ROOM.width / 2,
  minZ: -ROOM.depth / 2,
  maxZ: ROOM.depth / 2,
} as const;

export const EYE_HEIGHT = 1.7;
export const PLAYER_RADIUS = 0.35;

export const PLATFORM = { radius: 3.25, height: 0.16 } as const;

export const LAYOUT = {
  /** Double glass door in the left facade. */
  entrance: { z: 4.2, width: 3.2, height: 2.9 },
  /** Glass meeting room in the back-right corner. */
  meetingRoom: { minX: 13.4, maxX: BOUNDS.maxX, minZ: BOUNDS.minZ, maxZ: -4.6, height: 3.2 },
  /** Reception desk runs parallel to the right feature wall, front faces -X. */
  reception: { x: 14.1, z: 3.6, length: 5.8, depth: 0.95, height: 1.1 },
  /** Marble section of the right feature wall (z range). */
  featureWall: { minZ: -3.6, maxZ: 7.8 },
  lounge: { x: 0, z: 4.6 },
  columns: [
    [-15, -9.72],
    [-5, -9.72],
    [5, -9.72],
    [-16.72, -4.2],
    [-16.72, 1.4],
    [-16.72, 7.6],
  ] as Vec2[],
  columnSize: 0.5,
  /** Olive trees in stone planters. */
  planters: [
    { x: -5, z: -8.5, scale: 1.0 },
    { x: 5, z: -8.5, scale: 0.95 },
    { x: -15.8, z: -8.8, scale: 1.05 },
    { x: -15.85, z: 7.0, scale: 1.1 },
    { x: -15.85, z: -1.4, scale: 0.9 },
    { x: 12.4, z: 8.8, scale: 0.95 },
  ],
  planterRadius: 0.36,
  /** Linear LED ceiling strips (run along X) and track rails with spots. */
  ledStripsZ: [0.9, 7.4],
  ledStripX: [-16.2, 12.8] as Vec2,
  trackRailsZ: [-7.4, -0.8, 4.4],
  trackRailX: [-16, 12.6] as Vec2,
  ringHeight: 4.35,
  ringRadius: 2.1,
} as const;

export const START_VIEW = {
  position: [-1.5, EYE_HEIGHT, 9.25] as Vec3,
  target: [-0.5, 0.9, -4] as Vec3,
};
