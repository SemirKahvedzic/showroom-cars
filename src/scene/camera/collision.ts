import { BOUNDS, LAYOUT, PLATFORM } from '@/config/showroom';
import { VEHICLES } from '@/config/vehicles';
import { LOUNGE } from '../furniture/Lounge';

/** 2D (XZ-plane) colliders. The walker is a circle of radius PLAYER_RADIUS. */
export type Collider =
  | { kind: 'box'; minX: number; maxX: number; minZ: number; maxZ: number }
  | { kind: 'circle'; x: number; z: number; r: number };

const box = (cx: number, cz: number, w: number, d: number, pad = 0): Collider => ({
  kind: 'box',
  minX: cx - w / 2 - pad,
  maxX: cx + w / 2 + pad,
  minZ: cz - d / 2 - pad,
  maxZ: cz + d / 2 + pad,
});

/** Builds the collider list from the same layout config the scene uses. */
export function buildColliders(): Collider[] {
  const c: Collider[] = [];
  // Vehicles + platforms
  for (const v of VEHICLES) c.push({ kind: 'circle', x: v.position[0], z: v.position[2], r: PLATFORM.radius + 0.05 });
  // Planters
  for (const p of LAYOUT.planters) c.push({ kind: 'circle', x: p.x, z: p.z, r: LAYOUT.planterRadius + 0.1 });
  // Columns
  for (const [x, z] of LAYOUT.columns) c.push(box(x, z, LAYOUT.columnSize, LAYOUT.columnSize));
  // Reception desk (+ chair zone behind it)
  const r = LAYOUT.reception;
  c.push(box(r.x + 0.4, r.z, r.depth + 0.8, r.length));
  // Meeting room (closed glass box)
  const mr = LAYOUT.meetingRoom;
  c.push({ kind: 'box', minX: mr.minX, maxX: mr.maxX, minZ: mr.minZ, maxZ: mr.maxZ });
  // Lounge furniture
  const { x: lx, z: lz } = LAYOUT.lounge;
  c.push(box(lx, lz + LOUNGE.sofa.offsetZ, LOUNGE.sofa.w, LOUNGE.sofa.d));
  for (const [ax, az] of LOUNGE.armchair.offsets) c.push(box(lx + ax, lz + az, LOUNGE.armchair.w, LOUNGE.armchair.d));
  c.push({ kind: 'circle', x: lx, z: lz + LOUNGE.table.offsetZ, r: LOUNGE.table.r });
  for (const [sx, sz] of LOUNGE.sideTables.offsets) c.push({ kind: 'circle', x: lx + sx, z: lz + sz, r: LOUNGE.sideTables.r });
  return c;
}

const WALL_MARGIN = 0.3; // wall thickness/feature panels

/**
 * Pushes the walker circle out of every collider (iterated for stable sliding
 * along corners) and clamps it inside the room. Mutates and returns `p`.
 */
export function resolveCollisions(p: { x: number; z: number }, radius: number, colliders: Collider[]) {
  for (let iter = 0; iter < 3; iter++) {
    for (const col of colliders) {
      if (col.kind === 'circle') {
        const dx = p.x - col.x, dz = p.z - col.z;
        const min = col.r + radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < min * min) {
          const d = Math.sqrt(d2) || 1e-4;
          p.x = col.x + (dx / d) * min;
          p.z = col.z + (dz / d) * min;
        }
      } else {
        const cx = Math.max(col.minX, Math.min(p.x, col.maxX));
        const cz = Math.max(col.minZ, Math.min(p.z, col.maxZ));
        const dx = p.x - cx, dz = p.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < radius * radius) {
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2);
            p.x = cx + (dx / d) * radius;
            p.z = cz + (dz / d) * radius;
          } else {
            // center inside the box: exit along the shallowest axis
            const pen = [
              { a: 'x', v: col.minX - radius, d: p.x - col.minX },
              { a: 'x', v: col.maxX + radius, d: col.maxX - p.x },
              { a: 'z', v: col.minZ - radius, d: p.z - col.minZ },
              { a: 'z', v: col.maxZ + radius, d: col.maxZ - p.z },
            ].sort((u, w) => u.d - w.d)[0];
            if (pen.a === 'x') p.x = pen.v;
            else p.z = pen.v;
          }
        }
      }
    }
    p.x = Math.max(BOUNDS.minX + radius + 0.12, Math.min(BOUNDS.maxX - radius - WALL_MARGIN, p.x));
    p.z = Math.max(BOUNDS.minZ + radius + 0.12, Math.min(BOUNDS.maxZ - radius - WALL_MARGIN, p.z));
  }
  return p;
}
