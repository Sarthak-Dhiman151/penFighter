import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ArenaObstacle, ArenaSpec, TableSurfaceId, TableSurfaceSpec } from './types';
import { createSurfaceTextures } from './surfaceTextures';
import { LIP_HEIGHT, LIP_THICKNESS } from './surfaces';
import {
  createChalkboardTexture,
  createDeskWoodTextures,
  createEraserTexture,
  createSteelRulerTexture,
  createTerrazzoFloorTexture,
} from './textures';

export interface BuiltArena {
  group: THREE.Group;
  edgeGlows: {
    north: THREE.Mesh; // -Z
    south: THREE.Mesh; // +Z
    west: THREE.Mesh; // -X
    east: THREE.Mesh; // +X
  };
}

let cachedWoodTex: ReturnType<typeof createDeskWoodTextures> | null = null;
let cachedRulerTex: THREE.CanvasTexture | null = null;
let cachedEraserRB: THREE.CanvasTexture | null = null;
let cachedEraserWB: THREE.CanvasTexture | null = null;

function getWoodTex() {
  if (!cachedWoodTex) cachedWoodTex = createDeskWoodTextures();
  return cachedWoodTex;
}

/**
 * Builds the static sunlit Indian classroom background (walls, chalkboard, window, floor, dust motes).
 */
export function buildClassroomBackdrop(): {
  group: THREE.Group;
  dustPoints: THREE.Points;
  floorY: number;
} {
  const group = new THREE.Group();
  group.name = 'classroom_backdrop';

  const floorY = -14.2;

  // Terrazzo mosaic classroom floor
  const floorTex = createTerrazzoFloorTexture();
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.72,
    metalness: 0.04,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = floorY;
  floor.receiveShadow = true;
  group.add(floor);

  // Back wall (warm sunlit cream-ochre Indian school plaster + muted dark-green wainscoting)
  const backZ = -40;
  const upperWallMat = new THREE.MeshStandardMaterial({
    color: 0xe6d6b8,
    roughness: 0.92,
  });
  const wainscotMat = new THREE.MeshStandardMaterial({
    color: 0x3b5848,
    roughness: 0.82,
  });
  const backUpper = new THREE.Mesh(new THREE.PlaneGeometry(180, 52), upperWallMat);
  backUpper.position.set(0, floorY + 26, backZ);
  group.add(backUpper);

  const backLower = new THREE.Mesh(new THREE.PlaneGeometry(180, 14), wainscotMat);
  backLower.position.set(0, floorY + 7, backZ + 0.08);
  group.add(backLower);

  // Wooden dado rail
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.65 });
  const dado = new THREE.Mesh(new THREE.BoxGeometry(180, 0.55, 0.45), darkWoodMat);
  dado.position.set(0, floorY + 14.1, backZ + 0.18);
  group.add(dado);

  // Distant green chalkboard with physics torque sketch
  const boardTex = createChalkboardTexture();
  const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(42, 17.5, 0.6), darkWoodMat);
  boardFrame.position.set(4, floorY + 24.5, backZ + 0.35);
  group.add(boardFrame);

  const boardFace = new THREE.Mesh(
    new THREE.PlaneGeometry(40.2, 15.8),
    new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.88 })
  );
  boardFace.position.set(4, floorY + 24.5, backZ + 0.68);
  group.add(boardFace);

  // Chalk ledge with tiny chalk sticks & duster
  const ledge = new THREE.Mesh(new THREE.BoxGeometry(42.4, 0.5, 1.3), darkWoodMat);
  ledge.position.set(4, floorY + 15.8, backZ + 0.9);
  group.add(ledge);

  // Left sunlit wall with tall grilled classroom windows
  const leftX = -46;
  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(140, 52), upperWallMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(leftX, floorY + 26, 0);
  group.add(leftWall);

  const leftLower = new THREE.Mesh(new THREE.PlaneGeometry(140, 14), wainscotMat);
  leftLower.rotation.y = Math.PI / 2;
  leftLower.position.set(leftX + 0.08, floorY + 7, 0);
  group.add(leftLower);

  // Glowing golden afternoon sky window panes
  const skyPaneMat = new THREE.MeshBasicMaterial({ color: 0xfff3d4 });
  const barMat = new THREE.MeshStandardMaterial({ color: 0x2c3630, metalness: 0.4, roughness: 0.55 });
  for (const wz of [-16, 4]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.8, 19, 14.5), darkWoodMat);
    frame.position.set(leftX + 0.3, floorY + 25.5, wz);
    group.add(frame);

    const pane = new THREE.Mesh(new THREE.PlaneGeometry(13.2, 17.6), skyPaneMat);
    pane.rotation.y = Math.PI / 2;
    pane.position.set(leftX + 0.72, floorY + 25.5, wz);
    group.add(pane);

    // Classic Indian school window horizontal/vertical iron grill bars
    for (let i = -2; i <= 2; i++) {
      const vbar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 17.6, 8), barMat);
      vbar.position.set(leftX + 0.85, floorY + 25.5, wz + i * 2.4);
      group.add(vbar);
    }
    for (let j = -1; j <= 1; j++) {
      const hbar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 13.2), barMat);
      hbar.position.set(leftX + 0.85, floorY + 25.5 + j * 4.5, wz);
      group.add(hbar);
    }
  }

  // Right side subtle warm wall to avoid empty horizon when orbiting
  const rightWall = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 52),
    new THREE.MeshStandardMaterial({ color: 0xd9c7a6, roughness: 0.94 })
  );
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(54, floorY + 26, 0);
  group.add(rightWall);

  // Adjacent out-of-way student bench silhouette in the background for spatial depth
  const bgDeskMat = new THREE.MeshStandardMaterial({ color: 0x996b3d, roughness: 0.72 });
  const bgFrameMat = new THREE.MeshStandardMaterial({ color: 0x2a3b32, roughness: 0.65 });
  for (const bx of [-18, 19]) {
    const bgTop = new THREE.Mesh(new THREE.BoxGeometry(24, 1.0, 13), bgDeskMat);
    bgTop.position.set(bx, -0.6, -25);
    bgTop.receiveShadow = true;
    group.add(bgTop);

    for (const lx of [-10.5, 10.5]) {
      for (const lz of [-5.2, 5.2]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.75, 13.2, 0.75), bgFrameMat);
        leg.position.set(bx + lx, -7.5, -25 + lz);
        group.add(leg);
      }
    }
  }

  // Soft warm afternoon diagonal sunbeam shafts drifting from left window (additive subtle glow)
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffe6a8,
    transparent: true,
    opacity: 0.032,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  for (let i = 0; i < 2; i++) {
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(52, 9), beamMat);
    beam.position.set(-22, 6.5 - i * 1.5, -14 + i * 18);
    beam.rotation.z = -0.42;
    beam.rotation.y = 0.16;
    group.add(beam);
  }

  // Gentle floating sunlit chalk-dust motes
  const moteCount = 90;
  const positions = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 44;
    positions[i * 3 + 1] = 0.8 + Math.random() * 14;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 30;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xfff3d1,
    size: 0.14,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  group.add(dustPoints);

  return { group, dustPoints, floorY };
}

