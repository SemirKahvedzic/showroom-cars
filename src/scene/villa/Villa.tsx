'use client';
import { Suspense, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF, useTexture } from '@react-three/drei';
import { BOUTIQUE, HALL, LOUNGE, POOL, VILLA_TREES } from '@/config/villa';
import { selectTier, useShowroomStore } from '@/store/useShowroomStore';
import { DRACO_PATH } from '../vehicles/VehicleModel';
import { AssetErrorBoundary } from '../utils/ErrorBoundary';
import { Trees } from '../piazza/Trees';
import { Gallery } from '../piazza/Gallery';
import { Npcs } from '../piazza/Npcs';
import { waterMaterial } from './water';
import { Coast } from './Coast';
import { rng } from '../piazza/textures';
import { buildVilla, type ShelfSpot, type VillaKey } from './build';
import { DetailsButton } from '../piazza/Gallery';
import { getArtPiece } from '@/config/gallery';

const tex = (id: string) => ({ map: `/textures/${id}/diff.jpg`, normalMap: `/textures/${id}/nor.jpg`, roughnessMap: `/textures/${id}/rough.jpg` });
export const VILLA_TEXTURES = {
  marble: tex('marble_01'),
  oak: tex('oak_veneer_01'),
  walnut: tex('american_walnut_veneer'),
  plaster: tex('beige_wall_001'),
  pavers: tex('concrete_tiles_02'),
  linen: tex('rough_linen'),
  velvet: tex('velour_velvet'),
  rug: tex('carpet016'),
};

/** Furniture and boutique pieces (prepared by scripts/prepare-polyhaven-models.mjs and scripts/prepare-boutique.mjs). */
export const VILLA_MODELS = {
  loungeChair: '/models/villa/lounge_chair.glb',
  ottoman: '/models/villa/ottoman.glb',
  coffeeTableRound: '/models/villa/coffee_table_round.glb',
  coffeeTable: '/models/villa/coffee_table.glb',
  pendant: '/models/villa/pendant_lamp.glb',
  mediaCabinet: '/models/villa/media_cabinet.glb',
  monstera: '/models/villa/plant_monstera.glb',
  succulent: '/models/villa/plant_succulent.glb',
  vase: '/models/villa/vase_white.glb',
  handbag: '/models/villa/handbag.glb',
  sneaker: '/models/villa/sneaker.glb',
  // lighter versions for the shelves
  handbagLod: '/models/villa/handbag_lod.glb',
  sneakerLod: '/models/villa/sneaker_lod.glb',
};
for (const url of Object.values(VILLA_MODELS)) useGLTF.preload(url, DRACO_PATH);
useTexture.preload(['/textures/rocky_terrain_02/diff.jpg', '/textures/rocky_terrain_02/nor.jpg']);

type Fit = { height?: number; width?: number; length?: number };

/** Top of the lounge rug (see build.ts): furniture on it stands here. */
const RUG_TOP = 0.022;

/**
 * A prepared model, scaled to a real-world size (height, or the larger horizontal
 * side) and standing on y = 0 at its footprint centre. `tint` multiplies the
 * material colours (e.g. a black or burgundy version of the handbag).
 */
function Prop({ url, fit, position, yaw = 0, mirror = false, tint }: { url: string; fit: Fit; position: [number, number, number]; yaw?: number; mirror?: boolean; tint?: string }) {
  const gltf = useGLTF(url, DRACO_PATH);
  const obj = useMemo(() => {
    const root = gltf.scene.clone(true);
    const owned: THREE.Material[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
      if (tint) {
        const mat = (m.material as THREE.MeshStandardMaterial).clone();
        mat.color.multiply(new THREE.Color(tint));
        m.material = mat;
        owned.push(mat);
      }
    });
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root, true);
    const size = box.getSize(new THREE.Vector3());
    const s = fit.height ? fit.height / size.y : fit.width ? fit.width / Math.max(size.x, size.z) : fit.length! / Math.max(size.x, size.z);
    const c = box.getCenter(new THREE.Vector3());
    root.position.set(-c.x, -box.min.y, -c.z);
    const holder = new THREE.Group();
    holder.add(root);
    holder.scale.set(mirror ? -s : s, s, s);
    holder.userData.owned = owned;
    return holder;
  }, [gltf, fit.height, fit.width, fit.length, mirror, tint]);
  useEffect(() => () => (obj.userData.owned as THREE.Material[]).forEach((m) => m.dispose()), [obj]);
  return <primitive object={obj} position={position} rotation-y={yaw} />;
}

