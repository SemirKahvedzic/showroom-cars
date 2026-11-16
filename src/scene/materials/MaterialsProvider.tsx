'use client';
import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import * as THREE from 'three';
import { useTexture } from '@react-three/drei';
import { AssetErrorBoundary } from '../utils/ErrorBoundary';
import { useShowroomStore } from '@/store/useShowroomStore';
import { createBlackMarbleTexture, createCeilingPanelTexture, createCeramicTileTextures } from './proceduralTextures';
import { applyBoxProjection, getProbeTarget } from '../lighting/reflectionProbe';

export interface GlassLook {
  reflection: string;
  opacity: number;
}
const DEFAULT_GLASS: GlassLook = { reflection: '#3a3c40', opacity: 0.1 };

/** Poly Haven texture sets (see public/assets/ASSET_MANIFEST.md). */
const TEXTURE_SETS = {
  wood: 'smoked_walnut_veneer',
  leather: 'brown_leather',
  rug: 'poly_wool_herringbone',
  stone: 'brushed_concrete',
} as const;
type SetName = keyof typeof TEXTURE_SETS;
type PbrSet = { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture };
type LoadedTextures = Record<SetName, PbrSet>;

export interface ShowroomMaterials {
  /** Procedural large-format polished ceramic tiles (warm). */
  ceramic: { map: THREE.Texture; roughnessMap: THREE.Texture };
  /** Additive, box-projected interior reflection layer for all glazing. */
  glassReflection: THREE.MeshStandardMaterial;
  marble: THREE.MeshPhysicalMaterial;
  wallStone: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  leather: THREE.MeshStandardMaterial;
  rug: THREE.MeshStandardMaterial;
  mat: THREE.MeshStandardMaterial;
  planter: THREE.MeshStandardMaterial;
  paving: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
  metalBlack: THREE.MeshStandardMaterial;
  metalDark: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  glassInterior: THREE.MeshPhysicalMaterial;
  platformTop: THREE.MeshPhysicalMaterial;
  platformSide: THREE.MeshStandardMaterial;
  led: THREE.MeshBasicMaterial;
  ledSoft: THREE.MeshBasicMaterial;
  lampBulb: THREE.MeshBasicMaterial;
  /** Lamps outside the glass (bollards, canopy) — dimmed with the exterior. */
  exteriorLamp: THREE.MeshBasicMaterial;
  /** Trunks of the exterior trees (interior olive trees keep `trunk`). */
  exteriorTrunk: THREE.MeshStandardMaterial;
  foliage: THREE.MeshStandardMaterial;
  trunk: THREE.MeshStandardMaterial;
  soil: THREE.MeshStandardMaterial;
  fabricGray: THREE.MeshStandardMaterial;
  plasticWhite: THREE.MeshStandardMaterial;
  screen: THREE.MeshStandardMaterial;
  blossom: THREE.MeshStandardMaterial;
  book: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial;
  hedge: THREE.MeshStandardMaterial;
  treeCrown: THREE.MeshStandardMaterial;
}

const MaterialsContext = createContext<ShowroomMaterials | null>(null);

export function useMaterials(): ShowroomMaterials {
  const m = useContext(MaterialsContext);
  if (!m) throw new Error('useMaterials must be used inside <MaterialsProvider>');
  return m;
}

/** Clone a PBR set with its own tiling (textures share the image source, so this is cheap). */
function tiled(set: PbrSet | undefined, tileMeters: number): Partial<PbrSet> {
  if (!set) return {};
  const out: Partial<PbrSet> = {};
  for (const key of ['map', 'normalMap', 'roughnessMap'] as const) {
    const t = set[key].clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / tileMeters, 1 / tileMeters);
    t.needsUpdate = true;
    out[key] = t;
  }
  return out;
}

