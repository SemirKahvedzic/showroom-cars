'use client';
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { activeVehicles, getVehicle } from '@/config/vehicles';
import { VENUES } from '@/config/venues';
import { QUALITY, type QualitySetting } from '@/config/quality';
import { isDrivable } from '@/config/drive';
import { getArtPiece } from '@/config/gallery';
import { selectFocusCar, selectTier, useShowroomStore, type WalkDesktop, type WalkTouch } from '@/store/useShowroomStore';
import { TouchJoystick } from './TouchJoystick';
import { Viewer3D } from './Viewer3D';
import { Guide } from './Guide';
import {
  IconBack,
  IconClose,
  IconCollapse,
  IconExpand,
  IconLeave,
  IconGauge,
  IconHelp,
  IconOrbit,
  IconReset,
  IconWalk,
  IconWarn,
  IconWind,
  IconWindOff,
  LogoMark,
} from './icons';
import { useAmbientWind } from './useAmbientWind';

const panel = 'bg-black/45 backdrop-blur-md border border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.35)]';

function useFullscreen() {
  const [isFs, setIsFs] = useState(false);
  useEffect(() => {
    const on = () => setIsFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  const toggle = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  }, []);
  return { isFs, toggle };
}

function IconButton({
  label,
  onClick,
  active,
  children,
  shortcut,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  children: ReactNode;
  shortcut?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-label={label}
      aria-pressed={active}
      className={`group flex h-10 shrink-0 items-center gap-2 rounded-lg px-2.5 text-[12px] sm:px-3 tracking-wide transition-colors short:h-8 short:px-2 ${
        active ? 'bg-[var(--accent)]/90 text-black' : 'text-white/80 hover:bg-white/10 hover:text-white'
      }`}
    >
      {children}
      <span className="hidden md:inline short:hidden">{label}</span>
    </button>
  );
}

const coarseQuery = () => window.matchMedia('(pointer: coarse)');
const subCoarse = (cb: () => void) => {
  const mq = coarseQuery();
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
/** touch-first device (phone / iPad) */
const useIsTouch = () => useSyncExternalStore(subCoarse, () => coarseQuery().matches, () => false);

const IconFootsteps = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M7.5 3.5c1.7 0 2.6 1.9 2.6 4.3 0 1.9-.8 3.2-2.6 3.2S4.9 9.7 4.9 7.8c0-2.4.9-4.3 2.6-4.3zM5.4 13.6h4.3l-.4 2.6a1.8 1.8 0 01-3.5 0z" />
    <path d="M16.5 8.5c1.7 0 2.6 1.9 2.6 4.3 0 1.9-.8 3.2-2.6 3.2s-2.6-1.3-2.6-3.2c0-2.4.9-4.3 2.6-4.3zM14.4 18.6h4.3l-.4 2.6a1.8 1.8 0 01-3.5 0z" />
  </svg>
);

const DESKTOP_WALK: { id: WalkDesktop; label: string; text: string }[] = [
  { id: 'keys', label: 'WASD keys', text: 'Walk with W A S D / arrows · click empty space for mouse-look' },
  { id: 'point', label: 'Point & click', text: 'Click the ground to walk there · drag to look' },
];
const TOUCH_WALK: { id: WalkTouch; label: string; text: string }[] = [
  { id: 'joystick', label: 'Joystick', text: 'Walk with the on-screen stick · swipe to look' },
  { id: 'point', label: 'Tap to walk', text: 'Tap the ground to walk there · swipe to look' },
];

