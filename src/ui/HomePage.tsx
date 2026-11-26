'use client';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { LogoMark } from './icons';
import { goImmersive } from './MobileGate';
import { GUIDE } from '@/config/guide';

/** Heavy showroom assets, fetched in the background while the visitor is on the homepage. */
const PREFETCH = [
  '/hdri/belfast_sunset_puresky_1k.hdr',
  '/hdri/belfast_sunset_puresky_bg.jpg',
  '/textures/cobblestone_pavement/diff.jpg',
  '/textures/plastered_wall_03/diff.jpg',
  '/models/carconcept.glb',
  '/models/ferrari.glb',
  '/draco/draco_decoder.wasm',
];

const glass = 'border border-white/12 bg-black/35 backdrop-blur-md';

function Feature({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <div className={`flex items-start gap-3 rounded-xl p-3.5 text-left ${glass}`}>
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--accent)]/50 text-[var(--accent)]">{icon}</div>
      <div>
        <div className="text-[12px] font-semibold tracking-wide">{title}</div>
        <div className="mt-0.5 text-[11px] leading-snug text-white/60">{text}</div>
      </div>
    </div>
  );
}

const icon = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

export function HomePage() {
  const router = useRouter();
  const [entering, setEntering] = useState<null | 'piazza' | 'villa'>(null);

  const enter = async (venue: 'piazza' | 'villa') => {
    setEntering(venue);
    // The click is a user gesture: the only moment browsers allow fullscreen +
    // landscape lock on phones, so do it here before navigating.
    if (window.matchMedia('(pointer: coarse)').matches) await goImmersive();
    router.push(venue === 'villa' ? '/villa' : '/showroom');
  };

  return (
    <main className="relative min-h-dvh w-full overflow-hidden bg-[#0b0a09] text-white">
      {PREFETCH.map((href) => (
        <link key={href} rel="prefetch" href={href} as="fetch" crossOrigin="anonymous" />
      ))}
      <Image
        src="/home/villa-hero.jpg"
        alt="The piazza of Vallemira at sunset: a striped Romanesque church, a clock tower, an event stage and cars on red carpets"
        fill
        priority
        sizes="100vw"
        className="scale-105 animate-[heroDrift_24s_ease-in-out_infinite_alternate] object-cover object-[50%_30%]"
      />
      {/* warm dusk grading + legibility */}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(20,10,8,0.55)_0%,rgba(20,10,8,0.05)_30%,rgba(10,8,7,0.35)_55%,rgba(8,7,6,0.92)_100%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_40%,transparent_30%,rgba(0,0,0,0.45)_100%)]" />
      {/* soft dark pool behind the headline so it reads over the busy facades */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_55%_38%_at_50%_64%,rgba(8,6,5,0.72)_0%,rgba(8,6,5,0.35)_55%,transparent_80%)]" />

      {/* top bar */}
      <header className="relative z-10 flex items-center justify-between p-4 md:p-6">
        <div className="flex items-center gap-3">
          <LogoMark className="text-[var(--accent)]" width={60} height={23} />
          <div className="leading-tight">
            <div className="text-[13px] font-semibold tracking-[0.42em]">SOLARE</div>
            <div className="text-[9px] tracking-[0.3em] text-white/55">SUPERCARS · ART · GOLDEN HOUR</div>
          </div>
        </div>
        <div className="hidden text-[10px] tracking-[0.35em] text-white/60 sm:block">VALLEMIRA · TUSCANY</div>
      </header>

      <div className="relative z-10 flex min-h-[calc(100dvh-88px)] flex-col items-center justify-end gap-8 px-5 pb-8 text-center md:pb-12">
        <div className="flex flex-col items-center">
          <div className="text-[10px] tracking-[0.5em] text-[var(--accent)] sm:text-[11px]">SUPERCARS AND ART AT GOLDEN HOUR</div>
          <h1 className="mt-3 text-4xl font-light tracking-[0.3em] drop-shadow-[0_2px_18px_rgba(0,0,0,0.6)] sm:text-6xl">SOLARE</h1>
          <p className="mt-3 max-w-xl text-[13px] leading-relaxed text-white/75 sm:text-[15px]">
            Walk a Tuscan piazza or a villa on the cliff as the sun goes down. Inspect the cars, take one for a test drive, and visit the gallery and the boutique.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => enter('piazza')}
            disabled={!!entering}
            className="group flex items-center gap-3 rounded-full border border-[var(--accent)]/80 bg-[var(--accent)] px-8 py-3.5 text-[12px] font-semibold tracking-[0.35em] text-black shadow-[0_10px_40px_rgba(226,183,122,0.35)] transition hover:brightness-110 disabled:opacity-60"
          >
            {entering === 'piazza' ? 'ENTERING…' : 'ENTER THE PIAZZA'}
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" className="transition-transform group-hover:translate-x-1" aria-hidden>
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => enter('villa')}
            disabled={!!entering}
            className="group flex items-center gap-3 rounded-full border border-[var(--accent)]/80 bg-black/40 backdrop-blur-sm px-8 py-3.5 text-[12px] font-semibold tracking-[0.35em] text-[var(--accent)] shadow-[0_10px_40px_rgba(0,0,0,0.35)] transition hover:brightness-110 disabled:opacity-60"
          >
            {entering === 'villa' ? 'ENTERING…' : 'ENTER THE VILLA'}
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" className="transition-transform group-hover:translate-x-1" aria-hidden>
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
          </div>
        </div>

        <div className="grid w-full max-w-5xl grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <Feature
            icon={icon(<path d="M3 15l2-5c.4-1 1.3-1.6 2.4-1.6h9.2c1.1 0 2 .6 2.4 1.6l2 5v3h-2M5 18H3v-3h18M7.5 18a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zm12 0a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z" />)}
            title="Cars on the red carpet"
            text="Open doors, switch on the lights, steer the wheels or sit behind the wheel."
          />
          <Feature
            icon={icon(<><circle cx="12" cy="12" r="8.5" /><path d="M12 12l4-3M7 15.5h10" /></>)}
            title="Test drive"
            text="Take Rosso Corsa out on the Villa Ring and set a lap time."
          />
          <Feature
            icon={icon(<><rect x="4" y="4" width="16" height="12" rx="1" /><path d="M8 20l4-4 4 4M7 12l3-3 3 3 2-2 2 2" /></>)}
            title="Open-air gallery"
            text="Sculptures and paintings by Botticelli, Leonardo, Monet, Van Gogh and more."
          />
          <div className={`flex items-center gap-3 rounded-xl p-3 text-left ${glass}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- tiny static portrait */}
            <img src={GUIDE.photo} alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-full object-cover ring-2 ring-[var(--accent)]/70" />
            <div>
              <div className="text-[12px] font-semibold tracking-wide">{GUIDE.name}, your host</div>
              <div className="mt-0.5 text-[11px] leading-snug text-white/60">He welcomes you on the square and guides you through everything.</div>
            </div>
          </div>
        </div>

        <div className="text-[9.5px] tracking-wide text-white/35">
          Best on desktop with a mouse and keyboard · Works on phones in landscape
        </div>
      </div>
    </main>
  );
}
