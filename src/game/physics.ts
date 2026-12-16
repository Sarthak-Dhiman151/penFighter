import * as CANNON from 'cannon-es';
import {
  ArenaSpec,
  FlickCommand,
  PenAcousticType,
  PenBodySnapshot,
  PenSpec,
  TableSurfaceSpec,
} from './types';
import { LIP_HEIGHT, LIP_THICKNESS, TABLE_MAP } from './surfaces';
import { getPenRadiusAtFrac } from './penModel';

export const GRAVITY = -36;
export const FIXED_DT = 1 / 360;

// Realistic finite-mass snapping fingertip collision parameters:
// J = ((m_finger * m_pen) / (m_finger + m_pen)) * FINGER_IMPULSE_SPEED * curvePower
// Light pens attain much higher speed; heavy pens carry vastly higher momentum (p = m*v).
export const FINGER_EFFECTIVE_MASS = 2.35;
export const FINGER_IMPULSE_SPEED = 41.5;

export interface PhysicsCollisionEvent {
  kind: 'pen' | 'desk' | 'eraser' | 'ruler';
  x: number;
  y: number;
  z: number;
  speed: number;
  momentum: number; // reducedMass * impactSpeed (reflects real pen weight!)
  acousticA?: PenAcousticType;
  acousticB?: PenAcousticType;
}

interface ContactZone {
  frac: number;
  radius: number;
  mu: number;
  tack: number;
  baseWeight: number;
  isGrip: boolean;
}

export interface PhysicsPenEntry {
  id: string;
  spec: PenSpec;
  body: CANNON.Body;
  material: CANNON.Material;
  zones: ContactZone[];
  alive: boolean;
  teetering: boolean;
  overhangEdge: { north: boolean; south: boolean; west: boolean; east: boolean };
  wasTeetering: boolean;
  koTriggered: boolean;
  edgeRushSpeed: number;
  gripSaveFired: boolean;
}

export interface FlickPreviewSample {
  x: number;
  y: number;
  z: number;
  angle: number;
  t: number;
}

/**
 * Builds 5 physically positioned contact zones along the pen's real geometry.
 * Zones with larger radius (e.g., chunky rubber grip on Sello Gripper) and closer to
 * the Center of Mass carry higher normal load on the wooden bench.
 */
// Contact zones are a pure function of the pen spec, but they were rebuilt from
// scratch on every aim-preview frame and every grip-telemetry query. Callers only
// ever read the result, so build it once per spec and share it.
const contactZoneCache = new Map<PenSpec, ContactZone[]>();

export function buildContactZones(spec: PenSpec): ContactZone[] {
  const cached = contactZoneCache.get(spec);
  if (cached) return cached;
  const zones = computeContactZones(spec);
  contactZoneCache.set(spec, zones);
  return zones;
}

function computeContactZones(spec: PenSpec): ContactZone[] {
  const capSpan = Math.max(0.18, spec.capEndFrac + 0.46);
  const barrelSpan = Math.max(0.2, spec.gripStartFrac - spec.capEndFrac);
  const gripSpan = Math.max(0.14, spec.coneStartFrac - spec.gripStartFrac);
  const maxR = Math.max(spec.capRadius, spec.barrelRadius, spec.gripRadius);

  // Radial protrusion factor: a raised rubber grip supports the pen & lifts a recessed barrel slightly
  const protrusionWeight = (r: number) => {
    const recess = Math.max(0, maxR - r);
    return Math.exp(-recess * 22);
  };

  // CoM balance factor: front-heavy pens press their grip harder into the desk
  const comWeight = (frac: number) => {
    const dist = Math.abs(frac - spec.comOffsetFrac);
    return Math.max(0.55, 1.25 - dist * 1.1);
  };

  const raw: ContactZone[] = [
    {
      frac: -0.37,
      radius: spec.capRadius * 0.96,
      mu: spec.capFriction,
      tack: 1.08,
      baseWeight: capSpan * 0.55 * protrusionWeight(spec.capRadius * 0.96) * comWeight(-0.37),
      isGrip: false,
    },
    {
      frac: spec.capEndFrac - 0.03,
      radius: spec.capRadius,
      mu: spec.capFriction,
      tack: 1.08,
      baseWeight: capSpan * 0.45 * protrusionWeight(spec.capRadius) * comWeight(spec.capEndFrac - 0.03),
      isGrip: false,
    },
    {
      frac: 0.5 * (spec.capEndFrac + spec.gripStartFrac),
      radius: spec.barrelRadius,
      mu: spec.barrelFriction,
      tack: 1.08,
      baseWeight:
        barrelSpan *
        protrusionWeight(spec.barrelRadius) *
        comWeight(0.5 * (spec.capEndFrac + spec.gripStartFrac)),
      isGrip: false,
    },
    {
      frac: spec.gripStartFrac + gripSpan * 0.28,
      radius: spec.gripRadius,
      mu: spec.gripFriction,
      tack: spec.gripTack,
      baseWeight:
        gripSpan *
        0.65 *
        protrusionWeight(spec.gripRadius) *
        comWeight(spec.gripStartFrac + gripSpan * 0.28),
      isGrip: true,
    },
    {
      frac: spec.gripStartFrac + gripSpan * 0.76,
      radius: spec.gripRadius * 0.96,
      mu: spec.gripFriction,
      tack: spec.gripTack,
      baseWeight:
        gripSpan *
        0.55 *
        protrusionWeight(spec.gripRadius * 0.96) *
        comWeight(spec.gripStartFrac + gripSpan * 0.76),
      isGrip: true,
    },
  ];

  const sum = raw.reduce((acc, z) => acc + z.baseWeight, 0) || 1;
  for (const z of raw) z.baseWeight /= sum;
  return raw;
}

