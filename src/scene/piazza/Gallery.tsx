'use client';
import { Suspense, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Html, useGLTF, useTexture } from '@react-three/drei';
import { activeArt, ART_PIECES, mountOf, PAINTINGS, type ArtPiece } from '@/config/gallery';
import { useShowroomStore } from '@/store/useShowroomStore';
import { DRACO_PATH } from '../vehicles/VehicleModel';
import { AssetErrorBoundary } from '../utils/ErrorBoundary';

for (const a of ART_PIECES) useGLTF.preload(a.modelUrl, DRACO_PATH);
for (const p of PAINTINGS) useTexture.preload(p.modelUrl);

/** Brass plaque with the title (canvas text). */
function plaqueTexture(title: string, subtitle: string) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 512, 160);
  grad.addColorStop(0, '#b08a4a');
  grad.addColorStop(0.5, '#e0c27f');
  grad.addColorStop(1, '#9c7638');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 160);
  g.strokeStyle = 'rgba(60,40,10,0.6)';
  g.lineWidth = 6;
  g.strokeRect(8, 8, 496, 144);
  g.fillStyle = '#2b1d0a';
  g.textAlign = 'center';
  g.font = 'bold 46px Georgia, serif';
  g.fillText(title.toUpperCase(), 256, 72);
  g.font = 'italic 26px Georgia, serif';
  g.fillText(subtitle.split('·')[0].trim(), 256, 118);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The scanned sculpture, normalized to its display height and centred on the plinth. */
function Sculpture({ piece }: { piece: ArtPiece }) {
  const gltf = useGLTF(piece.modelUrl, DRACO_PATH);
  const obj = useMemo(() => {
    const root = gltf.scene.clone(true);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root, true);
    const size = box.getSize(new THREE.Vector3());
    const s = piece.height / size.y;
    const centre = box.getCenter(new THREE.Vector3());
    const holder = new THREE.Group();
    root.position.set(-centre.x, -box.min.y, -centre.z);
    holder.add(root);
    holder.scale.setScalar(s);
    holder.rotation.y = piece.yaw;
    return holder;
  }, [gltf, piece]);
  return <primitive object={obj} position-y={piece.plinth} />;
}

/** One exhibit: plinth with plaque, backdrop panel, sculpture, and the DETAILS button when focused. */
function Exhibit({ piece, mats }: { piece: ArtPiece; mats: Record<'stone' | 'cap', THREE.Material> }) {
  const focused = useShowroomStore((s) => s.nearbyArtId === piece.id && s.mode === 'explore' && s.artPanelId !== piece.id);
  const plaque = useMemo(() => {
    const t = plaqueTexture(piece.title, piece.subtitle);
    return { t, mat: new THREE.MeshStandardMaterial({ map: t, metalness: 0.6, roughness: 0.35 }) };
  }, [piece]);
  useEffect(() => () => [plaque.t, plaque.mat].forEach((x) => x.dispose()), [plaque]);
  const P = piece.plinth;
  return (
    // local frame: +X faces the visitor (turned to the piece's facing)
    <group position={[piece.position[0], 0, piece.position[1]]} rotation-y={piece.facing ?? 0}>
      {/* stepped stone plinth */}
      <mesh material={mats.stone} position-y={0.06} castShadow receiveShadow>
        <boxGeometry args={[0.95, 0.1, 0.95]} />
      </mesh>
      <mesh material={mats.stone} position-y={P / 2} castShadow receiveShadow>
        <boxGeometry args={[0.66, P - 0.08, 0.66]} />
      </mesh>
      <mesh material={mats.cap} position-y={P - 0.03} castShadow receiveShadow>
        <boxGeometry args={[0.78, 0.08, 0.78]} />
      </mesh>
      {/* brass plaque on the visitor side */}
      <mesh material={plaque.mat} position={[0.336, Math.min(P - 0.22, 0.9), 0]} rotation-y={Math.PI / 2}>
        <planeGeometry args={[0.5, 0.156]} />
      </mesh>
      <AssetErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <Sculpture piece={piece} />
        </Suspense>
      </AssetErrorBoundary>
      {focused && <DetailsButton piece={piece} y={P + piece.height + 0.35} />}
    </group>
  );
}

