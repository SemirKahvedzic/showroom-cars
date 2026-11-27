import * as THREE from 'three';

/** speed (m/s) where the streaks start to show, and where they are fully visible */
const START = 30; // ≈ 110 km/h
const FULL = 70; // ≈ 250 km/h

/**
 * Wind streaks at high speed: thin lines hanging still in the air around the
 * car's path. They are drawn stretched along the car's motion (longer the
 * faster it goes), so driving past them reads as rushing air. Lines that fall
 * behind the camera are moved ahead again. Invisible below ~110 km/h.
 */
export class SpeedLines {
  readonly mesh: THREE.LineSegments;
  private readonly count: number;
  /** anchor of each streak in world space */
  private readonly anchor: Float32Array;
  private readonly pos: Float32Array;
  private readonly geo: THREE.BufferGeometry;
  private readonly mat: THREE.LineBasicMaterial;
  private seeded = false;

  constructor(count = 140) {
    this.count = count;
    this.anchor = new Float32Array(count * 3);
    this.pos = new Float32Array(count * 2 * 3);
    // vertex colour: bright head, transparent-looking (black under additive) tail
    const col = new Float32Array(count * 2 * 3);
    for (let i = 0; i < count; i++) col.set([1, 1, 1, 0, 0, 0], i * 6);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    this.mesh = new THREE.LineSegments(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.name = 'drive-speed-lines';
  }

  /** A fresh anchor somewhere ahead of the car, around (not on) its path. */
  private place(i: number, x: number, z: number, fx: number, fz: number, ahead: number) {
    const lx = fz; // left of the direction of travel
    const lz = -fx;
    const side = (Math.random() < 0.5 ? -1 : 1) * (1.6 + Math.random() * 7);
    const a = this.anchor;
    a[i * 3] = x + fx * ahead + lx * side;
    a[i * 3 + 1] = 0.25 + Math.random() * 3.8;
    a[i * 3 + 2] = z + fz * ahead + lz * side;
  }

  /**
   * @param x,z car position; vx,vz car world velocity (m/s); camera for the
   * "behind the camera" test.
   */
  update(x: number, z: number, vx: number, vz: number, camera: THREE.Camera) {
    const speed = Math.hypot(vx, vz);
    const k = THREE.MathUtils.smoothstep(speed, START, FULL);
    this.mat.opacity = k * 0.42;
    this.mesh.visible = k > 0.001;
    if (speed < 1) return;
    const fx = vx / speed;
    const fz = vz / speed;
    if (!this.seeded) {
      for (let i = 0; i < this.count; i++) this.place(i, x, z, fx, fz, Math.random() * 70);
      this.seeded = true;
    }
    if (!this.mesh.visible) return;
    const cx = camera.position.x;
    const cz = camera.position.z;
    // streak length: the distance covered in ~1/25 s
    const len = 0.6 + speed * 0.04;
    const a = this.anchor;
    for (let i = 0; i < this.count; i++) {
      const ax = a[i * 3];
      const ay = a[i * 3 + 1];
      const az = a[i * 3 + 2];
      // behind the camera, or drifted too far sideways (after a turn) → move ahead
      const along = (ax - cx) * fx + (az - cz) * fz;
      const across = Math.abs((ax - x) * fz - (az - z) * fx);
      if (along < -2 || along > 90 || across > 14) this.place(i, x, z, fx, fz, 40 + Math.random() * 40);
      const j = i * 6;
      this.pos[j] = a[i * 3];
      this.pos[j + 1] = a[i * 3 + 1];
      this.pos[j + 2] = a[i * 3 + 2];
      // tail toward where the car is going: the line seems to stream past
      this.pos[j + 3] = a[i * 3] + fx * len;
      this.pos[j + 4] = ay;
      this.pos[j + 5] = a[i * 3 + 2] + fz * len;
    }
    (this.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  reset() {
    this.seeded = false;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}
