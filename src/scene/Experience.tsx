'use client';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { START_VIEW } from '@/config/showroom';
import { VEHICLES } from '@/config/vehicles';
import { DEFAULT_PRESET, getPreset } from '@/config/lighting';
import { QUALITY, TIER_ORDER, type QualitySetting } from '@/config/quality';
import { selectTier, useShowroomStore } from '@/store/useShowroomStore';
import { MaterialsProvider, TEXTURE_URLS } from './materials/MaterialsProvider';
import { useEnvironment, useGLTF, useTexture } from '@react-three/drei';
import { DRACO_PATH } from './vehicles/VehicleModel';
import { Lighting, requestShadowUpdate } from './lighting/Lighting';
import { DisplayLights } from './lighting/DisplayLights';
import { Building } from './architecture/Building';
import { Lounge } from './furniture/Lounge';
import { Reception } from './furniture/Reception';
import { Planters } from './furniture/Planters';
import { Exterior } from './exterior/Exterior';
import { Vehicle } from './vehicles/Vehicle';
import { CameraRig } from './camera/CameraRig';
import { ReflectionProbe } from './lighting/reflectionProbe';
import { VehicleLightPool } from './vehicles/interaction/VehicleLightPool';
import { vehicleRegistry } from './vehicles/registry';

// Start every critical download in parallel as soon as this module loads, instead of
// the nested-Suspense waterfall (textures → then HDR → then models) that let the
// loader finish early and the lighting "switch on" a few seconds after entering.
useTexture.preload(Object.values(TEXTURE_URLS));
if (DEFAULT_PRESET.sky.skyReflectionIntensity > 0) useEnvironment.preload({ files: DEFAULT_PRESET.sky.hdri });
useTexture.preload(DEFAULT_PRESET.sky.backdrop);
for (const url of new Set(VEHICLES.map((v) => v.modelUrl))) useGLTF.preload(url, DRACO_PATH);

/**
 * Shader warm-up. Until it finishes the Canvas does not render at all
 * (frameloop "never"): rendering would compile ~70 programs synchronously, one by
 * one, freezing the page for seconds. Instead every program is compiled up front
 * with `compileAsync` (KHR_parallel_shader_compile → driver threads, in parallel),
 * once the room and all cars are mounted, and only then does rendering start.
 */
function WarmUp() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const ready = useShowroomStore(
    (s) => s.sceneReady && VEHICLES.every((v) => s.vehicleStatus[v.id] === 'ready' || s.vehicleStatus[v.id] === 'proxy'),
  );
  const warmed = useShowroomStore((s) => s.warmedUp);
  useEffect(() => {
    if (!ready || warmed) return;
    let cancelled = false;
    scene.updateMatrixWorld(true);
    gl.compileAsync(scene, camera)
      .catch(() => undefined)
      .then(() => !cancelled && useShowroomStore.getState().setWarmedUp(true));
    return () => {
      cancelled = true;
    };
  }, [ready, warmed, gl, scene, camera]);
  return null;
}

function SceneReady() {
  const setReady = useShowroomStore((s) => s.setSceneReady);
  useEffect(() => {
    setReady(true);
  }, [setReady]);
  return null;
}

/** Applies the DPR of the active quality tier. */
function DprController({ maxDpr }: { maxDpr: number }) {
  const setDpr = useThree((s) => s.setDpr);
  useEffect(() => {
    setDpr(Math.min(maxDpr, Math.max(0.75, window.devicePixelRatio || 1)));
    requestShadowUpdate(2);
  }, [maxDpr, setDpr]);
  return null;
}

const AUTO = {
  windowMs: 2500,
  /** ignore frames right after load / tier change (shader compilation hitches) */
  settleMs: 2500,
  declineBelow: 26,
  inclineAbove: 57,
  maxChanges: 4,
};

/**
 * FPS governor for quality 'auto': measures frame rate in windows and steps
 * the tier down (or back up) — at most AUTO.maxChanges times to avoid flip-flopping.
 */
