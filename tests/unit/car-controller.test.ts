import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CAR_CONCEPT } from '@/config/models/carconcept';
import { CarController } from '@/scene/vehicles/interaction/CarController';
import { BLINK_DUTY, BLINK_HZ } from '@/scene/vehicles/interaction/IndicatorController';
import { defaultCarState, type CarState } from '@/store/useShowroomStore';
import { boxOf, buildFakeCar, find, pivotOf } from './fixtures';

const make = () => {
  const root = buildFakeCar();
  return { root, c: new CarController('test', root, CAR_CONCEPT) };
};
const state = (patch: Partial<CarState> = {}): CarState => ({ ...defaultCarState(), ...patch });
/** Advance the controller by `seconds` in frame-sized steps. */
const run = (c: CarController, s: CarState, seconds: number, t0 = 0, dt = 1 / 60) => {
  let t = t0;
  for (let i = 0; i < Math.round(seconds / dt); i++) c.update(dt, (t += dt), s);
  return t;
};

describe('CarPartRegistry', () => {
  it('resolves every configured node and capability', () => {
    const { c } = make();
    expect(c.registry.issues).toEqual([]);
    expect(c.registry.caps.parts.sort()).toEqual(['driverDoor', 'hood', 'passengerDoor', 'trunk']);
    expect(c.registry.caps).toMatchObject({ steering: true, steeringWheel: true, headlights: true, taillights: true, indicators: true, dashboard: true, interior: true });
  });

  it('dispose restores the original hierarchy and materials', () => {
    const root = buildFakeCar();
    const wheel = find(root, 'WheelFrontL');
    const parentBefore = wheel.parent;
    const posBefore = pivotOf(root, 'WheelFrontL');
    const lamp = find(root, 'BodyTaillights_mesh') as THREE.Mesh;
    const matBefore = lamp.material;
    const c = new CarController('x', root, CAR_CONCEPT);
    expect(wheel.parent).not.toBe(parentBefore);
    c.update(1, 1, state({ steer: 1, parts: { driverDoor: true } }));
    c.dispose();
    expect(wheel.parent).toBe(parentBefore);
    expect(pivotOf(root, 'WheelFrontL').distanceTo(posBefore)).toBeLessThan(1e-6);
    expect(lamp.material).toBe(matBefore);
    // can be rebuilt on the same model (React StrictMode mounts effects twice)
    const again = new CarController('x', root, CAR_CONCEPT);
    expect(again.registry.issues).toEqual([]);
  });

  it('creates a 3D hotspot anchor for every part and every option', () => {
    const { c } = make();
    const ids = [
      ...c.registry.caps.parts.map((p) => `hotspot:${p}`),
      ...Object.keys(CAR_CONCEPT.actionHotspots).map((a) => `action:${a}`),
    ];
    expect(ids.length).toBe(4 + 10);
    for (const id of ids) expect(c.registry.anchors.has(id), id).toBe(true);
  });

  it('places option dots next to what they control', () => {
    const { root, c } = make();
    const near = (anchor: string, node: string, max: number) => {
      root.updateMatrixWorld(true);
      const a = root.worldToLocal(c.registry.anchors.get(anchor)!.getWorldPosition(new THREE.Vector3()));
      expect(a.distanceTo(boxOf(root, node).getCenter(new THREE.Vector3())), anchor).toBeLessThan(max);
    };
    near('action:indicatorLeft', 'BodyTurnsignalsRearL', 0.2);
    near('action:indicatorRight', 'BodyTurnsignalsRearR', 0.2);
    near('action:taillights', 'BodyTaillights', 0.4);
    near('action:headlights', 'BodyHeadlightsL', 0.15);
    near('action:dashboard', 'InteriorSteeringDash', 0.25);
    near('action:steerLeft', 'WheelFrontL', 0.4);
    near('action:steerRight', 'WheelFrontR', 0.4);
  });

  it('keeps lamp materials isolated per car instance', () => {
    const a = make().c;
    const b = make().c;
    a.update(1, 1, state({ headlights: true }));
    b.update(1, 1, state());
    expect(a.snapshot().lamps.head).toBeGreaterThan(5);
    expect(b.snapshot().lamps.head).toBe(0);
  });
});

