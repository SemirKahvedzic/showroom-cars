'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { GUIDE, GUIDE_TIPS, type GuideAction, type GuideTopic } from '@/config/guide';
import { VENUES } from '@/config/venues';
import { getVehicle } from '@/config/vehicles';
import { getArtPiece } from '@/config/gallery';
import { isDrivable } from '@/config/drive';
import { useShowroomStore } from '@/store/useShowroomStore';
import { PhotoAvatar } from './PhotoAvatar';

const panel = 'bg-black/45 backdrop-blur-md border border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.35)]';
const TYPE_CPS = 48; // typewriter speed (characters per second)

type Line = { text: string; topic?: GuideTopic; tip?: boolean };

/**
 * The showroom host, under the logo: greets the visitor, tells them about the
 * square (topics), reacts to what they walk up to (cars, art) and can walk the
 * camera to whatever the host is talking about. Text only: every line is typed
 * into the bubble while the portrait animates (no voice).
 */
export function Guide() {
  const router = useRouter();
  const GUIDE_TOPICS = VENUES[useShowroomStore((s) => s.venue)].topics;
  const revealed = useShowroomStore((s) => s.warmedUp && s.lightingReady && s.perfCalibrated);
  const inspecting = useShowroomStore((s) => !!s.selectedId || !!s.occupiedCarId);
  // phones in landscape have little height: start as the small avatar there
  const [open, setOpen] = useState(() => typeof window === 'undefined' || !(window.matchMedia('(pointer: coarse)').matches && window.innerHeight < 600));
  const [line, setLine] = useState<Line | null>(null);
  const [lineIdx, setLineIdx] = useState(0);
  const [shown, setShown] = useState(0); // typed characters
  const greeted = useRef(false);
  const lineRef = useRef<Line | null>(null);
  /** a tour line is still being typed (a contextual tip must not cut it off) */
  const typingRef = useRef(false);
  useEffect(() => {
    lineRef.current = line;
    typingRef.current = !!line && shown < line.text.length;
  }, [line, shown]);

  const say = useCallback((l: Line, idx = 0) => {
    setLine(l);
    setLineIdx(idx);
    setShown(0);
  }, []);

  const startTopic = useCallback(
    (t: GuideTopic, reveal = true) => {
      if (reveal) setOpen(true);
      say({ text: t.lines[0], topic: t }, 0);
    },
    [say],
  );

  // greet once the showroom is revealed
  useEffect(() => {
    if (!revealed || greeted.current) return;
    greeted.current = true;
    // greet (without popping the card open on small touch screens)
    const t = setTimeout(() => startTopic(GUIDE_TOPICS[0], false), 900);
    return () => clearTimeout(t);
  }, [revealed, startTopic]);

  // typewriter
  useEffect(() => {
    if (!line || shown >= line.text.length) return;
    const id = setTimeout(() => setShown((n) => Math.min(line.text.length, n + 2)), 2000 / TYPE_CPS);
    return () => clearTimeout(id);
  }, [line, shown]);

  // contextual tips when the visitor walks up to a car or an artwork (store subscription);
  // they never cut off a tour line that is still being typed
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = useShowroomStore.subscribe((st, prev) => {
      const ready = st.warmedUp && st.lightingReady && st.perfCalibrated;
      if (!ready || st.mode !== 'explore') return;
      let text: string | null = null;
      if (st.nearbyCarId && st.nearbyCarId !== prev.nearbyCarId) {
        const v = getVehicle(st.nearbyCarId);
        if (v) text = (isDrivable(v.id) ? GUIDE_TIPS.carDrivable : GUIDE_TIPS.car).replace('{name}', v.name).replace('{subtitle}', v.subtitle);
      } else if (st.nearbyArtId && st.nearbyArtId !== prev.nearbyArtId) {
        const art = getArtPiece(st.nearbyArtId);
        if (art) text = (art.kind === 'product' ? GUIDE_TIPS.product : GUIDE_TIPS.art).replace('{title}', art.title).replace('{subtitle}', art.subtitle);
      }
      if (!text) return;
      const tip = text;
      if (timer) clearTimeout(timer);
      // wait until the visitor actually stops at it (walking past doesn't trigger a tip)
      timer = setTimeout(() => {
        const s = useShowroomStore.getState();
        if (!s.nearbyCarId && !s.nearbyArtId) return;
        const cur = lineRef.current;
        if (cur && !cur.tip && typingRef.current) return; // let the tour line finish
        say({ text: tip, tip: true });
      }, 700);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, [say]);

  const runAction = (a: GuideAction) => {
    const st = useShowroomStore.getState();
    if (a.kind === 'inspect') st.inspectVehicle(a.carId);
    else if (a.kind === 'goto') st.gotoView(a.position, a.target);
    else if (a.kind === 'venue') {
      if (document.pointerLockElement) document.exitPointerLock();
      router.push(a.venue === 'villa' ? '/villa' : '/showroom');
    } else st.requestDrive('rosso');
  };

  const next = () => {
    const t = line?.topic;
    if (t && lineIdx < t.lines.length - 1) say({ text: t.lines[lineIdx + 1], topic: t }, lineIdx + 1);
    else {
      const i = t ? GUIDE_TOPICS.findIndex((x) => x.id === t.id) : -1;
      startTopic(GUIDE_TOPICS[(i + 1) % GUIDE_TOPICS.length]);
    }
  };

  const compact = !open || inspecting;
  const typed = line ? line.text.slice(0, shown) : '';
  // the portrait "talks" while the line is being typed
  const talking = !!line && shown < line.text.length;
  const topic = line?.topic;
  const lastLine = topic ? lineIdx === topic.lines.length - 1 : true;

  if (!revealed) return null;
  return (
    <div className="pointer-events-auto absolute left-3 top-[76px] z-[11] md:left-5 md:top-[88px] short:left-2 short:top-[46px]" data-guide>
      {compact ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          title={`${GUIDE.name} · ${GUIDE.role}`}
          aria-label={`Open ${GUIDE.name}, your showroom host`}
          className="relative rounded-full transition hover:scale-105"
        >
          <div className="h-16 w-16 short:h-11 short:w-11">
            <PhotoAvatar talking={talking} size="100%" />
          </div>
          {!inspecting && <span className="absolute right-0 top-0 h-3.5 w-3.5 rounded-full border-2 border-black bg-[var(--accent)]" />}
        </button>
      ) : (
        <div className={`max-h-[calc(100dvh-96px)] w-[min(300px,calc(100vw-24px))] overflow-y-auto rounded-2xl p-3 short:max-h-[calc(100dvh-56px)] short:w-[260px] short:p-2 ${panel}`} role="region" aria-label={`${GUIDE.name}, showroom host`}>
          {/* portrait */}
          <div className="relative flex justify-center pt-1">
            <div className="h-[132px] w-[132px] [@media(max-height:620px)]:h-[84px] [@media(max-height:620px)]:w-[84px] short:h-[60px] short:w-[60px]">
              <PhotoAvatar talking={talking} size="100%" />
            </div>
            <div className="absolute right-0 top-0 flex items-center gap-0.5">
              <button type="button" onClick={() => setOpen(false)} title="Minimise" aria-label="Minimise host" className="rounded-md p-1.5 text-white/60 hover:bg-white/10 hover:text-white">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                  <path d="M6 12h12" />
                </svg>
              </button>
            </div>
          </div>
          {/* name */}
          <div className="mt-2 text-center leading-tight">
            <div className="text-[15px] font-semibold tracking-wide">{GUIDE.name}</div>
            <div className="mt-0.5 text-[9px] tracking-[0.28em] text-white/45">{GUIDE.role.toUpperCase()}</div>
          </div>
          {/* speech bubble */}
          <div className="relative mt-3 rounded-xl bg-white/[0.06] px-3 py-2.5">
            <span className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 bg-white/[0.06]" aria-hidden />
            <p className="min-h-[60px] text-[12.5px] leading-relaxed text-white/90" aria-live="polite">
              {typed}
              {line && shown < line.text.length && <span className="ml-0.5 inline-block h-3 w-[2px] translate-y-0.5 animate-pulse bg-white/70" />}
            </p>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
            {topic?.action && lastLine && (
              <button
                type="button"
                onClick={() => runAction(topic.action!)}
                className="rounded-full bg-[var(--accent)] px-3 py-1 text-[11px] font-semibold tracking-wide text-black transition hover:brightness-110"
              >
                {topic.action.label}
              </button>
            )}
            <button type="button" onClick={next} className="rounded-full border border-white/20 px-3 py-1 text-[11px] tracking-wide text-white/85 transition hover:bg-white/10">
              {topic && !lastLine ? 'Continue' : 'Next topic'} →
            </button>
          </div>
          <div className="mt-2.5 flex flex-wrap justify-center gap-1 border-t border-white/10 pt-2">
            {GUIDE_TOPICS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => startTopic(t)}
                aria-pressed={topic?.id === t.id}
                className={`rounded-full px-2.5 py-0.5 text-[10.5px] tracking-wide transition ${
                  topic?.id === t.id ? 'bg-white/20 text-white' : 'text-white/60 hover:bg-white/10 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
