/**
 * Evidence for the broadphase decision in src/game/physics.ts:
 * cannon-es's SAPBroadphase is NOT equivalent to NaiveBroadphase — it drops
 * genuinely overlapping pairs. Run with: npx tsx scripts/findings/sap-vs-naive.ts
 *
 * Why: SAPBroadphase sorts bodies by aabb.lowerBound.{x,y,z} (see insertionSort*)
 * but its early exit, checkBounds(), tests position +/- boundingRadius. The break
 * can therefore fire before the sort order guarantees every remaining body has
 * been considered, and overlapping pairs are lost.
 */
import * as CANNON from 'cannon-es';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const key = (a: CANNON.Body, b: CANNON.Body) => (a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`);

function pairs(bp: CANNON.Broadphase, w: CANNON.World, p1: CANNON.Body[], p2: CANNON.Body[]): Set<string> {
  p1.length = 0;
  p2.length = 0;
  bp.collisionPairs(w, p1, p2);
  const out = new Set<string>();
  for (let i = 0; i < p1.length; i++) out.add(key(p1[i], p2[i]));
  return out;
}

const rng = mulberry32(0xc0ffee);
const p1: CANNON.Body[] = [];
const p2: CANNON.Body[] = [];
let layoutsDiffering = 0;
let sapMissing = 0;
let sapExtra = 0;
let totalPairs = 0;

for (let L = 0; L < 400; L++) {
  const world = new CANNON.World();
  const naive = new CANNON.NaiveBroadphase();
  world.broadphase = naive;

  for (let i = 0; i < 18; i++) {
    const isStatic = i < 3;
    const s = 0.4 + rng() * 1.6;
    const shape =
      i % 3 === 0
        ? new CANNON.Box(new CANNON.Vec3(s, s * 0.6, s))
        : i % 3 === 1
          ? new CANNON.Sphere(s * 0.7)
          : new CANNON.Cylinder(s * 0.3, s * 0.3, s * 2, 8);
    const body = new CANNON.Body({ mass: isStatic ? 0 : 0.4 + rng() * 4, shape });
    body.position.set(-12 + rng() * 24, -1 + rng() * 10, -8 + rng() * 16);
    world.addBody(body);
  }

  const sap = new CANNON.SAPBroadphase(world);
  sap.dirty = true;
  for (const b of world.bodies) b.aabbNeedsUpdate = true;

  const n = pairs(naive, world, p1, p2);
  const s = pairs(sap, world, p1, p2);
  totalPairs += n.size;

  const missing = [...n].filter((k) => !s.has(k)).length;
  const extra = [...s].filter((k) => !n.has(k)).length;
  if (missing || extra) layoutsDiffering++;
  sapMissing += missing;
  sapExtra += extra;
}

console.log(`layouts compared:            400 (18 bodies each, ${totalPairs} pairs total)`);
console.log(`layouts where they differ:   ${layoutsDiffering}`);
console.log(`pairs SAP MISSES:            ${sapMissing}   <-- lost collisions`);
console.log(`pairs SAP ADDS:              ${sapExtra}`);
console.log(
  sapMissing > 0
    ? '\nCONCLUSION: do not use SAPBroadphase here — it silently drops collisions.'
    : '\nNo divergence measured; re-check before relying on either broadphase.'
);