/**
 * Returns the pen's effective kinetic friction coefficient (μ) weighted by true
 * resting contact geometry, used by UI telemetry and AI calibration.
 */
export function computeEffectiveGripMu(spec: PenSpec): number {
  const zones = buildContactZones(spec);
  let mu = 0;
  for (const z of zones) {
    // Include subtle elastomer bite contribution for realistic rating
    mu += z.baseWeight * z.mu * (1 + (z.tack - 1) * 0.28);
  }
  return mu;
}

export function computeFlickVelocities(
  spec: PenSpec,
  axisX: number,
  axisZ: number,
  strikeFrac: number,
  dirX: number,
  dirZ: number,
  power: number,
  hop: boolean
): {
  vx: number;
  vy: number;
  vz: number;
  omegaY: number;
  impulseMag: number;
  localOffsetX: number;
  gripBonus: number;
} {
  const clampedPower = Math.max(0.06, Math.min(1, power));
  // Tactile curve: crisp precision at low pull (15-45%), forceful snap near 100%
  const curvePower = Math.pow(clampedPower, 1.14);

  // Finite-mass finger collision: heavy pens carry massive momentum, light pens launch much faster
  const reducedFingerMass = (FINGER_EFFECTIVE_MASS * spec.mass) / (FINGER_EFFECTIVE_MASS + spec.mass);
  const baseImpulse = reducedFingerMass * FINGER_IMPULSE_SPEED * curvePower;

  const localOffsetX = (strikeFrac - spec.comOffsetFrac) * spec.length;
  const offCenterNorm = Math.min(1, Math.abs(strikeFrac - spec.comOffsetFrac) / 0.45);

  // Finger-to-barrel grip traction bonus when striking directly on a tacky rubber grip sleeve
  const onGrip = strikeFrac >= spec.gripStartFrac - 0.02 && strikeFrac <= spec.coneStartFrac + 0.01;
  const gripBonus = onGrip ? Math.max(0, Math.min(0.14, (spec.gripFriction - 0.32) * 0.22)) : 0;

  // Off-center contact efficiency + rubber-grip finger bite
  const impulseMag = baseImpulse * (1 - 0.16 * offCenterNorm) * (1 + gripBonus);

  const vx = (dirX * impulseMag) / spec.mass;
  const vz = (dirZ * impulseMag) / spec.mass;
  // Weight genuinely affects hop height: featherweight pens pop easily; steel pens stay low & heavy
  const vy = hop ? (3.8 + 4.9 * clampedPower) / Math.pow(spec.mass, 0.46) : 0;

  // Torque around Y: r x J -> (rz * Jx - rx * Jz)
  const rx = axisX * localOffsetX;
  const rz = axisZ * localOffsetX;
  const torqueY = (rz * (dirX * impulseMag) - rx * (dirZ * impulseMag)) * (1 + gripBonus * 0.45);
  const Iyy = (1 / 12) * spec.mass * spec.length * spec.length * spec.inertiaScale;
  const omegaY = torqueY / Iyy;

  return { vx, vy, vz, omegaY, impulseMag, localOffsetX, gripBonus };
}

/**
 * Lightweight 2D rigid-body forward integrator mirroring the exact 5-zone Stribeck
 * Coulomb friction & weight model, giving accurate aim dots and grip-pivot ghost preview.
 */
export function predictFlickTrajectory(
  spec: PenSpec,
  startX: number,
  startZ: number,
  axisX: number,
  axisZ: number,
  strikeFrac: number,
  dirX: number,
  dirZ: number,
  power: number,
  hop: boolean,
  sampleTimes: number[],
  surfFriction = 1,
  surfDamping = 1,
  precomputedCalc?: ReturnType<typeof computeFlickVelocities>
): FlickPreviewSample[] {
  // Callers that already computed the launch velocities (renderAimSet does, for
  // its arrow) pass them in so the preview does not pay for them twice.
  const calc =
    precomputedCalc ?? computeFlickVelocities(spec, axisX, axisZ, strikeFrac, dirX, dirZ, power, hop);
  const zones = buildContactZones(spec);
  const gMag = Math.abs(GRAVITY);
  const totalNormal = spec.mass * gMag;
  const invIyy = 1 / ((1 / 12) * spec.mass * spec.length * spec.length * spec.inertiaScale);
  const weightAdhesion = 1 + Math.max(0, spec.mass - 1.0) * (spec.gripTack - 1.0) * 0.16;

  let x = startX;
  let z = startZ;
  let vx = calc.vx;
  let vz = calc.vz;
  let angle = Math.atan2(axisZ, axisX);
  let wy = calc.omegaY;

  const dt = 0.015;
  const maxT = sampleTimes.length ? Math.max(...sampleTimes) + dt : 0.6;
  const out: FlickPreviewSample[] = [];
  let sIdx = 0;

  for (let t = 0; t <= maxT && sIdx < sampleTimes.length; t += dt) {
    const hopY = hop ? Math.max(0, calc.vy * t - 0.5 * gMag * t * t) : 0;
    const airborne = hop && hopY > 0.05;

    if (!airborne) {
      const hax = Math.cos(angle);
      const haz = Math.sin(angle);
      const sx = haz;
      const sz = -hax;

      let fxSum = 0;
      let fzSum = 0;
      let tqSum = 0;
      for (let i = 0; i < zones.length; i++) {
        const zn = zones[i];
        const localX = (zn.frac - spec.comOffsetFrac) * spec.length;
        const rx = hax * localX;
        const rz = haz * localX;
        const zvx = vx + wy * rz;
        const zvz = vz - wy * rx;
        const zSpd = Math.hypot(zvx, zvz);
        if (zSpd < 1e-4) continue;

        const stribeck = 1 + (zn.tack - 1) * Math.exp(-Math.pow(zSpd / 3.8, 1.4));
        const muZone = zn.mu * stribeck * (zn.isGrip ? weightAdhesion : 1.0) * surfFriction;
        const muAlong = muZone * 0.65;
        const muSide = muZone * (zn.isGrip ? 0.62 + spec.rollingResistance * 0.22 : 0.44 + spec.rollingResistance * 0.22);

        const vAlong = zvx * hax + zvz * haz;
        const vSide = zvx * sx + zvz * sz;
        const normalZ = totalNormal * zn.baseWeight;
        const smooth = zSpd / (zSpd + 0.14);

        const fx = (-hax * (vAlong / zSpd) * muAlong * normalZ - sx * (vSide / zSpd) * muSide * normalZ) * smooth;
        const fz = (-haz * (vAlong / zSpd) * muAlong * normalZ - sz * (vSide / zSpd) * muSide * normalZ) * smooth;
        fxSum += fx;
        fzSum += fz;
        tqSum += rz * fx - rx * fz;
      }

      vx += (fxSum / spec.mass) * dt;
      vz += (fzSum / spec.mass) * dt;
      wy += tqSum * invIyy * dt * 1.18;

      const air = Math.exp(-0.16 * surfDamping * dt);
      vx *= air;
      vz *= air;
      if (Math.hypot(vx, vz) < 0.08 && Math.abs(wy) < 0.12) {
        vx = 0;
        vz = 0;
        wy = 0;
      }
    }

    x += vx * dt;
    z += vz * dt;
    angle -= wy * dt;

    while (sIdx < sampleTimes.length && t + dt * 0.5 >= sampleTimes[sIdx]) {
      out.push({ x, y: 0.08 + hopY, z, angle, t: sampleTimes[sIdx] });
      sIdx++;
    }
  }

  return out;
}