function AutoQuality() {
  const quality = useShowroomStore((s) => s.quality);
  // only judge performance once the scene is revealed (shader compilation is over)
  const sceneReady = useShowroomStore((s) => s.warmedUp);
  const st = useRef({ start: 0, frames: 0, changes: 0, settleUntil: 0, highWindows: 0 });

  useFrame(() => {
    if (quality !== 'auto' || !sceneReady || document.hidden) return;
    const now = performance.now();
    const s = st.current;
    if (s.settleUntil === 0) s.settleUntil = now + AUTO.settleMs;
    if (now < s.settleUntil || s.changes >= AUTO.maxChanges) {
      s.start = now;
      s.frames = 0;
      return;
    }
    s.frames++;
    const elapsed = now - s.start;
    if (elapsed < AUTO.windowMs) return;
    const fps = (s.frames / elapsed) * 1000;
    s.start = now;
    s.frames = 0;

    const { autoTier, setAutoTier } = useShowroomStore.getState();
    const i = TIER_ORDER.indexOf(autoTier);
    let next = i;
    if (fps < AUTO.declineBelow && i < TIER_ORDER.length - 1) next = i + 1;
    else if (fps > AUTO.inclineAbove && i > 0 && ++s.highWindows >= 3) next = i - 1;
    if (next !== i) {
      s.changes++;
      s.highWindows = 0;
      s.settleUntil = now + AUTO.settleMs;
      setAutoTier(TIER_ORDER[next]);
    }
  });
  return null;
}

/** With postprocessing the ToneMapping effect is used; otherwise the renderer tone maps. */
function ToneMappingSync({ mode }: { mode: THREE.ToneMapping }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    if (gl.toneMapping === mode) return;
    gl.toneMapping = mode;
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true));
      else if (m) m.needsUpdate = true;
    });
  }, [gl, scene, mode]);
  return null;
}

export default function Experience() {
  const presetId = useShowroomStore((s) => s.lightingPresetId);
  const preset = getPreset(presetId);
  const tier = useShowroomStore(selectTier);
  const warmedUp = useShowroomStore((s) => s.warmedUp);
  const profile = QUALITY[tier];

  // URL override for testing/diagnostics: ?quality=auto|high|balanced|performance
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('quality') as QualitySetting | null;
    if (q && (q === 'auto' || q in QUALITY)) useShowroomStore.getState().setQuality(q);
  }, []);

  const toneMapping = useMemo(
    () => (profile.postprocessing ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping),
    [profile.postprocessing],
  );

  return (
    <Canvas
      frameloop={warmedUp ? 'always' : 'never'}
      shadows={{ type: THREE.PCFShadowMap }}
      dpr={1}
      gl={{ antialias: true, powerPreference: 'high-performance', stencil: false }}
      camera={{ fov: 62, near: 0.05, far: 900, position: START_VIEW.position }}
      onCreated={({ gl, camera, scene }) => {
        gl.toneMappingExposure = 1;
        // Debug/test hook (used by automated browser tests): /?debug
        if (new URLSearchParams(window.location.search).has('debug')) {
          (window as unknown as Record<string, unknown>).__showroom = { camera, scene, gl, store: useShowroomStore, vehicles: vehicleRegistry };
        }
      }}
    >
      <ToneMappingSync mode={toneMapping} />
      <DprController maxDpr={profile.maxDpr} />
      <AutoQuality />
      {/* aerial perspective for distant exterior geometry (≈1% at interior distances) */}
      <fogExp2 attach="fog" args={[preset.sky.hazeColor, 0.0065]} />
      <Suspense fallback={null}>
        <MaterialsProvider led={preset.led} glass={preset.glass}>
          <Lighting preset={preset} />
          <Building reflectionResolution={profile.reflectionResolution} exterior={preset.exterior.visible} />
          <DisplayLights preset={preset} />
          <Lounge />
          <Reception />
          <Planters />
          {preset.exterior.visible && <Exterior />}
          {VEHICLES.map((v) => (
            <Vehicle key={v.id} config={v} />
          ))}
          <VehicleLightPool />
          <ReflectionProbe />
          <SceneReady />
        </MaterialsProvider>
      </Suspense>
      <WarmUp />
      <CameraRig />
      {profile.postprocessing && (
        <EffectComposer key={`fx-${profile.multisampling}`} multisampling={profile.multisampling}>
          <Bloom mipmapBlur intensity={preset.bloom.intensity} luminanceThreshold={preset.bloom.threshold} luminanceSmoothing={0.15} radius={0.55} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <Vignette offset={0.32} darkness={0.45} />
        </EffectComposer>
      )}
    </Canvas>
  );
}
