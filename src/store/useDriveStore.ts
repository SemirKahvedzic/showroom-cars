import { create } from 'zustand';

export type DriveCamera = 'chase' | 'far' | 'cockpit' | 'hood';
export const DRIVE_CAMERAS: DriveCamera[] = ['chase', 'far', 'cockpit', 'hood'];
export const CAMERA_LABEL: Record<DriveCamera, string> = {
  chase: 'Chase',
  far: 'Chase far',
  cockpit: 'Cockpit',
  hood: 'Bonnet',
};

const BEST_KEY = 'aurum-drive-best';
const readBest = () => {
  try {
    const v = Number(window.localStorage.getItem(BEST_KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
};

interface DriveState {
  /** car model loaded and placed on the grid */
  ready: boolean;
  /** shaders compiled — rendering may start */
  warmedUp: boolean;
  paused: boolean;
  helpOpen: boolean;
  camera: DriveCamera;
  muted: boolean;
  headlights: boolean;
  /** traction + stability control */
  assists: boolean;
  /**
   * Touch devices: the car steers itself along the road and can't leave the asphalt —
   * the driver only works the throttle and brake pedals.
   */
  autoSteer: boolean;
  /** the co-driver (host) is speaking — the engine is lowered meanwhile */
  coachSpeaking: boolean;
  /** lap timing (seconds) */
  lapCount: number;
  lastLap: number | null;
  bestLap: number | null;
  /** last finished lap was a new best */
  newBest: boolean;
  /** incremented to request a reset to the grid / track */
  resetNonce: number;
  resetToGrid: boolean;

  setReady: (v: boolean) => void;
  setWarmedUp: (v: boolean) => void;
  setPaused: (v: boolean) => void;
  setHelpOpen: (v: boolean) => void;
  cycleCamera: () => void;
  toggleMute: () => void;
  toggleHeadlights: () => void;
  toggleAssists: () => void;
  setAutoSteer: (v: boolean) => void;
  setCoachSpeaking: (v: boolean) => void;
  finishLap: (time: number) => void;
  /** `grid`: back to the start; otherwise put the car back on track where it is */
  requestReset: (grid: boolean) => void;
  loadBest: () => void;
  resetSession: () => void;
}

export const useDriveStore = create<DriveState>((set) => ({
  ready: false,
  warmedUp: false,
  paused: false,
  helpOpen: false,
  camera: 'chase',
  muted: false,
  headlights: false,
  assists: true,
  autoSteer: false,
  coachSpeaking: false,
  lapCount: 0,
  lastLap: null,
  bestLap: null,
  newBest: false,
  resetNonce: 0,
  resetToGrid: true,

  setReady: (ready) => set({ ready }),
  setWarmedUp: (warmedUp) => set({ warmedUp }),
  setPaused: (paused) => set({ paused }),
  setHelpOpen: (helpOpen) => set({ helpOpen }),
  cycleCamera: () => set((s) => ({ camera: DRIVE_CAMERAS[(DRIVE_CAMERAS.indexOf(s.camera) + 1) % DRIVE_CAMERAS.length] })),
  toggleMute: () => set((s) => ({ muted: !s.muted })),
  toggleHeadlights: () => set((s) => ({ headlights: !s.headlights })),
  toggleAssists: () => set((s) => ({ assists: !s.assists })),
  setAutoSteer: (autoSteer) => set({ autoSteer }),
  setCoachSpeaking: (coachSpeaking) => set({ coachSpeaking }),
  finishLap: (time) =>
    set((s) => {
      const newBest = s.bestLap === null || time < s.bestLap;
      if (newBest) {
        try {
          window.localStorage.setItem(BEST_KEY, String(time));
        } catch {
          /* storage unavailable — best lap stays in memory */
        }
      }
      return { lapCount: s.lapCount + 1, lastLap: time, bestLap: newBest ? time : s.bestLap, newBest };
    }),
  requestReset: (grid) => set((s) => ({ resetNonce: s.resetNonce + 1, resetToGrid: grid })),
  loadBest: () => set({ bestLap: readBest() }),
  resetSession: () =>
    set({ ready: false, warmedUp: false, paused: false, helpOpen: false, lapCount: 0, lastLap: null, newBest: false }),
}));

/**
 * High-frequency telemetry written by the simulation every frame and read by the
 * HUD's own animation loop (kept out of React state to avoid 60 Hz re-renders).
 */
export const telemetry = {
  speedKmh: 0,
  rpm: 0,
  gear: 1,
  /** current lap time (s); null before the first crossing of the start line */
  lapTime: null as number | null,
  wrongWay: false,
  offTrack: false,
  /** traction / stability control intervening */
  assist: false,
  /** 0…1 lap progress */
  progress: 0,
  /** car position on the track map (x, z) and heading */
  x: 0,
  z: 0,
  heading: 0,
};
