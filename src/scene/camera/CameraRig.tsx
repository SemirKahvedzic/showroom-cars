'use client';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import CameraControls from 'camera-controls';
import gsap from 'gsap';
import { EYE_HEIGHT, PLAYER_RADIUS, type Vec3 } from '@/config/showroom';
import { activeVehicles, getVehicle } from '@/config/vehicles';
import { activeVenue } from '@/config/venues';
import { useShowroomStore } from '@/store/useShowroomStore';
import { pickVehicle, vehicleRegistry } from '../vehicles/registry';
import { buildColliders, resolveCollisions } from './collision';
import { virtualInput, walkPoint } from './virtualInput';
import { isTouchDevice } from '@/config/device';
import { findNearbyCar } from './proximity';
import { activeArt, ART_PROXIMITY } from '@/config/gallery';
import { STAGE, STAGE_BOX } from '@/config/piazza';

CameraControls.install({
  THREE: {
    Vector2: THREE.Vector2,
    Vector3: THREE.Vector3,
    Vector4: THREE.Vector4,
    Quaternion: THREE.Quaternion,
    Matrix4: THREE.Matrix4,
    Spherical: THREE.Spherical,
    Box3: THREE.Box3,
    Sphere: THREE.Sphere,
    Raycaster: THREE.Raycaster,
  },
});

const WALK_SPEED = 2.4;
const RUN_SPEED = 5.5;
/** point-and-click / tap-to-walk: travel speed, farthest reachable click, arrival radius */
const POINT_SPEED = 3.4;
const POINT_MAX_DIST = 40;
const POINT_ARRIVE = 0.12;
/** how fast the view turns toward where the visitor is walking (rad/s) */
const POINT_TURN = 2.4;
const LOOK_LOCKED = 0.0022;
const LOOK_DRAG = 0.0036;
const PITCH_LIMIT = 1.45;
const CLICK_TOLERANCE = 6;
const TRANSITION_TIME = 1.6;
const INSPECT_DISTANCE = 6.2;
/**
 * Orbit zoom-out cap. Neighbouring cars stand 10 m apart and reach ~2.5 m from their
 * centre, so beyond ~7.5 m the orbit swings through the next car — keep a margin.
 */
const MAX_INSPECT_DISTANCE = 6.8;
/** Horizontal start distance (inspect height is ~1.35 m above the focus → stays below the cap). */
const inspectStart = (fit: number) => Math.min(INSPECT_DISTANCE * fit, 6.5);
const INSPECT_HEIGHT = 2.1;
const CAR_FOCUS_Y = 0.75;
const DEFAULT_FOV = 62;
const INTERIOR_FOV = { min: 38, max: 78, default: 66 };
const ENTER_LEG_1 = 1.5;
const ENTER_LEG_2 = 1.3;

interface Flight {
  start: number;
  duration: number;
  arc: boolean;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  onDone: () => void;
}

const ease = gsap.parseEase('power2.inOut');

/** Circle mouse cursor for the 3D view (white ring with a dark outline, hotspot at the centre). */
const CIRCLE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="7" fill="none" stroke="rgba(0,0,0,0.55)" stroke-width="3.5"/><circle cx="12" cy="12" r="7" fill="none" stroke="white" stroke-width="1.6"/></svg>',
)}") 12 12, auto`;


/** Whether a pointer of this type walks by clicking / tapping the ground (per the walk menu). */
function pointWalkFor(pointerType: string) {
  const st = useShowroomStore.getState();
  return pointerType === 'mouse' ? st.walkDesktop === 'point' : st.walkTouch === 'point';
}

type Spot = { id: string; x: number; z: number };
const targetsByVenue = new Map<string, { art: Spot[]; cars: Spot[] }>();
/** Art pieces and interactive cars of the active venue (computed once per venue). */
function walkTargets() {
  const id = activeVenue().id;
  let t = targetsByVenue.get(id);
  if (!t) {
    t = {
      art: activeArt().map((a) => ({ id: a.id, x: a.position[0], z: a.position[1] })),
      cars: activeVehicles().filter((v) => v.model).map((v) => ({ id: v.id, x: v.position[0], z: v.position[2] })),
    };
    targetsByVenue.set(id, t);
  }
  return t;
}

