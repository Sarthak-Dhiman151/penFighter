export type GameMode =
  | 'single'
  | 'same_screen_vs'
  | 'party';

export type PartyFormat = 'ffa' | 'teams';
export type TableScale = 'auto' | 'compact' | 'standard' | 'grand';

export type Difficulty = 'easy' | 'medium' | 'hard';
export type CameraPreset = 'desk' | 'top' | 'low';

export type TableSurfaceId = 'teak' | 'laminate' | 'cork' | 'felt' | 'glass' | 'marble';

export interface TableSurfaceSpec {
  id: TableSurfaceId;
  name: string;
  material: string;
  feature: string;
  description: string;
  friction: number; // multiplies pen Coulomb grip on this table
  bounce: number; // multiplies pen-vs-desk restitution
  damping: number; // multiplies sliding air/varnish drag
  lip: boolean; // raised frame rebounds pens at the edge
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  bumpScale: number;
  edgeColor: number;
  swatch: string;
  transparent: boolean;
  opacity: number;
}

export type PenAcousticType = 'plastic' | 'hollow_gel' | 'heavy_plastic' | 'metal';
export type PenWeightClass = 'FEATHER' | 'LIGHT' | 'MID' | 'HEAVY' | 'SUPERHEAVY';
export type PenBarrelStyle =
  | 'rayanolds_045'
  | 'trimax_gold'
  | 'sello_gripper'
  | 'sello_butterflow'
  | 'link_ocean'
  | 'flare_writomax'
  | 'agani_icy'
  | 'paker_vector'
  | 'rayanolds_jetter'
  | 'dollar_line'
  | 'classmate_octane'
  | 'camlin_solo'
  | 'unomax_geltron'
  | 'rorito_termax';

export interface PenSpec {
  id: PenBarrelStyle;
  brand: string;
  name: string;
  tagline: string;
  inspiredNote: string;
  priceTag: string;
  archetype: string;
  weightClass: PenWeightClass;
  gripMaterial: string;
  accentColor: string;
  secondaryColor: string;
  inkColor: string;
  // Physical dimensions in world units (1 unit ~= 2.15 cm)
  length: number;
  barrelRadius: number;
  capRadius: number;
  gripRadius: number;
  tipRadius: number;
  // Zone normalized fractions from rear (-0.5) to tip (+0.5)
  capEndFrac: number; // rear to capEndFrac is posted cap
  gripStartFrac: number; // gripStartFrac to coneStartFrac is grip
  coneStartFrac: number; // coneStartFrac to +0.5 is tapered cone + nib
  // Clip geometry & physics
  clipHeight: number;
  clipStartFrac: number;
  clipEndFrac: number;
  // Physical behavior
  mass: number; // relative mass in physics units (0.72 = 7.4g feather to 2.36 = 23.8g steel)
  gramsDisplay: number;
  comOffsetFrac: number; // -0.06 (rear heavy) to +0.06 (front heavy)
  barrelFriction: number;
  gripFriction: number;
  capFriction: number;
  gripTack: number; // Stribeck static-to-kinetic low-speed elastomer bite (1.06 slick -> 1.88 rubber)
  restitution: number; // Pen-on-pen collision bounciness (0.34 rubber-damped -> 0.64 steel)
  rollingResistance: number;
  inertiaScale: number; // < 1 = snappier spin, > 1 = heavier rotational momentum
  facets: number; // 0 = round, 6 = hexagonal, 8 = subtle octagonal
  facetTorque: number;
  acoustic: PenAcousticType;
  translucent: boolean;
  // 0..100 display stats aligned with actual simulation metrics
  stats: {
    weight: number;
    grip: number;
    spin: number;
    power: number;
  };
}

export interface ArenaObstacle {
  id: string;
  kind: 'eraser_redblue' | 'eraser_whiteblue' | 'steel_ruler' | 'sharpener';
  x: number;
  z: number;
  width: number; // local X extent
  height: number; // local Y extent
  depth: number; // local Z extent
  rotationY: number;
  friction: number;
  restitution: number;
}

export interface ArenaSpec {
  id: 'classic_bench' | 'exam_hall' | 'last_bench';
  name: string;
  subtitle: string;
  width: number;
  depth: number;
  thickness: number;
  obstacles: ArenaObstacle[];
}

