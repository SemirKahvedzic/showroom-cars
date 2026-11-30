import { create } from 'zustand';
import { DEFAULT_PRESET } from '@/config/lighting';
import { setActiveVenueId, type VenueId } from '@/config/venueState';
import { VENUES } from '@/config/venues';
import type { QualitySetting, QualityTier } from '@/config/quality';
import type { PartId } from '@/config/carModel';

export type IndicatorMode = 'off' | 'left' | 'right';
export type CarLight = 'headlights' | 'taillights' | 'dashboard' | 'cabin';

/** Per-vehicle interaction state (isolated per car id; survives camera mode changes). */
export interface CarState {
  parts: Partial<Record<PartId, boolean>>;
  headlights: boolean;
  taillights: boolean;
  dashboard: boolean;
  cabin: boolean;
  /** Selected turn signal. While hazard is on, both sides blink; turning hazard off restores this. */
  indicator: IndicatorMode;
  hazard: boolean;
  /** Steering target, −1 (full right) … 0 … +1 (full left). */
  steer: number;
}

export const defaultCarState = (): CarState => ({
  parts: {},
  headlights: false,
  taillights: false,
  dashboard: false,
  cabin: false,
  indicator: 'off',
  hazard: false,
  steer: 0,
});

/**
 * explore    – first-person WASD walk + mouse look
 * inspect    – orbit around the selected vehicle
 * transition – camera is flying between poses (no user camera input)
 * (Phase 2 will add 'interior'.)
 */
export type CameraMode = 'explore' | 'inspect' | 'transition' | 'interior';

export type CameraCommand =
  | { kind: 'inspect'; id: string; nonce: number }
  | { kind: 'explore'; nonce: number }
  | { kind: 'reset'; nonce: number }
  | { kind: 'enterCar'; id: string; nonce: number }
  | { kind: 'exitCar'; nonce: number }
  /** walk (fly) the visitor to a spot on the square, looking at a target (guided tour) */
  | { kind: 'goto'; position: [number, number, number]; target: [number, number, number]; nonce: number };

export type VehicleStatus = 'loading' | 'ready' | 'proxy';

/** How the visitor walks on a desktop: WASD keys (+ mouse-look) or click the ground to walk there. */
export type WalkDesktop = 'keys' | 'point';
/** How the visitor walks on a touch device (phone / iPad): on-screen joystick or tap the ground to walk there. */
export type WalkTouch = 'joystick' | 'point';

const WALK_KEY = 'solare.walk';
function saveWalk(w: { walkDesktop: WalkDesktop; walkTouch: WalkTouch }) {
  try {
    localStorage.setItem(WALK_KEY, JSON.stringify(w));
  } catch {
    /* private mode / storage blocked: the choice just isn't remembered */
  }
}

interface ShowroomState {
  /** which venue is shown: the open-air piazza or the villa on the cliff */
  venue: VenueId;
  /** switch venue: places its cars / art / visitors and starts a fresh session (the scene reloads) */
  setVenue: (v: VenueId) => void;
  mode: CameraMode;
  selectedId: string | null;
  hoveredId: string | null;
  pointerLocked: boolean;
  helpOpen: boolean;
  sceneReady: boolean;
  /** Image-based lighting applied (HDR loaded + interior environment captured). */
  lightingReady: boolean;
  /** Auto quality has picked the starting tier (FPS measured behind the loader). */
  perfCalibrated: boolean;
  /** All shaders compiled — the scene can be revealed without pop-in. */
  warmedUp: boolean;
  lightingPresetId: string;
  vehicleStatus: Record<string, VehicleStatus>;
  assetErrors: string[];
  cameraCommand: CameraCommand | null;
  quality: QualitySetting;
  /** Tier chosen by the performance monitor while quality === 'auto'. */
  autoTier: QualityTier;
  /** Car the walker is standing near and looking at (explore mode). */
  nearbyCarId: string | null;
  setNearby: (id: string | null) => void;
  /** Car the camera is inside (interior mode or entering/exiting). */
  occupiedCarId: string | null;
  cars: Record<string, CarState>;
  /** Art piece the walker is standing at and looking at (open-air gallery). */
  nearbyArtId: string | null;
  setNearbyArt: (id: string | null) => void;
  /** Art piece whose details panel is open. */
  artPanelId: string | null;
  openArt: (id: string | null) => void;
  /** The centred 3D viewer (rotate / zoom a car or an artwork on its own). */
  viewer: ViewerTarget | null;
  openViewer: (v: ViewerTarget | null) => void;
  /** The host (3D figure walking with the visitor) is saying a line: she gestures while it is typed. */
  hostSpeaking: boolean;
  setHostSpeaking: (v: boolean) => void;
  /** Car the user asked to test-drive; the HUD navigates to the track. */
  driveRequest: string | null;
  requestDrive: (id: string) => void;
  /** walking style per device class (chosen in the walk menu, remembered in this browser) */
  walkDesktop: WalkDesktop;
  walkTouch: WalkTouch;
  setWalkDesktop: (w: WalkDesktop) => void;
  setWalkTouch: (w: WalkTouch) => void;
  /** read the remembered walking style (called once on the client after mount) */
  loadWalk: () => void;

