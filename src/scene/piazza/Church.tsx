'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useTexture } from '@react-three/drei';
import { CHURCH, SQUARE } from '@/config/piazza';
import { arcadeShape, archHole, Bucket, extrude, mat4, meterBox, rectPath } from './facade';
import { clockFaceTexture, doorTextures, marbleBandsTexture, stainedGlassTexture } from './textures';
import { PLASTER_TEXTURES, ROOF_TEXTURES } from './Buildings';

/** metres per repeat of the marble banding (one white + one grey course) */
const BAND = 1.1;

type ChurchKey = 'marble' | 'white' | 'dark' | 'door' | 'glass' | 'bronze' | 'stained';

/** Round-arched window outline (bottom y0, springing line `spring`). */
function archShape(cx: number, y0: number, w: number, spring: number) {
  const s = new THREE.Shape();
  s.moveTo(cx - w / 2, y0);
  s.lineTo(cx + w / 2, y0);
  s.lineTo(cx + w / 2, spring);
  s.absarc(cx, spring, w / 2, 0, Math.PI, false);
  s.lineTo(cx - w / 2, y0);
  return s;
}

/** Stained-glass pane filling an arched window, UVs spanning its bounding box. */
function stainedPane(cx: number, y0: number, w: number, spring: number) {
  const g = new THREE.ShapeGeometry(archShape(cx, y0, w, spring), 12);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const top = spring + w / 2;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - (cx - w / 2)) / w, (pos.getY(i) - y0) / (top - y0));
  return g;
}

/** Thin stone frame around an arched window (jambs + arch ring), proud of the wall. */
function archFrame(cx: number, y0: number, w: number, spring: number, band = 0.14) {
  const s = archShape(cx, y0 - band, w + band * 2, spring);
  s.holes.push(archHole(cx, y0, w, spring));
  return s;
}

/**
 * Romanesque church front in the Lucchese style: a solid ground storey with three
 * recessed arched portals, then three tiers of open loggias (real colonnades with
 * arches standing in front of a recessed back wall), sloping shoulders, a gable
 * with a rose window and a statue on top. Merged per material.
 */