export class PenPhysicsWorld {
  public world: CANNON.World;
  public arena: ArenaSpec;
  public floorY: number;
  public surface: TableSurfaceSpec;
  public pens = new Map<string, PhysicsPenEntry>();
  private bodyMeta = new Map<
    CANNON.Body,
    {
      kind: 'pen' | 'desk' | 'floor' | 'eraser' | 'ruler';
      id?: string;
      acoustic?: PenAcousticType;
      mass?: number;
      gripFriction?: number;
    }
  >();
  private deskMat: CANNON.Material;
  private floorMat: CANNON.Material;
  private eraserMat: CANNON.Material;
  private rulerMat: CANNON.Material;
  private accumulator = 0;

  private onCollision?: (ev: PhysicsCollisionEvent) => void;
  private onKO?: (penId: string) => void;
  private onTeeterStart?: (penId: string) => void;
  private onGripSave?: (penId: string) => void;

  // Reusable scratch vectors for zero-GC substeps
  private tmpLocalX = new CANNON.Vec3(1, 0, 0);
  private tmpLocalY = new CANNON.Vec3(0, 1, 0);
  private tmpWorldAxis = new CANNON.Vec3();
  private tmpWorldUp = new CANNON.Vec3();
  private tmpTorque = new CANNON.Vec3();
  private tmpEndA = new CANNON.Vec3();
  private tmpEndB = new CANNON.Vec3();
  private tmpOffset = new CANNON.Vec3();
  private tmpZoneActive: number[] = [0, 0, 0, 0, 0];
  private tmpZoneRx: number[] = [0, 0, 0, 0, 0];
  private tmpZoneRz: number[] = [0, 0, 0, 0, 0];
  private tmpZoneEdge: number[] = [0, 0, 0, 0, 0];

  constructor(
    arena: ArenaSpec,
    floorY: number,
    surface: TableSurfaceSpec = TABLE_MAP.teak,
    callbacks?: {
      onCollision?: (ev: PhysicsCollisionEvent) => void;
      onKO?: (penId: string) => void;
      onTeeterStart?: (penId: string) => void;
      onGripSave?: (penId: string) => void;
    }
  ) {
    this.arena = arena;
    this.floorY = floorY;
    this.surface = surface;
    this.onCollision = callbacks?.onCollision;
    this.onKO = callbacks?.onKO;
    this.onTeeterStart = callbacks?.onTeeterStart;
    this.onGripSave = callbacks?.onGripSave;

    this.world = new CANNON.World();
    this.world.gravity.set(0, GRAVITY, 0);
    // Deliberately left on the default NaiveBroadphase. SAPBroadphase looks like
    // the obvious upgrade (O(n^2) -> sweep-and-prune) but is *not* equivalent in
    // cannon-es: it sorts bodies by AABB lower bound while its early-exit in
    // checkBounds() tests bounding spheres, so the break can fire before the
    // sorted order guarantees it is safe. scripts/findings/sap-vs-naive.ts
    // measures this — across 400 random layouts SAP dropped 9 genuinely
    // overlapping pairs — and on a real 8-pen desk it was no faster anyway
    // (bodies are ~11-20, so the naive scan is already cheap). Don't swap it
    // without re-running that script; scripts/verify-perf.ts guards the choice.
    this.world.broadphase = new CANNON.NaiveBroadphase();
    this.world.allowSleep = false;

    const solver = new CANNON.GSSolver();
    solver.iterations = 14;
    solver.tolerance = 0.0001;
    this.world.solver = solver;

    // Fallback contact material; exact desk friction runs via 5-zone Stribeck Coulomb solver,
    // and pairwise pen-vs-pen materials honor each pen's real restitution & grip bite.
    this.world.defaultContactMaterial.friction = 0.0004;
    this.world.defaultContactMaterial.restitution = 0.52;
    this.world.defaultContactMaterial.contactEquationStiffness = 1.8e7;
    this.world.defaultContactMaterial.contactEquationRelaxation = 3.0;
    this.world.defaultContactMaterial.frictionEquationStiffness = 1.0e6;
    this.world.defaultContactMaterial.frictionEquationRelaxation = 3.0;

    this.deskMat = new CANNON.Material('desk');
    this.floorMat = new CANNON.Material('floor');
    this.eraserMat = new CANNON.Material('eraser');
    this.rulerMat = new CANNON.Material('ruler');

    this.buildArenaBodies();
  }

