/**
 * The showroom's background sound, synthesized with Web Audio (no samples):
 *
 * - wind: looping brown noise in two layers — a low, soft rumble and a faint
 *   airy whistle — whose loudness and brightness drift in slow, random gusts;
 * - running water (the piazza fountain): white noise in three bands — the hiss
 *   of falling water, its body, and a babbling band that flickers like drops —
 *   whose loudness and stereo side follow how near the visitor is
 *   (src/scene/audioProximity.ts).
 *
 * The browser only lets it start after a click or key press.
 */
export interface WindLevel {
  /** overall loudness (0..1, kept very low: it sits under everything else) */
  volume: number;
  /** how strong the gusts swing around that level (0..1) */
  gustiness: number;
}

/** fountain loudness right at the pool's edge */
const FOUNTAIN_MAX = 0.16;
const FADE_S = 2.5;

type Band = { gain: GainNode; filter: BiquadFilterNode };

export class Ambience {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private windBus: GainNode | null = null;
  private rumble: Band | null = null;
  private whistle: Band | null = null;
  private waterBus: GainNode | null = null;
  private waterPan: StereoPannerNode | null = null;
  private babble: Band | null = null;
  private sources: AudioBufferSourceNode[] = [];
  private gustTimer: ReturnType<typeof setTimeout> | null = null;
  private babbleTimer: ReturnType<typeof setInterval> | null = null;
  private fountain = 0;
  private on = false;

  constructor(private level: WindLevel) {}

  /** Starts (or resumes) the sound; call it from a user gesture. Safe to call repeatedly. */
  start() {
    this.on = true;
    if (!this.ctx) this.build();
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.windBus) return;
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(1, t, FADE_S / 3);
    this.windBus.gain.setTargetAtTime(this.level.volume, t, 0.5);
    if (!this.gustTimer) this.gust();
    if (!this.babbleTimer) this.babbleTimer = setInterval(() => this.flicker(), 70);
  }

  /** Fades everything out (the audio context is suspended once it's silent). */
  stop() {
    this.on = false;
    if (this.gustTimer) clearTimeout(this.gustTimer);
    if (this.babbleTimer) clearInterval(this.babbleTimer);
    this.gustTimer = null;
    this.babbleTimer = null;
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    this.master.gain.cancelScheduledValues(ctx.currentTime);
    this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
    setTimeout(() => {
      if (!this.on && ctx.state === 'running') void ctx.suspend();
    }, 2000);
  }

  setLevel(level: WindLevel) {
    this.level = level;
    if (this.on) this.start();
  }

  /**
   * How loud the fountain is (0 = out of earshot, 1 = at the pool's edge) and
   * where it is (-1 left … 1 right of the visitor). Changes glide smoothly.
   */
  setFountain(level: number, pan: number) {
    this.fountain = level;
    const ctx = this.ctx;
    if (!ctx || !this.waterBus || !this.waterPan) return;
    this.waterBus.gain.setTargetAtTime(FOUNTAIN_MAX * level, ctx.currentTime, 0.25);
    this.waterPan.pan.setTargetAtTime(pan, ctx.currentTime, 0.25);
  }

  dispose() {
    this.stop();
    for (const s of this.sources) s.stop();
    this.sources = [];
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
  }

  private build() {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.master = master;

    const band = (src: AudioNode, bus: AudioNode, type: BiquadFilterType, freq: number, q: number, gain: number): Band => {
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(filter).connect(g).connect(bus);
      return { gain: g, filter };
    };

    // ---- wind ----
    const windBus = ctx.createGain();
    windBus.gain.value = 0;
    windBus.connect(master);
    this.windBus = windBus;
    const brown = this.loop(ctx, (d) => {
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        d[i] = last * 3.5;
      }
    });
    this.rumble = band(brown, windBus, 'lowpass', 420, 0.7, 0.9);
    this.whistle = band(brown, windBus, 'bandpass', 900, 1.6, 0.18);

    // ---- running water ----
    const waterPan = ctx.createStereoPanner();
    waterPan.connect(master);
    const waterBus = ctx.createGain();
    waterBus.gain.value = FOUNTAIN_MAX * this.fountain;
    waterBus.connect(waterPan);
    this.waterBus = waterBus;
    this.waterPan = waterPan;
    const white = this.loop(ctx, (d) => {
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    });
    band(white, waterBus, 'bandpass', 2600, 0.45, 0.42); // hiss of the falling sheets and jets
    band(white, waterBus, 'bandpass', 650, 0.7, 0.6); // body: water landing in the pool
    this.babble = band(white, waterBus, 'bandpass', 1400, 4, 0.5); // drops and bubbling
  }

  /** A looping 6 s noise buffer (stereo, its ends cross-faded so the loop has no click), started at a random point. */
  private loop(ctx: AudioContext, fill: (d: Float32Array) => void) {
    const len = ctx.sampleRate * 6;
    const fade = Math.floor(ctx.sampleRate * 0.25);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      fill(d);
      for (let i = 0; i < fade; i++) {
        const t = i / fade;
        d[i] = d[i] * t + d[len - fade + i] * (1 - t);
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopEnd = (len - fade) / ctx.sampleRate;
    src.start(0, Math.random() * 5);
    this.sources.push(src);
    return src;
  }

  /** One gust: drift the wind's loudness and brightness to new random targets, then plan the next. */
  private gust() {
    const ctx = this.ctx;
    if (!ctx || !this.rumble || !this.whistle || !this.on) return;
    const g = this.level.gustiness;
    const t = ctx.currentTime;
    const dur = 2.5 + Math.random() * 4.5; // seconds to reach the new state
    const strength = Math.random(); // 0 = lull, 1 = a proper gust
    const tc = dur / 3;
    this.rumble.gain.gain.setTargetAtTime(0.9 * (1 - g * 0.45 + g * 0.9 * strength), t, tc);
    this.rumble.filter.frequency.setTargetAtTime(300 + 380 * strength * g + 80 * Math.random(), t, tc);
    this.whistle.gain.gain.setTargetAtTime(0.18 * (0.25 + 1.5 * strength * g), t, tc);
    this.whistle.filter.frequency.setTargetAtTime(650 + 700 * strength + 150 * Math.random(), t, tc);
    this.gustTimer = setTimeout(() => this.gust(), dur * 1000);
  }

  /** The babbling band jumps around quickly in pitch and loudness: that flicker is what makes noise sound like water. */
  private flicker() {
    const ctx = this.ctx;
    if (!ctx || !this.babble || this.fountain < 0.01) return;
    const t = ctx.currentTime;
    this.babble.filter.frequency.setTargetAtTime(800 + Math.random() * 1800, t, 0.015);
    this.babble.gain.gain.setTargetAtTime(0.15 + Math.random() * 0.7, t, 0.02);
  }
}
