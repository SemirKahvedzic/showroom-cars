/**
 * Visitors on the square (rigged figures, Mixamo skeleton; prepared by
 * scripts/prepare-npcs.mjs). Each one stands at `position` (x, z), faces and
 * looks at `lookAt`, and is scaled to a real body height.
 */
import { activeVenueId } from './venueState';
import type { Vec2, Vec3 } from './showroom';

export interface NpcDef {
  id: string;
  modelUrl: string;
  /** standing height (m) */
  height: number;
  position: Vec2;
  /** what the figure is looking at (world) */
  lookAt: Vec3;
  /** arm pose: relaxed at the sides, or hands clasped behind the back */
  arms: 'relaxed' | 'behind';
  /** inside the barriers → the walker can't pass through */
  collider: boolean;
  /**
   * Re-dyes the clothes (skin, hair and hands are kept): garments are split by
   * tone — dark (suits, trousers, shoes), mid (coats) and light (blazers, shirts) —
   * and each tone present here is recoloured, keeping the fabric's shading.
   */
  outfit?: { dark?: string; mid?: string; light?: string };
  /**
   * idle  – breathing, weight shift, glances (default)
   * talk  – gestures with the right hand and nods (pairs face each other)
   * photo – holds up a phone at `lookAt`, lowers it now and then
   * point – points at `lookAt` every few seconds
   * walk  – strolls along `path` (closed loop) with a walk cycle
   * tour  – walks the `route`, stopping at its stops to look at something (e.g. car to car)
   * host  – the showroom host: follows the visitor and presents what they stop at (driven by hostBrain)
   */
  behavior?: 'idle' | 'talk' | 'photo' | 'point' | 'walk' | 'tour' | 'host';
  /** tour: closed loop of waypoints; a waypoint with `look` + `dwell` is a stop */
  route?: { p: Vec2; look?: Vec3; dwell?: number }[];
  /** walk: loop of (x, z) waypoints; `position` should be the first one */
  path?: Vec2[];
  /** walk: m/s */
  speed?: number;
  /**
   * Talking mouth (the models have no jaw bone or face morphs): the chin is lowered
   * in the vertex shader and a mouth opening is drawn between the lips. Measured on
   * the model in its own geometry units (bind pose): the centre of the
   * mouth line (x, y, z) and the half-width of the mouth.
   */
  mouth?: { center: Vec3; halfWidth: number; /** the face's forward direction in bind pose */ forward: Vec3 };
}

