import { BOUNDS, CAR_COLLIDER_RADIUS } from '@/config/showroom';
import { BARRIER_RING, STAGE } from '@/config/piazza';
import { CORNER_R } from '@/scene/piazza/layout';
import { ART_COLLIDER_RADIUS, ART_PIECES, EASEL_COLLIDER_RADIUS, PAINTINGS } from '@/config/gallery';
import { NPC_COLLIDER_RADIUS, NPCS } from '@/config/npcs';
import { VEHICLES } from '@/config/vehicles';

/** 2D (XZ-plane) colliders. The walker is a circle of radius PLAYER_RADIUS. */
export type Collider =
  | { kind: 'box'; minX: number; maxX: number; minZ: number; maxZ: number }
  | { kind: 'circle'; x: number; z: number; r: number };

/** Builds the collider list from the same layout config the scene uses. */
export function buildColliders(): Collider[] {
  const c: Collider[] = [];
  // cars on their carpets
  for (const v of VEHICLES) c.push({ kind: 'circle', x: v.position[0], z: v.position[2], r: CAR_COLLIDER_RADIUS });
  // stage (rotated box → bounding circle around deck + stairs)
  c.push({ kind: 'circle', x: STAGE.position[0], z: STAGE.position[1], r: Math.hypot(STAGE.width, STAGE.depth) / 2 + 0.6 });
  // art plinths of the open-air gallery
  for (const a of ART_PIECES) c.push({ kind: 'circle', x: a.position[0], z: a.position[1], r: ART_COLLIDER_RADIUS });
  // painting easels
  for (const p of PAINTINGS) c.push({ kind: 'circle', x: p.position[0], z: p.position[1], r: EASEL_COLLIDER_RADIUS });
  // visitors standing inside the barriers
  for (const n of NPCS) if (n.collider) c.push({ kind: 'circle', x: n.position[0], z: n.position[1], r: NPC_COLLIDER_RADIUS });
  return c;
}

const WALL_MARGIN = 0; // barriers are thin

/**
 * Pushes the walker circle out of every collider (iterated for stable sliding
 * along corners) and clamps it inside the barrier ring. Mutates and returns `p`.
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
    // rounded barrier corners: stay inside the arc as well
    const { minX, maxX, minZ, maxZ } = BARRIER_RING;
    const cx = p.x > 0 ? maxX - CORNER_R : minX + CORNER_R;
    const cz = p.z > 0 ? maxZ - CORNER_R : minZ + CORNER_R;
    if ((p.x > 0 ? p.x > cx : p.x < cx) && (p.z > 0 ? p.z > cz : p.z < cz)) {
      const keep = CORNER_R - (BARRIER_RING.maxX - BOUNDS.maxX) - radius - 0.12;
      const dx = p.x - cx, dz = p.z - cz;
      const d = Math.hypot(dx, dz);
      if (d > keep) {
        p.x = cx + (dx / d) * keep;
        p.z = cz + (dz / d) * keep;
      }
    }
  }
  return p;
}