  // actions
  enterCar: (id: string) => void;
  exitCar: () => void;
  setOccupiedCar: (id: string | null) => void;
  togglePart: (carId: string, part: PartId, open?: boolean) => void;
  toggleLight: (carId: string, light: CarLight, on?: boolean) => void;
  setIndicator: (carId: string, mode: IndicatorMode) => void;
  toggleHazard: (carId: string) => void;
  signalsOff: (carId: string) => void;
  setSteer: (carId: string, steer: number) => void;
  resetCar: (carId: string) => void;
  setQuality: (q: QualitySetting) => void;
  setAutoTier: (t: QualityTier) => void;
  inspectVehicle: (id: string) => void;
  exploreMode: () => void;
  resetCamera: () => void;
  gotoView: (position: [number, number, number], target: [number, number, number]) => void;
  setMode: (mode: CameraMode) => void;
  setHovered: (id: string | null) => void;
  setPointerLocked: (v: boolean) => void;
  setHelpOpen: (v: boolean) => void;
  setSceneReady: (v: boolean) => void;
  setLightingReady: (v: boolean) => void;
  setWarmedUp: (v: boolean) => void;
  setPerfCalibrated: (v: boolean) => void;
  /** Clears per-visit runtime state when the showroom unmounts (leaving to the homepage). */
  resetSession: () => void;
  setVehicleStatus: (id: string, s: VehicleStatus) => void;
  reportAssetError: (msg: string) => void;
}

let nonce = 0;

/** State of a fresh visit (entering the showroom or switching venue). */
const freshSession = (): Partial<ShowroomState> => ({
      mode: 'explore',
      selectedId: null,
      hoveredId: null,
      nearbyCarId: null,
      occupiedCarId: null,
      pointerLocked: false,
      sceneReady: false,
      lightingReady: false,
      warmedUp: false,
      perfCalibrated: false,
      vehicleStatus: {},
      assetErrors: [],
      cameraCommand: null,
      driveRequest: null,
      nearbyArtId: null,
      artPanelId: null,
      viewer: null,
    });

export type ViewerTarget = { kind: 'car' | 'art'; id: string };

