'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useTexture } from '@react-three/drei';
import { buildFacades, generateBuildings, type BuildingSpec, type FacadeMaterialKey } from './facade';
import { awningTexture, doorTextures, geraniumTexture, shopfrontTexture, shutterTexture } from './textures';

export const ROOF_TEXTURES = {
  map: '/textures/clay_roof_tiles_02/diff.jpg',
  normalMap: '/textures/clay_roof_tiles_02/nor.jpg',
  roughnessMap: '/textures/clay_roof_tiles_02/rough.jpg',
};
export const PLASTER_TEXTURES = {
  map: '/textures/plastered_wall_03/diff.jpg',
  normalMap: '/textures/plastered_wall_03/nor.jpg',
  roughnessMap: '/textures/plastered_wall_03/rough.jpg',
};
export const PLANK_TEXTURES = {
  map: '/textures/roof_planks/diff.jpg',
  normalMap: '/textures/roof_planks/nor.jpg',
  roughnessMap: '/textures/roof_planks/rough.jpg',
};
/** metres covered by one repeat of the plaster texture */
const PLASTER_TILE = 2.6;

/**
 * Darkens plaster toward the paving (splash / damp) and adds faint large-scale
 * mottling, in world space so it's continuous across merged buildings.
 */
function addWeathering(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWeatherPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWeatherPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWeatherPos;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float damp = mix(0.68, 1.0, smoothstep(0.0, 1.4, vWeatherPos.y));
        float blotch = 0.93 + 0.07 * sin(vWeatherPos.x * 0.37 + sin(vWeatherPos.y * 0.21) * 2.0) * sin(vWeatherPos.z * 0.29 + vWeatherPos.y * 0.13);
        diffuseColor.rgb *= damp * blotch;`,
      );
  };
  m.customProgramCacheKey = () => 'piazza-weathering';
}

/** Town houses: the square's own ring by default, or any other set (e.g. the village on the test road). */
export function Buildings({ specs: given }: { specs?: BuildingSpec[] } = {}) {
  const specs = useMemo(() => given ?? generateBuildings(), [given]);
  const geos = useMemo(() => buildFacades(specs), [specs]);
  useEffect(() => () => geos.forEach((g) => g.dispose()), [geos]);
  const roofTex = useTexture(ROOF_TEXTURES);
  const plasterTex = useTexture(PLASTER_TEXTURES);
  const plankTex = useTexture(PLANK_TEXTURES);

  const mats = useMemo(() => {
    for (const t of [...Object.values(roofTex), ...Object.values(plasterTex), ...Object.values(plankTex)]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
    }
    for (const t of Object.values(plasterTex)) t.repeat.set(1 / PLASTER_TILE, 1 / PLASTER_TILE);
    roofTex.map.colorSpace = THREE.SRGBColorSpace;
    plasterTex.map.colorSpace = THREE.SRGBColorSpace;
    plankTex.map.colorSpace = THREE.SRGBColorSpace;
    const plaster = new THREE.MeshStandardMaterial({ ...plasterTex, vertexColors: true, roughness: 1, normalScale: new THREE.Vector2(1.3, 1.3) });
    addWeathering(plaster);
    const door = doorTextures();
    const textures = { shutter: shutterTexture(), shop: shopfrontTexture(), door: door.map, doorNormal: door.normalMap, awning: awningTexture(), flowers: geraniumTexture() };
    const m: Record<FacadeMaterialKey, THREE.Material> = {
      plaster,
      stone: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, color: '#ffffff' }),
      frame: new THREE.MeshStandardMaterial({ color: '#e7e0d0', roughness: 0.6 }),
      glass: new THREE.MeshStandardMaterial({ color: '#20252b', vertexColors: true, roughness: 0.06, metalness: 0.4, envMapIntensity: 1.6 }),
      shutter: new THREE.MeshStandardMaterial({ map: textures.shutter, vertexColors: true, roughness: 0.75 }),
      shop: new THREE.MeshStandardMaterial({ map: textures.shop, roughness: 0.35, emissive: '#ffffff', emissiveMap: textures.shop, emissiveIntensity: 0.35 }),
      // varnished panelled doors (relief from the normal map; paint tint per door)
      door: new THREE.MeshStandardMaterial({ map: textures.door, normalMap: textures.doorNormal, normalScale: new THREE.Vector2(1.2, 1.2), vertexColors: true, roughness: 0.5 }),
      doorFrame: new THREE.MeshStandardMaterial({ color: '#3e281a', roughness: 0.55 }),
      brass: new THREE.MeshStandardMaterial({ color: '#c9a25a', metalness: 1, roughness: 0.28 }),
      // weathered copper rainwater goods (gutters, downpipes)
      copper: new THREE.MeshStandardMaterial({ color: '#a8673f', metalness: 1, roughness: 0.42, side: THREE.DoubleSide }),
      // shop rooms: warm, softly lit surfaces
      interior: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, emissive: '#5a3a1e', emissiveIntensity: 0.45 }),
      // shop glass: adds only its reflection (Fresnel: faint head-on, strong at grazing angles) over what is behind
      shopGlass: new THREE.MeshStandardMaterial({ color: '#000000', metalness: 0, roughness: 0.03, envMapIntensity: 5, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
      wood: new THREE.MeshStandardMaterial({ ...plankTex, color: '#b08a6a', roughness: 1, side: THREE.DoubleSide }),
      metal: new THREE.MeshStandardMaterial({ color: '#232323', roughness: 0.55, metalness: 0.7 }),
      lamp: new THREE.MeshStandardMaterial({ color: '#ffd59a', emissive: '#ffb860', emissiveIntensity: 3, toneMapped: false }),
      flowers: new THREE.MeshStandardMaterial({ map: textures.flowers, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 }),
      awning: new THREE.MeshStandardMaterial({ map: textures.awning, roughness: 0.9, side: THREE.DoubleSide }),
      roof: new THREE.MeshStandardMaterial({ ...roofTex, roughness: 1, side: THREE.DoubleSide }),
    };
    return { m, textures };
  }, [roofTex, plasterTex, plankTex]);
  useEffect(
    () => () => {
      Object.values(mats.m).forEach((x) => x.dispose());
      Object.values(mats.textures).forEach((t) => t.dispose());
    },
    [mats],
  );

  return (
    <group name="buildings">
      {[...geos].map(([key, g]) => (
        <mesh
          key={key}
          geometry={g}
          material={mats.m[key]}
          // small details don't need to cast into the static shadow map
          castShadow={key === 'plaster' || key === 'stone' || key === 'roof' || key === 'shutter' || key === 'awning' || key === 'wood' || key === 'copper'}
          receiveShadow
        />
      ))}
    </group>
  );
}
