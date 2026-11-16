import { getPreset } from '@/config/lighting';
import { useShowroomStore } from '@/store/useShowroomStore';

/** Active lighting preset (reactive). */
export const usePreset = () => getPreset(useShowroomStore((s) => s.lightingPresetId));