export const useShowroomStore = create<ShowroomState>((set) => ({
  venue: 'piazza',
  setVenue: (venue) => {
    setActiveVenueId(venue);
    set({ venue, lightingPresetId: VENUES[venue].preset.id, ...freshSession() });
  },
  mode: 'explore',
  selectedId: null,
  hoveredId: null,
  pointerLocked: false,
  helpOpen: false,
  sceneReady: false,
  lightingReady: false,
  warmedUp: false,
  perfCalibrated: false,
  lightingPresetId: DEFAULT_PRESET.id,
  vehicleStatus: {},
  assetErrors: [],
  cameraCommand: null,
  quality: 'auto',
  autoTier: 'high',
  occupiedCarId: null,
  nearbyCarId: null,
  setNearby: (nearbyCarId) => set({ nearbyCarId }),
  cars: {},
  driveRequest: null,
  requestDrive: (driveRequest) => set({ driveRequest }),
  hostSpeaking: false,
  setHostSpeaking: (hostSpeaking) => set({ hostSpeaking }),
  walkDesktop: 'keys',
  walkTouch: 'joystick',
  setWalkDesktop: (walkDesktop) =>
    set((st) => {
      saveWalk({ walkDesktop, walkTouch: st.walkTouch });
      return { walkDesktop };
    }),
  setWalkTouch: (walkTouch) =>
    set((st) => {
      saveWalk({ walkDesktop: st.walkDesktop, walkTouch });
      return { walkTouch };
    }),
  loadWalk: () => {
    try {
      const w = JSON.parse(localStorage.getItem(WALK_KEY) ?? 'null') as { walkDesktop?: string; walkTouch?: string } | null;
      if (!w) return;
      set({
        walkDesktop: w.walkDesktop === 'point' ? 'point' : 'keys',
        walkTouch: w.walkTouch === 'point' ? 'point' : 'joystick',
      });
    } catch {
      /* nothing remembered */
    }
  },
  nearbyArtId: null,
  setNearbyArt: (nearbyArtId) => set({ nearbyArtId }),
  artPanelId: null,
  openArt: (artPanelId) => set({ artPanelId }),
  viewer: null,
  openViewer: (viewer) => set({ viewer }),

  enterCar: (id) => set({ selectedId: id, cameraCommand: { kind: 'enterCar', id, nonce: ++nonce } }),
  exitCar: () => set({ cameraCommand: { kind: 'exitCar', nonce: ++nonce } }),
  setOccupiedCar: (occupiedCarId) => set({ occupiedCarId }),
  togglePart: (carId, part, open) =>
    set((st) => {
      const car = st.cars[carId] ?? defaultCarState();
      const next = open ?? !car.parts[part];
      return { cars: { ...st.cars, [carId]: { ...car, parts: { ...car.parts, [part]: next } } } };
    }),
  toggleLight: (carId, light, on) =>
    set((st) => {
      const car = st.cars[carId] ?? defaultCarState();
      return { cars: { ...st.cars, [carId]: { ...car, [light]: on ?? !car[light] } } };
    }),
  setIndicator: (carId, mode) =>
    set((st) => {
      const car = st.cars[carId] ?? defaultCarState();
      // pressing the active side again cancels it
      const indicator = car.indicator === mode ? 'off' : mode;
      return { cars: { ...st.cars, [carId]: { ...car, indicator } } };
    }),
  toggleHazard: (carId) =>
    set((st) => {
      const car = st.cars[carId] ?? defaultCarState();
      return { cars: { ...st.cars, [carId]: { ...car, hazard: !car.hazard } } };
    }),
  signalsOff: (carId) =>
    set((st) => {
      const car = st.cars[carId] ?? defaultCarState();
      return { cars: { ...st.cars, [carId]: { ...car, indicator: 'off', hazard: false } } };
    }),
  setSteer: (carId, steer) =>
    set((st) => {
      const car = st.cars[carId] ?? defaultCarState();
      return { cars: { ...st.cars, [carId]: { ...car, steer: Math.max(-1, Math.min(1, steer)) } } };
    }),
  resetCar: (carId) => set((st) => ({ cars: { ...st.cars, [carId]: defaultCarState() } })),

  setQuality: (quality) => set({ quality }),
  setAutoTier: (autoTier) => set({ autoTier }),
  inspectVehicle: (id) => set({ selectedId: id, cameraCommand: { kind: 'inspect', id, nonce: ++nonce } }),
  exploreMode: () => set({ selectedId: null, cameraCommand: { kind: 'explore', nonce: ++nonce } }),
  resetCamera: () => set({ selectedId: null, cameraCommand: { kind: 'reset', nonce: ++nonce } }),
  gotoView: (position, target) => set({ selectedId: null, artPanelId: null, cameraCommand: { kind: 'goto', position, target, nonce: ++nonce } }),
  setMode: (mode) => set({ mode }),
  setHovered: (hoveredId) => set({ hoveredId }),
  setPointerLocked: (pointerLocked) => set({ pointerLocked }),
  setHelpOpen: (helpOpen) => set({ helpOpen }),
  setSceneReady: (sceneReady) => set({ sceneReady }),
  setLightingReady: (lightingReady) => set({ lightingReady }),
  setWarmedUp: (warmedUp) => set({ warmedUp }),
  setPerfCalibrated: (perfCalibrated) => set({ perfCalibrated }),
  resetSession: () => set({ ...freshSession() }),
  setVehicleStatus: (id, s) => set((st) => ({ vehicleStatus: { ...st.vehicleStatus, [id]: s } })),
  reportAssetError: (msg) =>
    set((st) => (st.assetErrors.includes(msg) ? st : { assetErrors: [...st.assetErrors, msg] })),
}));

/** Stable selector helper: interaction state of one car (default when untouched). */
const DEFAULT_CAR = defaultCarState();
export const selectCar = (id: string | null) => (s: ShowroomState) => (id && s.cars[id]) || DEFAULT_CAR;

/** Car whose controls/hotspots are active: nearby car while walking, selected car otherwise. */
export const selectFocusCar = (s: ShowroomState): string | null =>
  s.mode === 'explore' ? s.nearbyCarId : s.mode === 'inspect' ? s.selectedId : null;

export const selectTier = (s: Pick<ShowroomState, 'quality' | 'autoTier'>): QualityTier =>
  s.quality === 'auto' ? s.autoTier : s.quality;
