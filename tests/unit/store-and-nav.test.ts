import { beforeEach, describe, expect, it } from 'vitest';
import { selectFocusCar, useShowroomStore } from '@/store/useShowroomStore';
import { findNearbyCar, PROXIMITY } from '@/scene/camera/proximity';
import { buildColliders, resolveCollisions } from '@/scene/camera/collision';
import { CAR_COLLIDER_RADIUS, PLAYER_RADIUS, START_VIEW } from '@/config/showroom';
import { BARRIER_RING, STAGE } from '@/config/piazza';
import { barrierPanels, onStage, PANEL } from '@/scene/piazza/layout';
import { GUIDE_TOPICS } from '@/config/guide';
import { NPC_COLLIDER_RADIUS, NPCS } from '@/config/npcs';
import { ART_COLLIDER_RADIUS, ART_PIECES, ART_PROXIMITY, EASEL_COLLIDER_RADIUS, GALLERY } from '@/config/gallery';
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
  it('the closest the walker can get to a car is still inside the focus distance', () => {
    // the walker cannot get closer than the car collider; focus must trigger before that
    expect(PROXIMITY.enterDistance).toBeGreaterThan(CAR_COLLIDER_RADIUS + PLAYER_RADIUS + 1);
  });
});

describe('collisions', () => {
  const colliders = buildColliders();
  it('keeps the walker off every car on its carpet', () => {
    for (const v of VEHICLES) {
      const p = resolveCollisions({ x: v.position[0] + 0.1, z: v.position[2] }, PLAYER_RADIUS, colliders);
      expect(Math.hypot(p.x - v.position[0], p.z - v.position[2])).toBeGreaterThanOrEqual(CAR_COLLIDER_RADIUS + PLAYER_RADIUS - 1e-6);
    }
  });
  it('keeps the walker inside the barrier ring', () => {
    const p = resolveCollisions({ x: 100, z: -100 }, PLAYER_RADIUS, colliders);
    expect(p.x).toBeLessThanOrEqual(BARRIER_RING.maxX);
    expect(p.z).toBeGreaterThanOrEqual(BARRIER_RING.minZ);
  });
  it('starts the visitor inside the walkable area, clear of every collider', () => {
    const [x, , z] = START_VIEW.position;
    const p = resolveCollisions({ x, z }, PLAYER_RADIUS, colliders);
    expect(Math.hypot(p.x - x, p.z - z)).toBeLessThan(1e-6);
  });
  it('places every car (with its carpet) inside the barrier ring, apart from each other and the stage', () => {
    for (const v of VEHICLES) {
      expect(v.position[0] - CAR_COLLIDER_RADIUS).toBeGreaterThan(BARRIER_RING.minX);
      expect(v.position[0] + CAR_COLLIDER_RADIUS).toBeLessThan(BARRIER_RING.maxX);
      expect(v.position[2] - CAR_COLLIDER_RADIUS).toBeGreaterThan(BARRIER_RING.minZ);
      expect(v.position[2] + CAR_COLLIDER_RADIUS).toBeLessThan(BARRIER_RING.maxZ);
      const ds = Math.hypot(v.position[0] - STAGE.position[0], v.position[2] - STAGE.position[1]);
      expect(ds).toBeGreaterThan(Math.hypot(STAGE.width, STAGE.depth) / 2 + CAR_COLLIDER_RADIUS);
    }
    for (let i = 0; i < VEHICLES.length; i++)
      for (let j = i + 1; j < VEHICLES.length; j++) {
        const a = VEHICLES[i].position, b = VEHICLES[j].position;
        expect(Math.hypot(a[0] - b[0], a[2] - b[2])).toBeGreaterThan(2 * CAR_COLLIDER_RADIUS + 2);
      }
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

describe('open-air gallery', () => {
  const colliders = buildColliders();
  it('places every art piece inside the walkable area, clear of cars, stage and each other', () => {
    expect(GALLERY.filter((a) => a.kind === 'painting')).toHaveLength(6);
    for (const a of GALLERY) {
      const [x, z] = a.position;
      expect(x - ART_COLLIDER_RADIUS).toBeGreaterThanOrEqual(BARRIER_RING.minX);
      expect(z).toBeGreaterThan(BARRIER_RING.minZ);
      expect(z).toBeLessThan(BARRIER_RING.maxZ);
      for (const v of VEHICLES) expect(Math.hypot(x - v.position[0], z - v.position[2])).toBeGreaterThan(CAR_COLLIDER_RADIUS + ART_COLLIDER_RADIUS + 1);
      const ds = Math.hypot(x - STAGE.position[0], z - STAGE.position[1]);
      expect(ds).toBeGreaterThan(Math.hypot(STAGE.width, STAGE.depth) / 2 + 0.6 + ART_COLLIDER_RADIUS);
    }
    for (let i = 0; i < GALLERY.length; i++)
      for (let j = i + 1; j < GALLERY.length; j++) {
        const a = GALLERY[i].position, b = GALLERY[j].position;
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(ART_COLLIDER_RADIUS + EASEL_COLLIDER_RADIUS + 0.4);
      }
  });
  it('the walker can step up to a piece close enough to focus it', () => {
    for (const a of GALLERY) {
      // stand in front of the piece (on the visitor side, +X) and look at it
      const p = resolveCollisions({ x: a.position[0] + 0.5, z: a.position[1] }, PLAYER_RADIUS, colliders);
      const near = findNearbyCar(p, { x: -1, z: 0 }, GALLERY.map((q) => ({ id: q.id, x: q.position[0], z: q.position[1] })), null, ART_PROXIMITY);
      expect(near).toBe(a.id);
    }
  });
  it('opens and closes the details panel through the store', () => {
    const st = useShowroomStore.getState();
    st.openArt(ART_PIECES[0].id);
    expect(useShowroomStore.getState().artPanelId).toBe(ART_PIECES[0].id);
    st.openArt(null);
    expect(useShowroomStore.getState().artPanelId).toBe(null);
  });
});

describe('showroom host (guide)', () => {
  it('every tour action points at a real car or a walkable spot', () => {
    const colliders = buildColliders();
    for (const t of GUIDE_TOPICS) {
      expect(t.lines.length).toBeGreaterThan(0);
      const a = t.action;
      if (!a) continue;
      if (a.kind === 'inspect') expect(VEHICLES.some((v) => v.id === a.carId)).toBe(true);
      if (a.kind === 'goto') {
        const [x, , z] = a.position;
        const p = resolveCollisions({ x, z }, PLAYER_RADIUS, colliders);
        expect(Math.hypot(p.x - x, p.z - z)).toBeLessThan(1e-6); // not inside anything, inside the barriers
      }
    }
  });
  it('the goto command is queued for the camera', () => {
    useShowroomStore.getState().gotoView([1, 1.7, 2], [0, 1, 0]);
    const c = useShowroomStore.getState().cameraCommand;
    expect(c?.kind).toBe('goto');
  });
});

describe('visitors (NPCs)', () => {
  it('route stops and waypoints of moving visitors stay clear of cars and standing visitors', () => {
    const standing = NPCS.filter((n) => n.behavior !== 'walk' && n.behavior !== 'tour');
    for (const n of NPCS.filter((m) => m.behavior === 'tour')) {
      for (const node of n.route ?? []) {
        for (const v of VEHICLES) expect(Math.hypot(node.p[0] - v.position[0], node.p[1] - v.position[2])).toBeGreaterThan(CAR_COLLIDER_RADIUS + 0.5);
        for (const o of standing) expect(Math.hypot(node.p[0] - o.position[0], node.p[1] - o.position[1])).toBeGreaterThan(1.5);
      }
    }
  });
  it('stand clear of cars, art, the stage and the visitor start', () => {
    for (const n of NPCS) {
      const [x, z] = n.position;
      for (const v of VEHICLES) expect(Math.hypot(x - v.position[0], z - v.position[2])).toBeGreaterThan(CAR_COLLIDER_RADIUS + NPC_COLLIDER_RADIUS);
      for (const a of GALLERY) expect(Math.hypot(x - a.position[0], z - a.position[1])).toBeGreaterThan(ART_COLLIDER_RADIUS + NPC_COLLIDER_RADIUS);
      const ds = Math.hypot(x - STAGE.position[0], z - STAGE.position[1]);
      expect(ds).toBeGreaterThan(Math.hypot(STAGE.width, STAGE.depth) / 2 + 1);
      expect(Math.hypot(x - START_VIEW.position[0], z - START_VIEW.position[2])).toBeGreaterThan(3);
      // inside visitors are within the barrier ring, the outside one is beyond it
      const inside = x > BARRIER_RING.minX && x < BARRIER_RING.maxX && z > BARRIER_RING.minZ && z < BARRIER_RING.maxZ;
      const moving = n.behavior === 'walk' || n.behavior === 'tour';
      if (!moving) expect(inside).toBe(n.collider);
    }
    // and never inside each other
    for (let i = 0; i < NPCS.length; i++)
      for (let j = i + 1; j < NPCS.length; j++) {
        const a = NPCS[i].position, b = NPCS[j].position;
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(2 * NPC_COLLIDER_RADIUS + 0.5);
      }
  });
});

describe('barrier ring', () => {
  it('stops at the stage: no panel runs into the deck or the truss towers', () => {
    const panels = barrierPanels();
    expect(panels.length).toBeGreaterThan(40);
    for (const p of panels) {
      // both ends and the middle of every panel stay off the stage footprint
      for (const k of [-0.5, 0, 0.5]) {
        const x = p.x + Math.cos(p.yaw) * p.len * k;
        const z = p.z - Math.sin(p.yaw) * p.len * k;
        expect(onStage(x, z)).toBe(false);
      }
      expect(p.len).toBeGreaterThan(0.5); // corner arcs use short panels
      expect(p.len).toBeLessThanOrEqual(PANEL * 1.25);
    }
  });
});