export function buildMaterials(
  tex: LoadedTextures | null,
  ledColor: string,
  ledIntensity: number,
  glassLook: GlassLook = DEFAULT_GLASS,
): ShowroomMaterials {
  const marbleTex = createBlackMarbleTexture(1024);
  marbleTex.repeat.set(1 / 3.2, 1 / 3.2);
  const ceilingTex = createCeilingPanelTexture();
  ceilingTex.repeat.set(1 / 1.5, 1 / 1.5);

  const led = new THREE.Color(ledColor).multiplyScalar(ledIntensity);
  const ledSoft = new THREE.Color(ledColor).multiplyScalar(ledIntensity * 0.45);

  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);

  return {
    ceramic: createCeramicTileTextures(),
    glassReflection: applyBoxProjection(
      new THREE.MeshStandardMaterial({
        name: 'glass-reflection',
        color: glassLook.reflection,
        metalness: 1,
        roughness: 0.04,
        envMap: getProbeTarget().texture,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    ),
    marble: new THREE.MeshPhysicalMaterial({
      map: marbleTex,
      roughness: 0.22,
      metalness: 0,
      clearcoat: 0.6,
      clearcoatRoughness: 0.12,
      envMapIntensity: 0.9,
    }),
    wallStone: std({ color: '#3a3836', roughness: 0.85, envMapIntensity: 0.4, ...tiled(tex?.stone, 2.5) }),
    wood: std({ color: '#b07a52', roughness: 0.55, envMapIntensity: 0.6, ...tiled(tex?.wood, 1.2) }),
    leather: std({ color: '#7a4a33', roughness: 0.48, envMapIntensity: 0.7, ...tiled(tex?.leather, 0.9) }),
    rug: std({ color: '#7d7a76', roughness: 1, envMapIntensity: 0.3, ...tiled(tex?.rug, 0.8) }),
    mat: std({ color: '#2a2a2b', roughness: 0.95, envMapIntensity: 0.2, ...tiled(tex?.rug, 0.25) }),
    planter: std({ color: '#3b3a39', roughness: 0.8, envMapIntensity: 0.5, ...tiled(tex?.stone, 0.6) }),
    paving: std({ color: '#6c6862', roughness: 0.9, envMapIntensity: 0.4, ...tiled(tex?.stone, 3) }),
    ceiling: std({ map: ceilingTex, color: '#8a8580', roughness: 0.85, metalness: 0.1, envMapIntensity: 0.25 }),
    metalBlack: std({ color: '#0d0d0e', roughness: 0.38, metalness: 0.75, envMapIntensity: 0.8 }),
    metalDark: std({ color: '#1d1c1b', roughness: 0.5, metalness: 0.6, envMapIntensity: 0.6 }),
    chrome: std({ color: '#d8d8da', roughness: 0.12, metalness: 1, envMapIntensity: 1.4 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#1c2226',
      roughness: 0.04,
      metalness: 0,
      transparent: true,
      opacity: glassLook.opacity,
      envMapIntensity: 0.4,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    glassInterior: new THREE.MeshPhysicalMaterial({
      color: '#6f7a80',
      roughness: 0.05,
      transparent: true,
      opacity: 0.12,
      envMapIntensity: 1,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    platformTop: new THREE.MeshPhysicalMaterial({
      color: '#141415',
      roughness: 0.55,
      metalness: 0.25,
      clearcoat: 0.2,
      clearcoatRoughness: 0.35,
      envMapIntensity: 0.6,
    }),
    platformSide: std({ color: '#121213', roughness: 0.35, metalness: 0.8, envMapIntensity: 0.9 }),
    led: new THREE.MeshBasicMaterial({ color: led, toneMapped: false }),
    ledSoft: new THREE.MeshBasicMaterial({ color: ledSoft, toneMapped: false }),
    lampBulb: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc27a').multiplyScalar(6), toneMapped: false }),
    exteriorLamp: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc27a').multiplyScalar(6), toneMapped: false }),
    exteriorTrunk: std({ color: '#4a3d30', roughness: 0.95 }),
    foliage: std({ color: '#5e6b45', roughness: 0.75, side: THREE.DoubleSide, envMapIntensity: 0.5 }),
    trunk: std({ color: '#4a3d30', roughness: 0.95 }),
    soil: std({ color: '#2a2420', roughness: 1 }),
    fabricGray: std({ color: '#8a8784', roughness: 0.95, envMapIntensity: 0.4, ...tiled(tex?.rug, 0.4) }),
    plasticWhite: std({ color: '#e8e8ea', roughness: 0.3, metalness: 0.2 }),
    screen: std({ color: '#050608', roughness: 0.1, metalness: 0.2, emissive: '#1a2a3a', emissiveIntensity: 0.6 }),
    blossom: std({ color: '#f4efe6', roughness: 0.8, envMapIntensity: 0.5 }),
    book: std({ color: '#d9d4cc', roughness: 0.7 }),
    grass: std({ color: '#3a4426', roughness: 1, envMapIntensity: 0.4 }),
    hedge: std({ color: '#2e3a22', roughness: 0.95, envMapIntensity: 0.4 }),
    treeCrown: std({ color: '#3c4a2c', roughness: 1, envMapIntensity: 1.2 }),
  };
}

function useDisposeOnUnmount(m: ShowroomMaterials) {
  useEffect(
    () => () => {
      Object.values(m).forEach((v) => {
        if (v instanceof THREE.Material) v.dispose();
      });
    },
    [m],
  );
}

const ledFromStore = () => ({ color: '#ffc98a', intensity: 5 });

/** Texture URL map (also used to preload in parallel with the HDR and models). */
export const TEXTURE_URLS: Record<string, string> = (() => {
  const u: Record<string, string> = {};
  for (const [name, id] of Object.entries(TEXTURE_SETS)) {
    u[`${name}.map`] = `/textures/${id}/diff.jpg`;
    u[`${name}.normalMap`] = `/textures/${id}/nor.jpg`;
    u[`${name}.roughnessMap`] = `/textures/${id}/rough.jpg`;
  }
  return u;
})();

function TexturedProvider({ children, led, glass }: { children: ReactNode; led: { color: string; intensity: number }; glass?: GlassLook }) {
  const loaded = useTexture(TEXTURE_URLS);
  const materials = useMemo(() => {
    const sets = {} as LoadedTextures;
    for (const name of Object.keys(TEXTURE_SETS) as SetName[]) {
      const map = loaded[`${name}.map`];
      map.colorSpace = THREE.SRGBColorSpace;
      const set = { map, normalMap: loaded[`${name}.normalMap`], roughnessMap: loaded[`${name}.roughnessMap`] };
      for (const t of Object.values(set)) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
      }
      sets[name] = set;
    }
    return buildMaterials(sets, led.color, led.intensity, glass);
  }, [loaded, led.color, led.intensity, glass]);
  useDisposeOnUnmount(materials);
  return <MaterialsContext.Provider value={materials}>{children}</MaterialsContext.Provider>;
}

function FlatProvider({ children, led, glass }: { children: ReactNode; led: { color: string; intensity: number }; glass?: GlassLook }) {
  const materials = useMemo(() => buildMaterials(null, led.color, led.intensity, glass), [led.color, led.intensity, glass]);
  useDisposeOnUnmount(materials);
  return <MaterialsContext.Provider value={materials}>{children}</MaterialsContext.Provider>;
}

/**
 * Provides the showroom material library. If any PBR texture fails to load the
 * scene still renders with untextured (flat) PBR materials.
 */
export function MaterialsProvider({
  children,
  led = ledFromStore(),
  glass,
}: {
  children: ReactNode;
  led?: { color: string; intensity: number };
  glass?: GlassLook;
}) {
  const report = useShowroomStore((s) => s.reportAssetError);
  return (
    <AssetErrorBoundary
      onError={() => report('PBR textures failed to load — using flat materials.')}
      fallback={<FlatProvider led={led} glass={glass}>{children}</FlatProvider>}
    >
      <TexturedProvider led={led} glass={glass}>{children}</TexturedProvider>
    </AssetErrorBoundary>
  );
}
