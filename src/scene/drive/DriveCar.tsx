'use client';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { DRIVE_CAR_ID, FERRARI_458_DRIVE, TRACK } from '@/config/drive';
import { getVehicle } from '@/config/vehicles';
import { VehicleSim } from '@/drive/physics';
import { InputManager, type DriveAction } from '@/drive/input';
import { EngineAudio } from '@/drive/audio';
import { wrapAngle, type Track, type TrackHit } from '@/drive/track';
import { telemetry, useDriveStore, type DriveCamera } from '@/store/useDriveStore';
import { DRACO_PATH, disposePreparedVehicle, prepareVehicle } from '../vehicles/VehicleModel';
import { CarPartRegistry } from '../vehicles/interaction/CarPartRegistry';
import { SteeringController } from '../vehicles/interaction/SteeringController';
import { setLamp } from '../vehicles/interaction/LightingController';
import { SkidMarks } from './SkidMarks';

const CAMERA_FOV: Record<DriveCamera, number> = { chase: 58, far: 52, cockpit: 68, hood: 64 };
/** barrier restitution and scrape friction */
const WALL_BOUNCE = 0.25;
const WALL_SCRAPE = 0.97;

/** Builds the drivable rig around the prepared showroom model. */
function useCarRig() {
  const config = getVehicle(DRIVE_CAR_ID)!;
  const gltf = useGLTF(config.modelUrl, DRACO_PATH);

  const rig = useMemo(() => {
    const prepared = prepareVehicle(gltf.scene, config);
    const def = config.model!;
    // body (physics pose: CG on the ground, +Z forward, +X left)
    //  └ tilt (body roll / pitch, pivots at CG height)
    //     └ offset (turns the model nose to +Z, puts the CG at the origin)
    //        └ pivot (normalized model from prepareVehicle)
    const body = new THREE.Group();
    body.name = 'drive-car';
    const tilt = new THREE.Group();
    const offset = new THREE.Group();
    body.add(tilt);
    tilt.add(offset);
    offset.add(prepared.pivot);
    const ry = prepared.pivot.rotation.y;
    offset.rotation.y = -Math.atan2(def.forwardZ * Math.sin(ry), def.forwardZ * Math.cos(ry));
    body.updateMatrixWorld(true);

    const registry = new CarPartRegistry(prepared.root, def);
    if (registry.issues.length) console.warn('[drive]', registry.issues);
    const steering = new SteeringController(registry.wheels, registry.steeringWheel, def.wheels.maxSteerDeg, def.steeringWheel.ratio);

    // axle positions measured from the wheel pivots (body frame)
    body.updateMatrixWorld(true);
    const wheelPos: Record<string, THREE.Vector3> = {};
    for (const w of registry.wheels) wheelPos[w.id] = body.worldToLocal(w.steerPivot.getWorldPosition(new THREE.Vector3()));
    const frontZ = (wheelPos.fl.z + wheelPos.fr.z) / 2;
    const rearZ = (wheelPos.rl.z + wheelPos.rr.z) / 2;
    const wheelbase = frontZ - rearZ;
    const wheelRadius = (wheelPos.fl.y + wheelPos.rl.y) / 2;
    // centre of gravity from the static weight distribution
    const cgZ = rearZ + wheelbase * FERRARI_458_DRIVE.frontWeight;
    const cgH = FERRARI_458_DRIVE.cgHeight;
    tilt.position.y = cgH;
    offset.position.set(0, -cgH, -cgZ);
    body.updateMatrixWorld(true);
    for (const k in wheelPos) wheelPos[k].z -= cgZ;

    // footprint for barrier collisions
    const box = new THREE.Box3().setFromObject(offset);
    const half = { x: (box.max.x - box.min.x) / 2, front: box.max.z, rear: -box.min.z };

    // driver eye and bonnet camera in body frame
    const eye = body.worldToLocal(prepared.root.localToWorld(new THREE.Vector3(...def.interior.eye)));
    const hood = new THREE.Vector3(0, 1.02, frontZ - cgZ + 0.15);

    const skids = new SkidMarks();
    return {
      prepared,
      body,
      tilt,
      registry,
      steering,
      geo: { a: frontZ - cgZ, b: cgZ - rearZ, wheelRadius },
      wheelPos,
      half,
      eye,
      hood,
      skids,
      forwardZ: def.forwardZ,
    };
  }, [gltf, config]);

  useEffect(
    () => () => {
      rig.registry.dispose();
      rig.skids.dispose();
      disposePreparedVehicle(rig.prepared);
    },
    [rig],
  );
  return rig;
}

