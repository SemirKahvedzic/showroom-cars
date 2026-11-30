'use client';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { LogoMark } from './icons';
import { goImmersive } from './MobileGate';
import { HOST } from '@/config/guide';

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
const card = `flex gap-3 rounded-xl p-3.5 text-left short:gap-2 short:p-2.5 2xl:p-4 ${glass}`;
const cardTitle = 'text-[12px] font-semibold tracking-wide 2xl:text-[13px]';
const cardText = 'mt-0.5 text-[11px] leading-snug text-white/60 short:text-[10px] 2xl:text-[12px]';
const enterBtn =
  'group flex items-center justify-center gap-3 rounded-full border border-[var(--accent)]/80 px-6 py-3.5 text-[11.5px] font-semibold tracking-[0.3em] transition hover:brightness-110 disabled:opacity-60 short:py-2.5 sm:px-8 sm:text-[12px] sm:tracking-[0.35em] 2xl:px-10 2xl:py-4 2xl:text-[13px]';

function Feature({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <div className={`items-start ${card}`}>
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--accent)]/50 text-[var(--accent)] short:h-8 short:w-8">
        {icon}
      </div>
      <div>
        <div className={cardTitle}>{title}</div>
        <div className={cardText}>{text}</div>
      </div>
    </div>
  );
}

const icon = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

