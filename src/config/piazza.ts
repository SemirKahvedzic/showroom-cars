/**
 * Open-air showroom: an Italian town square at sunset (modelled after the
 * Vallemira piazza reference video). Pure data — every scene element, collider
 * and camera limit is derived from these numbers. Units: metres, origin = square
 * centre, +Y up. The visitor enters at +Z and looks toward the church at −Z.
 */
import type { Vec2, Vec3 } from './showroom';

/** Facade line of the buildings that enclose the square. */
export const SQUARE = { minX: -34, maxX: 34, minZ: -25, maxZ: 25 } as const;

/** Barrier ring around the exhibition area (the visitor walks inside it). */
export const BARRIER_RING = { minX: -24, maxX: 24, minZ: -15, maxZ: 17 } as const;

/** Red carpet under each car (centred on the car, aligned with its yaw). */
export const CARPET = { length: 6.0, width: 3.6, height: 0.025 } as const;

/** Stage with truss roof, LED wall and branded backdrop (faces `yaw`). */
export const STAGE = {
  position: [-17.5, -9] as Vec2,
  /** yaw: the stage front faces the square centre */
  yaw: Math.atan2(17.5, 9),
  width: 11,
  depth: 6.5,
  deck: 1.1,
  trussHeight: 7.4,
};

/**
 * Everything the stage occupies, in its local frame (+Z = front, toward the square):
 * deck, truss towers, canopy overhang, front stairs and the flown speakers.
 * Used to keep the orbit camera out of the stage.
 */
export const STAGE_BOX = {
  halfX: STAGE.width / 2 + 0.35 + 0.65,
  zMin: -(STAGE.depth / 2 + 0.35 + 0.7),
  zMax: STAGE.depth / 2 + 0.3 * 5 + 0.35,
  height: STAGE.trussHeight + 1.7,
};

/** Romanesque church with a striped marble facade, centred on the back side. */
export const CHURCH = { x: 0, width: 19, height: 23, depth: 14 } as const;

/** Tiered stone fountain in front of the church (outside the barriers). */
export const FOUNTAIN = { position: [0, -20] as Vec2, radius: 3.6 } as const;

export type TreeKind = 'pine' | 'cypress' | 'palm' | 'olive';

/**
 * Trees between the barriers and the buildings: [x, z, kind, height m].
 * Real-world sizes — all stay below the eaves (buildings are 11–18 m tall):
 * stone pine 8–10 m, Italian cypress 9–10.5 m, Canary palm 6.5–7.5 m, potted olive ≈3 m.
 */
export const TREES: [number, number, TreeKind, number][] = [
  [-29, -19.5, 'pine', 9.5],
  [29, -18.5, 'pine', 9],
  [-29.5, 20.5, 'pine', 8.5],
  [29.5, 19.5, 'pine', 10],
  [-12.5, -22, 'cypress', 10.5],
  [12.5, -22, 'cypress', 10],
  [-16.5, -22, 'cypress', 9],
  [16.5, -22, 'cypress', 9.5],
  [-17, 21.8, 'palm', 7.2],
  [17, 21.8, 'palm', 6.6],
  [-29.5, 12.5, 'palm', 7.5],
  [29.5, -13.5, 'palm', 7],
  [-26.6, -11, 'olive', 3.1],
  [26.6, 12, 'olive', 3.3],
  [-26.6, 9, 'olive', 3],
  [26.6, -6, 'olive', 3.2],
];

/** Café umbrellas + tables between the barriers and the buildings. */
export const CAFES: Vec2[] = [
  [29.5, -9],
  [29.5, -3],
  [29.5, 3],
  [29.5, 9],
  [-29.5, -4],
  [-29.5, 2],
  [-29.5, 8],
  [-10, 21.5],
  [10, 21.5],
];

/** Strings of little flags across the square: endpoints [x, y, z]. */
export const BUNTING: [Vec3, Vec3][] = [
  [[-34, 10.5, -10], [34, 11, -6]],
  [[-34, 10, 0], [34, 10.5, 2]],
  [[-34, 11, 9], [34, 10, 11]],
  [[-20, 11.5, -25], [-34, 10.5, 16]],
  [[20, 11.5, -25], [34, 10.5, 16]],
];

/** Flagpoles with waving flags: [x, z, kind]. */
export const FLAGPOLES: [number, number, 'brand' | 'italy'][] = [
  [-24.6, -15.6, 'italy'],
  [24.6, -15.6, 'brand'],
  [-24.6, 17.6, 'brand'],
  [24.6, 17.6, 'italy'],
  [-5, 17.8, 'brand'],
  [5, 17.8, 'brand'],
];

/** Wind: gentle breeze with slow gusts (shared by bunting and flags). */
export const WIND = { strength: 1, gustPeriod: 9 };

/** Branding printed on barriers, stage and press walls (swap for real artwork later). */
export const BRAND = {
  title: 'XPERIENCE',
  host: 'SOLARE',
  colors: { blue: '#1d3364', red: '#d4262c', white: '#f4f2ee' },
};

/** Facade colour palette (sun-faded Tuscan plaster: ochre, peach, cream, salmon, terracotta). */
export const FACADE_COLORS = ['#e9b77a', '#f1c9a0', '#dc9670', '#f2dcb4', '#e7a688', '#f0c486', '#cf8462', '#efd2a2'];

/** Walkable area for the visitor (inside the barrier ring). */
export const WALK_BOUNDS = {
  minX: BARRIER_RING.minX + 0.6,
  maxX: BARRIER_RING.maxX - 0.6,
  minZ: BARRIER_RING.minZ + 0.6,
  maxZ: BARRIER_RING.maxZ - 0.6,
} as const;
