'use client';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { createPortal, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, useEnvironment, useTexture } from '@react-three/drei';
import { BOUNDS, LAYOUT, ROOM } from '@/config/showroom';
import { VEHICLES } from '@/config/vehicles';
import { solveSky, type LightingPreset } from '@/config/lighting';
import { useShowroomStore } from '@/store/useShowroomStore';
import { AssetErrorBoundary } from '../utils/ErrorBoundary';

/**
 * Global lighting: HDRI image-based lighting, LDR panorama backdrop, a low
 * golden-hour sun aligned with the panorama's sun, and a soft hemisphere fill.
 */
export function Lighting({ preset }: { preset: LightingPreset }) {
  const sky = useMemo(() => solveSky(preset), [preset]);
  const report = useShowroomStore((s) => s.reportAssetError);

  const target = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(-1, 0, 1);
    return o;
  }, []);
  const sunPos = useMemo(
    () => new THREE.Vector3(...sky.sunDirection).multiplyScalar(45).add(target.position),
    [sky, target],
  );
  const shadowSize = 24;

  return (
    <>
      <AssetErrorBoundary
        onError={() => report('HDR environment failed to load — using studio fallback lighting.')}
        fallback={<FallbackEnvironment />}
      >
        <Suspense fallback={null}>
          <InteriorEnvironment
            files={preset.sky.skyReflectionIntensity > 0 ? preset.sky.hdri : null}
            rotationY={sky.rotationY}
            intensity={preset.sky.environmentIntensity}
            ledColor={preset.led.color}
            ledIntensity={preset.led.intensity}
            skyReflectionIntensity={preset.sky.skyReflectionIntensity}
            interior={preset.interior}
          />
        </Suspense>
      </AssetErrorBoundary>

      <AssetErrorBoundary fallback={<color attach="background" args={['#3a3240']} />}>
        <Suspense fallback={<color attach="background" args={['#3a3240']} />}>
          <Backdrop url={preset.sky.backdrop} rotationY={sky.rotationY} intensity={preset.sky.backgroundIntensity} />
        </Suspense>
      </AssetErrorBoundary>

      <primitive object={target} />
      <directionalLight
        position={sunPos}
        target={target}
        color={preset.sun.color}
        intensity={preset.sun.intensity}
        castShadow
        shadow-mapSize={[preset.sun.shadowMapSize, preset.sun.shadowMapSize]}
        shadow-bias={-0.0003}
        shadow-normalBias={0.03}
        shadow-camera-near={1}
        shadow-camera-far={110}
        shadow-camera-left={-shadowSize}
        shadow-camera-right={shadowSize}
        shadow-camera-top={shadowSize}
        shadow-camera-bottom={-shadowSize}
      />
      <hemisphereLight args={[preset.hemisphere.sky, preset.hemisphere.ground, preset.hemisphere.intensity]} />
      <ShadowBaker />
    </>
  );
}

/**
 * The showroom is static in Phase 1, so the shadow map is re-rendered only when
 * something changes (scene ready, a vehicle finished loading) instead of every
 * frame. Later phases with moving parts call `requestShadowUpdate()`.
 */
let shadowDirtyFrames = 0;
export function requestShadowUpdate(frames = 3) {
  shadowDirtyFrames = Math.max(shadowDirtyFrames, frames);
}

