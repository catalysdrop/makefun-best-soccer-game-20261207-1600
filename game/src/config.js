// Every tuning number, colour and name in one place. The playfield is a fixed 1280x720
// logical area; the renderer scales it to the window, so no rule below depends on the
// screen size. Golden Hour FC (gold, attacks right) hosts Harbor Rovers (teal) at
// Stadion Senja, an original ground, original kits, original names.

export const FIELD = { width: 1280, height: 720 };

/** The pitch rectangle, inside the crowd stands. Goals sit on its left/right edges. */
export const PITCH = { x: 90, y: 100, w: 1100, h: 540 };
export const GOAL = { halfHeight: 60, depth: 26 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Real seconds of play in a full match; the clock shows 90 match minutes across them. */
export const MATCH_SECONDS = 150;
/** Seconds the GOAL! celebration lasts before the next kick-off. */
export const CELEBRATION_SECONDS = 2.6;

export const PLAYER = {
  radius: 13,
  /** Base jogging speed, pixels per second. */
  speed: 208,
  /** Sprint multiplier while Shift is held and stamina remains. */
  sprintMultiplier: 1.45,
  /** Speed multiplier when exhausted (stamina under the tired line). */
  tiredMultiplier: 0.78,
  tiredLine: 15,
  /** Stamina drained per second of sprinting, and regained per second of jogging. */
  staminaDrain: 28,
  staminaRegen: 15,
  staminaRegenIdle: 24,
  /** How close a player must be to take a loose ball. */
  takeRadius: 26,
  /** How close a defender must be to attempt a tackle on the carrier. */
  tackleRadius: 25,
  /** Tackle attempts per second while pressing the carrier. */
  tackleChance: 0.25,
  /** Seconds after a tackle before the same defender may try again. */
  tackleCooldown: 0.8,
  /** First-touch speed boost (seconds) a pass receiver gets. */
  firstTouchBoost: 0.7,
};

export const BALL = {
  radius: 9,
  /** Rolling friction (per second, exponential) and the lighter air friction. */
  friction: 1.7,
  airFriction: 0.35,
  /** Gravity on the ball's height while a shot rises, pixels per second squared. */
  gravity: 950,
  /** A ball faster than this cannot be trapped; it must be chased down first. */
  trapSpeed: 260,
  passSpeed: 560,
  shotSpeed: 850,
  /** How high a shot rises, pixels per second of upward velocity. */
  shotRise: 250,
  /** A through ball travels a little softer so a runner can meet it. */
  throughSpeed: 620,
};

/** How many completed passes in a row count as a built-up move (sharper shots). */
export const BUILD_UP_TARGET = 3;

export const TEAMS = [
  {
    name: 'Golden Hour FC',
    short: 'GOL',
    kit: '#f2b705',
    kitDark: '#a87c00',
    trim: '#1d2733',
    keeperKit: '#e4572e',
    names: ['Raka', 'Dimas', 'Bimo', 'Sena', 'Arga'],
  },
  {
    name: 'Harbor Rovers',
    short: 'HAR',
    kit: '#12a5a4',
    kitDark: '#067a79',
    trim: '#f4f6f8',
    keeperKit: '#7b2fbe',
    names: ['Tomas', 'Ivar', 'Nils', 'Petter', 'Erik'],
  },
];

/** Formation anchors for the home side (attacks right); the away side mirrors them. */
export const FORMATION = [
  { role: 'GK', x: 128, y: 370 },
  { role: 'DEF', x: 300, y: 222 },
  { role: 'DEF', x: 300, y: 518 },
  { role: 'MID', x: 520, y: 370 },
  { role: 'FWD', x: 740, y: 370 },
];

export const PALETTE = {
  backdrop: '#0d1a12',
  stand: '#16241c',
  standEdge: '#223527',
  grassA: '#2f8f4e',
  grassB: '#2a8347',
  line: '#f4f6f0',
  net: '#dfe6dd',
  ball: '#f8f8f2',
  shadow: 'rgba(0, 0, 0, 0.35)',
  panel: '#101c15',
  panelEdge: '#f2b705',
  text: '#f4f6f8',
  muted: '#b9c4bb',
  gold: '#f2b705',
  danger: '#e4572e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the last full-time result is kept between visits (this browser only). */
export const LAST_KEY = 'golden-hour-fc.last';
