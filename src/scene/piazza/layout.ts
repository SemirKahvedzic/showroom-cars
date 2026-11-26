import { BARRIER_RING, STAGE, STAGE_BOX } from '@/config/piazza';

/** Barrier panel length (m). */
export const PANEL = 2.2;
/** Radius of the rounded ring corners (m) and the number of short panels along each quarter arc. */
export const CORNER_R = 2;
const CORNER_SEGS = 5;

/** Is (x, z) on the stage footprint (deck, truss towers, stairs) plus `margin`? */
export function onStage(x: number, z: number, margin = 0) {
  const dx = x - STAGE.position[0];
  const dz = z - STAGE.position[1];
  const c = Math.cos(STAGE.yaw);
  const sn = Math.sin(STAGE.yaw);
  const lx = dx * c - dz * sn;
  const lz = dx * sn + dz * c;
  return Math.abs(lx) < STAGE_BOX.halfX + margin && lz > STAGE_BOX.zMin - margin && lz < STAGE_BOX.zMax + margin;
}

/**
 * Barrier panels along the ring, laid out as a rounded rectangle: straight sides
 * of whole panels (slightly shortened to fit exactly) joined by quarter arcs of
 * short panels that follow the curve. Everything is cut where it would run into
 * the stage (the stage closes the ring there) and at the front entrance.
 */
export function barrierPanels() {
  const out: { x: number; z: number; yaw: number; len: number }[] = [];
  const { minX, maxX, minZ, maxZ } = BARRIER_RING;
  const run = (x0: number, z0: number, x1: number, z1: number, gap?: [number, number]) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const yaw = Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2;
    const STEP = 0.05;
    const free = (d: number) => {
      const x = x0 + ((x1 - x0) * d) / len;
      const z = z0 + ((z1 - z0) * d) / len;
      return !onStage(x, z, 0.3) && !(gap && x > gap[0] && x < gap[1]);
    };
    // free stretches along the side
    const spans: [number, number][] = [];
    let start = -1;
    for (let d = 0; d <= len + 1e-6; d += STEP) {
      const f = free(d);
      if (f && start < 0) start = d;
      if ((!f || d + STEP > len + 1e-6) && start >= 0) {
        spans.push([start, f ? len : d - STEP]);
        start = -1;
      }
    }
    for (const [a, b] of spans) {
      const L = b - a;
      if (L < 0.5) continue;
      const n = Math.max(1, Math.round(L / PANEL));
      for (let i = 0; i < n; i++) {
        const d = a + (L * (i + 0.5)) / n;
        out.push({ x: x0 + ((x1 - x0) * d) / len, z: z0 + ((z1 - z0) * d) / len, yaw, len: L / n });
      }
    }
  };
  const R = CORNER_R;
  run(minX + R, minZ, maxX - R, minZ);
  run(maxX, minZ + R, maxX, maxZ - R);
  run(maxX - R, maxZ, minX + R, maxZ, [-3.5, 3.5]); // entrance gap at the front
  run(minX, maxZ - R, minX, minZ + R);
  // rounded corners: chords of a quarter circle around each inset corner centre
  const corners: [number, number, number][] = [
    [maxX - R, minZ + R, -Math.PI / 2],
    [maxX - R, maxZ - R, 0],
    [minX + R, maxZ - R, Math.PI / 2],
    [minX + R, minZ + R, Math.PI],
  ];
  for (const [cx, cz, a0] of corners) {
    for (let i = 0; i < CORNER_SEGS; i++) {
      const t0 = a0 + ((Math.PI / 2) * i) / CORNER_SEGS;
      const t1 = a0 + ((Math.PI / 2) * (i + 1)) / CORNER_SEGS;
      const x0 = cx + Math.cos(t0) * R, z0 = cz + Math.sin(t0) * R;
      const x1 = cx + Math.cos(t1) * R, z1 = cz + Math.sin(t1) * R;
      const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
      if (onStage(x0, z0, 0.3) || onStage(x1, z1, 0.3)) continue;
      out.push({ x, z, yaw: Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2, len: Math.hypot(x1 - x0, z1 - z0) });
    }
  }
  return out;
}