/** Floating DETAILS button above the focused piece (click or E). */
export function DetailsButton({ piece, y }: { piece: ArtPiece; y: number }) {
  return (
        <Html position={[0, y, 0]} center zIndexRange={[21, 0]} style={{ pointerEvents: 'auto' }}>
          <button
            type="button"
            data-hotspot={`art-${piece.id}`}
            aria-label={`Details about ${piece.title} (E)`}
            title="Details (E)"
            onClick={() => useShowroomStore.getState().openArt(piece.id)}
            className="flex items-center gap-2 whitespace-nowrap rounded-full border border-[var(--accent)] bg-black/80 py-1.5 pl-3 pr-1.5 text-[11px] font-semibold tracking-[0.25em] text-[var(--accent)] shadow-[0_4px_18px_rgba(0,0,0,0.55)] backdrop-blur-sm transition hover:scale-105 hover:bg-[var(--accent)] hover:text-black"
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v6M12 7.5v.5" />
            </svg>
            DETAILS
            <kbd className="rounded-md border border-current/40 px-1.5 py-0.5 font-sans text-[9px] tracking-normal opacity-80 [@media(pointer:coarse)]:hidden">E</kbd>
          </button>
        </Html>
  );
}

const TILT = 0.2; // easel lean (rad), top toward the back

/** Wooden studio easel holding a framed public-domain painting (faces +X, toward the square). */
function Easel({ piece, mats }: { piece: ArtPiece; mats: Record<'wood' | 'gold', THREE.Material> }) {
  const focused = useShowroomStore((s) => s.nearbyArtId === piece.id && s.mode === 'explore' && s.artPanelId !== piece.id);
  const tex = useTexture(piece.modelUrl);
  const canvasMat = useMemo(() => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 });
  }, [tex]);
  useEffect(() => () => canvasMat.dispose(), [canvasMat]);
  const a = piece.aspect ?? 1;
  const w = a >= 1 ? piece.height : piece.height * a;
  const h = a >= 1 ? piece.height / a : piece.height;
  const cy = piece.plinth; // canvas centre height
  const legH = Math.max(1.85, cy + h / 2 + 0.3);
  const F = 0.07; // frame width
  // top of the back leg: a point 8 cm behind the (tilted) front frame, near its top
  const yT = legH * 0.9;
  const top = new THREE.Vector2(-0.08 * Math.cos(TILT) - yT * Math.sin(TILT), -0.08 * Math.sin(TILT) + yT * Math.cos(TILT));
  const foot = new THREE.Vector2(top.x - 0.75, 0);
  const backLeg = {
    mid: [(top.x + foot.x) / 2, top.y / 2, 0] as [number, number, number],
    len: top.distanceTo(foot),
    // box runs along +Y; rotate it onto foot→top (negative z-rotation leans its top toward +X)
    angle: -Math.atan2(top.x - foot.x, top.y - foot.y),
  };
  return (
    <group position={[piece.position[0], 0, piece.position[1]]} rotation-y={piece.facing ?? 0}>
      {/* everything on the front frame leans back by TILT (about the z axis, top toward −X) */}
      <group rotation-z={TILT}>
        {[-1, 1].map((s) => (
          <mesh key={s} material={mats.wood} position={[0, legH / 2, s * (w / 2 + 0.12)]} castShadow receiveShadow>
            <boxGeometry args={[0.06, legH, 0.06]} />
          </mesh>
        ))}
        {/* crossbars, canvas ledge and top clamp */}
        <mesh material={mats.wood} position={[0, 0.75, 0]} castShadow>
          <boxGeometry args={[0.05, 0.05, w + 0.3]} />
        </mesh>
        <mesh material={mats.wood} position={[0.06, cy - h / 2 - F - 0.03, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.16, 0.05, w + 0.36]} />
        </mesh>
        <mesh material={mats.wood} position={[0.03, cy + h / 2 + F + 0.04, 0]} castShadow>
          <boxGeometry args={[0.08, 0.06, 0.22]} />
        </mesh>
        {/* gilded frame and the painting */}
        <group position={[0.1, cy, 0]}>
          <mesh material={canvasMat} rotation-y={Math.PI / 2} receiveShadow>
            <planeGeometry args={[w, h]} />
          </mesh>
          <mesh material={mats.wood} position-x={-0.025} castShadow>
            <boxGeometry args={[0.04, h, w]} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={`h${s}`} material={mats.gold} position={[0.015, s * (h / 2 + F / 2), 0]} castShadow>
              <boxGeometry args={[0.07, F, w + 2 * F]} />
            </mesh>
          ))}
          {[-1, 1].map((s) => (
            <mesh key={`v${s}`} material={mats.gold} position={[0.015, 0, s * (w / 2 + F / 2)]} castShadow>
              <boxGeometry args={[0.07, h, F]} />
            </mesh>
          ))}
        </group>
      </group>
      {/* back leg: from the ground behind the easel up to the top of the front frame, always behind the canvas */}
      <mesh material={mats.wood} position={backLeg.mid} rotation-z={backLeg.angle} castShadow>
        <boxGeometry args={[0.06, backLeg.len, 0.06]} />
      </mesh>
      {focused && <DetailsButton piece={piece} y={cy + h / 2 + 0.5} />}
    </group>
  );
}

