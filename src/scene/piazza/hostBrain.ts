import * as THREE from 'three';
import { getArtPiece } from '@/config/gallery';
import { getVehicle } from '@/config/vehicles';
import { activeVenueId } from '@/config/venueState';
import { CAR_SPOT } from '@/config/villa';
import { useShowroomStore } from '@/store/useShowroomStore';
import { resolveCollisions, type Collider } from '../camera/collision';

/** What the host's body does this frame (read by the figure's procedural animation). */
export interface HostPose {
  /** stride phase (rad) and stride amplitude (0 standing … 1 walking) */
  phase: number;
  amp: number;
  /** where the head looks (world) */
  look: THREE.Vector3;
  /** 0…1: hand gestures while she speaks */
  talk: number;
  /** 0…1: the left arm points at `pointAt` (the piece she is presenting) */
  point: number;
  pointAt: THREE.Vector3;
}

const HOST_RADIUS = 0.3;
/** she never comes closer to the visitor than this (m) */
const PERSONAL_SPACE = 0.85;
/** farther than this (a reset, a guided "walk me there" flight): she reappears behind the visitor */
const TELEPORT_DIST = 14;
/** the visitor counts as standing once slower than this (m/s) … */
const STILL_SPEED = 0.35;
/** … for this long (s): then she steps into view beside them */
const STILL_DELAY = 0.7;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The showroom host's behaviour: walks behind the visitor while they move; once
 * they stop she steps up beside them, into view, turns to them and — when they
 * stopped at a car or an artwork — presents it, pointing at it while she speaks.
 * Movement is steered (not path-found): she slides around exhibits with the
 * walker's colliders and never walks into the visitor.
 */
export class HostBrain {
  private init = false;
  private vel = new THREE.Vector3();
  private player = new THREE.Vector3();
  private playerPrev = new THREE.Vector3();
  private playerSpeed = 0;
  private moveDir = new THREE.Vector3(0, 0, -1);
  private stillFor = 0;
  /** which side of the visitor she stands on (+1 right, −1 left) */
  private side = 1;
  private presenting = false;
  /** view direction latched when she stepped into view (turning the head a little doesn't move her) */
  private presentFwd = new THREE.Vector3(0, 0, -1);
  private presentRight = new THREE.Vector3(1, 0, 0);
  private talk = 0;
  private point = 0;
  private lookSmooth = new THREE.Vector3();
  private p = { x: 0, z: 0 };
  readonly pose: HostPose = { phase: 0, amp: 0, look: new THREE.Vector3(), talk: 0, point: 0, pointAt: new THREE.Vector3() };
  // scratch
  private fwd = new THREE.Vector3();
  private right = new THREE.Vector3();
  private target = new THREE.Vector3();
  private want = new THREE.Vector3();
  private focus = new THREE.Vector3();

  private wasExploring = true;
  private stuckFor = 0;

  /** Outside Explore: stands where she is (finishing her last step), only her gaze follows the camera. */
  private hold(holder: THREE.Object3D, camera: THREE.Camera, dt: number) {
    const st = useShowroomStore.getState();
    this.vel.set(0, 0, 0);
    this.presenting = false;
    this.stillFor = 0;
    this.pose.amp += (0 - this.pose.amp) * Math.min(1, dt * 6);
    this.talk += ((st.hostSpeaking ? 1 : 0) - this.talk) * Math.min(1, dt * 3);
    this.point += (0 - this.point) * Math.min(1, dt * 3.5);
    this.pose.talk = this.talk;
    this.pose.point = this.point;
    this.lookSmooth.lerp(this.want.set(camera.position.x, camera.position.y - 0.05, camera.position.z), Math.min(1, dt * 4));
    this.pose.look.copy(this.lookSmooth);
    holder.updateMatrixWorld(true);
    return this.pose;
  }
  private detourFor = 0;
  private detourSign = 1;

  private colliders: Collider[];

