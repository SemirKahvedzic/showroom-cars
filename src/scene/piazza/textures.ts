import * as THREE from 'three';
import { BRAND } from '@/config/piazza';

/**
 * Canvas-generated textures for the piazza (no downloads): the striped church
 * front, branded banners, press walls, the stage LED wall, carpet, and facade
 * details (louvred shutters, shop fronts, doors, awnings). All deterministic (seeded) so the square looks the same every visit.
 */

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d')! };
}

function finish(c: HTMLCanvasElement, opts: { repeat?: boolean; srgb?: boolean } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (opts.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat !== false) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Banner graphics for barrier panels: 'blue' | 'red' | 'white'. 2.0 m × 1.0 m. */
export function bannerTexture(kind: 'blue' | 'red' | 'white', seed: number) {
  const W = 512, H = 256;
  const { c, g } = canvas(W, H);
  const r = rng(seed);
  const { blue, red, white } = BRAND.colors;
  const bg = kind === 'blue' ? blue : kind === 'red' ? red : white;
  const fg = kind === 'white' ? blue : white;
  const accent = kind === 'red' ? white : red;
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // thin curved route lines + chevrons (motorsport motif)
  g.strokeStyle = kind === 'white' ? 'rgba(29,51,100,0.18)' : 'rgba(255,255,255,0.18)';
  g.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.moveTo(-20, 40 + r() * 180);
    g.bezierCurveTo(150, r() * 256, 330, r() * 256, 540, 40 + r() * 180);
    g.stroke();
  }
  g.fillStyle = accent;
  for (let i = 0; i < 6; i++) {
    const x = 20 + r() * (W - 60), y = 20 + r() * (H - 60);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 12, y + 8);
    g.lineTo(x, y + 16);
    g.lineTo(x + 5, y + 8);
    g.fill();
  }
  // wordmark
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = accent;
  g.fillRect(W / 2 - 150, H / 2 - 22, 58, 44);
  g.fillStyle = kind === 'red' ? red : white;
  g.font = 'bold 15px Arial, sans-serif';
  g.fillText(BRAND.host, W / 2 - 121, H / 2);
  g.fillStyle = fg;
  g.font = 'bold 44px Arial, sans-serif';
  g.fillText(BRAND.title, W / 2 + 40, H / 2 - 2);
  g.font = '14px Arial, sans-serif';
  g.globalAlpha = 0.75;
  g.fillText('OPEN-AIR SHOWROOM', W / 2 + 40, H / 2 + 30);
  g.globalAlpha = 1;
  return finish(c, { repeat: false });
}

/** Press-wall / stage backdrop: white step-and-repeat with the brand. */
export function pressWallTexture(dark = false) {
  const W = 1024, H = 512;
  const { c, g } = canvas(W, H);
  const { blue, red, white } = BRAND.colors;
  g.fillStyle = dark ? blue : white;
  g.fillRect(0, 0, W, H);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 6; col++) {
      const x = 90 + col * 170 + (row % 2) * 85;
      const y = 50 + row * 85;
      g.fillStyle = red;
      g.fillRect(x - 46, y - 12, 22, 24);
      g.fillStyle = dark ? white : blue;
      g.font = 'bold 22px Arial, sans-serif';
      g.fillText(BRAND.title, x + 20, y);
    }
  }
  return finish(c);
}

/** Stage LED wall: big wordmark over a dusk gradient (emissive). */
export function ledWallTexture() {
  const W = 1024, H = 576;
  const { c, g } = canvas(W, H);
  const { blue, red } = BRAND.colors;
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, blue);
  grad.addColorStop(1, '#0b1430');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,0.12)';
  g.lineWidth = 3;
  for (let i = 0; i < 5; i++) {
    g.beginPath();
    g.moveTo(-50, 120 + i * 90);
    g.bezierCurveTo(300, 20 + i * 110, 700, 300 + i * 40, 1100, 100 + i * 80);
    g.stroke();
  }
  g.fillStyle = red;
  g.fillRect(W / 2 - 300, H / 2 - 48, 120, 96);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.font = 'bold 30px Arial, sans-serif';
  g.fillText(BRAND.host, W / 2 - 240, H / 2);
  g.font = 'bold 96px Arial, sans-serif';
  g.fillText(BRAND.title, W / 2 + 90, H / 2);
  g.font = '28px Arial, sans-serif';
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.fillText('OPEN-AIR SHOWROOM · VALLEMIRA', W / 2, H / 2 + 110);
  // LED pixel grid
  g.fillStyle = 'rgba(0,0,0,0.22)';
  for (let x = 0; x < W; x += 4) g.fillRect(x, 0, 1, H);
  for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
  return finish(c, { repeat: false });
}

