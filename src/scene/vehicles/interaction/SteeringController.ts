import * as THREE from 'three';
import type { SteeringWheelRig, WheelRig } from './CarPartRegistry';

const STIFFNESS = 38;
const DAMPING = 2 * Math.sqrt(STIFFNESS); // critically damped

/**
 * Steers the front wheels about their own vertical steering axes (pivots at the
 * wheel centres) with Ackermann geometry, and turns the steering wheel about its
 * column axis by `ratio` × road-wheel angle. The car stays stationary; each wheel
 * also has a spin pivot ready for future rolling animation.
 */
export class SteeringController {
  /** Mean road-wheel angle (rad), + = left. */
  angle = 0;
  private velocity = 0;
  private readonly maxAngle: number;
  private readonly wheelbase: number;
  private readonly track: number;
  private q = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);
  private front: WheelRig[];
  /** Per-wheel steer angle (rad) for diagnostics. */
  readonly wheelAngles: Record<string, number> = { fl: 0, fr: 0 };
  steeringWheelAngle = 0;

  constructor(
    wheels: WheelRig[],
    private steeringWheel: SteeringWheelRig | null,
    maxSteerDeg: number,
    private ratio: number,
  ) {
    this.maxAngle = THREE.MathUtils.degToRad(maxSteerDeg);
    this.front = wheels.filter((w) => w.id === 'fl' || w.id === 'fr');
    const fl = wheels.find((w) => w.id === 'fl');
    const fr = wheels.find((w) => w.id === 'fr');
    const rl = wheels.find((w) => w.id === 'rl');
    this.wheelbase = fl && rl ? Math.abs(fl.center.z - rl.center.z) : 2.7;
    this.track = fl && fr ? Math.abs(fl.center.x - fr.center.x) : 1.6;
  }

  /** `target` is −1…1 (+ = left). Returns true while moving. */
  update(dt: number, target: number): boolean {
    const goal = THREE.MathUtils.clamp(target, -1, 1) * this.maxAngle;
    if (Math.abs(goal - this.angle) < 1e-4 && Math.abs(this.velocity) < 1e-3) {
      this.velocity = 0;
      if (this.angle !== goal) {
        this.angle = goal;
        this.apply();
      }
      return false;
    }
    // semi-implicit Euler on a critically damped spring, sub-stepped for stability at low FPS
    const steps = Math.max(1, Math.ceil(dt / 0.02));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.velocity += (STIFFNESS * (goal - this.angle) - DAMPING * this.velocity) * h;
      this.angle += this.velocity * h;
    }
    this.apply();
    return true;
  }

  /** Sets the mean road-wheel angle directly (rad, + = left) — used by the test drive simulation. */
  setAngle(rad: number) {
    this.angle = rad;
    this.velocity = 0;
    this.apply();
  }

  private apply() {
    const a = this.angle;
    // Ackermann: the inner wheel turns more than the outer one.
    let left = a;
    let right = a;
    if (Math.abs(a) > 1e-4) {
      const R = this.wheelbase / Math.tan(Math.abs(a));
      const inner = Math.atan(this.wheelbase / (R - this.track / 2));
      const outer = Math.atan(this.wheelbase / (R + this.track / 2));
      const s = Math.sign(a);
      // car-left is model +X → wheel "fl" is the left wheel
      left = s > 0 ? inner : -outer;
      right = s > 0 ? outer : -inner;
    }
    for (const w of this.front) {
      const ang = w.id === 'fl' ? left : right;
      this.wheelAngles[w.id] = ang;
      this.q.setFromAxisAngle(this.up, ang);
      w.steerPivot.quaternion.copy(w.base).multiply(this.q);
    }
    if (this.steeringWheel) {
      this.steeringWheelAngle = a * this.ratio;
      this.q.setFromAxisAngle(this.steeringWheel.axis, this.steeringWheelAngle);
      this.steeringWheel.pivot.quaternion.copy(this.steeringWheel.base).multiply(this.q);
    }
  }

  atTarget(target: number) {
    return this.angle === THREE.MathUtils.clamp(target, -1, 1) * this.maxAngle && this.velocity === 0;
  }

  reset() {
    this.angle = 0;
    this.velocity = 0;
    this.apply();
  }
}