function buildChurch() {
  const B = new Bucket<ChurchKey>();
  const { width: W, depth: D } = CHURCH;
  const hw = W / 2;
  const at = (x: number, y: number, z: number, ry = 0, rx = 0) => mat4(x, y, z, ry, rx);
  const RECESS = 1.1; // loggia depth

  // ---- body: stepped outline with sloping shoulders and gable (front cap = loggia back wall) ----
  const body = new THREE.Shape();
  body.moveTo(-hw, 0);
  body.lineTo(hw, 0);
  body.lineTo(hw, 12.6);
  body.lineTo(7.7, 16.4);
  body.lineTo(5.8, 19.9);
  body.lineTo(0, 23.4);
  body.lineTo(-5.8, 19.9);
  body.lineTo(-7.7, 16.4);
  body.lineTo(-hw, 12.6);
  body.closePath();
  B.add('marble', extrude(body, D), at(0, 0, -RECESS - D));

  // ---- ground storey: wall with three arched portals ----
  const g0 = 8.6;
  const portals = [
    { x: 0, w: 3.3, spring: 4.6 },
    { x: -5.9, w: 2.3, spring: 3.6 },
    { x: 5.9, w: 2.3, spring: 3.6 },
  ];
  const wall = new THREE.Shape();
  wall.moveTo(-hw, 0);
  for (const p of [...portals].sort((a, b) => a.x - b.x)) {
    wall.lineTo(p.x - p.w / 2, 0);
    wall.lineTo(p.x - p.w / 2, p.spring);
    wall.absarc(p.x, p.spring, p.w / 2, Math.PI, 0, true);
    wall.lineTo(p.x + p.w / 2, 0);
  }
  wall.lineTo(hw, 0);
  wall.lineTo(hw, g0);
  wall.lineTo(-hw, g0);
  wall.closePath();
  // tall arched windows above the side portals, cut through the wall
  const upper = [-5.9, 5.9].map((x) => ({ x, y0: 5.6, w: 0.95, spring: 7.05 }));
  for (const u of upper) wall.holes.push(archHole(u.x, u.y0, u.w, u.spring));
  B.add('marble', extrude(wall, RECESS), at(0, 0, -RECESS));
  for (const u of upper) {
    B.add('stained', stainedPane(u.x, u.y0, u.w, u.spring), at(0, 0, -RECESS + 0.03));
    B.add('white', extrude(archFrame(u.x, u.y0, u.w, u.spring), 0.08), at(0, 0, 0));
    B.add('white', new THREE.BoxGeometry(u.w + 0.5, 0.1, 0.3), at(u.x, u.y0 - 0.2, 0.1));
  }
  for (const p of portals) {
    // stepped archivolts (two nested rings) and jambs
    for (const [inset, depth] of [[0.0, 0.18], [0.32, 0.1]] as const) {
      const ro = p.w / 2 + 0.55 - inset;
      const ri = p.w / 2 + 0.2 - inset;
      const ring = new THREE.Shape();
      ring.moveTo(p.x - ro, 0);
      ring.lineTo(p.x - ro, p.spring);
      ring.absarc(p.x, p.spring, ro, Math.PI, 0, true);
      ring.lineTo(p.x + ro, 0);
      ring.lineTo(p.x + ri, 0);
      ring.lineTo(p.x + ri, p.spring);
      ring.absarc(p.x, p.spring, ri, 0, Math.PI, false);
      ring.lineTo(p.x - ri, 0);
      ring.closePath();
      B.add('white', extrude(ring, depth), at(0, 0, inset > 0 ? -0.2 : 0));
    }
    // door + dark lunette deep in the portal
    B.add('door', new THREE.PlaneGeometry(p.w, p.spring), at(p.x, p.spring / 2, -RECESS + 0.02));
    const lun = new THREE.Shape();
    lun.moveTo(p.x - p.w / 2, p.spring);
    lun.absarc(p.x, p.spring, p.w / 2, Math.PI, 0, true);
    lun.closePath();
    B.add('dark', new THREE.ShapeGeometry(lun, 16), at(0, 0, -RECESS + 0.02));
  }
  // engaged half-columns and the cornice of the ground storey
  for (const x of [-hw + 0.3, -3.6, 3.6, hw - 0.3]) {
    B.add('white', new THREE.CylinderGeometry(0.26, 0.3, g0 - 0.6, 14), at(x, (g0 - 0.6) / 2, 0.05));
    B.add('white', new THREE.BoxGeometry(0.75, 0.35, 0.7), at(x, g0 - 0.45, 0.05));
  }
  B.add('white', meterBox(W + 0.6, 0.45, 1.5), at(0, g0 + 0.2, -RECESS / 2 + 0.2));

  // ---- loggia tiers: colonnade + arcade frieze in front of the recessed wall ----
  const tiers = [
    { y0: g0 + 0.45, h: 3.6, half: hw - 0.2, n: 13 },
    { y0: 12.95, h: 3.0, half: 7.3, n: 11 },
    { y0: 16.75, h: 2.7, half: 5.4, n: 9 },
  ];
  for (const t of tiers) {
    const bw = (2 * t.half) / t.n;
    const colH = t.h * 0.62;
    const archW = bw * 0.78;
    const spring = t.y0 + colH + 0.18;
    const top = t.y0 + t.h;
    // floor slab + parapet
    B.add('white', meterBox(2 * t.half + 0.4, 0.3, RECESS + 0.3), at(0, t.y0 + 0.15, -RECESS / 2 + 0.15));
    // columns with capitals and bases
    for (let k = 0; k <= t.n; k++) {
      const x = -t.half + k * bw;
      B.add('white', new THREE.CylinderGeometry(0.1, 0.12, colH - 0.3, 10), at(x, t.y0 + 0.3 + (colH - 0.3) / 2, -0.1));
      B.add('white', new THREE.BoxGeometry(0.32, 0.16, 0.32), at(x, t.y0 + colH + 0.08, -0.1));
      B.add('white', new THREE.BoxGeometry(0.28, 0.1, 0.28), at(x, t.y0 + 0.35, -0.1));
    }
    // stained-glass windows in the recessed back wall, behind every other arch
    for (let k = 1; k < t.n; k += 2) {
      const cx = -t.half + bw * (k + 0.5);
      const ww = Math.min(0.62, bw * 0.48);
      const y0 = t.y0 + 0.55;
      const sp = Math.max(y0 + 0.4, t.y0 + t.h * 0.62 - ww / 2);
      B.add('stained', stainedPane(cx, y0, ww, sp), at(0, 0, -RECESS + 0.02));
      B.add('white', extrude(archFrame(cx, y0, ww, sp, 0.1), 0.06), at(0, 0, -RECESS + 0.01));
    }
    // arcade frieze (round arches cut out of the band above the columns)
    B.add('marble', extrude(arcadeShape(-t.half, t.half, t.y0 + colH + 0.16, top, t.n, archW, spring), 0.4), at(0, 0, -0.3));
    // cornice
    B.add('white', meterBox(2 * t.half + 0.5, 0.28, 0.8), at(0, top + 0.12, -0.15));
  }
  // sloping shoulder copings
  for (const s of [-1, 1]) {
    const seg = (x0: number, y0: number, x1: number, y1: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const m = at((x0 + x1) / 2, (y0 + y1) / 2, -RECESS / 2, 0, 0).multiply(new THREE.Matrix4().makeRotationZ(Math.atan2(y1 - y0, x1 - x0)));
      B.add('white', new THREE.BoxGeometry(len + 0.3, 0.3, RECESS + 0.4), m);
    };
    seg(s * hw, 12.75, s * 7.7, 16.55);
    seg(s * 7.7, 16.55, s * 5.8, 20.05);
  }

  // ---- gable: front wall with a rose window, raking cornice, statue ----
  const gable = new THREE.Shape();
  gable.moveTo(-5.6, 19.55);
  gable.lineTo(5.6, 19.55);
  gable.lineTo(0, 23.0);
  gable.closePath();
  const rose = new THREE.Path();
  rose.absarc(0, 21.0, 0.95, 0, Math.PI * 2, true);
  gable.holes.push(rose);
  B.add('marble', extrude(gable, 0.5), at(0, 0, -0.5));
  B.add('glass', new THREE.CircleGeometry(0.95, 32), at(0, 21.0, -0.48));
  B.add('white', new THREE.TorusGeometry(0.98, 0.09, 8, 40), at(0, 21.0, 0.02));
  B.add('white', new THREE.TorusGeometry(0.4, 0.05, 6, 24), at(0, 21.0, -0.1));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    B.add('white', new THREE.BoxGeometry(0.05, 0.56, 0.05), at(Math.cos(a) * 0.68, 21.0 + Math.sin(a) * 0.68, -0.1).multiply(new THREE.Matrix4().makeRotationZ(a + Math.PI / 2)));
  }
  for (const s of [-1, 1]) {
    const len = Math.hypot(5.8, 3.55);
    B.add('white', new THREE.BoxGeometry(len + 0.3, 0.3, 0.7), at((s * 5.8) / 2, 19.55 + 3.55 / 2 + 0.15, -0.2).multiply(new THREE.Matrix4().makeRotationZ(-s * Math.atan2(3.55, 5.8))));
  }
  // statue on the apex (stylised figure with wings) + pedestal
  B.add('white', new THREE.BoxGeometry(0.7, 0.5, 0.7), at(0, 23.35, -0.2));
  B.add('bronze', new THREE.CylinderGeometry(0.18, 0.32, 1.5, 10), at(0, 24.35, -0.2));
  B.add('bronze', new THREE.SphereGeometry(0.17, 12, 10), at(0, 25.25, -0.2));
  for (const s of [-1, 1]) B.add('bronze', new THREE.BoxGeometry(0.7, 1.0, 0.06), at(s * 0.42, 24.75, -0.32).multiply(new THREE.Matrix4().makeRotationZ(s * 0.5)));

  // ---- steps ----
  for (let i = 0; i < 4; i++) B.add('white', new THREE.BoxGeometry(W * 0.62 - i * 0.9, 0.18, 0.9), at(0, 0.09 + i * 0.18, 2.4 - i * 0.5));
  return B.merge();
}

