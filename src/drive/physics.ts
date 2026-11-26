import type { DriveSpec } from '@/config/drive';
import type { Surface } from './track';

export interface DriveInput {
  /** 0…1 */
  throttle: number;
  /** 0…1 */
  brake: number;
  /** −1 (right) … +1 (left) */
  steer: number;
  handbrake: boolean;
}

/** Car geometry measured from the loaded model (metres, body frame). */
export interface CarGeometry {
  /** CG → front axle */
  a: number;
  /** CG → rear axle */
  b: number;
  wheelRadius: number;
}

const G = 9.81;
const DT = 1 / 240;
/** below this speed the kinematic (no-slip) model takes over — avoids slip-angle singularities */
const KIN_LO = 1.5;
const KIN_HI = 5;

const SURFACE_GRIP: Record<Surface, number> = { asphalt: 1, kerb: 0.92, grass: 0.55 };
/** extra rolling drag off the asphalt (N per m/s, plus constant N) */
const SURFACE_DRAG: Record<Surface, [number, number]> = { asphalt: [0, 0], kerb: [40, 150], grass: [420, 2400] };

/** Pacejka-style normalized lateral force curve: peak ≈ 1 at |α| ≈ 0.11 rad, slight fall-off beyond. */
function tyreCurve(alpha: number) {
  const B = 11;
  const C = 1.45;
  return Math.sin(C * Math.atan(B * alpha));
}

/**
 * Planar "bicycle" vehicle model with load transfer, a friction circle on the
 * driven rear axle, engine torque curve, automatic 7-speed gearbox, drag and
 * downforce. Fixed 240 Hz sub-steps → frame-rate independent.
 *
 * Body frame: vx forward, vy left, yaw rate r > 0 turns left.
 * World: heading ψ, forward = (sin ψ, cos ψ) in (x, z).
 */
export class VehicleSim {
  // world pose
  x = 0;
  z = 0;
  heading = 0;
  // body-frame velocities
  vx = 0;
  vy = 0;
  r = 0;
  /** road-wheel steering angle (rad, + = left) */
  steerAngle = 0;
  gear = 1; // −1 reverse, 1…n
  rpm = 900;
  /** body-frame accelerations (for body roll/pitch, camera, sound) */
  ax = 0;
  ay = 0;
  /** rear wheel spin rate beyond rolling (rad/s) — wheelspin / burnout */
  rearSpin = 0;
  /** 0…1 how hard the tyres are sliding (skid marks, squeal) */
  slideFront = 0;
  slideRear = 0;
  /** rolling angle of each axle (rad), for the wheel meshes */
  wheelRotFront = 0;
  wheelRotRear = 0;
  braking = false;
  surface: Surface = 'asphalt';
  /** traction control + stability control (on by default; off allows power slides) */
  assists = true;
  /** true while TC / ESC intervene this step (HUD light) */
  assistActive = false;
  private shiftTimer = 0;
  private acc = 0;
  private readonly L: number;

  constructor(
    readonly spec: DriveSpec,
    readonly geo: CarGeometry,
  ) {
    this.L = geo.a + geo.b;
    this.rpm = spec.idleRpm;
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  place(x: number, z: number, heading: number) {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.vx = this.vy = this.r = 0;
    this.ax = this.ay = 0;
    this.steerAngle = 0;
    this.gear = 1;
    this.rpm = this.spec.idleRpm;
    this.rearSpin = 0;
    this.shiftTimer = 0;
  }

  /** World velocity (x, z). */
  worldVelocity() {
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    // forward (s, c), left (c, −s)
    return { x: this.vx * s + this.vy * c, z: this.vx * c - this.vy * s };
  }

  setWorldVelocity(wx: number, wz: number) {
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    this.vx = wx * s + wz * c;
    this.vy = wx * c - wz * s;
  }

  torqueAt(rpm: number) {
    const t = this.spec.torque;
    if (rpm <= t[0][0]) return t[0][1];
    for (let i = 1; i < t.length; i++) {
      if (rpm <= t[i][0]) {
        const [r0, t0] = t[i - 1];
        const [r1, t1] = t[i];
        return t0 + ((t1 - t0) * (rpm - r0)) / (r1 - r0);
      }
    }
    return 0;
  }

  private ratio() {
    const s = this.spec;
    return (this.gear < 0 ? s.reverseRatio : s.gears[this.gear - 1]) * s.finalDrive;
  }

  /** Advances the simulation by `dt` seconds (internally fixed sub-steps). */
  update(dt: number, input: DriveInput, surface: Surface) {
    this.surface = surface;
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= DT) {
      this.step(DT, input);
      this.acc -= DT;
    }
  }

