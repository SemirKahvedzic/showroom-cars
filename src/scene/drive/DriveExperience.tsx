'use client';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, useGLTF, useTexture } from '@react-three/drei';
import { Bloom, EffectComposer, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { PIAZZA_SUNSET, solveSky } from '@/config/lighting';
import { QUALITY } from '@/config/quality';
import { DRIVE_CAR_ID } from '@/config/drive';
import { getVehicle } from '@/config/vehicles';
import { getTrack } from '@/drive/trackInstance';
import { selectTier, useShowroomStore } from '@/store/useShowroomStore';
import { telemetry, useDriveStore } from '@/store/useDriveStore';
import { DRACO_PATH } from '../vehicles/VehicleModel';
import { TrackScene } from './TrackScene';
import { DriveCar } from './DriveCar';

// pure-sky sunset panorama (no ground, trees or buildings in the picture): only the road's own scenery is seen
const PRESET = PIAZZA_SUNSET;
const SKY = solveSky(PRESET);
const SUN_DIR = new THREE.Vector3(...SKY.sunDirection).normalize();

useGLTF.preload(getVehicle(DRIVE_CAR_ID)!.modelUrl, DRACO_PATH);
useTexture.preload(PRESET.sky.backdrop);


/** Low golden-hour sun whose shadow frustum follows the car. */
function Sun() {
  const light = useRef<THREE.DirectionalLight>(null);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const l = light.current!;
    scene.add(l.target);
    return () => {
      scene.remove(l.target);
    };
  }, [scene]);
  useFrame(() => {
    const l = light.current;
    if (!l) return;
    // snap to texel-ish steps to limit shadow shimmering while driving
    const x = Math.round(telemetry.x * 2) / 2;
    const z = Math.round(telemetry.z * 2) / 2;
    l.target.position.set(x, 0, z);
    l.position.set(x + SUN_DIR.x * 120, SUN_DIR.y * 120, z + SUN_DIR.z * 120);
    l.target.updateMatrixWorld();
  });
  return (
    <directionalLight
      ref={light}
      color={PRESET.sun.color}
      intensity={3.1}
      castShadow
      shadow-mapSize={[2048, 2048]}
      shadow-bias={-0.0004}
      shadow-normalBias={0.03}
      shadow-camera-left={-28}
      shadow-camera-right={28}
      shadow-camera-top={28}
      shadow-camera-bottom={-28}
      shadow-camera-near={1}
      shadow-camera-far={300}
    />
  );
}

/** LDR panorama as the visible sky (sharper than the 1k HDR used for lighting). */
function Backdrop() {
  const tex = useTexture(PRESET.sky.backdrop);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    scene.background = tex;
    scene.backgroundRotation.set(0, SKY.rotationY, 0);
    scene.backgroundIntensity = 1;
    return () => {
      scene.background = null;
    };
  }, [tex, scene]);
  return null;
}

/** Compiles every shader before the first rendered frame (no hitch when driving off). */
function WarmUp() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const ready = useDriveStore((s) => s.ready);
  const warmed = useDriveStore((s) => s.warmedUp);
  useEffect(() => {
    if (!ready || warmed) return;
    let cancelled = false;
    scene.updateMatrixWorld(true);
    gl.compileAsync(scene, camera)
      .catch(() => undefined)
      .then(() => !cancelled && useDriveStore.getState().setWarmedUp(true));
    return () => {
      cancelled = true;
    };
  }, [ready, warmed, gl, scene, camera]);
  return null;
}

export default function DriveExperience() {
  const tier = useShowroomStore(selectTier);
  const warmedUp = useDriveStore((s) => s.warmedUp);
  const profile = QUALITY[tier];
  const track = useMemo(() => getTrack(), []);
  const dpr = useMemo(() => (typeof window === 'undefined' ? 1 : Math.min(profile.maxDpr, Math.max(0.75, window.devicePixelRatio || 1))), [profile.maxDpr]);

  return (
    <Canvas
      frameloop={warmedUp ? 'always' : 'never'}
      shadows={{ type: THREE.PCFShadowMap }}
      dpr={dpr}
      flat={profile.postprocessing}
      gl={{ antialias: true, powerPreference: 'high-performance', stencil: false }}
      camera={{ fov: 58, near: 0.1, far: 3000, position: [0, 3, -8] }}
    >
      <fog attach="fog" args={[PRESET.sky.hazeColor, 250, 1300]} />
      <hemisphereLight args={['#eedad8', '#4a4a30', 0.4]} />
      <Sun />
      <Suspense fallback={null}>
        <Environment files={PRESET.sky.hdri} environmentIntensity={PRESET.sky.environmentIntensity * 0.95} environmentRotation={[0, SKY.rotationY, 0]} />
        <Backdrop />
        <TrackScene track={track} />
        <DriveCar track={track} />
      </Suspense>
      <WarmUp />
      {profile.postprocessing && (
        <EffectComposer multisampling={profile.multisampling}>
          <Bloom mipmapBlur intensity={0.35} luminanceThreshold={1.1} luminanceSmoothing={0.2} radius={0.5} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <Vignette offset={0.35} darkness={0.4} />
        </EffectComposer>
      )}
    </Canvas>
  );
}