/**
 * Builds one realistic stationery obstacle placed on the desk.
 */
function buildObstacleMesh(obs: ArenaObstacle): THREE.Group {
  const g = new THREE.Group();
  g.position.set(obs.x, obs.height * 0.5, obs.z);
  g.rotation.y = obs.rotationY;

  if (obs.kind === 'eraser_redblue' || obs.kind === 'eraser_whiteblue') {
    const isRB = obs.kind === 'eraser_redblue';
    if (isRB && !cachedEraserRB) cachedEraserRB = createEraserTexture('redblue');
    if (!isRB && !cachedEraserWB) cachedEraserWB = createEraserTexture('whiteblue');
    const topTex = isRB ? cachedEraserRB! : cachedEraserWB!;

    const sideMatLeft = new THREE.MeshStandardMaterial({
      color: isRB ? 0xc94a46 : 0xf4f2eb,
      roughness: 0.88,
    });
    const sideMatRight = new THREE.MeshStandardMaterial({
      color: isRB ? 0x356499 : 0x1d4ed8,
      roughness: 0.86,
    });
    const topMat = new THREE.MeshStandardMaterial({
      map: topTex,
      roughness: 0.85,
    });
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width, obs.height, obs.depth),
      [sideMatRight, sideMatLeft, topMat, topMat, topMat, topMat]
    );
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
  } else if (obs.kind === 'steel_ruler') {
    if (!cachedRulerTex) cachedRulerTex = createSteelRulerTexture();
    const steelEdge = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.88,
      roughness: 0.24,
    });
    const topMat = new THREE.MeshStandardMaterial({
      map: cachedRulerTex,
      metalness: 0.78,
      roughness: 0.26,
    });
    const ruler = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width, obs.height, obs.depth),
      [steelEdge, steelEdge, topMat, steelEdge, steelEdge, steelEdge]
    );
    ruler.castShadow = true;
    ruler.receiveShadow = true;
    g.add(ruler);
  } else {
    // Classic bright-blue plastic wedge pencil sharpener with steel blade & brass screw!
    const plasticMat = new THREE.MeshPhysicalMaterial({
      color: 0x059669,
      roughness: 0.22,
      clearcoat: 0.8,
    });
    const body = new THREE.Mesh(
      new RoundedBoxGeometry(obs.width, obs.height, obs.depth, 3, 0.12),
      plasticMat
    );
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Recessed steel blade on top
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(obs.width * 0.72, 0.06, obs.depth * 0.36),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.95, roughness: 0.15 })
    );
    blade.position.set(0, obs.height * 0.5 + 0.01, 0.06);
    blade.rotation.y = 0.12;
    g.add(blade);

    // Small screw head
    const screw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.09, 14),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.9, roughness: 0.25 })
    );
    screw.position.set(0.08, obs.height * 0.5 + 0.03, 0.08);
    g.add(screw);

    // Pencil entry hole on side
    const hole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.06, 18),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 })
    );
    hole.rotation.z = Math.PI / 2;
    hole.position.set(-obs.width * 0.5 - 0.005, 0, 0);
    g.add(hole);
  }

  return g;
}

