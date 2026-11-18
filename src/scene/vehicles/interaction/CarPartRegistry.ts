import * as THREE from 'three';
import type { AddedLampDef, CarModelDefinition, HingedPartDef, LampDef, PartId } from '@/config/carModel';
import { modelDirToLocal, modelToLocal, planeFit, quatRelativeTo, verticesInModelSpace } from './math';

export interface HingeRig {
  id: PartId;
  def: HingedPartDef;
  node: THREE.Object3D;
  rest: THREE.Quaternion;
  /** Hinge axis expressed in the node's parent frame. */
  axisParent: THREE.Vector3;
  openAngle: number;
}

export interface WheelRig {
  id: 'fl' | 'fr' | 'rl' | 'rr';
  node: THREE.Object3D;
  /** Model-aligned pivot at the wheel centre; rotate about local +Y to steer. */
  steerPivot: THREE.Group;
  /** Child of steerPivot; rotate about local +X to roll (future phases). */
  spinPivot: THREE.Group;
  base: THREE.Quaternion;
  /** Wheel centre in model space. */
  center: THREE.Vector3;
}

export interface SteeringWheelRig {
  pivot: THREE.Group;
  base: THREE.Quaternion;
  /** Column axis in model space, pointing toward the driver. */
  axis: THREE.Vector3;
  center: THREE.Vector3;
}

export interface LampGroup {
  id: string;
  def: LampDef;
  materials: THREE.MeshStandardMaterial[];
  meshes: THREE.Mesh[];
  baseColor: THREE.Color;
}

export interface CarCapabilities {
  parts: PartId[];
  steering: boolean;
  steeringWheel: boolean;
  headlights: boolean;
  taillights: boolean;
  indicators: boolean;
  dashboard: boolean;
  cabin: boolean;
  interior: boolean;
  /** Human-readable notes about missing/added features. */
  notes: string[];
}

const OFF_INTENSITY = 0.0;

/**
 * Resolves the interactive parts of one car instance from its model definition.
 * Builds hinge/steer/spin rigs and per-car lamp materials. Everything created here
 * belongs to this car instance only and is released by `dispose()`.
 */
