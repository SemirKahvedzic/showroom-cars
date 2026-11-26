/**
 * Everything that differs between the two showroom venues — the open-air piazza
 * and the modern villa on the cliff: where the visitor may walk and what blocks
 * them, where the orbit camera may go, the start and gallery views, the light,
 * and the host's topics. Cars, art and visitors are placed per venue by their own
 * config modules (activeVehicles / activeArt / activeNpcs).
 */
import type { Vec3 } from './showroom';
import { BOUNDS, ENCLOSURE, START_VIEW } from './showroom';
import { GALLERY_VIEW } from './gallery';
import { PIAZZA_SUNSET, VILLA_SUNSET, type LightingPreset } from './lighting';
import { GUIDE_TOPICS, VILLA_TOPICS, type GuideTopic } from './guide';
import { activeVenueId, type VenueId } from './venueState';
import { BOUTIQUE, CAR_SPOT, EDGE_Z, HALL, LOUNGER_SIZE, LOUNGE, LOUNGERS, POOL, PORTALS, SITE, VILLA_GALLERY_VIEW, VILLA_START, VILLA_TREES, WALL } from './villa';

export type { VenueId };

/** 2D (XZ) obstacle for the walker. */
export type WalkCollider = { kind: 'box'; minX: number; maxX: number; minZ: number; maxZ: number } | { kind: 'circle'; x: number; z: number; r: number };

export interface VenueDef {
  id: VenueId;
  /** short name (menu) */
  name: string;
  /** line under the logo */
  tagline: string;
  /** walkable rectangle (the walker is clamped inside) */
  walk: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** walls, furniture, pool… (cars, art and visitors are added from their own configs) */
  obstacles: WalkCollider[];
  /** boxes the orbit (inspect) camera can't enter: [size, centre] */
  orbitBoxes: [Vec3, Vec3][];
  /** where the inspect camera may start its orbit (x/z rectangle) */
  inspectBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  startView: { position: Vec3; target: Vec3 };
  galleryView: { position: Vec3; target: Vec3 };
  /** label of the art panel / gallery tab */
  galleryLabel: string;
  /** where the reflection probe captures the scene for the car paint */
  probe: Vec3;
  /** half size of the sun's shadow frustum (m) */
  shadowHalf: number;
  /** haze density */
  fog: number;
  preset: LightingPreset;
  topics: GuideTopic[];
}

const box = (minX: number, maxX: number, minZ: number, maxZ: number): WalkCollider => ({ kind: 'box', minX, maxX, minZ, maxZ });

// ------------------------------------------------------------------ piazza
const PIAZZA: VenueDef = {
  id: 'piazza',
  name: 'Piazza',
  tagline: 'OPEN-AIR SHOWROOM',
  walk: BOUNDS,
  obstacles: [],
  orbitBoxes: (() => {
    const { minX, maxX, minZ, maxZ, height: H } = ENCLOSURE;
    const W = maxX - minX, D = maxZ - minZ;
    return [
      [[W + 2, 1, D + 2], [0, -0.5 + 0.15, 0]], // paving
      [[W + 2, H, 1], [0, H / 2, minZ - 0.5]], // back facades
      [[W + 2, H, 1], [0, H / 2, maxZ + 0.5]], // front facades
      [[1, H, D + 2], [minX - 0.5, H / 2, 0]], // left facades
      [[1, H, D + 2], [maxX + 0.5, H / 2, 0]], // right facades
    ] as [Vec3, Vec3][];
  })(),
  inspectBounds: BOUNDS,
  startView: START_VIEW,
  galleryView: GALLERY_VIEW,
  galleryLabel: 'OPEN-AIR GALLERY',
  probe: [0, 2.2, 6],
  shadowHalf: 42,
  fog: 0.0045,
  preset: PIAZZA_SUNSET,
  topics: GUIDE_TOPICS,
};

