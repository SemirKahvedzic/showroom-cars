import { BARRIER_RING, STAGE, STAGE_BOX } from '@/config/piazza';

/** Barrier panel length (m). */
export const PANEL = 2.2;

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
 * Barrier panels along the ring. Each side is cut where it would run into the
 * stage (the stage closes the ring there) and at the front entrance; every free
 * stretch is filled with whole panels, slightly shortened to fit exactly.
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
  run(minX, minZ, maxX, minZ);
  run(maxX, minZ, maxX, maxZ);
  run(maxX, maxZ, minX, maxZ, [-3.5, 3.5]); // entrance gap at the front
  run(minX, maxZ, minX, minZ);
  return out;
}
