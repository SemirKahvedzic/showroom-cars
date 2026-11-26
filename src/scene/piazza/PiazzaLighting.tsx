'use client';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useEnvironment, useTexture } from '@react-three/drei';
import { solveSky, type LightingPreset } from '@/config/lighting';
import { useShowroomStore } from '@/store/useShowroomStore';
import { AssetErrorBoundary } from '../utils/ErrorBoundary';
import { ShadowBaker } from '../lighting/shadows';

/** Sun elevation used for lighting: a little higher than the panorama's horizon sun so the square is lit. */
const SUN_ELEVATION_DEG = 21;

/**
 * Open-air lighting: sunset HDRI for image-based light, the LDR panorama as sky,
 * a warm low sun (static shadow map covering the whole square) and a sky/ground
 * hemisphere fill. Once everything is mounted, a cube camera captures the real
 * square into the environment map, so car paint reflects the facades instead of
 * the HDRI's (unrelated) seafront.
 */
export function PiazzaLighting({
  preset,
  shadowMapSize,
  probe: probeAt,
  shadowHalf,
}: {
  preset: LightingPreset;
  shadowMapSize: number;
  /** where the reflection probe captures the scene for the car paint */
  probe: [number, number, number];
  /** half size of the sun's shadow frustum (m) */
  shadowHalf: number;
}) {
  const sky = useMemo(() => solveSky(preset), [preset]);
  const sunDir = useMemo(() => {
    const az = (preset.sky.sunAzimuthDeg * Math.PI) / 180;
    const el = (SUN_ELEVATION_DEG * Math.PI) / 180;
    return new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
  }, [preset.sky.sunAzimuthDeg]);
  const target = useMemo(() => new THREE.Object3D(), []);
  const half = shadowHalf;
  const report = useShowroomStore((s) => s.reportAssetError);

  return (
    <>
      <AssetErrorBoundary onError={() => report('Sky failed to load — using a plain sky.')} fallback={<SkyFallback />}>
        <Suspense fallback={null}>
          <Sky preset={preset} rotationY={sky.rotationY} probeAt={probeAt} />
        </Suspense>
      </AssetErrorBoundary>
      <primitive object={target} />
      <directionalLight
        // re-created when the quality tier changes the shadow resolution
        key={shadowMapSize}
        position={sunDir.clone().multiplyScalar(90)}
        target={target}
        color={preset.sun.color}
        intensity={preset.sun.intensity}
        castShadow
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
        shadow-camera-near={1}
        shadow-camera-far={200}
        shadow-camera-left={-half}
        shadow-camera-right={half}
        shadow-camera-top={half}
        shadow-camera-bottom={-half}
      />
      <hemisphereLight args={[preset.hemisphere.sky, preset.hemisphere.ground, preset.hemisphere.intensity]} />
      <ShadowBaker />
    </>
  );
}

function Sky({ preset, rotationY, probeAt }: { preset: LightingPreset; rotationY: number; probeAt: [number, number, number] }) {
  const hdr = useEnvironment({ files: preset.sky.hdri });
  const backdrop = useTexture(preset.sky.backdrop);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const setLightingReady = useShowroomStore((s) => s.setLightingReady);
  const sceneReady = useShowroomStore((s) => s.sceneReady);
  const vehiclesReady = useShowroomStore((s) => Object.values(s.vehicleStatus).length > 0);

  const probe = useMemo(() => {
    const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cam = new THREE.CubeCamera(0.5, 400, rt);
    cam.position.set(...probeAt);
    return { rt, cam };
  }, [probeAt]);
  useEffect(() => () => probe.rt.dispose(), [probe]);

  useEffect(() => {
    backdrop.mapping = THREE.EquirectangularReflectionMapping;
    backdrop.colorSpace = THREE.SRGBColorSpace;
    backdrop.needsUpdate = true;
    scene.background = backdrop;
    scene.backgroundRotation.set(0, rotationY, 0);
    scene.backgroundIntensity = preset.sky.backgroundIntensity;
    // until the square is captured, light it with the raw HDRI
    scene.environment = hdr;
    scene.environmentRotation.set(0, rotationY, 0);
    scene.environmentIntensity = preset.sky.environmentIntensity;
    return () => {
      scene.background = null;
      scene.environment = null;
    };
  }, [backdrop, hdr, scene, rotationY, preset]);

  // capture the square once geometry and cars are in place (a few frames after mount)
  const frames = useRef(-1);
  useEffect(() => {
    if (sceneReady && vehiclesReady) frames.current = 0;
  }, [sceneReady, vehiclesReady]);
  useFrame(() => {
    if (frames.current < 0 || frames.current > 3) return;
    frames.current++;
    if (frames.current < 3) return;
    // render with the HDRI as environment (no feedback loop), then switch to the capture
    scene.environment = hdr;
    const autoClear = gl.autoClear;
    gl.autoClear = true;
    probe.cam.update(gl, scene);
    gl.autoClear = autoClear;
    scene.environment = probe.rt.texture;
    scene.environmentRotation.set(0, 0, 0);
    setLightingReady(true);
  });
  return null;
}

function SkyFallback() {
  const setLightingReady = useShowroomStore((s) => s.setLightingReady);
  useEffect(() => setLightingReady(true), [setLightingReady]);
  return <color attach="background" args={['#c98b7a']} />;
}