export type PlayerController =
  | 'p1'
  | 'p2'
  | 'p3'
  | 'p4'
  | 'p5'
  | 'p6'
  | 'p7'
  | 'p8'
  | 'ai'
  // A fighter driven by a remote device over the LAN. Locally it is neither
  // human-controllable nor AI; the host waits for its FlickCommand, the owning
  // client drives it.
  | 'net';
export type TeamId =
  | 'teamA'
  | 'teamB'
  | 'solo1'
  | 'solo2'
  | 'solo3'
  | 'solo4'
  | 'solo5'
  | 'solo6'
  | 'solo7'
  | 'solo8';

export interface FighterSlot {
  id: string;
  label: string;
  shortLabel: string;
  team: TeamId;
  controller: PlayerController;
  penId: PenBarrelStyle;
  color: string;
  alive: boolean;
  teetering: boolean;
  lockedShot: FlickCommand | null;
}

export interface FlickCommand {
  penId: string; // FighterSlot.id
  strikeFrac: number; // -0.45 (rear) to +0.45 (tip) along pen body
  dirX: number; // normalized world XZ
  dirZ: number;
  power: number; // 0..1
  hop: boolean;
}

export interface PenBodySnapshot {
  id: string;
  px: number;
  py: number;
  pz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  vx: number;
  vy: number;
  vz: number;
  wx: number;
  wy: number;
  wz: number;
  alive: boolean;
  teetering: boolean;
}

export interface MatchConfig {
  mode: GameMode;
  arenaId: ArenaSpec['id'];
  difficulty: Difficulty;
  roundsToWin: number;
  p1PenId: PenBarrelStyle;
  p2PenId: PenBarrelStyle;
  aiPenId: PenBarrelStyle;
  surfaceId: TableSurfaceId;
  playerCount: number; // total pens on the table (2..8)
  humanCount: number; // locally controlled humans (1..playerCount)
  partyFormat: PartyFormat;
  tableScale: TableScale;
  partyPens: PenBarrelStyle[];
}

export interface CareerStats {
  wins: number;
  kos: number;
}

export type ScreenPhase = 'menu' | 'armory' | 'setup' | 'playing';
export type TurnPhase =
  | 'intro'
  | 'aiming'
  | 'ai_thinking'
  | 'simulating'
  | 'round_end'
  | 'match_end'
  // LAN client: waiting for the authoritative host's world snapshot before
  // showing the round (also used while the host confirms a forwarded flick).
  | 'awaiting_net';

export interface CalloutBanner {
  id: number;
  text: string;
  subtext?: string;
  tone: 'blue' | 'red' | 'gold' | 'teal' | 'ink';
}

export interface FloatingEmote {
  id: number;
  sender: string;
  text: string;
  color: string;
}

export interface AimHUDInfo {
  active: boolean;
  powerPct: number;
  inCancelZone: boolean;
  spinLabel: string; // e.g. 'STRAIGHT', 'CW', 'CCW'
  spinStrength: number; // 0..1
  strikeZone: string; // 'CAP', 'REAR', 'CENTER', 'GRIP', 'TIP'
  hop: boolean;
  controller: PlayerController | null;
  massGrams: number;
  effectiveMu: number;
  gripBonusPct: number; // >0 when flicking directly on a high-grip rubber sleeve
}

export interface GameHUDState {
  screen: ScreenPhase;
  turnPhase: TurnPhase;
  mode: GameMode;
  arenaId: ArenaSpec['id'];
  difficulty: Difficulty;
  cameraPreset: CameraPreset;
  muted: boolean;
  hopEnabled: boolean;
  roundNumber: number;
  roundsToWin: number;
  scoreA: number;
  scoreB: number;
  fighters: FighterSlot[];
  activeFighterId: string | null;
  winnerTeam: TeamId | 'draw' | null;
  winnerText: string;
  banner: CalloutBanner | null;
  emotes: FloatingEmote[];
  aim: AimHUDInfo;
  hasFlickedOnce: boolean;
  turnCount: number;
  lastImpactSpeed: number;
  showcasePenId: PenBarrelStyle;
  showcaseSlot: 'p1' | 'p2';
  p1PenId: PenBarrelStyle;
  p2PenId: PenBarrelStyle;
  aiPenId: PenBarrelStyle;
  demoMatchLabel: string;
  career: CareerStats;
  surfaceId: TableSurfaceId;
  playerCount: number;
  humanCount: number;
  partyFormat: PartyFormat;
  tableScale: TableScale;
  partyPens: PenBarrelStyle[];
  partyScores: Record<string, number>;
}
