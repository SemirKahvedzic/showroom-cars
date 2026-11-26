import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CHURCH, FACADE_COLORS, SQUARE } from '@/config/piazza';
import { rng } from './textures';

/**
 * Procedural Tuscan town houses with real depth: walls are extruded with the
 * window and arch openings cut out (so reveals catch shadow), and every detail
 * (stone surrounds, sills, frames, glass, louvred shutters, flower boxes,
 * balconies, eave brackets, quoins, drainpipes, lanterns, awnings, chimneys,
 * roofs) is real geometry. All parts are built in world space and merged per
 * material → the whole ring of buildings is ~15 draw calls.
 */

export const GROUND = 4.4; // ground-floor height
export const FLOOR = 3.3; // upper floor height
const BAY = 3.2; // target bay width
export const DEPTH = 11; // building depth behind the facade
const REVEAL = 0.34; // wall thickness at the openings
const WIN_W = 1.05;
const WIN_H = 1.95;
const SILL_Y = 0.8; // window bottom above the floor level

export type FacadeMaterialKey =
  | 'plaster'
  | 'stone'
  | 'frame'
  | 'glass'
  | 'shutter'
  | 'shop'
  | 'door'
  | 'wood'
  | 'metal'
  | 'lamp'
  | 'flowers'
  | 'awning'
  | 'roof';

export interface BuildingSpec {
  x: number;
  z: number;
  /** local +Z faces into the square */
  yaw: number;
  width: number;
  floors: number;
  color: number;
  offset: number;
  roofPitch: number;
  /** ground floor: shops behind arches vs. doors */
  shops: boolean;
  quoins: boolean;
  seed: number;
}

/** Deterministic ring of buildings along the four sides of the square. */
export function generateBuildings(): BuildingSpec[] {
  const r = rng(2026);
  const out: BuildingSpec[] = [];
  const side = (from: number, to: number, place: (t: number) => { x: number; z: number }, yaw: number, skip?: [number, number]) => {
    let t = from;
    while (t < to - 0.5) {
      if (skip && t >= skip[0] - 0.01 && t < skip[1]) {
        t = skip[1];
        continue;
      }
      let w = 7.5 + r() * 6;
      const limit = skip && t < skip[0] ? skip[0] : to;
      if (limit - (t + w) < 5) w = limit - t; // no sliver at the end
      out.push({
        ...place(t + w / 2),
        yaw,
        width: w,
        floors: 2 + Math.floor(r() * 3),
        color: Math.floor(r() * FACADE_COLORS.length),
        offset: (r() - 0.5) * 0.8,
        roofPitch: 0.32 + r() * 0.12,
        shops: r() < 0.6,
        quoins: r() < 0.45,
        seed: Math.floor(r() * 1e6),
      });
      t += w;
    }
  };
  side(SQUARE.minX, SQUARE.maxX, (t) => ({ x: t, z: SQUARE.minZ }), 0, [CHURCH.x - CHURCH.width / 2, CHURCH.x + CHURCH.width / 2]);
  side(SQUARE.minX, SQUARE.maxX, (t) => ({ x: t, z: SQUARE.maxZ }), Math.PI);
  side(SQUARE.minZ, SQUARE.maxZ, (t) => ({ x: SQUARE.minX, z: t }), Math.PI / 2);
  side(SQUARE.minZ, SQUARE.maxZ, (t) => ({ x: SQUARE.maxX, z: t }), -Math.PI / 2);
  return out;
}

const SHUTTER_COLORS = ['#3f6040', '#4d6e46', '#33523b', '#5b6b3a', '#6b4a32', '#55705f'].map((c) => new THREE.Color(c));
const WHITE = new THREE.Color(1, 1, 1);

/** Accumulates geometry per material, normalized to the same attribute set. */
export class Bucket<K extends string = FacadeMaterialKey> {
  private parts = new Map<K, THREE.BufferGeometry[]>();

  add(key: K, g: THREE.BufferGeometry, m: THREE.Matrix4, color: THREE.Color = WHITE) {
    const geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    geo.applyMatrix4(m);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    const n = geo.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([color.r, color.g, color.b], i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) geo.deleteAttribute(name);
    geo.morphAttributes = {};
    geo.clearGroups();
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key)!.push(geo);
  }

  merge() {
    const out = new Map<K, THREE.BufferGeometry>();
    for (const [k, list] of this.parts) {
      const g = mergeGeometries(list);
      list.forEach((x) => x.dispose());
      g.computeBoundingSphere();
      out.set(k, g);
    }
    return out;
  }
}