/**
 * The driven car: vehicle simulation, barrier collisions, lap timing, wheel / lamp
 * animation, skid marks, engine sound and the follow cameras — one frame loop so
 * the order (input → physics → visuals → camera) is explicit.
 */
export function DriveCar({ track }: { track: Track }) {
  const rig = useCarRig();
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const sim = useMemo(() => new VehicleSim(FERRARI_458_DRIVE, rig.geo), [rig]);
  const audio = useMemo(() => new EngineAudio(), []);

  const st = useRef({
    hint: -1,
    hit: {} as TrackHit,
    time: 0,
    lapStart: null as number | null,
    sectors: 0,
    prevS: 0,
    pitch: 0,
    roll: 0,
    camYaw: 0,
    camPos: new THREE.Vector3(),
    camInit: false,
    shake: 0,
    tail: 0,
    head: 0,
  });

  const placeOnTrack = useMemo(
    () => (grid: boolean) => {
      const s = st.current;
      let i: number;
      if (grid) i = track.wrap(-Math.round(TRACK.gridOffset / track.step));
      else i = track.nearest(sim.x, sim.z);
      // grid slot on the right half of the road, like a pole position
      const lateral = grid ? -2.5 : 0;
      sim.place(track.px[i] + track.tz[i] * lateral, track.pz[i] - track.tx[i] * lateral, track.heading(i));
      s.hint = i;
      s.prevS = i * track.step;
      s.lapStart = null;
      s.sectors = 0;
      s.camInit = false;
      if (grid) rig.skids.clear();
    },
    [track, sim, rig],
  );

  // input + discrete actions
  const input = useMemo(() => {
    const onAction = (a: DriveAction) => {
      const ds = useDriveStore.getState();
      if (a === 'camera') ds.cycleCamera();
      else if (a === 'reset') ds.requestReset(false);
      else if (a === 'lights') ds.toggleHeadlights();
      else if (a === 'pause') ds.setPaused(!ds.paused);
      else if (a === 'mute') ds.toggleMute();
      else if (a === 'help') ds.setHelpOpen(!ds.helpOpen);
      else if (a === 'assists') ds.toggleAssists();
    };
    return new InputManager(onAction);
  }, []);

  useEffect(() => {
    input.attach();
    // audio may only start after a user gesture
    const unlock = () => audio.start();
    window.addEventListener('keydown', unlock);
    window.addEventListener('pointerdown', unlock);
    return () => {
      input.detach();
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('pointerdown', unlock);
      audio.dispose();
    };
  }, [input, audio]);

  // mute follows the store
  useEffect(
    () =>
      useDriveStore.subscribe((s, p) => {
        if (s.muted !== p.muted) audio.setMuted(s.muted);
        if (s.paused !== p.paused) audio.setMuted(s.muted || s.paused);
        if (s.coachSpeaking !== p.coachSpeaking) audio.setDucked(s.coachSpeaking);
      }),
    [audio],
  );

  // reset requests (R / button / pause menu)
  const resetNonce = useDriveStore((s) => s.resetNonce);
  useEffect(() => {
    placeOnTrack(useDriveStore.getState().resetToGrid);
  }, [resetNonce, placeOnTrack]);

  // initial placement + ready flag
  useEffect(() => {
    placeOnTrack(true);
    useDriveStore.getState().setReady(true);
    if (new URLSearchParams(window.location.search).has('debug')) {
      (window as unknown as Record<string, unknown>).__drive = { sim, track, rig, camera, store: useDriveStore, telemetry, input };
    }
    return () => useDriveStore.getState().setReady(false);
  }, [placeOnTrack, sim, track, rig, camera, input]);

  const tmp = useMemo(
    () => ({ v: new THREE.Vector3(), q: new THREE.Quaternion(), q2: new THREE.Quaternion(), look: new THREE.Vector3(), X: new THREE.Vector3(1, 0, 0), Y: new THREE.Vector3(0, 1, 0) }),
    [],
  );

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20);
    const s = st.current;
    const ds = useDriveStore.getState();
    const paused = ds.paused || ds.helpOpen;

    // ---------- input + simulation ----------
    const inp = input.poll(dt);
    sim.assists = ds.assists;
    if (ds.autoSteer) {
      // the driver only has pedals: steering is automatic, no handbrake
      inp.steer = sim.gear < 0 ? 0 : autoSteer();
      inp.handbrake = false;
    }
    if (!paused) {
      track.query(sim.x, sim.z, s.hint, s.hit);
      sim.update(dt, inp, track.surface(s.hit));
      s.time += dt;
      collideWalls(dt);
      if (ds.autoSteer) keepOnRoad();
    }
    track.query(sim.x, sim.z, s.hint, s.hit);
    s.hint = s.hit.index;

    // ---------- lap timing ----------
    if (!paused) lapTiming();

    // ---------- car visuals ----------
    const { body, tilt } = rig;
    body.position.set(sim.x, 0, sim.z);
    body.rotation.y = sim.heading;
    // body pitch / roll from the felt accelerations (critically smoothed)
    const k = 1 - Math.exp(-dt * 8);
    s.pitch += (THREE.MathUtils.clamp(-sim.ax * 0.0035, -0.045, 0.045) - s.pitch) * k;
    s.roll += (THREE.MathUtils.clamp(sim.ay * 0.0045, -0.05, 0.05) - s.roll) * k;
    tilt.rotation.set(s.pitch, 0, s.roll);

    rig.steering.setAngle(sim.steerAngle);
    for (const w of rig.registry.wheels) {
      const rot = w.id === 'rl' || w.id === 'rr' ? sim.wheelRotRear : sim.wheelRotFront;
      w.spinPivot.quaternion.setFromAxisAngle(tmp.X, rig.forwardZ * rot);
    }
    // lamps: headlights toggle, brake lights (dim running light with headlights on)
    const kl = 1 - Math.exp(-dt * 14);
    s.head += ((ds.headlights ? 1 : 0) - s.head) * kl;
    s.tail += ((sim.braking ? 1 : ds.headlights ? 0.3 : 0) - s.tail) * kl;
    setLamp(rig.registry.lamps.get('head'), s.head);
    setLamp(rig.registry.lamps.get('tail'), s.tail);

    // ---------- skid marks ----------
    body.updateMatrixWorld(true);
    if (!paused) {
      for (const id of ['fl', 'fr', 'rl', 'rr'] as const) {
        const rear = id[0] === 'r';
        const strength = (rear ? sim.slideRear : sim.slideFront) * (sim.surface === 'grass' ? 0 : 1);
        tmp.v.copy(rig.wheelPos[id]).setY(0);
        body.localToWorld(tmp.v);
        rig.skids.add(id, tmp.v.x, tmp.v.z, sim.speed > 1.5 ? strength : 0);
      }
    }

    // ---------- telemetry + sound ----------
    const speed = sim.speed;
    telemetry.speedKmh = Math.abs(sim.vx) * 3.6;
    telemetry.rpm = sim.rpm;
    telemetry.gear = sim.gear;
    telemetry.lapTime = s.lapStart === null ? null : s.time - s.lapStart;
    telemetry.offTrack = sim.surface === 'grass';
    telemetry.assist = sim.assistActive;
    const fwdDot = Math.sin(sim.heading) * s.hit.tx + Math.cos(sim.heading) * s.hit.tz;
    telemetry.wrongWay = speed > 4 && fwdDot < -0.3 && sim.vx > 0;
    telemetry.progress = s.hit.s / track.length;
    telemetry.x = sim.x;
    telemetry.z = sim.z;
    telemetry.heading = sim.heading;
    if (!paused) audio.update(sim.rpm, sim.gear < 0 ? inp.brake : inp.throttle, Math.max(sim.slideRear, sim.slideFront * 0.8), speed);

    // ---------- camera ----------
    updateCamera(dt, ds.camera, speed);
  });

  /**
   * Pure-pursuit steering toward a point on the centreline ahead (look-ahead grows
   * with speed). Returns the steering input −1…1 for the simulation, normalised by
   * the speed-sensitive steering range the simulation applies.
   */
  function autoSteer() {
    const s = st.current;
    const spec = FERRARI_458_DRIVE;
    const speed = Math.max(sim.speed, 3);
    const la = track.wrap(s.hint + Math.round((6 + speed * 0.55) / track.step));
    // aim a little toward the inside of upcoming bends (smoother line than the exact centre)
    const k = track.curvature[la];
    const inside = THREE.MathUtils.clamp(k * 40, -2, 2);
    const tx = track.px[la] + track.tz[la] * inside;
    const tz = track.pz[la] - track.tx[la] * inside;
    const dx = tx - sim.x;
    const dz = tz - sim.z;
    const ld = Math.hypot(dx, dz);
    const alpha = wrapAngle(Math.atan2(dx, dz) - sim.heading);
    const L = rig.geo.a + rig.geo.b;
    const delta = Math.atan2(2 * L * Math.sin(alpha), Math.max(ld, 1));
    const kk = Math.min(1, Math.abs(sim.vx) / spec.highSpeedSteerAt);
    const maxSteer = ((spec.maxSteerDeg + (spec.highSpeedSteerDeg - spec.maxSteerDeg) * Math.sqrt(kk)) * Math.PI) / 180;
    return THREE.MathUtils.clamp(delta / maxSteer, -1, 1);
  }

  /** Auto-steer mode: the car can't leave the asphalt (soft edge, no bounce). */
  function keepOnRoad() {
    const s = st.current;
    const h = track.query(sim.x, sim.z, s.hint);
    const lim = track.halfWidth - 1.15;
    const over = Math.abs(h.lateral) - lim;
    if (over <= 0) return;
    const sign = -Math.sign(h.lateral); // back toward the centre
    const nx = h.nx * sign;
    const nz = h.nz * sign;
    sim.x += nx * over;
    sim.z += nz * over;
    // drop the velocity component that carries the car off the road, keep the rest
    const v = sim.worldVelocity();
    const vn = v.x * nx + v.z * nz;
    if (vn < 0) sim.setWorldVelocity(v.x - vn * nx, v.z - vn * nz);
    // turn the nose back along the road
    const along = Math.atan2(h.tx, h.tz);
    const fwd = sim.vx >= 0 ? along : along + Math.PI;
    sim.heading += wrapAngle(fwd - sim.heading) * 0.15;
    sim.r *= 0.7;
  }

  function collideWalls(dt: number) {
    const s = st.current;
    const W = TRACK.wallOffset;
    const { half } = rig;
    const sn = Math.sin(sim.heading);
    const cs = Math.cos(sim.heading);
    let hitSpeed = 0;
    // four footprint corners (body frame: +Z forward, +X left)
    for (const [lx, lz] of [
      [half.x, half.front],
      [-half.x, half.front],
      [half.x, -half.rear],
      [-half.x, -half.rear],
    ]) {
      const cx = sim.x + lz * sn + lx * cs;
      const cz = sim.z + lz * cs - lx * sn;
      const h = track.query(cx, cz, s.hint);
      const pen = Math.abs(h.lateral) - W;
      if (pen <= 0) continue;
      // inward normal (back toward the centreline)
      const sign = -Math.sign(h.lateral);
      const nx = h.nx * sign;
      const nz = h.nz * sign;
      sim.x += nx * pen;
      sim.z += nz * pen;
      const v = sim.worldVelocity();
      const vn = v.x * nx + v.z * nz;
      if (vn < 0) {
        hitSpeed = Math.max(hitSpeed, -vn);
        let wx = v.x - (1 + WALL_BOUNCE) * vn * nx;
        let wz = v.z - (1 + WALL_BOUNCE) * vn * nz;
        wx *= WALL_SCRAPE;
        wz *= WALL_SCRAPE;
        sim.setWorldVelocity(wx, wz);
        // a glancing hit turns the car along the wall instead of spinning it
        sim.r *= 0.5;
      }
    }
    if (hitSpeed > 0) s.shake = Math.min(1, s.shake + hitSpeed / 15);
    s.shake = Math.max(0, s.shake - dt * 2.5);
  }

  function lapTiming() {
    const s = st.current;
    const L = track.length;
    const sNow = s.hit.s;
    const crossedForward = s.prevS > L - 40 && sNow < 40;
    const crossedBack = s.prevS < 40 && sNow > L - 40;
    // sectors: must pass 1/3 and 2/3 of the lap for a valid time
    if (sNow > L / 3 && sNow < L / 2) s.sectors |= 1;
    if (sNow > (2 * L) / 3 && sNow < (5 * L) / 6) s.sectors |= 2;
    if (crossedForward) {
      if (s.lapStart !== null && s.sectors === 3) useDriveStore.getState().finishLap(s.time - s.lapStart);
      s.lapStart = s.time;
      s.sectors = 0;
    } else if (crossedBack) {
      s.lapStart = null;
      s.sectors = 0;
    }
    s.prevS = sNow;
  }

  function updateCamera(dt: number, mode: DriveCamera, speed: number) {
    const s = st.current;
    const { body } = rig;
    const fov = CAMERA_FOV[mode] + (mode === 'chase' || mode === 'far' ? Math.min(14, speed * 0.16) : Math.min(8, speed * 0.08));
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov += (fov - camera.fov) * (1 - Math.exp(-dt * 4));
      camera.updateProjectionMatrix();
    }
    const shake = s.shake * s.shake * 0.12;
    const jx = (Math.random() - 0.5) * shake;
    const jy = (Math.random() - 0.5) * shake + (sim.surface === 'kerb' && speed > 5 ? (Math.random() - 0.5) * 0.02 : 0);

    if (mode === 'cockpit' || mode === 'hood') {
      camera.near = mode === 'cockpit' ? 0.03 : 0.1;
      camera.updateProjectionMatrix();
      const p = mode === 'cockpit' ? rig.eye : rig.hood;
      tmp.v.copy(p);
      (mode === 'cockpit' ? rig.tilt : body).localToWorld(tmp.v.set(p.x, p.y - (mode === 'cockpit' ? FERRARI_458_DRIVE.cgHeight : 0), p.z));
      camera.position.set(tmp.v.x + jx, tmp.v.y + jy, tmp.v.z);
      // look along the car, glancing slightly into the corner
      const yaw = sim.heading + Math.PI + sim.steerAngle * 0.35;
      tmp.q.setFromAxisAngle(tmp.Y, yaw);
      tmp.q2.setFromAxisAngle(tmp.X, mode === 'cockpit' ? -0.06 - s.pitch : -0.04);
      camera.quaternion.copy(tmp.q).multiply(tmp.q2);
      s.camInit = false;
      return;
    }

    camera.near = 0.1;
    const dist = mode === 'far' ? 9.6 : 6.1;
    const height = mode === 'far' ? 3.3 : 1.95;
    // follow the heading with a little lag; when sliding, swing toward the travel direction
    const travel = speed > 3 ? Math.atan2(sim.worldVelocity().x, sim.worldVelocity().z) : sim.heading;
    const reversing = sim.vx < -1;
    const targetYaw = reversing ? sim.heading : sim.heading + wrapAngle(travel - sim.heading) * 0.35;
    if (!s.camInit) {
      s.camYaw = targetYaw;
      s.camInit = true;
      s.camPos.set(sim.x - Math.sin(targetYaw) * dist, height, sim.z - Math.cos(targetYaw) * dist);
    }
    s.camYaw += wrapAngle(targetYaw - s.camYaw) * (1 - Math.exp(-dt * 4.5));
    const want = tmp.v.set(sim.x - Math.sin(s.camYaw) * dist, height, sim.z - Math.cos(s.camYaw) * dist);
    // keep the camera inside the barriers
    const h = track.query(want.x, want.z, s.hint);
    const lim = TRACK.wallOffset - 0.6;
    if (Math.abs(h.lateral) > lim) {
      const push = Math.abs(h.lateral) - lim;
      const sign = -Math.sign(h.lateral);
      want.x += h.nx * sign * push;
      want.z += h.nz * sign * push;
    }
    s.camPos.lerp(want, 1 - Math.exp(-dt * 12));
    camera.position.set(s.camPos.x + jx, s.camPos.y + jy, s.camPos.z);
    tmp.look.set(sim.x + Math.sin(sim.heading) * 2.2, 0.85, sim.z + Math.cos(sim.heading) * 2.2);
    camera.lookAt(tmp.look);
    camera.updateProjectionMatrix();
  }

  return (
    <>
      <primitive object={rig.body} />
      <primitive object={rig.skids.mesh} />
    </>
  );
}