export const NPCS: NpcDef[] = [
  {
    // in the gallery, studying “The School of Athens”
    id: 'art-viewer',
    modelUrl: '/models/npc/woman.glb',
    height: 1.68,
    position: [-19.7, 11.4],
    lookAt: [-22.5, 1.55, 10.7],
    arms: 'behind',
    collider: true,
  },
  {
    // admiring Nero Notte on its carpet
    id: 'car-viewer',
    modelUrl: '/models/npc/man.glb',
    height: 1.8,
    position: [14.4, 1.4],
    lookAt: [11, 0.7, -2],
    arms: 'relaxed',
    collider: true,
  },
  {
    // outside the barriers on the right, watching the showroom
    id: 'outside',
    modelUrl: '/models/npc/fashion.glb',
    height: 1.74,
    position: [24.75, 5.5],
    lookAt: [6, 1.4, 1],
    arms: 'relaxed',
    collider: false,
  },
  // ---- doubles of the three figures, in other roles ----
  {
    // the coat woman's double: walking around Argento GT
    id: 'car-viewer-2',
    modelUrl: '/models/npc/fashion.glb',
    height: 1.7,
    position: [-7.6, 1.3],
    lookAt: [-11, 0.7, -2],
    arms: 'behind',
    collider: true,
  },
  {
    // the suit man's double: outside the front barrier, looking into the showroom
    id: 'outside-2',
    modelUrl: '/models/npc/man.glb',
    height: 1.83,
    position: [-12, 17.75],
    lookAt: [-5, 1.4, 0],
    arms: 'behind',
    collider: false,
  },
  {
    // the suit woman's double: at the other end of the gallery, in front of “The Starry Night”
    id: 'art-viewer-2',
    modelUrl: '/models/npc/woman.glb',
    height: 1.65,
    position: [-19.8, 2.5],
    lookAt: [-22.5, 1.55, 1.7],
    arms: 'relaxed',
    collider: true,
  },
  // ---- more visitors, re-dressed so they don't read as copies ----
  {
    id: 'navy-suit',
    modelUrl: '/models/npc/man.glb',
    height: 1.78,
    position: [3.9, -1.9],
    lookAt: [0, 0.8, -5.5],
    arms: 'behind',
    collider: true,
    outfit: { dark: '#1d2b4a' },
  },
  {
    id: 'sage-blazer',
    modelUrl: '/models/npc/woman.glb',
    height: 1.7,
    position: [-19.9, 14.4],
    lookAt: [-22.5, 1.5, 13.7],
    arms: 'relaxed',
    collider: true,
    outfit: { light: '#9fb29a', dark: '#e8e2d6' },
  },
  {
    id: 'charcoal-coat',
    modelUrl: '/models/npc/fashion.glb',
    height: 1.76,
    position: [8, 17.75],
    lookAt: [2, 1.4, -2],
    arms: 'relaxed',
    collider: false,
    outfit: { mid: '#3b3d42' },
  },
  {
    id: 'tan-suit',
    modelUrl: '/models/npc/man.glb',
    height: 1.85,
    position: [-7, -6.5],
    lookAt: [-15.5, 4, -7.5],
    arms: 'relaxed',
    collider: true,
    outfit: { dark: '#a37b55' },
  },
  {
    id: 'terracotta-blazer',
    modelUrl: '/models/npc/woman.glb',
    height: 1.66,
    position: [6, -15.8],
    lookAt: [0, 1, -5.5],
    arms: 'behind',
    collider: false,
    outfit: { light: '#b86a4b', dark: '#2a2622' },
  },
  {
    id: 'olive-coat',
    modelUrl: '/models/npc/fashion.glb',
    height: 1.72,
    position: [8.5, 2.9],
    lookAt: [11, 0.7, -2],
    arms: 'behind',
    collider: true,
    outfit: { mid: '#5d6439' },
  },
  // ---- animated visitors ----
  {
    // a couple chatting in the middle of the square
    id: 'chat-a',
    modelUrl: '/models/npc/woman.glb',
    height: 1.67,
    position: [-3.2, 5.8],
    lookAt: [-1.9, 1.6, 6.7],
    arms: 'relaxed',
    collider: true,
    behavior: 'talk',
    outfit: { light: '#7f9cc0', dark: '#1f2433' },
  },
  {
    id: 'chat-b',
    modelUrl: '/models/npc/man.glb',
    height: 1.82,
    position: [-1.9, 6.7],
    lookAt: [-3.2, 1.6, 5.8],
    arms: 'relaxed',
    collider: true,
    behavior: 'talk',
    outfit: { dark: '#3a3a3e' },
  },
  {
    // taking photos of Rosso Corsa
    id: 'photographer',
    modelUrl: '/models/npc/fashion.glb',
    height: 1.71,
    position: [-2.6, -0.7],
    lookAt: [0, 0.9, -5.5],
    arms: 'relaxed',
    collider: true,
    behavior: 'photo',
    outfit: { mid: '#d8cdb8' },
  },
  {
    // showing someone the details of Argento GT
    id: 'pointer',
    modelUrl: '/models/npc/man.glb',
    height: 1.79,
    position: [-13.6, 2.4],
    lookAt: [-11, 0.8, -2],
    arms: 'relaxed',
    collider: true,
    behavior: 'point',
    outfit: { dark: '#5a1f2a' },
  },
  {
    // strolling past the cafés on the right, outside the barriers
    id: 'stroller-right',
    modelUrl: '/models/npc/woman.glb',
    height: 1.68,
    // on the pavement between the café tables and the shop fronts (clear of the potted olives)
    position: [31.5, -11],
    lookAt: [31.5, 1.6, 11],
    arms: 'relaxed',
    collider: false,
    behavior: 'walk',
    path: [
      [31.5, -11],
      [31.5, 12],
      [32.2, 12.8],
      [32.2, -11.8],
    ],
    speed: 1.1,
    outfit: { light: '#a33a3a', dark: '#1b1b1f' },
  },
  {
    // strolling along the front, outside the barriers
    id: 'stroller-front',
    modelUrl: '/models/npc/man.glb',
    height: 1.81,
    position: [-17, 19.4],
    lookAt: [17, 1.6, 19.4],
    arms: 'relaxed',
    collider: false,
    behavior: 'walk',
    path: [
      [-17, 19.4],
      [16, 19.4],
      [16.5, 20.4],
      [-17.5, 20.4],
    ],
    speed: 1.2,
    outfit: { dark: '#6d6f75' },
  },
  {
    // a visitor touring the cars: walks from car to car, stops and looks at each one
    id: 'car-tourist',
    modelUrl: '/models/npc/man.glb',
    height: 1.77,
    position: [-11.5, 2.6],
    lookAt: [-11, 0.8, -2],
    arms: 'behind',
    collider: false, // moves around: the walker isn't blocked by a moving figure
    behavior: 'tour',
    speed: 1.05,
    route: [
      { p: [-11.5, 2.6], look: [-11, 0.8, -2], dwell: 7 }, // Argento GT
      { p: [-7.5, 3.4] },
      { p: [1.2, -1.0], look: [0, 0.8, -5.5], dwell: 8 }, // Rosso Corsa
      { p: [4.5, -4.2] },
      { p: [8.3, -5.6], look: [11, 0.8, -2], dwell: 8 }, // Nero Notte
      { p: [5.5, 4.5] },
      { p: [-6, 10.5] },
    ],
    outfit: { dark: '#2f3b2f' },
  },
];

