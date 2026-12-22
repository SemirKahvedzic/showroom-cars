/**
 * How near the visitor is to the scene's sound sources, written every frame by
 * the scene (e.g. <FountainEar />) and read by the background sound
 * (src/ui/useAmbientWind.ts). Plain module state: no re-renders.
 */
export const audioProximity = {
  /** 0 = out of earshot … 1 = at the pool's edge */
  fountain: 0,
  /** where the fountain is: -1 left … 1 right of the visitor */
  fountainPan: 0,
};
