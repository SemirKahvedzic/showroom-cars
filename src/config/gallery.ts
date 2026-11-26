/**
 * Open-air art gallery along the left (−X) side of the square: sculptures on
 * plinths (CC0 3D scans from Poly Haven, described from the source's own notes)
 * and, between them, public-domain paintings on easels (images: Wikimedia
 * Commons, fetched by scripts/fetch-paintings.mjs).
 */
import { activeVenueId } from './venueState';
import { BOUTIQUE, HALL } from './villa';
import type { Vec2 } from './showroom';

export interface ArtPiece {
  id: string;
  /** product: a boutique piece (villa) — shown by the villa scene itself, with the same details panel */
  kind: 'sculpture' | 'painting' | 'product';
  title: string;
  /** one line under the title (type · material) */
  subtitle: string;
  /** a few sentences shown in the details panel */
  description: string;
  facts: { label: string; value: string }[];
  /** sculpture: prepared model (scripts/prepare-polyhaven-models.mjs); painting: image */
  modelUrl: string;
  /** painting only: width / height of the image */
  aspect?: number;
  /** position on the square (x, z); the piece faces +X (toward the cars) */
  position: Vec2;
  /** sculpture: displayed height (m, plinth excluded); painting: long side of the canvas (m) */
  height: number;
  /** sculpture: plinth height (m); painting: height of the canvas centre (m) */
  plinth: number;
  /** extra yaw of the model (rad) so its best side faces the visitor */
  yaw: number;
  /**
   * How the piece is shown: sculptures on a plinth, paintings on an easel (piazza)
   * or hung on a wall (villa; `position` is then the point on the wall surface).
   */
  mount?: 'plinth' | 'easel' | 'wall' | 'product';
  /** world yaw of the whole exhibit (rad); 0 = facing +X (the piazza gallery row) */
  facing?: number;
}

/** x of the gallery row (just inside the left barriers) */
const ROW_X = -21;

export const ART_PIECES: ArtPiece[] = [
  {
    id: 'bust',
    kind: 'sculpture',
    title: 'Renaissance Bust',
    subtitle: 'Portrait bust · carved marble',
    description:
      'A Renaissance-style bust of a man, carved in marble with finely worked features and a round plinth. Faint veining runs through the stone and the surface shows light weathering, the kind of quiet wear a piece gathers over years in a palazzo courtyard.',
    facts: [
      { label: 'Material', value: 'Marble' },
      { label: 'Style', value: 'Renaissance' },
      { label: 'Height', value: '0.6 m' },
    ],
    modelUrl: '/models/art/marble_bust_01.glb',
    position: [ROW_X, 15.2],
    height: 0.6,
    plinth: 1.1,
    yaw: Math.PI / 2,
  },
  {
    id: 'horse',
    kind: 'sculpture',
    title: 'Rearing Horse',
    subtitle: 'Figurine · glossy white porcelain',
    description:
      'A white porcelain horse rearing on its hind legs, with a detailed mane and defined musculature, set on a round wooden base. For the piazza it is enlarged far beyond its figurine size, turning a cabinet piece into a statue about energy and motion.',
    facts: [
      { label: 'Material', value: 'Glazed porcelain, wooden base' },
      { label: 'Height', value: '1.0 m' },
    ],
    modelUrl: '/models/art/horse_statue_01.glb',
    position: [ROW_X, 12.2],
    height: 1,
    plinth: 0.8,
    yaw: Math.PI / 2,
  },
  {
    id: 'gothic',
    kind: 'sculpture',
    title: 'Gothic Figure',
    subtitle: 'Statue · weathered stone',
    description:
      'A robed and veiled figure wearing a crown, holding a book and a sword, with heavy chains draped around it. The stone is weathered and mossy, with chipped edges and a richly detailed base, the way medieval sculpture survives on old cathedral fronts.',
    facts: [
      { label: 'Material', value: 'Stone, moss and weathering' },
      { label: 'Style', value: 'Gothic' },
      { label: 'Height', value: '1.55 m' },
    ],
    modelUrl: '/models/art/gothic_statue.glb',
    position: [ROW_X, 9.2],
    height: 1.55,
    plinth: 0.35,
    yaw: Math.PI / 2,
  },
  {
    id: 'bull',
    kind: 'sculpture',
    title: 'Bronze Bull',
    subtitle: 'Sculpture · dark bronze, polished horns',
    description:
      'An ornate antique bull head in dark bronze with a deep patina. The horns are polished to a golden shine, a contrast with the sculpted, weathered surface of the head.',
    facts: [
      { label: 'Material', value: 'Bronze with patina' },
      { label: 'Height', value: '0.62 m' },
    ],
    modelUrl: '/models/art/bull_head.glb',
    position: [ROW_X, 6.2],
    height: 0.62,
    plinth: 1.05,
    yaw: Math.PI / 2,
  },
  {
    id: 'whale',
    kind: 'sculpture',
    title: 'Bronze Whale',
    subtitle: 'Sculpture · patinated bronze',
    description:
      'A whale in bronze rising from an elegant, flowing base. The patina is rich, with polished highlights on the raised areas, and the skin folds are carefully detailed.',
    facts: [
      { label: 'Material', value: 'Bronze with patina' },
      { label: 'Height', value: '0.9 m' },
    ],
    modelUrl: '/models/art/bronze_whale_statue.glb',
    position: [ROW_X, 3.2],
    height: 0.9,
    plinth: 0.85,
    yaw: Math.PI / 2,
  },
  {
    id: 'vase',
    kind: 'sculpture',
    title: 'Blue Floral Vase',
    subtitle: 'Vessel · ceramic, transferware pattern',
    description:
      'An antique ceramic vase decorated with a blue floral transferware pattern over a white glaze. The fine crackle in the glaze and the light wear show its age.',
    facts: [
      { label: 'Material', value: 'Ceramic, crackle glaze' },
      { label: 'Decoration', value: 'Blue floral transferware' },
      { label: 'Height', value: '0.62 m' },
    ],
    modelUrl: '/models/art/antique_ceramic_vase_01.glb',
    position: [ROW_X, 0.2],
    height: 0.62,
    plinth: 0.9,
    yaw: 0,
  },
];

