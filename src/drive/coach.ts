import type { Track } from './track';

/**
 * Driving coach logic for the host riding along in the test drive (pure — no
 * DOM, no React). It finds the corners of the circuit from the track's
 * curvature and, fed the car's state a few times a second, decides when there
 * is something worth saying: brake for a corner you're arriving too fast at,
 * how to get back from the grass or from driving the wrong way, gentler
 * throttle when the traction control keeps cutting in, and a few milestones.
 * Lap times are reported by the UI from the lap counter.
 */

export interface Corner {
  /** distance along the lap (m) where the corner begins / is tightest / ends */
  start: number;
  apex: number;
  end: number;
  /** tightest radius (m) */
  radius: number;
  dir: 'left' | 'right';
}

/** Lateral grip the coach assumes (m/s²) — a little under the car's real limit, so the advice is safe. */
export const COACH_LAT = 8.5;
/** Braking the coach assumes (m/s²). */
export const COACH_DECEL = 8;

/** Groups the samples tighter than `maxRadius` into corners (short gaps merged, tiny kinks ignored). */
export function findCorners(track: Track, maxRadius = 80): Corner[] {
  const { n, step, curvature, length } = track;
  const tight = (i: number) => Math.abs(curvature[i]) * maxRadius > 1;
  // start scanning on a straight so no corner is split by the wrap-around
  let i0 = 0;
  while (i0 < n && tight(i0)) i0++;
  const out: Corner[] = [];
  let cur: { a: number; b: number; peak: number; peakI: number; sign: number } | null = null;
  for (let k = 0; k <= n; k++) {
    const i = (i0 + k) % n;
    if (k < n && tight(i)) {
      const kk = Math.abs(curvature[i]);
      if (cur && Math.sign(curvature[i]) === cur.sign && k - cur.b <= Math.round(15 / step)) {
        cur.b = k;
        if (kk > cur.peak) {
          cur.peak = kk;
          cur.peakI = i;
        }
      } else {
        if (cur) out.push(toCorner(cur));
        cur = { a: k, b: k, peak: kk, peakI: i, sign: Math.sign(curvature[i]) };
      }
    }
  }
  if (cur) out.push(toCorner(cur));
  function toCorner(c: { a: number; b: number; peak: number; peakI: number; sign: number }): Corner {
    const s = (k: number) => (((i0 + k) % n) * step) % length;
    return { start: s(c.a), apex: c.peakI * step, end: s(c.b), radius: 1 / c.peak, dir: c.sign > 0 ? 'left' : 'right' };
  }
  // ignore kinks shorter than ~8 m
  return out.filter((c) => ((c.end - c.start + length) % length) >= 8).sort((a, b) => a.start - b.start);
}

/** Speed (m/s) the coach considers safe through a corner of radius r. */
export const cornerSpeed = (r: number) => Math.sqrt(COACH_LAT * r);

export type CoachEvent =
  | { kind: 'brake'; corner: Corner; hard: boolean }
  | { kind: 'idle' }
  | { kind: 'moving' }
  | { kind: 'fast' }
  | { kind: 'timing' }
  | { kind: 'offTrack' }
  | { kind: 'stuckOff' }
  | { kind: 'wrongWay' }
  | { kind: 'traction' };

export interface CoachInput {
  /** seconds since the last update */
  dt: number;
  /** car speed (m/s) */
  speed: number;
  /** distance along the lap (m) */
  s: number;
  offTrack: boolean;
  wrongWay: boolean;
  /** traction / stability control intervening */
  assist: boolean;
  /** current lap time, null before the first crossing of the line */
  lapTime: number | null;
}

/** Minimum pause between two remarks (s); warnings (brake, grass, wrong way) may come sooner. */
const GAP = 3;
const URGENT_GAP = 1.2;
/** a milestone that couldn't be said within this many seconds is dropped (it would sound stale) */
const FRESH = 5;

export class DriveCoach {
  private t = 0;
  private lastSaid = -Infinity;
  private said = new Map<CoachEvent['kind'], { at: number; count: number }>();
  private offFor = 0;
  /** back on the asphalt for this long → the next excursion may be commented on again */
  private onFor = 0;
  private offSaid = false;
  private stuckSaid = false;
  private wrongFor = 0;
  private idleFor = 0;
  private assistLevel = 0;
  private movedAt: number | null = null;
  private timingAt: number | null = null;
  private fastAt: number | null = null;
  /** corners already warned about on this pass, and warnings per corner overall */
  private warnedPass = new Set<number>();
  private warnings: number[];

  constructor(
    private readonly track: Track,
    readonly corners: Corner[] = findCorners(track),
  ) {
    this.warnings = corners.map(() => 0);
  }

