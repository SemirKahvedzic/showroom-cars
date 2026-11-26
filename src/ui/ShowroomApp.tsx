'use client';
import dynamic from 'next/dynamic';
import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import type { VenueId } from '@/config/venueState';
import { useShowroomStore } from '@/store/useShowroomStore';
import { HUD } from './HUD';
import { LoadingScreen } from './LoadingScreen';
import { MobileGate } from './MobileGate';

// WebGL scene is client-only.
const Experience = dynamic(() => import('@/scene/Experience'), { ssr: false });

let webgl2: boolean | undefined;
function hasWebGL2() {
  if (webgl2 === undefined) {
    try {
      webgl2 = !!document.createElement('canvas').getContext('webgl2');
    } catch {
      webgl2 = false;
    }
  }
  return webgl2;
}
const noopSubscribe = () => () => undefined;

/** The showroom app for one venue: /showroom (the piazza) or /villa. */
export function ShowroomApp({ venue = 'piazza' }: { venue?: VenueId }) {
  // null during SSR, true/false once on the client
  const supported = useSyncExternalStore<boolean | null>(noopSubscribe, hasWebGL2, () => null);
  // place this venue's cars, art and visitors before the 3D scene mounts (it mounts once WebGL is confirmed)
  const ready = useShowroomStore((s) => s.venue === venue);
  useLayoutEffect(() => {
    useShowroomStore.getState().setVenue(venue);
  }, [venue]);
  // a fresh session every time the showroom is entered (e.g. after visiting the homepage)
  useEffect(() => () => useShowroomStore.getState().resetSession(), []);

  if (supported === false) {
    return (
      <main className="flex h-dvh items-center justify-center bg-[#0b0a09] p-6 text-center text-white/80">
        <div>
          <h1 className="text-lg tracking-[0.3em]">VILLA OPEN-AIR SHOWROOM</h1>
          <p className="mt-3 text-sm text-white/55">This experience requires WebGL 2. Please use a recent desktop browser with hardware acceleration enabled.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#0b0a09]">
      <div className="absolute inset-0">{supported && ready && <Experience key={venue} />}</div>
      <HUD />
      <LoadingScreen />
      <MobileGate />
    </main>
  );
}
