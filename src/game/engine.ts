import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  AimHUDInfo,
  ArenaSpec,
  CalloutBanner,
  CameraPreset,
  CareerStats,
  Difficulty,
  FighterSlot,
  FlickCommand,
  FloatingEmote,
  GameHUDState,
  GameMode,
  MatchConfig,
  PenAcousticType,
  PenBarrelStyle,
  ScreenPhase,
  TableSurfaceId,
  TableSurfaceSpec,
  TeamId,
  TurnPhase,
} from './types';
import { ARENA_MAP, PARTY_COLORS, PARTY_PEN_ORDER, PEN_MAP } from './pensData';
import { computePartySpawns, resolveArena, resolveTableScale } from './arenaSizing';
import { TABLE_MAP } from './surfaces';
import { buildPenMesh } from './penModel';
import { buildArenaDesk, buildClassroomBackdrop, BuiltArena } from './environment';
import {
  computeEffectiveGripMu,
  computeFlickVelocities,
  PenPhysicsWorld,
  predictFlickTrajectory,
} from './physics';
import { computeAIShot } from './ai';
import { soundEngine } from './audio';
import type { DeviceId, NetMessage, NetMatchPlan } from './net/protocol';
import type { PenBodySnapshot } from './types';

// Forward-integration checkpoints for the aim trajectory preview. Module-level so
// the per-frame aim update does not reallocate it (it is only ever read).
const AIM_SAMPLE_TIMES = [0.09, 0.18, 0.28, 0.39, 0.52, 0.68, 0.88];

interface VisualPen {
  id: string;
  mesh: THREE.Group;
  ringMesh: THREE.Mesh;
  comDot: THREE.Mesh;
}

interface AimVisualSet {
  group: THREE.Group;
  strikeRing: THREE.Mesh;
  arrowShaft: THREE.Mesh;
  arrowHead: THREE.Mesh;
  pullLine: THREE.Line;
  spinArc: THREE.Mesh;
  dots: THREE.Mesh[];
  ghostBar: THREE.Mesh;
}

interface ImpactParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  isRing: boolean;
}

interface KeyboardAimState {
  active: boolean;
  angle: number;
  strikeFrac: number;
  charging: boolean;
  power: number;
  chargeDir: number;
  hop: boolean;
}

const CAREER_STORAGE_KEY = 'penfight_career_v1';

const ATTRACT_MATCHUPS: Array<[PenBarrelStyle, PenBarrelStyle]> = [
  ['paker_vector', 'sello_gripper'],
  ['trimax_gold', 'flare_writomax'],
  ['agani_icy', 'link_ocean'],
  ['sello_butterflow', 'rayanolds_045'],
  ['rorito_termax', 'classmate_octane'],
  ['unomax_geltron', 'camlin_solo'],
  ['rayanolds_jetter', 'dollar_line'],
];

function loadCareerStats(): CareerStats {
  try {
    const raw = window.localStorage.getItem(CAREER_STORAGE_KEY);
    if (!raw) return { wins: 0, kos: 0 };
    const parsed = JSON.parse(raw) as Partial<CareerStats>;
    return {
      wins: Number.isFinite(parsed.wins) ? Math.max(0, Math.floor(parsed.wins!)) : 0,
      kos: Number.isFinite(parsed.kos) ? Math.max(0, Math.floor(parsed.kos!)) : 0,
    };
  } catch {
    return { wins: 0, kos: 0 };
  }
}

function saveCareerStats(stats: CareerStats): void {
  try {
    window.localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore private-browsing storage errors
  }
}

function isMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return coarse || Math.min(window.innerWidth, window.innerHeight) < 768;
}

function triggerHaptic(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore unsupported environments
  }
}

function createAimVisualSet(colorHex: number): AimVisualSet {
  const group = new THREE.Group();
  group.visible = false;

  const strikeRing = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.5, 28),
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    })
  );
  strikeRing.rotation.x = -Math.PI / 2;
  strikeRing.renderOrder = 8;
  group.add(strikeRing);

  const arrowShaft = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 0.22),
    new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
  );
  arrowShaft.rotation.x = -Math.PI / 2;
  arrowShaft.renderOrder = 6;
  group.add(arrowShaft);

  // Crisp sleek notched flat arrowhead pointing along +Z
  const chevron = new THREE.Shape();
  chevron.moveTo(0, 0.44);
  chevron.lineTo(0.34, -0.26);
  chevron.lineTo(0, -0.1);
  chevron.lineTo(-0.34, -0.26);
  chevron.closePath();
  const headGeo = new THREE.ShapeGeometry(chevron);
  headGeo.rotateX(Math.PI / 2);
  const arrowHead = new THREE.Mesh(
    headGeo,
    new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    })
  );
  arrowHead.renderOrder = 7;
  group.add(arrowHead);

  const pullGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(),
    new THREE.Vector3(),
  ]);
  const pullLine = new THREE.Line(
    pullGeo,
    new THREE.LineDashedMaterial({
      color: 0xfef3c7,
      dashSize: 0.24,
      gapSize: 0.18,
      transparent: true,
      opacity: 0.7,
    })
  );
  pullLine.renderOrder = 5;
  group.add(pullLine);

  const spinArc = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.32, 24, 1, 0, Math.PI * 0.75),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  spinArc.rotation.x = -Math.PI / 2;
  spinArc.renderOrder = 6;
  group.add(spinArc);

  const dots: THREE.Mesh[] = [];
  const dotGeo = new THREE.CircleGeometry(0.11, 14);
  dotGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 7; i++) {
    const d = new THREE.Mesh(
      dotGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: Math.max(0.18, 0.78 - i * 0.095),
        depthWrite: false,
      })
    );
    d.renderOrder = 5;
    group.add(d);
    dots.push(d);
  }

  // Ghost bar predicting rotated pen orientation after initial travel
  const ghostBar = new THREE.Mesh(
    new THREE.PlaneGeometry(5.8, 0.34),
    new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  ghostBar.rotation.x = -Math.PI / 2;
  ghostBar.renderOrder = 4;
  group.add(ghostBar);

  return { group, strikeRing, arrowShaft, arrowHead, pullLine, spinArc, dots, ghostBar };
}