  /**
   * @param colliders the walker's colliders. She walks on the floor (feet at y = 0), so raised
   * floors the visitor may step onto — the villa car's plinth, whose walker collider is smaller
   * than the plinth — are kept clear in full.
   */
  constructor(colliders: Collider[]) {
    this.colliders = [...colliders];
    if (activeVenueId() === 'villa') {
      const [x, , z] = CAR_SPOT.position;
      this.colliders.push({ kind: 'circle', x, z, r: CAR_SPOT.plinthRadius + 0.05 });
    }
  }

  /**
   * Steers `desired` (velocity, mutated) around the round obstacles ahead (cars,
   * plinths, standing visitors): looks ~2.2 m ahead and bends the path to pass
   * the nearest blocking circle on the side she is already on. While a detour is
   * active (she got stuck), the path is turned sideways instead.
   */
  private avoid(pos: THREE.Vector3, desired: THREE.Vector3, speed: number) {
    const dx = desired.x / speed, dz = desired.z / speed;
    if (this.detourFor > 0) {
      // 75° to the detour side
      const c = Math.cos(1.3), s = Math.sin(1.3) * this.detourSign;
      desired.set((dx * c - dz * s) * speed, 0, (dx * s + dz * c) * speed);
      return;
    }
    const look = Math.min(2.2, 0.6 + speed * 0.7);
    let best: { along: number; lat: number; clear: number } | null = null;
    for (const col of this.colliders) {
      if (col.kind !== 'circle') continue;
      const cx = col.x - pos.x, cz = col.z - pos.z;
      const along = cx * dx + cz * dz; // distance ahead
      if (along < -0.2 || along > look + col.r) continue;
      const lat = cx * -dz + cz * dx; // left (+) / right (−) of the path
      const clear = col.r + HOST_RADIUS + 0.15;
      if (Math.abs(lat) >= clear) continue;
      if (!best || along < best.along) best = { along, lat, clear };
    }
    if (!best) return;
    // steer to pass it: away from its centre, harder the closer and more head-on it is
    const away = best.lat >= 0 ? -1 : 1; // obstacle left → go right
    const push = (1 - Math.abs(best.lat) / best.clear) * THREE.MathUtils.clamp(1.4 - best.along / (look + best.clear), 0.4, 1.2);
    const lx = -dz * away, lz = dx * away;
    const nx = dx + lx * push * 1.6, nz = dz + lz * push * 1.6;
    const n = Math.hypot(nx, nz) || 1;
    desired.set((nx / n) * speed, 0, (nz / n) * speed);
  }