/** x of the easel row: between the sculptures, a little closer to the barrier */
const EASEL_X = -22.5;

/** Public-domain paintings on easels, between the sculptures. */
export const PAINTINGS: ArtPiece[] = [
  {
    id: 'venus',
    kind: 'painting',
    title: "The Birth of Venus",
    subtitle: "Sandro Botticelli · c. 1484–1486",
    description:
      "Venus arrives at the shore on a scallop shell, blown in by the wind gods Zephyr and Aura while a Hora of spring waits with a flowered cloak. One of the defining images of the Florentine Renaissance, painted in tempera on canvas.",
    facts: [
      { label: "Artist", value: "Sandro Botticelli" },
      { label: "Date", value: "c. 1484–1486" },
      { label: "Medium", value: "Tempera on canvas" },
      { label: "Collection", value: "Uffizi, Florence" },
    ],
    modelUrl: '/art/venus.jpg',
    aspect: 1.592,
    position: [EASEL_X, -1.3],
    height: 1.15,
    plinth: 1.45,
    yaw: 0,
  },
  {
    id: 'monalisa',
    kind: 'painting',
    title: "Mona Lisa",
    subtitle: "Leonardo da Vinci · c. 1503–1519",
    description:
      "A half-length portrait of a woman, generally identified as Lisa Gherardini, set against an imaginary landscape. Leonardo’s soft sfumato modelling and the sitter’s elusive smile have made it the most famous painting in the world.",
    facts: [
      { label: "Artist", value: "Leonardo da Vinci" },
      { label: "Date", value: "c. 1503–1519" },
      { label: "Medium", value: "Oil on poplar panel" },
      { label: "Collection", value: "Louvre, Paris" },
    ],
    modelUrl: '/art/monalisa.jpg',
    aspect: 0.671,
    position: [EASEL_X, 13.7],
    height: 0.95,
    plinth: 1.48,
    yaw: 0,
  },
  {
    id: 'athens',
    kind: 'painting',
    title: "The School of Athens",
    subtitle: "Raphael · 1509–1511",
    description:
      "Philosophers of antiquity gather under a vast classical vault, with Plato and Aristotle at the centre. Raphael painted it as a fresco for the Stanza della Segnatura in the Vatican; it embodies the High Renaissance ideal of reason and harmony.",
    facts: [
      { label: "Artist", value: "Raphael (Raffaello Sanzio)" },
      { label: "Date", value: "1509–1511" },
      { label: "Medium", value: "Fresco" },
      { label: "Location", value: "Apostolic Palace, Vatican City" },
    ],
    modelUrl: '/art/athens.jpg',
    aspect: 1.288,
    position: [EASEL_X, 10.7],
    height: 1.1,
    plinth: 1.45,
    yaw: 0,
  },
  {
    id: 'matthew',
    kind: 'painting',
    title: "The Calling of Saint Matthew",
    subtitle: "Caravaggio · 1599–1600",
    description:
      "Christ points at the tax collector Matthew, seated with companions at a counting table; a raking beam of light carries the gesture across the dark room. A landmark of Caravaggio’s dramatic chiaroscuro.",
    facts: [
      { label: "Artist", value: "Caravaggio" },
      { label: "Date", value: "1599–1600" },
      { label: "Medium", value: "Oil on canvas" },
      { label: "Location", value: "San Luigi dei Francesi, Rome" },
    ],
    modelUrl: '/art/matthew.jpg',
    aspect: 0.973,
    position: [EASEL_X, 7.7],
    height: 1,
    plinth: 1.47,
    yaw: 0,
  },
  {
    id: 'sunrise',
    kind: 'painting',
    title: "Impression, Sunrise",
    subtitle: "Claude Monet · 1872",
    description:
      "The port of Le Havre in morning haze, with an orange sun and small boats sketched in loose strokes. Its title gave the Impressionist movement its name after the 1874 exhibition in Paris.",
    facts: [
      { label: "Artist", value: "Claude Monet" },
      { label: "Date", value: "1872" },
      { label: "Medium", value: "Oil on canvas" },
      { label: "Collection", value: "Musée Marmottan Monet, Paris" },
    ],
    modelUrl: '/art/sunrise.jpg',
    aspect: 1.289,
    position: [EASEL_X, 4.7],
    height: 1.05,
    plinth: 1.45,
    yaw: 0,
  },
  {
    id: 'starry',
    kind: 'painting',
    title: "The Starry Night",
    subtitle: "Vincent van Gogh · 1889",
    description:
      "A swirling night sky over a quiet village, with a cypress rising like a flame in the foreground. Van Gogh painted it from memory of the view from his window at the asylum in Saint-Rémy-de-Provence.",
    facts: [
      { label: "Artist", value: "Vincent van Gogh" },
      { label: "Date", value: "1889" },
      { label: "Medium", value: "Oil on canvas" },
      { label: "Collection", value: "MoMA, New York" },
    ],
    modelUrl: '/art/starry.jpg',
    aspect: 1.263,
    position: [EASEL_X, 1.7],
    height: 1.05,
    plinth: 1.45,
    yaw: 0,
  },
];

