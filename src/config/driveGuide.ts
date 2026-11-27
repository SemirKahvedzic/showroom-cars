/**
 * The host as co-driver in the test drive: what he says. Pure data — the UI
 * (src/ui/drive/DriveGuide.tsx) types and reads the lines; the moments come
 * from the coach logic (src/drive/coach.ts) and the lap counter.
 *
 * `{dir}` → left / right, `{lap}` / `{best}` / `{delta}` → times.
 * Lines in a `{ keys, touch }` pair differ for keyboard and touch driving.
 */

export type DeviceLine = string | { keys: string; touch: string };

export interface DriveTopic {
  id: string;
  label: string;
  lines: DeviceLine[];
}

export const DRIVE_GUIDE_ROLE = 'Your co-driver';

export const DRIVE_TOPICS: DriveTopic[] = [
  {
    id: 'start',
    label: 'Start',
    lines: [
      'Welcome to the Giro di Vallemira! I’ll ride along as your co-driver and help you get the most out of Rosso Corsa.',
      {
        keys: 'W or the up arrow is the throttle, S brakes, and A and D steer. Hold S at a standstill to reverse; Space is the handbrake.',
        touch: 'On a phone or tablet it’s simple: the car steers itself and stays on the road. Right pedal is the throttle, left pedal the brake.',
      },
      'Traction and stability control are on, so the car forgives a lot. Off you go, I’ll tell you when to brake.',
    ],
  },
  {
    id: 'technique',
    label: 'Driving tips',
    lines: [
      'Brake in a straight line before the corner, not in it. Then turn in, and squeeze the throttle back on as you see the exit.',
      'Use the whole width of the road: start the corner from the outside, touch the inside kerb at the apex, and let the car run wide on the way out.',
      'Smooth is fast. If the car slides or the traction light comes on, you’re asking too much; ease off a little.',
    ],
  },
  {
    id: 'track',
    label: 'The track',
    lines: [
      'The Giro di Vallemira is about 1.7 kilometres of country road: through the village, between stone walls and cypresses.',
      'The tightest is the left-hand hairpin halfway round: take it at about fifty kilometres an hour. The fast sweepers near the end are flat out, almost.',
    ],
  },
  {
    id: 'car',
    label: 'The car',
    lines: [
      'Rosso Corsa is a mid-engined Berlinetta with a 4.5 litre V8 behind your seat: 570 horsepower, revving to 9,000.',
      {
        keys: 'Press C for the cockpit view, L for the headlights, and T if you dare to switch the traction control off.',
        touch: 'Use the camera button at the top to try the cockpit view, and the reset button if you ever get stuck.',
      },
    ],
  },
];

/** Live remarks while driving (see src/drive/coach.ts for when each one fires). */
export const DRIVE_TIPS = {
  idle: { keys: 'Whenever you’re ready: press W to accelerate.', touch: 'Whenever you’re ready: press the right pedal to accelerate.' },
  moving: 'Nice and easy. Feel how quickly she picks up speed.',
  timing: 'We’ve crossed the line: the clock is running, this lap counts.',
  fast: 'Over two hundred! Enjoy it, and remember the next corner comes quickly.',
  brake: 'Brake now, {dir} ahead!',
  brakeHard: 'Hard on the brakes! Tight {dir} coming up.',
  offTrack: { keys: 'You’re on the grass: ease off the throttle and steer gently back onto the asphalt.', touch: 'Ease off: let the car settle back onto the asphalt.' },
  stuckOff: { keys: 'Stuck? Press R and I’ll put us back on the track.', touch: 'Stuck? Tap the reset button at the top and we’re back on the track.' },
  wrongWay: { keys: 'We’re going the wrong way! Turn around, or press R to reset.', touch: 'We’re going the wrong way! Tap reset at the top to get back on track.' },
  traction: 'The traction control keeps cutting in. Be gentler with the throttle on the way out of the corners.',
  lap: 'Lap complete: {lap}.',
  lapBest: 'New best lap: {lap}! Great driving.',
  lapFaster: 'Lap complete: {lap}, that’s {delta} faster than your last one.',
  lapSlower: 'Lap complete: {lap}. Your best is still {best}; brake a little earlier and carry the speed out of the corners.',
};

/** Formats seconds as m:ss.t for speech-friendly text. */
export function lapText(t: number) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m > 0 ? `${m}:${s.toFixed(1).padStart(4, '0')}` : `${s.toFixed(1)} seconds`;
}

export const pick = (l: DeviceLine, touch: boolean) => (typeof l === 'string' ? l : touch ? l.touch : l.keys);
