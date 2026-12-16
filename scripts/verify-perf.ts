/**
 * Headless verification + benchmark for the performance work.
 *
 *   npm test          # npx tsx scripts/verify-perf.ts
 *
 * Guards three things that are easy to break silently:
 *
 *   1. PenPhysicsWorld must keep NaiveBroadphase. SAPBroadphase in cannon-es
 *      sorts by AABB lower bound but early-exits on bounding spheres, so it can
 *      drop genuinely overlapping pairs — measured at 9 lost pairs over 400
 *      random layouts by scripts/findings/sap-vs-naive.ts. See physics.ts.
 *   2. buildPenMesh caches a prototype per pen and returns Object3D.clone().
 *      clone() must keep sharing geometry and material, or every clone allocates
 *      fresh GPU buffers and recompiles shaders — the exact hitch we removed.
 *   3. Pens must come to rest on the desk without tunneling through it.
 *
 * It also prints physics cost per frame so a regression is visible at a glance.
 */
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { FIXED_DT, PenPhysicsWorld } from '../src/game/physics';
import { ARENA_MAP, PEN_MAP } from '../src/game/pensData';
import { TABLE_MAP } from '../src/game/surfaces';
import { PenBarrelStyle } from '../src/game/types';

let failures = 0;
function check(ok: boolean, label: string, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failures++;
}

// ---------------------------------------------------------------------------
// 1. Broadphase guard
// ---------------------------------------------------------------------------
function testBroadphaseIsNaive(): void {
  const pw = new PenPhysicsWorld(ARENA_MAP.classic_bench, -14.2, TABLE_MAP.teak);
  check(
    pw.world.broadphase instanceof CANNON.NaiveBroadphase,
    'physics still uses NaiveBroadphase (SAPBroadphase drops collision pairs)',
    pw.world.broadphase.constructor.name
  );
}

// ---------------------------------------------------------------------------
// 2. Object3D.clone() must share geometry and material
// ---------------------------------------------------------------------------
function testCloneSharesResources(): void {
  const root = new THREE.Group();
  const geo = new THREE.BoxGeometry(1, 2, 3);
  const mat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
  root.add(new THREE.Mesh(geo, mat));

  const child = new THREE.Group();
  const childGeo = new THREE.SphereGeometry(1, 8, 8);
  child.add(new THREE.Mesh(childGeo, new THREE.MeshBasicMaterial()));
  root.add(child);

  const clone = root.clone();
  const cloneMesh = clone.children[0] as THREE.Mesh;
  const cloneChild = clone.children[1] as THREE.Group;
  const cloneGrandchild = cloneChild.children[0] as THREE.Mesh;

  check(clone !== root && clone.children[0] !== root.children[0], 'clone() returns distinct Object3Ds');
  check(cloneMesh.geometry === geo, 'clone() shares geometry by reference (no new GPU buffers)');
  check(cloneMesh.material === mat, 'clone() shares material by reference (no shader recompile)');
  check(
    cloneChild !== child && cloneGrandchild !== child.children[0],
    'clone() still gives each nested node its own Object3D'
  );

  // Transforms are per-instance — two pens of the same type can be posed apart.
  clone.position.set(5, 0, 0);
  cloneMesh.rotation.y = 1.2;
  check(
    root.position.x === 0 && (root.children[0] as THREE.Mesh).rotation.y === 0,
    'transforms on a clone never leak back to the prototype'
  );
}

// ---------------------------------------------------------------------------
// 3. Real desk: pens rest on the surface, no tunneling, and it settles
// ---------------------------------------------------------------------------
function testDesk(): { msPerFrame: number; minY: number; settled: boolean } {
  const penIds = Object.keys(PEN_MAP) as PenBarrelStyle[];
  const pw = new PenPhysicsWorld(ARENA_MAP.classic_bench, -14.2, TABLE_MAP.teak);

  // Pens are ~6.5 units long and the desk is 26.4 x 16.8, so lay them out on a
  // 3 x 3 grid (spacing 7.5 in x, 5.5 in z) where nothing overlaps at spawn.
  // Yaw is 0 on purpose: rotate them and neighbours poke into each other and
  // legitimately shove one another off the edge, which is correct physics but is
  // not what this test is trying to measure.
  const slots: Array<[number, number]> = [];
  for (const z of [-5.5, 0, 5.5]) for (const x of [-7.5, 0, 7.5]) slots.push([x, z]);
  slots.slice(0, 8).forEach(([x, z], i) => {
    pw.addPen(`p${i}`, PEN_MAP[penIds[i % penIds.length]], x, z, 0);
  });

  const frames = 240; // 4 s of simulation
  const substeps = 6; // exactly what a healthy 60 fps frame runs at 360 Hz
  let ms = 0;
  let minY = Infinity;

  for (let f = 0; f < frames; f++) {
    const t = performance.now();
    for (let s = 0; s < substeps; s++) pw.world.step(FIXED_DT);
    ms += performance.now() - t;
    for (const entry of pw.pens.values()) minY = Math.min(minY, entry.body.position.y);
  }

  const settled = pw.areAlivePensSettled();
  const msPerFrame = ms / frames;

  // Desk top is at Y = 0; the floor is at Y = -14.2. A pen that fell through
  // the table would dive towards the floor, so anything below -0.5 is a failure.
  check(minY > -0.5, 'no pen tunnels through the desk', `lowest pen y seen = ${minY.toFixed(3)}`);
  check(settled, 'pens come to rest (simulation still settles)', `lowest pen y = ${minY.toFixed(3)}`);
  check(
    msPerFrame < 4,
    'physics stays well inside a 16.7 ms frame budget',
    `${msPerFrame.toFixed(3)} ms/frame for 6 substeps of an 8-pen desk`
  );

  return { msPerFrame, minY, settled };
}

function main(): void {
  console.log('--- broadphase guard ---');
  testBroadphaseIsNaive();

  console.log('\n--- pen mesh cache invariant ---');
  testCloneSharesResources();

  console.log('\n--- real 8-pen desk ---');
  const desk = testDesk();

  console.log(
    `\nphysics: ${desk.msPerFrame.toFixed(3)} ms/frame (6 substeps, 8 pens) — ` +
      `${((desk.msPerFrame / 16.7) * 100).toFixed(1)}% of a 60 fps frame budget`
  );
  console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main();
