'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei';
import type { VehicleConfig } from '@/config/vehicles';
import { useShowroomStore } from '@/store/useShowroomStore';
import { createCarGlassMaterial, createPaintMaterial, createRimMaterial } from '../materials/paint';
import { vehicleRegistry } from './registry';
import { CarInteractionSystem } from './interaction/CarInteractionSystem';
import { createGlassMaterial } from '../materials/paint';

export const DRACO_PATH = '/draco/';

/**
 * Loads a GLB car, clones it, applies per-vehicle paint, normalizes its size to
 * `targetLength`, places its wheels on y=0 and registers a VehicleHandle.
 */
export function VehicleModel({ config }: { config: VehicleConfig }) {
  const gltf = useGLTF(config.modelUrl, DRACO_PATH);
  const setStatus = useShowroomStore((s) => s.setVehicleStatus);

  const prepared = useMemo(() => prepareVehicle(gltf.scene, config), [gltf, config]);

  useEffect(() => {
    vehicleRegistry.setHandle(config.id, { config, root: prepared.pivot, modelRoot: prepared.root, nodes: prepared.nodes, isProxy: false });
    setStatus(config.id, 'ready');
    return () => {
      vehicleRegistry.setHandle(config.id, null);
      disposePreparedVehicle(prepared);
    };
  }, [prepared, config, setStatus]);

  return (
    <>
      <primitive object={prepared.pivot} />
      {config.model && <CarInteractionSystem carId={config.id} root={prepared.root} def={config.model} />}
    </>
  );
}

export type PreparedVehicle = ReturnType<typeof prepareVehicle>;

/**
 * Clones a loaded car scene and prepares it for display: per-vehicle paint/rim/glass,
 * per-car material clones for interactive models, size normalization (longest axis →
 * targetLength, wheels on y = 0, centred) and the optional baked ground-AO plane.
 * Shared by the showroom and the test drive.
 */
export function prepareVehicle(scene: THREE.Object3D, config: VehicleConfig) {
  const root = scene.clone(true);
  const paint = createPaintMaterial(config.paint);
  const rim = createRimMaterial(config.rimColor);
  const glass = createCarGlassMaterial();
  const nodes: Record<string, THREE.Object3D> = {};

  // Interactive models get their own material instances (per-car isolation:
  // lamp/paint changes on one car never leak into another instance).
  const model = config.model;
  const clones = new Map<string, THREE.Material>();
  const owned: THREE.Material[] = [];
  const glassMat = model ? createGlassMaterial() : null;
  root.traverse((o) => {
    if (o.name && !nodes[o.name]) nodes[o.name] = o;
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (!model) return;
    const src = mesh.material as THREE.MeshStandardMaterial;
    if (model.paintMaterials.includes(src.name)) mesh.material = paint;
    else if (model.glassMaterials.includes(src.name)) mesh.material = glassMat!;
    else {
      let c = clones.get(src.uuid);
      if (!c) {
        c = src.clone();
        clones.set(src.uuid, c);
        owned.push(c);
      }
      mesh.material = c;
    }
  });
  if (glassMat) owned.push(glassMat);

  const assign = (names: string[], mat: THREE.Material) => {
    for (const n of names) {
      nodes[n]?.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = mat;
      });
    }
  };
  assign(config.nodes.body, paint);
  assign(config.nodes.details, rim);
  assign(config.nodes.glass, glass);

  // Normalize: longest horizontal axis → targetLength, aligned to local Z, wheels on y=0.
  root.updateMatrixWorld(true);
  // precise: wheel nodes carry baked spin rotations — rotated AABBs would inflate the
  // box below the tyres and make the car float above the platform
  const box = new THREE.Box3().setFromObject(root, true);
  const size = box.getSize(new THREE.Vector3());
  const alongX = size.x > size.z;
  const scale = config.targetLength / Math.max(size.x, size.z);
  const center = box.getCenter(new THREE.Vector3());

  const pivot = new THREE.Group();
  pivot.name = `${config.id}-pivot`;
  root.position.set(-center.x, -box.min.y, -center.z);
  pivot.add(root);
  pivot.scale.setScalar(scale);
  pivot.rotation.y = (alongX ? Math.PI / 2 : 0) + config.modelYawOffset;

  // Optional baked contact-shadow plane shipped with the model (authored in model units).
  let aoMaterial: THREE.MeshBasicMaterial | null = null;
  if (config.ao) {
    aoMaterial = new THREE.MeshBasicMaterial({
      blending: THREE.MultiplyBlending,
      transparent: true,
      premultipliedAlpha: true,
      toneMapped: false,
      depthWrite: false,
      visible: false,
    });
    const mat = aoMaterial;
    new THREE.TextureLoader().load(
      config.ao.url,
      (t) => {
        mat.map = t;
        mat.visible = true;
        mat.needsUpdate = true;
      },
      undefined,
      () => console.warn("[showroom] AO texture missing:", config.ao?.url),
    );
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(config.ao.size[0], config.ao.size[1]), aoMaterial);
    ao.rotation.x = -Math.PI / 2;
    ao.position.set(0, box.min.y + 0.004 / scale, 0);
    ao.renderOrder = 2;
    ao.name = "ground-ao";
    root.add(ao);
  }

  return { pivot, root, nodes, paint, rim, glass, aoMaterial, owned };
}

export function disposePreparedVehicle(p: PreparedVehicle) {
  p.paint.dispose();
  p.rim.dispose();
  p.glass.dispose();
  p.aoMaterial?.map?.dispose();
  p.aoMaterial?.dispose();
  p.owned.forEach((m) => m.dispose());
}

useGLTF.setDecoderPath(DRACO_PATH);