/** Red velvet carpet (tileable, subtle pile noise). */
export function carpetTexture() {
  const S = 256;
  const { c, g } = canvas(S, S);
  const r = rng(5);
  g.fillStyle = '#b0141c';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,120,120,0.06)';
    g.fillRect(r() * S, r() * S, 1, 2);
  }
  return finish(c);
}

/** Louvred shutter slats (neutral light grey — tinted per shutter with vertex colours). */
export function shutterTexture() {
  const W = 128, H = 256;
  const { c, g } = canvas(W, H);
  g.fillStyle = '#e8e8e8';
  g.fillRect(0, 0, W, H);
  // stiles and rails
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 10, H);
  g.fillRect(W - 10, 0, 10, H);
  g.fillRect(0, 0, W, 10);
  g.fillRect(0, H - 10, W, 10);
  g.fillRect(0, H * 0.5 - 5, W, 10);
  // slats: highlight on top edge, shadow underneath
  for (let y = 14; y < H - 12; y += 9) {
    if (Math.abs(y - H * 0.5) < 9) continue;
    g.fillStyle = 'rgba(0,0,0,0.38)';
    g.fillRect(10, y + 5, W - 20, 3);
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.fillRect(10, y, W - 20, 1);
  }
  // wear
  const r = rng(8);
  for (let i = 0; i < 500; i++) {
    g.fillStyle = 'rgba(0,0,0,0.06)';
    g.fillRect(r() * W, r() * H, 2, 2);
  }
  return finish(c);
}

/** Shop front behind an arch: warm interior with shelves, glazing bars and a reflection (u 0…1, v 0…1). */
export function shopfrontTexture() {
  const W = 512, H = 768;
  const { c, g } = canvas(W, H);
  const r = rng(21);
  // warm interior, brighter toward the back wall
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#4a3322');
  grad.addColorStop(0.45, '#c08a55');
  grad.addColorStop(1, '#6b4a30');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  // shelves with soft goods (muted colours)
  const goods = ['#7d5a3c', '#a07850', '#5d4a3a', '#8c6b4a', '#b49a72', '#6e3b2e'];
  for (let s = 0; s < 4; s++) {
    const y = H * 0.32 + s * 90;
    g.fillStyle = 'rgba(40,25,15,0.85)';
    g.fillRect(20, y, W - 40, 8);
    for (let x = 26; x < W - 40; ) {
      const w = 10 + r() * 22, h = 22 + r() * 46;
      g.fillStyle = goods[Math.floor(r() * goods.length)];
      g.globalAlpha = 0.85;
      g.fillRect(x, y - h, w, h);
      g.globalAlpha = 1;
      x += w + 3 + r() * 6;
    }
  }
  // pendant lamps
  for (const x of [W * 0.3, W * 0.7]) {
    const glow = g.createRadialGradient(x, H * 0.2, 2, x, H * 0.2, 90);
    glow.addColorStop(0, 'rgba(255,220,160,0.9)');
    glow.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = glow;
    g.fillRect(x - 90, H * 0.2 - 90, 180, 180);
  }
  // counter
  g.fillStyle = '#3a271a';
  g.fillRect(0, H * 0.78, W, H * 0.22);
  // glazing bars and transom
  g.fillStyle = '#231a13';
  g.fillRect(0, 0, W, 14);
  g.fillRect(0, H - 60, W, 60);
  g.fillRect(0, 0, 14, H);
  g.fillRect(W - 14, 0, 14, H);
  g.fillRect(W * 0.66, 0, 12, H);
  g.fillRect(0, H * 0.27, W, 10);
  // reflection of the square on the glass
  const refl = g.createLinearGradient(0, 0, W, H);
  refl.addColorStop(0, 'rgba(255,240,220,0.16)');
  refl.addColorStop(0.5, 'rgba(255,240,220,0.02)');
  refl.addColorStop(1, 'rgba(255,240,220,0.1)');
  g.fillStyle = refl;
  g.fillRect(14, 14, W - 28, H - 74);
  return finish(c, { repeat: false });
}