function WalkOptions<T extends string>({
  title,
  options,
  value,
  onChange,
}: {
  title: string;
  options: { id: T; label: string; text: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={title} className="min-w-0">
      <div className="mb-2 text-[10px] tracking-[0.3em] text-white/50 short:mb-1">{title}</div>
      <div className="grid grid-cols-2 gap-1.5">
        {options.map((o) => {
          const on = o.id === value;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.id)}
              className={`rounded-lg border px-2.5 py-2 text-left transition-colors short:py-1.5 ${
                on ? 'border-[var(--accent)] bg-[var(--accent)]/15' : 'border-white/12 hover:border-white/30 hover:bg-white/5'
              }`}
            >
              <span className={`block text-[12px] font-semibold tracking-wide short:text-[11px] ${on ? 'text-[var(--accent)]' : 'text-white/90'}`}>{o.label}</span>
              <span className="mt-0.5 block text-[10.5px] leading-snug text-white/55 short:text-[9.5px]">{o.text}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Walking style menu (top right): one choice for desktops, one for touch devices. */
function WalkMenu({ onClose }: { onClose: () => void }) {
  const isTouch = useIsTouch();
  const walkDesktop = useShowroomStore((s) => s.walkDesktop);
  const walkTouch = useShowroomStore((s) => s.walkTouch);
  const { setWalkDesktop, setWalkTouch } = useShowroomStore.getState();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <>
      <div className="pointer-events-auto absolute inset-0" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-label="Walking"
        data-panel="walk"
        className={`pointer-events-auto absolute right-3 top-[64px] max-h-[calc(100dvh-80px)] w-[min(360px,calc(100vw-24px))] overflow-y-auto rounded-xl p-4 md:right-5 md:top-[76px] short:right-1.5 short:top-[40px] short:max-h-[calc(100dvh-48px)] short:w-[min(420px,calc(100vw-12px))] short:p-3 ${panel} animate-[artIn_.2s_ease-out]`}
      >
        <div className="mb-3 flex items-center justify-between short:mb-2">
          <h2 className="text-[12px] tracking-[0.35em] text-white/80">WALKING</h2>
          <button type="button" onClick={onClose} aria-label="Close walking menu" className="rounded-md p-1 text-white/60 hover:bg-white/10 hover:text-white">
            <IconClose />
          </button>
        </div>
        {/* only the choices that fit this device */}
        {isTouch ? (
          <WalkOptions title="PHONE & TABLET" options={TOUCH_WALK} value={walkTouch} onChange={setWalkTouch} />
        ) : (
          <WalkOptions title="DESKTOP" options={DESKTOP_WALK} value={walkDesktop} onChange={setWalkDesktop} />
        )}
      </div>
    </>
  );
}

const QUALITY_CYCLE: QualitySetting[] = ['auto', 'high', 'balanced', 'performance'];
function cycleQuality() {
  const st = useShowroomStore.getState();
  st.setQuality(QUALITY_CYCLE[(QUALITY_CYCLE.indexOf(st.quality) + 1) % QUALITY_CYCLE.length]);
}

export function HUD() {
  const mode = useShowroomStore((s) => s.mode);
  const selectedId = useShowroomStore((s) => s.selectedId);
  const hoveredId = useShowroomStore((s) => s.hoveredId);
  const pointerLocked = useShowroomStore((s) => s.pointerLocked);
  const helpOpen = useShowroomStore((s) => s.helpOpen);
  const assetErrors = useShowroomStore((s) => s.assetErrors);
  const vehicleStatus = useShowroomStore((s) => s.vehicleStatus);
  const quality = useShowroomStore((s) => s.quality);
  const tier = useShowroomStore(selectTier);
  const { inspectVehicle, exploreMode, resetCamera, setHelpOpen } = useShowroomStore.getState();
  const qualityLabel = quality === 'auto' ? `Auto · ${QUALITY[tier].label}` : QUALITY[tier].label;
  const { isFs, toggle: toggleFs } = useFullscreen();
  const wind = useAmbientWind(useShowroomStore((s) => s.venue));
  const toggleWind = wind.toggle;
  const [walkOpen, setWalkOpen] = useState(false);
  const closeWalk = useCallback(() => setWalkOpen(false), []);
  const isTouch = useIsTouch();
  const pointWalk = useShowroomStore((s) => (isTouch ? s.walkTouch === 'point' : s.walkDesktop === 'point'));
  // the remembered walking style (browser storage is only readable after mount)
  useEffect(() => useShowroomStore.getState().loadWalk(), []);
  // the menu needs the mouse: release mouse-look
  useEffect(() => {
    if (walkOpen && document.pointerLockElement) document.exitPointerLock();
  }, [walkOpen]);
  const router = useRouter();
  // the active venue (the scene is mounted per venue; switching navigates to its page)
  const venue = useShowroomStore((s) => s.venue);
  const venueDef = VENUES[venue];
  const cars = activeVehicles();
  const switchVenue = () => {
    if (document.pointerLockElement) document.exitPointerLock();
    router.push(venue === 'piazza' ? '/villa' : '/showroom');
  };
  const leaveShowroom = () => {
    if (document.pointerLockElement) document.exitPointerLock();
    router.push('/');
  };
  const selected = getVehicle(selectedId);
  const hovered = getVehicle(hoveredId);
  const exploring = mode === 'explore' && !selectedId;
  const inside = useShowroomStore((s) => !!s.occupiedCarId);
  const focusDrivable = useShowroomStore((s) => {
    const id = selectFocusCar(s);
    return isDrivable(id) && s.vehicleStatus[id!] === 'ready';
  });

  // art details: release mouse-look so the panel can be read and closed
  const artPanelId = useShowroomStore((s) => s.artPanelId);
  const nearArt = useShowroomStore((s) => (s.mode === 'explore' ? getArtPiece(s.nearbyArtId) : null));
  useEffect(() => {
    if (artPanelId && document.pointerLockElement) document.exitPointerLock();
  }, [artPanelId]);
  // walking away closes the panel
  useEffect(() => {
    const st = useShowroomStore.getState();
    if (st.artPanelId && !nearArt) st.openArt(null);
  }, [nearArt]);

  // a DRIVE button / the G key asked for a test drive → leave for the track
  const driveRequest = useShowroomStore((s) => s.driveRequest);
  useEffect(() => {
    if (!driveRequest) return;
    if (document.pointerLockElement) document.exitPointerLock();
    router.push('/drive');
  }, [driveRequest, router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyH') setHelpOpen(!useShowroomStore.getState().helpOpen);
      if (e.code === 'KeyF') toggleFs();
      if (e.code === 'KeyQ') cycleQuality();
      if (e.code === 'KeyM') toggleWind();
      if (e.code === 'Escape' && useShowroomStore.getState().helpOpen) setHelpOpen(false);
      if (e.code === 'KeyE') {
        // E = details of the art piece you are standing at (toggle)
        const st = useShowroomStore.getState();
        if (st.artPanelId) st.openArt(null);
        else if (st.nearbyArtId && st.mode === 'explore') st.openArt(st.nearbyArtId);
      }
      if (e.code === 'Escape' && useShowroomStore.getState().artPanelId) useShowroomStore.getState().openArt(null);
      if (e.code === 'KeyG') {
        // G = test drive the car you are standing at / inspecting
        const st = useShowroomStore.getState();
        const id = selectFocusCar(st) ?? st.occupiedCarId;
        if (isDrivable(id) && st.vehicleStatus[id!] === 'ready') st.requestDrive(id!);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setHelpOpen, toggleFs, toggleWind]);

  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none text-white">
      {/* ---------- top bar ---------- */}
      <header className="flex items-start justify-between gap-3 p-3 md:p-5 short:gap-2 short:p-1.5">
        <div className={`pointer-events-auto flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 sm:px-4 short:px-2 short:py-1.5 ${panel}`}>
          <LogoMark className="text-[var(--accent)]" />
          <div className="hidden leading-tight sm:block short:hidden">
            <div className="text-[13px] font-semibold tracking-[0.42em]">SOLARE</div>
            <div className="text-[9px] tracking-[0.3em] text-white/50">{venueDef.tagline}</div>
          </div>
        </div>

        <nav className={`pointer-events-auto flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-xl p-1 sm:gap-1 short:p-0.5 ${panel}`} aria-label="Camera controls">
          <IconButton label="Explore" onClick={exploreMode} active={exploring} shortcut="Esc">
            <IconWalk />
          </IconButton>
          <IconButton
            label="Inspect"
            onClick={() => inspectVehicle(selectedId ?? hoveredId ?? (cars[1] ?? cars[0]).id)}
            active={!!selectedId}
          >
            <IconOrbit />
          </IconButton>
          <IconButton label="Walking" onClick={() => setWalkOpen((o) => !o)} active={walkOpen}>
            <IconFootsteps />
          </IconButton>
          <div className="mx-1 h-6 w-px bg-white/10" />
          <IconButton label="Reset" onClick={resetCamera} shortcut="R">
            <IconReset />
          </IconButton>
          <IconButton label={isFs ? 'Exit fullscreen' : 'Fullscreen'} onClick={toggleFs} shortcut="F">
            {isFs ? <IconCollapse /> : <IconExpand />}
          </IconButton>
          <IconButton label={wind.on ? 'Sound on' : 'Sound off'} onClick={wind.toggle} shortcut="M · background sound">
            {wind.on ? <IconWind /> : <IconWindOff />}
          </IconButton>
          <IconButton label={qualityLabel} onClick={cycleQuality} shortcut="Q · render quality">
            <IconGauge />
          </IconButton>
          <IconButton label="Help" onClick={() => setHelpOpen(!helpOpen)} active={helpOpen} shortcut="H">
            <IconHelp />
          </IconButton>
          <div className="mx-1 h-6 w-px bg-white/10" />
          {/* switch venue: the piazza ⇄ the villa on the cliff */}
          <button
            type="button"
            data-control="switchVenue"
            onClick={switchVenue}
            title={venue === 'piazza' ? 'Go to the villa' : 'Back to the piazza'}
            aria-label={venue === 'piazza' ? 'Go to the villa' : 'Back to the piazza'}
            className="flex h-10 shrink-0 items-center gap-2 rounded-lg px-2.5 text-[11px] font-semibold tracking-[0.2em] text-[var(--accent)] transition-colors hover:bg-white/10 short:h-8 short:px-1.5"
          >
            {venue === 'piazza' ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M3 20h18M5 20V10h14v10M8 10V6h11v4M9 14h3v6M15 14h2" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M3 20h18M5 20v-8l7-6 7 6v8M10 20v-5h4v5" />
              </svg>
            )}
            <span className="hidden sm:inline short:hidden">{venue === 'piazza' ? 'VILLA' : 'PIAZZA'}</span>
          </button>
          <div className="mx-1 h-6 w-px bg-white/10" />
          {/* exit the showroom → homepage (icon only) */}
          <button
            type="button"
            data-control="exitShowroom"
            onClick={leaveShowroom}
            title="Exit showroom"
            aria-label="Exit showroom"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-white/10 hover:text-[var(--accent)] short:h-8 short:w-8"
          >
            <IconLeave />
          </button>
        </nav>
      </header>

      {/* ---------- test-drive hint while standing at a drivable car ---------- */}
      {focusDrivable && mode === 'explore' && (
        <div className="absolute left-1/2 top-[62%] -translate-x-1/2 whitespace-nowrap rounded-full bg-black/55 px-4 py-1.5 text-[11px] tracking-[0.2em] text-white/85 backdrop-blur-sm">
          <kbd className="mr-2 rounded border border-white/25 px-1.5 font-sans text-[10px] [@media(pointer:coarse)]:hidden">G</kbd>
          <span className="[@media(pointer:coarse)]:hidden">TEST DRIVE ON THE TRACK</span>
          <span className="hidden [@media(pointer:coarse)]:inline">TAP DRIVE ABOVE THE CAR</span>
        </div>
      )}

      {/* ---------- art gallery hint ---------- */}
      {nearArt && !artPanelId && (
        <div className="absolute left-1/2 top-[62%] -translate-x-1/2 whitespace-nowrap rounded-full bg-black/55 px-4 py-1.5 text-[11px] tracking-[0.2em] text-white/85 backdrop-blur-sm">
          <kbd className="mr-2 rounded border border-white/25 px-1.5 font-sans text-[10px] [@media(pointer:coarse)]:hidden">E</kbd>
          {nearArt.title.toUpperCase()} · <span className="[@media(pointer:coarse)]:hidden">DETAILS</span>
          <span className="hidden [@media(pointer:coarse)]:inline">TAP DETAILS</span>
        </div>
      )}
      {artPanelId && <ArtPanel id={artPanelId} />}

      {/* ---------- crosshair (pointer-lock) ---------- */}
      {pointerLocked && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className={`h-1.5 w-1.5 rounded-full ${hovered ? 'bg-[var(--accent)] scale-150' : 'bg-white/80'} transition`} />
          {hovered && (
            <div className="absolute left-1/2 top-4 -translate-x-1/2 whitespace-nowrap text-[11px] tracking-widest text-white/90">
              CLICK TO INSPECT {hovered.name.toUpperCase()}
            </div>
          )}
        </div>
      )}

      {/* ---------- inspect panel ---------- */}
      {selected && (
        <aside className={`pointer-events-auto absolute left-3 top-[148px] w-[min(320px,calc(100vw-24px))] rounded-xl p-5 md:left-5 short:top-[46px] short:left-[60px] short:max-h-[calc(100dvh-110px)] short:w-[220px] short:overflow-y-auto short:p-2.5 ${panel}`}>
          <button
            type="button"
            onClick={inside ? () => useShowroomStore.getState().exitCar() : exploreMode}
            className="mb-4 flex items-center gap-1 text-[11px] tracking-widest text-white/60 hover:text-white [@media(max-height:520px)]:mb-2"
          >
            <IconBack width={14} height={14} /> {inside ? 'EXIT CAR' : 'BACK TO EXPLORE'}
          </button>
          <div className="text-[10px] tracking-[0.3em] text-[var(--accent)]">{inside ? 'DRIVER SEAT' : 'INSPECTING'}</div>
          <h2 className="mt-1 text-xl font-light tracking-wide md:text-2xl [@media(max-height:520px)]:text-lg">{selected.name}</h2>
          <p className="mt-1 hidden text-[12px] text-white/55 sm:block [@media(max-height:520px)]:hidden">{selected.subtitle}</p>
          <dl className="mt-5 hidden grid-cols-3 gap-3 border-t border-white/10 pt-4 sm:grid [@media(max-height:520px)]:hidden">
            {selected.specs.map((s) => (
              <div key={s.label}>
                <dt className="text-[9px] uppercase tracking-widest text-white/40">{s.label}</dt>
                <dd className="mt-1 text-[13px] tabular-nums">{s.value}</dd>
              </div>
            ))}
          </dl>
          {isDrivable(selected.id) && vehicleStatus[selected.id] === 'ready' && (
            <button
              type="button"
              data-control="testDrive"
              onClick={() => useShowroomStore.getState().requestDrive(selected.id)}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] py-2.5 text-[11px] font-semibold tracking-[0.3em] text-black transition hover:brightness-110 [@media(max-height:520px)]:mt-3"
            >
              TEST DRIVE
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          )}
          {!inside && vehicleStatus[selected.id] === 'ready' && (
            <button
              type="button"
              data-control="viewer3d"
              onClick={() => useShowroomStore.getState().openViewer({ kind: 'car', id: selected.id })}
              className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-full border border-white/25 py-2 text-[11px] font-semibold tracking-[0.3em] text-white/85 transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M4 7.5l8 4.5 8-4.5M12 12v9" /></svg>
              3D VIEWER
            </button>
          )}
          {vehicleStatus[selected.id] === 'proxy' && (
            <p className="mt-4 rounded-md bg-amber-400/10 px-3 py-2 text-[11px] text-amber-200/90">
              Model unavailable — showing a temporary procedural proxy.
            </p>
          )}
          <p className="mt-5 text-[11px] leading-relaxed text-white/45 short:hidden">
            {mode === 'transition'
              ? 'Moving camera…'
              : inside
                ? 'Drag to look around · Scroll to zoom · Click for mouse-look · Esc to exit the car'
                : 'Drag to orbit · Scroll / pinch to zoom · Esc to return'}
          </p>
        </aside>
      )}


      {/* ---------- vehicle selector ---------- */}
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 p-3 md:p-5 [@media(pointer:coarse)]:pb-2 [@media(pointer:coarse)]:pl-40 short:p-1.5 short:pl-[104px]">
        {!selected && !pointerLocked && (
          <div className="rounded-full bg-black/35 px-4 py-1.5 text-[11px] tracking-wide text-white/70 backdrop-blur-sm short:hidden">
            {hovered ? (
              `Click to inspect ${hovered.name}`
            ) : (
              <>
                {isTouch
                  ? pointWalk
                    ? 'Tap the ground to walk · Swipe to look · Tap a car to inspect'
                    : 'Drag to look · Joystick to walk · Tap a car to inspect'
                  : pointWalk
                    ? 'Click the ground to walk · Drag to look · Click a car to inspect'
                    : 'WASD to walk · Drag to look · Click empty space for mouse-look · Click a car to inspect'}
              </>
            )}
          </div>
        )}
        <div className={`pointer-events-auto flex max-w-full gap-1 overflow-x-auto rounded-xl p-1 ${panel}`} role="tablist" aria-label="Cars and gallery">
          {cars.map((v, i) => {
            const active = v.id === selectedId;
            return (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => inspectVehicle(v.id)}
                onMouseEnter={() => useShowroomStore.getState().setHovered(v.id)}
                onMouseLeave={() => useShowroomStore.getState().setHovered(null)}
                className={`flex min-w-[150px] items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors [@media(pointer:coarse)]:min-w-[104px] [@media(pointer:coarse)]:gap-2 [@media(pointer:coarse)]:px-2 [@media(pointer:coarse)]:py-1.5 short:min-w-[78px] short:gap-1.5 short:py-1 ${
                  active ? 'bg-white/15' : 'hover:bg-white/8'
                }`}
              >
                <span
                  className="h-7 w-7 shrink-0 rounded-full border border-white/25 short:h-5 short:w-5"
                  style={{ background: `radial-gradient(circle at 35% 30%, #ffffff55, ${v.swatch} 55%)` }}
                />
                <span className="leading-tight">
                  <span className="block text-[12px] font-medium tracking-wide short:text-[11px]">{v.name}</span>
                  <span className="block text-[10px] text-white/45 short:hidden">
                    {i + 1} · {vehicleStatus[v.id] === 'proxy' ? 'proxy' : vehicleStatus[v.id] === 'ready' ? 'Inspect' : 'loading…'}
                  </span>
                </span>
              </button>
            );
          })}
          <div className="mx-0.5 my-2 w-px shrink-0 bg-white/10" aria-hidden />
          {/* jump to the open-air gallery (paintings and sculptures on the left side) */}
          <button
            type="button"
            role="tab"
            aria-selected={false}
            data-control="gotoGallery"
            onClick={() => {
              if (document.pointerLockElement) document.exitPointerLock();
              useShowroomStore.getState().gotoView(venueDef.galleryView.position, venueDef.galleryView.target);
            }}
            className="flex min-w-[150px] items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors [@media(pointer:coarse)]:min-w-[104px] [@media(pointer:coarse)]:gap-2 [@media(pointer:coarse)]:px-2 [@media(pointer:coarse)]:py-1.5 short:min-w-[78px] short:gap-1.5 short:py-1 hover:bg-white/8"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--accent)]/60 text-[var(--accent)] short:h-5 short:w-5">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="4" y="4" width="16" height="12" rx="1" />
                <path d="M8 20l4-4 4 4M7 12l3-3 3 3 2-2 2 2" />
              </svg>
            </span>
            <span className="leading-tight">
              <span className="block text-[12px] font-medium tracking-wide short:text-[11px]">Gallery</span>
              <span className="block text-[10px] text-white/45 short:hidden">Paintings & sculptures</span>
            </span>
          </button>
        </div>
      </div>

      {/* ---------- asset warnings ---------- */}
      {assetErrors.length > 0 && (
        <div className={`pointer-events-auto absolute right-3 top-20 max-w-xs rounded-lg p-3 text-[11px] text-amber-200/90 md:right-5 ${panel}`}>
          {assetErrors.map((e) => (
            <div key={e} className="flex gap-2">
              <IconWarn width={14} height={14} className="mt-px shrink-0" />
              <span>{e}</span>
            </div>
          ))}
        </div>
      )}

      <Guide />
      <Viewer3D />
      <TouchJoystick />
      {walkOpen && <WalkMenu onClose={closeWalk} />}
      {helpOpen && <HelpPanel onClose={() => setHelpOpen(false)} />}
    </div>
  );
}

