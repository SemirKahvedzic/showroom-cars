'use client';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useProgress } from '@react-three/drei';
import { DRIVE_CAR_ID, FERRARI_458_DRIVE, TRACK } from '@/config/drive';
import { getVehicle } from '@/config/vehicles';
import { touchInput } from '@/drive/input';
import { CAMERA_LABEL, telemetry, useDriveStore } from '@/store/useDriveStore';
import { getTrack } from '@/drive/trackInstance';
import { IconBack, IconClose, IconHeadlight, IconHelp, IconReset, LogoMark } from '../icons';

const panel = 'bg-black/45 backdrop-blur-md border border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.35)]';

export const formatLap = (t: number | null) => {
  if (t === null) return '–:––.–––';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
};

const coarseQuery = () => window.matchMedia('(pointer: coarse)');
const subCoarse = (cb: () => void) => {
  const mq = coarseQuery();
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
const useIsTouch = () => useSyncExternalStore(subCoarse, () => coarseQuery().matches, () => false);

function HudButton({ label, onClick, children, active, shortcut }: { label: string; onClick: () => void; children: ReactNode; active?: boolean; shortcut?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-label={label}
      aria-pressed={active}
      className={`flex h-10 shrink-0 items-center gap-2 rounded-lg px-2.5 text-[12px] tracking-wide transition-colors sm:px-3 short:h-7 short:px-1.5 short:[&_svg]:h-4 short:[&_svg]:w-4 ${
        active ? 'bg-[var(--accent)]/90 text-black' : 'text-white/80 hover:bg-white/10 hover:text-white'
      }`}
    >
      {children}
      <span className="hidden md:inline short:hidden">{label}</span>
    </button>
  );
}

const IconCamera = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 8h3l2-3h8l2 3h3v11H3z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
);
const IconSound = ({ muted }: { muted: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 9h4l5-4v14l-5-4H4z" />
    {muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M17 8.5a5 5 0 010 7M19.5 6a8.5 8.5 0 010 12" />}
  </svg>
);

/** Speed, gear, rev bar, lap times, warnings — written straight to the DOM every animation frame. */
function Telemetry() {
  const speed = useRef<HTMLSpanElement>(null);
  const gear = useRef<HTMLSpanElement>(null);
  const rev = useRef<HTMLDivElement>(null);
  const lap = useRef<HTMLSpanElement>(null);
  const warn = useRef<HTMLDivElement>(null);
  const dot = useRef<SVGGElement>(null);
  const tc = useRef<HTMLSpanElement>(null);
  const spec = FERRARI_458_DRIVE;

  useEffect(() => {
    let raf = 0;
    let lastWarn = '';
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (speed.current) speed.current.textContent = String(Math.round(telemetry.speedKmh));
      if (gear.current) gear.current.textContent = telemetry.gear < 0 ? 'R' : String(telemetry.gear);
      if (rev.current) {
        const f = Math.min(1, telemetry.rpm / spec.redline);
        rev.current.style.width = `${f * 100}%`;
        rev.current.style.background = telemetry.rpm > spec.upshiftRpm - 400 ? '#ff3b2f' : telemetry.rpm > 7000 ? '#f2b84b' : 'var(--accent)';
      }
      if (tc.current) tc.current.style.opacity = telemetry.assist ? '1' : '0.25';
      if (lap.current) lap.current.textContent = formatLap(telemetry.lapTime);
      const w = telemetry.wrongWay ? 'WRONG WAY' : telemetry.offTrack ? 'OFF TRACK' : '';
      if (warn.current && w !== lastWarn) {
        warn.current.textContent = w;
        warn.current.style.opacity = w ? '1' : '0';
        lastWarn = w;
      }
      if (dot.current) {
        const deg = (-telemetry.heading * 180) / Math.PI;
        dot.current.setAttribute('transform', `translate(${telemetry.x} ${telemetry.z}) rotate(${deg})`);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [spec]);

  const lastLap = useDriveStore((s) => s.lastLap);
  const bestLap = useDriveStore((s) => s.bestLap);
  const lapCount = useDriveStore((s) => s.lapCount);
  const newBest = useDriveStore((s) => s.newBest);
  const assists = useDriveStore((s) => s.assists);

  return (
    <>
      {/* lap timing (top left, under the logo) */}
      <div className={`absolute left-3 top-[76px] w-[200px] rounded-xl px-4 py-3 md:left-5 md:top-[88px] short:left-1.5 short:top-[38px] short:w-[118px] short:rounded-lg short:px-2.5 short:py-1 ${panel}`}>
        <div className="text-[9px] tracking-[0.3em] text-white/45 short:text-[8px]">LAP {lapCount + 1}</div>
        <span ref={lap} className="mt-0.5 block text-[22px] font-light tabular-nums tracking-wide short:mt-0 short:text-[14px] short:leading-tight">
          –:––.–––
        </span>
        <dl className="mt-2 grid grid-cols-2 gap-2 border-t border-white/10 pt-2 text-[11px] short:mt-1 short:gap-1 short:pt-1 short:text-[9.5px]">
          <div>
            <dt className="text-[9px] tracking-widest text-white/40 short:text-[7.5px]">LAST</dt>
            <dd className={`tabular-nums ${newBest && lastLap !== null ? 'text-[var(--accent)]' : ''}`}>{formatLap(lastLap)}</dd>
          </div>
          <div>
            <dt className="text-[9px] tracking-widest text-white/40 short:text-[7.5px]">BEST</dt>
            <dd className="tabular-nums">{formatLap(bestLap)}</dd>
          </div>
        </dl>
      </div>

      {/* track map (top right) */}
      <MiniMap dotRef={dot} />

      {/* warning banner */}
      <div
        ref={warn}
        className="absolute left-1/2 top-[22%] -translate-x-1/2 rounded-full bg-red-600/80 px-5 py-1.5 text-[12px] font-semibold tracking-[0.35em] opacity-0 short:top-[18%] short:px-3.5 short:py-1 short:text-[10px] transition-opacity"
        aria-live="polite"
      />

      {/* speedometer (bottom right) */}
      <div className={`absolute bottom-4 right-3 w-[230px] rounded-2xl px-5 pb-4 pt-3 md:bottom-6 md:right-6 [@media(pointer:coarse)]:bottom-4 [@media(pointer:coarse)]:left-1/2 [@media(pointer:coarse)]:right-auto [@media(pointer:coarse)]:w-[200px] [@media(pointer:coarse)]:-translate-x-1/2 [@media(pointer:coarse)]:py-2 short:bottom-1.5! short:w-[132px]! short:rounded-xl short:px-2.5! short:py-1! ${panel}`}>
        <div className="flex items-end justify-between">
          <div>
            <span ref={speed} className="text-[52px] font-extralight leading-none tabular-nums short:text-[24px]">
              0
            </span>
            <span className="ml-1.5 text-[10px] tracking-[0.25em] text-white/50 short:ml-1 short:text-[8px]">KM/H</span>
          </div>
          <div className="text-right">
            <div className="text-[9px] tracking-[0.3em] text-white/45 short:text-[7px]">GEAR</div>
            <span ref={gear} className="text-[34px] font-light leading-none text-[var(--accent)] short:text-[17px]">
              1
            </span>
          </div>
        </div>
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10 short:mt-1 short:h-1">
          <div ref={rev} className="h-full rounded-full" style={{ width: '10%', background: 'var(--accent)' }} />
        </div>
        <div className="mt-1 flex justify-between text-[9px] tabular-nums text-white/35 short:mt-0.5 short:text-[7.5px]">
          <span>
            RPM
            {assists ? (
              <span ref={tc} className="ml-2 rounded bg-amber-400/90 px-1 font-semibold text-black" style={{ opacity: 0.25 }} title="Traction / stability control">
                TC
              </span>
            ) : (
              <span className="ml-2 text-amber-300/80">TC OFF</span>
            )}
          </span>
          <span>{spec.redline}</span>
        </div>
      </div>
    </>
  );
}

function MiniMap({ dotRef }: { dotRef: React.RefObject<SVGGElement | null> }) {
  const track = useMemo(() => getTrack(), []);
  const { d, box } = useMemo(() => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const pts: string[] = [];
    for (let i = 0; i < track.n; i += 6) {
      const x = track.px[i];
      const z = track.pz[i];
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
      pts.push(`${x.toFixed(1)},${z.toFixed(1)}`);
    }
    const pad = 25;
    return { d: `M${pts.join('L')}Z`, box: `${minX - pad} ${minZ - pad} ${maxX - minX + pad * 2} ${maxZ - minZ + pad * 2}` };
  }, [track]);
  const sx = track.px[0];
  const sz = track.pz[0];
  const nx = track.tz[0];
  const nz = -track.tx[0];
  return (
    <div className={`absolute right-3 top-[76px] hidden rounded-xl p-2 sm:block md:right-5 md:top-[88px] [@media(pointer:coarse)_and_(max-height:520px)]:hidden ${panel}`}>
      {/* plain x → right, z → down: the top view rotated 180° (not mirrored) */}
      <svg viewBox={box} width="170" height="130" aria-label={`${TRACK.name} map`}>
        <path d={d} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth={16} strokeLinejoin="round" />
        <path d={d} fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth={5} strokeLinejoin="round" />
        <line x1={sx - nx * 12} y1={sz - nz * 12} x2={sx + nx * 12} y2={sz + nz * 12} stroke="#e2b77a" strokeWidth={4} />
        <g ref={dotRef}>
          <path d="M0,13 L8,-8 L0,-3 L-8,-8 Z" fill="#ff3b2f" stroke="#fff" strokeWidth={2} />
        </g>
      </svg>
      <div className="mt-1 text-center text-[9px] tracking-[0.3em] text-white/45">{TRACK.name.toUpperCase()}</div>
    </div>
  );
}

/** On-screen steering buttons and pedals for touch devices. */
function TouchControls() {
  const [held, setHeld] = useState<Record<string, boolean>>({});
  const bind = (key: keyof typeof touchInput) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      touchInput[key] = true;
      setHeld((h) => ({ ...h, [key]: true }));
    },
    onPointerUp: () => {
      touchInput[key] = false;
      setHeld((h) => ({ ...h, [key]: false }));
    },
    onPointerCancel: () => {
      touchInput[key] = false;
      setHeld((h) => ({ ...h, [key]: false }));
    },
  });
  useEffect(
    () => () => {
      for (const k of Object.keys(touchInput) as (keyof typeof touchInput)[]) touchInput[k] = false;
    },
    [],
  );
  const pad = (on: boolean) =>
    `flex touch-none select-none items-center justify-center rounded-2xl border text-[11px] tracking-[0.25em] backdrop-blur-sm transition-colors ${
      on ? 'border-[var(--accent)] bg-[var(--accent)]/40' : 'border-white/20 bg-black/35'
    }`;
  const autoSteer = useDriveStore((st) => st.autoSteer);
  if (autoSteer) {
    // pedals only: the car steers itself along the road
    const pedal = (on: boolean) =>
      `flex touch-none select-none flex-col items-center justify-end overflow-hidden rounded-[18px] border-2 pb-2 text-[10px] font-semibold tracking-[0.25em] shadow-[0_10px_30px_rgba(0,0,0,0.45)] backdrop-blur-sm transition-[transform,background-color] duration-75 ${
        on ? 'scale-[0.96] border-[var(--accent)] bg-[var(--accent)]/45' : 'border-white/25 bg-black/45'
      }`;
    const ridges = (
      <span className="pointer-events-none absolute inset-x-3 top-3 bottom-8 flex flex-col justify-between" aria-hidden>
        {Array.from({ length: 4 }, (_, i) => (
          <span key={i} className="h-1.5 rounded-full bg-white/20" />
        ))}
      </span>
    );
    return (
      <>
        <button type="button" data-control="brakePedal" aria-label="Brake (hold at a standstill to reverse)" className={`${pedal(!!held.brake)} pointer-events-auto absolute bottom-4 left-4 h-24 w-[76px] md:h-28 md:w-20 short:bottom-1.5 short:left-1.5 short:h-[72px] short:w-14 short:rounded-2xl`} {...bind('brake')}>
          {ridges}
          BRAKE
        </button>
        <button type="button" data-control="gasPedal" aria-label="Throttle" className={`${pedal(!!held.throttle)} pointer-events-auto absolute bottom-4 right-4 h-28 w-[76px] md:h-32 md:w-20 short:bottom-1.5 short:right-1.5 short:h-[88px] short:w-14 short:rounded-2xl`} {...bind('throttle')}>
          {ridges}
          GAS
        </button>
      </>
    );
  }
  return (
    <>
      <div className="pointer-events-auto absolute bottom-5 left-5 flex gap-3">
        <button type="button" aria-label="Steer left" className={`${pad(!!held.left)} h-20 w-20`} {...bind('left')}>
          ◀
        </button>
        <button type="button" aria-label="Steer right" className={`${pad(!!held.right)} h-20 w-20`} {...bind('right')}>
          ▶
        </button>
      </div>
      <div className="pointer-events-auto absolute bottom-5 right-5 flex items-end gap-3">
        <button type="button" aria-label="Handbrake" className={`${pad(!!held.handbrake)} h-14 w-16`} {...bind('handbrake')}>
          HB
        </button>
        <button type="button" aria-label="Brake" className={`${pad(!!held.brake)} h-20 w-20`} {...bind('brake')}>
          BRAKE
        </button>
        <button type="button" aria-label="Throttle" className={`${pad(!!held.throttle)} h-28 w-20`} {...bind('throttle')}>
          GAS
        </button>
      </div>
    </>
  );
}

