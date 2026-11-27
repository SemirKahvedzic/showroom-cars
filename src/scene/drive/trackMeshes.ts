import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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
    // patched, sun-bleached country road: a few repair patches and cracks
    for (let i = 0; i < 7; i++) {
      g.fillStyle = rnd() > 0.5 ? 'rgba(20,20,22,0.18)' : 'rgba(255,255,255,0.05)';
      g.fillRect(60 + rnd() * 380, rnd() * 512, 30 + rnd() * 90, 20 + rnd() * 70);
    }
    g.strokeStyle = 'rgba(15,15,15,0.35)';
    g.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      let x = 40 + rnd() * 430;
      let y = rnd() * 512;
      g.moveTo(x, y);
      for (let k = 0; k < 6; k++) g.lineTo((x += (rnd() - 0.5) * 30), (y += 8 + rnd() * 18));
      g.stroke();
    }
    // edge lines (~0.25 m on a 10 m road)
    g.fillStyle = '#e4e1d6';
    g.fillRect(512 * 0.014, 0, 512 * 0.024, 512);
    g.fillRect(512 * (1 - 0.038), 0, 512 * 0.024, 512);
    // dashed centre line: 4.5 m dash every 14 m (the texture repeats every 14 m)
    g.fillRect(256 - 6, 0, 12, 512 * (4.5 / 14));
  });
}

/** Tuscan meadow: warm, sun-dried green with straw-coloured patches. */
export function grassTexture() {
  const rnd = mulberry32(11);
  return canvasTexture(512, 512, (g) => {
    g.fillStyle = '#6b7a35';
    g.fillRect(0, 0, 512, 512);
    speckle(g, 512, 512, 30000, rnd, ['#61702f', '#7a8a3e', '#566628', '#8a9046', '#9a9150', '#6f7c33'], [1, 3]);
    for (let i = 0; i < 18; i++) {
      g.fillStyle = 'rgba(190,170,100,0.10)';
      g.beginPath();
      g.ellipse(rnd() * 512, rnd() * 512, 20 + rnd() * 60, 10 + rnd() * 30, rnd() * 3, 0, Math.PI * 2);
      g.fill();
    }
  });
}

/**
 * Normal map (tangent space, +Y up in the texture) from a height canvas, by
 * central differences. `strength` scales the slopes.
 */
