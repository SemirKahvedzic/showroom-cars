import * as THREE from 'three';
import type { CarModelDefinition } from '@/config/carModel';
import type { CarState } from '@/store/useShowroomStore';
import { CarPartRegistry } from './CarPartRegistry';
import { DoorController } from './DoorController';
import { SteeringController } from './SteeringController';
import { LightingController } from './LightingController';
import { IndicatorController } from './IndicatorController';

/**
 * One interactive car instance: owns its part registry and the four controllers.
 * Pure three.js (no React) so it can be unit-driven and reused by Phase 3 for
 * every car — all state lives in the store, all model data in the definition.
 */
export class CarController {
  readonly registry: CarPartRegistry;
  readonly doors: DoorController;
  readonly steering: SteeringController;
  readonly lighting: LightingController;
  readonly indicators: IndicatorController;
  /** True while something moved this frame (used to refresh the static shadow map). */
  moving = false;
  private lastHeadlights = false;

  constructor(
    readonly carId: string,
    root: THREE.Object3D,
    readonly def: CarModelDefinition,
  ) {
    this.registry = new CarPartRegistry(root, def);
    this.doors = new DoorController(this.registry.hinges);
    this.steering = new SteeringController(
      this.registry.wheels,
      this.registry.steeringWheel,
      def.wheels.maxSteerDeg,
      def.steeringWheel.ratio,
    );
    this.lighting = new LightingController(this.registry);
    this.indicators = new IndicatorController(this.registry);
    if (this.registry.issues.length) console.warn(`[showroom] ${carId}:`, this.registry.issues);
  }

  update(dt: number, time: number, s: CarState) {
    const d = this.doors.update(dt, s.parts);
    const st = this.steering.update(dt, s.steer);
    this.lighting.update(dt, { head: s.headlights, tail: s.taillights, dashboard: s.dashboard, cabin: s.cabin });
    this.indicators.update(time, s.indicator, s.hazard);
    this.moving = d || st || s.headlights !== this.lastHeadlights;
    this.lastHeadlights = s.headlights;
  }

  /** True when every animated part and light fade has reached the state's targets. */
  isSettled(s: CarState) {
    const doorsDone = this.doors.atTargets(s.parts);
    const steerDone = this.steering.atTarget(s.steer);
    const L = this.lighting.levels;
    const lightsDone =
      L.head === +s.headlights && L.tail === +s.taillights && L.dashboard === +s.dashboard && L.cabin === +s.cabin;
    return doorsDone && steerDone && lightsDone;
  }

  /** Model-space point → world. */
  toWorld(p: readonly [number, number, number], out = new THREE.Vector3()) {
    return this.registry.root.localToWorld(out.set(p[0], p[1], p[2]));
  }

  /** Scene-level state for diagnostics and automated tests. */
  snapshot() {
    const lamps: Record<string, number> = {};
    for (const [id, g] of this.registry.lamps) lamps[id] = g.materials[0]?.emissiveIntensity ?? 0;
    const deg = THREE.MathUtils.radToDeg;
    return {
      parts: this.doors.snapshot(),
      steerDeg: deg(this.steering.angle),
      wheelSteerDeg: { fl: deg(this.steering.wheelAngles.fl), fr: deg(this.steering.wheelAngles.fr) },
      steeringWheelDeg: deg(this.steering.steeringWheelAngle),
      lamps,
      indicators: { ...this.indicators.lit, mode: this.indicators.mode },
      // requested intensities (the shared light pool decides which cars actually get a light)
      lights: { ...this.lighting.requested },
      caps: this.registry.caps,
      issues: this.registry.issues,
    };
  }

  dispose() {
    this.doors.reset();
    this.steering.reset();
    this.indicators.reset();
    this.registry.dispose();
  }
}