interface ExplorePose {
  position: THREE.Vector3;
  yaw: number;
  pitch: number;
}

function poseFromLookAt(position: Vec3, target: Vec3): ExplorePose {
  const p = new THREE.Vector3(...position);
  const d = new THREE.Vector3(...target).sub(p).normalize();
  return { position: p, yaw: Math.atan2(-d.x, -d.z), pitch: Math.asin(THREE.MathUtils.clamp(d.y, -1, 1)) };
}

function forwardFrom(yaw: number, pitch: number) {
  return new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
}

/** Invisible boxes that keep the orbit camera above the paving, inside the square and out of the stage. */
/** True if a world point lies inside the stage's box (with a margin). */
export function insideStage(p: THREE.Vector3, margin = 0.5) {
  if (activeVenue().id !== 'piazza') return false;
  const q = new THREE.Vector3(p.x - STAGE.position[0], p.y, p.z - STAGE.position[1]).applyAxisAngle(new THREE.Vector3(0, 1, 0), -STAGE.yaw);
  const { halfX, zMin, zMax, height } = STAGE_BOX;
  return Math.abs(q.x) < halfX + margin && q.z > zMin - margin && q.z < zMax + margin && q.y < height + margin;
}

/** Oriented box around the whole stage (deck, truss, canopy, stairs, speakers). */
function stageCollider(mat: THREE.Material) {
  const { halfX, zMin, zMax, height } = STAGE_BOX;
  const m = new THREE.Mesh(new THREE.BoxGeometry(halfX * 2, height, zMax - zMin), mat);
  const local = new THREE.Vector3(0, height / 2, (zMin + zMax) / 2).applyAxisAngle(new THREE.Vector3(0, 1, 0), STAGE.yaw);
  m.position.set(STAGE.position[0] + local.x, local.y, STAGE.position[1] + local.z);
  m.rotation.y = STAGE.yaw;
  m.updateMatrixWorld(true);
  return m;
}

function buildOrbitColliders(): THREE.Mesh[] {
  const mat = new THREE.MeshBasicMaterial();
  const mk = (size: Vec3, pos: Vec3) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
    m.position.set(...pos);
    m.updateMatrixWorld(true);
    return m;
  };
  const venue = activeVenue();
  const boxes = venue.orbitBoxes.map(([size, pos]) => mk(size, pos));
  return venue.id === 'piazza' ? [...boxes, stageCollider(mat)] : boxes;
}

/**
 * Owns the camera. Exactly one controller drives it at a time:
 *  - explore:    first-person walker (WASD/Shift + pointer-lock or drag look) with collisions
 *  - transition: GSAP tween between poses (no user input)
 *  - inspect:    camera-controls orbit around the selected vehicle
 */