/** Campanile with clocks, open belfry (real arched openings), bell and tiled spire. */
function buildCampanile(clock: boolean) {
  const B = new Bucket<'plaster' | 'stone' | 'dark' | 'bronze' | 'roof' | 'clock'>();
  const S = 5.2;
  const shaft = clock ? 26 : 24;
  const at = (x: number, y: number, z: number, ry = 0) => mat4(x, y, z, ry);
  B.add('stone', meterBox(S + 0.6, 1.4, S + 0.6), at(0, 0.7, 0));
  B.add('plaster', meterBox(S, shaft, S), at(0, shaft / 2, 0));
  // corner quoins + string courses + slit windows on all four sides
  for (const [qx, qz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    for (let y = 1.6, i = 0; y < shaft - 0.4; y += 0.5, i++) {
      const a = i % 2 ? 0.45 : 0.7;
      B.add('stone', new THREE.BoxGeometry(i % 2 ? a : 0.22, 0.44, i % 2 ? 0.22 : a), at(qx * (S / 2 - 0.1), y + 0.22, qz * (S / 2 - 0.1)));
    }
  }
  for (const y of [8, 16, shaft - 0.2]) B.add('stone', meterBox(S + 0.35, 0.3, S + 0.35), at(0, y, 0));
  for (let side = 0; side < 4; side++) {
    const ry = (side * Math.PI) / 2;
    for (const y of [5, 12, 19]) {
      B.add('dark', new THREE.PlaneGeometry(0.4, 1.4), mat4(0, 0, 0, ry).multiply(at(0, y, S / 2 + 0.01)));
      B.add('stone', new THREE.BoxGeometry(0.7, 0.1, 0.18), mat4(0, 0, 0, ry).multiply(at(0, y - 0.75, S / 2 + 0.05)));
    }
  }
  let y = shaft;
  // clock stage
  if (clock) {
    const ch = 4;
    B.add('plaster', meterBox(S, ch, S), at(0, y + ch / 2, 0));
    for (let side = 0; side < 4; side++) {
      const ry = (side * Math.PI) / 2;
      B.add('clock', new THREE.CircleGeometry(1.45, 48), mat4(0, 0, 0, ry).multiply(at(0, y + ch / 2, S / 2 + 0.04)));
      B.add('stone', new THREE.TorusGeometry(1.5, 0.12, 8, 48), mat4(0, 0, 0, ry).multiply(at(0, y + ch / 2, S / 2 + 0.06)));
    }
    y += ch;
    B.add('stone', meterBox(S + 0.4, 0.3, S + 0.4), at(0, y, 0));
  }
  // belfry: four walls, each with two arched openings, corner piers
  const bh = 4.6;
  for (let side = 0; side < 4; side++) {
    const ry = (side * Math.PI) / 2;
    const wallShape = new THREE.Shape();
    rectPath(wallShape, -S / 2, 0, S / 2, bh);
    wallShape.holes.push(archHole(-1.1, 0.6, 1.4, 2.9), archHole(1.1, 0.6, 1.4, 2.9));
    B.add('plaster', extrude(wallShape, 0.5), mat4(0, 0, 0, ry).multiply(at(0, y, S / 2 - 0.5)));
    // little columns in the openings (bifore) and sills
    for (const x of [-1.1, 1.1]) {
      B.add('stone', new THREE.BoxGeometry(1.6, 0.14, 0.7), mat4(0, 0, 0, ry).multiply(at(x, y + 0.55, S / 2 - 0.2)));
      B.add('stone', new THREE.TorusGeometry(0.78, 0.07, 6, 20, Math.PI), mat4(0, 0, 0, ry).multiply(at(x, y + 2.9, S / 2 + 0.02)));
    }
  }
  // the bell hanging inside
  const bell = new THREE.LatheGeometry(
    [new THREE.Vector2(0.05, 1.2), new THREE.Vector2(0.45, 1.15), new THREE.Vector2(0.55, 0.8), new THREE.Vector2(0.62, 0.3), new THREE.Vector2(0.85, 0.02), new THREE.Vector2(0.8, 0)],
    24,
  );
  B.add('bronze', bell, at(0, y + 1.2, 0));
  B.add('dark', meterBox(S - 1, 0.2, S - 1), at(0, y + 0.1, 0));
  y += bh;
  // cornice with brackets, then the pyramidal spire
  B.add('stone', meterBox(S + 0.7, 0.4, S + 0.7), at(0, y + 0.2, 0));
  for (let side = 0; side < 4; side++)
    for (let k = -4; k <= 4; k++) B.add('stone', new THREE.BoxGeometry(0.14, 0.22, 0.35), mat4(0, 0, 0, (side * Math.PI) / 2).multiply(at(k * 0.55, y - 0.05, S / 2 + 0.12)));
  const spire = new THREE.ConeGeometry(S * 0.78, 5.5, 4, 1);
  spire.rotateY(Math.PI / 4);
  const uv = spire.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6, uv.getY(i) * 2.5);
  B.add('roof', spire, at(0, y + 0.4 + 2.75, 0));
  B.add('bronze', new THREE.SphereGeometry(0.22, 12, 10), at(0, y + 6.3, 0));
  B.add('bronze', new THREE.BoxGeometry(0.08, 1.1, 0.08), at(0, y + 6.95, 0));
  B.add('bronze', new THREE.BoxGeometry(0.6, 0.08, 0.08), at(0, y + 7.15, 0));
  return B.merge();
}