// ------------------------------------------------------------------ villa
const villaObstacles = (): WalkCollider[] => {
  const o: WalkCollider[] = [];
  const T = WALL;
  // house walls (outer shell), the glass front with its three portal openings
  o.push(box(HALL.minX - T, HALL.maxX + T, HALL.minZ - T, HALL.minZ)); // back
  o.push(box(HALL.minX - T, HALL.minX, HALL.minZ - T, HALL.maxZ + 0.15)); // left
  o.push(box(HALL.maxX, HALL.maxX + T, HALL.minZ - T, HALL.maxZ + 0.15)); // right
  const half = PORTALS.width / 2;
  const edges = [HALL.minX - T, ...PORTALS.x.flatMap((x) => [x - half, x + half]), HALL.maxX + T];
  for (let i = 0; i < edges.length; i += 2) o.push(box(edges[i], edges[i + 1], HALL.maxZ - 0.12, HALL.maxZ + 0.12));
  // fences from the house's front corners to the terrace edges: no walking round the sides or behind
  o.push(box(SITE.minX - 1, HALL.minX - T, HALL.maxZ + 0.1, HALL.maxZ + 0.34));
  o.push(box(HALL.maxX + T, SITE.maxX + 1, HALL.maxZ + 0.1, HALL.maxZ + 0.34));
  // boutique: wardrobe runs and the display island
  const b = BOUTIQUE;
  o.push(box(b.backRun.x0, b.backRun.x1, b.backRun.z, b.backRun.z + b.backRun.depth));
  o.push(box(b.leftRun.x, b.leftRun.x + b.leftRun.depth, b.leftRun.z0, b.leftRun.z1));
  o.push({ kind: 'circle', x: b.island.position[0], z: b.island.position[1], r: b.island.radius + 0.15 });
  // lounge: sofa, coffee table, lounge chair + ottoman, media cabinet
  o.push(box(LOUNGE.sofa.position[0] - 2.5, LOUNGE.sofa.position[0] + 2.5, LOUNGE.sofa.position[1] - 0.6, LOUNGE.sofa.position[1] + 0.55));
  o.push({ kind: 'circle', x: LOUNGE.coffeeTable[0], z: LOUNGE.coffeeTable[1], r: 0.75 });
  o.push({ kind: 'circle', x: LOUNGE.chair[0], z: LOUNGE.chair[1], r: 0.7 });
  o.push(box(HALL.maxX - 0.55, HALL.maxX, -6.0, -3.2));
  // the car's plinth
  o.push({ kind: 'circle', x: CAR_SPOT.position[0], z: CAR_SPOT.position[2], r: CAR_SPOT.plinthRadius - 0.6 });
  // terrace: pool, loungers, trees
  o.push(box(POOL.minX, POOL.maxX, POOL.minZ, POOL.maxZ));
  for (const [x, z] of LOUNGERS) o.push(box(x - LOUNGER_SIZE[0] / 2, x + LOUNGER_SIZE[0] / 2, z - LOUNGER_SIZE[1] / 2, z + LOUNGER_SIZE[1] / 2));
  for (const [x, z, kind] of VILLA_TREES) o.push({ kind: 'circle', x, z, r: kind === 'olive' ? 0.75 : kind === 'palm' ? 1.3 : 1.05 });
  return o;
};

const VILLA: VenueDef = {
  id: 'villa',
  name: 'Villa',
  tagline: 'VILLA ON THE CLIFF',
  walk: { minX: SITE.minX + 0.6, maxX: SITE.maxX - 0.6, minZ: SITE.minZ + 0.6, maxZ: EDGE_Z - 0.45 },
  obstacles: villaObstacles(),
  orbitBoxes: (() => {
    const W = HALL.maxX - HALL.minX + 2, D = HALL.maxZ - HALL.minZ + 2;
    const cx = (HALL.minX + HALL.maxX) / 2, cz = (HALL.minZ + HALL.maxZ) / 2;
    return [
      [[80, 1, 80], [0, -0.5 + 0.15, 0]], // floor / terrace
      [[W, 1, D], [cx, HALL.height + 0.5, cz]], // ceiling of the hall
      [[W, HALL.height, 1], [cx, HALL.height / 2, HALL.minZ - 0.5]], // back wall
      [[1, HALL.height, D], [HALL.minX - 0.5, HALL.height / 2, cz]], // left wall
      [[1, HALL.height, D], [HALL.maxX + 0.5, HALL.height / 2, cz]], // right wall
      [[W, HALL.height, 0.6], [cx, HALL.height / 2, HALL.maxZ + 0.3]], // glass front
    ] as [Vec3, Vec3][];
  })(),
  // the car stands in the hall: the orbit starts inside it
  inspectBounds: { minX: HALL.minX + 0.4, maxX: HALL.maxX + 0.6, minZ: HALL.minZ + 0.4, maxZ: HALL.maxZ + 0.4 },
  startView: VILLA_START,
  galleryView: VILLA_GALLERY_VIEW,
  galleryLabel: 'THE VILLA COLLECTION',
  probe: [0, 2.0, -2.5],
  shadowHalf: 34,
  // clear evening air over the sea: the water stays blue far out
  fog: 0.0011,
  preset: VILLA_SUNSET,
  topics: VILLA_TOPICS,
};

export const VENUES: Record<VenueId, VenueDef> = { piazza: PIAZZA, villa: VILLA };

/** The active venue (outside React; inside components prefer `useVenue`). */
export const activeVenue = () => VENUES[activeVenueId()];