  private buildArenaBodies(): void {
    const { width: W, depth: D, thickness: T } = this.arena;

    // Exact static tabletop box with top face at Y = 0
    const deskBody = new CANNON.Body({
      mass: 0,
      material: this.deskMat,
      shape: new CANNON.Box(new CANNON.Vec3(W * 0.5, T * 0.5, D * 0.5)),
      position: new CANNON.Vec3(0, -T * 0.5, 0),
    });
    this.world.addBody(deskBody);
    this.bodyMeta.set(deskBody, { kind: 'desk' });

    // Classroom floor plane so fallen pens bounce realistically below
    const floorBody = new CANNON.Body({
      mass: 0,
      material: this.floorMat,
      shape: new CANNON.Plane(),
      position: new CANNON.Vec3(0, this.floorY, 0),
    });
    floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(floorBody);
    this.bodyMeta.set(floorBody, { kind: 'floor' });

    // Arena stationery obstacles (erasers, steel ruler, sharpener)
    for (const obs of this.arena.obstacles) {
      const isEraser = obs.kind === 'eraser_redblue' || obs.kind === 'eraser_whiteblue';
      const mat = isEraser ? this.eraserMat : this.rulerMat;
      const obsBody = new CANNON.Body({
        mass: 0,
        material: mat,
        shape: new CANNON.Box(new CANNON.Vec3(obs.width * 0.5, obs.height * 0.5, obs.depth * 0.5)),
        position: new CANNON.Vec3(obs.x, obs.height * 0.5, obs.z),
      });
      obsBody.quaternion.setFromEuler(0, obs.rotationY, 0);
      this.world.addBody(obsBody);
      this.bodyMeta.set(obsBody, { kind: isEraser ? 'eraser' : 'ruler', id: obs.id });
    }

    // Raised frame (Cork Board): solid rim walls rebound pens instead of letting them drop
    if (this.surface.lip) {
      const t = LIP_THICKNESS;
      const hy = LIP_HEIGHT * 0.5;
      const rims = [
        { x: 0, z: -(D * 0.5 + t * 0.5), hx: W * 0.5 + t, hz: t * 0.5 },
        { x: 0, z: D * 0.5 + t * 0.5, hx: W * 0.5 + t, hz: t * 0.5 },
        { x: -(W * 0.5 + t * 0.5), z: 0, hx: t * 0.5, hz: D * 0.5 },
        { x: W * 0.5 + t * 0.5, z: 0, hx: t * 0.5, hz: D * 0.5 },
      ];
      for (const r of rims) {
        const wall = new CANNON.Body({
          mass: 0,
          material: this.deskMat,
          shape: new CANNON.Box(new CANNON.Vec3(r.hx, hy, r.hz)),
          position: new CANNON.Vec3(r.x, hy, r.z),
        });
        this.world.addBody(wall);
        this.bodyMeta.set(wall, { kind: 'desk' });
      }
    }
  }

