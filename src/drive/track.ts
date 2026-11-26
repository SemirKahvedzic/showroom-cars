import * as THREE from 'three';

export interface TrackLayout {
  points: [number, number][];
  width: number;
  kerbWidth: number;
  wallOffset: number;
  kerbRadius: number;
}

export type Surface = 'asphalt' | 'kerb' | 'grass';

/** Nearest-centreline query result. */
export interface TrackHit {
  index: number;
  /** distance along the lap (m), 0 = start/finish line */
  s: number;
  /** signed lateral offset from the centreline (m), + = left of the driving direction */
  lateral: number;
  /** unit tangent (driving direction) and left normal at the hit */
  tx: number;
  tz: number;
  nx: number;
  nz: number;
}

/**
 * Closed race track sampled every ~1 m along a centripetal Catmull-Rom spline.
 * All queries are 2D on the ground plane (the track is flat, y = 0).
 * Conventions match the vehicle: heading ψ → forward (sin ψ, cos ψ) in (x, z),
 * left normal of a tangent (tx, tz) is (tz, −tx).
 */
export class Track {
  readonly n: number;
  readonly length: number;
  readonly step: number;
  /** centreline x/z per sample */
  readonly px: Float64Array;
  readonly pz: Float64Array;
  /** unit tangent per sample */
  readonly tx: Float64Array;
  readonly tz: Float64Array;
  /** signed curvature per sample (1/m, + = turning left), smoothed */
  readonly curvature: Float64Array;
  /** true where the sample has kerbs */
  readonly kerb: Uint8Array;
  readonly halfWidth: number;

  constructor(readonly layout: TrackLayout) {
    const curve = new THREE.CatmullRomCurve3(
      layout.points.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      true,
      'centripetal',
    );
    curve.arcLengthDivisions = 4000;
    this.length = curve.getLength();
    this.n = Math.round(this.length);
    this.step = this.length / this.n;
    this.halfWidth = layout.width / 2;
    const n = this.n;
    this.px = new Float64Array(n);
    this.pz = new Float64Array(n);
    this.tx = new Float64Array(n);
    this.tz = new Float64Array(n);
    const p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      curve.getPointAt(i / n, p);
      this.px[i] = p.x;
      this.pz[i] = p.z;
    }
    for (let i = 0; i < n; i++) {
      const a = this.wrap(i - 1);
      const b = this.wrap(i + 1);
      const dx = this.px[b] - this.px[a];
      const dz = this.pz[b] - this.pz[a];
      const l = Math.hypot(dx, dz) || 1;
      this.tx[i] = dx / l;
      this.tz[i] = dz / l;
    }
    // curvature from the heading change over ±K samples (smooths spline wiggle)
    const K = 6;
    const raw = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = this.wrap(i - K);
      const b = this.wrap(i + K);
      const ha = Math.atan2(this.tx[a], this.tz[a]);
      const hb = Math.atan2(this.tx[b], this.tz[b]);
      raw[i] = wrapAngle(hb - ha) / (2 * K * this.step);
    }
    this.curvature = raw;
    // kerbs where the corner is tight, extended a little before and after
    this.kerb = new Uint8Array(n);
    const pad = 10;
    for (let i = 0; i < n; i++) {
      if (Math.abs(raw[i]) * layout.kerbRadius > 1) {
        for (let k = -pad; k <= pad; k++) this.kerb[this.wrap(i + k)] = 1;
      }
    }
  }

  wrap(i: number) {
    return ((i % this.n) + this.n) % this.n;
  }

  /** Heading ψ (rad) of the driving direction at sample i. */
  heading(i: number) {
    return Math.atan2(this.tx[this.wrap(i)], this.tz[this.wrap(i)]);
  }

  /**
   * Nearest centreline sample to (x, z). With `hint` only ±`window` samples around
   * it are searched (cheap per-frame tracking); without it the whole lap is scanned.
   */
  nearest(x: number, z: number, hint = -1, window = 40): number {
    let best = -1;
    let bestD = Infinity;
    const scan = (i: number) => {
      const dx = this.px[i] - x;
      const dz = this.pz[i] - z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    };
    if (hint < 0) for (let i = 0; i < this.n; i++) scan(i);
    else for (let k = -window; k <= window; k++) scan(this.wrap(hint + k));
    return best;
  }

  /** Projects (x, z) onto the centreline near `hint` (see `nearest`). */
  query(x: number, z: number, hint = -1, out?: TrackHit): TrackHit {
    let i = this.nearest(x, z, hint);
    // refine against the neighbouring segment for a continuous s / lateral
    const tx = this.tx[i];
    const tz = this.tz[i];
    let along = (x - this.px[i]) * tx + (z - this.pz[i]) * tz;
    if (Math.abs(along) > this.step) {
      i = this.nearest(x, z);
      along = (x - this.px[i]) * this.tx[i] + (z - this.pz[i]) * this.tz[i];
    }
    const nx = this.tz[i];
    const nz = -this.tx[i];
    const lateral = (x - this.px[i]) * nx + (z - this.pz[i]) * nz;
    let s = i * this.step + along;
    s = ((s % this.length) + this.length) % this.length;
    const h = out ?? ({} as TrackHit);
    h.index = i;
    h.s = s;
    h.lateral = lateral;
    h.tx = this.tx[i];
    h.tz = this.tz[i];
    h.nx = nx;
    h.nz = nz;
    return h;
  }

  surface(hit: TrackHit): Surface {
    const d = Math.abs(hit.lateral);
    if (d <= this.halfWidth) return 'asphalt';
    if (d <= this.halfWidth + this.layout.kerbWidth && this.kerb[hit.index]) return 'kerb';
    return 'grass';
  }

  /** Smallest corner radius (m) — layout validation. */
  minRadius() {
    let m = 0;
    for (let i = 0; i < this.n; i++) m = Math.max(m, Math.abs(this.curvature[i]));
    return m > 0 ? 1 / m : Infinity;
  }

  /**
   * Smallest distance between two centreline samples that are more than `gap`
   * metres apart along the lap — must exceed 2 × wallOffset or barriers overlap.
   */
  minSeparation(gap = 80) {
    const skip = Math.ceil(gap / this.step);
    let m = Infinity;
    for (let i = 0; i < this.n; i += 2) {
      for (let j = i + skip; j < this.n; j += 2) {
        if (this.n - (j - i) < skip) continue;
        const d = Math.hypot(this.px[i] - this.px[j], this.pz[i] - this.pz[j]);
        if (d < m) m = d;
      }
    }
    return m;
  }

  /** Distance from (x, z) to the nearest centreline sample (coarse; scenery placement). */
  distanceTo(x: number, z: number, stride = 3) {
    let m = Infinity;
    for (let i = 0; i < this.n; i += stride) {
      const d = (this.px[i] - x) ** 2 + (this.pz[i] - z) ** 2;
      if (d < m) m = d;
    }
    return Math.sqrt(m);
  }
}

export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
