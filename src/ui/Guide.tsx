'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { GUIDE_TIPS, HOST, type GuideAction, type GuideTopic } from '@/config/guide';
import { VENUES } from '@/config/venues';
import { getVehicle } from '@/config/vehicles';
import { getArtPiece } from '@/config/gallery';
import { isDrivable } from '@/config/drive';
import { useShowroomStore } from '@/store/useShowroomStore';
import { speak, speechSupported, speechUnlocked, stopSpeech, unlockSpeech } from './speech';

const VOICE_KEY = 'solare.hostVoice';

const panel = 'bg-black/45 backdrop-blur-md border border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.35)]';
const TYPE_CPS = 48; // typewriter speed (characters per second)
/** pause after a presentation line before the next one (s), plus reading time per character */
const TIP_PAUSE = 1.6;
const TIP_READ_PER_CHAR = 0.035;
/** a presentation heard to the end isn't repeated when the visitor comes back within this time (ms) */
const REPEAT_COOLDOWN = 3 * 60_000;

type Line = { text: string; topic?: GuideTopic; tip?: boolean };

const fill = (tpl: string, vars: Record<string, string>) => tpl.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');

/** Splits a description into speakable lines: whole sentences, at most ~210 characters each, the first `max` lines. */
function sentenceLines(text: string, max: number) {
  const sentences = text.match(/[^.!?]+[.!?]+["”’)]?\s*/g)?.map((s) => s.trim()) ?? [text];
  const out: string[] = [];
  for (const s of sentences) {
    const last = out[out.length - 1];
    if (last && last.length + s.length < 210) out[out.length - 1] = `${last} ${s}`;
    else out.push(s);
    if (out.length > max) break;
  }
  return out.slice(0, max);
}

/** How the host presents a spec ("0–100 km/h in 3.4 s", "a top speed of 325 km/h"). */
function specPhrase({ label, value }: { label: string; value: string }) {
  if (/^power$/i.test(label)) return value;
  if (/top speed/i.test(label)) return `a top speed of ${value}`;
  if (/^0/.test(label)) return `${label} in ${value}`;
  return `${label.toLowerCase()} ${value}`;
}
const joinList = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** What the host says when the visitor stops at a car or an artwork (a short presentation, one line after another). */
function presentation(carId: string | null, artId: string | null): GuideTopic | null {
  if (carId) {
    const v = getVehicle(carId);
    if (!v) return null;
    const lines = [fill(GUIDE_TIPS.car, { name: v.name, subtitle: v.subtitle })];
    if (v.specs.length) lines.push(fill(GUIDE_TIPS.carSpecs, { specs: joinList(v.specs.map(specPhrase)) }));
    lines.push(isDrivable(v.id) ? GUIDE_TIPS.carDrivableEnd : GUIDE_TIPS.carEnd);
    return { id: `car:${v.id}`, label: v.name, lines };
  }
  const art = getArtPiece(artId);
  if (!art) return null;
  const intro = fill(art.kind === 'painting' ? GUIDE_TIPS.painting : art.kind === 'product' ? GUIDE_TIPS.product : GUIDE_TIPS.sculpture, {
    title: art.title,
    subtitle: art.kind === 'painting' ? art.subtitle.replace(' · ', ', ') : art.subtitle.charAt(0).toLowerCase() + art.subtitle.slice(1),
  });
  return {
    id: `art:${art.id}`,
    label: art.title,
    lines: [intro, ...sentenceLines(art.description, 2), art.kind === 'product' ? GUIDE_TIPS.productEnd : GUIDE_TIPS.artEnd],
  };
}

/**
 * The host's words, under the logo. The host herself is a 3D figure in the
 * scene (src/scene/piazza/hostBrain.ts) who walks with the visitor; this card
 * shows what she says: the greeting, the tour topics, and a short presentation
 * of every car or artwork the visitor stops at (lines advance on their own while
 * the visitor stays there). Lines are typed and read aloud (speech.ts, after the first
 * click or key press; the speaker button mutes her). While she speaks the store's
 * `hostSpeaking` is set and the figure gestures.
 */
export function Guide() {
  const router = useRouter();
  const GUIDE_TOPICS = VENUES[useShowroomStore((s) => s.venue)].topics;
  const revealed = useShowroomStore((s) => s.warmedUp && s.lightingReady && s.perfCalibrated);
  const inspecting = useShowroomStore((s) => !!s.selectedId || !!s.occupiedCarId);
  // phones in landscape have little height: start as the small chip there
  const [open, setOpen] = useState(() => typeof window === 'undefined' || !(window.matchMedia('(pointer: coarse)').matches && window.innerHeight < 600));
  const [line, setLine] = useState<Line | null>(null);
  const [lineIdx, setLineIdx] = useState(0);
  const [shown, setShown] = useState(0); // typed characters
  const greeted = useRef(false);
  // ---- voice (Web Speech API; the browser only allows it after the first click / key press) ----
  // (the card only renders on the client once the scene is revealed, so reading storage here is safe)
  const [voiceOn, setVoiceOn] = useState(() => {
    try {
      return typeof window === 'undefined' || localStorage.getItem(VOICE_KEY) !== 'off';
    } catch {
      return true; // storage blocked: voice stays on
    }
  });
  const voiceRef = useRef(voiceOn);
  /** her voice is audible right now */
  const [voicing, setVoicing] = useState(false);
  /** the current line has been spoken to the end (or isn't spoken at all) */
  const [audioDone, setAudioDone] = useState(true);
  const lineRef = useRef<Line | null>(null);
  const spokenRef = useRef<Line | null>(null);
  /** presentations already given: the last line said and when (coming back resumes instead of repeating) */
  const heardRef = useRef(new Map<string, { idx: number; at: number }>());

  const speakLine = useCallback((l: Line) => {
    if (!voiceRef.current || !speechSupported() || !speechUnlocked()) {
      setVoicing(false);
      setAudioDone(true);
      return;
    }
    spokenRef.current = l;
    setAudioDone(false);
    void speak(l.text, HOST, {
      onStart: () => {
        if (lineRef.current === l) setVoicing(true);
      },
      onEnd: () => {
        if (lineRef.current !== l) return;
        setVoicing(false);
        setAudioDone(true);
      },
    });
  }, []);

  /** a tour line is still being typed or spoken (a presentation must not cut it off) */
  const busyRef = useRef(false);
  /** the current line belongs to a presentation (a newer one may replace it) */
  const lineRefTip = useRef(false);
  useEffect(() => {
    busyRef.current = (!!line && shown < line.text.length) || voicing;
    lineRefTip.current = !!line?.tip;
  }, [line, shown, voicing]);

  const say = useCallback(
    (l: Line, idx = 0) => {
      if (l.tip && l.topic) heardRef.current.set(l.topic.id, { idx, at: Date.now() });
      lineRef.current = l;
      setLine(l);
      setLineIdx(idx);
      setShown(0);
      speakLine(l);
    },
    [speakLine],
  );

  // the first click / tap / key press unlocks speech: then she says the current line out loud
  useEffect(() => {
    const unlock = () => {
      unlockSpeech();
      const l = lineRef.current;
      if (l && spokenRef.current !== l) speakLine(l);
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      stopSpeech();
    };
  }, [speakLine]);

  const toggleVoice = () => {
    const on = !voiceRef.current;
    voiceRef.current = on;
    setVoiceOn(on);
    try {
      localStorage.setItem(VOICE_KEY, on ? 'on' : 'off');
    } catch {
      /* not remembered */
    }
    if (on) {
      unlockSpeech();
      if (lineRef.current) speakLine(lineRef.current);
    } else {
      stopSpeech();
      setVoicing(false);
      setAudioDone(true);
    }
  };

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
  }, [revealed, startTopic, GUIDE_TOPICS]);

  // typewriter
  useEffect(() => {
    if (!line || shown >= line.text.length) return;
    const id = setTimeout(() => setShown((n) => Math.min(line.text.length, n + 2)), 2000 / TYPE_CPS);
    return () => clearTimeout(id);
  }, [line, shown]);

  // the 3D host gestures while a line is typed or spoken
  const typing = !!line && shown < line.text.length;
  const talking = typing || voicing;
  useEffect(() => {
    useShowroomStore.getState().setHostSpeaking(talking);
  }, [talking]);
  useEffect(() => () => useShowroomStore.getState().setHostSpeaking(false), []);

  // presentations: when the visitor stops at a car or an artwork, the host tells them about it;
  // they never cut off a tour line that is still being typed
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = useShowroomStore.subscribe((st, prev) => {
      const ready = st.warmedUp && st.lightingReady && st.perfCalibrated;
      if (!ready || st.mode !== 'explore') return;
      const carChanged = !!st.nearbyCarId && st.nearbyCarId !== prev.nearbyCarId;
      const artChanged = !carChanged && !!st.nearbyArtId && st.nearbyArtId !== prev.nearbyArtId;
      if (!carChanged && !artChanged) return;
      const topic = presentation(carChanged ? st.nearbyCarId : null, artChanged ? st.nearbyArtId : null);
      if (!topic) return;
      if (timer) clearTimeout(timer);
      // wait until the visitor actually stops at it (walking past doesn't start a presentation)
      timer = setTimeout(() => {
        const s = useShowroomStore.getState();
        const still = topic.id === `car:${s.nearbyCarId}` || topic.id === `art:${s.nearbyArtId}`;
        if (!still) return;
        if (busyRef.current && !lineRefTip.current) return; // let the tour line finish
        // back at something she has already talked about: go on where she left off, and stay
        // quiet if she finished it a moment ago (glancing at a car every few seconds doesn't restart it)
        const cur = lineRef.current;
        if (cur?.tip && cur.topic?.id === topic.id && busyRef.current) return; // still saying that line
        const heard = heardRef.current.get(topic.id);
        let from = 0;
        if (heard && Date.now() - heard.at < REPEAT_COOLDOWN) {
          if (heard.idx >= topic.lines.length - 1) return; // already heard it all
          from = heard.idx + 1;
        }
        say({ text: topic.lines[from], topic, tip: true }, from);
      }, 900);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, [say]);

  // a presentation goes on by itself while the visitor stays at the piece
  useEffect(() => {
    if (!line?.tip || !line.topic || shown < line.text.length || !audioDone) return;
    const t = line.topic;
    if (lineIdx >= t.lines.length - 1) return;
    // spoken: a short breath after she finishes; silent: time to read the line
    const spoken = spokenRef.current === line;
    const id = setTimeout(
      () => {
        const s = useShowroomStore.getState();
        if (t.id !== `car:${s.nearbyCarId}` && t.id !== `art:${s.nearbyArtId}`) return; // walked away
        say({ text: t.lines[lineIdx + 1], topic: t, tip: true }, lineIdx + 1);
      },
      spoken ? 600 : (TIP_PAUSE + line.text.length * TIP_READ_PER_CHAR) * 1000,
    );
    return () => clearTimeout(id);
  }, [line, lineIdx, shown, audioDone, say]);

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
    if (t && lineIdx < t.lines.length - 1) say({ text: t.lines[lineIdx + 1], topic: t, tip: line?.tip }, lineIdx + 1);
    else {
      const i = t ? GUIDE_TOPICS.findIndex((x) => x.id === t.id) : -1;
      startTopic(GUIDE_TOPICS[(i + 1) % GUIDE_TOPICS.length]);
    }
  };

  const compact = !open || inspecting;
  const typed = line ? line.text.slice(0, shown) : '';
  const topic = line?.topic;
  const lastLine = topic ? lineIdx === topic.lines.length - 1 : true;

  if (!revealed) return null;
  return (
    <div className="pointer-events-auto absolute left-3 top-[76px] z-[11] md:left-5 md:top-[88px] short:left-2 short:top-[46px]" data-guide>
      {compact ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          title={`${HOST.name} · ${HOST.role}`}
          aria-label={`Open ${HOST.name}, your showroom host`}
          className={`flex max-w-[min(300px,calc(100vw-24px))] items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3 text-left transition hover:bg-black/55 ${panel}`}
        >
          <HostBadge talking={talking} small />
          <span className="min-w-0 leading-tight">
            <span className="block text-[11.5px] font-semibold tracking-wide">{HOST.name}</span>
            <span className="block truncate text-[10px] text-white/55">{talking ? typed : 'Tap to talk'}</span>
          </span>
        </button>
      ) : (
        <div className={`max-h-[calc(100dvh-96px)] w-[min(300px,calc(100vw-24px))] overflow-y-auto rounded-2xl p-3 short:max-h-[calc(100dvh-56px)] short:w-[260px] short:p-2 ${panel}`} role="region" aria-label={`${HOST.name}, showroom host`}>
          {/* name (the host herself walks beside you in the scene) */}
          <div className="flex items-center gap-2.5">
            <HostBadge talking={talking} />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-[14px] font-semibold tracking-wide">{HOST.name}</div>
              <div className="mt-0.5 text-[9px] tracking-[0.24em] text-white/45">{HOST.role.toUpperCase()}</div>
            </div>
            {speechSupported() && (
              <button
                type="button"
                onClick={toggleVoice}
                title={voiceOn ? `Mute ${HOST.name}` : `Unmute ${HOST.name}`}
                aria-label={voiceOn ? `Mute ${HOST.name}` : `Unmute ${HOST.name}`}
                aria-pressed={voiceOn}
                className={`self-start rounded-md p-1.5 hover:bg-white/10 ${voiceOn ? 'text-white/80 hover:text-white' : 'text-white/40 hover:text-white/70'}`}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 9h4l5-4v14l-5-4H4z" />
                  {voiceOn ? <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /> : <path d="M17 9l5 6M22 9l-5 6" />}
                </svg>
              </button>
            )}
            <button type="button" onClick={() => setOpen(false)} title="Minimise" aria-label="Minimise host" className="self-start rounded-md p-1.5 text-white/60 hover:bg-white/10 hover:text-white">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                <path d="M6 12h12" />
              </svg>
            </button>
          </div>
          {/* speech bubble */}
          <div className="relative mt-3 rounded-xl bg-white/[0.06] px-3 py-2.5">
            <span className="absolute -top-1.5 left-5 h-3 w-3 rotate-45 bg-white/[0.06]" aria-hidden />
            {topic && line?.tip && <div className="mb-1 text-[9px] font-semibold tracking-[0.22em] text-[var(--accent)]">{topic.label.toUpperCase()}</div>}
            <p className="min-h-[60px] text-[12.5px] leading-relaxed text-white/90" aria-live="polite">
              {typed}
              {typing && <span className="ml-0.5 inline-block h-3 w-[2px] translate-y-0.5 animate-pulse bg-white/70" />}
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

/** Initial in a ring (the host is the figure in the scene, not a portrait); the ring pulses while she speaks. */
function HostBadge({ talking, small }: { talking: boolean; small?: boolean }) {
  return (
    <span
      className={`relative flex shrink-0 items-center justify-center rounded-full border-2 border-[var(--accent)]/80 bg-[#1f5a4a] font-semibold text-white ${
        small ? 'h-8 w-8 text-[13px]' : 'h-10 w-10 text-[16px]'
      }`}
      aria-hidden
    >
      {HOST.name.charAt(0)}
      {talking && <span className="absolute inset-0 animate-ping rounded-full border border-[var(--accent)]/60" />}
    </span>
  );
}
