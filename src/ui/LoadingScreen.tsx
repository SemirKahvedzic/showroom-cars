'use client';
import { useEffect, useState } from 'react';
import { useProgress } from '@react-three/drei';
import { useShowroomStore } from '@/store/useShowroomStore';
import { LogoMark } from './icons';

/** Full-screen loader driven by three's DefaultLoadingManager (via drei useProgress). */
export function LoadingScreen() {
  const { progress, active, item, errors } = useProgress();
  // reveal only when geometry, lighting, compiled shaders and the quality tier are all ready
  const sceneReady = useShowroomStore((s) => s.sceneReady && s.lightingReady && s.warmedUp && s.perfCalibrated);
  const lit = useShowroomStore((s) => s.lightingReady);
  const warmed = useShowroomStore((s) => s.warmedUp);
  const [hidden, setHidden] = useState(false);
  const done = sceneReady && !active && progress >= 100;

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setHidden(true), 900);
    return () => clearTimeout(t);
  }, [done]);

  if (hidden) return null;
  const pct = Math.round(done ? 100 : Math.min(99, progress));
  const file = item?.split('/').pop();

  return (
    <div
      className={`pointer-events-auto fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0b0a09] transition-opacity duration-700 ${
        done ? 'opacity-0' : 'opacity-100'
      }`}
      role="status"
      aria-live="polite"
    >
      <LogoMark className="mb-5 text-[var(--accent)]" width={84} height={32} />
      <div className="text-sm tracking-[0.5em] text-white/90">SOLARE</div>
      <div className="mt-1 text-[10px] tracking-[0.35em] text-white/45">SUPERCARS · ART · GOLDEN HOUR</div>
      <div className="mt-10 h-px w-64 overflow-hidden bg-white/10">
        <div className="h-full bg-[var(--accent)] transition-[width] duration-300" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-3 flex w-64 justify-between text-[11px] text-white/45">
        <span className="truncate pr-4">{done ? 'Ready' : active && file ? `Loading ${file}` : progress >= 100 ? (warmed && lit ? 'Tuning for your device' : lit ? 'Preparing materials' : 'Lighting the showroom') : 'Preparing showroom'}</span>
        <span className="tabular-nums">{pct}%</span>
      </div>
      {errors.length > 0 && (
        <div className="mt-4 max-w-sm text-center text-[11px] text-amber-300/80">
          {errors.length} asset{errors.length > 1 ? 's' : ''} failed — fallbacks will be used.
        </div>
      )}
    </div>
  );
}
