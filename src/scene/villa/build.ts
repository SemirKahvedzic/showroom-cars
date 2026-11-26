import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BOUTIQUE, CAR_SPOT, EDGE_Z, HALL, LOUNGE, LOUNGER_SIZE, LOUNGERS, POOL, PORTALS, SITE, WALL } from '@/config/villa';
import { Bucket, mat4, meterBox } from '../piazza/facade';
import { rng } from '../piazza/textures';

/**
 * Procedural geometry of the villa, merged per material (one draw call each):
 * the house (walls, roof slab, cantilevered upper floor with its glass band,
 * glass front with three pivot-door portals, oak slat ceiling, cove lights), the
 * boutique's open wardrobes with their garments, the lounge sofa and rug, the
 * car's plinth, and the site (terrace, infinity pool, glass balustrade).
 */
export type VillaKey =
  | 'marble' // polished hall floor, plinth
  | 'terrace' // matte stone terrace, coping
  | 'plaster' // walls inside and out, roof slabs
  | 'oak' // ceiling slats, wardrobe interiors, soffit
  | 'walnut' // wardrobe carcasses, plinths, lounger frames, sofa base
  | 'metal' // dark bronze mullions, frames, handles
  | 'gold' // shelf edges, rails, trims
  | 'glass' // reflective glazing (additive)
  | 'led' // cove and shelf lighting (emissive)
  | 'warmGlow' // lit lamp shades in the upper-floor rooms
  | 'fabric' // garments, folded knitwear, cushions (vertex colours)
  | 'rug' // wool rug (scanned carpet)
  | 'rugEdge' // its bound edge
  | 'sofa' // linen upholstery
  | 'pillowVelvet' // velvet cushions (vertex colours)
  | 'pillowLinen' // linen cushions (vertex colours)
  | 'poolTile';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const at = (x: number, y: number, z: number, ry = 0, rx = 0) => mat4(x, y, z, ry, rx);
const col = (c: string) => new THREE.Color(c);

/** Knitwear colours (folded stacks on the shelves). */
const KNITS = ['#e9e1d3', '#c8b49a', '#7d1f2a', '#2b3a55', '#9aa39a', '#d8c2a8', '#3b3b3f'];

/**
 * A throw pillow: a subdivided box puffed into a pillow — full in the middle,
 * thinning to the seam all round, corners slightly drawn in ("dog ears"), a few
 * soft dents. UVs in metres for the fabric relief. Faces +Z, upright (w × h).
 */
export function pillowGeometry(w: number, h: number, t: number, seed = 1) {
  const r = rng(seed);
  const g = new THREE.BoxGeometry(w, h, t, 18, 18, 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const dents = Array.from({ length: 3 }, () => [r() * 1.4 - 0.7, r() * 1.4 - 0.7, 0.15 + r() * 0.2]);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const u = (2 * x) / w, v = (2 * y) / h; // −1…1
    // puff: full in the middle, zero at the seam
    let f = Math.pow(Math.max(0, (1 - Math.pow(Math.abs(u), 3)) * (1 - Math.pow(Math.abs(v), 3))), 0.55);
    for (const [du, dv, a] of dents) f *= 1 - a * Math.exp(-((u - du) ** 2 + (v - dv) ** 2) * 6);
    // corners drawn in toward the centre
    const pinch = 1 - 0.07 * Math.pow(Math.abs(u * v), 2);
    pos.setXYZ(i, x * pinch, y * pinch, Math.sign(z) * (t / 2) * f + (z === 0 ? 0 : Math.sign(z) * 0.004));
    uv.setXY(i, x / 0.35, y / 0.35);
  }
  g.computeVertexNormals();
  return g;
}

/** Where the boutique shelves hold bags / sneakers (filled with models in Villa.tsx). */
export interface ShelfSpot {
  kind: 'bag' | 'sneaker';
  pos: THREE.Vector3;
  /** yaw so the item faces into the room */
  yaw: number;
}