/** Everything in the gallery the visitor can walk up to. */
export const GALLERY: ArtPiece[] = [...ART_PIECES, ...PAINTINGS];

/** Walker focus on an art piece: closer and narrower than for cars. */
export const ART_PROXIMITY = { enterDistance: 4.2, exitDistance: 5.2, enterAngleDeg: 30, exitAngleDeg: 50 };

/** Walker collider radius around each plinth. */
export const ART_COLLIDER_RADIUS = 0.75;

/** Walker collider radius around each easel. */
export const EASEL_COLLIDER_RADIUS = 0.55;

/**
 * The villa's collection: the same works, placed in the hall. Paintings hang on
 * the walls (back wall facing the entrance, right wall facing the hall);
 * sculptures stand on plinths by the glass front and beside the back wall.
 */
const FACE_IN = -Math.PI / 2; // facing +Z (toward the entrance / the sea)
const FACE_LEFT = Math.PI; // facing −X (hung on the right wall)
const WALL_BACK = HALL.minZ + 0.03;
const WALL_RIGHT = HALL.maxX - 0.03;
const VILLA_ART: Record<string, Partial<ArtPiece>> = {
  // sculptures
  bust: { position: [-4, -0.6], facing: FACE_IN },
  horse: { position: [4, -0.6], facing: FACE_IN },
  whale: { position: [-12.6, -0.6], facing: FACE_IN },
  vase: { position: [12.6, -0.6], facing: FACE_IN },
  gothic: { position: [-6.4, -11.4], facing: FACE_IN },
  bull: { position: [6.4, -11.4], facing: FACE_IN },
  // paintings on the walls (height = long side, plinth = centre height)
  monalisa: { mount: 'wall', position: [-3.9, WALL_BACK], facing: FACE_IN, height: 1.15, plinth: 2.05 },
  venus: { mount: 'wall', position: [0, WALL_BACK], facing: FACE_IN, height: 1.75, plinth: 2.2 },
  athens: { mount: 'wall', position: [4.1, WALL_BACK], facing: FACE_IN, height: 1.4, plinth: 2.15 },
  matthew: { mount: 'wall', position: [11.3, WALL_BACK], facing: FACE_IN, height: 1.55, plinth: 2.55 },
  starry: { mount: 'wall', position: [WALL_RIGHT, -4.6], facing: FACE_LEFT, height: 1.35, plinth: 2.1 },
  sunrise: { mount: 'wall', position: [WALL_RIGHT, -1.0], facing: FACE_LEFT, height: 1.2, plinth: 2.1 },
};
/**
 * The boutique's featured pieces on the display island (villa): they open the
 * same details panel as the art, and the host introduces them.
 */
