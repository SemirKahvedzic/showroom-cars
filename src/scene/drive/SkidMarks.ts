import * as THREE from 'three';

const WIDTH = 0.26;
const Y = 0.028;
const MIN_STEP = 0.35;

/**
 * Tyre marks as a ring buffer of quads in one draw call. Each wheel lays a
 * continuous strip while it slides; the oldest segments are overwritten.
 */
export class SkidMarks {
  readonly mesh: THREE.Mesh;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly geo: THREE.BufferGeometry;
  private next = 0;
  private filled = false;
  private last = new Map<string, { x: number; z: number; lx: number; lz: number; rx: number; rz: number }>();

  constructor(private readonly capacity = 3000) {
    this.pos = new Float32Array(capacity * 4 * 3);
    this.col = new Float32Array(capacity * 4 * 4);
    const idx = new Uint32Array(capacity * 6);
    for (let i = 0; i < capacity; i++) {
      const v = i * 4;
      idx.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.setDrawRange(0, 0);
    this.geo = geo;
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'skid-marks';
  }

  /** Feeds one wheel's contact point; `strength` 0…1 (≤ 0.2 lifts the "pen"). */
  add(id: string, x: number, z: number, strength: number) {
    if (strength <= 0.2) {
      this.last.delete(id);
      return;
    }
    const prev = this.last.get(id);
    if (!prev) {
      this.last.set(id, { x, z, lx: x, lz: z, rx: x, rz: z });
      return;
    }
    const dx = x - prev.x;
    const dz = z - prev.z;
    const d = Math.hypot(dx, dz);
    if (d < MIN_STEP) return;
    if (d > 4) {
      // teleported (reset) — start a new strip
      this.last.set(id, { x, z, lx: x, lz: z, rx: x, rz: z });
      return;
    }
    const px = (-dz / d) * WIDTH * 0.5;
    const pz = (dx / d) * WIDTH * 0.5;
    const first = prev.lx === prev.x && prev.lz === prev.z;
    const a = first ? [prev.x + px, prev.z + pz, prev.x - px, prev.z - pz] : [prev.lx, prev.lz, prev.rx, prev.rz];
    const lx = x + px;
    const lz = z + pz;
    const rx = x - px;
    const rz = z - pz;
    const i = this.next;
    const p = i * 12;
    this.pos.set([a[0], Y, a[1], a[2], Y, a[3], lx, Y, lz, rx, Y, rz], p);
    const alpha = Math.min(1, strength) * 0.55;
    const c = i * 16;
    for (let k = 0; k < 4; k++) this.col.set([0.03, 0.03, 0.03, alpha], c + k * 4);
    this.next = (i + 1) % this.capacity;
    if (this.next === 0) this.filled = true;
    this.geo.setDrawRange(0, (this.filled ? this.capacity : this.next) * 6);
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.last.set(id, { x, z, lx, lz, rx, rz });
  }

  clear() {
    this.next = 0;
    this.filled = false;
    this.last.clear();
    this.geo.setDrawRange(0, 0);
  }

  dispose() {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
