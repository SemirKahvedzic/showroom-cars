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
import { Particles } from './Particles';
import { SpeedLines } from './SpeedLines';
import { selectTier, useShowroomStore } from '@/store/useShowroomStore';

const WHEELS = ['fl', 'fr', 'rl', 'rr'] as const;
type WheelId = (typeof WHEELS)[number];
const SMOKE = new THREE.Color('#d9d6d1');
const DUST = new THREE.Color('#cdb994');
const TURF = [new THREE.Color('#4d6a28'), new THREE.Color('#5d7a30'), new THREE.Color('#6b5233')];
const tint = new THREE.Color();

/**
 * Largest wheel turn shown per frame (rad). A five-spoke rim repeats every
 * 2π/5 ≈ 1.26 rad; turning more than half of that between two frames makes the
 * eye read it as standing still or spinning backwards (the "wagon-wheel"
 * effect). Capping the shown step keeps the spin readable forwards and in
 * reverse, and the blur disc takes over at speed.
 */
const MAX_WHEEL_STEP = 0.42;

/** Radial motion-blur look of a spinning rim: blurred spokes, bright lip, dark hub (alpha outside). */
function rimBlurTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(40,40,42,0.95)');
  grad.addColorStop(0.2, 'rgba(70,70,74,0.9)');
  grad.addColorStop(0.28, 'rgba(150,150,155,0.75)');
  grad.addColorStop(0.55, 'rgba(120,120,126,0.6)');
  grad.addColorStop(0.82, 'rgba(165,165,170,0.7)');
  grad.addColorStop(0.9, 'rgba(215,215,220,0.85)');
  grad.addColorStop(0.97, 'rgba(90,90,95,0.6)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  // faint concentric streaks: the spokes smeared into rings
  for (let r = 34; r < 108; r += 3) {
    g.strokeStyle = 'rgba(255,255,255,' + (0.04 + Math.random() * 0.06).toFixed(3) + ')';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(128, 128, r, 0, Math.PI * 2);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * A blur disc on the outer face of each wheel (child of the steering pivot: it
 * steers with the wheel but does not spin). Sized from the wheel's own bounds.
 */
function addRimBlur(registry: CarPartRegistry) {
  const tex = rimBlurTexture();
  const mats = {
    front: new THREE.MeshStandardMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, metalness: 0.6, roughness: 0.35 }),
    rear: new THREE.MeshStandardMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, metalness: 0.6, roughness: 0.35 }),
  };
  const geos: THREE.BufferGeometry[] = [];
  for (const w of registry.wheels) {
    w.steerPivot.updateMatrixWorld(true);
    const inv = w.steerPivot.matrixWorld.clone().invert();
    const box = new THREE.Box3();
    w.node.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.computeBoundingBox();
      box.union(m.geometry.boundingBox!.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld)));
    });
    if (box.isEmpty()) continue;
    const side = Math.sign(w.center.x) || 1;
    const radius = ((box.max.y - box.min.y) / 2) * 0.76;
    const geo = new THREE.CircleGeometry(radius, 40).rotateY((side * Math.PI) / 2);
    geos.push(geo);
    const disc = new THREE.Mesh(geo, w.id[0] === 'f' ? mats.front : mats.rear);
    const mid = box.getCenter(new THREE.Vector3());
    disc.position.set((side > 0 ? box.max.x : box.min.x) + side * 0.004, mid.y, mid.z);
    disc.renderOrder = 2;
    disc.name = w.id + '__blur';
    w.steerPivot.add(disc);
  }
  return {
    mats,
    dispose: () => {
      tex.dispose();
      mats.front.dispose();
      mats.rear.dispose();
      geos.forEach((g) => g.dispose());
    },
  };
}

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

    const rimBlur = addRimBlur(registry);
    const skids = new SkidMarks();
    // tyre smoke, dust and turf; fewer particles on the lightest quality tier
    const particles = new Particles(selectTier(useShowroomStore.getState()) === 'performance' ? 320 : 720);
    const speedLines = new SpeedLines();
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
      rimBlur,
      particles,
      speedLines,
      forwardZ: def.forwardZ,
    };
  }, [gltf, config]);

  useEffect(
    () => () => {
      rig.rimBlur.dispose();
      rig.registry.dispose();
      rig.skids.dispose();
      rig.particles.dispose();
      rig.speedLines.dispose();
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
    /** wheel angles as shown (front / rear axle) and the simulated angles last frame */
    shownF: 0,
    shownR: 0,
    lastF: 0,
    lastR: 0,
    /** fractional particles owed per wheel (frame-rate independent emission) */
    smokeAcc: { fl: 0, fr: 0, rl: 0, rr: 0 } as Record<WheelId, number>,
    dustAcc: { fl: 0, fr: 0, rl: 0, rr: 0 } as Record<WheelId, number>,
    turfAcc: { fl: 0, fr: 0, rl: 0, rr: 0 } as Record<WheelId, number>,
    wheelHit: {} as TrackHit,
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
      rig.particles.clear();
      rig.speedLines.reset();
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
    // wheels: follow the simulated spin (forwards and in reverse), at most MAX_WHEEL_STEP per frame
    const dF = sim.wheelRotFront - s.lastF;
    const dR = sim.wheelRotRear - s.lastR;
    s.lastF = sim.wheelRotFront;
    s.lastR = sim.wheelRotRear;
    s.shownF += THREE.MathUtils.clamp(dF, -MAX_WHEEL_STEP, MAX_WHEEL_STEP);
    s.shownR += THREE.MathUtils.clamp(dR, -MAX_WHEEL_STEP, MAX_WHEEL_STEP);
    for (const w of rig.registry.wheels) {
      const rot = w.id === 'rl' || w.id === 'rr' ? s.shownR : s.shownF;
      w.spinPivot.quaternion.setFromAxisAngle(tmp.X, rig.forwardZ * rot);
    }
    // rim blur fades in with the wheel's angular speed (rad/s)
    const wF = dt > 0 ? Math.abs(dF) / dt : 0;
    const wR = dt > 0 ? Math.abs(dR) / dt : 0;
    rig.rimBlur.mats.front.opacity = THREE.MathUtils.smoothstep(wF, 18, 55) * 0.9;
    rig.rimBlur.mats.rear.opacity = THREE.MathUtils.smoothstep(wR, 18, 55) * 0.9;
    // lamps: headlights toggle, brake lights (dim running light with headlights on)
    const kl = 1 - Math.exp(-dt * 14);
    s.head += ((ds.headlights ? 1 : 0) - s.head) * kl;
    s.tail += ((sim.braking ? 1 : ds.headlights ? 0.3 : 0) - s.tail) * kl;
    setLamp(rig.registry.lamps.get('head'), s.head);
    setLamp(rig.registry.lamps.get('tail'), s.tail);

    // ---------- skid marks, tyre smoke, dust ----------
    body.updateMatrixWorld(true);
    if (!paused) {
      const wv = sim.worldVelocity();
      for (const id of WHEELS) {
        const rear = id[0] === 'r';
        const slide = rear ? sim.slideRear : sim.slideFront;
        tmp.v.copy(rig.wheelPos[id]).setY(0);
        body.localToWorld(tmp.v);
        // the surface under this wheel (one wheel can be on the grass while the others are not)
        const surf = track.surface(track.query(tmp.v.x, tmp.v.z, s.hint, s.wheelHit));
        rig.skids.add(id, tmp.v.x, tmp.v.z, sim.speed > 1.5 && surf !== 'grass' ? slide : 0);
        emitWheel(id, tmp.v.x, tmp.v.z, surf === 'grass', slide, wv, dt);
      }
    }
    rig.particles.update(paused ? 0 : dt);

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

    // ---------- camera + wind streaks ----------
    updateCamera(dt, ds.camera, speed);
    const wv2 = sim.worldVelocity();
    rig.speedLines.update(sim.x, sim.z, paused ? 0 : wv2.x, paused ? 0 : wv2.z, camera);
  });

  /**
   * Particles from one wheel: white tyre smoke while it slides or spins on the
   * asphalt (drift, handbrake, burnout, locked brakes), and a cloud of dust plus
   * flying chips of turf while it runs on the grass.
   */
  function emitWheel(id: WheelId, x: number, z: number, onGrass: boolean, slide: number, wv: { x: number; z: number }, dt: number) {
    const s = st.current;
    const P = rig.particles;
    const speed = sim.speed;
    const rnd = Math.random;
    if (!onGrass) {
      s.dustAcc[id] = s.turfAcc[id] = 0;
      const k = THREE.MathUtils.smoothstep(slide, 0.28, 0.9);
      if (k <= 0) return;
      s.smokeAcc[id] += 38 * k * dt;
      while (s.smokeAcc[id] >= 1) {
        s.smokeAcc[id] -= 1;
        const g = 0.92 + rnd() * 0.08;
        P.emit({
          x: x + (rnd() - 0.5) * 0.3,
          y: 0.3,
          z: z + (rnd() - 0.5) * 0.3,
          vx: wv.x * 0.25 + (rnd() - 0.5) * 1.2,
          vy: 0.45 + rnd() * 0.5,
          vz: wv.z * 0.25 + (rnd() - 0.5) * 1.2,
          life: 1.5 + rnd() * 1.3,
          size0: 0.45,
          size1: 2.4 + rnd() * 1.6,
          alpha: 0.12 + 0.3 * k,
          color: tint.copy(SMOKE).multiplyScalar(g),
          gravity: 0.25,
          drag: 1.4,
          hard: 0,
        });
      }
      return;
    }
    s.smokeAcc[id] = 0;
    if (speed < 2) return;
    const rear = id[0] === 'r';
    // dust cloud, mostly from the driven rear wheels
    s.dustAcc[id] += Math.min(34, 6 + speed * 1.3) * (rear ? 1 : 0.5) * dt;
    while (s.dustAcc[id] >= 1) {
      s.dustAcc[id] -= 1;
      P.emit({
        x: x + (rnd() - 0.5) * 0.4,
        y: 0.25,
        z: z + (rnd() - 0.5) * 0.4,
        vx: wv.x * 0.12 + (rnd() - 0.5) * 1.5,
        vy: 0.8 + rnd() * 1.0,
        vz: wv.z * 0.12 + (rnd() - 0.5) * 1.5,
        life: 1.2 + rnd() * 1.1,
        size0: 0.8,
        size1: 3.2 + rnd() * 2,
        alpha: 0.26 + Math.min(0.16, speed * 0.004),
        color: tint.copy(DUST).multiplyScalar(0.85 + rnd() * 0.25),
        gravity: 0.1,
        drag: 1.7,
        hard: 0,
      });
    }
    // chips of turf flung up and back by the tyres
    if (!rear) return;
    s.turfAcc[id] += Math.min(30, speed * 1.4) * dt;
    const fx = Math.sin(sim.heading);
    const fz = Math.cos(sim.heading);
    while (s.turfAcc[id] >= 1) {
      s.turfAcc[id] -= 1;
      const back = speed * (0.08 + rnd() * 0.1);
      P.emit({
        x,
        y: 0.15,
        z,
        vx: wv.x * 0.55 - fx * back + (rnd() - 0.5) * 2.2,
        vy: 2.2 + rnd() * 2.8,
        vz: wv.z * 0.55 - fz * back + (rnd() - 0.5) * 2.2,
        life: 0.8 + rnd() * 0.5,
        size0: 0.07 + rnd() * 0.07,
        size1: 0.07 + rnd() * 0.07,
        alpha: 1,
        color: TURF[(rnd() * TURF.length) | 0],
        gravity: -9.8,
        drag: 0.5,
        hard: 1,
      });
    }
  }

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
    // a fine buzz at high speed (felt through the chassis), smooth rather than random
    const buzz = THREE.MathUtils.smoothstep(speed, 45, 85) * 0.012;
    const jx2 = jx + (Math.sin(s.time * 41) + Math.sin(s.time * 67) * 0.6) * buzz * 0.5;
    const jy = (Math.random() - 0.5) * shake + (sim.surface === 'kerb' && speed > 5 ? (Math.random() - 0.5) * 0.02 : 0) + (Math.sin(s.time * 53) + Math.sin(s.time * 29) * 0.5) * buzz;

    if (mode === 'cockpit' || mode === 'hood') {
      camera.near = mode === 'cockpit' ? 0.03 : 0.1;
      camera.updateProjectionMatrix();
      const p = mode === 'cockpit' ? rig.eye : rig.hood;
      tmp.v.copy(p);
      (mode === 'cockpit' ? rig.tilt : body).localToWorld(tmp.v.set(p.x, p.y - (mode === 'cockpit' ? FERRARI_458_DRIVE.cgHeight : 0), p.z));
      camera.position.set(tmp.v.x + jx2, tmp.v.y + jy, tmp.v.z);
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
    camera.position.set(s.camPos.x + jx2, s.camPos.y + jy, s.camPos.z);
    tmp.look.set(sim.x + Math.sin(sim.heading) * 2.2, 0.85, sim.z + Math.cos(sim.heading) * 2.2);
    camera.lookAt(tmp.look);
    camera.updateProjectionMatrix();
  }

  return (
    <>
      <primitive object={rig.body} />
      <primitive object={rig.skids.mesh} />
      <primitive object={rig.particles.mesh} />
      <primitive object={rig.speedLines.mesh} />
    </>
  );
}
