'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { Bounds, ContactShadows, Html, OrbitControls, useBounds, useGLTF, useTexture } from '@react-three/drei';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { getVehicle, type VehicleConfig } from '@/config/vehicles';
import { getArtPiece, type ArtPiece } from '@/config/gallery';
import { useShowroomStore } from '@/store/useShowroomStore';
import { DRACO_PATH, disposePreparedVehicle, prepareVehicle } from '@/scene/vehicles/VehicleModel';
import { CarInteractionSystem } from '@/scene/vehicles/interaction/CarInteractionSystem';
import { IconClose } from './icons';

/**
 * The 3D viewer: a panel in the middle of the screen with the chosen car or
 * artwork on its own, in a neutral studio light — drag to rotate it, scroll /
 * pinch to zoom, slowly turning by itself until touched. The showroom behind
 * it pauses while it is open.
 */
export function Viewer3D() {
  const target = useShowroomStore((s) => s.viewer);
  const [spin, setSpin] = useState(true);
  const [resetKey, setResetKey] = useState(0);

  const car = target?.kind === 'car' ? getVehicle(target.id) : null;
  const art = target?.kind === 'art' ? getArtPiece(target.id) : null;

  useEffect(() => {
    if (!target) return;
    if (document.pointerLockElement) document.exitPointerLock();
    // while open, keys belong to the viewer: Esc closes it, nothing reaches the walk controls
    const onKey = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.code === 'Escape') useShowroomStore.getState().openViewer(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [target]);

  if (!target || (!car && !art)) return null;
  const close = () => useShowroomStore.getState().openViewer(null);
  const title = car ? car.name : art!.title;
  const subtitle = car ? car.subtitle : art!.subtitle;
  const label = car ? '3D VIEWER · CAR' : art!.kind === 'product' ? '3D VIEWER · BOUTIQUE' : art!.kind === 'painting' ? '3D VIEWER · PAINTING' : '3D VIEWER · SCULPTURE';

  return (
    <div
      className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-black/60 p-2 backdrop-blur-[3px] animate-[artIn_.25s_ease-out]"
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${title} — 3D viewer`}
        data-panel="viewer"
        className="relative flex h-[min(960px,94dvh)] w-[min(1500px,97vw)] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#141210]/92 shadow-[0_20px_80px_rgba(0,0,0,0.6)]"
      >
        <div className="flex items-start justify-between gap-4 px-5 pb-2 pt-4 short:px-3 short:pt-2">
          <div>
            <div className="text-[10px] tracking-[0.3em] text-[var(--accent)]">{label}</div>
            <h2 className="mt-1 text-xl font-light tracking-wide md:text-2xl short:text-lg">{title}</h2>
            <p className="mt-0.5 text-[12px] text-white/55 short:hidden">{subtitle}</p>
          </div>
          <button type="button" onClick={close} aria-label="Close 3D viewer" title="Close (Esc)" className="rounded-md p-1 text-white/60 hover:bg-white/10 hover:text-white">
            <IconClose />
          </button>
        </div>

        <div className="relative min-h-0 flex-1 cursor-grab active:cursor-grabbing">
          <Canvas
            key={`${target.kind}:${target.id}:${resetKey}`}
            dpr={[1, 1.5]}
            gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
            camera={{ fov: 32, near: 0.01, far: 200, position: car ? [5.5, 2.2, 6.5] : [1.6, 0.9, 2.6] }}
            onPointerDown={() => setSpin(false)}
          >
            <Studio floorRadius={car ? 9 : 2.6} />
            <Suspense fallback={<Loading />}>
              <Bounds fit clip observe margin={car ? 0.78 : 1.1}>
                {car ? <CarSubject config={car} /> : art!.kind === 'painting' ? <PaintingSubject piece={art!} /> : <ModelSubject piece={art!} />}
              </Bounds>
              <ContactShadows position={[0, 0, 0]} opacity={0.55} scale={car ? 12 : 3} blur={2.4} far={car ? 3 : 1.2} resolution={512} color="#000000" />
            </Suspense>
            <OrbitControls makeDefault enablePan={false} enableDamping autoRotate={spin} autoRotateSpeed={0.8} minPolarAngle={0.15} maxPolarAngle={Math.PI / 2 - 0.02} />
          </Canvas>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-5 py-3 short:px-3 short:py-1.5">
          <span className="text-[11px] text-white/50">
            <span className="hidden [@media(pointer:fine)]:inline">Drag to rotate · Scroll to zoom · Esc to close</span>
            <span className="[@media(pointer:fine)]:hidden">Drag to rotate · Pinch to zoom</span>
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSpin((v) => !v)}
              aria-pressed={spin}
              className={`rounded-full border px-3 py-1.5 text-[10px] font-semibold tracking-[0.25em] transition ${spin ? 'border-[var(--accent)] text-[var(--accent)]' : 'border-white/20 text-white/70 hover:text-white'}`}
            >
              AUTO-ROTATE
            </button>
            <button
              type="button"
              onClick={() => {
                setResetKey((k) => k + 1);
                setSpin(true);
              }}
              className="rounded-full border border-white/20 px-3 py-1.5 text-[10px] font-semibold tracking-[0.25em] text-white/70 transition hover:text-white"
            >
              RESET VIEW
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const BACKDROP = '#0e0d0c';

/** A soft pool of floor: brightest under the subject, fading out into the backdrop (no visible horizon). */
function floorTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Dark studio: a room environment for reflections, a key and a fill, a dim floor pool on a near-black backdrop. */
function Studio({ floorRadius }: { floorRadius: number }) {
  const floorMap = useMemo(() => floorTexture(), []);
  useEffect(() => () => floorMap.dispose(), [floorMap]);
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 1.15;
    scene.background = new THREE.Color(BACKDROP);
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return (
    <>
      <directionalLight position={[4, 6, 3]} intensity={2.4} color="#fff1e0" />
      <directionalLight position={[0, 4, 6]} intensity={0.9} color="#fff6ec" />
      <directionalLight position={[-5, 3, -4]} intensity={1.0} color="#dfe8ff" />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.001}>
        <circleGeometry args={[floorRadius, 96]} />
        <meshStandardMaterial color="#12100f" map={floorMap} transparent depthWrite={false} roughness={0.6} envMapIntensity={0.2} />
      </mesh>
    </>
  );
}

function Loading() {
  return (
    <Html center>
      <div className="whitespace-nowrap text-[11px] tracking-[0.3em] text-white/60">LOADING…</div>
    </Html>
  );
}

/** Refit the camera once the subject is in place. */
function useFitOnce() {
  const bounds = useBounds();
  useEffect(() => {
    bounds.refresh().clip().fit();
  }, [bounds]);
}

function CarSubject({ config }: { config: VehicleConfig }) {
  const gltf = useGLTF(config.modelUrl, DRACO_PATH);
  const prepared = useMemo(() => prepareVehicle(gltf.scene, config), [gltf, config]);
  useEffect(() => () => disposePreparedVehicle(prepared), [prepared]);
  useFitOnce();
  // the option dots sit on this copy of the car, so they turn with it and work here too
  return (
    <>
      <primitive object={prepared.pivot} />
      {config.model && <CarInteractionSystem carId={config.id} root={prepared.root} def={config.model} inViewer />}
    </>
  );
}

/** Sculptures and boutique pieces: the model, scaled to a common size and standing on the floor. */
function ModelSubject({ piece }: { piece: ArtPiece }) {
  const gltf = useGLTF(piece.modelUrl, DRACO_PATH);
  const obj = useMemo(() => {
    const root = gltf.scene.clone(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const s = 1.2 / Math.max(size.x, size.y, size.z, 1e-3);
    const holder = new THREE.Group();
    root.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    holder.add(root);
    holder.scale.setScalar(s);
    holder.rotation.y = piece.yaw ?? 0;
    return holder;
  }, [gltf, piece]);
  useFitOnce();
  return <primitive object={obj} />;
}

/** Paintings: the canvas in a slim gilt frame, standing on the floor so it can be turned round. */
function PaintingSubject({ piece }: { piece: ArtPiece }) {
  const tex = useTexture(piece.modelUrl);
  const img = tex.image as { width: number; height: number };
  const aspect = img.width / img.height;
  const h = 1.2, w = h * aspect;
  useMemo(() => {
    tex.colorSpace = THREE.SRGBColorSpace;
  }, [tex]);
  useFitOnce();
  const f = 0.07;
  return (
    <group position-y={h / 2 + f + 0.02}>
      <mesh>
        <planeGeometry args={[w, h]} />
        <meshStandardMaterial map={tex} roughness={0.75} />
      </mesh>
      <mesh position-z={-0.03}>
        <boxGeometry args={[w + 2 * f, h + 2 * f, 0.05]} />
        <meshStandardMaterial color="#a9874c" metalness={0.85} roughness={0.35} />
      </mesh>
    </group>
  );
}
