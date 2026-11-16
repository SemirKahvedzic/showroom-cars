/**
 * Lighting presets are pure data so later phases (and the Phase 4 editor) can
 * add/modify presets without touching scene code.
 */
export interface LightingPreset {
  id: string;
  label: string;
  sky: {
    /** HDR used for image based lighting and reflections. */
    hdri: string;
    /** LDR equirect used as the visible exterior backdrop (sharper than the 1k HDR). */
    backdrop: string;
    /** Sun position inside the panorama (equirect UV, measured from the image). */
    sunUV: [number, number];
    /** World azimuth (deg) the sun should appear at. 0 = +X, -90 = -Z (back facade). */
    sunAzimuthDeg: number;
    backgroundIntensity: number;
    environmentIntensity: number;
    /** Brightness of the sky inside reflections/IBL relative to the backdrop. */
    skyReflectionIntensity: number;
    /** Distance haze color, matched to the panorama horizon. */
    hazeColor: string;
  };
  sun: { color: string; intensity: number; shadowMapSize: number };
  hemisphere: { sky: string; ground: string; intensity: number };
  led: { color: string; intensity: number };
  /** Multiplier for the display-platform LED edge + floor glow. */
  platformLed: number;
  carSpot: { color: string; intensity: number; angle: number; penumbra: number };
  lamps: { color: string; intensity: number };
  bloom: { intensity: number; threshold: number };
  /** Interior brightness: virtual-room IBL (ceiling glow + light panels). */
  interior: { ceilingGlow: string; panelIntensity: number; fill: number };
  /** Exterior look (night → dark): IBL share on exterior materials + hill colours. */
  /** visible=false: nothing is rendered beyond the glass (black void; only interior reflections). */
  exterior: { visible: boolean; envIntensity: number; dim: number; hillBase: string; hillTop: string };
  /** Showroom glass: tint of the interior reflection layer (brighter = more mirror-like). */
  glass: { reflection: string; opacity: number };
}

export const GOLDEN_HOUR: LightingPreset = {
  id: 'golden-hour',
  label: 'Golden Hour',
  sky: {
    hdri: '/hdri/sunset_fairway_1k.hdr',
    backdrop: '/hdri/sunset_fairway_bg.jpg',
    sunUV: [0.564, 0.426],
    sunAzimuthDeg: -116,
    backgroundIntensity: 1.0,
    environmentIntensity: 1.0,
    hazeColor: '#7d7380',
    skyReflectionIntensity: 0.3,
  },
  sun: { color: '#ffb06a', intensity: 1.45, shadowMapSize: 2048 },
  hemisphere: { sky: '#ffd8b0', ground: '#2b2622', intensity: 0.2 },
  led: { color: '#ffc98a', intensity: 5 },
  carSpot: { color: '#fff1de', intensity: 45, angle: 0.62, penumbra: 0.75 },
  lamps: { color: '#ffb466', intensity: 1.2 },
  bloom: { intensity: 0.45, threshold: 1.25 },
  platformLed: 1,
  interior: { ceilingGlow: '#0f0e0d', panelIntensity: 0, fill: 0 },
  exterior: { visible: true, envIntensity: 1, dim: 1, hillBase: '#3b3a4a', hillTop: '#6a5f70' },
  glass: { reflection: '#16181b', opacity: 0.16 },
};

/**
 * Default: evening showroom. Bright warm interior, dark exterior (moonlit golf
 * course), glass mirrors the lit interior the way real glazing does at night.
 */
export const NIGHT: LightingPreset = {
  id: 'night',
  label: 'Night',
  sky: {
    hdri: '/hdri/moonlit_golf_1k.hdr',
    backdrop: '/hdri/moonlit_golf_bg.jpg',
    sunUV: [0.551, 0.266],
    sunAzimuthDeg: -120,
    backgroundIntensity: 0.04, // outside visibility 0.04
    environmentIntensity: 1.6,
    hazeColor: '#020306',
    skyReflectionIntensity: 0, // no outside light in reflections either
  },
  sun: { color: '#9db2ff', intensity: 0, shadowMapSize: 2048 },
  hemisphere: { sky: '#ffe2c0', ground: '#3a2f26', intensity: 1.05 },
  led: { color: '#ffd29c', intensity: 7 },
  carSpot: { color: '#fff3e2', intensity: 30, angle: 0.62, penumbra: 0.7 },
  lamps: { color: '#ffb466', intensity: 2.2 },
  bloom: { intensity: 0.55, threshold: 1.2 },
  platformLed: 0.5, // podium lighting at 50 %
  interior: { ceilingGlow: '#3a3229', panelIntensity: 3.5, fill: 1 },
  // everything beyond the glass at 0.04: backdrop, materials, IBL share, outdoor lamps
  exterior: { visible: true, envIntensity: 0.04, dim: 0.04, hillBase: '#07080c', hillTop: '#10131c' },
  // sRGB #55575b ≈ 9 % linear reflectance: subtle interior reflections on the glazing
  glass: { reflection: '#55575b', opacity: 0.1 },
};

export const LIGHTING_PRESETS: LightingPreset[] = [NIGHT, GOLDEN_HOUR];
export const DEFAULT_PRESET = NIGHT;
export const getPreset = (id: string) => LIGHTING_PRESETS.find((p) => p.id === id) ?? DEFAULT_PRESET;

/** Converts panorama sun UV + desired world azimuth into env rotation and sun direction. */
export function solveSky(preset: LightingPreset) {
  const [u, v] = preset.sky.sunUV;
  // three.js equirect convention: u = atan2(dir.z, dir.x) / 2π + 0.5
  const panoAzimuth = (u - 0.5) * Math.PI * 2;
  const elevation = (0.5 - v) * Math.PI;
  const desired = (preset.sky.sunAzimuthDeg * Math.PI) / 180;
  const rotationY = panoAzimuth - desired;
  const dir: [number, number, number] = [
    Math.cos(desired) * Math.cos(elevation),
    Math.sin(elevation),
    Math.sin(desired) * Math.cos(elevation),
  ];
  return { rotationY, sunDirection: dir, elevation };
}