const [ISLAND_X, ISLAND_Z] = BOUTIQUE.island.position;
export const PRODUCTS: ArtPiece[] = [
  {
    id: 'handbag',
    kind: 'product',
    mount: 'product',
    title: 'Cognac Leather Bag',
    subtitle: 'Handbag · calfskin leather',
    description:
      'A structured top-handle bag cut from soft calfskin in geometric panels, with a rolled handle, a detachable shoulder strap and gold-tone hardware. The leather is left smooth and lightly glazed, so it softens and darkens with use. On the shelves you will find it in black and in burgundy as well.',
    facts: [
      { label: 'Material', value: 'Calfskin leather' },
      { label: 'Colour', value: 'Cognac · black · burgundy' },
      { label: 'Hardware', value: 'Gold-tone brass' },
      { label: 'Size', value: '29 × 19 × 12 cm' },
    ],
    modelUrl: '/models/villa/handbag.glb',
    position: [ISLAND_X - 0.25, ISLAND_Z + 0.1],
    height: 0.3,
    plinth: BOUTIQUE.island.height,
    yaw: 0,
  },
  {
    id: 'sneakers',
    kind: 'product',
    mount: 'product',
    title: 'Suede Court Sneakers',
    subtitle: 'Sneakers · suede and natural rubber',
    description:
      'A low-top court sneaker in soft taupe suede with tonal laces, a debossed side panel and a leather lining. It sits on a natural gum-rubber cupsole with a pebbled heel, stitched for a clean profile that works with tailoring as well as denim.',
    facts: [
      { label: 'Upper', value: 'Suede' },
      { label: 'Lining', value: 'Leather' },
      { label: 'Sole', value: 'Natural gum rubber' },
      { label: 'Colour', value: 'Taupe' },
    ],
    modelUrl: '/models/villa/sneaker.glb',
    position: [ISLAND_X + 0.45, ISLAND_Z - 0.08],
    height: 0.12,
    plinth: BOUTIQUE.island.height,
    yaw: 0,
  },
];

const villaArt: ArtPiece[] = [...GALLERY.filter((a) => VILLA_ART[a.id]).map((a) => ({ ...a, ...VILLA_ART[a.id] })), ...PRODUCTS];

/** The art of the active venue, placed for it. */
export const activeArt = (): ArtPiece[] => (activeVenueId() === 'villa' ? villaArt : GALLERY);

/** How a piece is mounted (defaults: sculptures on plinths, paintings on easels). */
export const mountOf = (a: ArtPiece) => a.mount ?? (a.kind === 'sculpture' ? 'plinth' : a.kind === 'product' ? 'product' : 'easel');

export const getArtPiece = (id: string | null) => activeArt().find((a) => a.id === id) ?? null;

/** Where the "Gallery" menu entry / the host take the visitor: in front of the row, seeing every piece. */
export const GALLERY_VIEW = {
  position: [-12.5, 1.7, 7] as [number, number, number],
  target: [-22, 1.3, 7] as [number, number, number],
};