const TOUCH_HELP_ROWS: [string, string][] = [
  ['GAS', 'Hold to accelerate'],
  ['BRAKE', 'Hold to brake · hold at a standstill to reverse'],
  ['Steering', 'Automatic: the car follows the road and can’t leave it'],
  ['Camera button', 'Chase · far · cockpit · bonnet'],
  ['Reset car', 'Back on the track'],
];

const HELP_ROWS: [string, string][] = [
  ['W / ↑', 'Throttle'],
  ['S / ↓', 'Brake · hold at a standstill to reverse'],
  ['A D / ← →', 'Steer'],
  ['Space', 'Handbrake'],
  ['C', 'Change camera (chase · far · cockpit · bonnet)'],
  ['R', 'Put the car back on the track'],
  ['L', 'Headlights'],
  ['T', 'Traction & stability control on / off'],
  ['M', 'Mute engine sound'],
  ['Esc / P', 'Pause'],
  ['Gamepad', 'Stick steer · RT gas · LT brake · A handbrake · Y camera · X reset'],
];

function HelpCard({ onClose }: { onClose: () => void }) {
  return (
    <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/45 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Driving controls" className={`max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl p-6 short:p-4 ${panel}`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-[12px] tracking-[0.35em] text-white/80">DRIVING CONTROLS</h2>
          <button type="button" onClick={onClose} aria-label="Close help" className="rounded-md p-1 text-white/60 hover:bg-white/10 hover:text-white">
            <IconClose />
          </button>
        </div>
        <dl className="space-y-2.5">
          {(useDriveStore.getState().autoSteer ? TOUCH_HELP_ROWS : HELP_ROWS).map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-6 text-[12px]">
              <dt>
                <kbd className="rounded border border-white/15 bg-white/5 px-2 py-0.5 font-sans text-[11px] text-white/85">{k}</kbd>
              </dt>
              <dd className="text-right text-white/60">{v}</dd>
            </div>
          ))}
        </dl>
        <button type="button" onClick={onClose} className="mt-6 w-full rounded-full bg-[var(--accent)] py-2.5 text-[12px] font-semibold tracking-[0.3em] text-black">
          DRIVE
        </button>
      </div>
    </div>
  );
}

