import { activeVenueId } from './venueState';
import { CAR_SPOT } from './villa';
import type { Vec3 } from './showroom';
import type { CarModelDefinition } from './carModel';
import { CAR_CONCEPT } from './models/carconcept';
import { FERRARI_458 } from './models/ferrari458';

/**
 * Vehicle configuration. Swap `modelUrl` to replace a car — everything else
 * (normalization, paint, platform, selection, camera framing) adapts automatically.
 */
export interface PaintConfig {
  color: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
}

export interface VehicleNodeMap {
  /** Mesh/object names inside the GLB. Used by later phases (wheels, steering, doors, lights). */
  body: string[];
  glass: string[];
  details: string[];
  wheels?: { fl: string; fr: string; rl: string; rr: string };
  steeringWheel?: string;
  /** Phase 2: door hinge nodes. The current GLB has no separate door meshes. */
  doors?: Partial<Record<'fl' | 'fr' | 'rl' | 'rr', string>>;
  /** Phase 3+: headlight / tail light / indicator meshes. */
  lights?: { head?: string[]; tail?: string[]; indicators?: string[] };
}

export interface VehicleConfig {
  id: string;
  name: string;
  subtitle: string;
  swatch: string;
  modelUrl: string;
  /** Optional baked ground-AO texture (plane under the car, in model units). */
  ao?: { url: string; size: [number, number] };
  paint: PaintConfig;
  rimColor: string;
  /** Car centre on the square (y ignored). */
  position: Vec3;
  /** Car yaw on its carpet (radians). */
  rotationY: number;
  /** Real-world length the model is normalized to (m). */
  targetLength: number;
  /** Extra yaw applied after loading if the model's nose points the wrong way. */
  modelYawOffset: number;
  nodes: VehicleNodeMap;
  /** Interactive model mapping (doors, lamps, steering, interior). Absent → display-only car. */
  model?: CarModelDefinition;
  specs: { label: string; value: string }[];
}

const FERRARI_NODES: VehicleNodeMap = {
  body: ['body'],
  glass: ['glass'],
  details: ['rim_fl', 'rim_fr', 'rim_rl', 'rim_rr', 'trim'],
  wheels: { fl: 'wheel_fl', fr: 'wheel_fr', rl: 'wheel_rl', rr: 'wheel_rr' },
  steeringWheel: 'steering_wheel',
  lights: { head: ['lights'], tail: ['brakes'], indicators: ['ledsL', 'ledsR'] },
};

const FERRARI_MODEL = '/models/ferrari.glb';
const FERRARI_AO = { url: '/models/ferrari_ao.png', size: [0.655 * 4, 1.3 * 4] as [number, number] };

export const VEHICLES: VehicleConfig[] = [
  {
    id: 'argento',
    name: 'Argento GT',
    subtitle: 'Liquid Silver · Mid-engine Concept',
    swatch: '#c9ccd1',
    modelUrl: CAR_CONCEPT.url,
    paint: { color: '#c9cdd2', metalness: 0.85, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.03 },
    rimColor: '#1a1a1c',
    position: [-11, 0, -2],
    rotationY: 0.55,
    targetLength: CAR_CONCEPT.lengthMeters,
    modelYawOffset: 0,
    nodes: { body: [], glass: [], details: [] },
    model: CAR_CONCEPT,
    specs: [
      { label: 'Power', value: '570 hp' },
      { label: '0–100 km/h', value: '3.4 s' },
      { label: 'Top speed', value: '325 km/h' },
    ],
  },
  {
    id: 'rosso',
    name: 'Rosso Corsa',
    subtitle: 'Racing Red · Berlinetta',
    swatch: '#9b0f14',
    modelUrl: FERRARI_MODEL,
    ao: FERRARI_AO,
    paint: { color: '#8f0a10', metalness: 0.55, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.02 },
    rimColor: '#2a2a2c',
    position: [0, 0, -5.5],
    rotationY: -0.35,
    targetLength: 4.55,
    modelYawOffset: Math.PI,
    nodes: FERRARI_NODES,
    model: FERRARI_458,
    specs: [
      { label: 'Power', value: '605 hp' },
      { label: '0–100 km/h', value: '3.0 s' },
      { label: 'Top speed', value: '330 km/h' },
    ],
  },
  {
    id: 'nero',
    name: 'Nero Notte',
    subtitle: 'Midnight Black · Coupé',
    swatch: '#121214',
    modelUrl: FERRARI_MODEL,
    ao: FERRARI_AO,
    paint: { color: '#0c0c0e', metalness: 0.7, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.02 },
    rimColor: '#3a3a3d',
    position: [11, 0, -2],
    rotationY: -0.95,
    targetLength: 4.55,
    modelYawOffset: Math.PI,
    nodes: FERRARI_NODES,
    model: FERRARI_458,
    specs: [
      { label: 'Power', value: '562 hp' },
      { label: '0–100 km/h', value: '3.3 s' },
      { label: 'Top speed', value: '320 km/h' },
    ],
  },
];

/** The villa shows one car — Argento GT on its plinth in the middle of the hall. */
const VILLA_CARS: { id: string; position: Vec3; rotationY: number }[] = [{ id: 'argento', position: [...CAR_SPOT.position], rotationY: CAR_SPOT.rotationY }];

const villaCars = VILLA_CARS.map((p) => ({ ...VEHICLES.find((v) => v.id === p.id)!, position: p.position, rotationY: p.rotationY }));

/** The cars of the active venue, placed for it (the catalogue above holds the piazza layout). */
export const activeVehicles = (): VehicleConfig[] => (activeVenueId() === 'villa' ? villaCars : VEHICLES);

export const getVehicle = (id: string | null) => activeVehicles().find((v) => v.id === id) ?? null;
