/** Render quality tiers. 'auto' starts at high and steps down when FPS is low. */
export type QualitySetting = 'auto' | 'high' | 'balanced' | 'performance';
export type QualityTier = Exclude<QualitySetting, 'auto'>;

export interface QualityProfile {
  label: string;
  /** Device-pixel-ratio cap. */
  maxDpr: number;
  /** Floor reflection render-target size; 0 disables real-time reflections. */
  reflectionResolution: number;
  postprocessing: boolean;
  multisampling: number;
  /** Screen-space ambient occlusion (N8AO); null = off. Requires postprocessing. */
  ao: { quality: 'low' | 'medium' | 'high'; halfRes: boolean } | null;
}

export const QUALITY: Record<QualityTier, QualityProfile> = {
  high: { label: 'High', maxDpr: 1.5, reflectionResolution: 512, postprocessing: true, multisampling: 4, ao: { quality: 'medium', halfRes: false } },
  balanced: { label: 'Balanced', maxDpr: 1, reflectionResolution: 256, postprocessing: true, multisampling: 0, ao: { quality: 'low', halfRes: true } },
  performance: { label: 'Performance', maxDpr: 0.85, reflectionResolution: 0, postprocessing: false, multisampling: 0, ao: null },
};

export const TIER_ORDER: QualityTier[] = ['high', 'balanced', 'performance'];
