'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GUIDE } from '@/config/guide';
import { DRIVE_GUIDE_ROLE, DRIVE_TIPS, DRIVE_TOPICS, lapText, pick, type DriveTopic } from '@/config/driveGuide';
import { DriveCoach, type CoachEvent } from '@/drive/coach';
import { getTrack } from '@/drive/trackInstance';
import { telemetry, useDriveStore } from '@/store/useDriveStore';
import { speak, speechSupported, speechUnlocked, stopSpeech, unlockSpeech } from '../speech';
import { mouthPulse, PhotoAvatar } from '../PhotoAvatar';

const panel = 'bg-black/50 backdrop-blur-md border border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.35)]';
const TYPE_CPS = 55;

type Line = { text: string; urgent?: boolean };

/** How long a line stays up when it isn't read aloud (voice off / not unlocked). */
const readTime = (text: string) => 1800 + text.length * 55;

/**
 * The host as co-driver: rides along in the test drive. Explains the controls
 * for the visitor's device when the car is on the grid, then coaches live —
 * brake before the corners you arrive at too fast, how to get back from the
 * grass or the wrong way, gentler throttle when the traction control works hard
 * — and reads out every lap time. Every line is typed into a subtitle bubble and
 * spoken (engine lowered meanwhile); the bubble can be opened into topics.
 */