function normalFromHeight(h: HTMLCanvasElement, strength: number) {
  const w = h.width;
  const ht = h.height;
  const src = h.getContext('2d')!.getImageData(0, 0, w, ht).data;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = ht;
  const g = out.getContext('2d')!;
  const img = g.createImageData(w, ht);
  const H = (x: number, y: number) => src[(((y + ht) % ht) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < ht; y++)
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
      const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      img.data[i] = ((-dx / l) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((dy / l) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(out);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/**
 * Dry-stone wall: rounded limestone blocks in courses, drawn twice from the same
 * layout — as colour, and as a height field (stones bulge, mortar joints sink)
 * that becomes the normal map, so the light rakes across real-looking relief.
 * u runs along the wall (one repeat ≈ 4 m), v up its height.
 */
export function stoneWallTextures() {
  const W = 512;
  const H = 128;
  type Stone = { x: number; y: number; w: number; h: number; shade: number; tilt: number };
  const rnd = mulberry32(23);
  const stones: Stone[] = [];
  const rows = 4;
  for (let r = 0; r < rows; r++) {
    const y0 = (r * H) / rows;
    let x = -rnd() * 30;
    while (x < W) {
      const w = 28 + rnd() * 52;
      stones.push({ x, y: y0, w, h: H / rows, shade: rnd(), tilt: (rnd() - 0.5) * 0.25 });
      x += w;
    }
  }
  const color = document.createElement('canvas');
  color.width = W;
  color.height = H;
  const height = document.createElement('canvas');
  height.width = W;
  height.height = H;
  const gc = color.getContext('2d')!;
  const gh = height.getContext('2d')!;
  gc.fillStyle = '#6a6052';
  gc.fillRect(0, 0, W, H);
  gh.fillStyle = '#000';
  gh.fillRect(0, 0, W, H);
  const draw = (g: CanvasRenderingContext2D, s: Stone, inset: number, fill: string | CanvasGradient) => {
    g.save();
    g.translate(s.x + s.w / 2, s.y + s.h / 2);
    g.rotate(s.tilt * 0.2);
    g.fillStyle = fill;
    g.beginPath();
    g.roundRect(-s.w / 2 + inset, -s.h / 2 + inset, s.w - inset * 2, s.h - inset * 2, 9);
    g.fill();
    g.restore();
  };
  for (const s of stones) {
    const base = 150 + s.shade * 55;
    draw(gc, s, 2.5, `rgb(${base + 22},${base + 12},${base - 10})`);
    // speckle and a darker lower half per stone (weathering)
    for (let k = 0; k < 40; k++) {
      gc.fillStyle = rnd() > 0.5 ? 'rgba(255,248,230,0.12)' : 'rgba(40,32,24,0.12)';
      gc.fillRect(s.x + 4 + rnd() * (s.w - 8), s.y + 4 + rnd() * (s.h - 8), 2 + rnd() * 3, 2 + rnd() * 3);
    }
    // height: a dome per stone (darker = lower), joints stay black
    const grad = gh.createRadialGradient(s.x + s.w / 2, s.y + s.h / 2, 2, s.x + s.w / 2, s.y + s.h / 2, Math.max(s.w, s.h) * 0.62);
    grad.addColorStop(0, `rgb(${220 + s.shade * 35 | 0},0,0)`);
    grad.addColorStop(1, 'rgb(90,0,0)');
    draw(gh, s, 2.5, grad);
  }
  // heights live in the red channel; normalFromHeight reads it
  const map = new THREE.CanvasTexture(color);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  const normalMap = normalFromHeight(height, 6);
  return { map, normalMap };
}

/** Road sign: a red arrow on a white plate (pointing right; mirror for left). */
export function arrowSignTexture() {
  return canvasTexture(128, 96, (g) => {
    g.fillStyle = '#f4f1ea';
    g.fillRect(0, 0, 128, 96);
    g.strokeStyle = '#1a1a1a';
    g.lineWidth = 4;
    g.strokeRect(2, 2, 124, 92);
    g.fillStyle = '#c4161c';
    g.beginPath();
    g.moveTo(18, 36);
    g.lineTo(70, 36);
    g.lineTo(70, 16);
    g.lineTo(112, 48);
    g.lineTo(70, 80);
    g.lineTo(70, 60);
    g.lineTo(18, 60);
    g.closePath();
    g.fill();
  });
}

/** Start/finish banner: race name in cream on red, retro lettering. */
export function bannerTexture(text: string) {
  const t = canvasTexture(1024, 128, (g) => {
    g.fillStyle = '#b3141a';
    g.fillRect(0, 0, 1024, 128);
    g.fillStyle = '#f3e7cf';
    g.fillRect(0, 8, 1024, 4);
    g.fillRect(0, 116, 1024, 4);
    g.font = 'italic 700 68px Georgia, "Times New Roman", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text.toUpperCase(), 512, 68);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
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

/**
 * A dry-stone wall with real thickness along the whole lap, centred on lateral
 * offset `o`: the road face, the field face and a slightly wider capstone course
 * on top (its own geometry, lighter stone). u = metres / uScale, v = height.
 */
export function thickWall(track: Track, o: number, height: number, thick: number, uScale: number) {
  const capH = 0.14;
  const capOver = 0.07;
  const rows = track.n + 1;
  /** Quads between two lateral offsets / heights along the lap, facing `nSign` (±1 lateral, 0 = up). */
  const strip = (o1: number, y1: number, o2: number, y2: number, vScale: number) => {
    const pos = new Float32Array(rows * 2 * 3);
    const uv = new Float32Array(rows * 2 * 2);
    for (let r = 0; r < rows; r++) {
      const i = track.wrap(r);
      const nx = track.tz[i];
      const nz = -track.tx[i];
      const u = (r * track.step) / uScale;
      const pts: [number, number][] = [
        [o1, y1],
        [o2, y2],
      ];
      pts.forEach(([off, y], k) => {
        const j = r * 2 + k;
        pos[j * 3] = track.px[i] + nx * off;
        pos[j * 3 + 1] = y;
        pos[j * 3 + 2] = track.pz[i] + nz * off;
        uv[j * 2] = u;
        uv[j * 2 + 1] = k * vScale;
      });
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
    return g;
  };
  const inner = o - Math.sign(o) * (thick / 2); // toward the road
  const outer = o + Math.sign(o) * (thick / 2);
  // winding so each face points outward from the wall: flip by side
  const L = o > 0;
  const body = [
    L ? strip(inner, 0, inner, height, 1) : strip(inner, height, inner, 0, 1),
    L ? strip(outer, height, outer, 0, 1) : strip(outer, 0, outer, height, 1),
  ];
  const ci = inner - Math.sign(o) * capOver;
  const co = outer + Math.sign(o) * capOver;
  const cap = [
    L ? strip(ci, height, co, height, thick / height) : strip(co, height, ci, height, thick / height),
    L ? strip(ci, height + capH, co, height + capH, thick / height) : strip(co, height + capH, ci, height + capH, thick / height),
    L ? strip(ci, height, ci, height + capH, capH / height) : strip(ci, height + capH, ci, height, capH / height),
    L ? strip(co, height + capH, co, height, capH / height) : strip(co, height, co, height + capH, capH / height),
  ];
  const merge = (list: THREE.BufferGeometry[]) => {
    const g = mergeGeometries(list);
    list.forEach((x) => x.dispose());
    g.computeVertexNormals();
    return g;
  };
  return { body: merge(body), cap: merge(cap) };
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

/** Bounding box of the centreline. */
export function trackBounds(track: Track) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < track.n; i++) {
    minX = Math.min(minX, track.px[i]);
    maxX = Math.max(maxX, track.px[i]);
    minZ = Math.min(minZ, track.pz[i]);
    maxZ = Math.max(maxZ, track.pz[i]);
  }
  return { minX, maxX, minZ, maxZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2 };
}

/** Random points (deterministic) between `minDist` and `maxDist` metres from the road. */
export function scatter(track: Track, count: number, minDist: number, maxDist: number, seed: number) {
  const rnd = mulberry32(seed);
  const b = trackBounds(track);
  const out: { x: number; z: number; s: number; r: number; d: number }[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 60) {
    const x = b.minX - maxDist + rnd() * (b.maxX - b.minX + maxDist * 2);
    const z = b.minZ - maxDist + rnd() * (b.maxZ - b.minZ + maxDist * 2);
    const d = track.distanceTo(x, z);
    if (d < minDist || d > maxDist) continue;
    out.push({ x, z, s: 0.8 + rnd() * 0.45, r: rnd() * Math.PI * 2, d });
  }
  return out;
}

/**
 * Points along the road between lap distances [from, to] (m) every `spacing` m,
 * at lateral offset `offset` (+ = left), with the road heading at each point.
 */
export function alongTrack(track: Track, from: number, to: number, offset: number, spacing: number, seed = 1) {
  const rnd = mulberry32(seed);
  const out: { x: number; z: number; yaw: number; rnd: number }[] = [];
  for (let d = from; d <= to; d += spacing) {
    const i = track.wrap(Math.round(d / track.step));
    const nx = track.tz[i];
    const nz = -track.tx[i];
    out.push({ x: track.px[i] + nx * offset, z: track.pz[i] + nz * offset, yaw: track.heading(i), rnd: rnd() });
  }
  return out;
}

/**
 * A red-arrow sign before every real bend: `before` metres ahead of the tightest
 * point, on the outside of the bend, facing the oncoming car.
 */
export function cornerSigns(track: Track, minCurvature: number, before: number, offset: number) {
  const n = track.n;
  const out: { x: number; z: number; yaw: number; left: boolean }[] = [];
  const minGap = Math.round(90 / track.step);
  let last = -Infinity;
  for (let i = 0; i < n; i++) {
    const k = track.curvature[i];
    const a = Math.abs(k);
    if (a < minCurvature) continue;
    // local peak of the bend
    if (a < Math.abs(track.curvature[track.wrap(i - 1)]) || a < Math.abs(track.curvature[track.wrap(i + 1)])) continue;
    if (i - last < minGap) continue;
    last = i;
    const j = track.wrap(i - Math.round(before / track.step));
    const left = k > 0;
    const side = left ? -1 : 1; // outside of the bend
    const nx = track.tz[j];
    const nz = -track.tx[j];
    out.push({ x: track.px[j] + nx * offset * side, z: track.pz[j] + nz * offset * side, yaw: track.heading(j) + Math.PI, left });
  }
  return out;
}