function PauseMenu({ onLeave }: { onLeave: () => void }) {
  const { setPaused, requestReset, setHelpOpen } = useDriveStore.getState();
  const item = 'w-full rounded-full border border-white/15 py-2.5 text-[12px] tracking-[0.3em] transition-colors hover:bg-white/10';
  return (
    <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/55 p-4">
      <div role="dialog" aria-modal="true" aria-label="Paused" className={`flex max-h-[92dvh] w-full max-w-xs flex-col gap-3 overflow-y-auto rounded-2xl p-6 text-center short:gap-2 short:p-4 ${panel}`}>
        <h2 className="mb-2 text-[12px] tracking-[0.4em] text-white/70">PAUSED</h2>
        <button type="button" className="w-full rounded-full bg-[var(--accent)] py-2.5 text-[12px] font-semibold tracking-[0.3em] text-black" onClick={() => setPaused(false)}>
          RESUME
        </button>
        <button
          type="button"
          className={item}
          onClick={() => {
            requestReset(true);
            setPaused(false);
          }}
        >
          RESTART FROM GRID
        </button>
        <button
          type="button"
          className={item}
          onClick={() => {
            setPaused(false);
            setHelpOpen(true);
          }}
        >
          CONTROLS
        </button>
        <button type="button" className={item} onClick={onLeave}>
          BACK TO SHOWROOM
        </button>
      </div>
    </div>
  );
}