export const mat4 = (x: number, y: number, z: number, ry = 0, rx = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')).setPosition(x, y, z);

export function rectPath(p: THREE.Path, x0: number, y0: number, x1: number, y1: number, cw = false) {
  if (cw) {
    p.moveTo(x0, y0);
    p.lineTo(x0, y1);
    p.lineTo(x1, y1);
    p.lineTo(x1, y0);
  } else {
    p.moveTo(x0, y0);
    p.lineTo(x1, y0);
    p.lineTo(x1, y1);
    p.lineTo(x0, y1);
  }
  p.closePath();
}

export const extrude = (shape: THREE.Shape, depth: number) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 });

/** Box with UVs in metres (so tiled textures keep their scale on every face). */
export function meterBox(w: number, h: number, d: number, scale = 1) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // face order: +x, −x, +y, −y, +z, −z (4 vertices each)
  const dims: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++)
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / scale, (uv.getY(i) * dims[f][1]) / scale);
    }
  return g;
}

function planeUV(w: number, h: number, u: number, v: number) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  return g;
}

/** Builds every building into per-material merged geometries (world space). */
export function buildFacades(specs: BuildingSpec[]) {
  const B = new Bucket<FacadeMaterialKey>();
  for (const b of specs) buildOne(B, b);
  return B.merge();
}

