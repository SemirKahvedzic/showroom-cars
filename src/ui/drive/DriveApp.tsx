'use client';
import dynamic from 'next/dynamic';
import { useEffect, useSyncExternalStore } from 'react';
import { useDriveStore } from '@/store/useDriveStore';
import { MobileGate } from '../MobileGate';
import { DriveHUD, DriveLoading } from './DriveHUD';

// WebGL scene is client-only.
const DriveExperience = dynamic(() => import('@/scene/drive/DriveExperience'), { ssr: false });

const noopSubscribe = () => () => undefined;
const hasWebGL2 = () => {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
};

export function DriveApp() {
  const supported = useSyncExternalStore<boolean | null>(noopSubscribe, hasWebGL2, () => null);

  useEffect(() => {
    const st = useDriveStore.getState();
    st.loadBest();
    // phones / tablets: pedals only, the car steers itself and stays on the road
    st.setAutoSteer(window.matchMedia('(pointer: coarse)').matches);
    // first visit: show the controls card once the car is on the grid
    st.setHelpOpen(true);
    return () => useDriveStore.getState().resetSession();
  }, []);

  if (supported === false) {
    return (
      <main className="flex h-dvh items-center justify-center bg-[#0b0a09] p-6 text-center text-white/80">
        <p className="text-sm text-white/55">The test drive requires WebGL 2. Please use a recent browser with hardware acceleration enabled.</p>
      </main>
    );
  }

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#0b0a09]">
      <div className="absolute inset-0">{supported && <DriveExperience />}</div>
      <DriveHUD />
      <DriveLoading />
      <MobileGate />
    </main>
  );
}
