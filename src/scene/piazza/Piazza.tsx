'use client';
import { useTexture } from '@react-three/drei';
import { Buildings, PLANK_TEXTURES, PLASTER_TEXTURES, ROOF_TEXTURES } from './Buildings';
import { Fountain, FountainEar } from './Fountain';
import { BARK_TEXTURES, SOIL_TEXTURES, Trees } from './Trees';
import { Church } from './Church';
import { Barriers, Bunting, Cafes, Flags, Ground, PAVING_TEXTURES } from './Event';
import { Stage } from './Stage';
import { Gallery } from './Gallery';
import { Npcs } from './Npcs';

useTexture.preload(Object.values(PAVING_TEXTURES));
useTexture.preload(Object.values(ROOF_TEXTURES));
useTexture.preload(Object.values(PLASTER_TEXTURES));
useTexture.preload(Object.values(PLANK_TEXTURES));
useTexture.preload(Object.values(BARK_TEXTURES));
useTexture.preload(Object.values(SOIL_TEXTURES));

/**
 * The open-air showroom: an Italian town square at sunset with the event
 * dressing (barriers, stage, press walls, bunting). Cars are added separately.
 */
export function Piazza() {
  return (
    <group name="piazza">
      <Ground />
      <Buildings />
      <Church />
      <Fountain />
      <FountainEar />
      <Trees />
      <Gallery />
      <Npcs />
      <Stage />
      <Barriers />
      <Bunting />
      <Flags />
      <Cafes />
    </group>
  );
}