  private step(h: number, inp: DriveInput) {
    const s = this.spec;
    const m = s.mass;
    const speed = Math.abs(this.vx);

    // ---------- steering: rate-limited, speed-sensitive range ----------
    const k = Math.min(1, speed / s.highSpeedSteerAt);
    const maxSteer = ((s.maxSteerDeg + (s.highSpeedSteerDeg - s.maxSteerDeg) * Math.sqrt(k)) * Math.PI) / 180;
    const target = inp.steer * maxSteer;
    const rate = s.steerRate * (inp.steer === 0 ? 1.6 : 1); // self-centring is quicker
    this.steerAngle += Math.max(-rate * h, Math.min(rate * h, target - this.steerAngle));
    const delta = this.steerAngle;

    // ---------- driver intent: forward / reverse ----------
    let throttle = inp.throttle;
    let brake = inp.brake;
    if (this.gear > 0 && brake > 0.1 && throttle < 0.1 && this.vx < 0.8) {
      // stopped and holding brake → engage reverse
      this.gear = -1;
    } else if (this.gear < 0 && throttle > 0.1 && this.vx > -0.8) {
      this.gear = 1;
    }
    if (this.gear < 0) {
      // in reverse the pedals swap roles: brake pedal drives backwards
      const t = throttle;
      throttle = brake;
      brake = t;
    }

    // ---------- engine & gearbox ----------
    const ratio = this.ratio();
    const wheelOmega = this.vx / this.geo.wheelRadius;
    const dir = this.gear < 0 ? -1 : 1;
    let rpm = ((wheelOmega * dir * ratio) * 60) / (2 * Math.PI);
    // clutch slip at launch: the engine can rev above road speed in 1st / reverse
    const launch = Math.abs(this.gear) === 1 ? s.idleRpm + throttle * 3600 : s.idleRpm;
    rpm = Math.max(rpm, launch);
    if (this.gear > 0) {
      if (this.shiftTimer <= 0) {
        // short-shift when cruising, use the whole rev range under full throttle
        const upAt = throttle > 0.6 ? s.upshiftRpm : 6200;
        if (rpm > upAt && this.gear < s.gears.length) {
          this.gear++;
          this.shiftTimer = s.shiftTime;
        } else if (rpm < s.downshiftRpm && this.gear > 1) {
          // only downshift if the lower gear stays below the redline
          const lower = (s.gears[this.gear - 2] * s.finalDrive * wheelOmega * 60) / (2 * Math.PI);
          // like a DCT in auto mode: 1st only for pulling away, not for corner exits
          if (lower < s.upshiftRpm - 600 && (this.gear > 2 || Math.abs(this.vx) < 8.5)) {
            this.gear--;
            this.shiftTimer = s.shiftTime;
          }
        }
      }
    }
    this.shiftTimer -= h;
    const limiter = rpm >= s.redline ? 0 : 1;
    const cut = this.shiftTimer > 0 ? 0.15 : 1;
    const engineTorque = this.torqueAt(Math.min(rpm, s.redline)) * throttle * limiter * cut;
    // engine braking when off throttle
    const engineBrake = throttle < 0.05 && rpm > s.idleRpm + 200 ? 0.12 * this.torqueAt(rpm) * (rpm / s.redline) : 0;
    const driveRaw = ((engineTorque - engineBrake) * this.ratio() * s.drivetrainEfficiency) / this.geo.wheelRadius;
    let driveForce = driveRaw * dir;
    this.rpm += (Math.min(rpm, s.redline + 100) - this.rpm) * Math.min(1, h * 25);

    // ---------- loads ----------
    const v2 = this.vx * this.vx;
    const down = s.downforceK * v2;
    const transfer = (s.cgHeight / this.L) * m * this.ax;
    const Nf = Math.max(0, m * G * s.frontWeight + down * 0.5 - transfer);
    const Nr = Math.max(0, m * G * (1 - s.frontWeight) + down * 0.5 + transfer);
    const grip = SURFACE_GRIP[this.surface];
    const muF = s.muFront * grip;
    const muR = s.muRear * grip * (inp.handbrake ? s.handbrakeGrip : 1);

    // ---------- slip angles ----------
    const vxa = Math.max(Math.abs(this.vx), 0.5);
    const alphaF = Math.atan2(this.vy + this.geo.a * this.r, vxa) - delta * Math.sign(this.vx || 1);
    const alphaR = Math.atan2(this.vy - this.geo.b * this.r, vxa);

    // ---------- assists: traction control + stability control ----------
    let yawAssist = 0;
    this.assistActive = false;
    if (this.assists && speed > 2) {
      // ESC: hold the yaw rate near what the steering asks for (and the tyres can deliver)
      const rMax = (s.muRear * G) / Math.max(speed, 1);
      const rRef = clampAbs((this.vx * Math.tan(delta)) / this.L, rMax);
      const err = this.r - rRef;
      if (Math.abs(err) > 0.12 && speed > 5) {
        yawAssist = -clampAbs((Math.abs(err) - 0.12) * Math.sign(err) * 6000, 7000);
        driveForce *= 0.4;
        this.assistActive = true;
      }
    }

    // ---------- longitudinal forces ----------
    const movingDir = Math.abs(this.vx) > 0.3 ? Math.sign(this.vx) : 0;
    const brakeTotal = brake * s.brakeForce;
    // brakes oppose motion; at a standstill they only hold the car
    let FxBrakeF = -movingDir * brakeTotal * s.brakeBias;
    let FxBrakeR = -movingDir * brakeTotal * (1 - s.brakeBias);
    if (inp.handbrake) FxBrakeR += -movingDir * 0.5 * muR * Nr;
    const rearLimit = muR * Nr;
    // ABS on both axles: keeps the tyres near peak slip so some steering grip remains
    FxBrakeF = clampAbs(FxBrakeF, muF * Nf * 0.9);
    if (!inp.handbrake) FxBrakeR = clampAbs(FxBrakeR, rearLimit * 0.85);
    if (this.assists && this.gear !== 0) {
      // TC: never ask the rear tyres for more than the grip left after cornering
      const lat = Math.min(1, Math.abs(tyreCurve(alphaR)));
      const allowed = rearLimit * Math.sqrt(Math.max(0.08, 1 - lat * lat)) * 0.92;
      if (Math.abs(driveForce) > allowed && Math.sign(driveForce) === (this.gear < 0 ? -1 : 1)) {
        driveForce = Math.sign(driveForce) * allowed;
        if (throttle > 0.5) this.assistActive = true;
      }
    }
    let FxRear = driveForce + FxBrakeR;
    // traction: excess torque spins the rear wheels instead of pushing the car
    let spin = 0;
    if (Math.abs(FxRear) > rearLimit) {
      spin = (Math.abs(FxRear) - rearLimit) / rearLimit;
      FxRear = Math.sign(FxRear) * rearLimit;
    }
    this.rearSpin += ((spin > 0 ? spin * 40 * Math.sign(driveForce) : 0) - this.rearSpin) * Math.min(1, h * 8);

    // ---------- lateral forces (friction circle on the rear) ----------
    let Fyf = 0;
    let Fyr = 0;
    let slideF = 0;
    let slideR = 0;
    if (speed > 0.05) {
      const rearCircle = Math.sqrt(Math.max(0.05, 1 - (FxRear / Math.max(1, rearLimit)) ** 2));
      // friction circle on the front too: braking eats into cornering grip
      const frontCircle = Math.sqrt(Math.max(0.1, 1 - (FxBrakeF / Math.max(1, muF * Nf)) ** 2));
      Fyf = -muF * Nf * frontCircle * tyreCurve(alphaF);
      Fyr = -muR * Nr * rearCircle * tyreCurve(alphaR);
      slideF = smooth01((Math.abs(alphaF) - 0.1) / 0.15);
      slideR = smooth01((Math.abs(alphaR) - 0.1) / 0.15);
    }
    slideR = Math.max(slideR, Math.min(1, spin * 1.5), inp.handbrake && speed > 3 ? 0.8 : 0);
    this.slideFront = slideF;
    this.slideRear = slideR;

    // ---------- resistances ----------
    const [dragV, dragC] = SURFACE_DRAG[this.surface];
    const resist = s.dragK * this.vx * Math.abs(this.vx) + (s.rollingK + dragV) * this.vx + dragC * movingDir;

    // ---------- integrate (dynamic model) ----------
    const cosD = Math.cos(delta);
    const sinD = Math.sin(delta);
    const Fx = FxRear + FxBrakeF * cosD - Fyf * sinD - resist;
    const Fy = Fyr + Fyf * cosD + FxBrakeF * sinD;
    const ax = Fx / m;
    const ay = Fy / m;
    const rDot = (this.geo.a * (Fyf * cosD + FxBrakeF * sinD) - this.geo.b * Fyr + yawAssist) / s.inertia;

    const prevVx = this.vx;
    let vx = this.vx + (ax + this.vy * this.r) * h;
    let vy = this.vy + (ay - this.vx * this.r) * h;
    let r = this.r + rDot * h;

    // stop cleanly instead of jittering around zero under brakes / resistance
    if (prevVx !== 0 && Math.sign(vx) !== Math.sign(prevVx) && Math.abs(driveForce) < 1) vx = 0;
    if (Math.abs(vx) < 0.3 && Math.abs(driveForce) < 1 && (brake > 0.1 || throttle < 0.05)) vx *= Math.max(0, 1 - 6 * h);

    // ---------- low speed: blend toward the kinematic model ----------
    const w = smooth01((Math.abs(vx) - KIN_LO) / (KIN_HI - KIN_LO));
    if (w < 1) {
      const rKin = (vx * Math.tan(delta)) / this.L;
      r = r * w + rKin * (1 - w);
      vy *= w; // no side-slip at parking speeds
    }

    // longitudinal acceleration felt in the car, lightly filtered (load transfer feeds back on it)
    this.ax += ((vx - prevVx) / h - vy * r - this.ax) * Math.min(1, h * 30);
    this.ay = ay;
    this.vx = vx;
    this.vy = vy;
    this.r = r;

    // ---------- pose ----------
    this.heading += r * h;
    const sn = Math.sin(this.heading);
    const cs = Math.cos(this.heading);
    this.x += (vx * sn + vy * cs) * h;
    this.z += (vx * cs - vy * sn) * h;

    // ---------- wheels ----------
    this.wheelRotFront += (vx / this.geo.wheelRadius) * h;
    this.wheelRotRear += (vx / this.geo.wheelRadius + this.rearSpin) * h;
    // brake lamps follow the brake pedal (in reverse that is the gas pedal)
    this.braking = brake > 0.05;
  }
}

const clampAbs = (v: number, max: number) => Math.max(-max, Math.min(max, v));
const smooth01 = (t: number) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};
