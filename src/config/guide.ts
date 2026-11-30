/**
 * Showroom host: scripted tour topics and contextual tips. Pure data —
 * the UI (src/ui/Guide.tsx) types the lines out, reads them aloud with the
 * browser's speech synthesis and runs the optional camera action.
 */
import type { Vec3 } from './showroom';
import { GALLERY_VIEW } from './gallery';
import type { VenueId } from './venueState';
import { VILLA_BOUTIQUE_VIEW, VILLA_GALLERY_VIEW, VILLA_TERRACE_VIEW } from './villa';

export type GuideAction =
  | { kind: 'inspect'; carId: string; label: string }
  | { kind: 'goto'; position: Vec3; target: Vec3; label: string }
  | { kind: 'drive'; label: string }
  | { kind: 'venue'; venue: VenueId; label: string };

export interface GuideTopic {
  id: string;
  /** chip label */
  label: string;
  /** spoken / typed lines, shown one after another */
  lines: string[];
  action?: GuideAction;
}

/**
 * The showroom host: a 3D figure (one of the visitor models, re-dressed) who
 * walks with the visitor around the piazza and the villa and talks about the
 * cars and the art they stop at (src/scene/piazza/hostBrain.ts).
 */
export const HOST = {
  name: 'Giulia',
  role: 'Your showroom host',
  /** preferred voices, best first (Web Speech API voice names); falls back to the browser default */
  voices: [
    'Microsoft Sonia Online',
    'Microsoft Libby Online',
    'Microsoft Aria Online',
    'Microsoft Jenny Online',
    'Google UK English Female',
    'Microsoft Hazel',
    'Microsoft Zira',
    'Serena',
    'Samantha',
    'Karen',
    'Female',
  ],
  rate: 1.0,
  pitch: 1.05,
};

/** The co-driver in the test drive (talking portrait, src/ui/drive/DriveGuide.tsx). */
export const GUIDE = {
  name: 'Semir',
  role: 'Your co-driver',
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
      'Benvenuti! I’m Giulia, your host at the Villa open-air showroom in the piazza of Vallemira.',
      'Tonight the square is ours: three cars on the red carpet, a small open-air gallery and a stage. Pick a topic below, or simply start walking: I’ll come along and tell you about whatever you stop at.',
    ],
  },
  {
    id: 'controls',
    label: 'How to move',
    lines: [
      'Use W A S D to walk and drag to look around. Click empty space for mouse-look, and press Esc to release it.',
      'R brings you back to the start, F switches to full screen and H shows all shortcuts. On a phone, use the joystick or tap where you want to go, and swipe to look.',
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
      'Rosso Corsa is ready for a test drive on the Giro di Vallemira, our country road through the hills.',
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
  {
    id: 'villa',
    label: 'The villa',
    lines: [
      'Up on the cliff above the sea stands our villa: a modern house with Argento GT in its gallery hall, a boutique full of handbags and sneakers, and the same masterpieces on its walls.',
      'Use the Villa button at the top, or follow me there now.',
    ],
    action: { kind: 'venue', venue: 'villa', label: 'Take me to the villa' },
  },
];

/** Villa: the host's topics inside the house and on the terrace. */
export const VILLA_TOPICS: GuideTopic[] = [
  {
    id: 'welcome',
    label: 'Welcome',
    lines: [
      'Welcome to the villa! I’m Giulia, and I’ll walk around with you. Tonight the house on the cliff is open to you, with the sun going down over the sea.',
      'Walk in through any of the three glass portals. Inside: Argento GT, a boutique, and our art collection. Pick a topic, or simply explore.',
    ],
  },
  {
    id: 'controls',
    label: 'How to move',
    lines: [
      'Use W A S D to walk and drag to look around. Click empty space for mouse-look, and press Esc to release it.',
      'R brings you back to the terrace, F switches to full screen and H shows all shortcuts. On a phone, use the joystick or tap where you want to go, and swipe to look.',
    ],
  },
  {
    id: 'car',
    label: 'Argento GT',
    lines: [
      'In the middle of the hall, on its own plinth: Argento GT, a liquid-silver mid-engine concept.',
      'Walk up to it, or click it, to inspect it. The dots on the car open its doors and lights, turn the wheels or let you sit inside.',
    ],
    action: { kind: 'inspect', carId: 'argento', label: 'Show me Argento GT' },
  },
  {
    id: 'boutique',
    label: 'The boutique',
    lines: [
      'On the left is the boutique: open walnut wardrobes with folded knitwear and lit shelves of leather handbags and suede sneakers.',
      'The round island in the middle shows this season’s pieces: a cognac leather bag and suede court sneakers. Click either of them, or walk up and press E, to see the details.',
    ],
    action: { kind: 'goto', position: VILLA_BOUTIQUE_VIEW.position, target: VILLA_BOUTIQUE_VIEW.target, label: 'Show me the boutique' },
  },
  {
    id: 'gallery',
    label: 'The art',
    lines: [
      'The collection hangs on the walls: Botticelli, Leonardo and Raphael on the back wall, Caravaggio above the lounge, Monet and Van Gogh on the right.',
      'Six sculptures stand on plinths by the glass and beside the back wall. Step up to any piece and press E, or DETAILS, for its story.',
    ],
    action: { kind: 'goto', position: VILLA_GALLERY_VIEW.position, target: VILLA_GALLERY_VIEW.target, label: 'Show me the paintings' },
  },
  {
    id: 'terrace',
    label: 'The terrace',
    lines: [
      'Outside, the terrace runs along the whole house, with an infinity pool that seems to pour straight into the sea.',
      'Walk to the glass balustrade at the edge of the cliff: the sunset from here is the best in the house.',
    ],
    action: { kind: 'goto', position: VILLA_TERRACE_VIEW.position, target: VILLA_TERRACE_VIEW.target, label: 'Take me to the terrace' },
  },
  {
    id: 'piazza',
    label: 'The piazza',
    lines: ['Down in Vallemira, the open-air showroom on the piazza has three cars, a stage and the gallery. Shall we go back?'],
    action: { kind: 'venue', venue: 'piazza', label: 'Back to the piazza' },
  },
];

/** Short contextual lines when the visitor reaches something (placeholders filled in by the UI). */
export const GUIDE_TIPS = {
  car: 'This is {name}: {subtitle}.',
  carSpecs: 'A few numbers: {specs}.',
  carEnd: 'Use the dots on the car to open the doors, switch on the lights or sit inside.',
  carDrivableEnd: 'Use the dots on the car to try its features, and press G when you’re ready for a test drive!',
  sculpture: 'Here we have the {title}: {subtitle}.',
  painting: 'This is “{title}”, {subtitle}.',
  product: 'This is our {title}: {subtitle}.',
  artEnd: 'Press E, or DETAILS, if you’d like the full story.',
  productEnd: 'Click it, or press E, for the details.',
};