function buildOne(B: Bucket<FacadeMaterialKey>, b: BuildingSpec) {
  const r = rng(b.seed);
  const w = b.width;
  const h = GROUND + b.floors * FLOOR;
  const bays = Math.max(2, Math.round(w / BAY));
  const bw = w / bays;
  const M = mat4(b.x, 0, b.z, b.yaw).multiply(new THREE.Matrix4().makeTranslation(0, 0, b.offset));
  const at = (x: number, y: number, z: number, ry = 0, rx = 0) => M.clone().multiply(mat4(x, y, z, ry, rx));
  // the plaster photo is a mid-grey beige (≈0.25 linear); lift the tint so the facade lands on the palette colour
  const tint = new THREE.Color(FACADE_COLORS[b.color]).multiplyScalar(1.95 + r() * 0.2);
  const stoneTint = new THREE.Color('#e4d8bf').multiplyScalar(0.9 + r() * 0.1);
  const bayX = (k: number) => -w / 2 + bw * (k + 0.5);

  // ---------- massing behind the facade ----------
  B.add('plaster', meterBox(w, h, DEPTH - REVEAL), at(0, h / 2, -REVEAL - (DEPTH - REVEAL) / 2), tint);

  // ---------- ground floor: wall with arched openings cut out ----------
  const aw = Math.min(2.3, bw - 0.9);
  const spring = 2.55;
  const archTop = spring + aw / 2;
  const ground = new THREE.Shape();
  ground.moveTo(-w / 2, 0);
  for (let k = 0; k < bays; k++) {
    const cx = bayX(k);
    ground.lineTo(cx - aw / 2, 0);
    ground.lineTo(cx - aw / 2, spring);
    ground.absarc(cx, spring, aw / 2, Math.PI, 0, true);
    ground.lineTo(cx + aw / 2, 0);
  }
  ground.lineTo(w / 2, 0);
  ground.lineTo(w / 2, GROUND);
  ground.lineTo(-w / 2, GROUND);
  ground.closePath();
  B.add('plaster', extrude(ground, REVEAL), at(0, 0, -REVEAL), tint);

  for (let k = 0; k < bays; k++) {
    const cx = bayX(k);
    // stone arch surround (jambs + voussoir ring), slightly proud of the wall
    const ao = aw / 2 + 0.24;
    const ai = aw / 2;
    const ring = new THREE.Shape();
    ring.moveTo(cx - ao, 0);
    ring.lineTo(cx - ao, spring);
    ring.absarc(cx, spring, ao, Math.PI, 0, true);
    ring.lineTo(cx + ao, 0);
    ring.lineTo(cx + ai, 0);
    ring.lineTo(cx + ai, spring);
    ring.absarc(cx, spring, ai, 0, Math.PI, false);
    ring.lineTo(cx - ai, 0);
    ring.closePath();
    B.add('stone', extrude(ring, 0.07), at(0, 0, 0), stoneTint);
    // keystone
    B.add('stone', new THREE.BoxGeometry(0.32, 0.42, 0.14), at(cx, archTop + 0.1, 0.07), stoneTint);
    // what is behind the arch: shop window or a wooden door (set back in the reveal)
    const kind = b.shops ? (r() < 0.75 ? 'shop' : 'door') : r() < 0.7 ? 'door' : 'shop';
    B.add(kind, new THREE.PlaneGeometry(aw, archTop), at(cx, archTop / 2, -REVEAL + 0.02));
    // awning over some shop arches
    if (kind === 'shop' && r() < 0.35) {
      B.add('awning', planeUV(aw + 0.3, 1.2, 2, 1), at(cx, archTop + 0.15, 0.55, 0, -Math.PI / 2 + 0.55));
    }
    // lanterns on some piers
    if (k > 0 && r() < 0.22) {
      const px = cx - bw / 2;
      B.add('metal', new THREE.BoxGeometry(0.05, 0.05, 0.45), at(px, 3.2, 0.22));
      B.add('metal', new THREE.BoxGeometry(0.26, 0.06, 0.26), at(px, 3.42, 0.44));
      B.add('lamp', new THREE.BoxGeometry(0.2, 0.32, 0.2), at(px, 3.22, 0.44));
    }
  }
  // plinth band
  B.add('stone', meterBox(w, 0.5, 0.06), at(0, 0.25, 0.03), stoneTint.clone().multiplyScalar(0.82));

  // ---------- upper floors: wall with window openings ----------
  const upper = new THREE.Shape();
  rectPath(upper, -w / 2, GROUND, w / 2, h);
  const windows: { cx: number; y: number }[] = [];
  for (let f = 0; f < b.floors; f++) {
    for (let k = 0; k < bays; k++) {
      const cx = bayX(k);
      const y = GROUND + f * FLOOR + SILL_Y;
      windows.push({ cx, y });
      const hole = new THREE.Path();
      rectPath(hole, cx - WIN_W / 2, y, cx + WIN_W / 2, y + WIN_H, true);
      upper.holes.push(hole);
    }
  }
  B.add('plaster', extrude(upper, REVEAL), at(0, 0, -REVEAL), tint);

  const shutterStyle = r(); // per building: mostly open, mostly closed or mixed
  const flowerChance = 0.15 + r() * 0.3;
  for (const { cx, y } of windows) {
    // stone surround (frame with the opening cut out), sill and cap
    const sur = new THREE.Shape();
    rectPath(sur, cx - WIN_W / 2 - 0.17, y - 0.1, cx + WIN_W / 2 + 0.17, y + WIN_H + 0.14);
    const hole = new THREE.Path();
    rectPath(hole, cx - WIN_W / 2, y, cx + WIN_W / 2, y + WIN_H, true);
    sur.holes.push(hole);
    B.add('stone', extrude(sur, 0.05), at(0, 0, 0), stoneTint);
    B.add('stone', new THREE.BoxGeometry(WIN_W + 0.5, 0.09, 0.26), at(cx, y - 0.14, 0.1), stoneTint);
    B.add('stone', new THREE.BoxGeometry(WIN_W + 0.56, 0.11, 0.2), at(cx, y + WIN_H + 0.2, 0.08), stoneTint);
    // glass (darker or lighter interiors) and the wooden casement frame
    const g = 0.75 + r() * 0.5;
    B.add('glass', new THREE.PlaneGeometry(WIN_W, WIN_H), at(cx, y + WIN_H / 2, -0.24), new THREE.Color(g, g, g));
    const fr = new THREE.Shape();
    rectPath(fr, cx - WIN_W / 2, y, cx + WIN_W / 2, y + WIN_H);
    const inner = new THREE.Path();
    rectPath(inner, cx - WIN_W / 2 + 0.07, y + 0.07, cx + WIN_W / 2 - 0.07, y + WIN_H - 0.07, true);
    fr.holes.push(inner);
    B.add('frame', extrude(fr, 0.06), at(0, 0, -0.24));
    B.add('frame', new THREE.BoxGeometry(0.05, WIN_H - 0.1, 0.05), at(cx, y + WIN_H / 2, -0.2));
    B.add('frame', new THREE.BoxGeometry(WIN_W - 0.1, 0.05, 0.05), at(cx, y + WIN_H * 0.7, -0.2));
    // shutters: open against the wall, closed in the opening, or one of each
    const sc = SHUTTER_COLORS[(b.seed + Math.floor(r() * 2)) % SHUTTER_COLORS.length];
    const sw = WIN_W / 2 + 0.02;
    const roll = r();
    const closed = shutterStyle < 0.25 ? roll < 0.7 : shutterStyle < 0.75 ? roll < 0.15 : roll < 0.4;
    if (closed) {
      for (const s of [-1, 1]) B.add('shutter', new THREE.BoxGeometry(sw - 0.02, WIN_H - 0.02, 0.035), at(cx + (s * sw) / 2, y + WIN_H / 2, -0.07), sc);
    } else {
      for (const s of [-1, 1]) {
        const ang = s * (0.12 + r() * 0.25); // not quite flat against the wall
        B.add('shutter', new THREE.BoxGeometry(sw, WIN_H, 0.035), at(cx + s * (WIN_W / 2 + 0.2 + sw / 2), y + WIN_H / 2, 0.09, ang), sc);
      }
    }
    // terracotta flower trough with trailing geraniums (alpha cards from a 3-variant atlas)
    if (r() < flowerChance) {
      B.add('stone', new THREE.BoxGeometry(WIN_W + 0.12, 0.22, 0.26), at(cx, y + 0.03, 0.3), new THREE.Color('#b8643e'));
      const variant = Math.floor(r() * 3);
      const card = (cw: number, ch: number) => {
        const g = new THREE.PlaneGeometry(cw, ch);
        const uv = g.attributes.uv as THREE.BufferAttribute;
        for (let i = 0; i < uv.count; i++) uv.setX(i, (variant + uv.getX(i)) / 3);
        return g;
      };
      B.add('flowers', card(WIN_W + 0.35, 0.55), at(cx, y + 0.22, 0.42));
      B.add('flowers', card(WIN_W + 0.3, 0.5), at(cx, y + 0.12, 0.3, 0, -0.55));
      B.add('flowers', card(WIN_W + 0.3, 0.45), at(cx, y + 0.26, 0.22, Math.PI));
    }
  }

  // balconies with wrought-iron railings on some first/second-floor windows
  for (let f = 0; f < Math.min(2, b.floors - 1); f++) {
    for (let k = 0; k < bays; k++) {
      if (r() > 0.22) continue;
      const cx = bayX(k);
      const y = GROUND + f * FLOOR + 0.62;
      B.add('stone', new THREE.BoxGeometry(1.9, 0.14, 0.85), at(cx, y, 0.42), stoneTint);
      B.add('metal', new THREE.BoxGeometry(1.9, 0.04, 0.04), at(cx, y + 0.95, 0.82));
      for (let i = 0; i <= 14; i++) B.add('metal', new THREE.BoxGeometry(0.018, 0.88, 0.018), at(cx - 0.93 + (i * 1.86) / 14, y + 0.5, 0.82));
      for (const s of [-1, 1]) B.add('metal', new THREE.BoxGeometry(0.04, 0.04, 0.8), at(cx + s * 0.93, y + 0.95, 0.42));
    }
  }

  // ---------- string course, cornice, eave brackets ----------
  B.add('stone', meterBox(w, 0.2, 0.2), at(0, GROUND, 0.1), stoneTint);
  B.add('stone', meterBox(w + 0.3, 0.3, 0.75), at(0, h + 0.2, 0.3), stoneTint);

  // ---------- quoins / drainpipe ----------
  if (b.quoins) {
    for (const s of [-1, 1]) {
      for (let y = 0.5, i = 0; y < h - 0.3; y += 0.46, i++) {
        const qw = i % 2 ? 0.42 : 0.62;
        B.add('stone', new THREE.BoxGeometry(qw, 0.4, 0.05), at(s * (w / 2 - qw / 2), y + 0.2, 0.025), stoneTint);
      }
    }
  } else {
    const px = (r() < 0.5 ? -1 : 1) * (w / 2 - 0.18);
    B.add('metal', new THREE.CylinderGeometry(0.055, 0.055, h, 8), at(px, h / 2, 0.12));
  }

  // ---------- roof: Tuscan eave (rafters + plank soffit + fascia), tiles, chimneys ----------
  const EAVE = 0.95; // front overhang beyond the facade
  const run = DEPTH / 2 + EAVE;
  const rise = run * b.roofPitch;
  const slope = Math.hypot(run, rise);
  const angle = Math.atan2(rise, run);
  const roofY = h + 0.35;
  const roofAt = (z: number) => roofY + rise * ((EAVE - z) / run); // tile surface height above z (front slope)
  B.add('roof', planeUV(w + 0.8, slope, (w + 0.8) / 2.2, slope / 2.2), at(0, roofY + rise / 2, EAVE - run / 2, 0, -Math.PI / 2 + angle));
  B.add('roof', planeUV(w + 0.8, slope, (w + 0.8) / 2.2, slope / 2.2), at(0, roofY + rise / 2, -DEPTH - EAVE + run / 2, 0, -Math.PI / 2 - angle));
  // plaster frieze between the cornice and the eave (the roof sits on the wall)
  const friezeTop = roofAt(0) - 0.02;
  B.add('plaster', meterBox(w, friezeTop - h, 0.4), at(0, h + (friezeTop - h) / 2, -0.2), tint);
  // plank soffit under the overhang, rafter ends, fascia board
  const eaveLen = (EAVE + 0.1) / Math.cos(angle);
  B.add('wood', planeUV(w + 0.8, eaveLen, (w + 0.8) / 1.6, eaveLen / 1.6), at(0, roofAt(EAVE / 2) - 0.04, EAVE / 2 - 0.05, 0, Math.PI / 2 + angle));
  for (let x = -w / 2 - 0.25; x <= w / 2 + 0.25; x += 0.55) {
    B.add('wood', new THREE.BoxGeometry(0.09, 0.13, eaveLen), at(x, roofAt(EAVE / 2) - 0.115, EAVE / 2 - 0.05, 0, angle));
  }
  B.add('wood', new THREE.BoxGeometry(w + 0.8, 0.2, 0.04), at(0, roofY - 0.06, EAVE + 0.02));
  // gable ends close the roof triangle (visible where heights change)
  const gable = new THREE.Shape();
  // covers the whole roof profile incl. the front/back overhang, so the roof end is closed
  gable.moveTo(EAVE + 0.02, -0.3);
  gable.lineTo(EAVE + 0.02, 0);
  gable.lineTo(-DEPTH / 2, rise);
  gable.lineTo(-DEPTH - EAVE - 0.02, 0);
  gable.lineTo(-DEPTH - EAVE - 0.02, -0.3);
  gable.closePath();
  // thin slab: shape x runs along local +Z after the −90° yaw, extruded 0.1 m toward −X
  // gable end caps at the roof edges (plaster, like the frieze under the eave)
  for (const s of [-1, 1]) B.add('plaster', extrude(gable, 0.12), at(s * (w / 2 + 0.4) + 0.06, roofY, 0, -Math.PI / 2), tint);
  const chimneys = 1 + Math.floor(r() * 2);
  for (let i = 0; i < chimneys; i++) {
    const cx = (r() - 0.5) * (w - 2);
    const cz = -DEPTH / 2 + 1 + r() * 1.5;
    const ch = 1.4 + r() * 0.8;
    const base = roofY + rise * (1 - Math.abs(cz + DEPTH / 2) / run);
    B.add('plaster', meterBox(0.7, ch, 0.7), at(cx, base + ch / 2 - 0.3, cz), tint);
    B.add('stone', new THREE.BoxGeometry(0.9, 0.12, 0.9), at(cx, base + ch - 0.24, cz), stoneTint);
  }
}