  private can(kind: CoachEvent['kind'], cooldown: number, max = Infinity, gap = GAP) {
    const r = this.said.get(kind);
    return (!r || (this.t - r.at >= cooldown && r.count < max)) && this.t - this.lastSaid >= gap;
  }

  /** A one-off milestone that happened at time `at`: say it once, while it's still fresh. */
  private milestone(kind: 'moving' | 'timing' | 'fast', at: number | null) {
    return at !== null && this.t - at <= FRESH && this.can(kind, 0, 1);
  }

  private mark<E extends CoachEvent>(e: E): E {
    const r = this.said.get(e.kind);
    this.said.set(e.kind, { at: this.t, count: (r?.count ?? 0) + 1 });
    this.lastSaid = this.t;
    return e;
  }

  /** Feed the current state; returns something to say, or null. */
  update(i: CoachInput): CoachEvent | null {
    this.t += i.dt;
    const L = this.track.length;
    this.offFor = i.offTrack ? this.offFor + i.dt : 0;
    this.onFor = i.offTrack ? 0 : this.onFor + i.dt;
    if (this.onFor > 2) this.offSaid = this.stuckSaid = false;
    this.wrongFor = i.wrongWay ? this.wrongFor + i.dt : 0;
    this.idleFor = i.speed < 1 ? this.idleFor + i.dt : 0;
    // traction control: a leaky accumulator, so a few short cuts in a row add up
    this.assistLevel = Math.max(0, this.assistLevel + (i.assist ? i.dt : -i.dt * 0.4));

    // forget corners we've left behind (they can be warned about again next lap)
    for (const k of [...this.warnedPass]) {
      const c = this.corners[k];
      const past = (i.s - c.end + L) % L;
      if (past > 5 && past < L / 2) this.warnedPass.delete(k);
    }

    // 1 — trouble first
    if (this.wrongFor > 1.5 && this.can('wrongWay', 20, Infinity, URGENT_GAP)) return this.mark({ kind: 'wrongWay' });
    // one remark per excursion onto the grass (and one more if the car gets stuck there)
    if (!this.stuckSaid && this.offFor > 6 && i.speed < 3 && this.can('stuckOff', 0, Infinity, URGENT_GAP)) {
      this.stuckSaid = true;
      return this.mark({ kind: 'stuckOff' });
    }
    if (!this.offSaid && this.offFor > 0.8 && this.can('offTrack', 0, Infinity, URGENT_GAP)) {
      this.offSaid = true;
      return this.mark({ kind: 'offTrack' });
    }

    // 2 — braking for the next corner (on the track, going the right way)
    if (!i.offTrack && !i.wrongWay && i.speed > 12) {
      for (let k = 0; k < this.corners.length; k++) {
        const c = this.corners[k];
        if (this.warnedPass.has(k)) continue;
        const dist = (c.start - i.s + L) % L;
        if (dist > 220) continue;
        const vc = cornerSpeed(c.radius);
        if (i.speed < vc * 1.08) continue;
        const need = (i.speed * i.speed - vc * vc) / (2 * COACH_DECEL);
        const much = i.speed > vc * 1.4;
        // after a couple of warnings for a corner, only speak up when it's really too fast
        if (this.warnings[k] >= 2 && !much) continue;
        if (dist < need + i.speed * 0.9 && this.t - this.lastSaid >= 1.2) {
          this.warnedPass.add(k);
          this.warnings[k]++;
          this.said.set('brake', { at: this.t, count: (this.said.get('brake')?.count ?? 0) + 1 });
          this.lastSaid = this.t;
          return { kind: 'brake', corner: c, hard: much || vc < 22 };
        }
      }
    }

    // 3 — driving style
    // (wheelspin on the grass or pulling away doesn't count)
    if (this.assistLevel > 1.4 && !i.offTrack && i.speed > 5 && this.can('traction', 40, 3)) {
      this.assistLevel = 0;
      return this.mark({ kind: 'traction' });
    }

    // 4 — milestones and nudges
    if (this.movedAt === null && i.speed > 8) this.movedAt = this.t;
    if (this.timingAt === null && i.lapTime !== null) this.timingAt = this.t;
    if (this.fastAt === null && i.speed > 200 / 3.6) this.fastAt = this.t;
    if (this.milestone('moving', this.movedAt)) return this.mark({ kind: 'moving' });
    if (this.milestone('timing', this.timingAt)) return this.mark({ kind: 'timing' });
    if (this.milestone('fast', this.fastAt)) return this.mark({ kind: 'fast' });
    if (this.movedAt === null && this.idleFor > 9 && this.can('idle', 25, 2)) return this.mark({ kind: 'idle' });
    return null;
  }
}
