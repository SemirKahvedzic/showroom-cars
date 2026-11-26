/**
 * "Near and looking at a car" detection for walk mode, with hysteresis so the
 * car controls don't flicker at the boundary.
 */
export const PROXIMITY = {
  enterDistance: 6.8,
  exitDistance: 8.2,
  enterAngleDeg: 32,
  exitAngleDeg: 55,
};

export interface ProximityCar {
  id: string;
  x: number;
  z: number;
}

/**
 * @param cam     walker position (XZ)
 * @param forward horizontal view direction (XZ, any length)
 * @param current currently focused car (for hysteresis)
 * @param limits  distances / angles (defaults: cars; the art gallery uses tighter ones)
 */
export function findNearbyCar(
  cam: { x: number; z: number },
  forward: { x: number; z: number },
  cars: ProximityCar[],
  current: string | null,
  limits: typeof PROXIMITY = PROXIMITY,
): string | null {
  const fl = Math.hypot(forward.x, forward.z) || 1;
  const fx = forward.x / fl, fz = forward.z / fl;
  let best: { id: string; score: number } | null = null;
  for (const c of cars) {
    const dx = c.x - cam.x, dz = c.z - cam.z;
    const dist = Math.hypot(dx, dz);
    const cos = dist < 1e-6 ? 1 : (dx * fx + dz * fz) / dist;
    const angle = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
    const sticky = c.id === current;
    const maxDist = sticky ? limits.exitDistance : limits.enterDistance;
    const maxAngle = sticky ? limits.exitAngleDeg : limits.enterAngleDeg;
    if (dist > maxDist || angle > maxAngle) continue;
    const score = dist + angle * 0.05 - (sticky ? 1 : 0);
    if (!best || score < best.score) best = { id: c.id, score };
  }
  return best?.id ?? null;
}