describe('DoorController', () => {
  it.each([
    ['driverDoor', 'BodyDoorLColor1', 68],
    ['passengerDoor', 'BodyDoorRColor1', 68],
    ['hood', 'BodyHood', 48],
    ['trunk', 'BodyRearPanelsColor1', -42],
  ] as const)('%s rotates about its hinge pivot to the configured angle', (part, node, angle) => {
    const { root, c } = make();
    const pivot = pivotOf(root, node);
    const top = boxOf(root, node).max.y;
    run(c, state({ parts: { [part]: true } }), 2);
    expect(c.doors.snapshot()[part]).toBeCloseTo(angle, 5);
    expect(pivotOf(root, node).distanceTo(pivot)).toBeLessThan(1e-6); // hinge stays put
    expect(boxOf(root, node).max.y).toBeGreaterThan(top + 0.2); // panel swings up
    run(c, state(), 2);
    expect(c.doors.snapshot()[part]).toBeCloseTo(0, 6);
    expect(boxOf(root, node).max.y).toBeCloseTo(top, 5);
  });

  it('reverses mid-way without jumping and is frame-rate independent', () => {
    const { c } = make();
    const open = state({ parts: { driverDoor: true } });
    run(c, open, 0.5);
    const mid = c.doors.snapshot().driverDoor;
    expect(mid).toBeGreaterThan(5);
    expect(mid).toBeLessThan(60);
    c.update(1 / 60, 0, state()); // reverse
    expect(Math.abs(c.doors.snapshot().driverDoor - mid)).toBeLessThan(2);
    run(c, state(), 2);
    expect(Math.abs(c.doors.snapshot().driverDoor)).toBe(0);

    // same final pose at 10 fps and 120 fps
    const a = make().c, b = make().c;
    run(a, open, 0.6, 0, 0.1);
    run(b, open, 0.6, 0, 1 / 120);
    expect(a.doors.snapshot().driverDoor).toBeCloseTo(b.doors.snapshot().driverDoor, 3);
  });

  it('door outer swing: the driver door rear rises and goes outward (+X)', () => {
    const { root, c } = make();
    const closed = boxOf(root, 'BodyDoorLColor1');
    run(c, state({ parts: { driverDoor: true } }), 2);
    const open = boxOf(root, 'BodyDoorLColor1');
    expect(open.max.x).toBeGreaterThan(closed.max.x);
  });
});

describe('SteeringController', () => {
  it('turns both front wheels left with Ackermann geometry and syncs the steering wheel', () => {
    const { root, c } = make();
    const flCentre = pivotOf(root, 'WheelFrontL');
    const swCentre = c.registry.steeringWheel!.center.clone();
    run(c, state({ steer: 1 }), 3);
    const s = c.snapshot();
    expect(s.steerDeg).toBeCloseTo(30, 2);
    expect(s.wheelSteerDeg.fl).toBeGreaterThan(s.wheelSteerDeg.fr); // inner wheel turns more
    expect(s.wheelSteerDeg.fr).toBeGreaterThan(15);
    expect(s.steeringWheelDeg).toBeCloseTo(30 * CAR_CONCEPT.steeringWheel.ratio, 1);
    // wheels rotate about their own centres (no translation)
    expect(pivotOf(root, 'WheelFrontL').distanceTo(flCentre)).toBeLessThan(1e-6);
    // the front of the left wheel now points to car-left (+X)
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(c.registry.wheels.find((w) => w.id === 'fl')!.steerPivot.quaternion.clone().premultiply(c.registry.wheels[0].base.clone().invert()));
    expect(fwd.x).toBeGreaterThan(0.3);
    // steering-wheel axis points at the driver (−Z) → positive = counter-clockwise for the driver
    expect(c.registry.steeringWheel!.axis.z).toBeLessThan(0);
    expect(c.registry.steeringWheel!.center.distanceTo(swCentre)).toBeLessThan(1e-9);
  });

  it('steers right symmetrically, returns to centre, never steers the rear wheels', () => {
    const { root, c } = make();
    const rear = find(root, 'WheelRearL').getWorldQuaternion(new THREE.Quaternion());
    run(c, state({ steer: -1 }), 3);
    const s = c.snapshot();
    expect(s.wheelSteerDeg.fr).toBeLessThan(s.wheelSteerDeg.fl);
    expect(s.wheelSteerDeg.fl).toBeLessThan(-15);
    expect(find(root, 'WheelRearL').getWorldQuaternion(new THREE.Quaternion()).angleTo(rear)).toBeLessThan(1e-9);
    run(c, state({ steer: 0 }), 3);
    expect(c.steering.angle).toBe(0);
    expect(c.steering.atTarget(0)).toBe(true);
  });

  it('stays stable at very low frame rates', () => {
    const { c } = make();
    run(c, state({ steer: 1 }), 3, 0, 0.5);
    expect(c.snapshot().steerDeg).toBeCloseTo(30, 1);
  });
});