/**
 * A painting hung on a wall (villa): gilded frame standing off the wall on a
 * backing board, and a slim brass picture light above it. `position` is the
 * point on the wall; the piece faces along its `facing` (+X before rotation).
 */
function WallPainting({ piece, mats }: { piece: ArtPiece; mats: Record<'wood' | 'gold' | 'brass' | 'glow', THREE.Material> }) {
  const focused = useShowroomStore((s) => s.nearbyArtId === piece.id && s.mode === 'explore' && s.artPanelId !== piece.id);
  const tex = useTexture(piece.modelUrl);
  const canvasMat = useMemo(() => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 });
  }, [tex]);
  useEffect(() => () => canvasMat.dispose(), [canvasMat]);
  const a = piece.aspect ?? 1;
  const w = a >= 1 ? piece.height : piece.height * a;
  const h = a >= 1 ? piece.height / a : piece.height;
  const cy = piece.plinth;
  const F = 0.08; // frame width
  const D = 0.06; // stand-off from the wall
  return (
    <group position={[piece.position[0], 0, piece.position[1]]} rotation-y={piece.facing ?? 0}>
      <group position={[D, cy, 0]}>
        <mesh material={mats.wood} position-x={-D / 2} castShadow receiveShadow>
          <boxGeometry args={[D, h + 0.02, w + 0.02]} />
        </mesh>
        <mesh material={canvasMat} position-x={0.002} rotation-y={Math.PI / 2} receiveShadow>
          <planeGeometry args={[w, h]} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={`h${s}`} material={mats.gold} position={[0.0, s * (h / 2 + F / 2), 0]} castShadow>
            <boxGeometry args={[0.06, F, w + 2 * F]} />
          </mesh>
        ))}
        {[-1, 1].map((s) => (
          <mesh key={`v${s}`} material={mats.gold} position={[0.0, 0, s * (w / 2 + F / 2)]} castShadow>
            <boxGeometry args={[0.06, h, F]} />
          </mesh>
        ))}
        {/* picture light: arm from the wall and a brass bar with a warm glowing lens */}
        <group position={[0.02, h / 2 + F + 0.16, 0]}>
          <mesh material={mats.brass} position={[0.08, 0, 0]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.012, 0.012, 0.2, 8]} />
          </mesh>
          <mesh material={mats.brass} position={[0.2, -0.02, 0]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.03, 0.03, Math.min(0.9, w * 0.7), 12]} />
          </mesh>
          <mesh material={mats.glow} position={[0.2, -0.05, 0]}>
            <boxGeometry args={[0.03, 0.01, Math.min(0.86, w * 0.68)]} />
          </mesh>
        </group>
      </group>
      {focused && <DetailsButton piece={piece} y={cy + h / 2 + 0.55} />}
    </group>
  );
}

/** Open-air gallery: sculptures on plinths and paintings on easels along the left barriers. */
export function Gallery() {
  const mats = useMemo(
    () => ({
      stone: new THREE.MeshStandardMaterial({ color: '#d8d0c0', roughness: 0.75 }),
      cap: new THREE.MeshStandardMaterial({ color: '#efe9dc', roughness: 0.5 }),
      wood: new THREE.MeshStandardMaterial({ color: '#6b4a2e', roughness: 0.7 }),
      gold: new THREE.MeshStandardMaterial({ color: '#c9a050', roughness: 0.3, metalness: 0.9 }),
      brass: new THREE.MeshStandardMaterial({ color: '#b8964f', roughness: 0.3, metalness: 1 }),
      glow: new THREE.MeshStandardMaterial({ color: '#ffe2b0', emissive: '#ffcf8a', emissiveIntensity: 2.2, toneMapped: false }),
    }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  return (
    <group name="gallery">
      {activeArt().map((p) => {
        const mount = mountOf(p);
        if (mount === 'product') return null; // boutique pieces: drawn by the villa scene
        if (mount === 'plinth') return <Exhibit key={p.id} piece={p} mats={mats} />;
        return (
          <AssetErrorBoundary key={p.id} fallback={null}>
            <Suspense fallback={null}>{mount === 'wall' ? <WallPainting piece={p} mats={mats} /> : <Easel piece={p} mats={mats} />}</Suspense>
          </AssetErrorBoundary>
        );
      })}
    </group>
  );
}