/** Wraps a Prop so a missing model never takes the villa down. */
function P(props: Parameters<typeof Prop>[0]) {
  return (
    <AssetErrorBoundary fallback={null}>
      <Suspense fallback={null}>
        <Prop {...props} />
      </Suspense>
    </AssetErrorBoundary>
  );
}

/** Pendant: the glass globe on a cord from the ceiling. */
function Pendant({ x, z, drop }: { x: number; z: number; drop: number }) {
  return (
    <group>
      <mesh position={[x, HALL.height - drop / 2, z]}>
        <cylinderGeometry args={[0.004, 0.004, drop, 4]} />
        <meshStandardMaterial color="#1a1a1a" />
      </mesh>
      <P url={VILLA_MODELS.pendant} fit={{ width: 0.36 }} position={[x, HALL.height - drop - 0.36, z]} />
    </group>
  );
}

/** Pool tiles: small glossy mosaic in sea-glass tones (canvas). */
function poolTileTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const r = rng(91);
  const n = 16;
  const t = S / n;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const l = 62 + r() * 14;
      g.fillStyle = `hsl(${178 + r() * 16}, ${32 + r() * 18}%, ${l}%)`;
      g.fillRect(x * t + 1, y * t + 1, t - 2, t - 2);
    }
  g.globalCompositeOperation = 'destination-over';
  g.fillStyle = '#e8efec';
  g.fillRect(0, 0, S, S);
  const tx = new THREE.CanvasTexture(c);
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
  tx.colorSpace = THREE.SRGBColorSpace;
  return tx;
}

/**
 * A featured boutique piece on the island: click it (or walk up and press E /
 * DETAILS) to open its details panel; the pointer turns into a hand over it.
 */