export class CarPartRegistry {
  readonly hinges = new Map<PartId, HingeRig>();
  readonly wheels: WheelRig[] = [];
  steeringWheel: SteeringWheelRig | null = null;
  readonly lamps = new Map<string, LampGroup>();
  readonly anchors = new Map<string, THREE.Object3D>();
  readonly caps: CarCapabilities;
  readonly issues: string[] = [];
  private readonly created: THREE.Object3D[] = [];
  /** Undo steps (run in reverse) so the model is left exactly as loaded. */
  private readonly restore: (() => void)[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly nodes = new Map<string, THREE.Object3D>();

  constructor(
    readonly root: THREE.Object3D,
    readonly def: CarModelDefinition,
  ) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (o.name && !this.nodes.has(o.name)) this.nodes.set(o.name, o);
    });

    // ---- hinged parts (doors, hood, trunk) ----
    for (const [id, part] of Object.entries(def.parts) as [PartId, HingedPartDef][]) {
      const node = this.node(part.node, `${part.label}`);
      if (!node || !node.parent) continue;
      const axisModel = new THREE.Vector3(...part.axis).normalize();
      const rest = node.quaternion.clone();
      this.restore.push(() => node.quaternion.copy(rest));
      this.hinges.set(id, {
        id,
        def: part,
        node,
        rest: node.quaternion.clone(),
        axisParent: modelDirToLocal(root, node.parent, axisModel),
        openAngle: THREE.MathUtils.degToRad(part.openAngleDeg),
      });
      this.anchor(`hotspot:${id}`, node, part.hotspot);
    }

    // ---- action hotspots (lights, hazard, steering, enter) ----
    for (const [id, a] of Object.entries(def.actionHotspots)) {
      if (!a) continue;
      const parent = a.parent ? this.node(a.parent, `${id} hotspot`) : root;
      if (parent) this.anchor(`action:${id}`, parent, a.position);
    }

    // ---- in-car EXIT button anchor ----
    this.anchor('ui:exit', root, def.interior.exitButton);

    // ---- wheels: insert model-aligned steer + spin pivots at the wheel centres ----
    for (const id of ['fl', 'fr', 'rl', 'rr'] as const) {
      const node = this.node(def.wheels.nodes[id], `wheel ${id}`);
      if (!node || !node.parent) continue;
      const parent = node.parent;
      const center = node.getWorldPosition(new THREE.Vector3());
      root.worldToLocal(center);
      const base = quatRelativeTo(parent, root).invert();
      const steerPivot = new THREE.Group();
      steerPivot.name = `${node.name}__steer`;
      steerPivot.position.copy(modelToLocal(root, parent, center));
      steerPivot.quaternion.copy(base);
      const spinPivot = new THREE.Group();
      spinPivot.name = `${node.name}__spin`;
      steerPivot.add(spinPivot);
      parent.add(steerPivot);
      steerPivot.updateMatrixWorld(true);
      spinPivot.attach(node); // preserves the wheel's world transform
      // Some models ship with the front wheels already steered (CarConcept: 30° right).
      // Measure that baked toe and straighten the wheel inside the pivot so steer angle 0 really means straight ahead.
      const toe = id === 'fl' || id === 'fr' ? bakedToe(root, node) : 0;
      const straighten = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -toe);
      if (toe !== 0) {
        node.position.applyQuaternion(straighten);
        node.quaternion.premultiply(straighten);
      }
      this.restore.push(() => {
        steerPivot.quaternion.copy(base);
        spinPivot.quaternion.identity();
        if (toe !== 0) {
          const undo = straighten.clone().invert();
          node.position.applyQuaternion(undo);
          node.quaternion.premultiply(undo);
        }
        steerPivot.updateMatrixWorld(true);
        parent.attach(node);
      });
      this.created.push(steerPivot);
      this.wheels.push({ id, node, steerPivot, spinPivot, base: base.clone(), center });
    }

    // ---- steering wheel: pivot at the rim centre, axis = plane-fit normal of the rim ----
    const swParts = def.steeringWheel.nodes.map((n) => this.node(n, 'steering wheel')).filter(Boolean) as THREE.Object3D[];
    if (swParts.length) {
      const fit = planeFit(verticesInModelSpace(root, swParts));
      const axis = fit.normal.clone();
      // point the axis toward the driver (rearward = −forwardZ) so +angle = counter-clockwise as seen by the driver
      if (axis.z * def.forwardZ > 0) axis.negate();
      const parent = swParts[0].parent!;
      const base = quatRelativeTo(parent, root).invert();
      const pivot = new THREE.Group();
      pivot.name = 'SteeringWheel__pivot';
      pivot.position.copy(modelToLocal(root, parent, fit.centroid));
      pivot.quaternion.copy(base);
      parent.add(pivot);
      pivot.updateMatrixWorld(true);
      for (const p of swParts) pivot.attach(p);
      this.restore.push(() => {
        pivot.quaternion.copy(base);
        pivot.updateMatrixWorld(true);
        for (const p of swParts) parent.attach(p);
      });
      this.created.push(pivot);
      this.steeringWheel = { pivot, base: base.clone(), axis, center: fit.centroid };
    }

    // ---- lamps: per-car material clones so only these meshes light up ----
    for (const [id, lamp] of Object.entries(def.lamps) as [string, LampDef | undefined][]) {
      if (lamp) this.lampGroup(id, lamp);
    }
    for (const side of ['indicatorLeft', 'indicatorRight'] as const) {
      const group = this.lamps.get(side);
      if (!group) continue;
      for (const added of def.addedLamps[side]) this.addLamp(group, added);
    }

    // Real lights (head beam, tail glow, cabin) are NOT created per car: a fixed-size
    // shared pool (VehicleLightPool) assigns them to the cars that need them, so the
    // scene's light count — and therefore every shader — stays small.


    this.caps = {
      parts: [...this.hinges.keys()],
      steering: this.wheels.filter((w) => w.id === 'fl' || w.id === 'fr').length === 2,
      steeringWheel: !!this.steeringWheel,
      headlights: this.lamps.has('head'),
      taillights: this.lamps.has('tail'),
      indicators: this.lamps.has('indicatorLeft') && this.lamps.has('indicatorRight'),
      dashboard: this.lamps.has('dashboard'),
      cabin: true,
      interior: !!def.interior && (!def.interior.entryDoor || this.hinges.has(def.interior.entryDoor)),
      notes: [
        ...def.unsupported.map((u) => `${u.label}: ${u.reason}`),
        ...def.notes,
        ...(def.addedLamps.indicatorLeft.length ? ['Some indicator lenses are added geometry (not in the source model).'] : []),
        ...(def.interior.note ? [def.interior.note] : []),
        'Cabin light is a localized point light (the model has no dome-lamp mesh).',
      ],
    };
  }

  private node(name: string, what: string) {
    const n = this.nodes.get(name);
    if (!n) this.issues.push(`Missing node "${name}" (${what}).`);
    return n ?? null;
  }

  private anchor(key: string, parent: THREE.Object3D, modelPos: readonly [number, number, number]) {
    const a = new THREE.Object3D();
    a.name = key;
    a.position.copy(modelToLocal(this.root, parent, new THREE.Vector3(...modelPos)));
    parent.add(a);
    this.created.push(a);
    this.anchors.set(key, a);
  }

  private lampGroup(id: string, def: LampDef) {
    const meshes: THREE.Mesh[] = [];
    for (const name of def.nodes) {
      const n = this.node(name, `${id} lamp`);
      n?.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
      });
    }
    if (!meshes.length) return;
    const cache = new Map<string, THREE.MeshStandardMaterial>();
    for (const mesh of meshes) {
      const src = mesh.material as THREE.MeshStandardMaterial;
      this.restore.push(() => (mesh.material = src));
      let mat = cache.get(src.uuid);
      if (!mat) {
        mat = src.clone();
        mat.name = `${src.name}#${id}`;
        if (def.color) mat.emissive.set(def.color);
        if (mat.emissive.getHex() === 0) mat.emissive.set('#ffffff');
        mat.emissiveIntensity = OFF_INTENSITY;
        mat.toneMapped = false;
        cache.set(src.uuid, mat);
        this.ownedMaterials.push(mat);
      }
      mesh.material = mat;
    }
    const materials = [...cache.values()];
    this.lamps.set(id, { id, def, materials, meshes, baseColor: materials[0].emissive.clone() });
  }

  private addLamp(group: LampGroup, def: AddedLampDef) {
    const parent = this.node(def.parent, `added lamp ${def.id}`);
    if (!parent) return;
    const mat = new THREE.MeshStandardMaterial({
      name: `added:${def.id}`,
      color: '#3a2008',
      roughness: 0.25,
      emissive: group.def.color ?? '#ff8a1c',
      emissiveIntensity: OFF_INTENSITY,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...def.size), mat);
    mesh.name = def.id;
    mesh.position.copy(modelToLocal(this.root, parent, new THREE.Vector3(...def.position)));
    mesh.quaternion.copy(quatRelativeTo(parent, this.root).invert());
    parent.add(mesh);
    this.created.push(mesh);
    this.ownedMaterials.push(mat);
    group.materials.push(mat);
    group.meshes.push(mesh);
  }

  dispose() {
    this.root.updateMatrixWorld(true);
    for (let i = this.restore.length - 1; i >= 0; i--) this.restore[i]();
    for (const o of this.created) o.removeFromParent();
    for (const m of this.ownedMaterials) m.dispose();
  }
}

/**
 * Yaw (rad, about model +Y) of a wheel's axle away from the model X axis, i.e. how far
 * the wheel is already steered in the source file. The axle is the wheel node's own local
 * axis closest to the geometry's least-variance direction — snapped to a cardinal axis so
 * tread/caliper asymmetry does not skew it. Returns 0 below 0.5° (noise).
 */
function bakedToe(root: THREE.Object3D, wheel: THREE.Object3D): number {
  root.updateMatrixWorld(true);
  const pts = verticesInModelSpace(wheel, [wheel]); // wheel-local coordinates
  if (pts.length < 16) return 0;
  const n = planeFit(pts).normal;
  const abs = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
  const local = new THREE.Vector3().setComponent(abs.indexOf(Math.max(...abs)), 1);
  const toModel = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(wheel.matrixWorld);
  const axle = local.transformDirection(toModel);
  if (axle.x < 0) axle.negate();
  // Ry(θ)·(1,0,0) = (cos θ, 0, −sin θ)
  const toe = Math.atan2(-axle.z, axle.x);
  return Math.abs(toe) < THREE.MathUtils.degToRad(0.5) ? 0 : toe;
}
