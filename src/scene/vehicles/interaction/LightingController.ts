import type { CarPartRegistry, LampGroup } from './CarPartRegistry';

export interface LampTargets {
  head: boolean;
  tail: boolean;
  dashboard: boolean;
  cabin: boolean;
}

const FADE_PER_SEC = 7; // ~150 ms warm-up/cool-down

/** Strong enough to throw a clearly visible light pool on the floor ahead of the car. */
export const BEAM_INTENSITY = 70;
export const TAIL_GLOW_INTENSITY = 1.6;
export const CABIN_INTENSITY = 0.9;

/**
 * Headlights, tail lights, dashboard and cabin light. Only the configured lamp
 * meshes change (per-car cloned emissive materials). The localized real lights are
 * only *requested* here (`requested`); the shared VehicleLightPool assigns them.
 */
export class LightingController {
  readonly levels = { head: 0, tail: 0, dashboard: 0, cabin: 0 };
  /** Intensities this car wants for its head beam / tail glow / cabin light. */
  readonly requested = { headBeam: 0, tailGlow: 0, cabin: 0 };

  constructor(private reg: CarPartRegistry) {}

  update(dt: number, t: LampTargets) {
    const k = Math.min(1, dt * FADE_PER_SEC);
    for (const key of ['head', 'tail', 'dashboard', 'cabin'] as const) {
      const target = t[key] ? 1 : 0;
      this.levels[key] += (target - this.levels[key]) * k;
      if (Math.abs(target - this.levels[key]) < 0.002) this.levels[key] = target;
    }
    setLamp(this.reg.lamps.get('head'), this.levels.head);
    setLamp(this.reg.lamps.get('tail'), this.levels.tail);
    setLamp(this.reg.lamps.get('dashboard'), this.levels.dashboard);
    this.requested.headBeam = BEAM_INTENSITY * this.levels.head;
    this.requested.tailGlow = TAIL_GLOW_INTENSITY * this.levels.tail;
    this.requested.cabin = CABIN_INTENSITY * this.levels.cabin;
  }
}

export function setLamp(group: LampGroup | undefined, level: number) {
  if (!group) return;
  const v = group.def.onIntensity * level;
  for (const m of group.materials) m.emissiveIntensity = v;
}
