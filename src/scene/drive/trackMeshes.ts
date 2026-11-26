import * as THREE from 'three';
import type { Track } from '@/drive/track';

/** Deterministic PRNG so the scenery is identical on every visit. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function speckle(g: CanvasRenderingContext2D, w: number, h: number, count: number, rnd: () => number, colors: string[], size: [number, number]) {
  for (let i = 0; i < count; i++) {
    g.fillStyle = colors[(rnd() * colors.length) | 0];
    const s = size[0] + rnd() * (size[1] - size[0]);
    g.fillRect(rnd() * w, rnd() * h, s, s);
  }
}

/** Asphalt across the full road width (u) with painted white edge lines; repeats along v. */
export function asphaltTexture() {
  const rnd = mulberry32(7);
  return canvasTexture(512, 512, (g) => {
    g.fillStyle = '#4a4a4c';
    g.fillRect(0, 0, 512, 512);
    speckle(g, 512, 512, 26000, rnd, ['#3d3d3f', '#555557', '#454547', '#5d5d5e', '#38383a'], [1, 2.5]);
    // subtle darker racing-line wear in the middle third
    const grad = g.createLinearGradient(0, 0, 512, 0);
    grad.addColorStop(0.25, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, 'rgba(0,0,0,0.12)');
    grad.addColorStop(0.75, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 512);
    // edge lines (~0.25 m on a 12 m road)
    g.fillStyle = '#e9e9e4';
    g.fillRect(512 * 0.012, 0, 512 * 0.022, 512);
    g.fillRect(512 * (1 - 0.034), 0, 512 * 0.022, 512);
  });
}

export function grassTexture() {
  const rnd = mulberry32(11);
  return canvasTexture(512, 512, (g) => {
    g.fillStyle = '#4b6a2c';
    g.fillRect(0, 0, 512, 512);
    speckle(g, 512, 512, 30000, rnd, ['#45632a', '#56773a', '#3f5c26', '#5f7f3c', '#4f6e30'], [1, 3]);
    // mowing stripes
    g.fillStyle = 'rgba(255,255,255,0.035)';
    g.fillRect(0, 0, 256, 512);
  });
}

/** Red / white kerb stripes along v. */
export function kerbTexture() {
  return canvasTexture(16, 64, (g) => {
    g.fillStyle = '#c8191e';
    g.fillRect(0, 0, 16, 32);
    g.fillStyle = '#f1efe9';
    g.fillRect(0, 32, 16, 32);
  });
}

/** Concrete barrier with painted red / white blocks along u. */
export function wallTexture() {
  return canvasTexture(128, 32, (g) => {
    g.fillStyle = '#e8e6e1';
    g.fillRect(0, 0, 128, 32);
    g.fillStyle = '#b5161b';
    g.fillRect(0, 0, 64, 32);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(0, 28, 128, 4);
  });
}

export function checkerTexture() {
  const t = canvasTexture(128, 32, (g) => {
    for (let x = 0; x < 16; x++)
      for (let y = 0; y < 4; y++) {
        g.fillStyle = (x + y) % 2 ? '#111' : '#f2f2f2';
        g.fillRect(x * 8, y * 8, 8, 8);
      }
  });
  t.magFilter = THREE.NearestFilter;
  return t;
}

/**
 * Flat strip following the centreline between lateral offsets o1 < o2 (o2 on the
 * left), for samples [from, from + count] (wrapping). u spans o1→o2, v = metres / vScale.
 */
export function ribbon(track: Track, from: number, count: number, o1: number, o2: number, y: number, vScale: number) {
  const rows = count + 1;
  const pos = new Float32Array(rows * 2 * 3);
  const uv = new Float32Array(rows * 2 * 2);
  const nor = new Float32Array(rows * 2 * 3);
  for (let r = 0; r < rows; r++) {
    const i = track.wrap(from + r);
    const nx = track.tz[i];
    const nz = -track.tx[i];
    const v = (r * track.step) / vScale;
    for (let k = 0; k < 2; k++) {
      const o = k === 0 ? o1 : o2;
      const j = r * 2 + k;
      pos[j * 3] = track.px[i] + nx * o;
      pos[j * 3 + 1] = y;
      pos[j * 3 + 2] = track.pz[i] + nz * o;
      nor[j * 3 + 1] = 1;
      uv[j * 2] = k;
      uv[j * 2 + 1] = v;
    }
  }
  const idx: number[] = [];
  for (let r = 0; r < count; r++) {
    const a0 = r * 2;
    const b0 = a0 + 1;
    const a1 = a0 + 2;
    const b1 = a0 + 3;
    // counter-clockwise seen from above (normal +Y)
    idx.push(a0, a1, b0, b0, a1, b1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Vertical barrier along the whole lap at lateral offset `o` (u = metres / uScale, v = height). */
export function wall(track: Track, o: number, height: number, uScale: number) {
  const rows = track.n + 1;
  const pos = new Float32Array(rows * 2 * 3);
  const uv = new Float32Array(rows * 2 * 2);
  for (let r = 0; r < rows; r++) {
    const i = track.wrap(r);
    const nx = track.tz[i];
    const nz = -track.tx[i];
    for (let k = 0; k < 2; k++) {
      const j = r * 2 + k;
      pos[j * 3] = track.px[i] + nx * o;
      pos[j * 3 + 1] = k * height;
      pos[j * 3 + 2] = track.pz[i] + nz * o;
      uv[j * 2] = (r * track.step) / uScale;
      uv[j * 2 + 1] = k;
    }
  }
  const idx: number[] = [];
  for (let r = 0; r < track.n; r++) {
    const a = r * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Contiguous kerb runs as [start, count] sample ranges. */
export function kerbRuns(track: Track): [number, number][] {
  const runs: [number, number][] = [];
  const n = track.n;
  // start scanning at a sample without kerb so wrapped runs stay in one piece
  let s0 = 0;
  while (s0 < n && track.kerb[s0]) s0++;
  if (s0 === n) return [[0, n]];
  let start = -1;
  for (let k = 1; k <= n; k++) {
    const i = (s0 + k) % n;
    if (track.kerb[i] && start < 0) start = i;
    if (!track.kerb[i] && start >= 0) {
      runs.push([start, (i - start + n) % n]);
      start = -1;
    }
  }
  return runs;
}

/** Tree positions outside the barriers (deterministic). */
export function treePositions(track: Track, count: number, minDist: number, radius: number) {
  const rnd = mulberry32(42);
  const out: { x: number; z: number; s: number; r: number }[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 30) {
    const x = (rnd() * 2 - 1) * radius - 10;
    const z = (rnd() * 2 - 1) * radius + 100;
    const d = track.distanceTo(x, z);
    if (d < minDist) continue;
    out.push({ x, z, s: 0.75 + rnd() * 0.7, r: rnd() * Math.PI * 2 });
  }
  return out;
}