export function DriveGuide() {
  const ready = useDriveStore((s) => s.warmedUp);
  const helpOpen = useDriveStore((s) => s.helpOpen);
  const paused = useDriveStore((s) => s.paused);
  const touch = useDriveStore((s) => s.autoSteer);
  const [open, setOpen] = useState(false); // topics card
  const [voice, setVoice] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [line, setLine] = useState<Line | null>(null);
  const [shown, setShown] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [visible, setVisible] = useState(false); // subtitle bubble
  const [topicId, setTopicId] = useState<string | null>(null);

  const queue = useRef<Line[]>([]);
  const current = useRef<Line | null>(null);
  const voiceRef = useRef(true);
  const touchRef = useRef(touch);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    touchRef.current = touch;
  }, [touch]);

  // ---------------------------------------------------------------- speaking
  const playRef = useRef<(l: Line) => void>(() => undefined);
  const advance = useCallback(() => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    advanceTimer.current = null;
    const nextLine = queue.current.shift();
    if (nextLine) playRef.current(nextLine);
    else {
      current.current = null;
      // keep the last line up a moment, then tuck the bubble away
      if (hideTimer.current) clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => setVisible(false), 3500);
    }
  }, []);

  const play = useCallback(
    (l: Line) => {
      current.current = l;
      if (hideTimer.current) clearTimeout(hideTimer.current);
      setLine(l);
      setShown(0);
      setVisible(true);
      if (voiceRef.current && speechUnlocked()) {
        void speak(l.text, GUIDE, {
          onStart: () => {
            setSpeaking(true);
            useDriveStore.getState().setCoachSpeaking(true);
          },
          onEnd: () => {
            setSpeaking(false);
            useDriveStore.getState().setCoachSpeaking(false);
            if (current.current === l) advanceTimer.current = setTimeout(advance, 450);
          },
          onBoundary: mouthPulse,
        });
      } else {
        advanceTimer.current = setTimeout(advance, readTime(l.text));
      }
    },
    [advance],
  );
  useEffect(() => {
    playRef.current = play;
  }, [play]);

  /** Say something: urgent lines interrupt, the rest wait their turn (or are dropped if stale). */
  const say = useCallback(
    (text: string, opts: { urgent?: boolean; queueIfBusy?: boolean } = {}) => {
      const l = { text, urgent: opts.urgent };
      const busy = !!current.current;
      if (opts.urgent) {
        if (advanceTimer.current) clearTimeout(advanceTimer.current);
        stopSpeech();
        // put an interrupted intro line back after the warning
        if (current.current && !current.current.urgent) queue.current.unshift(current.current);
        play(l);
      } else if (!busy) play(l);
      else if (opts.queueIfBusy) queue.current.push(l);
    },
    [play],
  );

  const startTopic = useCallback(
    (t: DriveTopic) => {
      stopSpeech();
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
      setTopicId(t.id);
      const lines = t.lines.map((x) => ({ text: pick(x, touchRef.current) }));
      queue.current = lines.slice(1);
      play(lines[0]);
    },
    [play],
  );

  // typewriter
  useEffect(() => {
    if (!line || shown >= line.text.length) return;
    const id = setTimeout(() => setShown((n) => Math.min(line.text.length, n + 2)), 2000 / TYPE_CPS);
    return () => clearTimeout(id);
  }, [line, shown]);

  // speech needs a user gesture first: unlock on the first key / tap and read the current line
  useEffect(() => {
    if (!speechSupported()) return;
    const onGesture = () => {
      if (speechUnlocked()) return;
      unlockSpeech();
      setUnlocked(true);
      const l = current.current;
      if (l && voiceRef.current) {
        if (advanceTimer.current) clearTimeout(advanceTimer.current);
        play(l);
      }
    };
    window.addEventListener('pointerdown', onGesture, true);
    window.addEventListener('keydown', onGesture, true);
    return () => {
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('keydown', onGesture, true);
    };
  }, [play]);

  // ---------------------------------------------------------------- intro
  const introduced = useRef(false);
  useEffect(() => {
    if (!ready || helpOpen || introduced.current) return;
    introduced.current = true;
    const t = setTimeout(() => startTopic(DRIVE_TOPICS[0]), 700);
    return () => clearTimeout(t);
  }, [ready, helpOpen, startTopic]);

  // pausing / the controls card: stop talking
  useEffect(
    () =>
      useDriveStore.subscribe((s, p) => {
        if ((s.paused && !p.paused) || (s.helpOpen && !p.helpOpen)) {
          stopSpeech();
          setSpeaking(false);
          s.setCoachSpeaking(false);
        }
      }),
    [],
  );

  useEffect(
    () => () => {
      stopSpeech();
      useDriveStore.getState().setCoachSpeaking(false);
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    },
    [],
  );

  // ---------------------------------------------------------------- live coaching
  useEffect(() => {
    const track = getTrack();
    const coach = new DriveCoach(track);
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.5, (now - last) / 1000);
      last = now;
      const st = useDriveStore.getState();
      if (!st.warmedUp || st.paused || st.helpOpen || !introduced.current) return;
      const e = coach.update({
        dt,
        speed: telemetry.speedKmh / 3.6,
        s: telemetry.progress * track.length,
        offTrack: telemetry.offTrack,
        wrongWay: telemetry.wrongWay,
        assist: telemetry.assist,
        lapTime: telemetry.lapTime,
      });
      if (e) react(e);
    }, 150);
    const react = (e: CoachEvent) => {
      const t = touchRef.current;
      switch (e.kind) {
        case 'brake':
          say((e.hard ? DRIVE_TIPS.brakeHard : DRIVE_TIPS.brake).replace('{dir}', e.corner.dir === 'left' ? 'left-hander' : 'right-hander'), { urgent: true });
          break;
        case 'wrongWay':
        case 'offTrack':
        case 'stuckOff':
          say(pick(DRIVE_TIPS[e.kind], t), { urgent: true });
          break;
        case 'idle':
          say(pick(DRIVE_TIPS.idle, t));
          break;
        default:
          say(DRIVE_TIPS[e.kind]);
      }
    };
    return () => clearInterval(id);
  }, [say]);

  // lap times
  useEffect(() => {
    let prevLast: number | null = null;
    return useDriveStore.subscribe((s, p) => {
      if (s.lapCount === p.lapCount || s.lastLap === null) return;
      const lap = s.lastLap;
      let text: string;
      if (s.newBest && s.lapCount > 1) text = DRIVE_TIPS.lapBest;
      else if (prevLast !== null && lap < prevLast) text = DRIVE_TIPS.lapFaster.replace('{delta}', lapText(prevLast - lap));
      else if (s.bestLap !== null && lap > s.bestLap + 0.05) text = DRIVE_TIPS.lapSlower.replace('{best}', lapText(s.bestLap));
      else text = DRIVE_TIPS.lap;
      prevLast = lap;
      say(text.replace('{lap}', lapText(lap)), { queueIfBusy: true });
    });
  }, [say]);

  // ---------------------------------------------------------------- UI
  const toggleVoice = () => {
    const on = !voiceRef.current;
    voiceRef.current = on;
    setVoice(on);
    if (!on) {
      stopSpeech();
      setSpeaking(false);
      useDriveStore.getState().setCoachSpeaking(false);
    }
  };

  const typed = line ? line.text.slice(0, shown) : '';
  const talking = speaking || (!!line && shown < line.text.length);
  const showBubble = open || (visible && !!line);

  if (!ready || paused || helpOpen) return null;
  return (
    <div
      data-guide
      className="pointer-events-auto absolute bottom-5 left-5 z-[11] flex max-w-[min(460px,calc(100vw-280px))] items-end gap-2.5
        [@media(pointer:coarse)]:bottom-auto [@media(pointer:coarse)]:left-3 [@media(pointer:coarse)]:top-[190px] [@media(pointer:coarse)]:max-w-[min(300px,40vw)]
        short:left-2 short:top-[124px] short:gap-1.5"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title={`${GUIDE.name} · ${DRIVE_GUIDE_ROLE}`}
        aria-label={`${GUIDE.name}, your co-driver: ${open ? 'close topics' : 'open topics'}`}
        aria-expanded={open}
        className="relative shrink-0 rounded-full ring-2 ring-[var(--accent)]/70 transition hover:scale-105"
      >
        <div className="h-16 w-16 short:h-11 short:w-11">
          <PhotoAvatar talking={talking} size="100%" />
        </div>
      </button>
      {showBubble && (
        <div className={`min-w-0 rounded-2xl px-3.5 py-2.5 short:px-2.5 short:py-1.5 ${panel}`} role="region" aria-label={`${GUIDE.name}, co-driver`}>
          <div className="flex items-center justify-between gap-3">
            <div className="text-[10px] tracking-[0.25em] text-white/50 short:text-[9px]">
              <span className="font-semibold text-white/80">{GUIDE.name.toUpperCase()}</span> · {DRIVE_GUIDE_ROLE.toUpperCase()}
            </div>
            <button
              type="button"
              onClick={toggleVoice}
              aria-pressed={voice}
              title={voice ? 'Mute co-driver' : 'Read aloud'}
              aria-label={voice ? 'Mute co-driver' : 'Read aloud'}
              className="rounded-md p-1 text-white/55 hover:bg-white/10 hover:text-white"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M4 9h4l5-4v14l-5-4H4z" />
                {voice ? <path d="M17 8.5a5 5 0 010 7M19.5 6a8.5 8.5 0 010 12" /> : <path d="M17 9l5 6M22 9l-5 6" />}
              </svg>
            </button>
          </div>
          <p
            className={`mt-1 text-[13px] leading-snug short:text-[11.5px] ${line?.urgent ? 'font-semibold text-[var(--accent)]' : 'text-white/90'}`}
            aria-live="polite"
          >
            {typed || (open ? 'Pick a topic below.' : '')}
            {line && shown < line.text.length && <span className="ml-0.5 inline-block h-3 w-[2px] translate-y-0.5 animate-pulse bg-white/70" />}
          </p>
          {voice && speechSupported() && !unlocked && line && (
            <p className="mt-1 text-[10.5px] text-[var(--accent)]/90">Press any key or tap to hear {GUIDE.name}</p>
          )}
          {open && (
            <div className="mt-2 flex flex-wrap gap-1 border-t border-white/10 pt-2">
              {DRIVE_TOPICS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => startTopic(t)}
                  aria-pressed={topicId === t.id}
                  className={`rounded-full px-2.5 py-0.5 text-[10.5px] tracking-wide transition ${
                    topicId === t.id ? 'bg-white/20 text-white' : 'text-white/60 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
