/**
 * Robust text-to-speech on top of the Web Speech API. Works around the usual
 * browser problems that made the host talk "only sometimes":
 *  - voices load asynchronously (getVoices() is empty at first) → wait for them;
 *  - Chrome drops an utterance spoken right after cancel() → short gap + resume();
 *  - Chrome can garbage-collect an utterance mid-speech → keep a reference;
 *  - network ("Google …") voices can fail silently → retry once with the
 *    default voice if speech doesn't start or errors;
 *  - speech is only allowed after a user gesture → callers check `unlocked()`.
 */

type Handlers = { onStart?: () => void; onEnd?: () => void; onBoundary?: () => void };
export interface VoiceSettings {
  voices: string[];
  rate: number;
  pitch: number;
}

let current: SpeechSynthesisUtterance | null = null; // keep alive (Chrome GC bug)
let token = 0;
let gestureSeen = false;
let voicesReady: Promise<SpeechSynthesisVoice[]> | null = null;

export const speechSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

/** Call from any user gesture; after that the browser allows speech. */
export function unlockSpeech() {
  if (gestureSeen || !speechSupported()) return;
  gestureSeen = true;
  // a silent, empty utterance inside the gesture "primes" Safari / iOS
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    window.speechSynthesis.speak(u);
  } catch {
    /* ignore */
  }
}
export const speechUnlocked = () => gestureSeen;

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!speechSupported()) return Promise.resolve([]);
  voicesReady ??= new Promise((resolve) => {
    const synth = window.speechSynthesis;
    const now = synth.getVoices();
    if (now.length) return resolve(now);
    const done = () => {
      synth.removeEventListener('voiceschanged', done);
      resolve(synth.getVoices());
    };
    synth.addEventListener('voiceschanged', done);
    setTimeout(done, 1500); // some browsers never fire the event
  });
  return voicesReady;
}

function pickVoice(voices: SpeechSynthesisVoice[], PREFERRED: string[]) {
  const en = voices.filter((v) => v.lang?.toLowerCase().startsWith('en'));
  // preference list first; if that (online) voice fails, speak() retries with the default voice
  const rank = (v: SpeechSynthesisVoice) => {
    const i = PREFERRED.findIndex((p) => v.name.includes(p));
    return i < 0 ? 100 : i;
  };
  return [...en].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

export function stopSpeech() {
  token++;
  if (!speechSupported()) return;
  window.speechSynthesis.cancel();
  current = null;
}

export const isSpeaking = () => speechSupported() && (window.speechSynthesis.speaking || window.speechSynthesis.pending);

/** Speaks `text`, replacing whatever is being said. Resolves when it ends (or fails). */
export async function speak(text: string, settings: VoiceSettings, h: Handlers = {}): Promise<void> {
  if (!speechSupported() || !gestureSeen) return;
  const my = ++token;
  const synth = window.speechSynthesis;
  synth.cancel();
  const voices = await loadVoices();
  // Chrome: give cancel() a moment, otherwise the next utterance is silently dropped
  await new Promise((r) => setTimeout(r, 120));
  if (my !== token) return;

  const attempt = (voice: SpeechSynthesisVoice | null, retry: boolean) =>
    new Promise<void>((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      } else u.lang = 'en-GB';
      u.rate = settings.rate;
      u.pitch = settings.pitch;
      u.onboundary = (e) => {
        if (my === token && e.name === 'word') h.onBoundary?.();
      };
      let started = false;
      const finish = () => {
        clearTimeout(watchdog);
        if (current === u) current = null;
        resolve();
      };
      u.onstart = () => {
        started = true;
        if (my === token) h.onStart?.();
      };
      u.onend = () => {
        if (my === token) h.onEnd?.();
        finish();
      };
      u.onerror = (e) => {
        clearTimeout(watchdog);
        const interrupted = e.error === 'interrupted' || e.error === 'canceled';
        if (!interrupted && retry && my === token) {
          // e.g. a network voice failed → once more with the browser default
          attempt(null, false).then(resolve);
          return;
        }
        if (my === token) h.onEnd?.();
        finish();
      };
      // if nothing starts within 2 s (stuck queue / dead voice), retry once with the default voice
      const watchdog = setTimeout(() => {
        if (started || my !== token) return;
        if (retry) {
          synth.cancel();
          setTimeout(() => attempt(null, false).then(resolve), 120);
        } else {
          h.onEnd?.();
          finish();
        }
      }, 2000);
      current = u;
      if (synth.paused) synth.resume();
      synth.speak(u);
    });

  await attempt(pickVoice(voices, settings.voices), true);
}