export function DriveHUD() {
  const router = useRouter();
  const isTouch = useIsTouch();
  const camera = useDriveStore((s) => s.camera);
  const muted = useDriveStore((s) => s.muted);
  const headlights = useDriveStore((s) => s.headlights);
  const paused = useDriveStore((s) => s.paused);
  const helpOpen = useDriveStore((s) => s.helpOpen);
  const { cycleCamera, toggleMute, toggleHeadlights, requestReset, setHelpOpen, setPaused } = useDriveStore.getState();
  const vehicle = getVehicle(DRIVE_CAR_ID)!;
  const leave = () => router.push('/showroom');

  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none text-white">
      <header className="flex items-start justify-between gap-3 p-3 md:p-5 short:gap-2 short:p-1.5">
        <div className={`pointer-events-auto flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 sm:px-4 short:rounded-lg short:px-2 short:py-1 ${panel}`}>
          <button type="button" onClick={leave} title="Back to showroom" aria-label="Back to showroom" data-control="leaveDrive" className="flex items-center gap-2 text-white/70 hover:text-white">
            <IconBack width={16} height={16} className="short:h-3.5 short:w-3.5" />
            <LogoMark className="text-[var(--accent)] short:h-4 short:w-auto" />
          </button>
          <div className="hidden leading-tight sm:block short:hidden">
            <div className="text-[12px] font-semibold tracking-[0.3em]">TEST DRIVE</div>
            <div className="text-[9px] tracking-[0.25em] text-white/50">{vehicle.name.toUpperCase()} · {TRACK.name.toUpperCase()}</div>
          </div>
        </div>
        <nav className={`pointer-events-auto flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-xl p-1 sm:gap-1 short:gap-0 short:rounded-lg short:p-0.5 ${panel}`} aria-label="Drive controls">
          <HudButton label={CAMERA_LABEL[camera]} onClick={cycleCamera} shortcut="C">
            <IconCamera />
          </HudButton>
          <HudButton label="Reset car" onClick={() => requestReset(false)} shortcut="R">
            <IconReset />
          </HudButton>
          <HudButton label="Lights" onClick={toggleHeadlights} active={headlights} shortcut="L">
            <IconHeadlight />
          </HudButton>
          <HudButton label={muted ? 'Sound off' : 'Sound on'} onClick={toggleMute} active={!muted} shortcut="M">
            <IconSound muted={muted} />
          </HudButton>
          <HudButton label="Help" onClick={() => setHelpOpen(!helpOpen)} active={helpOpen} shortcut="H">
            <IconHelp />
          </HudButton>
          <HudButton label="Pause" onClick={() => setPaused(true)} shortcut="Esc">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          </HudButton>
        </nav>
      </header>

      <Telemetry />
      {isTouch && !paused && !helpOpen && <TouchControls />}
      {helpOpen && <HelpCard onClose={() => setHelpOpen(false)} />}
      {paused && !helpOpen && <PauseMenu onLeave={leave} />}

    </div>
  );
}