/**
 * Wall band [x0…x1] × [y0…y1] whose bottom edge is notched by `n` round arches
 * (an arcade frieze resting on columns, or a ground floor with open arches).
 */
export function arcadeShape(x0: number, x1: number, y0: number, y1: number, n: number, archW: number, spring: number) {
  const s = new THREE.Shape();
  const bw = (x1 - x0) / n;
  s.moveTo(x0, y0);
  for (let k = 0; k < n; k++) {
    const cx = x0 + bw * (k + 0.5);
    s.lineTo(cx - archW / 2, y0);
    s.lineTo(cx - archW / 2, spring);
    s.absarc(cx, spring, archW / 2, Math.PI, 0, true);
    s.lineTo(cx + archW / 2, y0);
  }
  s.lineTo(x1, y0);
  s.lineTo(x1, y1);
  s.lineTo(x0, y1);
  s.closePath();
  return s;
}

/** Round-arched hole (for windows / belfry openings) as a Path. */
export function archHole(cx: number, y0: number, w: number, spring: number) {
  const p = new THREE.Path();
  p.moveTo(cx - w / 2, y0);
  p.lineTo(cx + w / 2, y0);
  p.lineTo(cx + w / 2, spring);
  p.absarc(cx, spring, w / 2, 0, Math.PI, false);
  p.lineTo(cx - w / 2, y0);
  return p;
}