export class PenFightEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmremGenerator: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;

  private floorY = -14.2;
  private dustPoints!: THREE.Points;
  private builtArena: BuiltArena | null = null;
  private currentArena: ArenaSpec = ARENA_MAP.classic_bench;

  private showcaseGroup = new THREE.Group();
  private showcasePenMesh: THREE.Group | null = null;
  private showcasePenId: PenBarrelStyle = 'trimax_gold';
  private showcaseSlot: 'p1' | 'p2' = 'p1';
  private showcaseYaw = -0.35;
  private showcaseRoll = 0.35;

  private matchGroup = new THREE.Group();
  private visualPens = new Map<string, VisualPen>();
  private physics: PenPhysicsWorld | null = null;

  private primaryAimVis: AimVisualSet;
  private secondaryAimVis: AimVisualSet;
  private hoverRing: THREE.Mesh;

  private particles: ImpactParticle[] = [];
  private particleGroup = new THREE.Group();
  private sharedRingGeo = new THREE.RingGeometry(0.18, 0.32, 24);
  private sharedSpeckGeo = new THREE.SphereGeometry(0.055, 6, 6);

  // State machine
  private screen: ScreenPhase = 'menu';
  private turnPhase: TurnPhase = 'intro';
  private config: MatchConfig = {
    mode: 'single',
    arenaId: 'classic_bench',
    surfaceId: 'teak',
    difficulty: 'medium',
    roundsToWin: 2,
    p1PenId: 'trimax_gold',
    p2PenId: 'sello_gripper',
    aiPenId: 'paker_vector',
    playerCount: 4,
    humanCount: 2,
    partyFormat: 'ffa',
    tableScale: 'auto',
    partyPens: [...PARTY_PEN_ORDER],
  };

  private fighters: FighterSlot[] = [];
  private turnOrder: string[] = [];
  private turnIndex = 0;
  private activeFighterId: string | null = null;
  private roundNumber = 1;
  private partyScores: Record<string, number> = {};
  private scoreA = 0;
  private scoreB = 0;
  private turnCount = 0;
  private winnerTeam: TeamId | 'draw' | null = null;
  private winnerText = '';
  private hasFlickedOnce = false;
  private hopEnabled = false;
  private lastImpactSpeed = 0;

  // Timers & Juice
  private rafId = 0;
  private lastFrameMs = 0;
  private elapsedSec = 0;
  private simTimer = 0;
  private settleTimer = 0;
  private aiTimer = 0;
  private hitStopTimer = 0;
  private timeScale = 1;
  private slowMoTimer = 0;
  private shakeIntensity = 0;
  private hudThrottleTimer = 0;
  private banner: CalloutBanner | null = null;
  private bannerId = 0;
  private bannerTimeout: number | null = null;
  private emotes: FloatingEmote[] = [];
  private emoteId = 0;
  private roundKOCount = 0;
  private koFlashPos: THREE.Vector3 | null = null;
  private career: CareerStats = loadCareerStats();

  // ---- Local WiFi multiplayer (authoritative-host model) ----
  // Non-null while this device participates in a LAN match. The host runs the
  // single physics world and streams snapshots; clients mirror them and send
  // flicks for the pens they own (per netPlan.owners).
  private netPlan: NetMatchPlan | null = null;
  private netLocalId: DeviceId = 'host';
  private netRole: 'host' | 'client' | null = null;
  private netSnapshot: { hud: GameHUDState; pens: PenBodySnapshot[] } | null = null;
  private netBroadcastAccum = 0;
  /** Outbound transport, wired by App to the LanSession. */
  public netOut: ((msg: NetMessage) => void) | null = null;

  // Live homescreen AI-vs-AI attract-mode exhibition state
  private demoPhysics: PenPhysicsWorld | null = null;
  private demoMeshes = new Map<string, THREE.Group>();
  private demoFighters: FighterSlot[] = [];
  private demoMatchIdx = 0;
  private demoMatchLabel = '';
  private demoPhase: 'think' | 'sim' | 'reset' = 'think';
  private demoTimer = 0.85;
  private demoSimTimer = 0;
  private demoTurn = 0;
  private menuFocusIdx = 0;

  // Table surface currently built into the scene (rebuilt when the table changes)
  private builtSurfaceId: TableSurfaceId = 'teak';
  private get surface(): TableSurfaceSpec {
    return TABLE_MAP[this.config.surfaceId];
  }

  // Camera state
  private cameraPreset: CameraPreset = 'desk';
  private orbitYaw = 0;
  private orbitPitchOffset = 0;
  private zoomFactor = 1.0;
  private camPos = new THREE.Vector3(0, 14, 18);
  private camLook = new THREE.Vector3(0, 0, 0);

  // Input state (mouse + multi-touch pinch/orbit + anchor-based slingshot)
  private raycaster = new THREE.Raycaster();
  private deskPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.32);
  private pointerNDC = new THREE.Vector2();
  private dragMode: 'none' | 'aim' | 'orbit' | 'showcase' | 'pinch' = 'none';
  private activePointerId: number | null = null;
  private activePointers = new Map<number, { x: number; y: number; type: string }>();
  private lastPointerX = 0;
  private lastPointerY = 0;
  private downPointerX = 0;
  private downPointerY = 0;
  private lastTapMs = 0;
  private lastTapX = 0;
  private lastTapY = 0;
  private lastPinchDist = 0;
  private lastPinchMidX = 0;
  private lastPinchMidY = 0;

  private dragAim = {
    fighterId: '',
    strikeFrac: 0,
    strikeWorldX: 0,
    strikeWorldZ: 0,
    anchorWorldX: 0,
    anchorWorldZ: 0,
    currWorldX: 0,
    currWorldZ: 0,
    dirX: 1,
    dirZ: 0,
    power: 0,
    isTouch: false,
  };

  private hoverInfo: { fighterId: string; x: number; y: number; z: number } | null = null;

  private keys = new Set<string>();
  private kbP1: KeyboardAimState = {
    active: false,
    angle: 0,
    strikeFrac: 0,
    charging: false,
    power: 0.45,
    chargeDir: 1,
    hop: false,
  };
  private kbP2: KeyboardAimState = {
    active: false,
    angle: Math.PI,
    strikeFrac: 0,
    charging: false,
    power: 0.45,
    chargeDir: 1,
    hop: false,
  };

  private resizeObserver: ResizeObserver;
  private onHUDUpdate: (state: GameHUDState) => void;

  // Shared scratch vectors
  private tmpVec3 = new THREE.Vector3();
  private tmpVec3B = new THREE.Vector3();
  private tmpAxis = new THREE.Vector3();

  // Adaptive resolution: the scene renders with MSAA, a 2048px shadow pass and
  // clearcoat MeshPhysicalMaterials, which is fill-rate bound on most laptops and
  // phones. Rather than pick one quality level for all hardware, measure real
  // frame times and trade pixels for framerate (up to pixelRatioBase only).
  private pixelRatioBase = 1;
  private pixelRatioCurrent = 1;
  private frameEmaMs = 16.7;
  private lastQualityEvalMs = 0;
  private qualityStartedMs = 0;
  private headroomSinceMs = 0;

  // Reused every frame by updatePenMarkersAndEdgeGlows to avoid a per-frame Set
  // allocation (and the GC churn that comes with it).
  private scratchControllableIds = new Set<string>();

  constructor(
    container: HTMLElement,
    onHUDUpdate: (state: GameHUDState) => void
  ) {
    this.container = container;
    this.onHUDUpdate = onHUDUpdate;

    const mobile = isMobileDevice();

    // WebGL Renderer (adaptive DPR & shadow map for sustained 60fps on phones)
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.pixelRatioBase = Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2);
    this.pixelRatioCurrent = this.pixelRatioBase;
    this.renderer.setPixelRatio(this.pixelRatioCurrent);
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    // PCFSoft costs roughly twice PCF per shaded fragment, and at this scene's
    // shadow scale (a sun key at 2048px over a flat desk) the softer filter is
    // not distinguishable. Biggest single GPU saving available here.
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    // Scene & subtle warm atmospheric fog for classroom depth
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdccbb0);
    this.scene.fog = new THREE.Fog(0xdccbb0, 52, 130);

    // Photorealistic studio/classroom IBL reflections for chrome, gold, and glossy clearcoat pens
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.72;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    const initAspect = w / Math.max(1, h);
    this.camera = new THREE.PerspectiveCamera(initAspect < 0.85 ? 48 : 40, initAspect, 0.2, 240);

    // Warm golden afternoon classroom lighting
    const hemi = new THREE.HemisphereLight(0xfff5e0, 0x6f4e32, 0.85);
    this.scene.add(hemi);

    const sunKey = new THREE.DirectionalLight(0xfff0cf, 2.25);
    sunKey.position.set(-19, 25, 13);
    sunKey.castShadow = true;
    const shadowSize = mobile ? 1024 : 2048;
    sunKey.shadow.mapSize.width = shadowSize;
    sunKey.shadow.mapSize.height = shadowSize;
    sunKey.shadow.camera.near = 6;
    sunKey.shadow.camera.far = 68;
    sunKey.shadow.camera.left = -19;
    sunKey.shadow.camera.right = 19;
    sunKey.shadow.camera.top = 14;
    sunKey.shadow.camera.bottom = -14;
    sunKey.shadow.bias = -0.00045;
    sunKey.shadow.normalBias = 0.02;
    this.scene.add(sunKey);

    // Subtle cool sky fill from opposite side to separate shadows & highlight translucent ink refills
    const coolRim = new THREE.DirectionalLight(0xb9d8ff, 0.65);
    coolRim.position.set(18, 12, -14);
    this.scene.add(coolRim);

    // Build static Indian classroom backdrop
    const backdrop = buildClassroomBackdrop();
    this.floorY = backdrop.floorY;
    this.dustPoints = backdrop.dustPoints;
    this.scene.add(backdrop.group);

    // Build initial teakwood desk
    this.rebuildArenaVisual(ARENA_MAP.classic_bench);

    this.scene.add(this.showcaseGroup);
    this.scene.add(this.matchGroup);
    this.scene.add(this.particleGroup);

    // Aiming 3D helpers
    this.primaryAimVis = createAimVisualSet(0x2563eb);
    this.secondaryAimVis = createAimVisualSet(0x0d9488);
    this.scene.add(this.primaryAimVis.group, this.secondaryAimVis.group);

    this.hoverRing = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.44, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
        depthTest: false,
      })
    );
    this.hoverRing.rotation.x = -Math.PI / 2;
    this.hoverRing.visible = false;
    this.hoverRing.renderOrder = 8;
    this.scene.add(this.hoverRing);

    // Start live AI-vs-AI attract-mode exhibition fight on the homescreen desk
    this.startAttractDemo();

    // Bind events
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.lastFrameMs = performance.now();
    // First frames include shader compiles and texture uploads; never let those
    // one-off spikes count against the measured frame time.
    this.qualityStartedMs = this.lastFrameMs;
    this.emitHUD();
    this.loop(this.lastFrameMs);
  }

  private rebuildArenaVisual(arena: ArenaSpec): void {
    const base = ARENA_MAP[arena.id];
    const scale = resolveTableScale(this.config.tableScale, this.config.playerCount, this.config.mode);
    this.currentArena = resolveArena(base, scale);
    if (this.builtArena) {
      this.scene.remove(this.builtArena.group);
    }
    this.builtArena = buildArenaDesk(this.currentArena, this.floorY, this.surface);
    this.builtSurfaceId = this.config.surfaceId;
    this.scene.add(this.builtArena.group);
  }

  private clearShowcase(): void {
    if (this.demoPhysics) {
      this.demoPhysics.dispose();
      this.demoPhysics = null;
    }
    this.demoMeshes.clear();
    this.demoFighters = [];
    while (this.showcaseGroup.children.length > 0) {
      this.showcaseGroup.remove(this.showcaseGroup.children[0]);
    }
    this.showcasePenMesh = null;
  }

  private startAttractDemo(): void {
    this.clearShowcase();
    const [idA, idB] = ATTRACT_MATCHUPS[this.demoMatchIdx % ATTRACT_MATCHUPS.length];
    this.demoMatchIdx++;
    const specA = PEN_MAP[idA];
    const specB = PEN_MAP[idB];
    this.demoMatchLabel = `${specA.name.toUpperCase()} (${specA.gramsDisplay}G) VS ${specB.name.toUpperCase()} (${specB.gramsDisplay}G)`;

    const arena = ARENA_MAP.exam_hall;
    if (this.currentArena.id !== arena.id || this.builtSurfaceId !== this.config.surfaceId) {
      this.rebuildArenaVisual(arena);
    }

    this.demoPhysics = new PenPhysicsWorld(arena, this.floorY, this.surface, {
      onCollision: (ev) => {
        if (ev.kind === 'pen' && ev.speed > 1.8) {
          this.spawnImpactFX(ev.x, ev.y, ev.z, ev.speed, ev.acousticA === 'metal' || ev.acousticB === 'metal');
          this.shakeIntensity = Math.min(0.18, Math.max(this.shakeIntensity, ev.momentum * 0.0045));
        } else if ((ev.kind === 'eraser' || ev.kind === 'ruler') && ev.speed > 2.2) {
          this.spawnImpactFX(ev.x, ev.y, ev.z, ev.speed * 0.65, ev.kind === 'ruler');
        }
      },
      onKO: () => {
        this.demoPhase = 'reset';
        this.demoTimer = 1.45;
      },
    });

    this.demoFighters = [
      { id: 'd1', label: specA.name, shortLabel: 'A', team: 'teamA', controller: 'ai', penId: idA, color: '#1646d8', alive: true, teetering: false, lockedShot: null },
      { id: 'd2', label: specB.name, shortLabel: 'B', team: 'teamB', controller: 'ai', penId: idB, color: '#e63218', alive: true, teetering: false, lockedShot: null },
    ];

    this.demoPhysics.addPen('d1', specA, -5.8, 0.7, 1.38, 0.32);
    this.demoPhysics.addPen('d2', specB, 5.8, -0.7, -1.52, 0.32);

    const meshA = buildPenMesh(specA);
    const meshB = buildPenMesh(specB);
    this.showcaseGroup.add(meshA, meshB);
    this.demoMeshes.set('d1', meshA);
    this.demoMeshes.set('d2', meshB);

    for (let i = 0; i < 6; i++) this.demoPhysics.step(1 / 120);
    this.syncAttractVisuals();

    this.demoPhase = 'think';
    this.demoTimer = 0.75;
    this.demoSimTimer = 0;
    this.demoTurn = 0;
    this.emitHUD();
  }

  private syncAttractVisuals(): void {
    if (!this.demoPhysics) return;
    for (const f of this.demoFighters) {
      const e = this.demoPhysics.pens.get(f.id);
      const m = this.demoMeshes.get(f.id);
      if (!e || !m) continue;
      f.alive = e.alive;
      m.position.set(e.body.position.x, e.body.position.y, e.body.position.z);
      m.quaternion.set(e.body.quaternion.x, e.body.quaternion.y, e.body.quaternion.z, e.body.quaternion.w);
    }
  }

  private stepAttractDemo(dt: number): void {
    if (!this.demoPhysics) return;
    this.demoPhysics.step(dt);
    this.syncAttractVisuals();

    if (this.demoPhase === 'think') {
      this.demoTimer -= dt;
      if (this.demoTimer <= 0) {
        const shooter = this.demoFighters[this.demoTurn % 2];
        this.demoTurn++;
        if (shooter && shooter.alive) {
          const shot = computeAIShot(shooter, this.demoFighters, this.demoPhysics, this.currentArena, 'medium', this.surface.friction);
          this.demoPhysics.applyFlick(shot);
          this.demoPhase = 'sim';
          this.demoSimTimer = 0;
        } else {
          this.demoPhase = 'reset';
          this.demoTimer = 0.8;
        }
      }
    } else if (this.demoPhase === 'sim') {
      this.demoSimTimer += dt;
      if ((this.demoSimTimer > 0.45 && this.demoPhysics.areAlivePensSettled()) || this.demoSimTimer > 3.8) {
        const aliveCount = this.demoFighters.filter((f) => f.alive).length;
        if (aliveCount < 2 || this.demoTurn >= 10) {
          this.demoPhase = 'reset';
          this.demoTimer = 1.0;
        } else {
          this.demoPhase = 'think';
          this.demoTimer = 0.65;
        }
      }
    } else {
      this.demoTimer -= dt;
      if (this.demoTimer <= 0) {
        this.startAttractDemo();
      }
    }
  }

  public setMenuFocus(idx: number): void {
    if (this.menuFocusIdx !== idx) {
      this.menuFocusIdx = idx;
      soundEngine.playHover();
    }
  }

  public setShowcasePen(penId: PenBarrelStyle, slot: 'p1' | 'p2' = 'p1'): void {
    this.showcasePenId = penId;
    this.showcaseSlot = slot;
    if (this.screen !== 'setup' && this.screen !== 'armory') return;
    this.clearShowcase();
    const spec = PEN_MAP[penId];
    const mesh = buildPenMesh(spec);
    mesh.position.set(0, 1.38, -0.5);
    mesh.scale.setScalar(this.screen === 'armory' ? 1.36 : 1.25);
    this.showcaseGroup.add(mesh);
    this.showcasePenMesh = mesh;
    soundEngine.playHover();
    this.emitHUD();
  }

  public goToMenu(): void {
    this.clearMatch();
    this.screen = 'menu';
    this.orbitYaw = 0;
    this.orbitPitchOffset = 0;
    this.zoomFactor = 1.0;
    this.startAttractDemo();
    this.emitHUD();
  }

  public openArmory(): void {
    this.clearMatch();
    this.screen = 'armory';
    this.zoomFactor = 1.0;
    this.rebuildArenaVisual(ARENA_MAP.classic_bench);
    this.showcaseYaw = -0.32;
    this.showcaseRoll = 0.28;
    this.setShowcasePen(this.config.p1PenId, 'p1');
    soundEngine.unlock();
    soundEngine.playClick();
    this.emitHUD();
  }

  public quickPlay(): void {
    soundEngine.unlock();
    soundEngine.playClick();
    const rivals: PenBarrelStyle[] = ['paker_vector', 'flare_writomax', 'sello_gripper', 'rayanolds_045', 'link_ocean'];
    const pick = rivals.find((r) => r !== this.config.p1PenId) ?? 'paker_vector';
    this.startMatch({
      mode: 'single',
      arenaId: 'classic_bench',
      aiPenId: pick,
    });
  }

  public openSetup(mode: GameMode): void {
    this.clearMatch();
    this.screen = 'setup';
    this.zoomFactor = 1.0;
    this.config.mode = mode;
    this.rebuildArenaVisual(ARENA_MAP[this.config.arenaId]);
    this.showcaseYaw = -0.35;
    this.setShowcasePen(this.config.p1PenId, 'p1');
    soundEngine.unlock();
    soundEngine.playClick();
    this.emitHUD();
  }

  public getConfig(): MatchConfig {
    return { ...this.config };
  }

  public updateConfig(patch: Partial<MatchConfig>): void {
    const prevArena = this.config.arenaId;
    this.config = { ...this.config, ...patch };
    if (patch.arenaId && patch.arenaId !== prevArena && this.screen === 'setup') {
      this.rebuildArenaVisual(ARENA_MAP[patch.arenaId]);
    }
    if (patch.surfaceId && patch.surfaceId !== this.builtSurfaceId) {
      this.rebuildArenaVisual(this.currentArena);
    }
    if (this.screen === 'setup' && (patch.tableScale || patch.playerCount || patch.humanCount)) {
      if (this.config.mode === 'party') {
        this.config.playerCount = Math.max(2, Math.min(8, this.config.playerCount));
        this.config.humanCount = Math.max(1, Math.min(this.config.playerCount, this.config.humanCount));
      }
      // keep the displayed desk size in sync with the chosen party size
      this.rebuildArenaVisual(this.currentArena);
    }
    this.emitHUD();
  }

  public startMatch(override?: Partial<MatchConfig>): void {
    soundEngine.unlock();
    if (override) {
      this.config = { ...this.config, ...override };
    }

    this.clearShowcase();
    this.screen = 'playing';
    if (this.config.mode === 'party') {
      this.config.playerCount = Math.max(2, Math.min(8, this.config.playerCount));
      this.config.humanCount = Math.max(1, Math.min(this.config.playerCount, this.config.humanCount));
    }
    this.roundNumber = 1;
    this.scoreA = 0;
    this.scoreB = 0;
    this.winnerTeam = null;
    this.winnerText = '';
    this.partyScores = {};
    this.orbitYaw = 0;
    this.orbitPitchOffset = 0;
    this.zoomFactor = 1.0;
    this.hopEnabled = false;

    this.rebuildArenaVisual(ARENA_MAP[this.config.arenaId]);
    this.setupRound();
    this.emitHUD();
  }

  private isHumanController(c: FighterSlot['controller']): boolean {
    return c !== 'ai' && c !== 'net';
  }

  private clearMatch(): void {
    this.primaryAimVis.group.visible = false;
    this.secondaryAimVis.group.visible = false;
    this.hoverRing.visible = false;
    this.dragMode = 'none';
    this.kbP1.active = false;
    this.kbP1.charging = false;
    this.kbP2.active = false;
    this.kbP2.charging = false;
    soundEngine.updateSlide(0);
    if (this.builtArena) {
      (this.builtArena.edgeGlows.north.material as THREE.MeshBasicMaterial).opacity = 0;
      (this.builtArena.edgeGlows.south.material as THREE.MeshBasicMaterial).opacity = 0;
      (this.builtArena.edgeGlows.west.material as THREE.MeshBasicMaterial).opacity = 0;
      (this.builtArena.edgeGlows.east.material as THREE.MeshBasicMaterial).opacity = 0;
    }

    while (this.matchGroup.children.length > 0) {
      this.matchGroup.remove(this.matchGroup.children[0]);
    }
    // The marker rings and CoM dots are per-instance (the pen meshes themselves
    // are shared prototypes and must never be disposed), so free their GPU
    // resources here — otherwise every round leaks a handful of buffers and the
    // game gets steadily heavier the longer you play.
    for (const vp of this.visualPens.values()) {
      vp.ringMesh.geometry.dispose();
      (vp.ringMesh.material as THREE.Material).dispose();
      vp.comDot.geometry.dispose();
      (vp.comDot.material as THREE.Material).dispose();
    }
    this.visualPens.clear();
    if (this.physics) {
      this.physics.dispose();
      this.physics = null;
    }
  }

  private createVisualPen(slot: FighterSlot): VisualPen {
    const spec = PEN_MAP[slot.penId];
    const mesh = buildPenMesh(spec);
    this.matchGroup.add(mesh);

    // Subtle desk-level oval/ring marker showing owner team & pulsing on active turn
    const ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.14, 36),
      new THREE.MeshBasicMaterial({
        color: slot.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      })
    );
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.024;
    this.matchGroup.add(ringMesh);

    // Tiny golden Center-of-Mass marker dot under active pen (helps players judge spin vs straight!)
    const comDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.14, 16),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    comDot.rotation.x = -Math.PI / 2;
    comDot.position.y = 0.03;
    this.matchGroup.add(comDot);

    const vp: VisualPen = {
      id: slot.id,
      mesh,
      ringMesh,
      comDot,
    };
    this.visualPens.set(slot.id, vp);
    return vp;
  }

  private setupRound(): void {
    this.clearMatch();
    this.timeScale = 1;
    this.slowMoTimer = 0;
    this.hitStopTimer = 0;
    this.turnCount = 1;
    this.roundKOCount = 0;
    this.koFlashPos = null;
    this.winnerTeam = null;
    this.winnerText = '';

    const arena = this.currentArena;
    // LAN clients never simulate: they mirror host snapshots. A local physics
    // world would double-fire KO sounds/particles and waste CPU on a ghost sim.
    const isNetClient = this.netPlan !== null && this.netRole === 'client';
    if (!isNetClient) {
      this.physics = new PenPhysicsWorld(arena, this.floorY, this.surface, {
        onCollision: (ev) =>
          this.handlePhysicsCollision(ev.kind, ev.x, ev.y, ev.z, ev.speed, ev.acousticA, ev.acousticB, ev.momentum),
        onKO: (penId) => this.handlePenKO(penId),
        onTeeterStart: (penId) => this.handleTeeterStart(penId),
        onGripSave: (penId) => this.handleGripSave(penId),
      });
    }

    const isParty = this.config.mode === 'party';

    // ---------------------------------------------------------------
    // PARTY MODE — 2 to 8 pens, any mix of local humans and AI
    // ---------------------------------------------------------------
    if (isParty) {
      const total = Math.max(2, Math.min(8, this.config.playerCount));
      const humans = Math.max(1, Math.min(total, this.config.humanCount));
      const teamFormat = this.config.partyFormat;
      const penLine = this.config.partyPens.length
        ? this.config.partyPens
        : PARTY_PEN_ORDER;

      this.fighters = Array.from({ length: total }, (_, i) => {
        const isHuman = i < humans;
        const team: FighterSlot['team'] =
          teamFormat === 'teams'
            ? i % 2 === 0
              ? 'teamA'
              : 'teamB'
            : ((`solo${i + 1}`) as FighterSlot['team']);
        // LAN party: every pen belongs to a device. Pens this device owns keep a
        // real `pN` controller; the rest are remote ('net') and are neither
        // locally draggable nor AI — they arrive via host snapshots.
        const netOwner = this.netPlan?.owners[`p${i + 1}`] ?? null;
        const mine = netOwner === null || netOwner === this.netLocalId;
        const controller: FighterSlot['controller'] = netOwner
          ? mine
            ? (`p${i + 1}` as FighterSlot['controller'])
            : 'net'
          : isHuman
            ? (`p${i + 1}` as FighterSlot['controller'])
            : 'ai';
        const remote = netOwner !== null && !mine;
        return {
          id: `p${i + 1}`,
          label: remote ? `Player ${i + 1} (LAN)` : `Player ${i + 1}`,
          shortLabel: `P${i + 1}`,
          team,
          controller,
          penId: penLine[i % penLine.length],
          color: PARTY_COLORS[i % PARTY_COLORS.length],
          alive: true,
          teetering: false,
          lockedShot: null,
        };
      });

      const spawns = computePartySpawns(arena, total);
      this.fighters.forEach((f, i) => {
        const sp = spawns[i];
        if (this.physics) {
          this.physics.addPen(f.id, PEN_MAP[f.penId], sp.x, sp.z, sp.yaw, 0.32);
        }
        const vp = this.createVisualPen(f);
        if (!this.physics) {
          // LAN client: pre-place meshes from the same deterministic spawn table
          // (computePartySpawns) so round start matches the host's layout; the
          // first snapshot corrects any residual offset.
          vp.mesh.position.set(sp.x, 0.32, sp.z);
          vp.mesh.rotation.y = sp.yaw;
        }
      });

      // Interleave human and AI turns so nobody waits through a long AI block
      const humanIds = this.fighters.filter((f) => f.controller !== 'ai').map((f) => f.id);
      const aiIds = this.fighters.filter((f) => f.controller === 'ai').map((f) => f.id);
      const order: string[] = [];
      while (humanIds.length || aiIds.length) {
        if (humanIds.length) order.push(humanIds.shift()!);
        if (aiIds.length) order.push(aiIds.shift()!);
      }
      this.turnOrder = order;
    } else {
      const isVsHuman = this.config.mode === 'same_screen_vs';
      const oppPenId = isVsHuman ? this.config.p2PenId : this.config.aiPenId;
      this.fighters = [
        {
          id: 'p1',
          label: 'Player 1',
          shortLabel: 'P1',
          team: 'teamA',
          controller: 'p1',
          penId: this.config.p1PenId,
          color: '#1646d8',
          alive: true,
          teetering: false,
          lockedShot: null,
        },
        {
          id: 'p2',
          label: isVsHuman ? 'Player 2' : 'Rival AI',
          shortLabel: isVsHuman ? 'P2' : 'AI',
          team: 'teamB',
          controller: isVsHuman ? 'p2' : 'ai',
          penId: oppPenId,
          color: '#e63218',
          alive: true,
          teetering: false,
          lockedShot: null,
        },
      ];

      if (this.physics) {
        this.physics.addPen('p1', PEN_MAP[this.config.p1PenId], -6.6, 0.6, 1.48, 0.32);
        this.physics.addPen('p2', PEN_MAP[oppPenId], 6.6, -0.6, -1.66, 0.32);
      }
      this.createVisualPen(this.fighters[0]);
      this.createVisualPen(this.fighters[1]);
      // Alternate who goes first each round for fairness
      this.turnOrder = this.roundNumber % 2 === 1 ? ['p1', 'p2'] : ['p2', 'p1'];
    }

    // Settle physics for a few ticks so pens sit crisply flush on the desk
    if (this.physics) {
      for (let i = 0; i < 6; i++) {
        this.physics.step(1 / 120);
      }
      this.syncVisualsFromPhysics();
    }

    this.turnIndex = 0;
    this.activeFighterId = this.turnOrder[0];
    const first = this.fighters.find((f) => f.id === this.activeFighterId);
    this.turnPhase = first?.controller === 'ai' ? 'ai_thinking' : 'aiming';
    if (this.turnPhase === 'ai_thinking') this.aiTimer = 0.85;

    // LAN: clients hold in 'awaiting_net' until the host's snapshot stream
    // starts (the host begins broadcasting as soon as its own round is built).
    if (this.netPlan && this.netRole === 'client') {
      this.netSnapshot = null;
      this.turnPhase = 'awaiting_net';
    }

    this.resetKeyboardDefaultAngles();

    const bannerTitle = isParty
      ? `PARTY // ${this.fighters.length} PENS`
      : `ROUND ${this.roundNumber}`;
    const bannerSub = isParty
      ? `${this.fighters.filter((f) => f.controller !== 'ai').length} HUMAN · ${
          this.fighters.filter((f) => f.controller === 'ai').length
        } AI · ${this.config.partyFormat === 'teams' ? 'TEAMS' : 'FREE-FOR-ALL'}`
      : this.turnPhase === 'ai_thinking'
        ? 'AI GOES FIRST'
        : this.activeFighterId === 'p2'
          ? 'PLAYER 2 FIRST'
          : 'FIGHT!';
    this.showBanner(bannerTitle, bannerSub, isParty ? 'ink' : 'gold', 1350);

    this.emitHUD();
  }

  private resetKeyboardDefaultAngles(): void {
    this.kbP1.active = false;
    this.kbP1.charging = false;
    this.kbP1.strikeFrac = 0;
    this.kbP2.active = false;
    this.kbP2.charging = false;
    this.kbP2.strikeFrac = 0;

    // Point keyboard default angles nicely toward the nearest opponent pen!
    const orientTowardEnemy = (id: string, kb: KeyboardAimState) => {
      const f = this.fighters.find((x) => x.id === id);
      const vp = this.visualPens.get(id);
      if (!f || !vp) return;
      const enemy = this.fighters.find((x) => x.team !== f.team && x.alive);
      if (!enemy) return;
      const evp = this.visualPens.get(enemy.id);
      if (!evp) return;
      kb.angle = Math.atan2(
        evp.mesh.position.z - vp.mesh.position.z,
        evp.mesh.position.x - vp.mesh.position.x
      );
    };
    orientTowardEnemy('p1', this.kbP1);
    orientTowardEnemy('p2', this.kbP2);
  }

  public nextRoundOrWave(): void {
    // LAN client: the host owns round progression — request it.
    if (this.netPlan && this.netRole === 'client') {
      this.sendNetMessage({ t: 'rematch' });
      return;
    }
    this.doNextRound();
  }

  private doNextRound(): void {
    soundEngine.playClick();
    if (this.turnPhase === 'match_end') {
      this.startMatch();
      return;
    }
    this.roundNumber++;
    this.setupRound();
  }

  /** Host: a client requested the next round / rematch. */
  public netApplyRematch(): void {
    if (this.netRole !== 'host') return;
    this.doNextRound();
  }

  public restartMatch(): void {
    if (this.netPlan && this.netRole === 'client') {
      this.sendNetMessage({ t: 'rematch' });
      return;
    }
    this.startMatch();
  }

  public returnToSetup(): void {
    if (this.netPlan && this.netRole === 'client') {
      this.netLeave();
    }
    this.openSetup(this.config.mode);
  }

  public toggleMute(): void {
    soundEngine.unlock();
    soundEngine.setMuted(!soundEngine.isMuted());
    this.emitHUD();
  }

  public toggleHop(): void {
    soundEngine.unlock();
    this.hopEnabled = !this.hopEnabled;
    this.kbP1.hop = this.hopEnabled;
    this.kbP2.hop = this.hopEnabled;
    soundEngine.playClick();
    this.emitHUD();
  }

  public cycleCameraPreset(): void {
    const order: CameraPreset[] = ['desk', 'top', 'low'];
    const idx = order.indexOf(this.cameraPreset);
    this.cameraPreset = order[(idx + 1) % order.length];
    this.orbitYaw = 0;
    this.orbitPitchOffset = 0;
    this.zoomFactor = 1.0;
    triggerHaptic(8);
    soundEngine.playClick();
    this.emitHUD();
  }

  public resetCamera(): void {
    this.orbitYaw = 0;
    this.orbitPitchOffset = 0;
    this.zoomFactor = 1.0;
    triggerHaptic(8);
    soundEngine.playClick();
  }

  public cancelAim(): void {
    if (this.dragMode !== 'aim') return;
    this.dragMode = 'none';
    this.activePointerId = null;
    this.dragAim.power = 0;
    triggerHaptic(6);
    this.emitHUD();
  }

  public sendEmote(text: string): void {
    const active = this.fighters.find((f) => f.id === this.activeFighterId);
    const sender = active && this.isHumanController(active.controller) ? active.shortLabel : 'P1';
    const color = active?.color ?? '#1646d8';
    this.pushEmote(sender, text, color);
  }

  private pushEmote(sender: string, text: string, color: string): void {
    const id = ++this.emoteId;
    this.emotes = [...this.emotes.slice(-3), { id, sender, text, color }];
    this.emitHUD();
    window.setTimeout(() => {
      this.emotes = this.emotes.filter((e) => e.id !== id);
      this.emitHUD();
    }, 1950);
  }

  private showBanner(
    text: string,
    subtext: string | undefined,
    tone: CalloutBanner['tone'],
    durationMs = 1200
  ): void {
    if (this.bannerTimeout !== null) {
      window.clearTimeout(this.bannerTimeout);
    }
    this.banner = { id: ++this.bannerId, text, subtext, tone };
    this.emitHUD();
    this.bannerTimeout = window.setTimeout(() => {
      this.banner = null;
      this.bannerTimeout = null;
      this.emitHUD();
    }, durationMs);
  }

  private handlePhysicsCollision(
    kind: 'pen' | 'desk' | 'eraser' | 'ruler',
    x: number,
    y: number,
    z: number,
    speed: number,
    acousticA?: PenAcousticType,
    acousticB?: PenAcousticType,
    momentum = speed * 1.1
  ): void {
    if (kind === 'pen') {
      soundEngine.playPenCollision(speed, acousticA, acousticB, momentum);
      this.lastImpactSpeed = Math.max(this.lastImpactSpeed, speed);
      this.spawnImpactFX(
        x,
        y,
        z,
        Math.max(speed, momentum * 0.55),
        acousticA === 'metal' || acousticB === 'metal'
      );

      // Weight-driven camera shake, haptics & hit-stop: heavy steel/tank collisions hit noticeably harder!
      if (momentum > 10 || speed > 7) {
        const shake = Math.max((momentum - 9) * 0.014, (speed - 6) * 0.018);
        this.shakeIntensity = Math.min(0.46, Math.max(this.shakeIntensity, shake));
        triggerHaptic(Math.min(38, Math.round(10 + momentum * 0.75)));
      }
      if (momentum > 24 || speed > 15) {
        this.hitStopTimer = Math.min(0.046, 0.018 + Math.max(0, momentum - 20) * 0.0014);
        if (!this.banner) {
          if (momentum >= 29) {
            this.showBanner('HEAVY BLOW', `MOMENTUM ${momentum.toFixed(0)} // ${Math.round(speed * 3.6)} KM/H`, 'ink', 760);
          } else if (speed >= 18) {
            this.showBanner('HIGH SPEED', `${Math.round(speed * 3.6)} KM/H IMPACT`, 'gold', 700);
          }
        }
      }
    } else if (kind === 'desk') {
      soundEngine.playDeskTap(speed, acousticA);
    } else {
      soundEngine.playObstacleHit(kind, speed);
      this.spawnImpactFX(x, y, z, speed * 0.8, kind === 'ruler');
      if (speed > 8) {
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);
      }
    }
  }

  private handleTeeterStart(_penId: string): void {
    if (this.turnPhase === 'simulating') {
      soundEngine.playEdgeTick();
    }
  }

  private handleGripSave(penId: string): void {
    if (this.turnPhase !== 'simulating') return;
    const f = this.fighters.find((x) => x.id === penId);
    if (!f || !f.alive) return;
    soundEngine.playGripSave();
    triggerHaptic([10, 22, 14]);
    if (!this.banner) {
      const spec = PEN_MAP[f.penId];
      this.showBanner('GRIP SAVE', `${f.shortLabel} // μ${computeEffectiveGripMu(spec).toFixed(2)} ${spec.gripMaterial}`, 'teal', 900);
    }
  }

  private handlePenKO(penId: string): void {
    const f = this.fighters.find((x) => x.id === penId);
    if (!f || !f.alive) return;
    f.alive = false;
    f.teetering = false;
    this.roundKOCount++;

    const vp = this.visualPens.get(penId);
    if (vp) {
      this.koFlashPos = vp.mesh.position.clone();
      this.spawnImpactFX(vp.mesh.position.x, 0.2, vp.mesh.position.z, 18, true);
    }

    soundEngine.playKO();
    triggerHaptic([26, 36, 52]);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.38);
    this.timeScale = 0.34;
    this.slowMoTimer = 0.58;

    const isEnemyOut = f.team !== 'teamA';
    if (isEnemyOut) {
      this.career = { ...this.career, kos: this.career.kos + 1 };
      saveCareerStats(this.career);
    }
    const label = `${f.shortLabel} // OUT`;
    const spec = PEN_MAP[f.penId];
    this.showBanner(
      this.roundKOCount >= 2 ? 'MULTI KO' : label,
      `${spec.name.toUpperCase()} · ${spec.gramsDisplay.toFixed(1)}G`,
      isEnemyOut ? 'blue' : 'red',
      1150
    );
    this.emitHUD();
  }

  private spawnImpactFX(x: number, y: number, z: number, speed: number, metallic: boolean): void {
    const intensity = Math.min(1.4, Math.max(0.4, speed / 12));

    // Crisp expanding shock ring (reuses shared geometry — zero per-hit GPU allocs)
    const ring = new THREE.Mesh(
      this.sharedRingGeo,
      new THREE.MeshBasicMaterial({
        color: metallic ? 0xfef08a : 0xfff7ed,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, Math.max(0.12, y), z);
    this.particleGroup.add(ring);
    this.particles.push({
      mesh: ring,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.24 + intensity * 0.08,
      isRing: true,
    });

    // Tiny warm spark/dust specks
    const count = Math.min(10, Math.floor(3 + intensity * 5));
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: metallic ? (i % 2 === 0 ? 0xfde047 : 0xffffff) : 0xffe4b5,
        transparent: true,
        opacity: 0.92,
      });
      const speck = new THREE.Mesh(this.sharedSpeckGeo, mat);
      speck.position.set(x, Math.max(0.22, y + 0.05), z);
      const ang = Math.random() * Math.PI * 2;
      const spd = (2.2 + Math.random() * 5.2) * intensity;
      this.particleGroup.add(speck);
      this.particles.push({
        mesh: speck,
        vx: Math.cos(ang) * spd,
        vy: 1.8 + Math.random() * 3.5 * intensity,
        vz: Math.sin(ang) * spd,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.2,
        isRing: false,
      });
    }
  }

  private submitFlick(cmd: FlickCommand): void {
    const fighter = this.fighters.find((f) => f.id === cmd.penId);
    if (!fighter || !fighter.alive || !this.physics) return;

    // LAN client: forward the flick to the authoritative host; the world only
    // changes when the host's snapshot stream echoes the result back.
    if (this.netPlan && this.netRole === 'client') {
      if (this.isLocalNetPen(cmd.penId)) {
        this.sendNetMessage({ t: 'flick', cmd });
      }
      this.emitHUD();
      return;
    }

    this.applyFlickSim(cmd);

    // LAN host: echo the flick so clients can play the sound/juice locally.
    if (this.netPlan && this.netRole === 'host') {
      this.sendNetMessage({ t: 'flick', cmd });
    }
    this.emitHUD();
  }

  /** Authoritative flick application (host & offline play only). */
  private applyFlickSim(cmd: FlickCommand): void {
    const fighter = this.fighters.find((f) => f.id === cmd.penId);
    if (!fighter || !fighter.alive || !this.physics) return;

    if (this.isHumanController(fighter.controller)) {
      this.hasFlickedOnce = true;
    }

    this.roundKOCount = 0;
    this.lastImpactSpeed = 0;
    this.physics.applyFlick(cmd);
    soundEngine.playFlick(cmd.power, cmd.hop);
    triggerHaptic(12);
    fighter.lockedShot = null;
    this.turnPhase = 'simulating';
    this.simTimer = 0;
    this.settleTimer = 0;
  }

  /** Host: apply a flick forwarded by a client (gated to its turn & pen). */
  public netApplyRemoteFlick(cmd: FlickCommand): void {
    if (this.netRole !== 'host' || !this.netPlan) return;
    const fighter = this.fighters.find((f) => f.id === cmd.penId);
    // Only pens a CLIENT owns (host-owned pens come through submitFlick), and
    // only while that pen is the active fighter waiting in 'aiming'.
    if (!fighter || this.isLocalNetPen(cmd.penId)) return;
    if (this.activeFighterId !== cmd.penId || this.turnPhase !== 'aiming') return;
    this.applyFlickSim(cmd);
    this.sendNetMessage({ t: 'flick', cmd });
    this.emitHUD();
  }

  /** Client: juice-only echo of a flick the host just applied (sound + haptic). */
  public netEchoFlick(cmd: FlickCommand): void {
    if (this.netRole !== 'client') return;
    soundEngine.playFlick(cmd.power, cmd.hop);
    triggerHaptic(12);
  }

  private isLocalNetPen(penId: string): boolean {
    return this.netPlan?.owners[penId] === this.netLocalId;
  }

  private sendNetMessage(msg: NetMessage): void {
    this.netOut?.(msg);
  }

  private advanceTurnAfterSettle(): void {
    if (!this.physics) return;
    // LAN: turn advancement is host-authoritative (settle-driven). Clients
    // receive the resulting turn state inside each snapshot.
    if (this.netPlan && this.netRole === 'client') return;

    // Sync alive & teetering states
    for (const f of this.fighters) {
      const e = this.physics.pens.get(f.id);
      if (e) {
        f.alive = e.alive;
        f.teetering = e.teetering;
      }
    }

    const aliveA = this.fighters.filter((f) => f.team === 'teamA' && f.alive);
    const aliveB = this.fighters.filter((f) => f.team === 'teamB' && f.alive);

    // Check round completion (Party FFA: last pen standing; Party teams & 1v1 modes: team wipe)
    const aliveAll = this.fighters.filter((f) => f.alive);
    const roundDone =
      this.config.mode === 'party'
        ? this.config.partyFormat === 'teams'
          ? aliveA.length === 0 || aliveB.length === 0
          : aliveAll.length <= 1
        : aliveA.length === 0 || aliveB.length === 0;
    if (roundDone) {
      this.finishRound(aliveA.length, aliveB.length);
      return;
    }

    this.turnCount++;

    // Advance to next alive fighter in turn order
    let nextId: string | null = null;
    for (let step = 1; step <= this.turnOrder.length; step++) {
      const idx = (this.turnIndex + step) % this.turnOrder.length;
      const candidateId = this.turnOrder[idx];
      const cand = this.fighters.find((f) => f.id === candidateId);
      if (cand && cand.alive) {
        this.turnIndex = idx;
        nextId = candidateId;
        break;
      }
    }
    this.activeFighterId = nextId;
    const active = this.fighters.find((f) => f.id === nextId);
    if (active?.controller === 'ai') {
      this.turnPhase = 'ai_thinking';
      this.aiTimer = 0.72;
    } else {
      this.turnPhase = 'aiming';
      this.resetKeyboardDefaultAngles();
    }

    // Check if any surviving pen is dangerously hanging off the edge for a dramatic nudge callout
    const teeter = this.fighters.find((f) => f.alive && f.teetering);
    if (teeter && !this.banner) {
      this.showBanner('ON THE EDGE!', `${teeter.shortLabel} is teetering!`, 'red', 900);
    }

    this.emitHUD();
  }

  private finishRound(aliveACount: number, aliveBCount: number): void {
    this.activeFighterId = null;
    this.timeScale = 1;
    soundEngine.updateSlide(0);

    const isParty = this.config.mode === 'party';

    // ---------------------------------------------------------------
    // PARTY MODE RESULTS (2–8 pens)
    // ---------------------------------------------------------------
    if (isParty) {
      if (this.config.partyFormat === 'teams') {
        const a = this.fighters.filter((f) => f.team === 'teamA' && f.alive).length;
        const b = this.fighters.filter((f) => f.team === 'teamB' && f.alive).length;
        if (a === 0 && b === 0) {
          this.winnerTeam = 'draw';
          this.turnPhase = 'round_end';
          this.winnerText = 'TOTAL WIPEOUT // DRAW';
        } else {
          const winningTeam: TeamId = a > 0 ? 'teamA' : 'teamB';
          this.winnerTeam = winningTeam;
          if (winningTeam === 'teamA') this.scoreA++;
          else this.scoreB++;
          const score = winningTeam === 'teamA' ? this.scoreA : this.scoreB;
          const label = winningTeam === 'teamA' ? 'BLUE TEAM' : 'RED TEAM';
          soundEngine.playVictoryBell();
          if (score >= this.config.roundsToWin) {
            this.turnPhase = 'match_end';
            this.winnerText = `${label} WINS`;
          } else {
            this.turnPhase = 'round_end';
            this.winnerText = `${label} TAKES ROUND`;
          }
        }
      } else {
        const alive = this.fighters.filter((f) => f.alive);
        if (alive.length === 0) {
          this.winnerTeam = 'draw';
          this.turnPhase = 'round_end';
          this.winnerText = 'LAST PENS DOWN // DRAW';
        } else {
          const winner = alive[alive.length - 1];
          this.winnerTeam = winner.team;
          this.partyScores[winner.id] = (this.partyScores[winner.id] ?? 0) + 1;
          const score = this.partyScores[winner.id];
          soundEngine.playVictoryBell();
          if (score >= this.config.roundsToWin) {
            this.turnPhase = 'match_end';
            this.winnerText = `${winner.shortLabel} WINS THE BENCH`;
            if (this.isHumanController(winner.controller)) {
              this.career = { ...this.career, wins: this.career.wins + 1 };
              saveCareerStats(this.career);
            }
          } else {
            this.turnPhase = 'round_end';
            this.winnerText = `${winner.shortLabel} TAKES ROUND ${score}`;
          }
        }
      }
      this.emitHUD();
      return;
    }

    let winner: TeamId | 'draw';
    if (aliveACount === 0 && aliveBCount === 0) {
      winner = 'draw';
    } else if (aliveBCount === 0) {
      winner = 'teamA';
    } else {
      winner = 'teamB';
    }
    this.winnerTeam = winner;

    if (winner === 'teamA') this.scoreA++;
    else if (winner === 'teamB') this.scoreB++;

    const isVsHuman = this.config.mode === 'same_screen_vs';

    if (this.scoreA >= this.config.roundsToWin) {
      this.turnPhase = 'match_end';
      this.winnerText = 'PLAYER 1 WINS';
      this.career = { ...this.career, wins: this.career.wins + 1 };
      saveCareerStats(this.career);
      soundEngine.playVictoryBell();
    } else if (this.scoreB >= this.config.roundsToWin) {
      this.turnPhase = 'match_end';
      this.winnerText = isVsHuman ? 'PLAYER 2 WINS' : 'RIVAL AI WINS';
      soundEngine.playVictoryBell();
    } else {
      this.turnPhase = 'round_end';
      this.winnerText =
        winner === 'draw'
          ? 'DOUBLE KO // DRAW'
          : winner === 'teamA'
            ? 'P1 TAKES ROUND'
            : isVsHuman
              ? 'P2 TAKES ROUND'
              : 'AI TAKES ROUND';
    }

    this.emitHUD();
  }

  // ---------------------------------------------------------------------------
  // Pointer & Dual Keyboard Input Handling
  // ---------------------------------------------------------------------------
  private getControllableFighters(): FighterSlot[] {
    if (this.screen !== 'playing' || this.turnPhase !== 'aiming') return [];
    const list: FighterSlot[] = [];
    if (this.activeFighterId) {
      const f = this.fighters.find((x) => x.id === this.activeFighterId);
      if (f && f.alive && !f.lockedShot && this.isHumanController(f.controller)) {
        list.push(f);
      }
    }
    return list;
  }

  private screenToDeskPoint(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const out = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.deskPlane, out);
  }

  private findClosestControllablePenPoint(worldPt: THREE.Vector3, maxRadius = 2.85): {
    fighter: FighterSlot;
    strikeFrac: number;
    pointX: number;
    pointZ: number;
    dist: number;
  } | null {
    const controllable = this.getControllableFighters();
    let best: { fighter: FighterSlot; strikeFrac: number; pointX: number; pointZ: number; dist: number } | null = null;

    for (const f of controllable) {
      const vp = this.visualPens.get(f.id);
      if (!vp) continue;
      const spec = PEN_MAP[f.penId];
      const pos = vp.mesh.position;
      this.tmpAxis.set(1, 0, 0).applyQuaternion(vp.mesh.quaternion);
      const axLen = Math.hypot(this.tmpAxis.x, this.tmpAxis.z) || 1;
      const ax = this.tmpAxis.x / axLen;
      const az = this.tmpAxis.z / axLen;

      // Project worldPt onto pen barrel axis (relative to CoM)
      const dx = worldPt.x - pos.x;
      const dz = worldPt.z - pos.z;
      const proj = dx * ax + dz * az;
      const rawFrac = proj / spec.length + spec.comOffsetFrac;
      const clampedFrac = Math.max(-0.43, Math.min(0.43, rawFrac));
      const localOffset = (clampedFrac - spec.comOffsetFrac) * spec.length;
      const px = pos.x + ax * localOffset;
      const pz = pos.z + az * localOffset;
      const dist = Math.hypot(worldPt.x - px, worldPt.z - pz);

      if (dist <= maxRadius && (!best || dist < best.dist)) {
        best = { fighter: f, strikeFrac: clampedFrac, pointX: px, pointZ: pz, dist };
      }
    }
    return best;
  }

  private getPinchMetrics(): { dist: number; midX: number; midY: number } | null {
    if (this.activePointers.size < 2) return null;
    const pts = Array.from(this.activePointers.values());
    const a = pts[0];
    const b = pts[1];
    return {
      dist: Math.max(10, Math.hypot(b.x - a.x, b.y - a.y)),
      midX: (a.x + b.x) * 0.5,
      midY: (a.y + b.y) * 0.5,
    };
  }

  private onPointerDown = (e: PointerEvent): void => {
    soundEngine.unlock();
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

    // Multi-touch handling: 2nd finger cancels active aim (prevents accidental flicks!) or starts pinch-zoom/orbit
    if (this.activePointers.size === 2) {
      if (this.dragMode === 'aim') {
        this.cancelAim();
      }
      const m = this.getPinchMetrics();
      if (m) {
        this.dragMode = 'pinch';
        this.activePointerId = null;
        this.lastPinchDist = m.dist;
        this.lastPinchMidX = m.midX;
        this.lastPinchMidY = m.midY;
      }
      return;
    }

    if (this.activePointers.size > 2 || this.activePointerId !== null) return;

    this.activePointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.downPointerX = e.clientX;
    this.downPointerY = e.clientY;

    if (this.screen === 'setup' || this.screen === 'armory') {
      this.dragMode = 'showcase';
      return;
    }
    if (this.screen === 'menu') {
      this.dragMode = 'orbit';
      return;
    }

    // Right click cancels active drag or orbits
    if (e.button === 2 || e.button === 1) {
      this.dragMode = 'orbit';
      return;
    }

    const isTouch = e.pointerType === 'touch';
    const pt = this.screenToDeskPoint(e.clientX, e.clientY);
    if (pt) {
      // Generous thumb grab radius on touchscreens so players can aim cleanly without obstructing the pen
      const grabRadius = isTouch ? 4.0 : 2.85;
      const hit = this.findClosestControllablePenPoint(pt, grabRadius);
      if (hit) {
        this.dragMode = 'aim';
        this.dragAim = {
          fighterId: hit.fighter.id,
          strikeFrac: hit.strikeFrac,
          strikeWorldX: hit.pointX,
          strikeWorldZ: hit.pointZ,
          anchorWorldX: pt.x,
          anchorWorldZ: pt.z,
          currWorldX: hit.pointX,
          currWorldZ: hit.pointZ,
          dirX: 1,
          dirZ: 0,
          power: 0,
          isTouch,
        };
        if (hit.fighter.controller === 'p1') this.kbP1.active = false;
        if (hit.fighter.controller === 'p2') this.kbP2.active = false;
        if (isTouch) triggerHaptic(8);
        this.emitHUD();
        return;
      }
    }

    // Dragging on open desk/background smoothly orbits the camera
    this.dragMode = 'orbit';
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    }

    if (this.dragMode === 'pinch') {
      const m = this.getPinchMetrics();
      if (!m) return;
      const ratio = this.lastPinchDist / m.dist;
      this.zoomFactor = Math.max(0.55, Math.min(1.45, this.zoomFactor * ratio));
      const dxMid = m.midX - this.lastPinchMidX;
      const dyMid = m.midY - this.lastPinchMidY;
      this.orbitYaw -= dxMid * 0.005;
      this.orbitPitchOffset = Math.max(-0.32, Math.min(0.45, this.orbitPitchOffset + dyMid * 0.004));
      this.lastPinchDist = m.dist;
      this.lastPinchMidX = m.midX;
      this.lastPinchMidY = m.midY;
      return;
    }

    if (this.dragMode === 'none') {
      if (e.pointerType !== 'touch' && this.screen === 'playing' && this.turnPhase === 'aiming') {
        const pt = this.screenToDeskPoint(e.clientX, e.clientY);
        const hit = pt ? this.findClosestControllablePenPoint(pt, 2.85) : null;
        if (hit) {
          this.hoverInfo = {
            fighterId: hit.fighter.id,
            x: hit.pointX,
            y: 0.42,
            z: hit.pointZ,
          };
          this.renderer.domElement.style.cursor = 'grab';
        } else {
          this.hoverInfo = null;
          this.renderer.domElement.style.cursor = 'default';
        }
      } else if (this.screen === 'setup' || this.screen === 'armory') {
        this.hoverInfo = null;
        this.renderer.domElement.style.cursor = 'grab';
      } else {
        this.hoverInfo = null;
        this.renderer.domElement.style.cursor = 'default';
      }
      return;
    }

    if (e.pointerId !== this.activePointerId) return;

    const dxPx = e.clientX - this.lastPointerX;
    const dyPx = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.dragMode === 'showcase') {
      this.showcaseYaw += dxPx * 0.012;
      this.showcaseRoll = Math.max(-1.2, Math.min(1.8, this.showcaseRoll + dyPx * 0.01));
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }

    if (this.dragMode === 'orbit') {
      const sens = e.pointerType === 'touch' ? 0.0068 : 0.0055;
      this.orbitYaw -= dxPx * sens;
      this.orbitPitchOffset = Math.max(-0.32, Math.min(0.45, this.orbitPitchOffset + dyPx * 0.0045));
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }

    if (this.dragMode === 'aim') {
      this.renderer.domElement.style.cursor = 'grabbing';
      const pt = this.screenToDeskPoint(e.clientX, e.clientY);
      if (!pt) return;

      // Anchor-based slingshot: zero jump on touch-down even when finger lands beside the pen!
      const pullX = this.dragAim.anchorWorldX - pt.x;
      const pullZ = this.dragAim.anchorWorldZ - pt.z;
      const dist = Math.hypot(pullX, pullZ);
      const maxPull = this.dragAim.isTouch ? 4.9 : 6.2;

      // Visual elastic anchor drawn cleanly from strike point
      this.dragAim.currWorldX = this.dragAim.strikeWorldX - pullX;
      this.dragAim.currWorldZ = this.dragAim.strikeWorldZ - pullZ;

      if (dist > 0.05) {
        this.dragAim.dirX = pullX / dist;
        this.dragAim.dirZ = pullZ / dist;
      }
      this.dragAim.power = Math.min(1, dist / maxPull);
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);

    if (this.dragMode === 'pinch') {
      if (this.activePointers.size === 0) {
        this.dragMode = 'none';
      }
      return;
    }

    if (e.pointerId !== this.activePointerId) return;
    this.activePointerId = null;

    // Double-tap on open desk resets camera view cleanly on touch & mouse
    if (this.dragMode === 'orbit' && this.screen === 'playing') {
      const moved = Math.hypot(e.clientX - this.downPointerX, e.clientY - this.downPointerY);
      if (moved < 14) {
        const now = performance.now();
        if (
          now - this.lastTapMs < 320 &&
          Math.hypot(e.clientX - this.lastTapX, e.clientY - this.lastTapY) < 36
        ) {
          this.resetCamera();
          this.lastTapMs = 0;
        } else {
          this.lastTapMs = now;
          this.lastTapX = e.clientX;
          this.lastTapY = e.clientY;
        }
      }
    }

    if (this.dragMode === 'aim') {
      const pwr = this.dragAim.power;
      const fid = this.dragAim.fighterId;
      const cmd: FlickCommand = {
        penId: fid,
        strikeFrac: this.dragAim.strikeFrac,
        dirX: this.dragAim.dirX,
        dirZ: this.dragAim.dirZ,
        power: pwr,
        hop: this.hopEnabled || e.shiftKey,
      };
      this.dragMode = 'none';
      this.dragAim.power = 0;
      if (pwr >= 0.08 && e.type !== 'pointercancel') {
        this.submitFlick(cmd);
      } else {
        this.emitHUD();
      }
    } else {
      this.dragMode = 'none';
    }
    this.renderer.domElement.style.cursor = 'default';
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.zoomFactor = Math.max(0.55, Math.min(1.45, this.zoomFactor + e.deltaY * 0.00065));
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
    if (this.dragMode === 'aim') {
      this.dragMode = 'none';
      this.activePointerId = null;
      this.dragAim.power = 0;
      this.emitHUD();
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    // Ignore typing in input/textarea fields (e.g. Local Co-op room code input)
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    soundEngine.unlock();
    const code = e.code;

    if (code === 'Escape' && this.dragMode === 'aim') {
      this.dragMode = 'none';
      this.activePointerId = null;
      this.dragAim.power = 0;
      this.emitHUD();
      return;
    }
    if (code === 'KeyC' && this.screen === 'playing') {
      this.cycleCameraPreset();
      return;
    }
    if (code === 'KeyR' && this.screen === 'playing') {
      this.orbitYaw = 0;
      this.orbitPitchOffset = 0;
      this.zoomFactor = 1.0;
      return;
    }
    if ((code === 'KeyH' || code === 'KeyF') && this.screen === 'playing') {
      this.toggleHop();
      return;
    }

    this.keys.add(code);

    const controllable = this.getControllableFighters();
    const p1 = controllable.find((f) => f.controller === 'p1');
    const p2 = controllable.find((f) => f.controller === 'p2');

    if (p1 && ['KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyQ', 'KeyE', 'Space'].includes(code)) {
      e.preventDefault();
      this.kbP1.active = true;
      if (code === 'Space' && !this.kbP1.charging) {
        this.kbP1.charging = true;
        this.kbP1.power = 0.14;
        this.kbP1.chargeDir = 1;
      }
    }

    // P2 keyboard uses Arrow keys + Enter
    if (p2 && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter'].includes(code)) {
      e.preventDefault();
      this.kbP2.active = true;
      if (code === 'Enter' && !this.kbP2.charging) {
        this.kbP2.charging = true;
        this.kbP2.power = 0.14;
        this.kbP2.chargeDir = 1;
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    this.keys.delete(code);

    const controllable = this.getControllableFighters();
    const p1 = controllable.find((f) => f.controller === 'p1');
    const p2 = controllable.find((f) => f.controller === 'p2');

    if (code === 'Space' && this.kbP1.charging) {
      this.kbP1.charging = false;
      if (p1) {
        this.submitFlick({
          penId: p1.id,
          strikeFrac: this.kbP1.strikeFrac,
          dirX: Math.cos(this.kbP1.angle),
          dirZ: Math.sin(this.kbP1.angle),
          power: Math.max(0.12, this.kbP1.power),
          hop: this.hopEnabled || e.shiftKey,
        });
      }
    }

    if (code === 'Enter' && this.kbP2.charging) {
      this.kbP2.charging = false;
      if (p2) {
        this.submitFlick({
          penId: p2.id,
          strikeFrac: this.kbP2.strikeFrac,
          dirX: Math.cos(this.kbP2.angle),
          dirZ: Math.sin(this.kbP2.angle),
          power: Math.max(0.12, this.kbP2.power),
          hop: this.hopEnabled || e.shiftKey,
        });
      }
    }
  };

  private onTouchUnlock = (): void => {
    soundEngine.unlock();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      soundEngine.updateSlide(0);
      this.activePointers.clear();
      if (this.dragMode === 'aim') this.cancelAim();
      this.dragMode = 'none';
      this.activePointerId = null;
    } else {
      this.lastFrameMs = performance.now();
    }
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('touchstart', this.onTouchUnlock, { passive: true });
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // Slightly wider vertical FOV on tall portrait phones keeps desk perspective natural & generous
    this.camera.fov = aspect < 0.85 ? 48 : 40;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  // ---------------------------------------------------------------------------
  // Adaptive quality
  // ---------------------------------------------------------------------------
  /**
   * Hold a smooth frame rate by scaling render resolution instead of letting the
   * frame rate collapse. Frame time is smoothed with an EMA and compared against
   * a dead band: below ~48 fps we shed pixels, and we only earn them back after
   * several seconds of *sustained* headroom.
   *
   * Two details matter. The dead band (48–57 fps) is what stops a machine sitting
   * on the edge from oscillating between two quality levels. And recovery must be
   * sustained rather than instantaneous: a 60 Hz display vsyncs at 16.7 ms, so a
   * one-sample "am I fast enough" test would read as headroom forever, climb,
   * lose 60 fps, drop, and loop.
   */
  private adaptQuality(nowMs: number, frameDeltaSec: number): void {
    // Warm-up: shader compiles and texture uploads are one-off spikes, not a
    // sustained load, and must never trigger a downgrade.
    if (this.qualityStartedMs > 0 && nowMs - this.qualityStartedMs < 1500) return;
    // Tab switches, GC pauses and breakpoint stalls are discontinuities, not a
    // quality signal — measuring them would downgrade a perfectly fast machine.
    if (frameDeltaSec <= 0 || frameDeltaSec > 0.3) return;

    this.frameEmaMs += (frameDeltaSec * 1000 - this.frameEmaMs) * 0.05;
    if (nowMs - this.lastQualityEvalMs < 500) return;
    this.lastQualityEvalMs = nowMs;

    const floor = Math.min(this.pixelRatioBase, 0.8);

    if (this.frameEmaMs > 21 && this.pixelRatioCurrent > floor) {
      // Sustained sub-48 fps: drop quickly, and harder the worse the shortfall.
      this.headroomSinceMs = 0;
      const step = this.frameEmaMs > 34 ? 0.6 : 0.3;
      this.applyPixelRatio(Math.max(floor, this.pixelRatioCurrent - step));
      return;
    }

    if (this.pixelRatioCurrent >= this.pixelRatioBase) {
      this.headroomSinceMs = 0;
      return;
    }

    if (this.frameEmaMs < 17.5) {
      if (this.headroomSinceMs === 0) {
        this.headroomSinceMs = nowMs;
      } else if (nowMs - this.headroomSinceMs >= 6000) {
        // Credible, repeated headroom: creep back toward the device cap.
        this.applyPixelRatio(Math.min(this.pixelRatioBase, this.pixelRatioCurrent + 0.1));
        this.headroomSinceMs = nowMs;
      }
    } else {
      this.headroomSinceMs = 0;
    }
  }

  private applyPixelRatio(value: number): void {
    const rounded = Math.round(value * 100) / 100;
    if (rounded === this.pixelRatioCurrent) return;
    this.pixelRatioCurrent = rounded;
    // setPixelRatio re-applies the current CSS size internally, so the canvas
    // keeps its layout and only the backing store changes.
    this.renderer.setPixelRatio(rounded);
  }

  // ---------------------------------------------------------------------------
  // Frame Update Loop
  // ---------------------------------------------------------------------------
  private loop = (nowMs: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    // Keep the unclamped delta around: quality adaptation needs to see real frame
    // times, while simulation wants a clamped one.
    const frameDeltaSec = (nowMs - this.lastFrameMs) / 1000;
    const rawDt = Math.min(0.05, Math.max(0.001, frameDeltaSec));
    this.lastFrameMs = nowMs;
    this.elapsedSec += rawDt;
    this.adaptQuality(nowMs, frameDeltaSec);

    // Gentle chalk-dust mote drift in golden sunbeams
    this.dustPoints.position.y = Math.sin(this.elapsedSec * 0.35) * 0.45;
    this.dustPoints.rotation.y = this.elapsedSec * 0.015;

    if (this.screen === 'menu') {
      this.stepAttractDemo(rawDt);
    }

    if ((this.screen === 'setup' || this.screen === 'armory') && this.showcasePenMesh) {
      if (this.dragMode !== 'showcase') {
        this.showcaseYaw += rawDt * 0.28;
      }
      this.showcasePenMesh.rotation.order = 'YXZ';
      this.showcasePenMesh.rotation.y = this.showcaseYaw;
      this.showcasePenMesh.rotation.x = this.showcaseRoll + Math.sin(this.elapsedSec * 1.1) * 0.16;
      this.showcasePenMesh.position.y = 1.45 + Math.sin(this.elapsedSec * 1.6) * 0.1;
    }

    if (this.screen === 'playing') {
      this.updateKeyboardAim(rawDt);

      // Hit-stop micro-freeze for crunchy powerhouse pen clashes
      if (this.hitStopTimer > 0) {
        this.hitStopTimer -= rawDt;
      } else {
        if (this.slowMoTimer > 0) {
          this.slowMoTimer -= rawDt;
          if (this.slowMoTimer <= 0) {
            this.timeScale = 1;
            this.koFlashPos = null;
          }
        }
        const simDt = rawDt * this.timeScale;

        if (this.physics) {
          const { maxDeskSpeed } = this.physics.step(simDt);
          this.syncVisualsFromPhysics();
          soundEngine.updateSlide(this.turnPhase === 'simulating' ? maxDeskSpeed : 0);

          // AI thinking timer
          if (this.turnPhase === 'ai_thinking') {
            this.aiTimer -= rawDt;
            if (this.aiTimer <= 0 && this.activeFighterId) {
              const aiFighter = this.fighters.find((f) => f.id === this.activeFighterId);
              if (aiFighter && aiFighter.alive) {
                const cmd = computeAIShot(
                  aiFighter,
                  this.fighters,
                  this.physics,
                  this.currentArena,
                  this.config.difficulty,
                  this.surface.friction
                );
                this.submitFlick(cmd);
              } else {
                this.advanceTurnAfterSettle();
              }
            }
          }

          // Simulation settle check
          if (this.turnPhase === 'simulating') {
            this.simTimer += rawDt;
            if (this.simTimer > 0.35 && this.physics.areAlivePensSettled()) {
              this.settleTimer += rawDt;
            } else {
              this.settleTimer = 0;
            }
            if (this.settleTimer >= 0.34 || this.simTimer >= 5.2) {
              this.advanceTurnAfterSettle();
            }
          }
        }
      }

      // LAN sync: the host streams snapshots at ~20 Hz; clients apply the
      // latest authoritative state to meshes & turn state every frame.
      if (this.netPlan) {
        if (this.netRole === 'host') {
          this.netBroadcastAccum += rawDt;
          if (this.netBroadcastAccum >= 0.05) {
            this.netBroadcastAccum = 0;
            this.pushNetSnapshot();
          }
        } else if (this.netRole === 'client') {
          this.applyNetSnapshot();
        }
      }

      this.updatePenMarkersAndEdgeGlows();
      this.updateAimVisuals();

      // Throttled HUD update while actively aiming (for smooth power % & spin indicator)
      this.hudThrottleTimer += rawDt;
      if (
        this.hudThrottleTimer >= 0.055 &&
        (this.dragMode === 'aim' || this.kbP1.active || this.kbP2.active)
      ) {
        this.hudThrottleTimer = 0;
        this.emitHUD();
      }
    }

    this.updateParticles(rawDt);
    this.updateCamera(rawDt);
    this.renderer.render(this.scene, this.camera);
  };

  private updateKeyboardAim(dt: number): void {
    const controllable = this.getControllableFighters();
    const p1 = controllable.find((f) => f.controller === 'p1');
    const p2 = controllable.find((f) => f.controller === 'p2');
    const fine = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 0.42 : 1.0;

    if (p1 && this.kbP1.active) {
      if (this.keys.has('KeyA')) this.kbP1.angle -= 1.85 * fine * dt;
      if (this.keys.has('KeyD')) this.kbP1.angle += 1.85 * fine * dt;
      if (this.keys.has('KeyW') || this.keys.has('KeyE')) {
        this.kbP1.strikeFrac = Math.min(0.43, this.kbP1.strikeFrac + 0.85 * fine * dt);
      }
      if (this.keys.has('KeyS') || this.keys.has('KeyQ')) {
        this.kbP1.strikeFrac = Math.max(-0.43, this.kbP1.strikeFrac - 0.85 * fine * dt);
      }
      if (this.kbP1.charging) {
        this.kbP1.power += this.kbP1.chargeDir * 0.92 * dt;
        if (this.kbP1.power >= 1) {
          this.kbP1.power = 1;
          this.kbP1.chargeDir = -1;
        } else if (this.kbP1.power <= 0.14) {
          this.kbP1.power = 0.14;
          this.kbP1.chargeDir = 1;
        }
      }
    }

    if (p2 && this.kbP2.active) {
      if (this.keys.has('ArrowLeft')) {
        this.kbP2.angle -= 1.85 * fine * dt;
      }
      if (this.keys.has('ArrowRight')) {
        this.kbP2.angle += 1.85 * fine * dt;
      }
      if (this.keys.has('ArrowUp')) {
        this.kbP2.strikeFrac = Math.min(0.43, this.kbP2.strikeFrac + 0.85 * fine * dt);
      }
      if (this.keys.has('ArrowDown')) {
        this.kbP2.strikeFrac = Math.max(-0.43, this.kbP2.strikeFrac - 0.85 * fine * dt);
      }
      if (this.kbP2.charging) {
        this.kbP2.power += this.kbP2.chargeDir * 0.92 * dt;
        if (this.kbP2.power >= 1) {
          this.kbP2.power = 1;
          this.kbP2.chargeDir = -1;
        } else if (this.kbP2.power <= 0.14) {
          this.kbP2.power = 0.14;
          this.kbP2.chargeDir = 1;
        }
      }
    }
  }

  private syncVisualsFromPhysics(): void {
    if (!this.physics) return;
    for (const f of this.fighters) {
      const entry = this.physics.pens.get(f.id);
      const vp = this.visualPens.get(f.id);
      if (!entry || !vp) continue;
      f.alive = entry.alive;
      f.teetering = entry.teetering;
      vp.mesh.position.set(entry.body.position.x, entry.body.position.y, entry.body.position.z);
      vp.mesh.quaternion.set(
        entry.body.quaternion.x,
        entry.body.quaternion.y,
        entry.body.quaternion.z,
        entry.body.quaternion.w
      );
    }
  }

  private updatePenMarkersAndEdgeGlows(): void {
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsedSec * 5.2);
    // Reuse a persistent Set — this runs every frame and previously allocated a
    // fresh Set plus a mapped array on each one.
    const controllableIds = this.scratchControllableIds;
    controllableIds.clear();
    for (const f of this.getControllableFighters()) controllableIds.add(f.id);

    let gNorth = false;
    let gSouth = false;
    let gWest = false;
    let gEast = false;
    const halfW = this.currentArena.width * 0.5;
    const halfD = this.currentArena.depth * 0.5;

    for (const f of this.fighters) {
      const vp = this.visualPens.get(f.id);
      if (!vp) continue;
      const p = vp.mesh.position;

      const onDesk = f.alive && p.y > -0.6;
      vp.ringMesh.visible = onDesk;
      vp.comDot.visible = onDesk;

      if (onDesk) {
        const isActive =
          controllableIds.has(f.id) ||
          this.activeFighterId === f.id;

        vp.ringMesh.position.set(p.x, 0.025, p.z);
        const s = isActive ? 1.18 + pulse * 0.16 : 0.86;
        vp.ringMesh.scale.set(s, s, 1);
        const rMat = vp.ringMesh.material as THREE.MeshBasicMaterial;
        rMat.opacity = isActive ? 0.62 + pulse * 0.25 : 0.24;

        vp.comDot.position.set(p.x, 0.032, p.z);
        (vp.comDot.material as THREE.MeshBasicMaterial).opacity = controllableIds.has(f.id) ? 0.85 : 0;

        // Edge teeter warning strips
        if (f.teetering) {
          if (p.z < -halfD + 3.2) gNorth = true;
          if (p.z > halfD - 3.2) gSouth = true;
          if (p.x < -halfW + 3.2) gWest = true;
          if (p.x > halfW - 3.2) gEast = true;
        }
      }
    }

    if (this.builtArena) {
      const warnAlpha = 0.24 + pulse * 0.28;
      (this.builtArena.edgeGlows.north.material as THREE.MeshBasicMaterial).opacity = gNorth ? warnAlpha : 0;
      (this.builtArena.edgeGlows.south.material as THREE.MeshBasicMaterial).opacity = gSouth ? warnAlpha : 0;
      (this.builtArena.edgeGlows.west.material as THREE.MeshBasicMaterial).opacity = gWest ? warnAlpha : 0;
      (this.builtArena.edgeGlows.east.material as THREE.MeshBasicMaterial).opacity = gEast ? warnAlpha : 0;
    }
  }

  private renderAimSet(
    vis: AimVisualSet,
    fighter: FighterSlot,
    strikeFrac: number,
    dirX: number,
    dirZ: number,
    power: number,
    hop: boolean,
    pullPoint?: { x: number; z: number },
    isLockedPreview = false
  ): void {
    const vp = this.visualPens.get(fighter.id);
    if (!vp || !fighter.alive) {
      vis.group.visible = false;
      return;
    }
    vis.group.visible = true;

    const spec = PEN_MAP[fighter.penId];
    const pos = vp.mesh.position;
    this.tmpAxis.set(1, 0, 0).applyQuaternion(vp.mesh.quaternion);
    const axLen = Math.hypot(this.tmpAxis.x, this.tmpAxis.z) || 1;
    const ax = this.tmpAxis.x / axLen;
    const az = this.tmpAxis.z / axLen;

    const localOff = (strikeFrac - spec.comOffsetFrac) * spec.length;
    const sx = pos.x + ax * localOff;
    const sz = pos.z + az * localOff;

    vis.strikeRing.position.set(sx, 0.42, sz);
    const ringScale = 0.9 + power * 0.35;
    vis.strikeRing.scale.set(ringScale, ringScale, 1);

    // Power-tinted color: cool team color -> gold -> fiery red at high power
    const col = new THREE.Color();
    if (isLockedPreview) {
      col.set(fighter.color);
    } else if (hop) {
      col.setHex(0x38bdf8).lerp(new THREE.Color(0xfacc15), power);
    } else if (power < 0.55) {
      col.set(fighter.color).lerp(new THREE.Color(0xf59e0b), power / 0.55);
    } else {
      col.setHex(0xf59e0b).lerp(new THREE.Color(0xef4444), (power - 0.55) / 0.45);
    }

    const shaftLen = Math.max(0.8, 0.7 + power * 5.6);
    const angle = Math.atan2(dirZ, dirX);

    const shaftMat = vis.arrowShaft.material as THREE.MeshBasicMaterial;
    shaftMat.color.copy(col);
    shaftMat.opacity = isLockedPreview ? 0.55 : 0.9;
    vis.arrowShaft.scale.set(shaftLen, 1 + power * 0.45, 1);
    vis.arrowShaft.position.set(sx + dirX * (shaftLen * 0.5), 0.14, sz + dirZ * (shaftLen * 0.5));
    vis.arrowShaft.rotation.set(-Math.PI / 2, 0, -angle);

    const headMat = vis.arrowHead.material as THREE.MeshBasicMaterial;
    headMat.color.copy(col);
    headMat.opacity = isLockedPreview ? 0.62 : 0.95;
    vis.arrowHead.position.set(sx + dirX * (shaftLen + 0.25), 0.16, sz + dirZ * (shaftLen + 0.25));
    vis.arrowHead.rotation.set(0, -angle + Math.PI / 2, 0);

    // Elastic pull-back line (mouse/touch slingshot)
    if (pullPoint) {
      vis.pullLine.visible = true;
      const attr = vis.pullLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      attr.setXYZ(0, sx, 0.25, sz);
      attr.setXYZ(1, pullPoint.x, 0.25, pullPoint.z);
      attr.needsUpdate = true;
      vis.pullLine.computeLineDistances();
    } else {
      vis.pullLine.visible = false;
    }

    // Exact forward-integrated 5-zone Stribeck trajectory & grip-pivot ghost pen orientation!
    const clampedPower = Math.max(0.08, power);
    const calc = computeFlickVelocities(spec, ax, az, strikeFrac, dirX, dirZ, clampedPower, hop);
    const samples = predictFlickTrajectory(
      spec,
      pos.x,
      pos.z,
      ax,
      az,
      strikeFrac,
      dirX,
      dirZ,
      clampedPower,
      hop,
      AIM_SAMPLE_TIMES,
      this.surface.friction,
      this.surface.damping,
      calc
    );

    for (let i = 0; i < vis.dots.length; i++) {
      const s = samples[i];
      if (!s || power < 0.08) {
        vis.dots[i].visible = false;
        continue;
      }
      // Hide stacked trailing dots once pen has already stopped (shows high-grip stopping clearly!)
      const prev = i > 0 ? samples[i - 1] : null;
      const moved = !prev || Math.hypot(s.x - prev.x, s.z - prev.z) > 0.16;
      vis.dots[i].position.set(s.x, s.y, s.z);
      vis.dots[i].visible = moved;
      (vis.dots[i].material as THREE.MeshBasicMaterial).color.copy(col);
    }

    // Predicted ghost pen orientation at t = 0.28s (accurately shows both spin AND rubber-grip pivot!)
    const ghostSample = samples[2];
    if (power >= 0.1 && !isLockedPreview && ghostSample) {
      vis.ghostBar.visible = true;
      vis.ghostBar.position.set(ghostSample.x, 0.05, ghostSample.z);
      vis.ghostBar.scale.set(spec.length / 5.8, 1, 1);
      vis.ghostBar.rotation.set(-Math.PI / 2, 0, -ghostSample.angle);
      (vis.ghostBar.material as THREE.MeshBasicMaterial).color.copy(col);
    } else {
      vis.ghostBar.visible = false;
    }

    // Spin arc indicator when flick produces meaningful helicopter torque
    if (Math.abs(calc.omegaY) > 1.35 && power >= 0.1) {
      vis.spinArc.visible = true;
      vis.spinArc.position.set(pos.x, 0.09, pos.z);
      const spinDir = Math.sign(calc.omegaY);
      vis.spinArc.rotation.set(-Math.PI / 2, 0, this.elapsedSec * 3.5 * spinDir);
      const arcScale = Math.min(1.4, 0.75 + Math.abs(calc.omegaY) / 14);
      vis.spinArc.scale.set(arcScale, arcScale, 1);
    } else {
      vis.spinArc.visible = false;
    }
  }

  private updateAimVisuals(): void {
    this.primaryAimVis.group.visible = false;
    this.secondaryAimVis.group.visible = false;

    // Hover ring when resting pointer over your controllable pen
    if (this.dragMode === 'none' && this.hoverInfo && this.turnPhase === 'aiming') {
      this.hoverRing.visible = true;
      this.hoverRing.position.set(this.hoverInfo.x, this.hoverInfo.y, this.hoverInfo.z);
    } else {
      this.hoverRing.visible = false;
    }

    if (this.turnPhase !== 'aiming') return;

    const controllable = this.getControllableFighters();
    const p1 = controllable.find((f) => f.controller === 'p1');
    const p2 = controllable.find((f) => f.controller === 'p2');

    let primaryUsed = false;

    if (this.dragMode === 'aim' && this.dragAim.power >= 0.03) {
      const f = this.fighters.find((x) => x.id === this.dragAim.fighterId);
      if (f) {
        this.renderAimSet(
          this.primaryAimVis,
          f,
          this.dragAim.strikeFrac,
          this.dragAim.dirX,
          this.dragAim.dirZ,
          this.dragAim.power,
          this.hopEnabled,
          { x: this.dragAim.currWorldX, z: this.dragAim.currWorldZ }
        );
        primaryUsed = true;
      }
    }

    if (p1 && this.kbP1.active && !(this.dragMode === 'aim' && this.dragAim.fighterId === p1.id)) {
      const vis = primaryUsed ? this.secondaryAimVis : this.primaryAimVis;
      this.renderAimSet(
        vis,
        p1,
        this.kbP1.strikeFrac,
        Math.cos(this.kbP1.angle),
        Math.sin(this.kbP1.angle),
        this.kbP1.charging ? this.kbP1.power : 0.45,
        this.hopEnabled
      );
      if (!primaryUsed) {
        primaryUsed = true;
      }
    }

    if (p2 && this.kbP2.active && !(this.dragMode === 'aim' && this.dragAim.fighterId === p2.id)) {
      const vis = primaryUsed ? this.secondaryAimVis : this.primaryAimVis;
      this.renderAimSet(
        vis,
        p2,
        this.kbP2.strikeFrac,
        Math.cos(this.kbP2.angle),
        Math.sin(this.kbP2.angle),
        this.kbP2.charging ? this.kbP2.power : 0.45,
        this.hopEnabled
      );
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particleGroup.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const t = p.life / p.maxLife;
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - t) * 0.9;
      if (p.isRing) {
        const s = 1 + t * 4.4;
        p.mesh.scale.set(s, s, 1);
      } else {
        p.vy -= 18 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
      }
    }
  }

  private updateCamera(dt: number): void {
    const smooth = 1 - Math.exp(-6.5 * dt);

    const aspect = this.camera.aspect;
    const isPortrait = aspect < 0.92;
    const vTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) * 0.5);
    const hTan = vTan * Math.max(0.35, aspect);

    if (this.screen === 'menu') {
      const sway = Math.sin(this.elapsedSec * 0.16) * 0.34 + this.orbitYaw + this.menuFocusIdx * 0.025;
      if (isPortrait) {
        // Portrait mobile: orient live AI duel clearly in the open upper viewport above the command menu
        const dist = Math.max(24, (14.5 / hTan) * 0.86) * this.zoomFactor;
        const yaw = -Math.PI * 0.5 + sway * 0.55;
        this.tmpVec3.set(Math.sin(yaw) * dist * 0.8, 15.2, Math.cos(yaw) * dist * 0.8);
        this.tmpVec3B.set(-4.2, -0.5, 0);
      } else {
        // Desktop / Landscape: asymmetric framing shifts live exhibition desk into open right 62%
        const dist = 21.8 * this.zoomFactor;
        const offsetX = aspect >= 1.1 ? -4.8 : 0;
        this.tmpVec3.set(offsetX + Math.sin(sway) * dist, 11.6 + Math.sin(this.elapsedSec * 0.25) * 0.45, Math.cos(sway) * dist);
        this.tmpVec3B.set(offsetX * 0.72, -0.1, 0.2);
      }
    } else if (this.screen === 'setup' || this.screen === 'armory') {
      if (isPortrait) {
        // Portrait mobile: ensure full 6.86u pen (even at 1.36x armory scale) fits cleanly inside narrow width
        const minZForPen = (this.screen === 'armory' ? 5.65 : 5.25) / hTan;
        const distZ = Math.max(10.5, Math.min(26, minZForPen)) * this.zoomFactor;
        this.tmpVec3.set(0, 3.6, distZ);
        this.tmpVec3B.set(0, 0.35, -0.5);
      } else {
        const distZ = (this.screen === 'armory' ? 9.1 : 9.8) * this.zoomFactor;
        // Offset the camera target left so the pen is centred in the clear stage,
        // not in the full viewport underneath the right-hand stats panel.
        const widthPx = Math.max(1, this.container.clientWidth);
        const stageOffsetWorld = widthPx >= 1024 ? (304 / widthPx) * hTan * distZ : 0;
        const targetX = stageOffsetWorld + (aspect >= 1.1 ? 0.12 : 0);
        const shortLandscape = this.container.clientHeight < 620 && aspect > 1.25;
        const lookY = shortLandscape ? -0.55 : 0.5;
        this.tmpVec3.set(targetX, shortLandscape ? 3.4 : 3.85, distZ);
        this.tmpVec3B.set(targetX * 0.9, lookY, -0.5);
      }
    } else {
      // Gameplay camera presets + perspective-accurate near-edge frustum fit for ANY mobile, tablet, or desktop!
      let basePitch = isPortrait ? 1.04 : 0.88;
      if (this.cameraPreset === 'top') {
        basePitch = 1.44;
      } else if (this.cameraPreset === 'low') {
        basePitch = isPortrait ? 0.64 : 0.48;
      }

      const pitch = Math.max(0.28, Math.min(1.5, basePitch + this.orbitPitchOffset));
      const sinP = Math.max(0.45, Math.sin(pitch));
      const cosP = Math.cos(pitch);

      let dist: number;
      if (isPortrait) {
        // Portrait phones rotate base view -90deg so the long desk runs vertically:
        // P1 sits at bottom near your thumb, rival sits at top, with full clearance for all 4 edges!
        const nearShift = this.currentArena.width * 0.5 * cosP;
        const distHoriz = (this.currentArena.depth * 0.55) / hTan + nearShift;
        const distVert = (this.currentArena.width * 0.60 * sinP) / vTan + nearShift * 0.85;
        const baseFit = Math.max(distHoriz, distVert);
        const presetMul = this.cameraPreset === 'top' ? 1.04 : this.cameraPreset === 'low' ? 0.96 : 1.0;
        dist = baseFit * presetMul * this.zoomFactor;
      } else {
        const nearShift = this.currentArena.depth * 0.5 * cosP;
        const distHoriz = (this.currentArena.width * 0.55) / hTan + nearShift;
        const distVert = (this.currentArena.depth * 0.62 * sinP) / vTan + nearShift * 0.8;
        const fitDist = Math.max(24.5, distHoriz, distVert);
        const presetMul = this.cameraPreset === 'top' ? 1.16 : this.cameraPreset === 'low' ? 0.92 : 1.0;
        dist = fitDist * presetMul * this.zoomFactor;
      }

      const baseYaw = isPortrait ? -Math.PI * 0.5 : 0;
      const yaw = baseYaw + this.orbitYaw;
      const horiz = Math.cos(pitch) * dist;
      const y = Math.sin(pitch) * dist;
      this.tmpVec3.set(Math.sin(yaw) * horiz, y, Math.cos(yaw) * horiz);
      this.tmpVec3B.set(0, -0.2, isPortrait ? 0 : 0.4);

      // Subtle dramatic camera drift toward a pen tumbling off the edge during KO slow-mo
      if (this.koFlashPos && this.slowMoTimer > 0) {
        this.tmpVec3B.lerp(new THREE.Vector3(this.koFlashPos.x * 0.35, -0.8, this.koFlashPos.z * 0.35), 0.55);
      }
    }

    this.camPos.lerp(this.tmpVec3, smooth);
    this.camLook.lerp(this.tmpVec3B, smooth);

    // Apply subtle damped impact shake
    let sx = 0;
    let sy = 0;
    if (this.shakeIntensity > 0.002) {
      sx = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      sy = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      this.shakeIntensity *= Math.exp(-12 * dt);
    } else {
      this.shakeIntensity = 0;
    }

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook);
  }

  private computeAimHUD(): AimHUDInfo {
    const empty: AimHUDInfo = {
      active: false,
      powerPct: 0,
      inCancelZone: false,
      spinLabel: 'STRAIGHT',
      spinStrength: 0,
      strikeZone: 'CENTER',
      hop: this.hopEnabled,
      controller: null,
      massGrams: 0,
      effectiveMu: 0,
      gripBonusPct: 0,
    };
    if (this.screen !== 'playing' || this.turnPhase !== 'aiming') return empty;

    let fighter: FighterSlot | undefined;
    let strikeFrac = 0;
    let dirX = 1;
    let dirZ = 0;
    let power = 0;

    if (this.dragMode === 'aim') {
      fighter = this.fighters.find((f) => f.id === this.dragAim.fighterId);
      strikeFrac = this.dragAim.strikeFrac;
      dirX = this.dragAim.dirX;
      dirZ = this.dragAim.dirZ;
      power = this.dragAim.power;
    } else {
      const controllable = this.getControllableFighters();
      const p1 = controllable.find((f) => f.controller === 'p1');
      const p2 = controllable.find((f) => f.controller === 'p2');
      if (p1 && this.kbP1.active) {
        fighter = p1;
        strikeFrac = this.kbP1.strikeFrac;
        dirX = Math.cos(this.kbP1.angle);
        dirZ = Math.sin(this.kbP1.angle);
        power = this.kbP1.charging ? this.kbP1.power : 0.45;
      } else if (p2 && this.kbP2.active) {
        fighter = p2;
        strikeFrac = this.kbP2.strikeFrac;
        dirX = Math.cos(this.kbP2.angle);
        dirZ = Math.sin(this.kbP2.angle);
        power = this.kbP2.charging ? this.kbP2.power : 0.45;
      }
    }

    if (!fighter) return empty;
    const vp = this.visualPens.get(fighter.id);
    if (!vp) return empty;
    const spec = PEN_MAP[fighter.penId];
    this.tmpAxis.set(1, 0, 0).applyQuaternion(vp.mesh.quaternion);
    const axLen = Math.hypot(this.tmpAxis.x, this.tmpAxis.z) || 1;
    const calc = computeFlickVelocities(
      spec,
      this.tmpAxis.x / axLen,
      this.tmpAxis.z / axLen,
      strikeFrac,
      dirX,
      dirZ,
      Math.max(0.08, power),
      this.hopEnabled
    );

    const spinStrength = Math.min(1, Math.abs(calc.omegaY) / 13);
    const spinLabel =
      Math.abs(calc.omegaY) < 1.3
        ? 'STRAIGHT'
        : calc.omegaY > 0
          ? 'CCW SPIN'
          : 'CW SPIN';

    const strikeZone =
      strikeFrac <= spec.capEndFrac
        ? 'CAP'
        : strikeFrac < -0.07
          ? 'REAR'
          : strikeFrac <= 0.08
            ? 'CENTER'
            : strikeFrac <= spec.coneStartFrac
              ? 'GRIP'
              : 'TIP';

    return {
      active: true,
      powerPct: Math.round(power * 100),
      inCancelZone: this.dragMode === 'aim' && power < 0.08,
      spinLabel,
      spinStrength,
      strikeZone,
      hop: this.hopEnabled,
      controller: fighter.controller,
      massGrams: spec.gramsDisplay,
      effectiveMu: computeEffectiveGripMu(spec),
      gripBonusPct: Math.round(calc.gripBonus * 100),
    };
  }

  // ---------------------------------------------------------------------------
  // Local WiFi multiplayer (authoritative host <-> mirror clients)
  // ---------------------------------------------------------------------------

  /** Adopt the distributed match plan and start the LAN match. */
  public netStartMatch(plan: NetMatchPlan, localId: DeviceId, role: 'host' | 'client'): void {
    this.netPlan = plan;
    this.netLocalId = localId;
    this.netRole = role;
    this.startMatch(plan.config);
  }

  /** Leave LAN mode; back to fully-local simulation. */
  public netLeave(): void {
    this.netPlan = null;
    this.netRole = null;
    this.netLocalId = 'host';
    this.netSnapshot = null;
  }

  /**
   * Mid-match ownership change (a peer left): re-derive local controllers
   * without rebuilding the round. Clients receive the updated plan as a
   * re-broadcast of the `start` message.
   */
  public netUpdatePlan(plan: NetMatchPlan): void {
    if (!this.netPlan || this.netRole === null) return;
    this.netPlan = plan;
    for (const f of this.fighters) {
      const owner = plan.owners[f.id];
      if (owner === undefined) continue;
      const mine = owner === this.netLocalId;
      if (mine && f.controller === 'net') {
        f.controller = f.id as FighterSlot['controller'];
      } else if (!mine && f.controller !== 'net') {
        f.controller = 'net';
      }
    }
    this.emitHUD();
  }

  /** Client: ingest an authoritative snapshot pushed by the host. */
  public netIngestState(pens: PenBodySnapshot[], hud: GameHUDState): void {
    if (this.netRole !== 'client') return;
    this.netSnapshot = { hud, pens };
    if (this.screen !== 'playing') return;
    // The host cannot see our local aim gesture — overlay the locally computed
    // aim info so the power/spin meter doesn't flicker between snapshots.
    const localAim = this.computeAimHUD();
    const merged = localAim.active ? { ...hud, aim: localAim } : hud;
    this.lastHudState = merged;
    this.onHUDUpdate(merged);
  }

  private pushNetSnapshot(): void {
    if (!this.netPlan || !this.physics) return;
    const pens: PenBodySnapshot[] = [];
    for (const [id, e] of this.physics.pens) {
      pens.push({
        id,
        px: e.body.position.x,
        py: e.body.position.y,
        pz: e.body.position.z,
        qx: e.body.quaternion.x,
        qy: e.body.quaternion.y,
        qz: e.body.quaternion.z,
        qw: e.body.quaternion.w,
        vx: e.body.velocity.x,
        vy: e.body.velocity.y,
        vz: e.body.velocity.z,
        wx: e.body.angularVelocity.x,
        wy: e.body.angularVelocity.y,
        wz: e.body.angularVelocity.z,
        alive: e.alive,
        teetering: e.teetering,
      });
    }
    this.sendNetMessage({
      t: 'state',
      hud: this.lastHudState ?? this.buildHudState(),
      pens,
    });
  }

  private applyNetSnapshot(): void {
    const snap = this.netSnapshot;
    if (!snap) return;
    for (const s of snap.pens) {
      const vp = this.visualPens.get(s.id);
      if (vp) {
        vp.mesh.position.set(s.px, s.py, s.pz);
        vp.mesh.quaternion.set(s.qx, s.qy, s.qz, s.qw);
      }
      const f = this.fighters.find((x) => x.id === s.id);
      if (f) {
        f.alive = s.alive;
        f.teetering = s.teetering;
      }
    }
    // Mirror the authoritative turn/match state from the host's HUD.
    this.turnPhase = snap.hud.turnPhase;
    this.activeFighterId = snap.hud.activeFighterId;
    this.roundNumber = snap.hud.roundNumber;
    this.scoreA = snap.hud.scoreA;
    this.scoreB = snap.hud.scoreB;
    this.partyScores = { ...snap.hud.partyScores };
    this.winnerTeam = snap.hud.winnerTeam;
    this.winnerText = snap.hud.winnerText;
    this.banner = snap.hud.banner;
    this.lastImpactSpeed = snap.hud.lastImpactSpeed;
    this.emotes = [...snap.hud.emotes];
    this.hasFlickedOnce = snap.hud.hasFlickedOnce;
    this.turnCount = snap.hud.turnCount;
  }

  private lastHudState: GameHUDState | null = null;

  private buildHudState(): GameHUDState {
    return {
      screen: this.screen,
      turnPhase: this.turnPhase,
      mode: this.config.mode,
      arenaId: this.config.arenaId,
      surfaceId: this.config.surfaceId,
      difficulty: this.config.difficulty,
      cameraPreset: this.cameraPreset,
      muted: soundEngine.isMuted(),
      hopEnabled: this.hopEnabled,
      roundNumber: this.roundNumber,
      roundsToWin: this.config.roundsToWin,
      scoreA: this.scoreA,
      scoreB: this.scoreB,
      fighters: this.fighters.map((f) => ({ ...f })),
      activeFighterId: this.activeFighterId,
      winnerTeam: this.winnerTeam,
      winnerText: this.winnerText,
      banner: this.banner,
      emotes: [...this.emotes],
      aim: this.computeAimHUD(),
      hasFlickedOnce: this.hasFlickedOnce,
      turnCount: this.turnCount,
      lastImpactSpeed: this.lastImpactSpeed,
      showcasePenId: this.showcasePenId,
      showcaseSlot: this.showcaseSlot,
      p1PenId: this.config.p1PenId,
      p2PenId: this.config.p2PenId,
      aiPenId: this.config.aiPenId,
      demoMatchLabel: this.demoMatchLabel,
      career: { ...this.career },
      playerCount: this.config.playerCount,
      humanCount: this.config.humanCount,
      partyFormat: this.config.partyFormat,
      tableScale: this.config.tableScale,
      partyPens: [...this.config.partyPens],
      partyScores: { ...this.partyScores },
    };
  }

  private emitHUD(): void {
    this.lastHudState = this.buildHudState();
    this.onHUDUpdate(this.lastHudState);
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    if (this.bannerTimeout !== null) window.clearTimeout(this.bannerTimeout);
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('touchstart', this.onTouchUnlock);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    soundEngine.updateSlide(0);
    this.clearShowcase();
    this.clearMatch();
    this.sharedRingGeo.dispose();
    this.sharedSpeckGeo.dispose();
    this.envRT.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}

export type { Difficulty };