  public addPen(
    id: string,
    spec: PenSpec,
    x: number,
    z: number,
    yaw: number,
    clipRollAngle = Math.PI * 0.35
  ): PhysicsPenEntry {
    const penMat = new CANNON.Material(`pen_${id}`);

    // Tabletop contact uses exact dt-accurate 5-zone Stribeck Coulomb solver
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(penMat, this.deskMat, {
        friction: 0.0,
        restitution: Math.min(0.9, (0.12 + spec.restitution * 0.24) * this.surface.bounce),
        contactEquationStiffness: 1.8e7,
        contactEquationRelaxation: 3.0,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(penMat, this.eraserMat, {
        friction: 0.001 + spec.gripFriction * 0.0015,
        restitution: 0.62 + spec.restitution * 0.32,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(penMat, this.rulerMat, {
        friction: 0.0003 + spec.gripFriction * 0.0004,
        restitution: 0.58 + spec.restitution * 0.3,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(penMat, this.floorMat, {
        friction: 0.004,
        restitution: 0.28 + spec.restitution * 0.16,
      })
    );

    // Pairwise pen-vs-pen contact material: steel rings sharply; elastomer rubber grips damp & bite!
    for (const other of this.pens.values()) {
      const pairRest = Math.max(0.28, Math.min(0.76, 0.5 * (spec.restitution + other.spec.restitution) + 0.06));
      const pairGripBite = 0.0003 + 0.0011 * (0.5 * (spec.gripFriction + other.spec.gripFriction));
      this.world.addContactMaterial(
        new CANNON.ContactMaterial(penMat, other.material, {
          friction: pairGripBite,
          restitution: pairRest,
          contactEquationStiffness: 1.9e7,
          contactEquationRelaxation: 2.8,
        })
      );
    }

    const restY = Math.max(spec.capRadius, spec.barrelRadius, spec.gripRadius) + 0.01;
    const body = new CANNON.Body({
      mass: spec.mass,
      material: penMat,
      position: new CANNON.Vec3(x, restY, z),
      linearDamping: 0.04,
      angularDamping: 0.12,
    });

    const comShiftX = -spec.comOffsetFrac * spec.length;
    const L = spec.length;

    // 19 overlapping analytical spheres forming a smooth tapered pen capsule
    const sphereCount = 19;
    const fStart = -0.465;
    const fEnd = 0.472;
    for (let i = 0; i < sphereCount; i++) {
      const t = i / (sphereCount - 1);
      const f = fStart + t * (fEnd - fStart);
      const r = getPenRadiusAtFrac(spec, f);
      const sx = f * L + comShiftX;
      const shape = new CANNON.Sphere(r);
      shape.material = penMat;
      body.addShape(shape, new CANNON.Vec3(sx, 0, 0));
    }

    // 3 protruding pocket-clip spheres along +Y (authentic clip wobble & rival deflection)
    const clipR = spec.clipHeight * 0.34;
    const clipY = spec.capRadius + spec.clipHeight * 0.16;
    for (let c = 0; c < 3; c++) {
      const ct = c / 2;
      const cf = spec.clipStartFrac + 0.04 + ct * (spec.clipEndFrac - spec.clipStartFrac - 0.07);
      const cx = cf * L + comShiftX;
      const clipShape = new CANNON.Sphere(clipR * (1 - ct * 0.12));
      clipShape.material = penMat;
      body.addShape(clipShape, new CANNON.Vec3(cx, clipY * (1 - ct * 0.1), 0));
    }

    // Analytical cylinder/rod inertia tensor scaled by mass, length, and inertiaScale
    body.updateMassProperties();
    const rAvg = (spec.barrelRadius + spec.capRadius) * 0.5;
    const Ixx = 0.5 * spec.mass * rAvg * rAvg * 1.95;
    const Iyy = (1 / 12) * spec.mass * L * L * spec.inertiaScale;
    const Izz = (1 / 12) * spec.mass * L * L * spec.inertiaScale;
    body.inertia.set(Ixx, Iyy, Izz);
    body.invInertia.set(1 / Ixx, 1 / Iyy, 1 / Izz);
    body.updateInertiaWorld(true);

    const qYaw = new CANNON.Quaternion().setFromAxisAngle(new CANNON.Vec3(0, 1, 0), yaw);
    const qRoll = new CANNON.Quaternion().setFromAxisAngle(new CANNON.Vec3(1, 0, 0), clipRollAngle);
    body.quaternion.copy(qYaw.mult(qRoll));

    // Collision listener reporting both speed AND weight-weighted impact momentum
    body.addEventListener('collide', (ev: { body: CANNON.Body; contact: CANNON.ContactEquation }) => {
      const other = ev.body;
      const meta = this.bodyMeta.get(other);
      if (!meta || !this.onCollision) return;

      const speed = Math.abs(ev.contact.getImpactVelocityAlongNormal());
      if (meta.kind === 'pen') {
        if (meta.id && meta.id < id) return;
        if (speed < 0.75) return;
        const mOther = meta.mass ?? 1.2;
        // Momentum felt by the collision: driven by the heavier moving mass & closing impact speed
        const pA = spec.mass * Math.hypot(body.velocity.x, body.velocity.z);
        const pB = mOther * Math.hypot(other.velocity.x, other.velocity.z);
        const momentum = Math.max(pA, pB, ((spec.mass * mOther) / (spec.mass + mOther)) * speed);
        const c = ev.contact;
        this.onCollision({
          kind: 'pen',
          x: c.bi.position.x + c.ri.x,
          y: c.bi.position.y + c.ri.y,
          z: c.bi.position.z + c.ri.z,
          speed,
          momentum,
          acousticA: spec.acoustic,
          acousticB: meta.acoustic,
        });
      } else if (meta.kind === 'desk') {
        if (speed < 1.8) return;
        this.onCollision({
          kind: 'desk',
          x: body.position.x,
          y: 0.05,
          z: body.position.z,
          speed,
          momentum: spec.mass * speed,
          acousticA: spec.acoustic,
        });
      } else if (meta.kind === 'eraser' || meta.kind === 'ruler') {
        if (speed < 0.9) return;
        const c = ev.contact;
        this.onCollision({
          kind: meta.kind,
          x: c.bi.position.x + c.ri.x,
          y: c.bi.position.y + c.ri.y,
          z: c.bi.position.z + c.ri.z,
          speed,
          momentum: spec.mass * speed,
          acousticA: spec.acoustic,
        });
      }
    });

    this.world.addBody(body);
    this.bodyMeta.set(body, {
      kind: 'pen',
      id,
      acoustic: spec.acoustic,
      mass: spec.mass,
      gripFriction: spec.gripFriction,
    });

    const entry: PhysicsPenEntry = {
      id,
      spec,
      body,
      material: penMat,
      zones: buildContactZones(spec),
      alive: true,
      teetering: false,
      overhangEdge: { north: false, south: false, west: false, east: false },
      wasTeetering: false,
      koTriggered: false,
      edgeRushSpeed: 0,
      gripSaveFired: false,
    };
    this.pens.set(id, entry);
    return entry;
  }

  public applyFlick(cmd: FlickCommand): void {
    const entry = this.pens.get(cmd.penId);
    if (!entry || !entry.alive) return;

    // Reset per-shot grip-save trackers
    for (const pe of this.pens.values()) {
      pe.edgeRushSpeed = 0;
      pe.gripSaveFired = false;
    }

    const { body, spec } = entry;
    body.wakeUp();

    const len = Math.hypot(cmd.dirX, cmd.dirZ) || 1;
    const dx = cmd.dirX / len;
    const dz = cmd.dirZ / len;

    body.quaternion.vmult(this.tmpLocalX, this.tmpWorldAxis);
    const axLen = Math.hypot(this.tmpWorldAxis.x, this.tmpWorldAxis.z) || 1;
    const ax = this.tmpWorldAxis.x / axLen;
    const az = this.tmpWorldAxis.z / axLen;

    const calc = computeFlickVelocities(
      spec,
      ax,
      az,
      cmd.strikeFrac,
      dx,
      dz,
      cmd.power,
      cmd.hop
    );

    this.tmpOffset.set(calc.localOffsetX, 0, 0);
    const relPoint = body.quaternion.vmult(this.tmpOffset);

    const impulse = new CANNON.Vec3(
      dx * calc.impulseMag,
      calc.vy * spec.mass,
      dz * calc.impulseMag
    );

    body.applyImpulse(impulse, relPoint);
  }

  public step(dtSeconds: number): { maxDeskSpeed: number } {
    const clampedDt = Math.min(0.045, Math.max(0, dtSeconds));
    this.accumulator += clampedDt;

    const halfW = this.arena.width * 0.5;
    const halfD = this.arena.depth * 0.5;
    let steps = 0;
    // Cap the catch-up work a single frame may do. At 360 Hz a healthy 60 fps
    // frame needs exactly 6 substeps; 8 leaves headroom down to ~45 fps. The old
    // ceiling of 16 let one slow frame schedule twice the work, which made the
    // *next* frame slower too — the feedback loop that reads as stutter. Surplus
    // time is dropped instead, so a hitch degrades into a brief slow-motion
    // rather than a cascade of ever-longer frames.
    const maxSubsteps = 8;

    while (this.accumulator >= FIXED_DT && steps < maxSubsteps) {
      this.applyMicroDynamics(FIXED_DT, halfW, halfD);
      this.world.step(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps++;
    }
    if (steps === maxSubsteps) {
      this.accumulator = 0;
    }

    let maxDeskSpeed = 0;
    for (const entry of this.pens.values()) {
      const p = entry.body.position;
      const v = entry.body.velocity;

      // KO condition: pen dropped below tabletop lip
      if (entry.alive && !entry.koTriggered) {
        const farOut = Math.abs(p.x) > halfW + 1.4 || Math.abs(p.z) > halfD + 1.4;
        if (p.y < -1.05 || (farOut && p.y < -0.25)) {
          entry.alive = false;
          entry.koTriggered = true;
          entry.teetering = false;
          entry.overhangEdge = { north: false, south: false, west: false, east: false };
          this.onKO?.(entry.id);
          continue;
        }
      }

      if (entry.alive) {
        const speedXZ = Math.hypot(v.x, v.z);
        if (p.y < 0.9 && p.y > -0.2 && speedXZ > maxDeskSpeed) {
          maxDeskSpeed = speedXZ;
        }

        // Endpoint overhang & edge-teeter detection
        entry.body.quaternion.vmult(this.tmpLocalX, this.tmpWorldAxis);
        const halfL = entry.spec.length * 0.48;
        this.tmpEndA.set(
          p.x - this.tmpWorldAxis.x * halfL,
          p.y - this.tmpWorldAxis.y * halfL,
          p.z - this.tmpWorldAxis.z * halfL
        );
        this.tmpEndB.set(
          p.x + this.tmpWorldAxis.x * halfL,
          p.y + this.tmpWorldAxis.y * halfL,
          p.z + this.tmpWorldAxis.z * halfL
        );

        const west =
          this.tmpEndA.x < -halfW + 0.1 || this.tmpEndB.x < -halfW + 0.1 || p.x < -halfW + 1.25;
        const east =
          this.tmpEndA.x > halfW - 0.1 || this.tmpEndB.x > halfW - 0.1 || p.x > halfW - 1.25;
        const north =
          this.tmpEndA.z < -halfD + 0.1 || this.tmpEndB.z < -halfD + 0.1 || p.z < -halfD + 1.25;
        const south =
          this.tmpEndA.z > halfD - 0.1 || this.tmpEndB.z > halfD - 0.1 || p.z > halfD - 1.25;

        entry.overhangEdge = { north, south, west, east };
        const distEdge = Math.min(halfW - Math.abs(p.x), halfD - Math.abs(p.z));
        const comClose = distEdge < 1.55;
        const overhanging =
          this.tmpEndA.x < -halfW - 0.35 ||
          this.tmpEndB.x < -halfW - 0.35 ||
          this.tmpEndA.x > halfW + 0.35 ||
          this.tmpEndB.x > halfW + 0.35 ||
          this.tmpEndA.z < -halfD - 0.35 ||
          this.tmpEndB.z < -halfD - 0.35 ||
          this.tmpEndA.z > halfD + 0.35 ||
          this.tmpEndB.z > halfD + 0.35;

        // Track dramatic edge-braking "GRIP SAVE!" moments
        if (distEdge < 3.4 && distEdge > 0 && speedXZ > 4.2) {
          const outwardX = (p.x > 0 && v.x > 0) || (p.x < 0 && v.x < 0) ? Math.abs(v.x) : 0;
          const outwardZ = (p.z > 0 && v.z > 0) || (p.z < 0 && v.z < 0) ? Math.abs(v.z) : 0;
          const outSpd = Math.max(outwardX, outwardZ);
          if (outSpd > entry.edgeRushSpeed) entry.edgeRushSpeed = outSpd;
        }
        if (
          !entry.gripSaveFired &&
          entry.edgeRushSpeed > 4.6 &&
          distEdge > 0.08 &&
          distEdge < 1.65 &&
          speedXZ < 0.35 &&
          p.y > 0.05 &&
          entry.spec.gripFriction >= 0.55
        ) {
          entry.gripSaveFired = true;
          this.onGripSave?.(entry.id);
        }

        entry.teetering = (overhanging || comClose) && p.y > -0.8;
        if (entry.teetering && !entry.wasTeetering) {
          this.onTeeterStart?.(entry.id);
        }
        entry.wasTeetering = entry.teetering;
      }
    }

    return { maxDeskSpeed };
  }

  private applyMicroDynamics(dt: number, halfW: number, halfD: number): void {
    const gMag = Math.abs(GRAVITY);

    for (const entry of this.pens.values()) {
      const { body, spec, zones } = entry;
      const p = body.position;
      const v = body.velocity;
      const w = body.angularVelocity;

      // Clamp extreme velocity spikes (anti-tunnel safety)
      const spd = v.length();
      if (spd > 42) {
        v.scale(42 / spd, v);
      }

      const nearDesk =
        entry.alive &&
        Math.abs(p.x) < halfW + spec.length * 0.46 &&
        Math.abs(p.z) < halfD + spec.length * 0.46 &&
        p.y >= -0.15 &&
        p.y <= Math.max(spec.capRadius, spec.gripRadius) + 0.24;

      if (!nearDesk) continue;

      body.quaternion.vmult(this.tmpLocalX, this.tmpWorldAxis);
      const ax = this.tmpWorldAxis.x;
      const ay = this.tmpWorldAxis.y;
      const az = this.tmpWorldAxis.z;
      const axHorizLen = Math.hypot(ax, az) || 1;
      const hax = ax / axHorizLen;
      const haz = az / axHorizLen;
      // Sideways horizontal normal perpendicular to barrel axis (yUp x axis)
      const sx = haz;
      const sz = -hax;

      // Pass 1: find which of the 5 zones actually touch the wood surface and compute live load weight
      let activeWeightSum = 0;
      for (let i = 0; i < zones.length; i++) {
        const zn = zones[i];
        const localX = (zn.frac - spec.comOffsetFrac) * spec.length;
        const rx = ax * localX;
        const ry = ay * localX;
        const rz = az * localX;
        const wx = p.x + rx;
        const wy = p.y + ry;
        const wz = p.z + rz;

        this.tmpZoneRx[i] = rx;
        this.tmpZoneRz[i] = rz;

        if (Math.abs(wx) > halfW || Math.abs(wz) > halfD) {
          this.tmpZoneActive[i] = 0;
          this.tmpZoneEdge[i] = 0;
          continue;
        }
        const clearance = wy - zn.radius;
        if (clearance > 0.13 || wy < -0.14) {
          this.tmpZoneActive[i] = 0;
          this.tmpZoneEdge[i] = 0;
          continue;
        }

        // Tighter contact presses more of the pen's weight onto this zone
        const press = Math.max(0.2, 1.0 - Math.max(0, clearance) * 5.2);
        const wLive = zn.baseWeight * press;
        this.tmpZoneActive[i] = wLive;
        activeWeightSum += wLive;

        // Detect elastomer grip touching right near the chamfered desk lip
        const edgeDist = Math.min(halfW - Math.abs(wx), halfD - Math.abs(wz));
        this.tmpZoneEdge[i] = zn.isGrip && edgeDist < 1.15 ? 1.0 - Math.max(0, edgeDist) / 1.15 : 0;
      }

      if (activeWeightSum <= 1e-5) continue;

      // Redistribute 100% of supported weight onto remaining on-desk zones while CoM stays inside edge!
      // (So a pen whose slick cap overhangs the edge concentrates all its weight on its rubber grip!)
      const comInside = Math.abs(p.x) <= halfW && Math.abs(p.z) <= halfD;
      const normFactor = comInside ? 1 / activeWeightSum : 0.45;
      const totalNormal = spec.mass * gMag;

      // Heavy pens compress soft elastomer grips deeper into wood micro-grain (whereas slick steel stays slick!)
      const weightAdhesion = 1 + Math.max(0, spec.mass - 1.0) * (spec.gripTack - 1.0) * 0.16;

      let forceX = 0;
      let forceZ = 0;
      let torqueY = 0;

      // Pass 2: exact Stribeck (static-to-kinetic) anisotropic Coulomb friction per zone
      for (let i = 0; i < zones.length; i++) {
        const wLive = this.tmpZoneActive[i];
        if (wLive <= 0) continue;

        const zn = zones[i];
        const rx = this.tmpZoneRx[i];
        const rz = this.tmpZoneRz[i];
        const normalZ = totalNormal * (wLive * normFactor);

        const zvx = v.x + w.y * rz;
        const zvz = v.z - w.y * rx;
        const zSpd = Math.hypot(zvx, zvz);
        if (zSpd < 1e-4) continue;

        // Stribeck curve: high-tack rubber grips bite sharply as speed drops (< 4.5 u/s)
        const stribeck = 1 + (zn.tack - 1) * Math.exp(-Math.pow(zSpd / 3.8, 1.4));
        // Subtle elastomer lip-bite right at the edge of the wooden bench
        const lipBoost =
          this.tmpZoneEdge[i] > 0 && zn.mu >= 0.55
            ? 1 + this.tmpZoneEdge[i] * (zn.mu - 0.45) * 0.72
            : 1;

        const muZone = zn.mu * stribeck * (zn.isGrip ? weightAdhesion : 1.0) * lipBoost * this.surface.friction;
        const muEffAlong = muZone * 0.65;
        // Rubber grips resist rolling/lateral slip far more strongly than hard glossy barrels
        const muEffSide =
          muZone *
          (zn.isGrip
            ? 0.62 + spec.rollingResistance * 0.22
            : 0.44 + spec.rollingResistance * 0.22);

        const vAlong = zvx * hax + zvz * haz;
        const vSide = zvx * sx + zvz * sz;
        const maxFAlong = muEffAlong * normalZ;
        const maxFSide = muEffSide * normalZ;

        const smooth = zSpd / (zSpd + 0.14);
        const fx = (-hax * (vAlong / zSpd) * maxFAlong - sx * (vSide / zSpd) * maxFSide) * smooth;
        const fz = (-haz * (vAlong / zSpd) * maxFAlong - sz * (vSide / zSpd) * maxFSide) * smooth;

        forceX += fx;
        forceZ += fz;
        // Asymmetric friction torque: a tacky rubber grip anchors its end and swings the cap around!
        torqueY += rz * fx - rx * fz;
      }

      v.x += (forceX / spec.mass) * dt;
      v.z += (forceZ / spec.mass) * dt;
      w.y += torqueY * body.invInertia.y * dt * 1.18;

      // Light air drag (lighter pens experience slightly higher drag-to-mass ratio)
      const airDrag = Math.exp(-(0.18 * this.surface.damping / Math.pow(spec.mass, 0.35)) * dt);
      v.x *= airDrag;
      v.z *= airDrag;

      // Barrel rolling coupling (suppressed by high rolling resistance & rapid helicopter spin)
      const vSideCom = v.x * sx + v.z * sz;
      const rAvg = (spec.barrelRadius + spec.capRadius) * 0.5;
      const yawSuppress = 1 / (1 + Math.abs(w.y) * 0.45);
      const rollFreedom = Math.max(0.16, 0.46 - spec.rollingResistance * 0.26);
      const targetRoll = Math.max(-9.5, Math.min(9.5, (vSideCom / rAvg) * rollFreedom * yawSuppress));
      const currRoll = w.dot(this.tmpWorldAxis);
      const coupleRate = spec.facets === 6 ? 2.8 : 5.6;
      const rollDelta = (targetRoll - currRoll) * (1 - Math.exp(-coupleRate * dt));
      w.x += ax * rollDelta;
      w.y += ay * rollDelta;
      w.z += az * rollDelta;

      // Pocket-clip drag when clip rolls underneath to scrape the wood
      body.quaternion.vmult(this.tmpLocalY, this.tmpWorldUp);
      if (this.tmpWorldUp.y < -0.7) {
        const clipBrake = Math.exp(-0.95 * dt);
        v.x *= clipBrake;
        v.z *= clipBrake;
      }

      // Hexagonal / octagonal facet detent torque (Link Ocean Gel snaps cleanly onto flat sides)
      if (spec.facets > 0 && spec.facetTorque > 0) {
        const upY = this.tmpWorldUp.y;
        const sideCross = az * this.tmpWorldUp.x - ax * this.tmpWorldUp.z;
        const rollAngle = Math.atan2(sideCross, upY);
        const detent = -Math.sin(rollAngle * spec.facets) * spec.facetTorque * spec.mass * 28;
        this.tmpTorque.copy(this.tmpWorldAxis).scale(detent, this.tmpTorque);
        body.torque.vadd(this.tmpTorque, body.torque);
      }

      // Static-friction rest lock when CoM is safely inside desk (higher threshold for tacky rubber grips!)
      const safelyInside = Math.abs(p.x) < halfW - 0.28 && Math.abs(p.z) < halfD - 0.28;
      if (safelyInside) {
        const horizSpeed = Math.hypot(v.x, v.z);
        const angSpeed = w.length();
        const lockVel = 0.22 + (spec.gripTack - 1.0) * 0.22;
        if (horizSpeed < lockVel && Math.abs(v.y) < 0.22 && angSpeed < 0.58) {
          const settle = Math.exp(-(9 + (spec.gripTack - 1) * 10) * dt);
          v.x *= settle;
          v.z *= settle;
          w.scale(settle, w);
        }
      }
    }
  }

  public areAlivePensSettled(): boolean {
    const halfW = this.arena.width * 0.5;
    const halfD = this.arena.depth * 0.5;
    for (const entry of this.pens.values()) {
      if (!entry.alive) continue;
      const p = entry.body.position;
      const v = entry.body.velocity;
      const w = entry.body.angularVelocity;

      if (Math.abs(p.x) > halfW - 0.08 || Math.abs(p.z) > halfD - 0.08) return false;
      if (p.y < 0.08 || p.y > Math.max(entry.spec.capRadius, entry.spec.gripRadius) + 0.55) return false;
      if (v.length() > 0.16) return false;
      if (w.length() > 0.28) return false;
    }
    return true;
  }

  public getSnapshots(): PenBodySnapshot[] {
    const list: PenBodySnapshot[] = [];
    for (const e of this.pens.values()) {
      const p = e.body.position;
      const q = e.body.quaternion;
      const v = e.body.velocity;
      const w = e.body.angularVelocity;
      list.push({
        id: e.id,
        px: Number(p.x.toFixed(4)),
        py: Number(p.y.toFixed(4)),
        pz: Number(p.z.toFixed(4)),
        qx: Number(q.x.toFixed(4)),
        qy: Number(q.y.toFixed(4)),
        qz: Number(q.z.toFixed(4)),
        qw: Number(q.w.toFixed(4)),
        vx: Number(v.x.toFixed(3)),
        vy: Number(v.y.toFixed(3)),
        vz: Number(v.z.toFixed(3)),
        wx: Number(w.x.toFixed(3)),
        wy: Number(w.y.toFixed(3)),
        wz: Number(w.z.toFixed(3)),
        alive: e.alive,
        teetering: e.teetering,
      });
    }
    return list;
  }

  public applySnapshots(snaps: PenBodySnapshot[], snapHard = false): void {
    for (const s of snaps) {
      const e = this.pens.get(s.id);
      if (!e) continue;
      e.alive = s.alive;
      e.teetering = s.teetering;
      if (snapHard) {
        e.body.position.set(s.px, s.py, s.pz);
        e.body.quaternion.set(s.qx, s.qy, s.qz, s.qw);
        e.body.velocity.set(s.vx, s.vy, s.vz);
        e.body.angularVelocity.set(s.wx, s.wy, s.wz);
      } else {
        e.body.position.x += (s.px - e.body.position.x) * 0.55;
        e.body.position.y += (s.py - e.body.position.y) * 0.55;
        e.body.position.z += (s.pz - e.body.position.z) * 0.55;
        const targetQ = new CANNON.Quaternion(s.qx, s.qy, s.qz, s.qw);
        e.body.quaternion.slerp(targetQ, 0.55, e.body.quaternion);
        e.body.velocity.set(s.vx, s.vy, s.vz);
        e.body.angularVelocity.set(s.wx, s.wy, s.wz);
      }
    }
  }

  public dispose(): void {
    this.pens.clear();
    this.bodyMeta.clear();
  }
}