function ShadowBaker() {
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

/**
 * Image-based lighting for an interior: the HDRI is used as the backdrop of a
 * low-cost virtual room (dark ceiling/floor/solid walls, open glass sides,
 * emissive LED strips and rings) captured once into a cube map. This keeps
 * glossy surfaces from reflecting open sky where the real room has a ceiling,
 * and gives the car paint believable LED strip reflections.
 */
/** Loads the HDR only when the sky contributes to reflections/IBL. */
function InteriorEnvironment(props: Omit<EnvProps, 'hdr'> & { files: string | null }) {
  const { files, ...rest } = props;
  return files ? <InteriorEnvironmentHdr files={files} {...rest} /> : <InteriorEnvironmentCore hdr={null} {...rest} />;
}
function InteriorEnvironmentHdr({ files, ...rest }: Omit<EnvProps, 'hdr'> & { files: string }) {
  const hdr = useEnvironment({ files });
  return <InteriorEnvironmentCore hdr={hdr} {...rest} />;
}

type EnvProps = {
  hdr: THREE.Texture | null;
  interior: LightingPreset['interior'];
  skyReflectionIntensity: number;
  rotationY: number;
  intensity: number;
  ledColor: string;
  ledIntensity: number;
};

function InteriorEnvironmentCore({
  hdr,
  rotationY,
  intensity,
  ledColor,
  ledIntensity,
  skyReflectionIntensity,
  interior,
}: EnvProps) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const [virtualScene] = useState(() => new THREE.Scene());
  const fbo = useMemo(() => {
    const t = new THREE.WebGLCubeRenderTarget(256);
    t.texture.type = THREE.HalfFloatType;
    return t;
  }, []);
  const cubeCamera = useMemo(() => {
    const c = new THREE.CubeCamera(0.1, 1000, fbo);
    c.position.set(0, 1.6, -1);
    return c;
  }, [fbo]);
  const renders = useRef(0);

  useEffect(() => {
    // night: no HDR at all (nothing outside contributes) → black void around the virtual room
    virtualScene.background = hdr ?? new THREE.Color('#000000');
    virtualScene.backgroundRotation.set(0, rotationY, 0);
    // Exposure balance: the sky seen in reflections is dimmed relative to the
    // visible backdrop (as an interior photographer would balance it).
    virtualScene.backgroundIntensity = skyReflectionIntensity;
    renders.current = 0;
  }, [hdr, rotationY, virtualScene, skyReflectionIntensity]);

  useEffect(() => {
    scene.environment = fbo.texture;
    scene.environmentIntensity = intensity;
    return () => {
      if (scene.environment === fbo.texture) scene.environment = null;
    };
  }, [scene, fbo, intensity]);

  useEffect(() => () => fbo.dispose(), [fbo]);

  // Capture after the portal children have mounted (2 frames), then never again.
  const setLightingReady = useShowroomStore((s) => s.setLightingReady);
  useFrame(() => {
    if (renders.current >= 2) return;
    const autoClear = gl.autoClear;
    gl.autoClear = true;
    cubeCamera.update(gl, virtualScene);
    gl.autoClear = autoClear;
    renders.current++;
    // the scene is only revealed once the real lighting is in place (no dark-then-bright pop)
    if (renders.current === 2) setLightingReady(true);
  });

  const mats = useMemo(() => {
    const led = new THREE.MeshBasicMaterial({ color: new THREE.Color(ledColor).multiplyScalar(ledIntensity * 1.6), side: THREE.DoubleSide });
    return {
      ceiling: new THREE.MeshBasicMaterial({ color: interior.ceilingGlow, side: THREE.DoubleSide }),
      // broad soft "light panels" that brighten the whole interior through IBL
      panel: new THREE.MeshBasicMaterial({ color: new THREE.Color(ledColor).multiplyScalar(interior.panelIntensity), side: THREE.DoubleSide }),
      floor: new THREE.MeshBasicMaterial({ color: '#3a3632', side: THREE.DoubleSide }),
      wall: new THREE.MeshBasicMaterial({ color: '#1d1b1a', side: THREE.DoubleSide }),
      led,
    };
  }, [ledColor, ledIntensity, interior.ceilingGlow, interior.panelIntensity]);
  useEffect(() => {
    renders.current = 0; // re-capture when the preset changes
  }, [mats]);

  const W = ROOM.width, D = ROOM.depth, H = ROOM.height;
  const [x0, x1] = LAYOUT.ledStripX;
  return createPortal(
    <>
      <mesh material={mats.ceiling} position-y={H} rotation-x={Math.PI / 2}>
        <planeGeometry args={[W, D]} />
      </mesh>
      <mesh material={mats.floor} position-y={0} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[W, D]} />
      </mesh>
      {/* solid walls: front (+Z) and right (+X); back and left are glass → HDRI shows */}
      <mesh material={mats.wall} position={[0, H / 2, BOUNDS.maxZ]}>
        <planeGeometry args={[W, H]} />
      </mesh>
      <mesh material={mats.wall} position={[BOUNDS.maxX, H / 2, 0]} rotation-y={Math.PI / 2}>
        <planeGeometry args={[D, H]} />
      </mesh>
      {LAYOUT.ledStripsZ.map((z) => (
        <mesh key={z} material={mats.led} position={[(x0 + x1) / 2, H - 0.03, z]} rotation-x={Math.PI / 2}>
          <planeGeometry args={[x1 - x0, 0.12]} />
        </mesh>
      ))}
      {interior.panelIntensity > 0 &&
        [-10, 0, 10].flatMap((x) =>
          [-4, 4].map((z) => (
            <mesh key={`p${x}_${z}`} material={mats.panel} position={[x, H - 0.05, z]} rotation-x={Math.PI / 2}>
              <planeGeometry args={[6, 3]} />
            </mesh>
          )),
        )}
      {VEHICLES.map((v) => (
        <mesh key={v.id} material={mats.led} position={[v.position[0], LAYOUT.ringHeight, v.position[2]]} rotation-x={Math.PI / 2}>
          <ringGeometry args={[LAYOUT.ringRadius - 0.06, LAYOUT.ringRadius + 0.06, 96]} />
        </mesh>
      ))}
    </>,
    virtualScene,
  );
}

/** Equirect LDR panorama as scene.background (sharper than the 1k HDR). */
function Backdrop({ url, rotationY, intensity }: { url: string; rotationY: number; intensity: number }) {
  const tex = useTexture(url);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    const prev = scene.background;
    scene.background = tex;
    scene.backgroundRotation.set(0, rotationY, 0);
    scene.backgroundIntensity = intensity;
    return () => {
      scene.background = prev;
    };
  }, [tex, scene, rotationY, intensity]);
  return null;
}

/** Used only if the HDRI fails: procedural warm studio environment (no network). */
function FallbackEnvironment() {
  const setLightingReady = useShowroomStore((s) => s.setLightingReady);
  useEffect(() => {
    setLightingReady(true);
  }, [setLightingReady]);
  return (
    <Environment resolution={128} environmentIntensity={0.6}>
      <Lightformer form="rect" intensity={2} color="#ffb070" position={[-8, 2, -10]} scale={[20, 4, 1]} />
      <Lightformer form="rect" intensity={0.6} color="#ffffff" position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[20, 10, 1]} />
      <Lightformer form="ring" intensity={1.2} color="#ffd2a0" position={[6, 4, 6]} scale={3} />
    </Environment>
  );
}
