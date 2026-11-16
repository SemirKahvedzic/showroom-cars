import * as THREE from 'three';
import type { VehicleConfig } from '@/config/vehicles';
import type { CarController } from './interaction/CarController';

/**
 * Runtime handle for a mounted vehicle. Later phases use `nodes` to animate
 * doors, wheels, steering and lights without re-traversing the scene graph.
 */
export interface VehicleHandle {
  config: VehicleConfig;
  /** Root of the loaded (normalized) model, or the proxy. */
  root: THREE.Object3D;
  /** The GLB scene clone — its local frame is "model space" used by CarModelDefinition. */
  modelRoot: THREE.Object3D;
  /** All named objects inside the model. */
  nodes: Record<string, THREE.Object3D>;
  isProxy: boolean;
}

const handles = new Map<string, VehicleHandle>();
const controllers = new Map<string, CarController>();
const hitTargets = new Map<string, THREE.Object3D>();

export const vehicleRegistry = {
  setHandle(id: string, h: VehicleHandle | null) {
    if (h) handles.set(id, h);
    else handles.delete(id);
  },
  getHandle: (id: string) => handles.get(id) ?? null,
  setHitTarget(id: string, o: THREE.Object3D | null) {
    if (o) {
      o.userData.vehicleId = id;
      hitTargets.set(id, o);
    } else hitTargets.delete(id);
  },
  hitTargets: () => [...hitTargets.values()],
  setController(id: string, c: CarController | null) {
    if (c) controllers.set(id, c);
    else controllers.delete(id);
  },
  /** Interactive controller for a car (null for display-only cars or while loading). */
  getController: (id: string | null) => (id ? (controllers.get(id) ?? null) : null),
  /** All mounted interactive controllers. */
  controllers: () => [...controllers.values()],
};

const raycaster = new THREE.Raycaster();

/** Returns the vehicle id under the given NDC point (or screen center by default). */
export function pickVehicle(camera: THREE.Camera, ndc: THREE.Vector2 = new THREE.Vector2(0, 0)): string | null {
  raycaster.setFromCamera(ndc, camera);
  raycaster.far = 40;
  const hits = raycaster.intersectObjects(vehicleRegistry.hitTargets(), false);
  return (hits[0]?.object.userData.vehicleId as string | undefined) ?? null;
}
