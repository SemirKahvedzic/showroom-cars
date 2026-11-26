/**
 * Synthesized engine + tyre sound (Web Audio, no samples). A flat-plane V8 fires
 * 4 times per revolution: two detuned oscillators at the firing frequency plus a
 * sub-harmonic, shaped by a throttle-dependent low-pass filter. Tyre squeal is
 * band-passed noise driven by how hard the tyres slide.
 */
export class EngineAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private oscA: OscillatorNode | null = null;
  private oscB: OscillatorNode | null = null;
  private sub: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private squealGain: GainNode | null = null;
  private squealFilter: BiquadFilterNode | null = null;
  private muted = false;
  /** engine lowered while the co-driver is talking */
  private ducked = false;

  /** Must be called from a user gesture (browser autoplay policy). Safe to call repeatedly. */
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.35;
    master.connect(ctx.destination);
    this.master = master;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 2.5;
    filter.frequency.value = 600;
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.2;
    filter.connect(engineGain).connect(master);

    const mk = (type: OscillatorType, gain: number, detune = 0) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = gain;
      o.connect(g).connect(filter);
      o.start();
      return o;
    };
    this.oscA = mk('sawtooth', 0.5);
    this.oscB = mk('sawtooth', 0.35, 14);
    this.sub = mk('square', 0.25);
    this.filter = filter;
    this.engineGain = engineGain;

    // tyre squeal: looping white noise through a band-pass
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100;
    bp.Q.value = 6;
    const sg = ctx.createGain();
    sg.gain.value = 0;
    noise.connect(bp).connect(sg).connect(master);
    noise.start();
    this.squealGain = sg;
    this.squealFilter = bp;
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.applyLevel(0.05);
  }

  /** Lower the engine while the co-driver speaks (and bring it back afterwards). */
  setDucked(d: boolean) {
    this.ducked = d;
    this.applyLevel(d ? 0.15 : 0.6);
  }

  private applyLevel(tc: number) {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.ducked ? 0.14 : 0.35, this.ctx.currentTime, tc);
  }

  /** rpm, throttle 0…1, slide 0…1, speed m/s */
  update(rpm: number, throttle: number, slide: number, speed: number) {
    const ctx = this.ctx;
    if (!ctx || !this.oscA) return;
    const t = ctx.currentTime;
    const firing = (rpm / 60) * 4; // V8: 4 firings per revolution
    const tc = 0.03;
    this.oscA.frequency.setTargetAtTime(firing, t, tc);
    this.oscB!.frequency.setTargetAtTime(firing, t, tc);
    this.sub!.frequency.setTargetAtTime(firing / 2, t, tc);
    this.filter!.frequency.setTargetAtTime(300 + firing * (1.2 + throttle * 2.2), t, 0.05);
    this.engineGain!.gain.setTargetAtTime(0.1 + throttle * 0.17 + Math.min(rpm / 9000, 1) * 0.05, t, 0.06);
    const sq = speed > 2 ? Math.min(1, slide) : 0;
    this.squealGain!.gain.setTargetAtTime(sq * 0.16, t, 0.08);
    this.squealFilter!.frequency.setTargetAtTime(900 + sq * 500, t, 0.1);
  }

  dispose() {
    void this.ctx?.close();
    this.ctx = null;
    this.oscA = this.oscB = this.sub = null;
  }
}