  update(holder: THREE.Object3D, camera: THREE.Camera, dt: number, t: number) {
    const st = useShowroomStore.getState();
    const exploring = st.mode === 'explore';
    // she only follows while the visitor walks in Explore; while they inspect a car, sit in one or
    // the camera flies somewhere, she stays where she is
    if (!exploring && this.init) {
      this.wasExploring = false;
      return this.hold(holder, camera, dt);
    }
    // the visitor's feet
    this.player.set(camera.position.x, 0, camera.position.z);
    camera.getWorldDirection(this.fwd).setY(0);
    if (this.fwd.lengthSq() < 1e-6) this.fwd.set(0, 0, -1);
    this.fwd.normalize();
    this.right.set(-this.fwd.z, 0, this.fwd.x);
    if (!this.wasExploring) {
      // back in Explore (the camera jumped back from Inspect / a flight): no phantom walking speed
      this.wasExploring = true;
      this.playerPrev.copy(this.player);
      this.playerSpeed = 0;
    }

    if (!this.init) {
      this.init = true;
      // first frame: just in front of the visitor, to their right, turned toward them
      holder.position.copy(this.player).addScaledVector(this.fwd, 2.0).addScaledVector(this.right, 0.95);
      this.playerPrev.copy(this.player);
      this.lookSmooth.set(camera.position.x, camera.position.y, camera.position.z);
    }

    // visitor speed and heading (the way they walk, not only where they look)
    const step = this.player.distanceTo(this.playerPrev);
    const instSpeed = dt > 0 ? step / dt : 0;
    this.playerSpeed += (instSpeed - this.playerSpeed) * Math.min(1, dt * 6);
    if (step > 1e-4) this.moveDir.lerp(this.target.copy(this.player).sub(this.playerPrev).normalize(), Math.min(1, dt * 5)).normalize();
    this.playerPrev.copy(this.player);
    this.stillFor = this.playerSpeed < STILL_SPEED ? this.stillFor + dt : 0;

    // what the visitor is looking at: a car or a piece of art
    let hasFocus = false;
    const art = getArtPiece(st.nearbyArtId);
    const car = !art ? getVehicle(st.nearbyCarId) : null;
    if (art) {
      const y = art.kind === 'sculpture' ? art.plinth + art.height * 0.55 : art.kind === 'product' ? 1.0 : art.plinth;
      this.focus.set(art.position[0], y, art.position[1]);
      hasFocus = true;
    } else if (car) {
      this.focus.set(car.position[0], 0.8, car.position[2]);
      hasFocus = true;
    }

    // ---- where she wants to be ----
    const toHost = this.want.copy(holder.position).sub(this.player);
    const distToPlayer = toHost.length();
    const standing = this.stillFor > STILL_DELAY || !exploring;
    if (standing && !this.presenting) {
      // stepping into view: stay on the side she is already on (no crossing in front of the visitor)
      this.side = toHost.dot(this.right) >= 0 ? 1 : -1;
      // with a focus, prefer the side the piece is NOT on, so she doesn't block it
      if (hasFocus) {
        const fs = this.want.copy(this.focus).setY(0).sub(this.player).dot(this.right);
        if (Math.abs(fs) > 0.6) this.side = fs > 0 ? -1 : 1;
      }
    }
    if (standing) {
      // latch the view when stepping into view, and again when the visitor turned so far that she's out of sight
      const dir = this.target.copy(holder.position).sub(this.player).setY(0);
      const outOfView = dir.lengthSq() > 1e-4 && dir.normalize().dot(this.fwd) < Math.cos(THREE.MathUtils.degToRad(48));
      if (!this.presenting || outOfView) {
        if (this.presenting) this.side = this.right.dot(dir) >= 0 ? 1 : -1;
        this.presentFwd.copy(this.fwd);
        this.presentRight.copy(this.right);
      }
    }
    this.presenting = standing;
    if (this.presenting) {
      // in view, slightly ahead and to the side, facing the visitor
      this.target.copy(this.player).addScaledVector(this.presentFwd, 1.8).addScaledVector(this.presentRight, this.side * 1.0);
    } else {
      // following: a little behind, offset to her side
      const perpX = -this.moveDir.z, perpZ = this.moveDir.x;
      this.target.copy(this.player).addScaledVector(this.moveDir, -1.7);
      this.target.x += perpX * this.side * 0.55;
      this.target.z += perpZ * this.side * 0.55;
    }
    this.p.x = this.target.x;
    this.p.z = this.target.z;
    resolveCollisions(this.p, HOST_RADIUS, this.colliders);
    this.target.set(this.p.x, 0, this.p.z);

    // far away (reset, guided flight): reappear behind the visitor, out of view
    if (distToPlayer > TELEPORT_DIST && exploring) {
      holder.position.copy(this.player).addScaledVector(this.fwd, -2.4).addScaledVector(this.right, this.side * 0.6);
      this.vel.set(0, 0, 0);
    }

    // ---- steering ----
    const to = this.want.copy(this.target).sub(holder.position).setY(0);
    const dist = to.length();
    // keep pace with the visitor, close the gap, never run off
    const maxSpeed = dist > 5 ? 5.8 : 3.2;
    const speed = dist < 0.12 ? 0 : Math.min(maxSpeed, this.playerSpeed * (this.presenting ? 0 : 1) + dist * 1.6);
    const desired = dist > 1e-4 ? to.multiplyScalar(speed / dist) : to.set(0, 0, 0);
    if (speed > 0) this.avoid(holder.position, desired, speed);
    this.vel.lerp(desired, 1 - Math.exp(-dt * 5));

    const ox = holder.position.x, oz = holder.position.z;
    this.p.x = ox + this.vel.x * dt;
    this.p.z = oz + this.vel.z * dt;
    resolveCollisions(this.p, HOST_RADIUS, this.colliders);
    // personal space around the visitor
    const dx = this.p.x - this.player.x, dz = this.p.z - this.player.z;
    const d = Math.hypot(dx, dz);
    if (d < PERSONAL_SPACE) {
      const k = d > 1e-4 ? PERSONAL_SPACE / d : 0;
      this.p.x = d > 1e-4 ? this.player.x + dx * k : this.player.x + this.right.x * this.side * PERSONAL_SPACE;
      this.p.z = d > 1e-4 ? this.player.z + dz * k : this.player.z + this.right.z * this.side * PERSONAL_SPACE;
      // ...without being pushed onto a plinth or into a wall
      resolveCollisions(this.p, HOST_RADIUS, this.colliders);
    }
    holder.position.set(this.p.x, 0, this.p.z);
    const moved = Math.hypot(this.p.x - ox, this.p.z - oz);
    const actual = dt > 0 ? moved / dt : 0;
    // stuck (pressed against something the look-ahead missed, e.g. a wall corner): detour sideways for a while
    if (speed > 0.6 && actual < speed * 0.25) this.stuckFor += dt;
    else this.stuckFor = Math.max(0, this.stuckFor - dt * 0.5);
    if (this.stuckFor > 0.35 && this.detourFor <= 0) {
      this.detourFor = 1.2;
      this.detourSign = -this.detourSign;
    }
    this.detourFor -= dt;

    // stride: amplitude from the actual speed, phase from the distance covered (longer strides when hurrying)
    const ampTarget = THREE.MathUtils.clamp(actual / 1.0, 0, 1);
    this.pose.amp += (ampTarget - this.pose.amp) * Math.min(1, dt * 6);
    const stride = 1.4 * THREE.MathUtils.clamp(actual / 1.3, 0.85, 1.7);
    this.pose.phase += (moved / stride) * Math.PI * 2;

    // ---- speaking, pointing, gaze ----
    this.talk += ((st.hostSpeaking ? 1 : 0) - this.talk) * Math.min(1, dt * 3);
    const presentingPiece = this.presenting && hasFocus && actual < 0.4;
    // while she talks about the piece, she points at it every few seconds and looks at it meanwhile
    const cycle = ((t % 6.5) + 6.5) % 6.5;
    const pointWant = presentingPiece && st.hostSpeaking && cycle > 0.6 && cycle < 3.0 ? 1 : 0;
    this.point += (pointWant - this.point) * Math.min(1, dt * 3.5);
    this.pose.talk = this.talk;
    this.pose.point = this.point;
    this.pose.pointAt.copy(this.focus);
    const eye = this.want.set(camera.position.x, camera.position.y - 0.05, camera.position.z);
    const lookAt = this.point > 0.5 ? this.focus : actual > 0.6 ? this.target.set(holder.position.x + this.vel.x, 1.55, holder.position.z + this.vel.z) : eye;
    this.lookSmooth.lerp(lookAt, Math.min(1, dt * 4));
    this.pose.look.copy(this.lookSmooth);

    // ---- facing: the way she walks; standing, turned to the visitor (half toward the piece while pointing) ----
    let face: number;
    if (actual > 0.3) face = Math.atan2(this.vel.x, this.vel.z);
    else {
      const toPlayer = Math.atan2(this.player.x - holder.position.x, this.player.z - holder.position.z);
      const toPiece = Math.atan2(this.focus.x - holder.position.x, this.focus.z - holder.position.z);
      face = hasFocus && this.presenting ? toPlayer + wrap(toPiece - toPlayer) * 0.35 * this.point : toPlayer;
    }
    holder.rotation.y += wrap(face - holder.rotation.y) * Math.min(1, dt * (actual > 0.3 ? 6 : 3.5));
    holder.updateMatrixWorld(true);
    return this.pose;
  }
}