/** Wooden double door with panels. */
export function doorTexture() {
  const W = 256, H = 384;
  const { c, g } = canvas(W, H);
  const r = rng(22);
  g.fillStyle = '#4d3121';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 160; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,220,180,0.05)';
    g.fillRect(r() * W, 0, 1 + r() * 2, H);
  }
  g.strokeStyle = 'rgba(0,0,0,0.5)';
  g.lineWidth = 4;
  for (const x0 of [16, W / 2 + 8]) {
    for (const [y0, h] of [[40, 130], [190, 150]]) {
      g.strokeRect(x0, y0, W / 2 - 24, h);
      g.fillStyle = 'rgba(255,220,170,0.06)';
      g.fillRect(x0 + 4, y0 + 4, W / 2 - 32, 6);
    }
  }
  g.fillStyle = '#1a120c';
  g.fillRect(W / 2 - 2, 0, 4, H);
  g.fillStyle = '#c8a45a';
  g.fillRect(W / 2 - 16, H * 0.55, 8, 20);
  g.fillRect(W / 2 + 8, H * 0.55, 8, 20);
  return finish(c, { repeat: false });
}

/** Striped canvas awning. */
export function awningTexture() {
  const W = 256, H = 64;
  const { c, g } = canvas(W, H);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? '#efe6d2' : '#2f5d3a';
    g.fillRect((i * W) / 8, 0, W / 8, H);
  }
  g.fillStyle = 'rgba(0,0,0,0.15)';
  g.fillRect(0, H - 8, W, 8);
  return finish(c);
}

/** Flag cloth: 'italy' (tricolour) or 'brand' (blue with the wordmark). */
export function flagTexture(kind: 'italy' | 'brand') {
  const W = 512, H = 320;
  const { c, g } = canvas(W, H);
  if (kind === 'italy') {
    ['#1f8a4c', '#f4f2ee', '#cf2b37'].forEach((col, i) => {
      g.fillStyle = col;
      g.fillRect((i * W) / 3, 0, W / 3 + 1, H);
    });
  } else {
    const { blue, red, white } = BRAND.colors;
    g.fillStyle = blue;
    g.fillRect(0, 0, W, H);
    g.fillStyle = red;
    g.fillRect(0, H - 40, W, 40);
    g.fillRect(60, H / 2 - 40, 70, 80);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = white;
    g.font = 'bold 18px Arial, sans-serif';
    g.fillText(BRAND.host, 95, H / 2);
    g.font = 'bold 64px Arial, sans-serif';
    g.fillText(BRAND.title, W / 2 + 60, H / 2);
  }
  // cloth weave
  const r = rng(kind === 'italy' ? 3 : 4);
  for (let i = 0; i < 3000; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
    g.fillRect(r() * W, r() * H, 1, 1);
  }
  return finish(c, { repeat: false });
}

/**
 * Romanesque marble banding (Pisan / Lucchese style): one repeat = a white band
 * over a grey-green band, with veining. Meant for world-metre UVs.
 */
export function marbleBandsTexture() {
  const W = 1024, H = 1024;
  const { c, g } = canvas(W, H);
  const r = rng(91);
  // white marble (top half) and serpentine-grey (bottom half)
  g.fillStyle = '#ece7dc';
  g.fillRect(0, 0, W, H / 2);
  g.fillStyle = '#58625c';
  g.fillRect(0, H / 2, W, H / 2);
  // individual ashlar blocks: subtle tone shifts and joints
  for (const [y0, dark] of [[0, false], [H / 2, true]] as const) {
    let x = 0;
    while (x < W) {
      const bw = 160 + r() * 220;
      g.fillStyle = dark ? `rgba(${20 + r() * 30},${30 + r() * 30},${25 + r() * 25},${0.15 + r() * 0.2})` : `rgba(${200 + r() * 55},${190 + r() * 50},${170 + r() * 50},${0.15 + r() * 0.25})`;
      g.fillRect(x, y0, bw, H / 2);
      g.fillStyle = 'rgba(40,35,30,0.35)';
      g.fillRect(x, y0, 3, H / 2);
      x += bw;
    }
    g.fillStyle = 'rgba(40,35,30,0.4)';
    g.fillRect(0, y0, W, 4);
  }
  // veining
  for (let i = 0; i < 70; i++) {
    const dark = r() < 0.5;
    const y = dark ? H / 2 + r() * (H / 2) : r() * (H / 2);
    g.strokeStyle = dark ? 'rgba(200,210,200,0.12)' : 'rgba(90,80,70,0.14)';
    g.lineWidth = 0.6 + r() * 1.6;
    g.beginPath();
    let x = r() * W, yy = y;
    g.moveTo(x, yy);
    for (let k = 0; k < 8; k++) {
      x += 20 + r() * 60;
      yy += (r() - 0.5) * 40;
      g.lineTo(x, yy);
    }
    g.stroke();
  }
  // weathering streaks
  for (let i = 0; i < 4000; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
    g.fillRect(r() * W, r() * H, 2, 2);
  }
  return finish(c);
}