/** Visitors in the villa: in the boutique, at the car and the art, on the terrace. */
export const VILLA_NPCS: NpcDef[] = [
  {
    id: 'v-boutique-a',
    modelUrl: '/models/npc/fashion.glb',
    height: 1.72,
    position: [-9.2, -6.3],
    lookAt: [-10.4, 1.0, -7.4],
    arms: 'relaxed',
    collider: true,
    outfit: { mid: '#e6dccb' },
  },
  {
    id: 'v-boutique-b',
    modelUrl: '/models/npc/woman.glb',
    height: 1.67,
    position: [-12.8, -11.6],
    lookAt: [-12.8, 1.5, -13.7],
    arms: 'behind',
    collider: true,
    outfit: { light: '#b89a7c', dark: '#1d1b1a' },
  },
  {
    id: 'v-car',
    modelUrl: '/models/npc/man.glb',
    height: 1.8,
    position: [3.3, -1.7],
    lookAt: [0, 0.8, -6],
    arms: 'behind',
    collider: true,
    outfit: { dark: '#1f2a44' },
  },
  {
    id: 'v-photo',
    modelUrl: '/models/npc/fashion.glb',
    height: 1.7,
    position: [-5.3, -2.6],
    lookAt: [0, 0.9, -6],
    arms: 'relaxed',
    collider: true,
    behavior: 'photo',
    outfit: { mid: '#3e4a5c' },
  },
  {
    id: 'v-art',
    modelUrl: '/models/npc/woman.glb',
    height: 1.66,
    position: [3.0, -11.0],
    lookAt: [4.1, 2.0, -13.7],
    arms: 'behind',
    collider: true,
    outfit: { light: '#e8e2d6', dark: '#2a2622' },
  },
  {
    id: 'v-terrace-a',
    modelUrl: '/models/npc/man.glb',
    height: 1.82,
    position: [-15.2, 7.6],
    lookAt: [-14.0, 1.6, 8.7],
    arms: 'relaxed',
    collider: true,
    behavior: 'talk',
    outfit: { dark: '#d9d2c4' },
  },
  {
    id: 'v-terrace-b',
    modelUrl: '/models/npc/woman.glb',
    height: 1.67,
    position: [-14.0, 8.7],
    lookAt: [-15.2, 1.6, 7.6],
    arms: 'relaxed',
    collider: true,
    behavior: 'talk',
    outfit: { light: '#7a2e3a', dark: '#1b1b1f' },
  },
  {
    id: 'v-stroller',
    modelUrl: '/models/npc/fashion.glb',
    height: 1.7,
    position: [16, 6],
    lookAt: [16, 1.6, 15],
    arms: 'relaxed',
    collider: false,
    behavior: 'walk',
    path: [
      [16, 6],
      [16, 15.2],
      [12.4, 15.4],
      [11.8, 6.2],
    ],
    speed: 0.95,
    outfit: { mid: '#f1ece2' },
  },
];

/** The visitors of the active venue. */
export const activeNpcs = (): NpcDef[] => (activeVenueId() === 'villa' ? VILLA_NPCS : NPCS);

/** Walker collider radius around a standing figure. */
export const NPC_COLLIDER_RADIUS = 0.45;

/**
 * The showroom host (HOST in config/guide.ts): the suit woman, re-dressed in an
 * emerald blazer so she doesn't read as one of the visitors. She starts beside
 * the venue's start view and then walks with the visitor (position / lookAt are
 * only her first frame — hostBrain places her).
 */
export const HOST_NPC: NpcDef = {
  id: 'host',
  modelUrl: '/models/npc/woman.glb',
  height: 1.69,
  position: [0, 0],
  lookAt: [0, 1.6, 1],
  arms: 'relaxed',
  collider: false,
  behavior: 'host',
  outfit: { light: '#1f5a4a', dark: '#16181d' },
  // woman.glb (faces +X in bind pose): nose tip y ≈ 0.893, mouth line ≈ 0.8825, lower lip ≈ 0.879, chin ≈ 0.872
  mouth: { center: [0.056, 0.8825, 0.001], halfWidth: 0.0115, forward: [1, 0, 0] },
};
