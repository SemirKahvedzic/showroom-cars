'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useShowroomStore } from '@/store/useShowroomStore';

const touchQuery = () => window.matchMedia('(pointer: coarse)');
const portraitQuery = () => window.matchMedia('(orientation: portrait)');
const sub = (q: () => MediaQueryList) => (cb: () => void) => {
  const mq = q();
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
const subTouch = sub(touchQuery);
const subPortrait = sub(portraitQuery);

type LockableOrientation = ScreenOrientation & { lock?: (o: 'landscape') => Promise<void> };

/**
 * Some mobile browsers never settle these promises (orientation.lock() in
 * particular can hang even though the screen did rotate), so never wait longer
 * than `ms` for them.
 */
const settleWithin = <T,>(p: Promise<T> | undefined, ms: number) =>
  Promise.race([p, new Promise<void>((resolve) => setTimeout(resolve, ms))]);

/** Enters fullscreen and locks landscape where the platform allows it. */
export async function goImmersive() {
  try {
    if (!document.fullscreenElement) await settleWithin(document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }), 1500);
  } catch {
    return false; // needs a user gesture
  }
  try {
    await settleWithin((screen.orientation as LockableOrientation | undefined)?.lock?.('landscape'), 1500);
  } catch {
    /* iOS / desktop: lock unsupported — the rotate overlay still enforces landscape */
  }
  return true;
}

/**
 * Mobile rules: landscape only, fullscreen as soon as the showroom has loaded.
 * Browsers only allow fullscreen from a user gesture, so after loading we try
 * immediately and otherwise enter fullscreen on the very first touch anywhere.
 */
export function MobileGate() {
  const isTouch = useSyncExternalStore(subTouch, () => touchQuery().matches, () => false);
  const portrait = useSyncExternalStore(subPortrait, () => portraitQuery().matches, () => false);
  const ready = useShowroomStore((s) => s.sceneReady);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!isTouch || !ready) return;
    let cancelled = false;
    goImmersive().then((ok) => {
      if (!ok && !cancelled) setArmed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [isTouch, ready]);

  useEffect(() => {
    if (!armed) return;
    const onFirstTouch = () => {
      void goImmersive().then((ok) => ok && setArmed(false));
    };
    window.addEventListener('pointerup', onFirstTouch, { capture: true });
    return () => window.removeEventListener('pointerup', onFirstTouch, { capture: true });
  }, [armed]);

  // phones must be in landscape; tablets (shorter side ≥ 600 px) may stay in portrait
  const isPhone = typeof window !== 'undefined' && Math.min(window.screen.width, window.screen.height) < 600;
  if (!isTouch || !portrait || !isPhone) return null;
  return (
    <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-5 bg-[#0b0a09] text-white/80" role="alert">
      <svg viewBox="0 0 64 64" width="72" height="72" fill="none" stroke="currentColor" strokeWidth="2" className="animate-[spin_2.4s_ease-in-out_infinite] text-[var(--accent)]" aria-hidden>
        <rect x="20" y="8" width="24" height="48" rx="4" />
        <path d="M30 50h4" />
      </svg>
      <p className="text-[12px] tracking-[0.3em]">ROTATE TO LANDSCAPE</p>
    </div>
  );
}