/** Clock face: cream dial, Roman numerals, gilded hands at sunset time (≈ 7:12). */
export function clockFaceTexture() {
  const S = 512;
  const { c, g } = canvas(S, S);
  const cx = S / 2, R = S / 2 - 6;
  g.fillStyle = '#2a2622';
  g.fillRect(0, 0, S, S);
  const dial = g.createRadialGradient(cx, cx, 10, cx, cx, R);
  dial.addColorStop(0, '#f6efdc');
  dial.addColorStop(1, '#ddd0b0');
  g.fillStyle = dial;
  g.beginPath();
  g.arc(cx, cx, R, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#2b241c';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(cx, cx, R - 40, 0, Math.PI * 2);
  g.stroke();
  const numerals = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  g.fillStyle = '#1f1a14';
  g.font = 'bold 40px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  numerals.forEach((n, i) => {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    g.save();
    g.translate(cx + Math.cos(a) * (R - 78), cx + Math.sin(a) * (R - 78));
    g.rotate(a + Math.PI / 2);
    g.fillText(n, 0, 0);
    g.restore();
  });
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const l = i % 5 === 0 ? 18 : 8;
    g.strokeStyle = '#2b241c';
    g.lineWidth = i % 5 === 0 ? 4 : 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * (R - 12), cx + Math.sin(a) * (R - 12));
    g.lineTo(cx + Math.cos(a) * (R - 12 - l), cx + Math.sin(a) * (R - 12 - l));
    g.stroke();
  }
  const hand = (a: number, len: number, w: number) => {
    g.strokeStyle = '#b8892e';
    g.lineWidth = w;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx, cx);
    g.lineTo(cx + Math.cos(a) * len, cx + Math.sin(a) * len);
    g.stroke();
  };
  hand(((7 + 12 / 60) / 12) * Math.PI * 2 - Math.PI / 2, R * 0.5, 14);
  hand((12 / 60) * Math.PI * 2 - Math.PI / 2, R * 0.75, 9);
  g.fillStyle = '#b8892e';
  g.beginPath();
  g.arc(cx, cx, 14, 0, Math.PI * 2);
  g.fill();
  return finish(c, { repeat: false });
}

/**
 * Trailing geraniums for flower boxes (RGBA atlas of three variants side by side:
 * red, pink, white): leafy mound with blossom clusters, spilling downward.
 */