export function CameraRig() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const dom = gl.domElement;

  const controls = useMemo(() => new CameraControls(camera, dom), [camera, dom]);
  const colliders = useMemo(() => buildColliders(), []);
  const keys = useRef(new Set<string>());
  const velocity = useRef(new THREE.Vector3());
  const venue = activeVenue();
  const START_VIEW = venue.startView;
  // what the walker can walk up to in this venue
  const { art: ART_SPOTS, cars: INTERACTIVE_CARS } = walkTargets();
  const look = useRef(poseFromLookAt(START_VIEW.position, START_VIEW.target));
  const savedExplore = useRef<ExplorePose | null>(null);
  const flight = useRef<Flight | null>(null);
  /** point-walk progress, to notice when an obstacle blocks the way */
  const pointProgress = useRef({ dist: Infinity, stuckFor: 0 });

  // ---------- setup ----------
  useEffect(() => {
    const { ACTION } = CameraControls;
    controls.enabled = false;
    controls.minDistance = 3.2;
    controls.maxDistance = MAX_INSPECT_DISTANCE;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.smoothTime = 0.35;
    controls.draggingSmoothTime = 0.12;
    controls.dollySpeed = 0.6;
    controls.mouseButtons.left = ACTION.ROTATE;
    controls.mouseButtons.middle = ACTION.DOLLY;
    controls.mouseButtons.right = ACTION.NONE;
    controls.mouseButtons.wheel = ACTION.DOLLY;
    controls.touches.one = ACTION.TOUCH_ROTATE;
    controls.touches.two = ACTION.TOUCH_DOLLY;
    controls.touches.three = ACTION.NONE;
    controls.colliderMeshes = buildOrbitColliders();

    camera.position.copy(look.current.position);
    camera.rotation.set(look.current.pitch, look.current.yaw, 0, 'YXZ');
    return () => controls.dispose();
  }, [controls, camera]);

  // ---------- transitions ----------
  /**
   * Starts a camera flight. Progress is wall-clock based (not frame based) so a
   * transition always takes TRANSITION_TIME even on slow GPUs.
   */
  const flyTo = (
    toPos: THREE.Vector3,
    toTarget: THREE.Vector3,
    onDone: () => void,
    opts: { duration?: number; arc?: boolean; fromTarget?: THREE.Vector3 } = {},
  ) => {
    controls.enabled = false;
    walkPoint.target = null;
    walkPoint.hover = null;
    useShowroomStore.getState().setMode('transition');
    const fromPos = camera.position.clone();
    const fromDir = camera.getWorldDirection(new THREE.Vector3());
    const fromTarget = opts.fromTarget ?? fromPos.clone().addScaledVector(fromDir, Math.max(2, fromPos.distanceTo(toTarget)));
    flight.current = {
      start: performance.now(),
      duration: opts.duration ?? TRANSITION_TIME,
      arc: opts.arc ?? true,
      fromPos,
      toPos,
      fromTarget,
      toTarget,
      onDone,
    };
  };

  // ---------- interior (driver seat) ----------
  const interiorLook = useRef({ yaw: 0, pitch: THREE.MathUtils.degToRad(-8) });

  /** Exterior orbit pose for a car, on the side of `side` (defaults to the camera). */
  const inspectPoseFor = (id: string, side?: THREE.Vector3) => {
    const v = getVehicle(id)!;
    const focus = new THREE.Vector3(v.position[0], CAR_FOCUS_Y, v.position[2]);
    const dir = (side ?? camera.position).clone().sub(focus).setY(0);
    if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
    dir.normalize();
    const fit = THREE.MathUtils.clamp(1.6 / (camera.aspect + 0.55), 1, 1.7);
    const dest = focus.clone().addScaledVector(dir, inspectStart(fit) * 0.85).setY(INSPECT_HEIGHT);
    const IB = activeVenue().inspectBounds;
    dest.x = THREE.MathUtils.clamp(dest.x, IB.minX + 0.8, IB.maxX - 1.0);
    dest.z = THREE.MathUtils.clamp(dest.z, IB.minZ + 0.8, IB.maxZ - 1.0);
    // never start the orbit inside the stage: swing around the car until the spot is clear
    for (let k = 0; k < 24 && insideStage(dest); k++) {
      const off = dest.clone().sub(focus).setY(0).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 12);
      dest.set(focus.x + off.x, dest.y, focus.z + off.z);
    }
    return { dest, focus };
  };

  const enterCar = (id: string) => {
    const c = vehicleRegistry.getController(id);
    const st = useShowroomStore.getState();
    if (!c || !c.registry.caps.interior || st.occupiedCarId) return;
    const { interior } = c.def;
    if (st.mode === 'explore') {
      savedExplore.current = { position: camera.position.clone(), yaw: look.current.yaw, pitch: look.current.pitch };
    }
    if (document.pointerLockElement) document.exitPointerLock();
    st.setOccupiedCar(id);
    // Open the entry door (if the car has one). It stays open; the user can close it from inside.
    const door = interior.entryDoor;
    if (door && !st.cars[id]?.parts[door]) st.togglePart(id, door, true);

    const eye = c.toWorld(interior.eye);
    const forward = c.toWorld([interior.eye[0], interior.eye[1] - 0.05, interior.eye[2] + 3 * c.def.forwardZ]);
    // approach the open door looking into the cabin, then follow the configured
    // waypoints (straight legs, no arc) through the opening into the seat
    const legs: Leg[] = [
      { pos: c.toWorld(interior.approach), target: eye, duration: ENTER_LEG_1, arc: true },
      ...interior.path.map((p) => ({ pos: c.toWorld(p), target: forward, duration: ENTER_LEG_2 * 0.6, arc: false })),
      { pos: eye, target: forward, duration: ENTER_LEG_2, arc: false },
    ];
    flyChain(legs, () => {
      interiorLook.current = { yaw: 0, pitch: THREE.MathUtils.degToRad(-8) };
      camera.fov = INTERIOR_FOV.default;
      camera.updateProjectionMatrix();
      useShowroomStore.getState().setMode('interior');
    });
  };

  interface Leg {
    pos: THREE.Vector3;
    target: THREE.Vector3;
    duration: number;
    arc: boolean;
  }
  /** Runs flight legs back to back; each leg starts looking where the previous ended. */
  const flyChain = (legs: Leg[], onDone: () => void) => {
    const run = (i: number, fromTarget?: THREE.Vector3) => {
      if (i >= legs.length) return onDone();
      const l = legs[i];
      flyTo(l.pos, l.target, () => run(i + 1, l.target), { duration: l.duration, arc: l.arc, fromTarget });
    };
    run(0);
  };

  const exitCar = (after?: () => void) => {
    const st = useShowroomStore.getState();
    const id = st.occupiedCarId;
    const c = vehicleRegistry.getController(id);
    if (!id || !c) return;
    if (document.pointerLockElement) document.exitPointerLock();
    const { interior } = c.def;
    // Never pass through a closed door: open it for the exit and restore it afterwards.
    const door = interior.entryDoor;
    const doorWasClosed = !!door && !st.cars[id]?.parts[door];
    if (door && doorWasClosed) st.togglePart(id, door, true);
    const approach = c.toWorld(interior.approach);
    const eye = c.toWorld(interior.eye);
    const outward = approach.clone().add(approach.clone().sub(eye).setY(0).normalize().multiplyScalar(2));
    camera.fov = DEFAULT_FOV;
    camera.updateProjectionMatrix();
    // reverse of the entry path: waypoints → door → exterior orbit pose
    const { dest, focus } = inspectPoseFor(id, approach);
    const legs: Leg[] = [
      ...[...interior.path].reverse().map((p) => ({ pos: c.toWorld(p), target: outward, duration: ENTER_LEG_2 * 0.6, arc: false })),
      { pos: approach, target: outward, duration: ENTER_LEG_2, arc: false },
      { pos: dest, target: focus, duration: TRANSITION_TIME, arc: true },
    ];
    const leaveSeat = () =>
      flyChain(legs, () => {
        controls.setLookAt(dest.x, dest.y, dest.z, focus.x, focus.y, focus.z, false);
        controls.enabled = true;
        const s2 = useShowroomStore.getState();
        s2.setOccupiedCar(null);
        if (door && doorWasClosed) s2.togglePart(id, door, false);
        s2.setMode('inspect');
        after?.();
      });
    useShowroomStore.getState().setMode('transition');
    if (door && doorWasClosed) {
      // wait until the door has swung far enough before moving through the opening
      const wait = () => (c.doors.isOpenEnough(door, 0.75) ? leaveSeat() : requestAnimationFrame(wait));
      wait();
    } else leaveSeat();
  };

  const enterInspect = (id: string) => {
    const v = getVehicle(id);
    if (!v) return;
    const st = useShowroomStore.getState();
    if (st.mode === 'explore') {
      savedExplore.current = {
        position: camera.position.clone(),
        yaw: look.current.yaw,
        pitch: look.current.pitch,
      };
    }
    if (document.pointerLockElement) document.exitPointerLock();
    const focus = new THREE.Vector3(v.position[0], CAR_FOCUS_Y, v.position[2]);
    // approach from the camera's side of the car, biased toward the front of the room
    const dir = camera.position.clone().sub(focus).setY(0);
    if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
    dir.normalize().lerp(new THREE.Vector3(0.25, 0, 1).normalize(), 0.35).normalize();
    // portrait screens need more distance to frame a ~4.5 m long car (capped: neighbouring cars)
    const fit = THREE.MathUtils.clamp(1.6 / (camera.aspect + 0.55), 1, 1.7);
    const dest = focus.clone().addScaledVector(dir, inspectStart(fit)).setY(INSPECT_HEIGHT);
    const IB = activeVenue().inspectBounds;
    dest.x = THREE.MathUtils.clamp(dest.x, IB.minX + 0.8, IB.maxX - 1.0);
    dest.z = THREE.MathUtils.clamp(dest.z, IB.minZ + 0.8, IB.maxZ - 1.0);
    // never start the orbit inside the stage: swing around the car until the spot is clear
    for (let k = 0; k < 24 && insideStage(dest); k++) {
      const off = dest.clone().sub(focus).setY(0).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 12);
      dest.set(focus.x + off.x, dest.y, focus.z + off.z);
    }
    flyTo(dest, focus, () => {
      controls.setLookAt(dest.x, dest.y, dest.z, focus.x, focus.y, focus.z, false);
      controls.enabled = true;
      useShowroomStore.getState().setMode('inspect');
    });
  };

  const enterExplore = (pose: ExplorePose) => {
    const target = pose.position.clone().add(forwardFrom(pose.yaw, pose.pitch));
    flyTo(pose.position.clone(), target, () => {
      look.current = { position: pose.position.clone(), yaw: pose.yaw, pitch: pose.pitch };
      velocity.current.set(0, 0, 0);
      useShowroomStore.getState().setMode('explore');
    });
  };

  const command = useShowroomStore((s) => s.cameraCommand);
  useEffect(() => {
    if (!command) return;
    if (command.kind === 'enterCar') return enterCar(command.id);
    if (command.kind === 'exitCar') return exitCar();
    if (useShowroomStore.getState().occupiedCarId) {
      // Any other camera command while seated: leave the car first, then run it.
      return exitCar(() => useShowroomStore.setState({ cameraCommand: { ...command, nonce: command.nonce + 0.5 } }));
    }
    if (command.kind === 'inspect') enterInspect(command.id);
    else if (command.kind === 'explore') enterExplore(savedExplore.current ?? poseFromLookAt(START_VIEW.position, START_VIEW.target));
    else if (command.kind === 'goto') {
      savedExplore.current = null;
      enterExplore(poseFromLookAt(command.position, command.target));
    }
    else {
      savedExplore.current = null;
      enterExplore(poseFromLookAt(START_VIEW.position, START_VIEW.target));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command]);

  // ---------- input ----------
  useEffect(() => {
    const store = useShowroomStore;
    const isTyping = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      keys.current.add(e.code);
      const st = store.getState();
      if (e.code === 'Escape' && st.mode === 'interior') return st.exitCar();
      if (e.code === 'Escape' && st.mode === 'inspect') st.exploreMode();
      if (st.mode === 'interior' || st.mode === 'transition') return;
      const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
      const cars = activeVehicles();
      if (n >= 0 && cars[n]) st.inspectVehicle(cars[n].id);
      if (e.code === 'KeyR') st.resetCamera();
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => keys.current.delete(e.code);
    const onBlur = () => keys.current.clear();

    // Drag deltas come from clientX/Y: touch pointer events report movementX/Y = 0.
    let down: { x: number; y: number; lx: number; ly: number; moved: number } | null = null;
    const ndc = new THREE.Vector2();
    const toNdc = (e: PointerEvent) => {
      const r = dom.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      return ndc;
    };
    // where a ray through the pointer meets the ground (y = 0), pushed out of obstacles
    const raycaster = new THREE.Raycaster();
    const groundHit = (e: PointerEvent) => {
      raycaster.setFromCamera(toNdc(e), camera);
      const { origin, direction } = raycaster.ray;
      if (direction.y > -0.02) return null; // at or above the horizon
      const t = -origin.y / direction.y;
      if (t > POINT_MAX_DIST) return null;
      const p = { x: origin.x + direction.x * t, z: origin.z + direction.z * t };
      return resolveCollisions(p, PLAYER_RADIUS, colliders);
    };
    const onPointerLeave = () => {
      walkPoint.hover = null;
    };
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: 0 };
      const m = store.getState().mode;
      if ((m === 'explore' || m === 'interior') && !document.pointerLockElement) dom.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      const st = store.getState();
      const locked = document.pointerLockElement === dom;
      const dx = down ? e.clientX - down.lx : 0;
      const dy = down ? e.clientY - down.ly : 0;
      if (down) {
        down.lx = e.clientX;
        down.ly = e.clientY;
      }
      if (st.mode === 'interior') {
        const L = interiorLook.current;
        if (locked) {
          L.yaw -= e.movementX * LOOK_LOCKED;
          L.pitch -= e.movementY * LOOK_LOCKED;
        } else if (down) {
          down.moved += Math.abs(dx) + Math.abs(dy);
          if (down.moved > CLICK_TOLERANCE) {
            L.yaw += dx * LOOK_DRAG;
            L.pitch += dy * LOOK_DRAG;
          }
        }
        return;
      }
      if (st.mode === 'explore') {
        if (locked) {
          look.current.yaw -= e.movementX * LOOK_LOCKED;
          look.current.pitch -= e.movementY * LOOK_LOCKED;
        } else if (down) {
          // drag-to-look ("grab the world")
          down.moved += Math.abs(dx) + Math.abs(dy);
          if (down.moved > CLICK_TOLERANCE) {
            look.current.yaw += dx * LOOK_DRAG;
            look.current.pitch += dy * LOOK_DRAG;
          }
        }
        look.current.pitch = THREE.MathUtils.clamp(look.current.pitch, -PITCH_LIMIT, PITCH_LIMIT);
      } else if (down) {
        down.moved += Math.abs(dx) + Math.abs(dy);
      }
      // hover feedback
      if (!down && st.mode !== 'transition') {
        const id = locked ? pickVehicle(camera) : pickVehicle(camera, toNdc(e));
        if (id !== st.hoveredId) st.setHovered(id);
        // point-and-click: preview where a click would take the visitor
        walkPoint.hover = !locked && !id && st.mode === 'explore' && e.pointerType === 'mouse' && pointWalkFor('mouse') ? groundHit(e) : null;
        dom.style.cursor = locked ? 'none' : id ? 'pointer' : st.mode === 'inspect' ? 'grab' : CIRCLE_CURSOR;
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.button !== 0 || !down) return;
      const wasClick = down.moved <= CLICK_TOLERANCE;
      down = null;
      if (dom.hasPointerCapture(e.pointerId)) dom.releasePointerCapture(e.pointerId);
      if (!wasClick) return;
      const st = store.getState();
      if (st.mode === 'transition') return;
      const locked = document.pointerLockElement === dom;
      if (st.mode === 'interior') {
        // click inside the cabin → immersive mouse-look (no vehicle picking while seated)
        if (!locked && e.pointerType === 'mouse') (dom.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => undefined);
        return;
      }
      const id = locked ? pickVehicle(camera) : pickVehicle(camera, toNdc(e));
      if (id) {
        if (id !== st.selectedId || st.mode !== 'inspect') st.inspectVehicle(id);
      } else if (st.mode === 'explore' && !locked && pointWalkFor(e.pointerType)) {
        // click / tap on the ground → walk there
        const hit = groundHit(e);
        if (hit) {
          walkPoint.target = hit;
          walkPoint.hover = null; // the preview comes back on the next mouse move
        }
      } else if (st.mode === 'explore' && !locked && e.pointerType === 'mouse') {
        // click on empty space → immersive mouse-look
        const req = dom.requestPointerLock() as unknown as Promise<void> | undefined;
        req?.catch?.(() => undefined);
      }
    };
    const onLockChange = () => {
      const locked = document.pointerLockElement === dom;
      store.getState().setPointerLocked(locked);
      dom.style.cursor = locked ? 'none' : CIRCLE_CURSOR;
    };
    const onWheel = (e: WheelEvent) => {
      if (store.getState().mode !== 'interior') return;
      e.preventDefault();
      camera.fov = THREE.MathUtils.clamp(camera.fov + Math.sign(e.deltaY) * 3, INTERIOR_FOV.min, INTERIOR_FOV.max);
      camera.updateProjectionMatrix();
    };
    dom.addEventListener('wheel', onWheel, { passive: false });

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    const onPointerCancel = () => {
      down = null;
    };
    dom.addEventListener('pointercancel', onPointerCancel);
    dom.addEventListener('pointerleave', onPointerLeave);
    document.addEventListener('pointerlockchange', onLockChange);
    dom.style.touchAction = 'none';
    dom.style.cursor = CIRCLE_CURSOR;
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointercancel', onPointerCancel);
      dom.removeEventListener('pointerleave', onPointerLeave);
      walkPoint.hover = null;
      walkPoint.target = null;
      document.removeEventListener('pointerlockchange', onLockChange);
      dom.removeEventListener('wheel', onWheel);
    };
  }, [dom, camera, colliders]);

  // ---------- per-frame ----------
  const tmp = useMemo(
    () => ({ fwd: new THREE.Vector3(), right: new THREE.Vector3(), wish: new THREE.Vector3(), euler: new THREE.Euler(0, 0, 0, 'YXZ'), p: { x: 0, z: 0 }, flyPos: new THREE.Vector3(), flyTarget: new THREE.Vector3(), carQuat: new THREE.Quaternion(), lookQuat: new THREE.Quaternion() }),
    [],
  );
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const mode = useShowroomStore.getState().mode;
    const fl = flight.current;
    if (fl) {
      const raw = Math.min(1, (performance.now() - fl.start) / (fl.duration * 1000));
      const t = ease(raw);
      tmp.flyPos.lerpVectors(fl.fromPos, fl.toPos, t);
      // slight arc so long flights don't clip low furniture
      if (fl.arc) tmp.flyPos.y += Math.sin(t * Math.PI) * Math.min(1.2, fl.fromPos.distanceTo(fl.toPos) * 0.08);
      tmp.flyTarget.lerpVectors(fl.fromTarget, fl.toTarget, t);
      camera.position.copy(tmp.flyPos);
      camera.lookAt(tmp.flyTarget);
      if (raw >= 1) {
        flight.current = null;
        fl.onDone();
      }
      return;
    }
    if (mode === 'inspect') {
      controls.update(dt);
      return;
    }
    if (mode === 'interior') {
      // camera locked to the driver eye point, orientation relative to the car body
      const c = vehicleRegistry.getController(useShowroomStore.getState().occupiedCarId);
      if (!c) return;
      const I = c.def.interior;
      const L = interiorLook.current;
      const yawLim = THREE.MathUtils.degToRad(I.yawLimitDeg);
      L.yaw = THREE.MathUtils.clamp(L.yaw, -yawLim, yawLim);
      L.pitch = THREE.MathUtils.clamp(L.pitch, THREE.MathUtils.degToRad(I.pitchMinDeg), THREE.MathUtils.degToRad(I.pitchMaxDeg));
      c.toWorld(I.eye, camera.position);
      c.registry.root.getWorldQuaternion(tmp.carQuat);
      // a camera looks down its −Z: for a +Z-forward model add π, for a −Z-forward model none
      tmp.euler.set(L.pitch, (c.def.forwardZ === 1 ? Math.PI : 0) + L.yaw, 0, 'YXZ');
      camera.quaternion.copy(tmp.carQuat).multiply(tmp.lookQuat.setFromEuler(tmp.euler));
      return;
    }
    if (mode !== 'explore') return;

    const L = look.current;
    const k = keys.current;
    tmp.fwd.set(-Math.sin(L.yaw), 0, -Math.cos(L.yaw));
    tmp.right.set(Math.cos(L.yaw), 0, -Math.sin(L.yaw));
    tmp.wish.set(0, 0, 0);
    // the keyboard walks only when the chosen walking style uses it (not with point-and-click / tap-to-walk)
    const ws = useShowroomStore.getState();
    const keysWalk = isTouchDevice() ? ws.walkTouch === 'joystick' : ws.walkDesktop === 'keys';
    if (keysWalk) {
      if (k.has('KeyW') || k.has('ArrowUp')) tmp.wish.add(tmp.fwd);
      if (k.has('KeyS') || k.has('ArrowDown')) tmp.wish.sub(tmp.fwd);
      if (k.has('KeyD') || k.has('ArrowRight')) tmp.wish.add(tmp.right);
      if (k.has('KeyA') || k.has('ArrowLeft')) tmp.wish.sub(tmp.right);
    }
    const run = keysWalk && (k.has('ShiftLeft') || k.has('ShiftRight'));
    if (tmp.wish.lengthSq() > 0) tmp.wish.normalize().multiplyScalar(run ? RUN_SPEED : WALK_SPEED);
    // analog touch joystick (magnitude → speed, full deflection = brisk walk)
    if (virtualInput.x || virtualInput.y) {
      tmp.wish.addScaledVector(tmp.fwd, virtualInput.y * WALK_SPEED * 1.3).addScaledVector(tmp.right, virtualInput.x * WALK_SPEED * 1.3);
    }
    // point-and-click / tap-to-walk: head for the clicked spot (keys or the joystick take over)
    const goal = walkPoint.target;
    if (goal && tmp.wish.lengthSq() > 0) walkPoint.target = null;
    else if (goal) {
      const gx = goal.x - L.position.x;
      const gz = goal.z - L.position.z;
      const dist = Math.hypot(gx, gz);
      // arrived, or blocked (an obstacle keeps the walker from getting closer)
      const stuck = pointProgress.current.dist - dist < 0.002 * dt * 60;
      pointProgress.current.stuckFor = stuck ? pointProgress.current.stuckFor + dt : 0;
      pointProgress.current.dist = dist;
      if (dist < POINT_ARRIVE || pointProgress.current.stuckFor > 0.6) {
        walkPoint.target = null;
        pointProgress.current = { dist: Infinity, stuckFor: 0 };
      } else {
        // ease in over the last metre
        const speed = POINT_SPEED * Math.min(1, dist / 1.0 + 0.25);
        tmp.wish.set(gx / dist, 0, gz / dist).multiplyScalar(speed);
        // turn the view gently toward the way we're going
        if (dist > 0.6) {
          const want = Math.atan2(-gx, -gz);
          const diff = Math.atan2(Math.sin(want - L.yaw), Math.cos(want - L.yaw));
          L.yaw += THREE.MathUtils.clamp(diff, -POINT_TURN * dt, POINT_TURN * dt) * Math.min(1, Math.abs(diff) * 2);
        }
      }
    } else pointProgress.current = { dist: Infinity, stuckFor: 0 };
    velocity.current.lerp(tmp.wish, 1 - Math.exp(-dt * 9));

    tmp.p.x = L.position.x + velocity.current.x * dt;
    tmp.p.z = L.position.z + velocity.current.z * dt;
    resolveCollisions(tmp.p, PLAYER_RADIUS, colliders);
    L.position.set(tmp.p.x, EYE_HEIGHT, tmp.p.z);

    camera.position.copy(L.position);
    tmp.euler.set(L.pitch, L.yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(tmp.euler);

    // walking up to an interactive car and looking at it focuses it (hotspots + controls)
    const st = useShowroomStore.getState();
    const near = findNearbyCar(L.position, tmp.fwd, INTERACTIVE_CARS, st.nearbyCarId);
    if (near !== st.nearbyCarId) st.setNearby(near);
    // ...and the same for the art pieces of the open-air gallery
    const art = findNearbyCar(L.position, tmp.fwd, ART_SPOTS, st.nearbyArtId, ART_PROXIMITY);
    if (art !== st.nearbyArtId) st.setNearbyArt(art);
  });

  return null;
}