export function buildVilla() {
  const B = new Bucket<VillaKey>();
  const spots: ShelfSpot[] = [];
  const r = rng(2024);
  const H = HALL.height;
  const T = WALL;

  // ---------------------------------------------------------------- site
  // terrace / site floor with the pool cut out (the hall floor sits slightly above it)
  {
    const s = new THREE.Shape();
    s.moveTo(SITE.minX, SITE.minZ);
    s.lineTo(SITE.maxX, SITE.minZ);
    s.lineTo(SITE.maxX, EDGE_Z + 0.12);
    s.lineTo(SITE.minX, EDGE_Z + 0.12);
    s.closePath();
    const hole = new THREE.Path();
    hole.moveTo(POOL.minX, POOL.minZ);
    hole.lineTo(POOL.minX, POOL.maxZ);
    hole.lineTo(POOL.maxX, POOL.maxZ);
    hole.lineTo(POOL.maxX, POOL.minZ);
    hole.closePath();
    s.holes.push(hole);
    const g = new THREE.ShapeGeometry(s).rotateX(Math.PI / 2);
    // shape is in (x, z) after rotation; UVs in metres
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i), pos.getZ(i));
    // rotateX(+90°) flips the face down: turn it up
    const idx = g.index!.array as Uint16Array | Uint32Array;
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.computeVertexNormals();
    B.add('terrace', g, at(0, 0, 0));
  }
  // pool: coping on the three land sides, tiled basin, catch channel behind the infinity edge
  {
    const cw = 0.35;
    B.add('terrace', meterBox(POOL.maxX - POOL.minX + 2 * cw, 0.06, cw), at((POOL.minX + POOL.maxX) / 2, 0.03, POOL.minZ - cw / 2));
    B.add('terrace', meterBox(cw, 0.06, POOL.maxZ - POOL.minZ), at(POOL.minX - cw / 2, 0.03, (POOL.minZ + POOL.maxZ) / 2));
    B.add('terrace', meterBox(cw, 0.06, POOL.maxZ - POOL.minZ), at(POOL.maxX + cw / 2, 0.03, (POOL.minZ + POOL.maxZ) / 2));
    const W = POOL.maxX - POOL.minX, D = POOL.maxZ - POOL.minZ, d = POOL.depth;
    const cx = (POOL.minX + POOL.maxX) / 2, cz = (POOL.minZ + POOL.maxZ) / 2;
    B.add('poolTile', new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), at(cx, -d, cz));
    B.add('poolTile', new THREE.PlaneGeometry(W, d), at(cx, -d / 2, POOL.minZ)); // faces +z (into the pool)
    B.add('poolTile', new THREE.PlaneGeometry(W, d), at(cx, -d / 2, POOL.maxZ, Math.PI));
    B.add('poolTile', new THREE.PlaneGeometry(D, d), at(POOL.minX, -d / 2, cz, Math.PI / 2));
    B.add('poolTile', new THREE.PlaneGeometry(D, d), at(POOL.maxX, -d / 2, cz, -Math.PI / 2));
    // infinity edge: a slim dark slot along the sea side
    B.add('metal', meterBox(W, 0.04, 0.12), at(cx, -0.06, POOL.maxZ + 0.06));
  }
  // glass balustrade at the cliff edge and along the sides of the terrace
  {
    const rail = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const yaw = Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2;
      const n = Math.max(1, Math.round(len / 2));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
        B.add('glass', new THREE.PlaneGeometry(len / n - 0.03, 1.0), at(x, 0.58, z, yaw));
      }
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      B.add('metal', meterBox(len, 0.05, 0.06), at(cx, 1.1, cz, yaw));
      B.add('metal', meterBox(len, 0.08, 0.1), at(cx, 0.04, cz, yaw));
    };
    rail(SITE.minX, EDGE_Z, SITE.maxX, EDGE_Z);
    // from the front corners of the house out to the terrace edges: the sides and the back of
    // the house are closed to visitors
    rail(SITE.minX, HALL.maxZ + 0.22, HALL.minX - WALL, HALL.maxZ + 0.22);
    rail(HALL.maxX + WALL, HALL.maxZ + 0.22, SITE.maxX, HALL.maxZ + 0.22);
    rail(SITE.minX, SITE.minZ, SITE.minX, EDGE_Z);
    rail(SITE.maxX, SITE.minZ, SITE.maxX, EDGE_Z);
  }
  // finished edges of the terrace: stone coping along the fence lines and a stone fascia
  // down to the land around it (the cliff itself is part of the coast terrain, see Coast.tsx)
  {
    const FRONT = EDGE_Z + 0.12;
    const cw = 0.3;
    B.add('terrace', meterBox(SITE.maxX - SITE.minX + cw, 0.05, cw), at((SITE.minX + SITE.maxX) / 2, 0.025, FRONT - cw / 2));
    for (const x of [SITE.minX, SITE.maxX]) B.add('terrace', meterBox(cw, 0.05, FRONT - SITE.minZ), at(x + (x < 0 ? cw / 2 : -cw / 2), 0.025, (FRONT + SITE.minZ) / 2));
    B.add('terrace', meterBox(SITE.maxX - SITE.minX, 1.2, 0.08), at((SITE.minX + SITE.maxX) / 2, -0.6, FRONT));
    for (const x of [SITE.minX, SITE.maxX]) B.add('terrace', meterBox(0.08, 1.2, FRONT - SITE.minZ), at(x, -0.6, (FRONT + SITE.minZ) / 2));
    B.add('terrace', meterBox(SITE.maxX - SITE.minX, 1.2, 0.08), at((SITE.minX + SITE.maxX) / 2, -0.6, SITE.minZ));
  }
  // sun loungers: walnut frame, white cushion with a raised back
  for (const [x, z, yaw] of LOUNGERS) {
    const [w, l] = LOUNGER_SIZE;
    B.add('walnut', meterBox(w, 0.08, l), at(x, 0.28, z, yaw));
    for (const s of [-1, 1]) for (const e of [-1, 1]) B.add('metal', meterBox(0.04, 0.26, 0.04), at(x + s * (w / 2 - 0.05), 0.13, z + e * (l / 2 - 0.08), yaw));
    B.add('fabric', new RoundedBoxGeometry(w - 0.06, 0.08, l * 0.62, 2, 0.03), at(x, 0.36, z + l * 0.17, yaw), col('#f1ede4'));
    const back = new RoundedBoxGeometry(w - 0.06, 0.07, l * 0.36, 2, 0.03);
    back.rotateX(0.75).translate(0, 0.2, 0); // backrest rises toward the head end (−z), away from the seat
    B.add('fabric', back, at(x, 0.36, z - l * 0.3, yaw), col('#f1ede4'));
  }

  // ---------------------------------------------------------------- house shell
  // hall floor (polished marble), a hair above the terrace
  B.add('marble', meterBox(HALL.maxX - HALL.minX, 0.02, HALL.maxZ - HALL.minZ), at(0, 0.0, (HALL.minZ + HALL.maxZ) / 2));
  // walls (white plaster both sides)
  B.add('plaster', meterBox(HALL.maxX - HALL.minX + 2 * T, H + 0.5, T), at(0, (H + 0.5) / 2, HALL.minZ - T / 2));
  for (const s of [-1, 1]) B.add('plaster', meterBox(T, H + 0.5, HALL.maxZ - HALL.minZ + T + 0.6), at(s * (HALL.maxX + T / 2), (H + 0.5) / 2, (HALL.minZ + HALL.maxZ) / 2 + 0.15));
  // roof slab over the hall, overhanging the glass front
  B.add('plaster', meterBox(HALL.maxX - HALL.minX + 2 * T + 0.4, 0.5, HALL.maxZ - HALL.minZ + T + 1.4), at(0, H + 0.25, (HALL.minZ + HALL.maxZ) / 2 + 0.55));
  // upper floor: a white box cantilevered toward the sea, with a continuous glass band
  {
    const x0 = -11, x1 = 17.4, z0 = -12, z1 = 5.6, y0 = H + 0.5, y1 = H + 4.2;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
    B.add('plaster', meterBox(w, 0.5, d), at(cx, y0 + 0.25, cz)); // floor slab
    B.add('plaster', meterBox(w, 0.55, d), at(cx, y1 - 0.27, cz)); // roof slab
    B.add('plaster', meterBox(w, y1 - y0, 0.3), at(cx, (y0 + y1) / 2, z0 + 0.15)); // back
    for (const s of [x0, x1]) B.add('plaster', meterBox(0.3, y1 - y0, d), at(s + (s === x0 ? 0.15 : -0.15), (y0 + y1) / 2, cz));
    // the rooms behind the glass band: a lounge/bedroom suite 6 m deep, visible from outside
    {
      const fy = y0 + 0.5, cy = y1 - 0.55, rz0 = z1 - 6.5, rz1 = z1 - 0.3;
      const rcz = (rz0 + rz1) / 2;
      B.add('oak', new THREE.PlaneGeometry(w - 0.6, rz1 - rz0).rotateX(-Math.PI / 2), at(cx, fy + 0.003, rcz));
      B.add('plaster', meterBox(w - 0.6, cy - fy, 0.15), at(cx, (fy + cy) / 2, rz0 - 0.075)); // partition at the back
      B.add('oak', new THREE.PlaneGeometry(w - 0.6, rz1 - rz0).rotateX(Math.PI / 2), at(cx, cy - 0.003, rcz)); // oak ceiling
      // warm cove along the back wall and recessed downlights
      B.add('led', meterBox(w - 1, 0.04, 0.05), at(cx, cy - 0.12, rz0 + 0.06));
      for (let x = x0 + 1.6; x < x1 - 1; x += 2.6) B.add('led', new THREE.CircleGeometry(0.06, 14).rotateX(Math.PI / 2), at(x, cy - 0.01, rz0 + 2.4));
      // walls dividing the suite: a study, a lounge and a bedroom
      for (const x of [x0 + 8.4, x0 + 19]) B.add('plaster', meterBox(0.15, cy - fy, 4.2), at(x, (fy + cy) / 2, rz0 + 2.1));
      // study: walnut desk, bookcase with lit shelves
      {
        const sx = x0 + 3.6;
        B.add('walnut', meterBox(2.0, 0.05, 0.85), at(sx, fy + 0.74, rz0 + 2.6));
        for (const s of [-1, 1]) B.add('metal', meterBox(0.04, 0.72, 0.75), at(sx + s * 0.95, fy + 0.36, rz0 + 2.6));
        B.add('walnut', meterBox(3.2, 2.4, 0.38), at(sx + 0.4, fy + 1.2, rz0 + 0.2));
        for (let k = 0; k < 4; k++) B.add('led', meterBox(3.0, 0.015, 0.02), at(sx + 0.4, fy + 0.45 + k * 0.55, rz0 + 0.38));
        B.add('warmGlow', new THREE.CylinderGeometry(0.12, 0.17, 0.22, 16, 1, true), at(sx + 0.7, fy + 1.12, rz0 + 2.45));
      }
      // lounge: low sofa facing the sea, a rug, a floor lamp
      {
        const lx = x0 + 13.7;
        B.add('rug', new THREE.PlaneGeometry(4.2, 2.8).rotateX(-Math.PI / 2), at(lx, fy + 0.01, rz0 + 3.2));
        B.add('sofa', new RoundedBoxGeometry(3.0, 0.42, 1.0, 2, 0.08), at(lx, fy + 0.21, rz0 + 1.4));
        B.add('sofa', new RoundedBoxGeometry(3.0, 0.5, 0.25, 2, 0.08), at(lx, fy + 0.62, rz0 + 0.98));
        B.add('walnut', meterBox(1.3, 0.32, 0.7), at(lx, fy + 0.16, rz0 + 3.0));
        B.add('metal', meterBox(0.03, 1.6, 0.03), at(lx + 2.0, fy + 0.8, rz0 + 1.0));
        B.add('warmGlow', new THREE.CylinderGeometry(0.2, 0.26, 0.34, 18, 1, true), at(lx + 2.0, fy + 1.7, rz0 + 1.0));
      }
      // bedroom: bed with linen and a walnut headboard, bedside lamps
      {
        const bx = x0 + 23.7;
        B.add('walnut', meterBox(2.6, 1.1, 0.12), at(bx, fy + 0.55, rz0 + 0.1));
        B.add('walnut', meterBox(2.0, 0.3, 2.1), at(bx, fy + 0.15, rz0 + 1.2));
        B.add('fabric', new RoundedBoxGeometry(1.95, 0.24, 2.05, 2, 0.06), at(bx, fy + 0.42, rz0 + 1.22), col('#efe9df'));
        for (const s of [-0.5, 0.5]) B.add('pillowLinen', pillowGeometry(0.7, 0.42, 0.14, s > 0 ? 3 : 4).rotateX(-0.45), at(bx + s * 1.0, fy + 0.72, rz0 + 0.42), col('#f3efe8'));
        for (const s of [-1, 1]) {
          B.add('walnut', meterBox(0.5, 0.45, 0.4), at(bx + s * 1.45, fy + 0.225, rz0 + 0.3));
          B.add('warmGlow', new THREE.CylinderGeometry(0.1, 0.13, 0.2, 14, 1, true), at(bx + s * 1.45, fy + 0.68, rz0 + 0.3));
        }
      }
    }
    // glass band on the sea side, with slim mullions
    B.add('glass', new THREE.PlaneGeometry(w - 0.6, y1 - y0 - 1.1), at(cx, (y0 + y1) / 2, z1 - 0.3));
    for (let x = x0 + 0.3; x <= x1 - 0.3 + 1e-6; x += (w - 0.6) / 10) B.add('metal', meterBox(0.06, y1 - y0 - 1.1, 0.08), at(x, (y0 + y1) / 2, z1 - 0.28));
    // soffit of the cantilever: oak, with downlights
    B.add('oak', new THREE.PlaneGeometry(w, 3.6).rotateX(Math.PI / 2), at(cx, y0 - 0.001, z1 - 1.8));
    for (let x = x0 + 1.5; x < x1 - 1; x += 3) B.add('led', new THREE.CircleGeometry(0.07, 16).rotateX(Math.PI / 2), at(x, y0 - 0.01, z1 - 1.2));
  }
  // oak slat ceiling inside the hall + warm cove light along the walls
  {
    const y = H - 0.02;
    B.add('oak', new THREE.PlaneGeometry(HALL.maxX - HALL.minX, HALL.maxZ - HALL.minZ).rotateX(Math.PI / 2), at(0, y, (HALL.minZ + HALL.maxZ) / 2));
    for (let x = HALL.minX + 0.2; x < HALL.maxX; x += 0.3) B.add('oak', meterBox(0.09, 0.12, HALL.maxZ - HALL.minZ - 0.6), at(x, y - 0.07, (HALL.minZ + HALL.maxZ) / 2));
    B.add('led', meterBox(HALL.maxX - HALL.minX - 0.4, 0.04, 0.05), at(0, H - 0.18, HALL.minZ + 0.08));
    for (const s of [-1, 1]) B.add('led', meterBox(0.05, 0.04, HALL.maxZ - HALL.minZ - 0.4), at(s * (HALL.maxX - 0.08), H - 0.18, (HALL.minZ + HALL.maxZ) / 2));
  }

  // ---------------------------------------------------------------- glass front and portals
  {
    const z = HALL.maxZ;
    const half = PORTALS.width / 2;
    // glazing between the portals (floor to ceiling) and transoms above them
    const edges = [HALL.minX, ...PORTALS.x.flatMap((x) => [x - half, x + half]), HALL.maxX];
    for (let i = 0; i < edges.length; i += 2) {
      const x0 = edges[i], x1 = edges[i + 1];
      const n = Math.max(1, Math.round((x1 - x0) / 2.2));
      for (let k = 0; k < n; k++) {
        const a = x0 + ((x1 - x0) * k) / n, b = x0 + ((x1 - x0) * (k + 1)) / n;
        B.add('glass', new THREE.PlaneGeometry(b - a, H), at((a + b) / 2, H / 2, z));
        B.add('metal', meterBox(0.07, H, 0.12), at(a, H / 2, z));
      }
      B.add('metal', meterBox(0.07, H, 0.12), at(x1, H / 2, z));
    }
    for (const x of PORTALS.x) {
      const th = H - PORTALS.height;
      B.add('glass', new THREE.PlaneGeometry(PORTALS.width, th), at(x, PORTALS.height + th / 2, z));
      B.add('metal', meterBox(PORTALS.width + 0.14, 0.12, 0.16), at(x, PORTALS.height, z)); // head
      // warm light lining the portal reveal: the way in
      B.add('led', meterBox(PORTALS.width - 0.1, 0.03, 0.03), at(x, PORTALS.height - 0.08, z - 0.05));
      for (const s of [-1, 1]) B.add('led', meterBox(0.03, PORTALS.height - 0.2, 0.03), at(x + s * (half - 0.06), PORTALS.height / 2, z - 0.05));
      // pivot door standing open (perpendicular to the front, pivot a third in)
      const dw = PORTALS.width * 0.62;
      const px = x - half + PORTALS.width * 0.28;
      const door = new THREE.Group();
      door.position.set(px, 0, z);
      door.rotation.y = -1.35;
      door.updateMatrixWorld(true);
      const dm = (lx: number, y: number, m: THREE.Matrix4 = new THREE.Matrix4()) => door.matrixWorld.clone().multiply(new THREE.Matrix4().makeTranslation(lx, y, 0)).multiply(m);
      B.add('glass', new THREE.PlaneGeometry(dw - 0.1, PORTALS.height - 0.12), dm(dw / 2 - 0.2, PORTALS.height / 2));
      B.add('metal', meterBox(dw, 0.06, 0.06), dm(dw / 2 - 0.2, 0.03));
      B.add('metal', meterBox(dw, 0.06, 0.06), dm(dw / 2 - 0.2, PORTALS.height - 0.03));
      for (const e of [-0.2, dw - 0.2]) B.add('metal', meterBox(0.06, PORTALS.height, 0.06), dm(e, PORTALS.height / 2));
      // tall bronze pull handle on both faces
      for (const s of [-1, 1]) B.add('gold', meterBox(0.03, 1.6, 0.03), dm(dw - 0.38, 1.15, new THREE.Matrix4().makeTranslation(0, 0, s * 0.07)));
    }
    // threshold strips
    for (const x of PORTALS.x) B.add('metal', meterBox(PORTALS.width, 0.015, 0.3), at(x, 0.008, z));
  }

  // ---------------------------------------------------------------- car plinth
  {
    const { position: p, plinthRadius: R, plinthHeight: h } = CAR_SPOT;
    B.add('marble', new THREE.CylinderGeometry(R, R, h - 0.02, 96), at(p[0], (h - 0.02) / 2, p[2]));
    B.add('gold', new THREE.TorusGeometry(R, 0.012, 6, 120).rotateX(Math.PI / 2), at(p[0], h - 0.02, p[2]));
    B.add('led', new THREE.TorusGeometry(R + 0.02, 0.015, 6, 120).rotateX(Math.PI / 2), at(p[0], 0.02, p[2]));
  }

  // ---------------------------------------------------------------- boutique: open wardrobes
  const wardrobe = (len: number, place: (lx: number, y: number, lz: number, ry?: number) => THREE.Matrix4, yaw: number, toWorld: (lx: number, lz: number) => THREE.Vector3) => {
    const { depth: D, height: Hh } = BOUTIQUE.backRun;
    const units = Math.round(len / 1.12);
    const uw = len / units;
    // carcass: back (oak), top, plinth, fins between the units
    B.add('oak', meterBox(len, Hh, 0.03), place(len / 2, Hh / 2, 0.015));
    B.add('walnut', meterBox(len + 0.06, 0.06, D), place(len / 2, Hh - 0.03, D / 2));
    B.add('walnut', meterBox(len + 0.06, 0.12, D), place(len / 2, 0.06, D / 2));
    for (let u = 0; u <= units; u++) B.add('walnut', meterBox(0.04, Hh, D), place(u * uw, Hh / 2, D / 2));
    // LED line under the top and gold edging along the front
    B.add('led', meterBox(len - 0.1, 0.02, 0.03), place(len / 2, Hh - 0.08, D - 0.08));
    B.add('gold', meterBox(len + 0.06, 0.015, 0.015), place(len / 2, Hh - 0.065, D + 0.005));
    for (let u = 0; u < units; u++) {
      const cx = (u + 0.5) * uw;
      const kind = u % 3; // 0: hanging coats, 1: shelves with bags + knitwear, 2: hanging shirts + sneakers below
      if (kind === 1) {
        for (const [i, y] of [0.55, 1.25, 1.95, 2.65].entries()) {
          B.add('walnut', meterBox(uw - 0.06, 0.035, D - 0.06), place(cx, y, D / 2));
          B.add('gold', meterBox(uw - 0.06, 0.012, 0.012), place(cx, y + 0.018, D - 0.03));
          B.add('led', meterBox(uw - 0.14, 0.012, 0.02), place(cx, y - 0.025, D - 0.1));
          if (i % 2 === 0) spots.push({ kind: 'bag', pos: toWorld(cx, D / 2 + 0.02).setY(y + 0.02), yaw });
          else {
            // folded knitwear stacks
            for (const s of [-1, 1]) {
              const n = 3 + Math.floor(r() * 3);
              for (let k = 0; k < n; k++) {
                const c = col(KNITS[Math.floor(r() * KNITS.length)]);
                B.add('fabric', new RoundedBoxGeometry(0.34, 0.06, 0.27, 2, 0.02), place(cx + s * uw * 0.22, y + 0.05 + k * 0.062, D / 2 + 0.02), c);
              }
            }
          }
        }
      } else {
        // hanging rail — left empty for now: the garment models will hang here once we have them
        const railY = Hh - 0.32;
        B.add('gold', new THREE.CylinderGeometry(0.012, 0.012, uw - 0.06, 8).rotateZ(Math.PI / 2), place(cx, railY, D / 2));
        if (kind === 2) {
          // low shelf with sneakers
          B.add('walnut', meterBox(uw - 0.06, 0.035, D - 0.06), place(cx, 0.42, D / 2));
          B.add('led', meterBox(uw - 0.14, 0.012, 0.02), place(cx, 0.4, D - 0.1));
          spots.push({ kind: 'sneaker', pos: toWorld(cx, D / 2 + 0.04).setY(0.44), yaw });
        }
      }
    }
  };
  {
    // back run: along the back wall, facing +Z
    const { x0, x1, z } = BOUTIQUE.backRun;
    const place = (lx: number, y: number, lz: number, ry = 0) => at(x0 + lx, y, z + lz, ry);
    wardrobe(x1 - x0, place, 0, (lx, lz) => V(x0 + lx, 0, z + lz));
    // left run: along the left wall, facing +X (local x runs along −Z → +Z)
    const L = BOUTIQUE.leftRun;
    const yaw = Math.PI / 2;
    const placeL = (lx: number, y: number, lz: number, ry = 0) => at(L.x + lz, y, L.z1 - lx, yaw + ry);
    wardrobe(L.z1 - L.z0, placeL, -Math.PI / 2, (lx, lz) => V(L.x + lz, 0, L.z1 - lx));
  }
  // display island: gold drum with a marble top
  {
    const [x, z] = BOUTIQUE.island.position;
    const R = BOUTIQUE.island.radius, h = BOUTIQUE.island.height;
    B.add('gold', new THREE.CylinderGeometry(R - 0.12, R - 0.08, h - 0.06, 64), at(x, (h - 0.06) / 2, z));
    B.add('marble', new THREE.CylinderGeometry(R, R, 0.06, 64), at(x, h - 0.03, z));
    B.add('led', new THREE.TorusGeometry(R - 0.1, 0.01, 5, 64).rotateX(Math.PI / 2), at(x, 0.03, z));
  }
  // crystal ring chandelier above the island
  {
    const [x, z] = BOUTIQUE.island.position;
    const y = H - 1.6;
    B.add('gold', new THREE.TorusGeometry(0.7, 0.025, 8, 64).rotateX(Math.PI / 2), at(x, y + 0.5, z));
    B.add('gold', new THREE.TorusGeometry(0.62, 0.015, 8, 64).rotateX(Math.PI / 2), at(x, y, z));
    for (let k = 0; k < 72; k++) {
      const a = (k / 72) * Math.PI * 2;
      const rr = k % 2 ? 0.66 : 0.7;
      B.add('led', new THREE.CylinderGeometry(0.008, 0.008, 0.55 + (k % 3) * 0.05, 6), at(x + Math.cos(a) * rr, y + 0.2, z + Math.sin(a) * rr));
    }
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      B.add('gold', new THREE.CylinderGeometry(0.005, 0.005, H - y - 0.5, 4), at(x + Math.cos(a) * 0.7, (H + y + 0.5) / 2, z + Math.sin(a) * 0.7));
    }
  }

  // ---------------------------------------------------------------- lounge
  {
    const [sx, sz] = LOUNGE.sofa.position;
    B.add('walnut', meterBox(5.0, 0.12, 1.05), at(sx, 0.08, sz));
    // linen upholstery: seat and back cushions, arms (UVs in metres for the linen relief)
    const linen = (g: THREE.BufferGeometry) => {
      const pos = g.attributes.position as THREE.BufferAttribute;
      const nor = g.attributes.normal as THREE.BufferAttribute;
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i));
        const [a, b] = ay > 0.6 ? [pos.getX(i), pos.getZ(i)] : ax > 0.6 ? [pos.getZ(i), pos.getY(i)] : [pos.getX(i), pos.getY(i)];
        uv.setXY(i, a / 0.5, b / 0.5);
      }
      return g;
    };
    for (let i = 0; i < 3; i++) {
      const x = sx - 1.6 + i * 1.6;
      B.add('sofa', linen(new RoundedBoxGeometry(1.58, 0.24, 1.0, 3, 0.08)), at(x, 0.27, sz + 0.02));
      const back = linen(new RoundedBoxGeometry(1.58, 0.55, 0.26, 3, 0.1));
      back.rotateX(-0.12);
      B.add('sofa', back, at(x, 0.62, sz - 0.4));
    }
    for (const s of [-1, 1]) B.add('sofa', linen(new RoundedBoxGeometry(0.28, 0.58, 1.05, 3, 0.1)), at(sx + s * 2.5, 0.38, sz));
    // throw pillows leaning on the back cushions: velvet and linen in warm, muted tones
    const PILLOWS: [number, 'pillowVelvet' | 'pillowLinen', string, number, number][] = [
      [-2.05, 'pillowVelvet', '#8a4f2a', 0.5, 0.2], // cognac
      [-1.62, 'pillowLinen', '#d8c9b0', 0.46, 0.05], // sand
      [-0.25, 'pillowVelvet', '#6f7d62', 0.45, -0.1], // sage
      [1.45, 'pillowLinen', '#efe7da', 0.48, 0.12], // ivory
      [1.9, 'pillowVelvet', '#1f2a44', 0.5, -0.18], // navy
      [2.22, 'pillowLinen', '#b89f80', 0.42, -0.3], // camel
    ];
    PILLOWS.forEach(([dx, key, c, size, yaw], i) => {
      const g = pillowGeometry(size, size, 0.17, 30 + i);
      g.rotateX(-0.32).rotateY(yaw);
      B.add(key, g, at(sx + dx, 0.39 + size / 2, sz - 0.18), col(c));
    });
    // wool rug under the lounge set, with a bound edge
    const RW = 6.2, RD = 4.4, rx = sx + 0.6, rz = sz + 2.4;
    const rugTop = new THREE.PlaneGeometry(RW - 0.08, RD - 0.08).rotateX(-Math.PI / 2);
    const ruv = rugTop.attributes.uv as THREE.BufferAttribute;
    const rpos = rugTop.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < ruv.count; i++) ruv.setXY(i, rpos.getX(i) / 1.2, rpos.getZ(i) / 1.2);
    B.add('rug', rugTop, at(rx, 0.02, rz));
    B.add('rugEdge', meterBox(RW, 0.018, 0.05), at(rx, 0.011, rz - RD / 2 + 0.025));
    B.add('rugEdge', meterBox(RW, 0.018, 0.05), at(rx, 0.011, rz + RD / 2 - 0.025));
    B.add('rugEdge', meterBox(0.05, 0.018, RD), at(rx - RW / 2 + 0.025, 0.011, rz));
    B.add('rugEdge', meterBox(0.05, 0.018, RD), at(rx + RW / 2 - 0.025, 0.011, rz));
  }

  return { geos: B.merge(), spots };
}