export function geraniumTexture() {
  const W = 768, H = 256;
  const { c, g } = canvas(W, H);
  g.clearRect(0, 0, W, H);
  const r = rng(77);
  const blossoms = [['#d0182b', '#f0435a'], ['#e0558a', '#f7a1c0'], ['#f4f1ea', '#ffffff']];
  for (let v = 0; v < 3; v++) {
    const x0 = v * 256;
    // leaves: rounded scalloped geranium leaves, some hanging below the box line
    for (let i = 0; i < 70; i++) {
      const x = x0 + 18 + r() * 220;
      const y = 70 + r() * 150 + (r() < 0.3 ? 30 : 0);
      const rad = 10 + r() * 12;
      g.fillStyle = r() < 0.5 ? '#3f6a2c' : r() < 0.5 ? '#507f36' : '#2f5422';
      g.beginPath();
      g.arc(x, y, rad, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(20,40,10,0.5)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(x, y, rad * 0.55, 0, Math.PI * 2);
      g.stroke();
    }
    // blossom heads: clusters of small 5-petal flowers on top
    for (let i = 0; i < 16; i++) {
      const cx = x0 + 26 + r() * 204;
      const cy = 40 + r() * 70;
      for (let k = 0; k < 14; k++) {
        const fx = cx + (r() - 0.5) * 30, fy = cy + (r() - 0.5) * 26;
        g.fillStyle = blossoms[v][r() < 0.6 ? 0 : 1];
        for (let p = 0; p < 5; p++) {
          const a = (p / 5) * Math.PI * 2;
          g.beginPath();
          g.arc(fx + Math.cos(a) * 3.2, fy + Math.sin(a) * 3.2, 3, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = 'rgba(255,230,120,0.9)';
        g.fillRect(fx - 1, fy - 1, 2, 2);
      }
    }
  }
  return finish(c, { repeat: false });
}

/**
 * Foliage atlas (RGBA, 4 tiles of 512²): 0 stone-pine needles, 1 cypress scale
 * foliage, 2 olive leaves, 3 palm frond (rachis along v, leaflets to both sides).
 * Tile k spans u ∈ [k/4, (k+1)/4].
 */
export const FOLIAGE_TILES = { pine: 0, cypress: 1, olive: 2, palm: 3 } as const;
export function foliageAtlasTexture() {
  const T = 512;
  const { c, g } = canvas(T * 4, T);
  g.clearRect(0, 0, T * 4, T);
  const r = rng(4040);

  // 0 — stone pine: needle tufts on twigs
  {
    const x0 = 0;
    g.lineCap = 'round';
    const tips: [number, number][] = [];
    for (let b = 0; b < 7; b++) {
      let x = x0 + T / 2 + (r() - 0.5) * 60, y = T / 2 + (r() - 0.5) * 60;
      const a = r() * Math.PI * 2;
      g.strokeStyle = '#4a3828';
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 5; k++) {
        x += Math.cos(a + (r() - 0.5) * 0.8) * 38;
        y += Math.sin(a + (r() - 0.5) * 0.8) * 38;
        g.lineWidth = Math.max(1.5, 5 - k);
        g.lineTo(x, y);
        tips.push([x, y]);
      }
      g.stroke();
    }
    const tuft = (x: number, y: number, R: number) => {
      for (let i = 0; i < 34; i++) {
        const a = (i / 34) * Math.PI * 2 + r() * 0.2;
        const l = R * (0.6 + r() * 0.5);
        const lit = r();
        g.strokeStyle = lit > 0.7 ? '#86a058' : lit > 0.35 ? '#526e36' : '#304626';
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
      }
    };
    for (let i = 0; i < 90; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * T * 0.36;
      tuft(x0 + T / 2 + Math.cos(a) * d, T / 2 + Math.sin(a) * d, 26 + r() * 16);
    }
    for (const [x, y] of tips) tuft(x, y, 30);
  }

  // 1 — cypress: dense dark scale-like sprays (fan-shaped fronds)
  {
    const x0 = T;
    for (let i = 0; i < 160; i++) {
      const cx = x0 + 40 + r() * (T - 80), cy = 40 + r() * (T - 80);
      const a = -Math.PI / 2 + (r() - 0.5) * 1.2;
      for (let k = 0; k < 7; k++) {
        const aa = a + (k - 3) * 0.18;
        const len = 26 + r() * 26;
        g.strokeStyle = r() < 0.25 ? '#4e6a37' : r() < 0.6 ? '#2f4826' : '#1f331b';
        g.lineWidth = 3.2;
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(aa) * len, cy + Math.sin(aa) * len);
        g.stroke();
      }
    }
  }

  // 2 — olive: small lanceolate leaves, grey-green top / silver underside
  {
    const x0 = T * 2;
    g.strokeStyle = '#5a4a3a';
    g.lineWidth = 3;
    for (let b = 0; b < 6; b++) {
      g.beginPath();
      g.moveTo(x0 + T / 2, T / 2);
      g.quadraticCurveTo(x0 + T / 2 + (r() - 0.5) * 300, T / 2 + (r() - 0.5) * 300, x0 + 40 + r() * (T - 80), 40 + r() * (T - 80));
      g.stroke();
    }
    for (let i = 0; i < 900; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * T * 0.42;
      const x = x0 + T / 2 + Math.cos(a) * d, y = T / 2 + Math.sin(a) * d;
      g.save();
      g.translate(x, y);
      g.rotate(r() * Math.PI * 2);
      g.fillStyle = r() < 0.35 ? '#a7b29a' : r() < 0.6 ? '#6f8159' : '#55673f';
      g.beginPath();
      g.ellipse(0, 0, 11, 3.2, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }

  // 3 — palm frond: central rachis along v, leaflets angled out and slightly down
  {
    const x0 = T * 3;
    const cx = x0 + T / 2;
    for (let y = 8; y < T - 4; y += 5) {
      const t = y / T; // 0 = tip, 1 = base
      const len = (T * 0.46) * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.95)) * (0.85 + r() * 0.2);
      for (const s of [-1, 1]) {
        const ang = s * (0.55 + r() * 0.2);
        g.strokeStyle = r() < 0.15 ? '#8d8a45' : r() < 0.55 ? '#4d6f2c' : '#3b5a22';
        g.lineWidth = 3.2;
        g.beginPath();
        g.moveTo(cx, y);
        g.quadraticCurveTo(cx + Math.sin(ang) * len * 0.5, y + len * 0.25, cx + Math.sin(ang) * len, y + len * 0.55);
        g.stroke();
      }
    }
    g.strokeStyle = '#8a7a4a';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(cx, 0);
    g.lineTo(cx, T);
    g.stroke();
  }
  return finish(c, { repeat: false });
}

/** Palm trunk: stacked leaf-base scars (diamond pattern), tileable. */
export function palmTrunkTexture() {
  const W = 256, H = 256;
  const { c, g } = canvas(W, H);
  const r = rng(66);
  g.fillStyle = '#7a6248';
  g.fillRect(0, 0, W, H);
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 5; col++) {
      const x = col * (W / 4) + (row % 2) * (W / 8);
      const y = row * (H / 8);
      g.fillStyle = `rgb(${95 + r() * 30},${76 + r() * 24},${55 + r() * 20})`;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + W / 8, y + H / 16);
      g.lineTo(x, y + H / 8);
      g.lineTo(x - W / 8, y + H / 16);
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(40,28,18,0.6)';
      g.lineWidth = 3;
      g.stroke();
    }
  }
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,240,210,0.06)';
    g.fillRect(r() * W, r() * H, 2, 1);
  }
  return finish(c);
}

