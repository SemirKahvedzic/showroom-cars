import { beforeEach, describe, expect, it } from 'vitest';
import { selectFocusCar, useShowroomStore } from '@/store/useShowroomStore';
import { findNearbyCar, PROXIMITY } from '@/scene/camera/proximity';
import { buildColliders, resolveCollisions } from '@/scene/camera/collision';
import { PLAYER_RADIUS } from '@/config/showroom';
import { VEHICLES } from '@/config/vehicles';
import { planeFit } from '@/scene/vehicles/interaction/math';
import * as THREE from 'three';

const initial = useShowroomStore.getState();
beforeEach(() => useShowroomStore.setState(initial, true));
const st = () => useShowroomStore.getState();

describe('car interaction store', () => {
  it('toggles parts and keeps state per car', () => {
    st().togglePart('a', 'driverDoor');
    st().togglePart('a', 'hood');
    st().togglePart('a', 'hood');
    expect(st().cars.a.parts).toEqual({ driverDoor: true, hood: false });
    expect(st().cars.b).toBeUndefined();
  });

  it('indicator: same side again cancels, other side replaces, OFF clears hazard too', () => {
    st().setIndicator('a', 'left');
    expect(st().cars.a.indicator).toBe('left');
    st().setIndicator('a', 'right');
    expect(st().cars.a.indicator).toBe('right');
    st().setIndicator('a', 'right');
    expect(st().cars.a.indicator).toBe('off');
    st().setIndicator('a', 'left');
    st().toggleHazard('a');
    expect(st().cars.a).toMatchObject({ indicator: 'left', hazard: true });
    st().signalsOff('a');
    expect(st().cars.a).toMatchObject({ indicator: 'off', hazard: false });
  });

  it('clamps steering and resets everything', () => {
    st().setSteer('a', 5);
    expect(st().cars.a.steer).toBe(1);
    st().toggleLight('a', 'headlights');
    st().resetCar('a');
    expect(st().cars.a).toMatchObject({ steer: 0, headlights: false, parts: {} });
  });

  it('enter/exit issue camera commands; focus follows mode', () => {
    st().enterCar('a');
    expect(st().cameraCommand).toMatchObject({ kind: 'enterCar', id: 'a' });
    st().exitCar();
    expect(st().cameraCommand?.kind).toBe('exitCar');
    useShowroomStore.setState({ mode: 'explore', nearbyCarId: 'n', selectedId: 's' });
    expect(selectFocusCar(st())).toBe('n');
    useShowroomStore.setState({ mode: 'inspect' });
    expect(selectFocusCar(st())).toBe('s');
    useShowroomStore.setState({ mode: 'interior' });
    expect(selectFocusCar(st())).toBe(null);
  });
});

describe('proximity (walk up to a car)', () => {
  const cars = [{ id: 'c', x: 0, z: 0 }];
  it('focuses a car when close and looking at it', () => {
    expect(findNearbyCar({ x: 0, z: 5 }, { x: 0, z: -1 }, cars, null)).toBe('c');
  });
  it('ignores it when looking away or too far', () => {
    expect(findNearbyCar({ x: 0, z: 5 }, { x: 0, z: 1 }, cars, null)).toBe(null);
    expect(findNearbyCar({ x: 0, z: PROXIMITY.enterDistance + 0.5 }, { x: 0, z: -1 }, cars, null)).toBe(null);
  });
  it('has hysteresis so it does not flicker at the edge', () => {
    const p = { x: 0, z: PROXIMITY.enterDistance + 0.5 };
    expect(findNearbyCar(p, { x: 0, z: -1 }, cars, null)).toBe(null);
    expect(findNearbyCar(p, { x: 0, z: -1 }, cars, 'c')).toBe('c');
    // 45° off-axis: not enough to enter, enough to stay
    expect(findNearbyCar({ x: 0, z: 5 }, { x: 1, z: -1 }, cars, null)).toBe(null);
    expect(findNearbyCar({ x: 0, z: 5 }, { x: 1, z: -1 }, cars, 'c')).toBe('c');
  });
  it('the closest platform edge is still inside the focus distance', () => {
    // the walker cannot get closer than the platform collider; focus must trigger before that
    expect(PROXIMITY.enterDistance).toBeGreaterThan(3.25 + PLAYER_RADIUS + 1);
  });
});

describe('collisions', () => {
  const colliders = buildColliders();
  it('keeps the walker off every car platform', () => {
    for (const v of VEHICLES) {
      const p = resolveCollisions({ x: v.position[0] + 0.1, z: v.position[2] }, PLAYER_RADIUS, colliders);
      expect(Math.hypot(p.x - v.position[0], p.z - v.position[2])).toBeGreaterThan(3.25);
    }
  });
  it('keeps the walker inside the room', () => {
    const p = resolveCollisions({ x: 100, z: -100 }, PLAYER_RADIUS, colliders);
    expect(p.x).toBeLessThan(17);
    expect(p.z).toBeGreaterThan(-10);
  });
});

describe('planeFit (steering-wheel axis)', () => {
  it('recovers the normal of a tilted ring', () => {
    const n = new THREE.Vector3(0, 0.4, -1).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    const pts = Array.from({ length: 64 }, (_, i) => {
      const a = (i / 64) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0).applyQuaternion(q).add(new THREE.Vector3(1, 2, 3));
    });
    const fit = planeFit(pts);
    expect(Math.abs(fit.normal.dot(n))).toBeCloseTo(1, 6);
    expect(fit.centroid.distanceTo(new THREE.Vector3(1, 2, 3))).toBeLessThan(1e-9);
  });
});
