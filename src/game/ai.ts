import { ArenaSpec, Difficulty, FighterSlot, FlickCommand } from './types';
import { computeEffectiveGripMu, PenPhysicsWorld } from './physics';

interface Vec2 {
  x: number;
  z: number;
}

function distToNearestEdge(x: number, z: number, halfW: number, halfD: number): number {
  return Math.min(halfW - Math.abs(x), halfD - Math.abs(z));
}

function nearestEdgeOutNormal(x: number, z: number, halfW: number, halfD: number): Vec2 {
  const dEast = halfW - x;
  const dWest = halfW + x;
  const dSouth = halfD - z;
  const dNorth = halfD + z;
  const min = Math.min(dEast, dWest, dSouth, dNorth);
  if (min === dEast) return { x: 1, z: 0 };
  if (min === dWest) return { x: -1, z: 0 };
  if (min === dSouth) return { x: 0, z: 1 };
  return { x: 0, z: -1 };
}

function segmentPointDist(ax: number, az: number, bx: number, bz: number, px: number, pz: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-5) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

export function computeAIShot(
  fighter: FighterSlot,
  allFighters: FighterSlot[],
  physics: PenPhysicsWorld,
  arena: ArenaSpec,
  difficulty: Difficulty,
  surfaceFriction = 1
): FlickCommand {
  const selfEntry = physics.pens.get(fighter.id);
  if (!selfEntry) {
    return { penId: fighter.id, strikeFrac: 0, dirX: -1, dirZ: 0, power: 0.4, hop: false };
  }

  const halfW = arena.width * 0.5;
  const halfD = arena.depth * 0.5;
  const sx = selfEntry.body.position.x;
  const sz = selfEntry.body.position.z;
  const selfSpec = selfEntry.spec;
  const selfMu = computeEffectiveGripMu(selfSpec);

  const enemies = allFighters
    .filter((f) => f.team !== fighter.team && f.alive)
    .map((f) => ({ slot: f, entry: physics.pens.get(f.id)! }))
    .filter((item) => item.entry && item.entry.alive);

  const allies = allFighters
    .filter((f) => f.team === fighter.team && f.id !== fighter.id && f.alive)
    .map((f) => physics.pens.get(f.id)!)
    .filter((e) => e && e.alive);

  if (enemies.length === 0) {
    return { penId: fighter.id, strikeFrac: 0, dirX: -Math.sign(sx || 1), dirZ: 0, power: 0.35, hop: false };
  }

  // Self-preservation when teetering on the desk edge
  const selfEdgeDist = distToNearestEdge(sx, sz, halfW, halfD);
  if (selfEdgeDist < 1.35) {
    const toCenterX = -sx;
    const toCenterZ = -sz;
    const cLen = Math.hypot(toCenterX, toCenterZ) || 1;
    let bestInward: { dx: number; dz: number; dist: number } | null = null;
    for (const en of enemies) {
      const ex = en.entry.body.position.x;
      const ez = en.entry.body.position.z;
      const dx = ex - sx;
      const dz = ez - sz;
      const d = Math.hypot(dx, dz) || 1;
      const dot = (dx / d) * (toCenterX / cLen) + (dz / d) * (toCenterZ / cLen);
      if (dot > 0.45 && (!bestInward || d < bestInward.dist)) {
        bestInward = { dx: dx / d, dz: dz / d, dist: d };
      }
    }
    if (!bestInward && Math.random() < (difficulty === 'hard' ? 0.92 : difficulty === 'medium' ? 0.72 : 0.45)) {
      const recPower = Math.min(0.65, 0.32 + selfMu * 0.32 + (selfSpec.mass - 1) * 0.08);
      return {
        penId: fighter.id,
        strikeFrac: (Math.random() - 0.5) * 0.12,
        dirX: toCenterX / cLen,
        dirZ: toCenterZ / cLen,
        power: recPower,
        hop: false,
      };
    }
  }

  // Score each enemy target (factoring distance, edge proximity, and weight advantage!)
  let bestTarget = enemies[0];
  let bestScore = -Infinity;
  let bestAimPoint: Vec2 = { x: enemies[0].entry.body.position.x, z: enemies[0].entry.body.position.z };

  for (const en of enemies) {
    const ex = en.entry.body.position.x;
    const ez = en.entry.body.position.z;
    const dist = Math.hypot(ex - sx, ez - sz);
    const enemyEdgeDist = distToNearestEdge(ex, ez, halfW, halfD);
    const outNormal = nearestEdgeOutNormal(ex, ez, halfW, halfD);

    const aimOffset = difficulty === 'hard' ? 0.55 : difficulty === 'medium' ? 0.32 : 0.1;
    const tx = ex - outNormal.x * aimOffset;
    const tz = ez - outNormal.z * aimOffset;

    const dx = (ex - sx) / (dist || 1);
    const dz = (ez - sz) / (dist || 1);
    const alignmentWithKO = dx * outNormal.x + dz * outNormal.z;

    let score = 0;
    score += Math.max(0, 8 - enemyEdgeDist) * 3.2;
    score += Math.max(0, 20 - dist) * 0.85;
    score += alignmentWithKO * 6.5;
    // Slight preference for lighter enemies that are easier to KO!
    score += (selfSpec.mass - en.entry.spec.mass) * 1.8;

    for (const ally of allies) {
      const ad = segmentPointDist(sx, sz, ex, ez, ally.body.position.x, ally.body.position.z);
      if (ad < 2.2) score -= 18;
    }

    for (const obs of arena.obstacles) {
      const od = segmentPointDist(sx, sz, ex, ez, obs.x, obs.z);
      const rad = Math.max(obs.width, obs.depth) * 0.48;
      if (od < rad + 0.6) score -= 10;
    }

    if (score > bestScore) {
      bestScore = score;
      bestTarget = en;
      bestAimPoint = { x: tx, z: tz };
    }
  }

  const ex = bestTarget.entry.body.position.x;
  const ez = bestTarget.entry.body.position.z;
  const dist = Math.hypot(bestAimPoint.x - sx, bestAimPoint.z - sz) || 1;
  let angle = Math.atan2(bestAimPoint.z - sz, bestAimPoint.x - sx);

  let hop = false;
  for (const obs of arena.obstacles) {
    const od = segmentPointDist(sx, sz, ex, ez, obs.x, obs.z);
    if (od < 1.15 && obs.kind === 'steel_ruler' && difficulty !== 'easy' && selfSpec.mass < 1.8) {
      hop = true;
    } else if (od < 1.1) {
      angle += sz > obs.z ? 0.26 : -0.26;
    }
  }

  const spread = difficulty === 'easy' ? 0.22 : difficulty === 'medium' ? 0.095 : 0.032;
  angle += (Math.random() - 0.5) * 2 * spread;

  // Calibrate power to own mass & grip friction AND target mass & grip!
  const targetMu = computeEffectiveGripMu(bestTarget.entry.spec);
  const massRatio = bestTarget.entry.spec.mass / selfSpec.mass;
  const enemyEdge = distToNearestEdge(ex, ez, halfW, halfD);
  const diffScale = difficulty === 'hard' ? 1.0 : difficulty === 'medium' ? 0.91 : 0.79;

  // High-grip or heavy pens need more pull to cross the same distance; slick light pens need finesse
  const selfTravelFactor = (selfMu - 0.26) * 0.42 + (selfSpec.mass - 1.2) * 0.11;
  const targetResist = Math.max(-0.08, (massRatio - 0.95) * 0.14) + Math.max(0, targetMu - 0.35) * 0.14;

  let power = (0.46 + (dist / 24) * 0.34 + (enemyEdge / 18) * 0.14 + selfTravelFactor + targetResist) * diffScale;
  if (enemyEdge < 2.3 && dist < 8.5) {
    // Prevent heavy-slick Paker Vector or light-slick Agani from following the target off the desk!
    const followRiskCap = 0.40 + (dist / 22) * 0.32 + Math.max(0, selfMu - 0.25) * 0.25;
    power = Math.min(power, followRiskCap);
  }
  // Table-aware power: grippier tables need a harder push, slick tables a lighter one
  power *= Math.pow(surfaceFriction, 0.5);
  const powerJitter = difficulty === 'easy' ? 0.14 : difficulty === 'medium' ? 0.075 : 0.03;
  power += (Math.random() - 0.5) * powerJitter;
  power = Math.max(0.32, Math.min(difficulty === 'hard' ? 0.97 : difficulty === 'medium' ? 0.90 : 0.78, power));

  let strikeFrac = 0;
  if (dist < 5.5 && difficulty !== 'easy' && Math.random() < 0.48) {
    strikeFrac = (Math.random() < 0.5 ? -1 : 1) * (0.24 + Math.random() * 0.14);
  } else {
    strikeFrac = (Math.random() - 0.5) * (difficulty === 'easy' ? 0.24 : 0.11);
  }

  return {
    penId: fighter.id,
    strikeFrac,
    dirX: Math.cos(angle),
    dirZ: Math.sin(angle),
    power,
    hop,
  };
}