describe('LightingController', () => {
  it('only lights the configured lamp meshes, with localized lights', () => {
    const { c } = make();
    run(c, state({ headlights: true }), 1);
    let s = c.snapshot();
    expect(s.lamps.head).toBeCloseTo(CAR_CONCEPT.lamps.head.onIntensity);
    expect(s.lights.headBeam).toBeGreaterThan(20);
    expect([s.lamps.tail, s.lamps.dashboard, s.lamps.indicatorLeft, s.lamps.indicatorRight]).toEqual([0, 0, 0, 0]);
    run(c, state({ taillights: true, dashboard: true, cabin: true }), 1);
    s = c.snapshot();
    expect(s.lamps.head).toBe(0);
    expect(s.lamps.tail).toBeGreaterThan(3);
    expect(s.lamps.dashboard).toBeGreaterThan(2);
    expect(s.lights.cabin).toBeGreaterThan(0.5);
  });
});

describe('IndicatorController', () => {
  const sample = (c: CarController, s: CarState, seconds: number, t0 = 100) => {
    const out: { t: number; left: boolean; right: boolean }[] = [];
    for (let t = t0; t < t0 + seconds; t += 0.01) {
      c.update(0.01, t, s);
      out.push({ t, ...c.indicators.lit });
    }
    return out;
  };
  const rises = (xs: boolean[]) => xs.filter((v, i) => i > 0 && v && !xs[i - 1]).length;

  it('blinks the left side at 1.5 Hz with ~55 % duty, starting lit', () => {
    const { c } = make();
    const s = sample(c, state({ indicator: 'left' }), 4);
    expect(s[0].left).toBe(true); // immediate feedback
    expect(rises(s.map((x) => x.left))).toBe(Math.ceil(4 * BLINK_HZ) - 1); // 5 more flashes after the first in 4 s
    expect(s.filter((x) => x.left).length / s.length).toBeCloseTo(BLINK_DUTY, 1);
    expect(s.some((x) => x.right)).toBe(false);
    // front + rear lamps of the side share one material group → blink together
    expect(c.registry.lamps.get('indicatorLeft')!.meshes.map((m) => m.name).sort()).toEqual(['BodyHeadlightsIndL_mesh', 'BodyTurnsignalsRearL_mesh']);
  });

  it('hazard blinks both sides in sync, then restores the previous side', () => {
    const { c } = make();
    sample(c, state({ indicator: 'right' }), 1);
    const h = sample(c, state({ indicator: 'right', hazard: true }), 2, 200);
    expect(h.every((x) => x.left === x.right)).toBe(true);
    expect(rises(h.map((x) => x.left))).toBeGreaterThanOrEqual(2);
    const back = sample(c, state({ indicator: 'right' }), 2, 300);
    expect(back.some((x) => x.left)).toBe(false);
    expect(back.some((x) => x.right)).toBe(true);
    const off = sample(c, state(), 1, 400);
    expect(off.some((x) => x.left || x.right)).toBe(false);
  });

  it('isSettled reflects animation state', () => {
    const { c } = make();
    const s = state({ parts: { hood: true }, headlights: true });
    c.update(0.1, 0, s);
    expect(c.isSettled(s)).toBe(false);
    run(c, s, 2);
    expect(c.isSettled(s)).toBe(true);
  });
});
