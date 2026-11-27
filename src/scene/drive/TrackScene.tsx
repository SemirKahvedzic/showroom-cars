'use client';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Track } from '@/drive/track';
import { TRACK } from '@/config/drive';
import { FACADE_COLORS, type TreeKind } from '@/config/piazza';
import { selectTier, useShowroomStore } from '@/store/useShowroomStore';
import { Buildings } from '../piazza/Buildings';
import { Trees } from '../piazza/Trees';
import { DEPTH, type BuildingSpec } from '../piazza/facade';
import {
  alongTrack,
  arrowSignTexture,
  asphaltTexture,
  bannerTexture,
  checkerTexture,
  cornerSigns,
  grassTexture,
  kerbRuns,
  kerbTexture,
  mulberry32,
  ribbon,
  scatter,
  stoneWallTextures,
  thickWall,
  trackBounds,
} from './trackMeshes';

const ROAD_Y = 0.02;
const KERB_Y = 0.035;
const LINE_Y = 0.03;
const WALL_H = 0.85;
const WALL_THICK = 0.55;
/** one repeat of the stone texture along the wall (m) */
const STONE_TILE = 4;

/** One transform per instance: position, yaw, scale. */
type Inst = { x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number; color?: string };

/** Fills an InstancedMesh from a list of transforms (and optional per-instance colours). */
function useInstances(ref: React.RefObject<THREE.InstancedMesh | null>, list: Inst[]) {
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const c = new THREE.Color();
    list.forEach((t, k) => {
      q.setFromAxisAngle(up, t.yaw);
      m.compose(new THREE.Vector3(t.x, t.y, t.z), q, new THREE.Vector3(t.sx, t.sy, t.sz));
      mesh.setMatrixAt(k, m);
      if (t.color) mesh.setColorAt(k, c.set(t.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [ref, list]);
}

/** Footprint circle of a house (centre behind the facade line), to keep trees out of it. */
type Footprint = { x: number; z: number; r: number };

/**
 * The village along the main straight and the farmhouses out in the fields, as
 * full 3D Tuscan houses from the piazza's facade builder (recessed windows with
 * stone surrounds, shutters, balconies, doors or shop arches, eaves, tiled roofs,
 * chimneys, gutters). Every facade looks at the road.
 */
function useSettlement(track: Track) {
  return useMemo(() => {
    const rnd = mulberry32(77);
    const specs: BuildingSpec[] = [];
    const prints: Footprint[] = [];
    const push = (x: number, z: number, faceX: number, faceZ: number, width: number, floors: number, shops: boolean) => {
      // local +Z of a building faces out of its facade: point it along (faceX, faceZ)
      const yaw = Math.atan2(faceX, faceZ);
      specs.push({
        x,
        z,
        yaw,
        width,
        floors,
        color: Math.floor(rnd() * FACADE_COLORS.length),
        offset: 0,
        roofPitch: 0.3 + rnd() * 0.12,
        shops,
        quoins: rnd() < 0.4,
        seed: Math.floor(rnd() * 1e6),
      });
      const l = Math.hypot(faceX, faceZ);
      prints.push({ x: x - (faceX / l) * (DEPTH / 2), z: z - (faceZ / l) * (DEPTH / 2), r: Math.max(width, DEPTH) / 2 + 2.5 });
    };
    // village: a continuous street front on both sides of the main straight, behind the low walls
    const front = track.layout.wallOffset + WALL_THICK / 2 + 1.6;
    for (const side of [1, -1]) {
      let s = 22;
      while (s < 228) {
        const w = 7.5 + rnd() * 5;
        const i = track.wrap(Math.round((s + w / 2) / track.step));
        const nx = track.tz[i] * side;
        const nz = -track.tx[i] * side;
        push(track.px[i] + nx * front, track.pz[i] + nz * front, -nx, -nz, w, 1 + (rnd() < 0.55 ? 1 : 0), rnd() < 0.45);
        s += w + (rnd() < 0.15 ? 5 : 0); // an alley now and then
      }
    }
    // farmhouses scattered over the fields, each turned toward the road
    for (const f of scatter(track, 14, 50, 240, 91)) {
      const h = track.query(f.x, f.z);
      const dx = track.px[h.index] - f.x;
      const dz = track.pz[h.index] - f.z;
      push(f.x, f.z, dx, dz, 11 + rnd() * 5, rnd() < 0.5 ? 1 : 0, false);
    }
    return { specs, prints };
  }, [track]);
}

/**
 * The test road, "Giro di Vallemira": a closed country road in the spirit of the
 * classic Italian road races — asphalt with a dashed centre line, dry-stone walls
 * with capstones, a village of 3D Tuscan houses on the main straight with the
 * start arch, cypress avenues, olive groves, farmhouses, red-arrow signs before
 * the bends and hills on the horizon. Procedural apart from the shared plaster,
 * roof tile and bark photo textures the showroom already uses.
 */
export function TrackScene({ track }: { track: Track }) {
  const L = track.layout;
  const hw = track.halfWidth;
  const { specs, prints } = useSettlement(track);

  const res = useMemo(() => {
    const asphalt = asphaltTexture();
    const grass = grassTexture();
    grass.repeat.set(260, 260);
    const kerb = kerbTexture();
    const stone = stoneWallTextures();
    const checker = checkerTexture();

    const mats = {
      road: new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      grass: new THREE.MeshStandardMaterial({ map: grass, roughness: 1, metalness: 0 }),
      kerb: new THREE.MeshStandardMaterial({ map: kerb, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      wall: new THREE.MeshStandardMaterial({ map: stone.map, normalMap: stone.normalMap, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.95 }),
      cap: new THREE.MeshStandardMaterial({ map: stone.map, normalMap: stone.normalMap, color: '#efe6d2', roughness: 0.85 }),
      checker: new THREE.MeshStandardMaterial({ map: checker, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    };

    const wl = thickWall(track, L.wallOffset, WALL_H, WALL_THICK, STONE_TILE);
    const wr = thickWall(track, -L.wallOffset, WALL_H, WALL_THICK, STONE_TILE);
    const geos = {
      road: ribbon(track, 0, track.n, -hw, hw, ROAD_Y, 14),
      kerbs: kerbRuns(track).flatMap(([s, c]) => [
        ribbon(track, s, c, hw, hw + L.kerbWidth, KERB_Y, 2.4),
        ribbon(track, s, c, -hw - L.kerbWidth, -hw, KERB_Y, 2.4),
      ]),
      walls: [wl.body, wr.body],
      caps: [wl.cap, wr.cap],
      start: ribbon(track, 0, 2, -hw, hw, LINE_Y, 2),
    };
    return { mats, geos, stone, textures: [asphalt, grass, kerb, stone.map, stone.normalMap, checker] };
  }, [track, hw, L.kerbWidth, L.wallOffset]);

  useEffect(
    () => () => {
      Object.values(res.mats).forEach((m) => m.dispose());
      res.textures.forEach((t) => t.dispose());
      const g = res.geos;
      [g.road, g.start, ...g.walls, ...g.caps, ...g.kerbs].forEach((x) => x.dispose());
    },
    [res],
  );

  const { mats, geos } = res;

  return (
    <group>
      {/* ground */}
      <mesh rotation-x={-Math.PI / 2} receiveShadow material={mats.grass}>
        <planeGeometry args={[3000, 3000]} />
      </mesh>
      <mesh geometry={geos.road} material={mats.road} receiveShadow />
      {geos.kerbs.map((g, i) => (
        <mesh key={i} geometry={g} material={mats.kerb} receiveShadow />
      ))}
      <mesh geometry={geos.start} material={mats.checker} receiveShadow />
      {geos.walls.map((g, i) => (
        <mesh key={`w${i}`} geometry={g} material={mats.wall} castShadow receiveShadow />
      ))}
      {geos.caps.map((g, i) => (
        <mesh key={`c${i}`} geometry={g} material={mats.cap} castShadow receiveShadow />
      ))}

      <StartArch track={track} stone={res.stone} />
      <Buildings specs={specs} />
      <CountryTrees track={track} avoid={prints} />
      <ArrowSigns track={track} />
      <Hills track={track} />
    </group>
  );
}

/** Stone arch over the start/finish line with the race banner and five red lamps. */
function StartArch({ track, stone }: { track: Track; stone: { map: THREE.Texture; normalMap: THREE.Texture } }) {
  const span = track.layout.wallOffset * 2 - 1;
  const res = useMemo(() => {
    const banner = bannerTexture(TRACK.name);
    // the wall's stone, scaled for blocks on a 1.4 m pier
    const map = stone.map.clone();
    const normalMap = stone.normalMap.clone();
    for (const t of [map, normalMap]) {
      t.repeat.set(0.45, 2.2);
      t.needsUpdate = true;
    }
    return {
      banner,
      maps: [map, normalMap],
      bannerMat: new THREE.MeshStandardMaterial({ map: banner, roughness: 0.7, side: THREE.DoubleSide }),
      stone: new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(1.3, 1.3), color: '#efe4cc', roughness: 0.9 }),
      cap: new THREE.MeshStandardMaterial({ color: '#d9ccb0', roughness: 0.8 }),
      iron: new THREE.MeshStandardMaterial({ color: '#2a2a2a', roughness: 0.5, metalness: 0.7 }),
      lamp: new THREE.MeshStandardMaterial({ color: '#200', emissive: '#ff2a12', emissiveIntensity: 2.2, toneMapped: false }),
    };
  }, [stone]);
  useEffect(
    () => () => {
      res.banner.dispose();
      res.maps.forEach((t) => t.dispose());
      [res.bannerMat, res.stone, res.cap, res.iron, res.lamp].forEach((m) => m.dispose());
    },
    [res],
  );
  const yaw = track.heading(0);
  const bannerW = span - 1.6;
  return (
    <group position={[track.px[0], 0, track.pz[0]]} rotation-y={yaw}>
      {[-1, 1].map((side) => (
        <group key={side} position={[(side * span) / 2, 0, 0]}>
          {/* plinth, pier, moulded capital and a ball finial */}
          <mesh position={[0, 0.45, 0]} material={res.cap} castShadow receiveShadow>
            <boxGeometry args={[1.8, 0.9, 1.8]} />
          </mesh>
          <mesh position={[0, 4.1, 0]} material={res.stone} castShadow receiveShadow>
            <boxGeometry args={[1.4, 6.4, 1.4]} />
          </mesh>
          <mesh position={[0, 7.4, 0]} material={res.cap} castShadow>
            <boxGeometry args={[1.75, 0.22, 1.75]} />
          </mesh>
          <mesh position={[0, 7.62, 0]} material={res.cap} castShadow>
            <boxGeometry args={[1.55, 0.22, 1.55]} />
          </mesh>
          <mesh position={[0, 8.15, 0]} material={res.cap} castShadow>
            <sphereGeometry args={[0.42, 20, 14]} />
          </mesh>
        </group>
      ))}
      {/* wrought-iron beam carrying the banner and the start lamps */}
      <mesh position={[0, 7.05, 0]} material={res.iron} castShadow>
        <boxGeometry args={[span - 1.3, 0.16, 0.16]} />
      </mesh>
      {/* banner: the race name, readable from both directions */}
      <mesh position={[0, 6.1, 0]} rotation-y={Math.PI} material={res.bannerMat} castShadow>
        <planeGeometry args={[bannerW, bannerW / 8]} />
      </mesh>
      <group position={[0, 4.95, -0.05]}>
        {[-2, -1, 0, 1, 2].map((i) => (
          <mesh key={i} position={[i * 0.9, 0, 0]} rotation-x={Math.PI / 2} material={res.lamp}>
            <cylinderGeometry args={[0.24, 0.24, 0.06, 18]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/**
 * Cypress avenues along three stretches of the road, cypress clusters and olive
 * groves in the fields — the piazza's 3D trees (bark, foliage cards that sway),
 * planted straight in the ground, kept off the houses.
 */
function CountryTrees({ track, avoid }: { track: Track; avoid: Footprint[] }) {
  const light = useShowroomStore((s) => selectTier(s) === 'performance');
  const trees = useMemo(() => {
    const out: [number, number, TreeKind, number][] = [];
    const clear = (x: number, z: number) => avoid.every((f) => Math.hypot(x - f.x, z - f.z) > f.r);
    const off = track.layout.wallOffset + 3;
    const spacing = light ? 14 : 9;
    for (const [a, b] of [
      [290, 520],
      [880, 1080],
      [1330, 1520],
    ]) {
      for (const side of [1, -1]) {
        for (const p of alongTrack(track, a, b, side * off, spacing, a + side)) if (clear(p.x, p.z)) out.push([p.x, p.z, 'cypress', 8 + p.rnd * 3]);
      }
    }
    for (const p of scatter(track, light ? 20 : 45, 30, 300, 13)) if (clear(p.x, p.z)) out.push([p.x, p.z, 'cypress', 7.5 + p.s * 3]);
    for (const p of scatter(track, light ? 90 : 210, track.layout.wallOffset + 7, 280, 57)) if (clear(p.x, p.z)) out.push([p.x, p.z, 'olive', 3.6 + p.s * 1.6]);
    return out;
  }, [track, avoid, light]);
  return <Trees trees={trees} beds={false} />;
}

/** Red-arrow signs on posts before each bend, on the outside, facing the driver. */
function ArrowSigns({ track }: { track: Track }) {
  const signs = useMemo(() => cornerSigns(track, 1 / 110, 45, track.layout.wallOffset - 0.9), [track]);
  const res = useMemo(() => {
    const tex = arrowSignTexture();
    return {
      tex,
      plate: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }),
      back: new THREE.MeshStandardMaterial({ color: '#9a9a96', roughness: 0.5, metalness: 0.6 }),
      post: new THREE.MeshStandardMaterial({ color: '#3a3a3a', roughness: 0.6, metalness: 0.5 }),
    };
  }, []);
  useEffect(
    () => () => {
      res.tex.dispose();
      [res.plate, res.back, res.post].forEach((m) => m.dispose());
    },
    [res],
  );
  return (
    <group>
      {signs.map((s, i) => (
        <group key={i} position={[s.x, 0, s.z]} rotation-y={s.yaw}>
          <mesh position={[0, 0.95, -0.05]} material={res.post} castShadow>
            <cylinderGeometry args={[0.045, 0.05, 1.9, 8]} />
          </mesh>
          {/* metal plate with thickness; the printed face toward the car, mirrored for a left-hander */}
          <mesh position={[0, 1.85, -0.015]} material={res.back} castShadow>
            <boxGeometry args={[1.24, 0.94, 0.03]} />
          </mesh>
          <mesh position={[0, 1.85, 0.001]} scale={[s.left ? -1 : 1, 1, 1]} material={res.plate}>
            <planeGeometry args={[1.2, 0.9]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Rolling Tuscan hills on the horizon (fog blends them into the haze). */
function Hills({ track }: { track: Track }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const list = useMemo(() => {
    const b = trackBounds(track);
    const rnd = mulberry32(5);
    const colors = ['#6d7a3c', '#7d8446', '#5f6d36', '#8a8a4e', '#727b40'];
    const out: Inst[] = [];
    const count = 34;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rnd() * 0.15;
      const r = 700 + rnd() * 420;
      const w = 160 + rnd() * 220;
      out.push({ x: b.cx + Math.cos(a) * r, y: 0, z: b.cz + Math.sin(a) * r, yaw: rnd() * 3, sx: w, sy: 45 + rnd() * 90, sz: w * (0.6 + rnd() * 0.5), color: colors[(rnd() * colors.length) | 0] });
    }
    return out;
  }, [track]);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 1 }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  useInstances(ref, list);
  return (
    <instancedMesh ref={ref} args={[undefined, mat, list.length]}>
      {/* upper half-dome: hills sit on the ground */}
      <sphereGeometry args={[1, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
    </instancedMesh>
  );
}