/** Loader shown until the car is on the grid and every shader is compiled. */
export function DriveLoading() {
  const { progress, active } = useProgress();
  const warmed = useDriveStore((s) => s.warmedUp);
  const [hidden, setHidden] = useState(false);
  const done = warmed && !active;
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setHidden(true), 700);
    return () => clearTimeout(t);
  }, [done]);
  if (hidden) return null;
  const pct = Math.round(done ? 100 : Math.min(99, progress));
  return (
    <div
      className={`pointer-events-auto fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0b0a09] transition-opacity duration-500 ${done ? 'opacity-0' : 'opacity-100'}`}
      role="status"
      aria-live="polite"
    >
      <LogoMark className="mb-5 text-[var(--accent)]" width={84} height={32} />
      <div className="text-sm tracking-[0.5em] text-white/90">TEST DRIVE</div>
      <div className="mt-1 text-[10px] tracking-[0.35em] text-white/45">{TRACK.name.toUpperCase()}</div>
      <div className="mt-10 h-px w-64 overflow-hidden bg-white/10">
        <div className="h-full bg-[var(--accent)] transition-[width] duration-300" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-3 flex w-64 justify-between text-[11px] text-white/45">
        <span>{progress >= 100 ? 'Warming up the engine' : 'Loading track'}</span>
        <span className="tabular-nums">{pct}%</span>
      </div>
    </div>
  );
}
