'use client';
import { useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useShowroomStore } from '@/store/useShowroomStore';

/**
 * The square is static, so the sun's shadow map is re-rendered only when
 * something changes (scene ready, a vehicle loaded, a door or wheel moved)
 * instead of every frame. Moving parts call `requestShadowUpdate()`.
 */
let shadowDirtyFrames = 0;
export function requestShadowUpdate(frames = 3) {
  shadowDirtyFrames = Math.max(shadowDirtyFrames, frames);
}

export function ShadowBaker() {
  const gl = useThree((s) => s.gl);
  const vehicleStatus = useShowroomStore((s) => s.vehicleStatus);
  const sceneReady = useShowroomStore((s) => s.sceneReady);
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl]);
  useEffect(() => {
    requestShadowUpdate(4);
  }, [vehicleStatus, sceneReady]);
  useFrame(() => {
    if (shadowDirtyFrames > 0) {
      gl.shadowMap.needsUpdate = true;
      shadowDirtyFrames--;
    }
  });
  return null;
}