/** Cathedral glass for round-arched church windows: lead-lined diamond panes in muted warm tones. */
export function stainedGlassTexture() {
  const W = 256, H = 512;
  const { c, g } = canvas(W, H);
  const r = rng(321);
  // muted warm cathedral glass (honey, champagne, amber, pale gold) to match the showroom's gold accent
  const palette = ['#c9a46a', '#d8bf8a', '#b78f55', '#e6d6b0', '#a88a62', '#cdb68e', '#9c8466', '#e2c99a'];
  g.fillStyle = '#1a1410';
  g.fillRect(0, 0, W, H);
  // diamond quarries
  const s = 32;
  for (let y = -s; y < H + s; y += s / 2) {
    for (let x = -s; x < W + s; x += s) {
      const ox = ((y / (s / 2)) % 2) * (s / 2);
      g.fillStyle = palette[Math.floor(r() * palette.length)];
      g.beginPath();
      g.moveTo(x + ox, y - s / 2);
      g.lineTo(x + ox + s / 2, y);
      g.lineTo(x + ox, y + s / 2);
      g.lineTo(x + ox - s / 2, y);
      g.closePath();
      g.fill();
      // glass variation
      g.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.12})`;
      g.beginPath();
      g.arc(x + ox - 4, y - 5, 5 + r() * 4, 0, Math.PI * 2);
      g.fill();
    }
  }
  // lead lines
  g.strokeStyle = '#15110d';
  g.lineWidth = 3;
  for (let y = -s; y < H + s; y += s / 2) {
    for (let x = -s; x < W + s; x += s) {
      const ox = ((y / (s / 2)) % 2) * (s / 2);
      g.beginPath();
      g.moveTo(x + ox, y - s / 2);
      g.lineTo(x + ox + s / 2, y);
      g.lineTo(x + ox, y + s / 2);
      g.lineTo(x + ox - s / 2, y);
      g.closePath();
      g.stroke();
    }
  }
  // central medallion and border
  g.lineWidth = 6;
  g.strokeStyle = '#15110d';
  g.strokeRect(6, 6, W - 12, H - 12);
  g.fillStyle = '#e2b77a';
  g.beginPath();
  g.arc(W / 2, H * 0.42, 46, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#a8794a';
  g.beginPath();
  g.arc(W / 2, H * 0.42, 30, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  return finish(c, { repeat: false });
}