export function Church() {
  const plasterTex = useTexture(PLASTER_TEXTURES);
  const roofTex = useTexture(ROOF_TEXTURES);
  const res = useMemo(() => {
    const bands = marbleBandsTexture();
    bands.repeat.set(1 / 2.2, 1 / BAND);
    const door = doorTextures();
    const clock = clockFaceTexture();
    const stained = stainedGlassTexture();
    const church = buildChurch();
    const towers = [buildCampanile(true), buildCampanile(false)];
    const plaster = new THREE.MeshStandardMaterial({ ...plasterTex, color: new THREE.Color('#d9906a').multiplyScalar(1.6), roughness: 1 });
    return {
      church,
      towers,
      tex: [bands, door.map, door.normalMap, clock, stained],
      mats: {
        marble: new THREE.MeshStandardMaterial({ map: bands, roughness: 0.55 }),
        white: new THREE.MeshStandardMaterial({ color: '#ede8dc', roughness: 0.5 }),
        dark: new THREE.MeshStandardMaterial({ color: '#191512', roughness: 0.9 }),
        door: new THREE.MeshStandardMaterial({ map: door.map, normalMap: door.normalMap, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.5 }),
        glass: new THREE.MeshStandardMaterial({ color: '#3b2a3a', emissive: '#ffb070', emissiveIntensity: 0.25, roughness: 0.1, metalness: 0.3 }),
        bronze: new THREE.MeshStandardMaterial({ color: '#7a5a32', metalness: 0.9, roughness: 0.35 }),
        // warm cathedral glass lit from inside (soft glow at dusk)
        stained: new THREE.MeshStandardMaterial({ map: stained, emissive: '#ffffff', emissiveMap: stained, emissiveIntensity: 0.4, roughness: 0.15, metalness: 0.1 }),
        plaster,
        stone: new THREE.MeshStandardMaterial({ color: '#e2d6bd', roughness: 0.8 }),
        roof: new THREE.MeshStandardMaterial({ ...roofTex, roughness: 1 }),
        clock: new THREE.MeshStandardMaterial({ map: clock, roughness: 0.4, emissive: '#fff2d8', emissiveMap: clock, emissiveIntensity: 0.15 }),
      } as Record<string, THREE.Material>,
    };
  }, [plasterTex, roofTex]);
  useEffect(
    () => () => {
      res.church.forEach((g) => g.dispose());
      res.towers.forEach((t) => t.forEach((g) => g.dispose()));
      res.tex.forEach((t) => t.dispose());
      Object.values(res.mats).forEach((m) => m.dispose());
    },
    [res],
  );
  const meshes = (geos: Map<string, THREE.BufferGeometry>) =>
    [...geos].map(([k, g]) => <mesh key={k} geometry={g} material={res.mats[k]} castShadow={k !== 'glass' && k !== 'clock' && k !== 'stained'} receiveShadow />);
  return (
    <>
      <group name="church" position={[CHURCH.x, 0, SQUARE.minZ]}>
        {meshes(res.church)}
      </group>
      {/* clock tower beside the church, rising out of the block behind */}
      <group name="campanile" position={[CHURCH.x + CHURCH.width / 2 + 4.2, 0, SQUARE.minZ - 8]}>
        {meshes(res.towers[0])}
      </group>
      <group name="campanile-far" position={[23, 0, SQUARE.maxZ + 8]} rotation-y={Math.PI}>
        {meshes(res.towers[1])}
      </group>
    </>
  );
}