function HelpPanel({ onClose }: { onClose: () => void }) {
  const rows: [string, string][] = [
    ['W A S D / Arrows', 'Walk (WASD keys walking)'],
    ['Click / tap the ground', 'Walk there (Point & click / Tap to walk)'],
    ['Walking button', 'Choose how you walk'],
    ['Shift', 'Walk faster'],
    ['Drag', 'Look around'],
    ['Click empty space', 'Mouse-look (pointer lock) · Esc to release'],
    ['Click a car / 1 2 3', 'Inspect vehicle'],
    ['Drag (inspect)', 'Orbit around the car'],
    ['Scroll / pinch', 'Zoom'],
    ['Esc', 'Back to Explore / exit the car'],
    ['Enter car (panel)', 'Sit in the driver seat · drag to look · scroll to zoom'],
    ['G / DRIVE button', 'Test drive the car you are standing at (Rosso Corsa)'],
    ['E / DETAILS button', 'Details of the artwork you are standing at (gallery on the left)'],
    ['R', 'Reset camera'],
    ['F', 'Fullscreen'],
    ['M', 'Background sound (wind, fountain) on / off'],
    ['Q', 'Cycle render quality (Auto / High / Balanced / Performance)'],
    ['H', 'Toggle this help'],
  ];
  return (
    <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Navigation help"
        className={`max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl p-6 short:p-4 ${panel}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-[12px] tracking-[0.35em] text-white/80">NAVIGATION</h2>
          <button type="button" onClick={onClose} aria-label="Close help" className="rounded-md p-1 text-white/60 hover:bg-white/10 hover:text-white">
            <IconClose />
          </button>
        </div>
        <dl className="space-y-2.5">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-6 text-[12px]">
              <dt>
                <kbd className="rounded border border-white/15 bg-white/5 px-2 py-0.5 font-sans text-[11px] text-white/85">{k}</kbd>
              </dt>
              <dd className="text-right text-white/60">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

/** Side panel with the story of an artwork from the open-air gallery. */
function ArtPanel({ id }: { id: string }) {
  const piece = getArtPiece(id);
  if (!piece) return null;
  const close = () => useShowroomStore.getState().openArt(null);
  return (
    <aside
      role="dialog"
      aria-label={`${piece.title} — details`}
      data-panel="art"
      className={`pointer-events-auto absolute right-3 top-24 max-h-[calc(100dvh-8rem)] w-[min(380px,calc(100vw-24px))] overflow-y-auto rounded-xl p-5 md:right-5 short:top-[46px] short:right-2 short:max-h-[calc(100dvh-104px)] short:w-[min(300px,calc(100vw-16px))] short:p-3 ${panel} animate-[artIn_.25s_ease-out]`}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[10px] tracking-[0.3em] text-[var(--accent)]">{piece.kind === 'product' ? 'THE BOUTIQUE' : VENUES[useShowroomStore.getState().venue].galleryLabel}</div>
          <h2 className="mt-1 text-xl font-light tracking-wide md:text-2xl">{piece.title}</h2>
          <p className="mt-1 text-[12px] text-white/55">{piece.subtitle}</p>
          {/* short screens (phones in landscape): the 3D button up top, where it can be reached without scrolling */}
          <button
            type="button"
            onClick={() => useShowroomStore.getState().openViewer({ kind: 'art', id: piece.id })}
            className="mt-2 hidden items-center gap-1.5 rounded-full bg-[var(--accent)] px-3 py-1 text-[10px] font-semibold tracking-[0.25em] text-black short:inline-flex"
          >
            VIEW IN 3D
          </button>
        </div>
        <button type="button" onClick={close} aria-label="Close details" title="Close (Esc)" className="rounded-md p-1 text-white/60 hover:bg-white/10 hover:text-white">
          <IconClose />
        </button>
      </div>
      <p className="mt-4 text-[13px] leading-relaxed text-white/80 short:mt-2 short:text-[12px]">{piece.description}</p>
      <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-white/10 pt-4">
        {piece.facts.map((f) => (
          <div key={f.label}>
            <dt className="text-[9px] uppercase tracking-widest text-white/40">{f.label}</dt>
            <dd className="mt-1 text-[12px]">{f.value}</dd>
          </div>
        ))}
      </dl>
      <button
        type="button"
        data-control="viewer3d"
        onClick={() => useShowroomStore.getState().openViewer({ kind: 'art', id: piece.id })}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] py-2.5 text-[11px] font-semibold tracking-[0.3em] text-black transition hover:brightness-110 short:hidden"
      >
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M4 7.5l8 4.5 8-4.5M12 12v9" /></svg>
        VIEW IN 3D
      </button>
    </aside>
  );
}
