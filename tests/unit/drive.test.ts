import { describe, expect, it } from 'vitest';
import { FERRARI_458_DRIVE, TRACK } from '@/config/drive';
import { VehicleSim, type DriveInput } from '@/drive/physics';
import { Track } from '@/drive/track';

const L = 2.65;
const geo = { a: L * (1 - FERRARI_458_DRIVE.frontWeight), b: L * FERRARI_458_DRIVE.frontWeight, wheelRadius: 0.34 };
const input = (p: Partial<DriveInput> = {}): DriveInput => ({ throttle: 0, brake: 0, steer: 0, handbrake: false, ...p });
const make = () => {
  const s = new VehicleSim(FERRARI_458_DRIVE, geo);
  s.place(0, 0, 0);
  return s;
};
const dt = 1 / 60;
/** Runs until `until` returns true (or `max` seconds); returns elapsed seconds. */
const run = (s: VehicleSim, inp: DriveInput, until: () => boolean, max = 60) => {
  let t = 0;
  while (t < max && !until()) {
    s.update(dt, inp, 'asphalt');
    t += dt;
  }
  return t;
};

describe('VehicleSim (Ferrari 458)', () => {
  it('accelerates 0–100 km/h in about 3 s and shifts up', () => {
    const s = make();
    const t = run(s, input({ throttle: 1 }), () => s.vx * 3.6 >= 100);
    expect(t).toBeGreaterThan(2.6);
    expect(t).toBeLessThan(4);
    expect(s.gear).toBeGreaterThanOrEqual(2);
    // driving straight: no yaw, no drift sideways
    expect(Math.abs(s.x)).toBeLessThan(0.05);
    expect(s.z).toBeGreaterThan(30);
  });

  it('tops out around 310–335 km/h', () => {
    const s = make();
    run(s, input({ throttle: 1 }), () => false, 90);
    expect(s.vx * 3.6).toBeGreaterThan(305);
    expect(s.vx * 3.6).toBeLessThan(340);
    expect(s.gear).toBe(FERRARI_458_DRIVE.gears.length);
  });

  it('brakes 100–0 km/h in roughly 30–40 m and comes to rest', () => {
    const s = make();
    run(s, input({ throttle: 1 }), () => s.vx * 3.6 >= 100);
    const z0 = s.z;
    run(s, input({ brake: 1 }), () => s.vx <= 0.01, 10);
    expect(s.z - z0).toBeGreaterThan(28);
    expect(s.z - z0).toBeLessThan(42);
  });

  it('turns left for positive steer and stays stable at constant speed', () => {
    const s = make();
    run(s, input({ throttle: 1 }), () => s.vx >= 20);
    run(s, input({ throttle: 0.35, steer: 0.5 }), () => false, 4);
    expect(s.r).toBeGreaterThan(0.2); // yaw rate left
    expect(Number.isFinite(s.x) && Number.isFinite(s.heading)).toBe(true);
    expect(Math.abs(s.vy)).toBeLessThan(3);
  });

  it('reverses when holding the brake at a standstill', () => {
    const s = make();
    run(s, input({ brake: 1 }), () => false, 2);
    expect(s.gear).toBe(-1);
    expect(s.vx).toBeLessThan(-1);
  });

  it('is frame-rate independent', () => {
    const a = make();
    const b = make();
    for (let i = 0; i < 120; i++) a.update(1 / 30, input({ throttle: 1, steer: 0.2 }), 'asphalt');
    for (let i = 0; i < 480; i++) b.update(1 / 120, input({ throttle: 1, steer: 0.2 }), 'asphalt');
    expect(Math.abs(a.x - b.x)).toBeLessThan(0.05);
    expect(Math.abs(a.z - b.z)).toBeLessThan(0.05);
  });
});

describe('Track', () => {
  const t = new Track(TRACK);
  it('is a closed country-road loop of 1–2 km whose walls never overlap', () => {
    expect(t.length).toBeGreaterThan(1000);
    expect(t.length).toBeLessThan(2000);
    expect(t.minRadius()).toBeGreaterThan(TRACK.wallOffset + 3);
    expect(t.minSeparation()).toBeGreaterThan(2 * TRACK.wallOffset + 10);
  });

  it('projects points onto the centreline with a signed lateral offset', () => {
    const i = 200;
    const nx = t.tz[i];
    const nz = -t.tx[i];
    const hit = t.query(t.px[i] + nx * 4, t.pz[i] + nz * 4, i);
    expect(hit.index).toBe(i);
    expect(hit.lateral).toBeCloseTo(4, 1);
    expect(t.surface(hit)).toBe('asphalt');
    const off = t.query(t.px[i] + nx * 12, t.pz[i] + nz * 12, i);
    expect(t.surface(off)).toBe('grass');
  });
});

describe('VehicleSim on the track', () => {
  it('an autopilot laps the circuit without leaving the asphalt or spinning', () => {
    const t = new Track(TRACK);
    const sim = make();
    const i0 = t.wrap(-TRACK.gridOffset);
    sim.place(t.px[i0], t.pz[i0], t.heading(i0));
    const inp = input();
    let hint = i0;
    let travelled = 0;
    let prevS = t.query(sim.x, sim.z, hint).s;
    let maxLat = 0;
    let maxSlip = 0;
    let time = 0;
    while (travelled < t.length + TRACK.gridOffset && time < 120) {
      const i = t.nearest(sim.x, sim.z, hint);
      hint = i;
      // pure pursuit on the centreline
      const la = t.wrap(i + Math.round(8 + Math.max(sim.speed, 5) * 0.6));
      const want = Math.atan2(t.px[la] - sim.x, t.pz[la] - sim.z);
      const err = Math.atan2(Math.sin(want - sim.heading), Math.cos(want - sim.heading));
      // speed like a driver: the most the car may carry now so it can still brake (gently, 5 m/s²)
      // down to the cornering speed of every bend in the next ~200 samples; brake and throttle
      // are progressive (full braking mid-bend would step the rear out on the road's long bends)
      let vMax = Infinity;
      for (let j = 0; j < 200; j += 2) {
        const vc = Math.sqrt((1.15 * 9.81) / Math.max(Math.abs(t.curvature[t.wrap(i + j)]), 1e-3)) * 0.92;
        vMax = Math.min(vMax, Math.sqrt(vc * vc + 2 * 5 * j * t.step));
      }
      inp.steer = Math.max(-1, Math.min(1, err * 3));
      inp.throttle = Math.max(0, Math.min(1, (vMax - sim.speed) / 4));
      inp.brake = Math.max(0, Math.min(1, (sim.speed - vMax) / 4));
      const hit = t.query(sim.x, sim.z, hint);
      sim.update(dt, inp, t.surface(hit));
      time += dt;
      const s = t.query(sim.x, sim.z, hint).s;
      travelled += ((s - prevS + t.length * 1.5) % t.length) - t.length / 2;
      prevS = s;
      maxLat = Math.max(maxLat, Math.abs(hit.lateral));
      maxSlip = Math.max(maxSlip, Math.abs(sim.vy));
    }
    expect(travelled).toBeGreaterThan(t.length);
    expect(time).toBeGreaterThan(35);
    expect(time).toBeLessThan(80);
    expect(maxLat).toBeLessThan(TRACK.width / 2);
    expect(maxSlip).toBeLessThan(4);
  });
});
