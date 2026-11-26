import type { Vec3 } from './showroom';

/**
 * Model-specific interaction mapping. Everything is expressed in MODEL SPACE:
 * the coordinate frame of the GLB's scene root (glTF: +Y up). Node names and
 * pivots come from `node scripts/inspect-model.mjs <model.glb>` — never guessed.
 */

export type PartId = 'driverDoor' | 'passengerDoor' | 'rearLeftDoor' | 'rearRightDoor' | 'hood' | 'trunk';

export interface HingedPartDef {
  label: string;
  /** Node whose origin is the hinge pivot (children move with it). */
  node: string;
  /** Hinge axis in model space (normalized at runtime). */
  axis: Vec3;
  /** Opening angle in degrees (sign follows the right-hand rule around `axis`). */
  openAngleDeg: number;
  durationMs: number;
  /** Where the 3D hotspot sits (model space, closed position; follows the part). */
  hotspot: Vec3;
}

export interface LampDef {
  /** Meshes whose (cloned) material is switched. */
  nodes: string[];
  /** Emissive intensity when on (base emissive color/texture from the GLB is kept). */
  onIntensity: number;
  /** Optional emissive color override when on (e.g. amber for indicators). */
  color?: string;
}

/** Geometry added at runtime because the source model lacks it (documented, clearly listed). */
export interface AddedLampDef {
  id: string;
  /** Parent node (so the lamp moves with e.g. the hood). */
  parent: string;
  /** Model-space center of the lens. */
  position: Vec3;
  /** Box size (model space, x/y/z). */
  size: Vec3;
}

export type ActionId =
  | 'headlights'
  | 'taillights'
  | 'indicatorLeft'
  | 'indicatorRight'
  | 'hazard'
  | 'dashboard'
  | 'cabin'
  | 'steerLeft'
  | 'steerRight'
  | 'enter'
  /** test drive (only shown for cars listed as drivable in config/drive.ts) */
  | 'drive';

/** A 3D hotspot that triggers a non-hinge action (lights, steering, enter car). */
export interface ActionHotspotDef {
  /** Node the hotspot follows (e.g. the hood for headlights); omit = car body. */
  parent?: string;
  position: Vec3;
}

export interface CarModelDefinition {
  id: string;
  url: string;
  credit: { text: string; href: string; license: string };
  /** Direction of the car's nose along model Z (+1: nose at +Z, −1: nose at −Z). */
  forwardZ: 1 | -1;
  /** Real length of the vehicle in meters (model is used at 1:1 if it matches). */
  lengthMeters: number;
  /** Source materials replaced by the vehicle's configured paint. */
  paintMaterials: string[];
  /** Source materials replaced by the cheap showroom glass (avoids transmission passes). */
  glassMaterials: string[];
  parts: Partial<Record<PartId, HingedPartDef>>;
  /** Hotspots for actions shown on the car when the user is near it (model space). */
  actionHotspots: Partial<Record<ActionId, ActionHotspotDef>>;
  /** Model-specific notes shown in the control panel (adaptations, quirks). */
  notes: string[];
  /** Parts listed for the UI but not present in this model, with the reason. */
  unsupported: { id: string; label: string; reason: string }[];
  wheels: {
    nodes: { fl: string; fr: string; rl: string; rr: string };
    /** Max steering angle of the front wheels (deg). */
    maxSteerDeg: number;
    steerDurationMs: number;
  };
  steeringWheel: {
    /** Meshes forming the rim/spokes/emblem — rotated together about the column axis. */
    nodes: string[];
    /** Steering-wheel degrees per road-wheel degree. */
    ratio: number;
  };
  lamps: {
    head: LampDef;
    tail: LampDef;
    indicatorLeft: LampDef;
    indicatorRight: LampDef;
    dashboard?: LampDef;
  };
  addedLamps: { indicatorLeft: AddedLampDef[]; indicatorRight: AddedLampDef[] };
  /** Localized real lights (model space). */
  lights: {
    /** One beam per headlight (car-left, car-right): origin just ahead of the lamp, aimed at the floor ahead. */
    headBeams: { left: { position: Vec3; target: Vec3 }; right: { position: Vec3; target: Vec3 } };
    tailGlow: { position: Vec3 };
    cabin: { position: Vec3 };
  };
  interior: {
    /** Driver eye point (model space). */
    eye: Vec3;
    /** Where the in-car EXIT button floats (model space), e.g. just above the steering wheel. */
    exitButton: Vec3;
    /** Door the camera enters through (opened automatically). Omit for open cars (enter over the side). */
    entryDoor?: PartId;
    /** Waypoint outside the entry door (model space). */
    approach: Vec3;
    /** Intermediate waypoints from the door opening to the eye point (avoid seats/pillars). */
    path: Vec3[];
    yawLimitDeg: number;
    pitchMinDeg: number;
    pitchMaxDeg: number;
    note?: string;
  };
}
