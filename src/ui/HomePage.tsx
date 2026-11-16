'use client';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LogoMark } from './icons';
import { goImmersive } from './MobileGate';

/** Heavy showroom assets, fetched in the background while the visitor is on the homepage. */
const PREFETCH = [
  '/hdri/moonlit_golf_1k.hdr',
  '/hdri/moonlit_golf_bg.jpg',
  '/models/carconcept.glb',
  '/models/ferrari.glb',
  '/draco/draco_decoder.wasm',
];

export function HomePage() {
  const router = useRouter();
  const [entering, setEntering] = useState(false);

  const enter = async () => {
    setEntering(true);
    // The click is a user gesture: the only moment browsers allow fullscreen +
    // landscape lock on phones, so do it here before navigating.
    if (window.matchMedia('(pointer: coarse)').matches) await goImmersive();
    router.push('/showroom');
  };

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#0b0a09] text-white">
      {PREFETCH.map((href) => (
        <link key={href} rel="prefetch" href={href} as="fetch" crossOrigin="anonymous" />
      ))}
      <Image
        src="/home/hero.jpg"
        alt="The Aurum showroom at night"
        fill
        priority
        sizes="100vw"
        className="scale-105 animate-[heroDrift_24s_ease-in-out_infinite_alternate] object-cover"
      />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.15)_0%,rgba(0,0,0,0.75)_75%)]" />
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/85 to-transparent" />

      <div className="relative z-10 flex h-full flex-col items-center justify-center gap-10 px-6 text-center">
        <div className="flex flex-col items-center">
          <LogoMark className="mb-5 text-[var(--accent)]" width={92} height={35} />
          <h1 className="text-2xl font-semibold tracking-[0.55em] sm:text-4xl">AURUM</h1>
          <p className="mt-2 text-[11px] tracking-[0.45em] text-white/60 sm:text-xs">CAR SHOWROOM</p>
        </div>
        <button
          type="button"
          onClick={enter}
          disabled={entering}
          className="group flex items-center gap-3 rounded-full border border-[var(--accent)]/70 bg-black/40 px-8 py-3.5 text-[12px] tracking-[0.35em] backdrop-blur-md transition hover:bg-[var(--accent)] hover:text-black disabled:opacity-60"
        >
          {entering ? 'ENTERING…' : 'ENTER SHOWROOM'}
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" className="transition-transform group-hover:translate-x-1" aria-hidden>
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      </div>
    </main>
  );
}
