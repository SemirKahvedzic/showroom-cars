import type { IndicatorMode } from '@/store/useShowroomStore';
import type { CarPartRegistry } from './CarPartRegistry';
import { setLamp } from './LightingController';

/** 1.5 Hz blink (ECE R48 allows 1–2 Hz), 55 % duty. */
export const BLINK_HZ = 1.5;
export const BLINK_DUTY = 0.55;

/**
 * Turn signals and hazards. Front and rear lamps of a side blink together.
 * Hazard overrides the selected side; when hazard is switched off, the previously
 * selected side (if any) resumes. The blink clock restarts on every change so a
 * new command lights the lamps immediately. Driven by the render loop (no timers),
 * so nothing keeps running after the car unmounts.
 */
export class IndicatorController {
  private effective: 'none' | 'left' | 'right' | 'both' = 'none';
  /** Wall-clock time (s) at which the current blink sequence started. */
  phaseStart = 0;
  lit = { left: false, right: false };

  constructor(private reg: CarPartRegistry) {}

  update(time: number, indicator: IndicatorMode, hazard: boolean) {
    const eff = hazard ? 'both' : indicator === 'off' ? 'none' : indicator;
    if (eff !== this.effective) {
      this.effective = eff;
      this.phaseStart = time;
    }
    const phase = ((time - this.phaseStart) * BLINK_HZ) % 1;
    const on = phase < BLINK_DUTY;
    this.lit.left = on && (eff === 'left' || eff === 'both');
    this.lit.right = on && (eff === 'right' || eff === 'both');
    setLamp(this.reg.lamps.get('indicatorLeft'), this.lit.left ? 1 : 0);
    setLamp(this.reg.lamps.get('indicatorRight'), this.lit.right ? 1 : 0);
  }

  get mode() {
    return this.effective;
  }

  reset() {
    this.effective = 'none';
    this.lit = { left: false, right: false };
    setLamp(this.reg.lamps.get('indicatorLeft'), 0);
    setLamp(this.reg.lamps.get('indicatorRight'), 0);
  }
}
