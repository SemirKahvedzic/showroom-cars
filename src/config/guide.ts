/**
 * Showroom host: scripted tour topics and contextual tips. Pure data —
 * the UI (src/ui/Guide.tsx) types the lines out, reads them aloud with the
 * browser's speech synthesis and runs the optional camera action.
 */
import type { Vec3 } from './showroom';
import { GALLERY_VIEW } from './gallery';

export type GuideAction =
  | { kind: 'inspect'; carId: string; label: string }
  | { kind: 'goto'; position: Vec3; target: Vec3; label: string }
  | { kind: 'drive'; label: string };

export interface GuideTopic {
  id: string;
  /** chip label */
  label: string;
  /** spoken / typed lines, shown one after another */
  lines: string[];
  action?: GuideAction;
}

export const GUIDE = {
  name: 'Semir',
  role: 'Your showroom host',
  /** portrait used by the talking avatar (src/ui/PhotoAvatar.tsx holds its face landmarks) */
  photo: '/host/host.jpg',
  /** preferred voices, best first (Web Speech API voice names); falls back to the browser default */
  voices: ['Google UK English Male', 'Microsoft Ryan', 'Microsoft Guy', 'Microsoft Thomas', 'Microsoft David', 'Daniel', 'Alex', 'Male'],
  rate: 1.0,
  pitch: 0.95,
};

export const GUIDE_TOPICS: GuideTopic[] = [
  {
    id: 'welcome',
    label: 'Welcome',
    lines: [
      'Benvenuti! I’m Semir, your host at the Villa open-air showroom in the piazza of Vallemira.',
      'Tonight the square is ours: three cars on the red carpet, a small open-air gallery and a stage. Pick a topic below, or simply start walking.',
    ],
  },
  {
    id: 'controls',
    label: 'How to move',
    lines: [
      'Use W A S D to walk and drag to look around. Click empty space for mouse-look, and press Esc to release it.',
      'R brings you back to the start, F switches to full screen and H shows all shortcuts. On a phone, use the joystick and swipe to look.',
    ],
  },
  {
    id: 'cars',
    label: 'The cars',
    lines: [
      'On the carpets you’ll find Argento GT, a liquid-silver mid-engine concept, and two Berlinettas: Rosso Corsa in racing red and Nero Notte in midnight black.',
      'Walk up to any car, or click it, to inspect it. The round dots on the car open its doors and lights, turn the wheels or let you sit in the driver’s seat.',
    ],
    action: { kind: 'inspect', carId: 'argento', label: 'Show me the cars' },
  },
  {
    id: 'drive',
    label: 'Test drive',
    lines: [
      'Rosso Corsa is ready for a test drive on our circuit, the Villa Ring.',
      'Stand next to it and press G, or use the DRIVE button above the car. On the track: W and S for throttle and brake, A and D to steer, C changes the camera.',
    ],
    action: { kind: 'inspect', carId: 'rosso', label: 'Take me to Rosso Corsa' },
  },
  {
    id: 'gallery',
    label: 'Gallery',
    lines: [
      'Along the left side of the square is our open-air gallery: six sculptures on plinths and six masterpieces on easels, from Botticelli and Leonardo to Monet and Van Gogh.',
      'Step up to any piece and press E, or the DETAILS button, to read its story.',
    ],
    action: { kind: 'goto', position: GALLERY_VIEW.position, target: GALLERY_VIEW.target, label: 'Walk me to the gallery' },
  },
  {
    id: 'stage',
    label: 'Stage',
    lines: [
      'The stage is where tonight’s presentations take place. The screen shows the XPERIENCE programme.',
      'Behind the barriers you’ll see the cafés of the square, and the flags of the event moving in the evening breeze.',
    ],
    action: { kind: 'goto', position: [-6.5, 1.7, 0.5], target: [-17.5, 3, -9], label: 'Show me the stage' },
  },
  {
    id: 'square',
    label: 'The piazza',
    lines: [
      'Vallemira’s main square: a Romanesque church with striped marble and open loggias, a clock tower, and a fountain with four bronze lions.',
      'Stone pines, cypresses and palms frame the square, as in many Tuscan towns.',
    ],
    action: { kind: 'goto', position: [3, 1.7, -9], target: [0, 5, -24], label: 'Show me the church' },
  },
];

/** Short contextual lines when the visitor reaches something (placeholders filled in by the UI). */
export const GUIDE_TIPS = {
  car: 'This is {name}: {subtitle}. Use the dots on the car to try its features.',
  carDrivable: 'This is {name}: {subtitle}. Press G when you’re ready for a test drive!',
  art: '{title}, {subtitle}. Press E for the full story.',
};