const arrow = (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" className="transition-transform group-hover:translate-x-1" aria-hidden>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

export function HomePage() {
  const router = useRouter();
  const [entering, setEntering] = useState<null | 'piazza' | 'villa'>(null);

  // have both venues' route code ready so entering is instant
  useEffect(() => {
    router.prefetch('/showroom');
    router.prefetch('/villa');
  }, [router]);

  // back from a venue via the bfcache: the buttons must work again
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => e.persisted && setEntering(null);
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  // safety net: if the client-side navigation stalls, load the page the plain way
  useEffect(() => {
    if (!entering) return;
    const href = entering === 'villa' ? '/villa' : '/showroom';
    const t = setTimeout(() => window.location.assign(href), 10000);
    return () => clearTimeout(t);
  }, [entering]);

  const enter = (venue: 'piazza' | 'villa') => {
    setEntering(venue);
    // The click is a user gesture: the only moment browsers allow fullscreen +
    // landscape lock on phones. Start it here (the request goes out synchronously)
    // but never wait for it: on some phones its promises never settle.
    if (window.matchMedia('(pointer: coarse)').matches) void goImmersive();
    router.push(venue === 'villa' ? '/villa' : '/showroom');
  };

  return (
    // The body blocks touch gestures for the 3D pages, so the homepage is its own
    // scroll container that lets vertical panning through: on small phones and
    // phones in landscape the content is taller than the screen.
    <main data-home className="fixed inset-0 touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain bg-[#0b0a09] text-white">
      {PREFETCH.map((href) => (
        <link key={href} rel="prefetch" href={href} as="fetch" crossOrigin="anonymous" />
      ))}

      {/* backdrop stays put while the content scrolls */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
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
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_55%_38%_at_50%_64%,rgba(8,6,5,0.72)_0%,rgba(8,6,5,0.35)_55%,transparent_80%)] max-sm:bg-[radial-gradient(ellipse_90%_45%_at_50%_62%,rgba(8,6,5,0.75)_0%,rgba(8,6,5,0.35)_60%,transparent_85%)]" />
      </div>

      <div className="relative z-10 flex min-h-full flex-col">
        {/* top bar */}
        <header className="flex items-center justify-between gap-4 p-4 short:py-2.5! md:p-6 2xl:px-10">
          <div className="flex items-center gap-3">
            <LogoMark className="text-[var(--accent)]" width={60} height={23} />
            <div className="leading-tight">
              <div className="text-[13px] font-semibold tracking-[0.42em]">SOLARE</div>
              <div className="hidden text-[9px] tracking-[0.3em] text-white/55 min-[400px]:block">SUPERCARS · ART · GOLDEN HOUR</div>
            </div>
          </div>
          <div className="hidden text-[10px] tracking-[0.35em] text-white/60 md:block">VALLEMIRA · TUSCANY</div>
        </header>

        <div className="flex flex-1 flex-col items-center justify-end gap-8 px-4 pt-10 pb-6 text-center short:gap-4 short:pt-2 short:pb-3! sm:px-6 md:pb-12 2xl:gap-10 2xl:pb-16">
          <div className="flex w-full flex-col items-center">
            <div className="text-[9px] tracking-[0.35em] text-[var(--accent)] short:hidden min-[400px]:text-[10px] min-[400px]:tracking-[0.5em] sm:text-[11px]">
              SUPERCARS AND ART AT GOLDEN HOUR
            </div>
            {/* left padding = letter spacing, so the spaced word sits optically centred */}
            <h1 className="mt-3 pl-[0.3em] text-4xl font-light tracking-[0.3em] drop-shadow-[0_2px_18px_rgba(0,0,0,0.6)] short:mt-0 short:text-3xl! sm:text-6xl 2xl:text-7xl">
              SOLARE
            </h1>
            <p className="mt-3 max-w-xl text-[13px] leading-relaxed text-white/75 short:mt-1.5 short:max-w-2xl short:text-[12px]! short:leading-snug sm:text-[15px] 2xl:max-w-2xl 2xl:text-[17px]">
              Walk a Tuscan piazza or a villa on the cliff as the sun goes down. Inspect the cars, take one for a test drive, and visit the gallery and the boutique.
            </p>
            <div className="mt-7 flex w-full max-w-xs flex-col gap-3 short:mt-3 short:max-w-none short:flex-row short:justify-center sm:max-w-none sm:flex-row sm:justify-center">
              <button
                type="button"
                onClick={() => enter('piazza')}
                disabled={!!entering}
                className={`${enterBtn} bg-[var(--accent)] text-black shadow-[0_10px_40px_rgba(226,183,122,0.35)]`}
              >
                {entering === 'piazza' ? 'ENTERING…' : 'ENTER THE PIAZZA'}
                {arrow}
              </button>
              <button
                type="button"
                onClick={() => enter('villa')}
                disabled={!!entering}
                className={`${enterBtn} bg-black/40 text-[var(--accent)] shadow-[0_10px_40px_rgba(0,0,0,0.35)] backdrop-blur-sm`}
              >
                {entering === 'villa' ? 'ENTERING…' : 'ENTER THE VILLA'}
                {arrow}
              </button>
            </div>
          </div>

          <div className="grid w-full max-w-5xl grid-cols-1 gap-2.5 short:max-w-none short:grid-cols-4! short:gap-2 min-[520px]:grid-cols-2 lg:grid-cols-4 2xl:max-w-6xl">
            <Feature
              icon={icon(<path d="M3 15l2-5c.4-1 1.3-1.6 2.4-1.6h9.2c1.1 0 2 .6 2.4 1.6l2 5v3h-2M5 18H3v-3h18M7.5 18a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zm12 0a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z" />)}
              title="Cars on the red carpet"
              text="Open doors, switch on the lights, steer the wheels or sit behind the wheel."
            />
            <Feature
              icon={icon(<><circle cx="12" cy="12" r="8.5" /><path d="M12 12l4-3M7 15.5h10" /></>)}
              title="Test drive"
              text="Take Rosso Corsa along the Giro di Vallemira and set a lap time."
            />
            <Feature
              icon={icon(<><rect x="4" y="4" width="16" height="12" rx="1" /><path d="M8 20l4-4 4 4M7 12l3-3 3 3 2-2 2 2" /></>)}
              title="Open-air gallery"
              text="Sculptures and paintings by Botticelli, Leonardo, Monet, Van Gogh and more."
            />
            <div className={`items-center ${card}`}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1f5a4a] text-[16px] font-semibold text-white ring-2 ring-[var(--accent)]/70 short:h-8 short:w-8" aria-hidden>
                {HOST.name.charAt(0)}
              </span>
              <div>
                <div className={cardTitle}>{HOST.name}, your host</div>
                <div className={cardText}>She walks with you through the showroom and tells you about the cars and the art.</div>
              </div>
            </div>
          </div>

          <div className="text-[9.5px] tracking-wide text-white/35 short:hidden">Best on desktop with a mouse and keyboard · Works on phones in landscape</div>
        </div>
      </div>

      {/* same look as the venue's LoadingScreen, shown right on the tap so the hand-over is seamless */}
      {entering && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0b0a09]" role="status" aria-live="polite">
          <LogoMark className="mb-5 text-[var(--accent)]" width={84} height={32} />
          <div className="text-sm tracking-[0.5em] text-white/90">SOLARE</div>
          <div className="mt-1 text-[10px] tracking-[0.35em] text-white/45">SUPERCARS · ART · GOLDEN HOUR</div>
          <div className="mt-10 h-px w-64 bg-white/10" />
          <div className="mt-3 flex w-64 justify-between text-[11px] text-white/45">
            <span>{entering === 'villa' ? 'Opening the villa' : 'Opening the piazza'}</span>
            <span className="tabular-nums">0%</span>
          </div>
        </div>
      )}
    </main>
  );
}
