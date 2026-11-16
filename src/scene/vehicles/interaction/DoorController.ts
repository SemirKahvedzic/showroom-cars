import * as THREE from 'three';
import type { PartId } from '@/config/carModel';
import type { HingeRig } from './CarPartRegistry';
import { easeInOutSine } from './math';

/**
 * Animates hinged parts (doors, hood, trunk) around their own hinge axes.
 * Each part keeps a continuous progress value 0…1, so repeated or interrupted
 * commands simply reverse direction from the current pose — no jumps, no queues.
 */
export class DoorController {
  private progress = new Map<PartId, number>();
  private q = new THREE.Quaternion();

  constructor(private hinges: Map<PartId, HingeRig>) {
    for (const id of hinges.keys()) this.progress.set(id, 0);
  }

  /** Returns true while any part is moving. */
  update(dt: number, open: Partial<Record<PartId, boolean>>): boolean {
    let moving = false;
    for (const [id, rig] of this.hinges) {
      const target = open[id] ? 1 : 0;
      const p = this.progress.get(id)!;
      if (p === target) continue;
      const step = (dt * 1000) / rig.def.durationMs;
      const next = target > p ? Math.min(target, p + step) : Math.max(target, p - step);
      this.progress.set(id, next);
      this.apply(rig, next);
      moving = true;
    }
    return moving;
  }

  private apply(rig: HingeRig, p: number) {
    this.q.setFromAxisAngle(rig.axisParent, rig.openAngle * easeInOutSine(p));
    rig.node.quaternion.copy(this.q).multiply(rig.rest);
  }

  /** Current opening angle (degrees) per part — used by tests/diagnostics. */
  snapshot() {
    const out: Record<string, number> = {};
    for (const [id, rig] of this.hinges) out[id] = THREE.MathUtils.radToDeg(rig.openAngle * easeInOutSine(this.progress.get(id)!));
    return out;
  }

  atTargets(open: Partial<Record<PartId, boolean>>) {
    for (const id of this.hinges.keys()) if (this.progress.get(id) !== (open[id] ? 1 : 0)) return false;
    return true;
  }

  isOpenEnough(id: PartId, fraction = 0.6) {
    return (this.progress.get(id) ?? 0) >= fraction;
  }

  reset() {
    for (const [id, rig] of this.hinges) {
      this.progress.set(id, 0);
      this.apply(rig, 0);
    }
  }
}
