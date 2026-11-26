import type { Vec2, Vec3 } from './showroom';
import type { TreeKind } from './piazza';

/**
 * The modern villa on a cliff above the sea, at sunset. One big gallery hall
 * (car on a round plinth in the middle, a boutique dressing room on the left, a
 * lounge on the right, art on the walls and on plinths) opening onto a terrace
 * with an infinity pool through three tall glass pivot doors ("portals").
 *
 * World layout: the sea is toward +Z; the house's glass front faces it.
 */

/** Interior of the hall (inner wall faces), m. */
export const HALL = { minX: -15.7, maxX: 15.7, minZ: -13.7, maxZ: 2, height: 5.4 } as const;
/** Wall thickness. */
export const WALL = 0.3;

/** Glass front (z = HALL.maxZ): the three portals into the house, centred at these x, and their opening. */
export const PORTALS = { x: [-8, 0, 8], width: 2.6, height: 3.4 } as const;

/** Terrace in front of the house (the whole site is walkable inside it). */
export const SITE = { minX: -23, maxX: 23, minZ: -16, maxZ: 17.5 } as const;
/** Infinity pool on the terrace (its sea-side edge overflows). */
export const POOL = { minX: -12, maxX: 9, minZ: 8.5, maxZ: 14, depth: 1.3 } as const;
/** Glass balustrade at the cliff edge. */
export const EDGE_Z = 16.6;

/** Argento GT on its round plinth. */
export const CAR_SPOT = { position: [0, 0.14, -6] as Vec3, rotationY: 0.6, plinthRadius: 3.6, plinthHeight: 0.14 } as const;

/** Boutique (dressing room) on the left of the hall. */
export const BOUTIQUE = {
  /** wardrobe runs: along the back wall and along the left wall */
  backRun: { x0: -15.4, x1: -6.4, z: HALL.minZ, depth: 0.62, height: 3.3 },
  leftRun: { z0: -12.6, z1: -3.2, x: HALL.minX, depth: 0.62, height: 3.3 },
  /** round display island (gold drum, marble top) with the bag and sneakers */
  island: { position: [-10.4, -7.4] as Vec2, radius: 1.15, height: 0.95 },
} as const;

/** Lounge on the right of the hall. */
export const LOUNGE = {
  sofa: { position: [11.3, -11.4] as Vec2 },
  coffeeTable: [11.3, -8.9] as Vec2,
  chair: [14.2, -6.6] as Vec2,
} as const;

/** Where the walker starts: on the terrace by the pool, looking at the glass front and its portals. */
export const VILLA_START = { position: [14.5, 1.7, 12.5] as Vec3, target: [2, 2.4, 0] as Vec3 };

/** "Gallery" menu entry / the host: in front of the paintings on the back wall. */
export const VILLA_GALLERY_VIEW = { position: [0, 1.7, -10.3] as Vec3, target: [0, 2.0, -13.7] as Vec3 };
/** The host's boutique tour. */
export const VILLA_BOUTIQUE_VIEW = { position: [-6.8, 1.7, -2.6] as Vec3, target: [-11.5, 1.3, -9] as Vec3 };
/** The host's terrace tour (looking out to sea). */
export const VILLA_TERRACE_VIEW = { position: [-3, 1.7, 5.2] as Vec3, target: [2, 0.6, 30] as Vec3 };

/** Trees around the villa: potted olives on the terrace, palms at its ends, cypresses along the sides of the house. */
export const VILLA_TREES: [number, number, TreeKind, number][] = [
  [-16.5, 4.8, 'olive', 3.0],
  [17.5, 4.6, 'olive', 3.2],
  [-20.5, 13.5, 'palm', 7.2],
  [20.6, 9.5, 'palm', 6.6],
  [-19.5, -12.5, 'cypress', 9.5],
  [-19.5, -6.5, 'cypress', 8.6],
  [-19.5, -0.5, 'cypress', 9.0],
  [19.5, -12.5, 'cypress', 9.2],
  [19.5, -6.5, 'cypress', 9.8],
  [19.5, -0.5, 'cypress', 8.8],
];

/** Sun loungers by the pool (x, z, yaw); they face the sea. */
export const LOUNGERS: [number, number, number][] = [
  [-10.5, 6.2, 0],
  [-7.6, 6.2, 0],
  [-4.7, 6.2, 0],
  [4.5, 6.2, 0],
];

/** Sun lounger footprint (x, z), m. */
export const LOUNGER_SIZE: [number, number] = [0.75, 2.0];