/**
 * Builds the playable teakwood school desk bench with exact top surface at Y = 0.
 */
const surfaceTexCache = new Map<TableSurfaceId, { map: THREE.Texture; bumpMap: THREE.Texture; roughnessMap?: THREE.Texture | null }>();

function getSurfaceTextures(surface: TableSurfaceSpec) {
  let t = surfaceTexCache.get(surface.id);
  if (!t) {
    t = surface.id === 'teak' ? getWoodTex() : createSurfaceTextures(surface.id);
    surfaceTexCache.set(surface.id, t);
  }
  return t;
}

export function buildArenaDesk(arena: ArenaSpec, floorY: number, surface: TableSurfaceSpec): BuiltArena {
  const group = new THREE.Group();
  group.name = `arena_${arena.id}`;

  const { width: W, depth: D, thickness: T } = arena;
  const tex = getSurfaceTextures(surface);

  // Tabletop material is driven by the chosen table surface (top surface strictly at Y = 0.0!)
  const topMat = new THREE.MeshPhysicalMaterial({
    map: tex.map,
    bumpMap: tex.bumpMap,
    bumpScale: surface.bumpScale,
    roughnessMap: tex.roughnessMap ?? null,
    roughness: surface.roughness,
    metalness: surface.metalness,
    clearcoat: surface.clearcoat,
    clearcoatRoughness: surface.clearcoatRoughness,
    transparent: surface.transparent,
    opacity: surface.opacity,
    depthWrite: !surface.transparent,
  });
  const sideWoodMat = new THREE.MeshStandardMaterial({
    color: surface.edgeColor,
    roughness: 0.68,
    transparent: surface.transparent,
    opacity: surface.opacity,
  });
  const bevelTrimMat = new THREE.MeshStandardMaterial({
    color: surface.edgeColor,
    roughness: 0.58,
  });

  // Crisp tabletop box matching exact physics collider bounds [-W/2..W/2, -T..0, -D/2..D/2]
  const tabletop = new THREE.Mesh(
    new THREE.BoxGeometry(W, T, D),
    [sideWoodMat, sideWoodMat, topMat, sideWoodMat, sideWoodMat, sideWoodMat]
  );
  tabletop.position.set(0, -T * 0.5, 0);
  tabletop.receiveShadow = true;
  tabletop.castShadow = true;
  group.add(tabletop);

  // Subtle decorative chamfered hardwood banding right below the edge lip (never raises Y above 0)
  const trimH = 0.28;
  const trimThick = 0.14;
  const frontTrim = new THREE.Mesh(new THREE.BoxGeometry(W + 0.14, trimH, trimThick), bevelTrimMat);
  frontTrim.position.set(0, -trimH * 0.5 - 0.02, D * 0.5 + trimThick * 0.2);
  const backTrim = frontTrim.clone();
  backTrim.position.z = -(D * 0.5 + trimThick * 0.2);
  const leftTrim = new THREE.Mesh(new THREE.BoxGeometry(trimThick, trimH, D + 0.14), bevelTrimMat);
  leftTrim.position.set(-(W * 0.5 + trimThick * 0.2), -trimH * 0.5 - 0.02, 0);
  const rightTrim = leftTrim.clone();
  rightTrim.position.x = W * 0.5 + trimThick * 0.2;
  group.add(frontTrim, backTrim, leftTrim, rightTrim);

  // Under-desk wooden apron & classic Indian school book cubby shelf
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x24382e, // Classic dark green painted school bench frame
    metalness: 0.45,
    roughness: 0.52,
  });
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x6f431f,
    roughness: 0.76,
  });

  const shelfY = -4.2;
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(W - 2.2, 0.45, D - 2.2), apronMat);
  shelf.position.set(0, shelfY, 0);
  shelf.castShadow = true;
  shelf.receiveShadow = true;
  group.add(shelf);

  const backPanel = new THREE.Mesh(new THREE.BoxGeometry(W - 2.2, 3.3, 0.4), apronMat);
  backPanel.position.set(0, -2.55, -(D * 0.5 - 1.3));
  group.add(backPanel);

  // Stack of ruled notebooks resting neatly inside the lower book shelf
  const bookColors = [0x1d4ed8, 0xb91c1c, 0x0f766e, 0xd97706];
  const paperEdgeMat = new THREE.MeshStandardMaterial({ color: 0xf4efe3, roughness: 0.85 });
  for (let i = 0; i < 3; i++) {
    const coverMat = new THREE.MeshStandardMaterial({ color: bookColors[i], roughness: 0.55 });
    const book = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 0.46, 5.2),
      [paperEdgeMat, coverMat, coverMat, coverMat, paperEdgeMat, paperEdgeMat]
    );
    book.position.set(-5.8 + i * 0.35, shelfY + 0.46 + i * 0.48, 1.4 - i * 0.2);
    book.rotation.y = 0.08 * (i - 1);
    group.add(book);
  }

  // Tubular dark-green iron desk legs reaching cleanly down to the terrazzo floor
  const legH = Math.abs(floorY) - T;
  const legGeo = new THREE.BoxGeometry(0.85, legH, 0.85);
  const lx = W * 0.5 - 1.35;
  const lz = D * 0.5 - 1.35;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, ironMat);
      leg.position.set(sx * lx, -T - legH * 0.5, sz * lz);
      leg.castShadow = true;
      group.add(leg);
    }
    // Side stretcher bar
    const stretcher = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, lz * 2), ironMat);
    stretcher.position.set(sx * lx, floorY + 2.6, 0);
    group.add(stretcher);
  }
  // Footrest cross-bar
  const footrest = new THREE.Mesh(new THREE.BoxGeometry(lx * 2, 0.55, 0.55), ironMat);
  footrest.position.set(0, floorY + 2.6, -lz + 1.4);
  group.add(footrest);

  // Subtle edge-teeter warning strips lying flush on the 4 borders (opacity 0 unless a pen is on that edge!)
  const makeGlow = (w: number, d: number, x: number, z: number) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.015, z);
    group.add(m);
    return m;
  };
  const stripW = 0.55;
  const edgeGlows = {
    north: makeGlow(W, stripW, 0, -D * 0.5 + stripW * 0.5),
    south: makeGlow(W, stripW, 0, D * 0.5 - stripW * 0.5),
    west: makeGlow(stripW, D, -W * 0.5 + stripW * 0.5, 0),
    east: makeGlow(stripW, D, W * 0.5 - stripW * 0.5, 0),
  };

  // Raised frame rim (Cork Board): matches the physics rebound walls exactly
  if (surface.lip) {
    const t = LIP_THICKNESS;
    const rimMat = new THREE.MeshStandardMaterial({ color: surface.edgeColor, roughness: 0.6 });
    const rims: Array<[number, number, number, number]> = [
      [W + t * 2, LIP_HEIGHT, t, 0],
      [W + t * 2, LIP_HEIGHT, t, 1],
      [t, LIP_HEIGHT, D, 2],
      [t, LIP_HEIGHT, D, 3],
    ];
    for (const [sx, sy, sz, side] of rims) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), rimMat);
      rim.castShadow = true;
      rim.receiveShadow = true;
      if (side === 0) rim.position.set(0, LIP_HEIGHT / 2, -(D / 2 + t / 2));
      if (side === 1) rim.position.set(0, LIP_HEIGHT / 2, D / 2 + t / 2);
      if (side === 2) rim.position.set(-(W / 2 + t / 2), LIP_HEIGHT / 2, 0);
      if (side === 3) rim.position.set(W / 2 + t / 2, LIP_HEIGHT / 2, 0);
      group.add(rim);
    }
  }

  // Arena obstacle stationery props
  for (const obs of arena.obstacles) {
    group.add(buildObstacleMesh(obs));
  }

  return { group, edgeGlows };
}
