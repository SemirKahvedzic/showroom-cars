'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { VenueId } from '@/config/venueState';
import { audioProximity } from '@/scene/audioProximity';
import { Ambience, type WindLevel } from './ambient';

const KEY = 'solare.ambient';

/** A light breeze in the piazza; a little more wind up on the cliff at the villa. */
const LEVELS: Record<VenueId, WindLevel> = {
  piazza: { volume: 0.06, gustiness: 0.55 },
  villa: { volume: 0.08, gustiness: 0.75 },
};

/**
 * Background sound while the visitor is in a venue: the wind, and the piazza
 * fountain's running water, louder the nearer you are. It starts with the first
 * click or key press (browser autoplay rule), pauses while the tab is hidden,
 * and the visitor's on/off choice is remembered.
 */
export function useAmbientWind(venue: VenueId) {
  // on by default; the remembered choice is read after mount (the HUD is also rendered on the server)
  const [on, setOn] = useState(true);
  const windRef = useRef<Ambience | null>(null);
  const gesture = useRef(false);
  const onRef = useRef(on);

  // one wind per mounted HUD
  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === 'off') {
        onRef.current = false;
        // eslint-disable-next-line react-hooks/set-state-in-effect -- browser storage is only readable after mount
        setOn(false);
      }
    } catch {
      /* storage blocked: stays on */
    }
    const w = new Ambience(LEVELS[venue]);
    windRef.current = w;
    // the fountain's loudness and side follow the visitor (written by the scene every frame)
    const ear = setInterval(() => w.setFountain(audioProximity.fountain, audioProximity.fountainPan), 100);
    const play = () => {
      if (gesture.current && onRef.current && document.visibilityState === 'visible') w.start();
      else w.stop();
    };
    const unlock = () => {
      gesture.current = true;
      play();
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    document.addEventListener('visibilitychange', play);
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      document.removeEventListener('visibilitychange', play);
      clearInterval(ear);
      w.dispose();
      windRef.current = null;
    };
    // the level follows the venue below without rebuilding the sound
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    windRef.current?.setLevel(LEVELS[venue]);
  }, [venue]);

  const toggle = useCallback(() => {
    const next = !onRef.current;
    onRef.current = next;
    setOn(next);
    try {
      localStorage.setItem(KEY, next ? 'on' : 'off');
    } catch {
      /* not remembered */
    }
    const w = windRef.current;
    if (!w) return;
    if (next) {
      gesture.current = true; // toggling is itself a click / key press
      w.start();
    } else w.stop();
  }, []);

  return { on, toggle };
}
