import { TRACK } from '@/config/drive';
import { Track } from './track';

let shared: Track | null = null;
/** The test track, built once per page load (pure data, shared by the scene and the HUD map). */
export const getTrack = () => (shared ??= new Track(TRACK));
