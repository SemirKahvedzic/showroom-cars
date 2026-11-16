import * as THREE from 'three';
import { mulberry32 } from '../utils/geometry';

function canvas(size: number) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

/** Tileable value noise on a `period`-sized lattice. */
function makeNoise(period: number, seed: number) {
  const rnd = mulberry32(seed);
  const lattice = new Float32Array(period * period).map(() => rnd());
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = smooth(x - xi), yf = smooth(y - yi);
    const x0 = ((xi % period) + period) % period, y0 = ((yi % period) + period) % period;
    const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
    const a = lattice[y0 * period + x0], b = lattice[y0 * period + x1];
    const c = lattice[y1 * period + x0], d = lattice[y1 * period + x1];
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
}

function fbm(noise: (x: number, y: number) => number, x: number, y: number, octaves: number) {
  let sum = 0, amp = 0.5, f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += noise(x * f, y * f) * amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum;
}

/**
 * Dark "Nero Marquina"-style marble with thin white veins. Tileable.
 * Generated procedurally (no external texture) — Poly Haven has no black marble.
 */
export function createBlackMarbleTexture(size = 1024): THREE.CanvasTexture {
  const c = canvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const base = 8; // lattice period (cells per tile)
  const n1 = makeNoise(base * 32, 11);
  const n2 = makeNoise(base * 32, 23);
  const n3 = makeNoise(base * 32, 37);
  const k = base / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x * k, py = y * k;
      const w1 = fbm(n1, px, py, 6);
      const w2 = fbm(n2, px * 1.0 + 17, py * 1.0 + 5, 5);
      const t1 = (x + y * 0.35) / size * 2 + w1 * 3.2; // primary diagonal veins
      const t2 = (x * 0.6 - y) / size * 3 + w2 * 2.4; // secondary crossing veins
      const v1 = Math.pow(1 - Math.abs(Math.sin(t1 * Math.PI)), 60);
      const v2 = Math.pow(1 - Math.abs(Math.sin(t2 * Math.PI)), 140) * 0.55;
      const cloud = fbm(n3, px * 0.5, py * 0.5, 4);
      const baseL = 20 + cloud * 22;
      const vein = Math.min(1, v1 + v2);
      const l = baseL + vein * 175;
      const i = (y * size + x) * 4;
      img.data[i] = l * 1.0;
      img.data[i + 1] = l * 0.99;
      img.data[i + 2] = l * 0.97;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Dark ceiling panels with recessed seams. */
export function createCeilingPanelTexture(size = 256): THREE.CanvasTexture {
  const c = canvas(size);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2a2826';
  ctx.fillRect(0, 0, size, size);
  const rnd = mulberry32(5);
  for (let i = 0; i < 1800; i++) {
    const g = 34 + rnd() * 10;
    ctx.fillStyle = `rgba(${g},${g - 2},${g - 4},0.35)`;
    ctx.fillRect(rnd() * size, rnd() * size, 2, 2);
  }
  ctx.fillStyle = '#0e0d0c';
  ctx.fillRect(0, 0, size, 3);
  ctx.fillRect(0, 0, 3, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Glow ring used under display platforms: brightest at `peak` (0..1 of radius),
 * fading both inward and outward. Additive-blended on the floor.
 */
export function createRingGlowTexture(peak: number, size = 512): THREE.CanvasTexture {
  const c = canvas(size);
  const ctx = c.getContext('2d')!;
  const r = size / 2;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, 'rgba(255,190,120,0)');
  g.addColorStop(Math.max(0, peak - 0.04), 'rgba(255,190,120,0.0)');
  g.addColorStop(peak, 'rgba(255,196,128,0.85)');
  g.addColorStop(Math.min(1, peak + 0.06), 'rgba(255,170,100,0.25)');
  g.addColorStop(1, 'rgba(255,160,90,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft linear glow (bright at the v=1 edge, i.e. canvas top with flipY) for under-counter LED spill. */
export function createLinearGlowTexture(size = 256): THREE.CanvasTexture {
  const c = canvas(size);
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, size, 0, 0);
  g.addColorStop(0, 'rgba(255,170,100,0)');
  g.addColorStop(0.6, 'rgba(255,180,110,0.25)');
  g.addColorStop(1, 'rgba(255,196,130,0.9)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Simple framed "photograph" of a car silhouette at dusk for the meeting room wall. */
export function createArtworkTexture(): THREE.CanvasTexture {
  const w = 512, h = 340;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#1d2230');
  sky.addColorStop(0.6, '#4a4550');
  sky.addColorStop(1, '#141416');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#0a0a0b';
  ctx.beginPath();
  ctx.moveTo(60, 250);
  ctx.bezierCurveTo(110, 205, 190, 190, 250, 172);
  ctx.bezierCurveTo(300, 160, 360, 170, 410, 205);
  ctx.bezierCurveTo(450, 215, 465, 235, 460, 252);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#9aa0aa';
  ctx.fillRect(60, 248, 400, 3);
  for (const x of [140, 380]) {
    ctx.beginPath();
    ctx.arc(x, 252, 26, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Tile size (m) of the polished ceramic floor; one texture covers 2×2 tiles. */
export const CERAMIC_TILE = 1.2;

/**
 * Large-format polished porcelain tiles in a warm greige with faint stone
 * veining and thin grout joints. Returns colour + roughness maps (joints matte,
 * tile faces polished) that tile seamlessly every 2×2 tiles (2.4 m).
 */
export function createCeramicTileTextures(size = 1024) {
  const tiles = 2;
  const cell = size / tiles;
  const grout = Math.max(2, Math.round(size * 0.0016));
  const color = canvas(size);
  const ctx = color.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const n1 = makeNoise(64, 71);
  const n2 = makeNoise(64, 83);
  const k = 16 / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tx = Math.floor(x / cell), ty = Math.floor(y / cell);
      // each tile gets its own slightly shifted pattern + tone (real batches vary)
      const off = (tx * 3 + ty * 5) * 7.3;
      const w = fbm(n1, x * k + off, y * k + off * 0.7, 5);
      const v = Math.pow(1 - Math.abs(Math.sin(((x + y * 0.4) / size) * 6 + w * 4.0)), 26) * 0.5;
      const cloud = fbm(n2, x * k * 0.6 + off, y * k * 0.6, 4);
      const tone = 1 + ((tx + ty) % 2 === 0 ? 0.012 : -0.012);
      const base = (0.86 + cloud * 0.1 - v * 0.12) * tone;
      const i = (y * size + x) * 4;
      // warm greige ≈ #c6b49c
      img.data[i] = Math.min(255, 198 * base);
      img.data[i + 1] = Math.min(255, 180 * base);
      img.data[i + 2] = Math.min(255, 156 * base);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  ctx.fillStyle = '#8f8070';
  for (let t = 0; t <= tiles; t++) {
    const p = Math.round(t * cell);
    ctx.fillRect(p - grout / 2, 0, grout, size);
    ctx.fillRect(0, p - grout / 2, size, grout);
  }
  const rough = canvas(512);
  const r = rough.getContext('2d')!;
  r.fillStyle = '#262626'; // polished faces (≈0.15 roughness)
  r.fillRect(0, 0, 512, 512);
  r.fillStyle = '#d0d0d0'; // matte grout
  const g = Math.max(2, Math.round((grout / size) * 512));
  for (let t = 0; t <= tiles; t++) {
    const p = Math.round((t * 512) / tiles);
    r.fillRect(p - g / 2, 0, g, 512);
    r.fillRect(0, p - g / 2, 512, g);
  }
  const map = new THREE.CanvasTexture(color);
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = new THREE.CanvasTexture(rough);
  for (const t of [map, roughnessMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
  }
  return { map, roughnessMap };
}