function Product({ id, children, buttonY }: { id: string; children: React.ReactNode; buttonY: number }) {
  const piece = getArtPiece(id);
  const focused = useShowroomStore((s) => s.nearbyArtId === id && s.mode === 'explore' && s.artPanelId !== id);
  if (!piece) return null;
  return (
    <group
      onClick={(e) => {
        e.stopPropagation();
        useShowroomStore.getState().openArt(id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = '';
      }}
    >
      {children}
      {focused && (
        <group position={[piece.position[0], 0, piece.position[1]]}>
          <DetailsButton piece={piece} y={buttonY} />
        </group>
      )}
    </group>
  );
}

/** Items on the boutique shelves: bags (several leathers) and pairs of sneakers. */
function ShelfItems({ spots }: { spots: ShelfSpot[] }) {
  const BAG_TINTS = [undefined, '#3a3432', '#7a3b3b', undefined, '#4a4038', '#9a7a62'];
  return (
    <>
      {spots.map((s, i) =>
        s.kind === 'bag' ? (
          <group key={i}>
            {[-0.24, 0.24].map((o, k) => {
              const along = new THREE.Vector3(Math.cos(s.yaw), 0, -Math.sin(s.yaw)).multiplyScalar(o);
              return <P key={k} url={VILLA_MODELS.handbagLod} fit={{ height: 0.27 }} position={[s.pos.x + along.x, s.pos.y, s.pos.z + along.z]} yaw={s.yaw + (k ? 0.35 : -0.35)} tint={BAG_TINTS[(i * 2 + k) % BAG_TINTS.length]} />;
            })}
          </group>
        ) : (
          <group key={i}>
            {[-1, 1].map((m) => {
              const along = new THREE.Vector3(Math.cos(s.yaw), 0, -Math.sin(s.yaw)).multiplyScalar(m * 0.1);
              return <P key={m} url={VILLA_MODELS.sneakerLod} fit={{ length: 0.29 }} position={[s.pos.x + along.x, s.pos.y, s.pos.z + along.z]} yaw={s.yaw + Math.PI / 2} mirror={m < 0} />;
            })}
          </group>
        ),
      )}
    </>
  );
}

/**
 * The villa on the cliff: house, boutique, lounge, terrace with the infinity
 * pool, the sea far below. The car, its lighting and the camera come from the
 * shared showroom systems; art and visitors are placed by the villa venue config.
 */
export function Villa() {
  const marbleT = useTexture(VILLA_TEXTURES.marble);
  const oakT = useTexture(VILLA_TEXTURES.oak);
  const walnutT = useTexture(VILLA_TEXTURES.walnut);
  const plasterT = useTexture(VILLA_TEXTURES.plaster);
  const paversT = useTexture(VILLA_TEXTURES.pavers);
  const linenT = useTexture(VILLA_TEXTURES.linen);
  const velvetT = useTexture(VILLA_TEXTURES.velvet);
  const rugT = useTexture(VILLA_TEXTURES.rug);

  const res = useMemo(() => {
    const { geos, spots } = buildVilla();
    /** tiled copies of a texture set (metres per repeat) */
    const tiled = (set: Record<string, THREE.Texture>, metres: number) => {
      const o: Record<string, THREE.Texture> = {};
      for (const [k, t] of Object.entries(set)) {
        const c = t.clone();
        c.wrapS = c.wrapT = THREE.RepeatWrapping;
        c.repeat.set(1 / metres, 1 / metres);
        c.anisotropy = 8;
        c.colorSpace = k === 'map' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        c.needsUpdate = true;
        o[k] = c;
      }
      return o;
    };
    const poolTile = poolTileTexture();
    poolTile.repeat.set(1, 1);
    const marbleFloor = tiled(marbleT, 2.6);
    const terraceS = tiled(paversT, 2.6);
    const [oakS, walnutS, plasterS] = [tiled(oakT, 1.6), tiled(walnutT, 1.4), tiled(plasterT, 3)];
    // fabrics: the scans give relief and roughness; the colours are ours
    const [linenS, velvetS, rugS] = [tiled(linenT, 1), tiled(velvetT, 1), tiled(rugT, 1)];
    const textures = [marbleFloor, terraceS, oakS, walnutS, plasterS, linenS, velvetS, rugS].flatMap((x) => Object.values(x));
    textures.push(poolTile);
    const mats: Record<VillaKey, THREE.Material> = {
      marble: new THREE.MeshStandardMaterial({ ...marbleFloor, color: '#e6dccd', roughness: 0.34, envMapIntensity: 0.8 }),
      // light limestone-like pavers, a touch warm
      terrace: new THREE.MeshStandardMaterial({ ...terraceS, color: new THREE.Color('#f4ede2').multiplyScalar(2.3), roughness: 0.92 }),
      // smooth warm-white render: the plaster scan gives only its relief (normal + roughness), not its beige colour
      plaster: new THREE.MeshStandardMaterial({ normalMap: plasterS.normalMap, roughnessMap: plasterS.roughnessMap, color: '#e4d9ca', roughness: 0.95, envMapIntensity: 0.7 }),
      oak: new THREE.MeshStandardMaterial({ ...oakS, roughness: 0.7, side: THREE.DoubleSide }),
      walnut: new THREE.MeshStandardMaterial({ ...walnutS, color: '#8a6a52', roughness: 0.55 }),
      metal: new THREE.MeshStandardMaterial({ color: '#2a2622', metalness: 0.65, roughness: 0.38 }),
      gold: new THREE.MeshStandardMaterial({ color: '#c9a050', metalness: 1, roughness: 0.24 }),
      // glazing adds only its reflection (Fresnel) over what's behind it
      glass: new THREE.MeshStandardMaterial({ color: '#000000', metalness: 0, roughness: 0.03, envMapIntensity: 4, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      // warm 2700 K strips, soft (a gentle glow, not a glare)
      led: new THREE.MeshStandardMaterial({ color: '#ffd7a8', emissive: '#ffb56e', emissiveIntensity: 1.25, toneMapped: false, side: THREE.DoubleSide }),
      warmGlow: new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#ffcf96', emissiveIntensity: 1.6, side: THREE.DoubleSide }),
      fabric: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }),
      rug: new THREE.MeshStandardMaterial({ ...rugS, color: '#f1e9dc', roughness: 1, normalScale: new THREE.Vector2(1.3, 1.3) }),
      rugEdge: new THREE.MeshStandardMaterial({ color: '#8a7764', roughness: 0.9 }),
      sofa: new THREE.MeshStandardMaterial({ normalMap: linenS.normalMap, roughnessMap: linenS.roughnessMap, color: '#e9e1d4', roughness: 1, normalScale: new THREE.Vector2(1.4, 1.4) }),
      pillowLinen: new THREE.MeshStandardMaterial({ normalMap: linenS.normalMap, roughnessMap: linenS.roughnessMap, vertexColors: true, roughness: 1, normalScale: new THREE.Vector2(1.6, 1.6) }),
      // velvet: soft sheen at grazing angles
      pillowVelvet: new THREE.MeshPhysicalMaterial({ normalMap: velvetS.normalMap, vertexColors: true, roughness: 0.85, sheen: 1, sheenRoughness: 0.35, sheenColor: new THREE.Color('#ffffff'), normalScale: new THREE.Vector2(0.8, 0.8) }),
      poolTile: new THREE.MeshStandardMaterial({ map: poolTile, roughness: 0.25, side: THREE.DoubleSide }),
    };
    // the pool tiles want UVs in metres (planes come with 0…1)
    for (const k of ['poolTile'] as const) {
      const g = geos.get(k);
      if (!g) continue;
      const pos = g.attributes.position as THREE.BufferAttribute;
      const nor = g.attributes.normal as THREE.BufferAttribute;
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const ny = Math.abs(nor.getY(i)), nx = Math.abs(nor.getX(i));
        uv.setXY(i, (ny > 0.5 ? pos.getX(i) : nx > 0.5 ? pos.getZ(i) : pos.getX(i)) / 1.2, (ny > 0.5 ? pos.getZ(i) : pos.getY(i)) / 1.2);
      }
    }
    // the sea: a wide shallow bowl whose rim rises to the horizon line (eye height), so the
    // water meets the sky instead of ending below it; the haze hides the rim
    const seaGeo = new THREE.RingGeometry(1, 880, 96, 48).rotateX(-Math.PI / 2);
    {
      const pos = seaGeo.attributes.position as THREE.BufferAttribute;
      const uv = seaGeo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        const rr = Math.hypot(x, z) / 880;
        pos.setY(i, -38 + 39.7 * Math.pow(rr, 5));
        uv.setXY(i, x / 12, z / 12);
      }
      seaGeo.computeVertexNormals();
    }
    return { geos, spots, mats, seaGeo, textures };
  }, [marbleT, oakT, walnutT, plasterT, paversT, linenT, velvetT, rugT]);

  useEffect(
    () => () => {
      res.geos.forEach((g) => g.dispose());
      Object.values(res.mats).forEach((m) => m.dispose());
      res.seaGeo.dispose();
      res.textures.forEach((t) => t.dispose());
    },
    [res],
  );
  // procedural water (see ./water.ts): a calm pool and the open sea with a long swell;
  // fewer summed waves on the lower quality tiers
  const tier = useShowroomStore(selectTier);
  const waves = tier === 'high' ? 10 : tier === 'balanced' ? 8 : 5;
  const wat = useMemo(() => {
    const waterTime = { value: 0 };
    const water = waterMaterial(
      { color: '#5fb3b4', roughness: 0.04, minWave: 0.25, maxWave: 3.2, slope: 0.16, wind: 0.3, spread: 1.4, fade: 40, opacity: 0.74, scatter: '#0b2a2c', seed: 3, waves },
      waterTime,
    );
    const sea = waterMaterial(
      { color: '#0a2430', roughness: 0.09, minWave: 0.7, maxWave: 45, slope: 0.34, wind: Math.PI + 0.25, spread: 0.9, fade: 320, scatter: '#04161c', seed: 11, waves },
      waterTime,
    );
    return { water, sea, waterTime };
  }, [waves]);
  useEffect(
    () => () => {
      wat.water.dispose();
      wat.sea.dispose();
    },
    [wat],
  );
  useFrame(({ clock }) => {
    wat.waterTime.value = clock.elapsedTime;
  });

  const { geos, mats } = res;
  const [ix, iz] = BOUTIQUE.island.position;
  const [ctx, ctz] = LOUNGE.coffeeTable;
  const [chx, chz] = LOUNGE.chair;
  const chairYaw = Math.atan2(ctx - chx, ctz - chz);
  return (
    <group name="villa">
      {[...geos].map(([key, g]) => (
        <mesh
          key={key}
          geometry={g}
          material={mats[key]}
          castShadow={key !== 'glass' && key !== 'led' && key !== 'rug' && key !== 'poolTile'}
          receiveShadow={key !== 'glass' && key !== 'led'}
          renderOrder={key === 'glass' ? 2 : 0}
        />
      ))}
      {/* pool water and the sea far below */}
      <mesh material={wat.water} position={[(POOL.minX + POOL.maxX) / 2, -0.07, (POOL.minZ + POOL.maxZ) / 2]} rotation-x={-Math.PI / 2} receiveShadow renderOrder={1}>
        <planeGeometry args={[POOL.maxX - POOL.minX, POOL.maxZ - POOL.minZ]} />
      </mesh>
      <mesh material={wat.sea} geometry={res.seaGeo} />

      {/* lounge */}
      {/* standing on the rug (its top is 2 cm above the floor) */}
      <P url={VILLA_MODELS.coffeeTableRound} fit={{ height: 0.42 }} position={[ctx, RUG_TOP, ctz]} />
      <P url={VILLA_MODELS.vase} fit={{ height: 0.42 }} position={[ctx + 0.15, RUG_TOP + 0.42, ctz - 0.05]} />
      <P url={VILLA_MODELS.loungeChair} fit={{ height: 1.02 }} position={[chx, 0.012, chz]} yaw={chairYaw} />
      <P url={VILLA_MODELS.ottoman} fit={{ height: 0.42 }} position={[chx + Math.sin(chairYaw) * 0.95, RUG_TOP, chz + Math.cos(chairYaw) * 0.95]} yaw={chairYaw} />
      <P url={VILLA_MODELS.mediaCabinet} fit={{ length: 2.4 }} position={[HALL.maxX - 0.3, 0, -4.6]} yaw={-Math.PI / 2} />
      <P url={VILLA_MODELS.succulent} fit={{ height: 0.32 }} position={[HALL.maxX - 0.32, 0.62, -3.9]} />
      {[
        [ctx - 0.7, ctz + 0.1, 1.9],
        [ctx, ctz - 0.35, 2.3],
        [ctx + 0.7, ctz + 0.2, 2.0],
      ].map(([x, z, d], i) => (
        <Pendant key={i} x={x} z={z} drop={d} />
      ))}
      {/* plants */}
      <P url={VILLA_MODELS.monstera} fit={{ height: 1.55 }} position={[HALL.maxX - 0.7, 0, HALL.minZ + 0.75]} />
      <P url={VILLA_MODELS.monstera} fit={{ height: 1.45 }} position={[6.6, 0, HALL.minZ + 0.75]} yaw={1.4} />
      <P url={VILLA_MODELS.monstera} fit={{ height: 1.5 }} position={[HALL.minX + 0.8, 0, HALL.maxZ - 0.9]} yaw={2.2} />
      <P url={VILLA_MODELS.monstera} fit={{ height: 1.4 }} position={[HALL.maxX - 0.8, 0, HALL.maxZ - 0.9]} yaw={0.6} />

      {/* boutique: island display and an ottoman */}
      <Product id="handbag" buttonY={BOUTIQUE.island.height + 0.62}>
        <P url={VILLA_MODELS.handbag} fit={{ height: 0.3 }} position={[ix - 0.25, BOUTIQUE.island.height, iz + 0.1]} yaw={0.5} />
      </Product>
      <Product id="sneakers" buttonY={BOUTIQUE.island.height + 0.42}>
        <P url={VILLA_MODELS.sneaker} fit={{ length: 0.29 }} position={[ix + 0.38, BOUTIQUE.island.height, iz - 0.2]} yaw={2.2} />
        <P url={VILLA_MODELS.sneaker} fit={{ length: 0.29 }} position={[ix + 0.52, BOUTIQUE.island.height, iz + 0.05]} yaw={2.0} mirror />
      </Product>
      <P url={VILLA_MODELS.vase} fit={{ height: 0.36 }} position={[ix - 0.1, BOUTIQUE.island.height, iz - 0.55]} />
      <P url={VILLA_MODELS.ottoman} fit={{ height: 0.42 }} position={[-12.6, 0.012, -4.4]} yaw={0.4} />
      <ShelfItems spots={res.spots} />

      {/* terrace: a table by the conversation corner, succulents by the pool */}
      <P url={VILLA_MODELS.coffeeTable} fit={{ length: 1.3 }} position={[-17.6, 0, 9.4]} yaw={0.3} />
      <P url={VILLA_MODELS.succulent} fit={{ height: 0.34 }} position={[-17.6, 0.4, 9.4]} />
      <P url={VILLA_MODELS.succulent} fit={{ height: 0.4 }} position={[POOL.minX - 0.5, 0, POOL.minZ - 0.6]} />
      <P url={VILLA_MODELS.succulent} fit={{ height: 0.4 }} position={[POOL.maxX + 0.5, 0, POOL.minZ - 0.6]} />

      {/* warm interior light: over the car, the boutique island and the lounge */}
      <pointLight position={[0, 4.4, -6]} color="#ffc68c" intensity={22} distance={15} decay={2} />
      <pointLight position={[ix, 3.6, iz]} color="#ffc283" intensity={13} distance={10} decay={2} />
      {/* every light costs in every lit shader: the lowest tier keeps only the two key ones */}
      {tier !== 'performance' && (
        <>
          <pointLight position={[ctx, 3.0, ctz]} color="#ffbf7e" intensity={11} distance={9} decay={2} />
          <pointLight position={[0, 3.6, -11.8]} color="#ffc995" intensity={10} distance={9} decay={2} />
        </>
      )}

      {/* the coast around the bay: hills, headlands, trees and hill villages */}
      <Coast />
      <Trees trees={VILLA_TREES} />
      <Gallery />
      <Npcs />
    </group>
  );
}
