/**
 * Showroom layout: an open-air Italian piazza (details in ./piazza.ts).
 * Units are meters. Origin = centre of the square, +Y up. The visitor enters at
 * +Z (front) and looks toward the church at −Z (back).
 */
import { BARRIER_RING, SQUARE, WALK_BOUNDS } from './piazza';

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

/** Area the visitor can walk in (inside the barrier ring). */
export const BOUNDS = WALK_BOUNDS;

/** Camera limits for orbit / inspect: the facades enclosing the square. */
export const ENCLOSURE = { ...SQUARE, height: 22 } as const;

export const EYE_HEIGHT = 1.7;
export const PLAYER_RADIUS = 0.35;

/** Exhibit footprint around each car: the walker can't step inside this radius. */
export const CAR_COLLIDER_RADIUS = 2.7;

export const START_VIEW = {
  position: [0, EYE_HEIGHT, BARRIER_RING.maxZ - 7] as Vec3,
  target: [0, 1.0, -8] as Vec3,
};
