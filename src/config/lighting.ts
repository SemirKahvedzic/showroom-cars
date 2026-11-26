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
 * Open-air piazza at sunset (default). Sky: Poly Haven "belfast_sunset_puresky" — a
 * pure sky (no ground, no objects), pink-grey clouds with the sun on the horizon.
 * The sun keeps its world azimuth/elevation (shadows unchanged); the panorama is
 * rotated so its glow sits behind it. Interior-only fields are unused here.
 */
export const PIAZZA_SUNSET: LightingPreset = {
  id: 'piazza-sunset',
  label: 'Piazza Sunset',
  sky: {
    hdri: '/hdri/belfast_sunset_puresky_1k.hdr',
    backdrop: '/hdri/belfast_sunset_puresky_bg.jpg',
    // u: the sun's peak in the HDR (0.605); v kept a little above the horizon for long, soft shadows
    sunUV: [0.605, 0.47],
    sunAzimuthDeg: -128,
    backgroundIntensity: 1.0,
    // this sky's upper hemisphere is ~1.64× brighter than the previous HDRI: scaled to keep the same ambient level
    environmentIntensity: 0.76,
    hazeColor: '#ad9aa6', // lilac-warm, like the horizon band of this sky
    skyReflectionIntensity: 1,
  },
  sun: { color: '#ffc896', intensity: 3.6, shadowMapSize: 4096 },
  hemisphere: { sky: '#eedad8', ground: '#7a6450', intensity: 0.9 },
  led: { color: '#ffd29c', intensity: 5 },
  carSpot: { color: '#fff1de', intensity: 0, angle: 0.6, penumbra: 0.7 },
  lamps: { color: '#ffb466', intensity: 1.2 },
  bloom: { intensity: 0.4, threshold: 1.15 },
  platformLed: 0,
  interior: { ceilingGlow: '#000000', panelIntensity: 0, fill: 0 },
  exterior: { visible: true, envIntensity: 1, dim: 1, hillBase: '#3b3a4a', hillTop: '#6a5f70' },
  glass: { reflection: '#16181b', opacity: 0.16 },
};

/**
 * The villa above the sea: the same sunset sky, the sun going down over the sea in
 * front of the house (+Z, a little to the right), shining low through the glass
 * front deep into the hall. A brighter ground bounce off the travertine terrace.
 */
export const VILLA_SUNSET: LightingPreset = {
  ...PIAZZA_SUNSET,
  id: 'villa-sunset',
  label: 'Villa Sunset',
  sky: { ...PIAZZA_SUNSET.sky, sunAzimuthDeg: 72, hazeColor: '#b4a3b0', environmentIntensity: 0.55 },
  hemisphere: { sky: '#f2cdb4', ground: '#8a735e', intensity: 0.6 },
  bloom: { intensity: 0.3, threshold: 1.25 },
};

export const LIGHTING_PRESETS: LightingPreset[] = [PIAZZA_SUNSET, VILLA_SUNSET];
export const DEFAULT_PRESET = PIAZZA_SUNSET;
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
