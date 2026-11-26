import type { DriveInput } from './physics';

/**
 * Merges keyboard, gamepad and on-screen touch controls into one DriveInput.
 * Keyboard steering is digital, so it is ramped to feel like a wheel.
 */

/** Set by the on-screen touch pedals / steering buttons. */
export const touchInput = { left: false, right: false, throttle: false, brake: false, handbrake: false };

export type DriveAction = 'camera' | 'reset' | 'lights' | 'pause' | 'mute' | 'help' | 'assists';

const KEY_ACTIONS: Record<string, DriveAction> = {
  KeyC: 'camera',
  KeyR: 'reset',
  KeyL: 'lights',
  Escape: 'pause',
  KeyP: 'pause',
  KeyM: 'mute',
  KeyH: 'help',
  KeyT: 'assists',
};

export class InputManager {
  private keys = new Set<string>();
  private keySteer = 0;
  private padPrev: boolean[] = [];
  readonly state: DriveInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  /** true when the last steering came from an analog stick (no keyboard ramp) */
  analog = false;

  constructor(private onAction: (a: DriveAction) => void) {}

  attach() {
    window.addEventListener('keydown', this.down);
    window.addEventListener('keyup', this.up);
    window.addEventListener('blur', this.clear);
  }

  detach() {
    window.removeEventListener('keydown', this.down);
    window.removeEventListener('keyup', this.up);
    window.removeEventListener('blur', this.clear);
    this.clear();
  }

  private down = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    if (!e.repeat && KEY_ACTIONS[e.code]) this.onAction(KEY_ACTIONS[e.code]);
    this.keys.add(e.code);
  };

  private up = (e: KeyboardEvent) => this.keys.delete(e.code);

  private clear = () => this.keys.clear();

  private has(...codes: string[]) {
    return codes.some((c) => this.keys.has(c));
  }

  /** Samples all devices; call once per frame. */
  poll(dt: number): DriveInput {
    const k = this.keys;
    let throttle = this.has('KeyW', 'ArrowUp') || touchInput.throttle ? 1 : 0;
    let brake = this.has('KeyS', 'ArrowDown') || touchInput.brake ? 1 : 0;
    let handbrake = k.has('Space') || touchInput.handbrake;
    const left = this.has('KeyA', 'ArrowLeft') || touchInput.left;
    const right = this.has('KeyD', 'ArrowRight') || touchInput.right;
    const want = (left ? 1 : 0) - (right ? 1 : 0);
    // ramp digital steering (≈0.25 s to full lock, faster back to centre)
    const rate = want === 0 ? 6 : Math.sign(want) !== Math.sign(this.keySteer) ? 8 : 4;
    this.keySteer += Math.max(-rate * dt, Math.min(rate * dt, want - this.keySteer));
    let steer = this.keySteer;
    this.analog = false;

    // ---- gamepad (standard mapping) ----
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || p.mapping !== 'standard') continue;
      const sx = p.axes[0] ?? 0;
      if (Math.abs(sx) > 0.08) {
        // dead zone + slight curve for fine control around centre
        const v = (Math.abs(sx) - 0.08) / 0.92;
        steer = -Math.sign(sx) * v ** 1.6;
        this.analog = true;
      }
      throttle = Math.max(throttle, p.buttons[7]?.value ?? 0);
      brake = Math.max(brake, p.buttons[6]?.value ?? 0);
      handbrake ||= !!p.buttons[0]?.pressed;
      const edge = (i: number, a: DriveAction) => {
        const pressed = !!p.buttons[i]?.pressed;
        if (pressed && !this.padPrev[i]) this.onAction(a);
        this.padPrev[i] = pressed;
      };
      edge(3, 'camera'); // Y
      edge(2, 'reset'); // X
      edge(9, 'pause'); // Start
      edge(1, 'lights'); // B
      break;
    }

    this.state.throttle = throttle;
    this.state.brake = brake;
    this.state.steer = Math.max(-1, Math.min(1, steer));
    this.state.handbrake = handbrake;
    return this.state;
  }
}
