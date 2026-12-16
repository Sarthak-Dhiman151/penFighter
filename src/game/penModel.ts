import * as THREE from 'three';
import { PenBarrelStyle, PenSpec } from './types';
import { createPenBarrelTexture } from './textures';

const barrelTextureCache = new Map<PenBarrelStyle, THREE.CanvasTexture>();

function getBarrelTex(id: PenBarrelStyle): THREE.CanvasTexture {
  let tex = barrelTextureCache.get(id);
  if (!tex) {
    tex = createPenBarrelTexture(id);
    barrelTextureCache.set(id, tex);
  }
  return tex;
}

function makeCylinderX(
  rRear: number,
  rFront: number,
  x0: number,
  x1: number,
  radialSegs = 28,
  openEnded = false
): THREE.CylinderGeometry {
  const len = Math.max(0.001, x1 - x0);
  // In CylinderGeometry(radiusTop, radiusBottom, height): top is +Y, bottom is -Y.
  // After rotateZ(-PI/2), +Y maps to +X (front) and -Y maps to -X (rear).
  const geo = new THREE.CylinderGeometry(rFront, rRear, len, radialSegs, 1, openEnded);
  geo.rotateZ(-Math.PI / 2);
  geo.translate((x0 + x1) * 0.5, 0, 0);
  return geo;
}

function makeLatheX(
  profile: Array<[number, number]>, // [x, radius] from rear to front
  segments = 32
): THREE.LatheGeometry {
  // LatheGeometry uses Vector2(radius, y); rotateZ(-PI/2) maps y -> +x.
  const pts = profile.map(([x, r]) => new THREE.Vector2(Math.max(0.0005, r), x));
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.rotateZ(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function makeTorusX(
  x: number,
  radius: number,
  tube: number,
  radialSegs = 12,
  tubularSegs = 28
): THREE.TorusGeometry {
  const geo = new THREE.TorusGeometry(radius, tube, radialSegs, tubularSegs);
  geo.rotateY(Math.PI / 2);
  geo.translate(x, 0, 0);
  return geo;
}

/**
 * Builds a realistic sculpted 3D pocket clip oriented along +X, protruding outward in +Y.
 */
function buildClip(
  spec: PenSpec,
  xStart: number,
  xEnd: number,
  capR: number,
  clipMat: THREE.Material,
  accentMat?: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const h = spec.clipHeight;
  const len = xEnd - xStart;

  // Base mounting anchor bridge exiting the rear of the cap
  const mountGeo = new THREE.BoxGeometry(len * 0.14, h * 0.72, capR * 0.44);
  const mount = new THREE.Mesh(mountGeo, clipMat);
  mount.position.set(xStart + len * 0.07, capR + h * 0.24, 0);
  mount.castShadow = true;
  group.add(mount);

  if (spec.id === 'paker_vector') {
    // Iconic Parker feathered-arrow clip centered around its midpoint
    const arrowShape = new THREE.Shape();
    const halfL = len * 0.5;
    const wRear = capR * 0.34;
    const wShaft = capR * 0.14;
    const wHead = capR * 0.3;
    arrowShape.moveTo(-halfL, -wRear * 0.5);
    arrowShape.lineTo(-halfL + len * 0.22, -wRear);
    arrowShape.lineTo(-halfL + len * 0.3, -wShaft);
    arrowShape.lineTo(-halfL + len * 0.74, -wShaft * 0.85);
    arrowShape.lineTo(-halfL + len * 0.72, -wHead);
    arrowShape.lineTo(halfL + 0.04, 0);
    arrowShape.lineTo(-halfL + len * 0.72, wHead);
    arrowShape.lineTo(-halfL + len * 0.74, wShaft * 0.85);
    arrowShape.lineTo(-halfL + len * 0.3, wShaft);
    arrowShape.lineTo(-halfL + len * 0.22, wRear);
    arrowShape.lineTo(-halfL, wRear * 0.5);
    arrowShape.closePath();

    const geo = new THREE.ExtrudeGeometry(arrowShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.012,
      bevelSegments: 2,
    });
    geo.rotateX(Math.PI / 2);
    const arrow = new THREE.Mesh(geo, clipMat);
    arrow.position.set((xStart + xEnd) * 0.5, capR + h * 0.52, 0);
    arrow.rotation.z = -0.05;
    arrow.castShadow = true;
    group.add(arrow);

    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), clipMat);
    bead.position.set(xEnd - 0.08, capR + 0.055, 0);
    group.add(bead);
    return group;
  }

  if (spec.id === 'rayanolds_jetter') {
    // Iconic Reynolds Jetter springy stamped steel arched clip with distinctive teardrop cutout
    const side = new THREE.Shape();
    side.moveTo(xStart, capR - 0.02);
    side.lineTo(xStart + len * 0.08, capR + h * 0.8);
    side.lineTo(xStart + len * 0.75, capR + h * 0.58);
    side.lineTo(xEnd, capR + h * 0.16);
    side.lineTo(xEnd - len * 0.08, capR + 0.02);
    side.lineTo(xStart + len * 0.7, capR + h * 0.36);
    side.lineTo(xStart + len * 0.12, capR + h * 0.44);
    side.lineTo(xStart + len * 0.09, capR - 0.02);
    side.closePath();

    const width = capR * 0.46;
    const geo = new THREE.ExtrudeGeometry(side, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.012,
      bevelSegments: 2,
    });
    geo.translate(0, 0, -width * 0.5);
    const mesh = new THREE.Mesh(geo, clipMat);
    mesh.castShadow = true;
    group.add(mesh);

    // Embossed Reynolds shield groove on clip face
    if (accentMat) {
      const groove = new THREE.Mesh(
        new THREE.BoxGeometry(len * 0.4, 0.02, width * 0.4),
        accentMat
      );
      groove.position.set(xStart + len * 0.45, capR + h * 0.68, 0);
      groove.rotation.z = -0.06;
      group.add(groove);
    }
    return group;
  }

  if (spec.id === 'classmate_octane') {
    // Classmate Octane aerodynamic tapered knife-edge sport clip with dual speed cutouts
    const side = new THREE.Shape();
    side.moveTo(xStart, capR - 0.02);
    side.lineTo(xStart + len * 0.06, capR + h * 0.82);
    side.lineTo(xStart + len * 0.85, capR + h * 0.48);
    side.lineTo(xEnd, capR + h * 0.12);
    side.lineTo(xEnd - len * 0.06, capR + 0.02);
    side.lineTo(xStart + len * 0.78, capR + h * 0.3);
    side.lineTo(xStart + len * 0.14, capR + h * 0.46);
    side.lineTo(xStart + len * 0.1, capR - 0.02);
    side.closePath();

    const width = capR * 0.48;
    const geo = new THREE.ExtrudeGeometry(side, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.012,
      bevelSegments: 2,
    });
    geo.translate(0, 0, -width * 0.5);
    const mesh = new THREE.Mesh(geo, clipMat);
    mesh.castShadow = true;
    group.add(mesh);

    // Orange racing stripe inlaid along clip spine
    if (accentMat) {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(len * 0.52, 0.025, width * 0.34),
        accentMat
      );
      stripe.position.set(xStart + len * 0.44, capR + h * 0.66, 0);
      stripe.rotation.z = -0.065;
      group.add(stripe);
    }
    return group;
  }

  if (spec.id === 'rorito_termax') {
    // Rorito Termax angular beveled broadsword clip
    const side = new THREE.Shape();
    side.moveTo(xStart, capR - 0.02);
    side.lineTo(xStart + len * 0.05, capR + h * 0.88);
    side.lineTo(xStart + len * 0.88, capR + h * 0.62);
    side.lineTo(xEnd + 0.02, capR + h * 0.2);
    side.lineTo(xEnd - len * 0.05, capR + 0.04);
    side.lineTo(xStart + len * 0.82, capR + h * 0.38);
    side.lineTo(xStart + len * 0.12, capR + h * 0.5);
    side.lineTo(xStart + len * 0.08, capR - 0.02);
    side.closePath();

    const width = capR * 0.55;
    const geo = new THREE.ExtrudeGeometry(side, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.014,
      bevelSegments: 2,
    });
    geo.translate(0, 0, -width * 0.5);
    const mesh = new THREE.Mesh(geo, clipMat);
    mesh.castShadow = true;
    group.add(mesh);

    // Deep red central blood-groove accent
    if (accentMat) {
      const fuller = new THREE.Mesh(
        new THREE.BoxGeometry(len * 0.62, 0.024, width * 0.28),
        accentMat
      );
      fuller.position.set(xStart + len * 0.48, capR + h * 0.74, 0);
      fuller.rotation.z = -0.055;
      group.add(fuller);
    }
    return group;
  }

  if (spec.id === 'trimax_gold') {
    // Sleek angular gold-plated clip with twin beveled crown & tip rest
    const side = new THREE.Shape();
    side.moveTo(xStart, capR - 0.02);
    side.lineTo(xStart + len * 0.08, capR + h * 0.74);
    side.lineTo(xStart + len * 0.86, capR + h * 0.56);
    side.lineTo(xEnd, capR + h * 0.22);
    side.lineTo(xEnd - len * 0.06, capR + 0.02);
    side.lineTo(xStart + len * 0.8, capR + h * 0.34);
    side.lineTo(xStart + len * 0.14, capR + h * 0.42);
    side.lineTo(xStart + len * 0.1, capR - 0.02);
    side.closePath();

    const width = capR * 0.52;
    const geo = new THREE.ExtrudeGeometry(side, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.014,
      bevelSegments: 2,
    });
    geo.translate(0, 0, -width * 0.5);
    const mesh = new THREE.Mesh(geo, clipMat);
    mesh.castShadow = true;
    group.add(mesh);

    // Subtle inset stripe along clip spine
    if (accentMat) {
      const inlay = new THREE.Mesh(
        new THREE.BoxGeometry(len * 0.58, 0.024, width * 0.36),
        accentMat
      );
      inlay.position.set(xStart + len * 0.46, capR + h * 0.65, 0);
      inlay.rotation.z = -0.055;
      group.add(inlay);
    }
    return group;
  }

  if (spec.id === 'link_ocean' || spec.id === 'sello_butterflow' || spec.id === 'sello_gripper') {
    // Curved sweeping ergonomic wave clip
    const side = new THREE.Shape();
    side.moveTo(xStart, capR - 0.02);
    side.quadraticCurveTo(xStart + len * 0.14, capR + h * 0.96, xStart + len * 0.55, capR + h * 0.68);
    side.quadraticCurveTo(xStart + len * 0.85, capR + h * 0.45, xEnd, capR + h * 0.12);
    side.lineTo(xEnd - 0.06, capR + 0.01);
    side.quadraticCurveTo(xStart + len * 0.78, capR + h * 0.25, xStart + len * 0.45, capR + h * 0.42);
    side.quadraticCurveTo(xStart + len * 0.18, capR + h * 0.52, xStart + len * 0.12, capR - 0.02);
    side.closePath();

    const width = spec.id === 'sello_gripper' ? capR * 0.54 : capR * 0.44;
    const geo = new THREE.ExtrudeGeometry(side, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.014,
      bevelSegments: 2,
    });
    geo.translate(0, 0, -width * 0.5);
    const mesh = new THREE.Mesh(geo, clipMat);
    mesh.castShadow = true;
    group.add(mesh);
    return group;
  }

  // Classic tapered ball-tip clip (Rayanolds 045, Flare Writo-Max, Agani Icy Gel)
  const side = new THREE.Shape();
  side.moveTo(xStart, capR - 0.02);
  side.lineTo(xStart + len * 0.05, capR + h * 0.72);
  side.lineTo(xEnd - len * 0.08, capR + h * 0.48);
  side.lineTo(xEnd, capR + h * 0.18);
  side.lineTo(xEnd - len * 0.1, capR + 0.06);
  side.lineTo(xStart + len * 0.12, capR + h * 0.42);
  side.lineTo(xStart + len * 0.11, capR - 0.02);
  side.closePath();

  const width = spec.id === 'flare_writomax' ? capR * 0.56 : spec.id === 'agani_icy' ? capR * 0.36 : capR * 0.44;
  const geo = new THREE.ExtrudeGeometry(side, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -width * 0.5);
  const mesh = new THREE.Mesh(geo, clipMat);
  mesh.castShadow = true;
  group.add(mesh);

  // Classic tiny molded ball tip on Rayanolds 045 & Flare
  if (spec.id === 'rayanolds_045' || spec.id === 'flare_writomax') {
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(spec.id === 'flare_writomax' ? 0.075 : 0.062, 14, 14),
      clipMat
    );
    ball.position.set(xEnd - 0.03, capR + h * 0.22, 0);
    ball.castShadow = true;
    group.add(ball);
  }

  return group;
}

/**
 * Builds a complete, realistic, multi-part 3D model for any of the 8 Indian-inspired pens.
 * Origin of the returned Group matches the pen's exact physics Center of Mass!
 */
// Pens whose cap / grip / cone / crown materials are shaded directly from their
// brand spec colors (accentColor = highlight, secondaryColor = body tone).
const SPEC_COLORED_PENS = new Set<PenBarrelStyle>([
  'rayanolds_jetter',
  'dollar_line',
  'classmate_octane',
  'camlin_solo',
  'unomax_geltron',
  'rorito_termax',
]);

// Building a pen allocates fresh geometry plus several MeshPhysicalMaterials,
// each of which forces a WebGL program compile the first time it is drawn — that
// is the hitch you feel when scrolling the armory or starting a round, and it
// recurred on every single rebuild. Build each pen once and clone it afterwards:
// Object3D.clone() shares geometry and materials by reference, so clones need no
// new GPU resources and no shader compiles. Sharing is safe because nothing in
// the codebase mutates a pen's materials or geometry after construction, and
// nothing ever disposes them (only per-instance marker rings are disposed).
const penMeshCache = new Map<PenSpec, THREE.Group>();

export function buildPenMesh(spec: PenSpec): THREE.Group {
  let prototype = penMeshCache.get(spec);
  if (!prototype) {
    prototype = createPenMesh(spec);
    penMeshCache.set(spec, prototype);
  }
  return prototype.clone();
}

function createPenMesh(spec: PenSpec): THREE.Group {
  const root = new THREE.Group();
  root.name = `pen_${spec.id}`;

  // Shift visual hierarchy so root origin == physics CoM
  const inner = new THREE.Group();
  inner.position.x = -spec.comOffsetFrac * spec.length;
  root.add(inner);

  const L = spec.length;
  const xRear = -0.5 * L;
  const xCapEnd = spec.capEndFrac * L;
  const xGripStart = spec.gripStartFrac * L;
  const xConeStart = spec.coneStartFrac * L;
  const xTip = 0.5 * L;
  const xClipStart = spec.clipStartFrac * L;
  const xClipEnd = spec.clipEndFrac * L;

  const rCap = spec.capRadius;
  const rBar = spec.barrelRadius;
  const rGrip = spec.gripRadius;

  // Shared realistic metallic materials
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    metalness: 0.94,
    roughness: 0.13,
  });
  const brushedSteelMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ea,
    metalness: 0.9,
    roughness: 0.24,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf0c243,
    metalness: 0.92,
    roughness: 0.17,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd6a84f,
    metalness: 0.88,
    roughness: 0.26,
  });
  const nibSteelMat = new THREE.MeshStandardMaterial({
    color: 0xd4dce6,
    metalness: 0.96,
    roughness: 0.12,
  });

  const barrelTex = getBarrelTex(spec.id);

  // -------------------------------------------------------------------------
  // 1. INTERNAL INK REFILL / LIQUID COLLECTOR FINS (for translucent models)
  // -------------------------------------------------------------------------
  if (spec.id === 'trimax_gold') {
    // Dark royal-blue inner liquid ink reservoir + silver inner tube
    const inkCore = new THREE.Mesh(
      makeCylinderX(rBar * 0.62, rBar * 0.62, xCapEnd - 0.1, xGripStart + 0.05, 20),
      new THREE.MeshStandardMaterial({
        color: 0x091b5c,
        roughness: 0.25,
        metalness: 0.1,
      })
    );
    inner.add(inkCore);

    // Iconic Trimax ribbed capillary ink-collector fins inside transparent grip window!
    const finCore = new THREE.Mesh(
      makeCylinderX(rGrip * 0.34, rGrip * 0.3, xGripStart, xConeStart, 16),
      new THREE.MeshStandardMaterial({ color: 0x0b2270, roughness: 0.3 })
    );
    inner.add(finCore);

    const finCount = 10;
    const finMat = new THREE.MeshStandardMaterial({
      color: 0x16399c,
      roughness: 0.28,
      metalness: 0.18,
    });
    for (let i = 0; i < finCount; i++) {
      const fx = xGripStart + 0.1 + (i / (finCount - 1)) * (xConeStart - xGripStart - 0.2);
      const fr = rGrip * (0.76 - i * 0.015);
      const fin = new THREE.Mesh(makeCylinderX(fr, fr, fx - 0.025, fx + 0.025, 22), finMat);
      inner.add(fin);
    }
  } else if (spec.id === 'link_ocean') {
    // Vivid opaque blue gel ink refill tube + translucent plastic tail + white silicone follower plug
    const tubeMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.22 });
    const plugMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const refillInk = new THREE.Mesh(
      makeCylinderX(rBar * 0.44, rBar * 0.44, xCapEnd + 0.45, xConeStart + 0.35, 18),
      tubeMat
    );
    const refillEmpty = new THREE.Mesh(
      makeCylinderX(rBar * 0.46, rBar * 0.46, xCapEnd - 0.05, xCapEnd + 0.35, 18),
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.55,
        roughness: 0.2,
      })
    );
    const plug = new THREE.Mesh(
      makeCylinderX(rBar * 0.45, rBar * 0.45, xCapEnd + 0.34, xCapEnd + 0.48, 18),
      plugMat
    );
    inner.add(refillEmpty, plug, refillInk);
  } else if (spec.id === 'flare_writomax') {
    // Massive oversized 10,000m jumbo ink reservoir inside clear barrel!
    const jumboInk = new THREE.Mesh(
      makeCylinderX(rBar * 0.66, rBar * 0.64, xCapEnd + 0.28, xConeStart + 0.18, 22),
      new THREE.MeshStandardMaterial({ color: 0x102a7a, roughness: 0.22, metalness: 0.08 })
    );
    const endPlug = new THREE.Mesh(
      makeCylinderX(rBar * 0.67, rBar * 0.67, xCapEnd + 0.06, xCapEnd + 0.28, 22),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.32 })
    );
    inner.add(jumboInk, endPlug);
  } else if (spec.id === 'agani_icy') {
    // Slender vivid-blue inner ink refill + red follower dot
    const thinInk = new THREE.Mesh(
      makeCylinderX(rBar * 0.36, rBar * 0.36, xCapEnd + 0.35, xConeStart + 0.35, 14),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.24 })
    );
    const plug = new THREE.Mesh(
      makeCylinderX(rBar * 0.38, rBar * 0.38, xCapEnd + 0.22, xCapEnd + 0.36, 14),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 })
    );
    inner.add(thinInk, plug);
  } else if (spec.id === 'sello_gripper') {
    // Visible thin refill inside the translucent smoke-clear front cone
    const coneRefill = new THREE.Mesh(
      makeCylinderX(0.095, 0.075, xConeStart - 0.04, xTip - 0.24, 14),
      new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.25 })
    );
    const brassCrimp = new THREE.Mesh(
      makeCylinderX(0.082, 0.068, xTip - 0.36, xTip - 0.16, 14),
      brassMat
    );
    inner.add(coneRefill, brassCrimp);
  } else if (spec.id === 'unomax_geltron') {
    // Floating crystal-violet gel refill with visible spring & silver plunger rod
    const refillGel = new THREE.Mesh(
      makeCylinderX(rBar * 0.44, rBar * 0.44, xCapEnd + 0.3, xConeStart + 0.2, 16),
      new THREE.MeshStandardMaterial({ color: 0x4c1d95, roughness: 0.22 })
    );
    const gelPlug = new THREE.Mesh(
      makeCylinderX(rBar * 0.45, rBar * 0.45, xCapEnd + 0.18, xCapEnd + 0.3, 16),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.3 })
    );
    const springGuide = new THREE.Mesh(
      makeCylinderX(0.07, 0.07, xConeStart, xTip - 0.28, 12),
      nibSteelMat
    );
    inner.add(refillGel, gelPlug, springGuide);
  } else if (spec.id === 'dollar_line') {
    // Deep emerald green ink core visible through tinted barrel acrylic
    const emeraldCore = new THREE.Mesh(
      makeCylinderX(rBar * 0.5, rBar * 0.48, xCapEnd + 0.15, xConeStart + 0.15, 16),
      new THREE.MeshStandardMaterial({ color: 0x064e3b, roughness: 0.26 })
    );
    const brassCollar = new THREE.Mesh(
      makeCylinderX(0.09, 0.075, xConeStart - 0.05, xTip - 0.22, 14),
      brassMat
    );
    inner.add(emeraldCore, brassCollar);
  }

  // -------------------------------------------------------------------------
  // 2. MAIN BARREL (xCapEnd -> xGripStart)
  // -------------------------------------------------------------------------
  const barrelSegs = spec.id === 'link_ocean' ? 6 : spec.id === 'rayanolds_045' ? 16 : 32;
  let barrelMat: THREE.Material;

  if (spec.id === 'paker_vector') {
    barrelMat = new THREE.MeshPhysicalMaterial({
      map: barrelTex,
      metalness: 0.88,
      roughness: 0.22,
      clearcoat: 0.35,
      clearcoatRoughness: 0.18,
    });
  } else if (spec.id === 'link_ocean') {
    barrelMat = new THREE.MeshPhysicalMaterial({
      map: barrelTex,
      transparent: true,
      opacity: 0.62,
      roughness: 0.08,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      flatShading: true,
      depthWrite: false,
    });
  } else if (spec.id === 'flare_writomax' || spec.id === 'agani_icy') {
    barrelMat = new THREE.MeshPhysicalMaterial({
      map: barrelTex,
      transparent: true,
      opacity: spec.id === 'flare_writomax' ? 0.72 : 0.7,
      roughness: spec.id === 'agani_icy' ? 0.26 : 0.1,
      clearcoat: spec.id === 'agani_icy' ? 0.5 : 1.0,
      clearcoatRoughness: 0.08,
      depthWrite: false,
    });
  } else if (spec.id === 'trimax_gold') {
    barrelMat = new THREE.MeshPhysicalMaterial({
      map: barrelTex,
      transparent: true,
      opacity: 0.86,
      roughness: 0.11,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    });
  } else if (SPEC_COLORED_PENS.has(spec.id)) {
    // Brand-color driven pens: the body tone drives both look and material character
    if (spec.id === 'rorito_termax') {
      // Brushed gunmetal with a strong metallic sheen
      barrelMat = new THREE.MeshPhysicalMaterial({
        map: barrelTex,
        metalness: 0.85,
        roughness: 0.3,
        clearcoat: 0.45,
        clearcoatRoughness: 0.22,
      });
    } else if (spec.translucent) {
      // Frosted translucent gel barrels (Unomax Geltron / Rayanolds Jetter)
      barrelMat = new THREE.MeshPhysicalMaterial({
        map: barrelTex,
        transparent: true,
        opacity: 0.82,
        roughness: 0.16,
        metalness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        depthWrite: false,
      });
    } else {
      barrelMat = new THREE.MeshPhysicalMaterial({
        map: barrelTex,
        roughness: 0.24,
        metalness: 0.05,
        clearcoat: 0.82,
        clearcoatRoughness: 0.12,
      });
    }
  } else {
    barrelMat = new THREE.MeshPhysicalMaterial({
      map: barrelTex,
      roughness: spec.id === 'sello_butterflow' ? 0.13 : 0.18,
      metalness: spec.id === 'sello_butterflow' ? 0.24 : 0.03,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    });
  }

  const barrelGeo = makeCylinderX(
    rBar * 0.99,
    rBar,
    xCapEnd - 0.02,
    xGripStart + 0.02,
    barrelSegs
  );
  const barrel = new THREE.Mesh(barrelGeo, barrelMat);
  barrel.castShadow = true;
  barrel.receiveShadow = true;
  if (spec.translucent) barrel.renderOrder = 2;
  inner.add(barrel);

  // Subtle decorative barrel/cap junction collar ring
  if (spec.id === 'trimax_gold') {
    const goldBand = new THREE.Mesh(
      makeCylinderX(rCap * 1.015, rCap * 1.015, xCapEnd - 0.11, xCapEnd + 0.03, 32),
      goldMat
    );
    goldBand.castShadow = true;
    inner.add(goldBand);
    const goldGripRing = new THREE.Mesh(
      makeCylinderX(rBar * 1.02, rGrip * 1.02, xGripStart - 0.04, xGripStart + 0.06, 32),
      goldMat
    );
    inner.add(goldGripRing);
  } else if (spec.id === 'paker_vector') {
    const capRing = new THREE.Mesh(
      makeCylinderX(rCap * 1.02, rCap * 1.02, xCapEnd - 0.09, xCapEnd + 0.02, 32),
      goldMat
    );
    const midRing = new THREE.Mesh(
      makeCylinderX(rBar * 1.02, rBar * 1.02, xGripStart - 0.06, xGripStart + 0.04, 32),
      chromeMat
    );
    inner.add(capRing, midRing);
  } else if (spec.id === 'sello_butterflow' || spec.id === 'flare_writomax') {
    const capRing = new THREE.Mesh(
      makeCylinderX(rCap * 1.018, rCap * 1.018, xCapEnd - 0.09, xCapEnd + 0.02, 32),
      chromeMat
    );
    const gripRing = new THREE.Mesh(
      makeCylinderX(rBar * 1.02, rBar * 1.02, xGripStart - 0.05, xGripStart + 0.03, 32),
      chromeMat
    );
    inner.add(capRing, gripRing);
  } else if (spec.id === 'rayanolds_jetter') {
    // Jetter signature knurled chrome center-band join
    const chromeBand = new THREE.Mesh(
      makeCylinderX(rBar * 1.025, rBar * 1.025, xCapEnd - 0.08, xCapEnd + 0.04, 32),
      chromeMat
    );
    inner.add(chromeBand);
  } else if (spec.id === 'rorito_termax') {
    // Red knurled accent ring at barrel-to-cone junction
    const accentBand = new THREE.Mesh(
      makeCylinderX(rBar * 1.02, rBar * 1.02, xGripStart - 0.04, xGripStart + 0.04, 32),
      new THREE.MeshPhysicalMaterial({ color: 0xdc2626, metalness: 0.85, roughness: 0.25 })
    );
    inner.add(accentBand);
  } else if (spec.id === 'dollar_line') {
    // Emerald green double ring at cap lip
    const greenBand = new THREE.Mesh(
      makeCylinderX(rCap * 1.015, rCap * 1.015, xCapEnd - 0.07, xCapEnd + 0.02, 32),
      new THREE.MeshPhysicalMaterial({ color: 0x047857, metalness: 0.1, roughness: 0.2 })
    );
    inner.add(greenBand);
  }

  // -------------------------------------------------------------------------
  // 3. POSTED CAP (xRear -> xCapEnd) + SCULPTED CLIP
  // -------------------------------------------------------------------------
  const capProfile: Array<[number, number]> = [
    [xRear, 0.001],
    [xRear + 0.04, rCap * 0.56],
    [xRear + 0.13, rCap * 0.84],
    [xRear + 0.28, rCap * 0.93],
    [xCapEnd - 0.18, rCap],
    [xCapEnd - 0.02, rCap * 1.025],
    [xCapEnd, rCap * 0.97],
    [xCapEnd, rBar * 0.92],
  ];

  let capMat: THREE.Material;
  let clipMat: THREE.Material;
  let clipAccent: THREE.Material | undefined;

  switch (spec.id) {
    case 'rayanolds_045':
      capMat = new THREE.MeshPhysicalMaterial({
        color: 0x1d4ed8,
        roughness: 0.18,
        clearcoat: 0.85,
      });
      clipMat = capMat;
      break;
    case 'trimax_gold':
      capMat = new THREE.MeshPhysicalMaterial({
        color: 0x153db0,
        roughness: 0.14,
        metalness: 0.08,
        clearcoat: 1.0,
      });
      clipMat = goldMat;
      clipAccent = new THREE.MeshStandardMaterial({ color: 0x0f2775, roughness: 0.2 });
      break;
    case 'sello_gripper':
      capMat = new THREE.MeshPhysicalMaterial({
        color: 0x0284c7,
        roughness: 0.2,
        clearcoat: 0.8,
      });
      clipMat = new THREE.MeshPhysicalMaterial({
        color: 0x0369a1,
        roughness: 0.2,
        clearcoat: 0.85,
      });
      break;
    case 'sello_butterflow':
      capMat = new THREE.MeshPhysicalMaterial({
        color: 0x172f75,
        roughness: 0.14,
        metalness: 0.22,
        clearcoat: 0.95,
      });
      clipMat = chromeMat;
      break;
    case 'link_ocean':
      capMat = new THREE.MeshPhysicalMaterial({
        color: 0x0891b2,
        transparent: true,
        opacity: 0.84,
        roughness: 0.12,
        clearcoat: 1.0,
      });
      clipMat = new THREE.MeshPhysicalMaterial({
        color: 0x06b6d4,
        roughness: 0.15,
        clearcoat: 0.9,
      });
      break;
    case 'flare_writomax':
      capMat = new THREE.MeshPhysicalMaterial({
        color: 0x0369a1,
        roughness: 0.18,
        clearcoat: 0.85,
      });
      clipMat = chromeMat;
      break;
    case 'agani_icy':
      capMat = new THREE.MeshPhysicalMaterial({
        color: 0xdc2626,
        roughness: 0.2,
        clearcoat: 0.82,
      });
      clipMat = capMat;
      break;
    case 'paker_vector':
      capMat = brushedSteelMat;
      clipMat = goldMat;
      break;
    case 'rayanolds_jetter':
      // Reynolds Jetter upper half is iconic brushed stainless steel with chrome spring clip
      capMat = brushedSteelMat;
      clipMat = chromeMat;
      clipAccent = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.3 });
      break;
    case 'dollar_line':
      // Dollar Clipper / SP-10 transluscent teal/green cap with white/cream inner liner
      capMat = new THREE.MeshPhysicalMaterial({
        color: 0x047857,
        transparent: true,
        opacity: 0.88,
        roughness: 0.18,
        clearcoat: 0.9,
      });
      clipMat = new THREE.MeshPhysicalMaterial({
        color: 0x065f46,
        roughness: 0.2,
        clearcoat: 0.85,
      });
      break;
    case 'classmate_octane':
      // Classmate Octane deep navy glossy cap with bright orange accent
      capMat = new THREE.MeshPhysicalMaterial({
        color: 0x172554,
        roughness: 0.16,
        clearcoat: 0.95,
      });
      clipMat = chromeMat;
      clipAccent = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.3 });
      break;
    case 'camlin_solo':
      // Camlin Kokuyo Solo matte graphite body with green clicker
      capMat = new THREE.MeshPhysicalMaterial({
        color: 0x1f2937,
        roughness: 0.45,
        clearcoat: 0.3,
      });
      clipMat = new THREE.MeshPhysicalMaterial({
        color: 0x374151,
        roughness: 0.4,
      });
      clipAccent = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.25 });
      break;
    case 'unomax_geltron':
      // Unomax Geltron crystal-violet translucent cap with silver clip
      capMat = new THREE.MeshPhysicalMaterial({
        color: 0x7e22ce,
        transparent: true,
        opacity: 0.82,
        roughness: 0.14,
        clearcoat: 1.0,
      });
      clipMat = chromeMat;
      clipAccent = new THREE.MeshStandardMaterial({ color: 0xa855f7, roughness: 0.2 });
      break;
    case 'rorito_termax':
      // Rorito Termax gunmetal alloy cap with red accents
      capMat = new THREE.MeshPhysicalMaterial({
        color: 0x334155,
        metalness: 0.88,
        roughness: 0.24,
        clearcoat: 0.6,
      });
      clipMat = chromeMat;
      clipAccent = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.25 });
      break;
    default: {
      capMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(spec.secondaryColor),
        roughness: 0.2,
        metalness: 0.08,
        clearcoat: 0.92,
      });
      clipMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(spec.accentColor),
        roughness: 0.22,
        clearcoat: 0.85,
      });
      clipAccent = new THREE.MeshStandardMaterial({
        color: new THREE.Color(spec.inkColor),
        roughness: 0.28,
      });
      break;
    }
  }

  const capSegs = spec.id === 'link_ocean' ? 12 : 32;
  const capMesh = new THREE.Mesh(makeLatheX(capProfile, capSegs), capMat);
  capMesh.castShadow = true;
  capMesh.receiveShadow = true;
  inner.add(capMesh);

  // Rear crown finial button / ventilation detail
  if (spec.id === 'trimax_gold' || spec.id === 'paker_vector') {
    const crown = new THREE.Mesh(
      makeCylinderX(rCap * 0.56, rCap * 0.68, xRear - 0.01, xRear + 0.11, 24),
      goldMat
    );
    inner.add(crown);
  } else if (spec.id === 'rayanolds_045') {
    // Classic 045 subtle ventilation ribs near top of blue cap
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.25 });
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.035, 0.045), ribMat);
      rib.position.set(
        xRear + 0.34,
        Math.cos(ang) * (rCap * 0.92),
        Math.sin(ang) * (rCap * 0.92)
      );
      rib.rotation.x = ang;
      inner.add(rib);
    }
  } else if (spec.id === 'sello_gripper' || spec.id === 'flare_writomax') {
    const plug = new THREE.Mesh(
      new THREE.SphereGeometry(rCap * 0.52, 18, 12),
      spec.id === 'flare_writomax' ? chromeMat : new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.25 })
    );
    plug.scale.set(0.35, 1, 1);
    plug.position.set(xRear + 0.05, 0, 0);
    inner.add(plug);
  } else if (spec.id === 'rayanolds_jetter') {
    // Jetter signature spring-loaded clicker plunger
    const plunger = new THREE.Mesh(
      makeCylinderX(rCap * 0.52, rCap * 0.52, xRear - 0.32, xRear + 0.02, 24),
      chromeMat
    );
    const plungerButton = new THREE.Mesh(
      new THREE.SphereGeometry(rCap * 0.48, 16, 12),
      chromeMat
    );
    plungerButton.scale.set(0.4, 1, 1);
    plungerButton.position.set(xRear - 0.3, 0, 0);
    inner.add(plunger, plungerButton);
  } else if (spec.id === 'camlin_solo') {
    // Camlin Kokuyo Solo green grooved clicker plunger with chrome guide collar
    const collar = new THREE.Mesh(
      makeCylinderX(rCap * 0.68, rCap * 0.76, xRear - 0.04, xRear + 0.08, 22),
      chromeMat
    );
    const plunger = new THREE.Mesh(
      makeCylinderX(rCap * 0.48, rCap * 0.48, xRear - 0.28, xRear, 22),
      new THREE.MeshPhysicalMaterial({ color: 0x16a34a, roughness: 0.35, clearcoat: 0.5 })
    );
    inner.add(collar, plunger);
  } else if (spec.id === 'dollar_line') {
    // Dollar Clipper iconic translucent crown dome with breather ring
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(rCap * 0.72, 18, 12),
      new THREE.MeshPhysicalMaterial({ color: 0x047857, transparent: true, opacity: 0.9, roughness: 0.2 })
    );
    dome.scale.set(0.5, 1, 1);
    dome.position.set(xRear + 0.06, 0, 0);
    inner.add(dome);
  } else if (spec.id === 'rorito_termax') {
    // Rorito Termax red knurled alloy crown
    const crown = new THREE.Mesh(
      makeCylinderX(rCap * 0.6, rCap * 0.72, xRear - 0.04, xRear + 0.12, 24),
      new THREE.MeshPhysicalMaterial({ color: 0xdc2626, metalness: 0.88, roughness: 0.22 })
    );
    inner.add(crown);
  } else if (SPEC_COLORED_PENS.has(spec.id)) {
    const crown = new THREE.Mesh(
      makeCylinderX(rCap * 0.5, rCap * 0.64, xRear - 0.01, xRear + 0.1, 22),
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(spec.accentColor),
        roughness: 0.24,
        metalness: 0.18,
        clearcoat: 0.85,
      })
    );
    inner.add(crown);
  }

  // Sculpted pocket clip
  const clip = buildClip(spec, xClipStart, xClipEnd, rCap * 0.96, clipMat, clipAccent);
  inner.add(clip);

  // -------------------------------------------------------------------------
  // 4. GRIP SECTION (xGripStart -> xConeStart)
  // -------------------------------------------------------------------------
  if (spec.id === 'sello_gripper') {
    // Unmistakable chunky ribbed elastomer cyan-blue rubber grip!
    const rubberMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.78,
      metalness: 0.0,
    });
    const rubberDark = new THREE.MeshStandardMaterial({
      color: 0x0369a1,
      roughness: 0.84,
      metalness: 0.0,
    });
    const baseGrip = new THREE.Mesh(
      makeCylinderX(rGrip * 0.91, rGrip * 0.88, xGripStart, xConeStart, 28),
      rubberDark
    );
    baseGrip.castShadow = true;
    inner.add(baseGrip);

    const ribs = 9;
    for (let i = 0; i < ribs; i++) {
      const t = i / (ribs - 1);
      const rx = xGripStart + 0.1 + t * (xConeStart - xGripStart - 0.2);
      const bulge = 1 - Math.abs(t - 0.45) * 0.14;
      const ring = new THREE.Mesh(
        makeTorusX(rx, rGrip * 0.88 * bulge, 0.062, 12, 26),
        rubberMat
      );
      ring.castShadow = true;
      inner.add(ring);
    }
  } else if (spec.id === 'trimax_gold') {
    // Clear transparent window showing the 10 inner blue liquid-ink collector fins!
    const clearGrip = new THREE.Mesh(
      makeCylinderX(rGrip, rGrip * 0.92, xGripStart, xConeStart, 28),
      new THREE.MeshPhysicalMaterial({
        color: 0xdbeafe,
        transparent: true,
        opacity: 0.38,
        roughness: 0.06,
        clearcoat: 1.0,
        depthWrite: false,
      })
    );
    clearGrip.renderOrder = 3;
    inner.add(clearGrip);
  } else if (spec.id === 'paker_vector') {
    // Classic glossy deep-burgundy/obsidian anodized grip section with chrome trim
    const gripMat = new THREE.MeshPhysicalMaterial({
      color: 0x451215,
      roughness: 0.22,
      metalness: 0.15,
      clearcoat: 0.85,
    });
    const gripMesh = new THREE.Mesh(
      makeCylinderX(rGrip * 0.98, rGrip * 0.88, xGripStart, xConeStart, 32),
      gripMat
    );
    gripMesh.castShadow = true;
    inner.add(gripMesh);
    // Subtle machined grip rings
    for (let i = 0; i < 3; i++) {
      const rx = xGripStart + 0.35 + i * 0.24;
      inner.add(new THREE.Mesh(makeTorusX(rx, rGrip * 0.93, 0.014, 8, 24), goldMat));
    }
  } else if (spec.id === 'sello_butterflow') {
    // Contoured dark-navy soft-touch swirl grip
    const gripMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.72,
    });
    const gProf: Array<[number, number]> = [
      [xGripStart, rGrip * 0.99],
      [xGripStart + (xConeStart - xGripStart) * 0.3, rGrip * 1.03],
      [xGripStart + (xConeStart - xGripStart) * 0.65, rGrip * 0.94],
      [xConeStart, rGrip * 0.98],
    ];
    const gMesh = new THREE.Mesh(makeLatheX(gProf, 28), gripMat);
    gMesh.castShadow = true;
    inner.add(gMesh);

    const grooveMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.55 });
    for (let i = 0; i < 5; i++) {
      const rx = xGripStart + 0.2 + i * ((xConeStart - xGripStart - 0.36) / 4);
      inner.add(new THREE.Mesh(makeTorusX(rx, rGrip * 0.97, 0.024, 8, 24), grooveMat));
    }
  } else if (spec.id === 'flare_writomax' || spec.id === 'link_ocean') {
    // Ribbed soft-touch aqua/sky-blue elastomer grip
    const gColor = spec.id === 'flare_writomax' ? 0x0284c7 : 0x0891b2;
    const gMat = new THREE.MeshStandardMaterial({
      color: gColor,
      roughness: 0.74,
    });
    const gMesh = new THREE.Mesh(
      makeCylinderX(rGrip * 0.95, rGrip * 0.9, xGripStart, xConeStart, 28),
      gMat
    );
    gMesh.castShadow = true;
    inner.add(gMesh);
    const count = 6;
    for (let i = 0; i < count; i++) {
      const rx = xGripStart + 0.14 + (i / (count - 1)) * (xConeStart - xGripStart - 0.28);
      inner.add(new THREE.Mesh(makeTorusX(rx, rGrip * 0.93, 0.036, 10, 24), gMat));
    }
  } else if (spec.id === 'agani_icy') {
    // Translucent frosted red-tinted ribbed grip
    const gMat = new THREE.MeshPhysicalMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.85,
      roughness: 0.48,
    });
    const gMesh = new THREE.Mesh(
      makeCylinderX(rGrip, rGrip * 0.92, xGripStart, xConeStart, 24),
      gMat
    );
    gMesh.castShadow = true;
    inner.add(gMesh);
    for (let i = 0; i < 5; i++) {
      const rx = xGripStart + 0.15 + (i / 4) * (xConeStart - xGripStart - 0.3);
      inner.add(new THREE.Mesh(makeTorusX(rx, rGrip * 0.95, 0.022, 8, 20), gMat));
    }
  } else if (spec.id === 'classmate_octane') {
    // Classmate Octane sculpted ergonomic contour grip with curved thumb grooves & orange ribs
    const rubberMat = new THREE.MeshStandardMaterial({
      color: 0xea580c,
      roughness: 0.85,
      metalness: 0.0,
    });
    const octProf: Array<[number, number]> = [
      [xGripStart, rGrip * 0.95],
      [xGripStart + (xConeStart - xGripStart) * 0.35, rGrip * 1.05],
      [xGripStart + (xConeStart - xGripStart) * 0.7, rGrip * 0.92],
      [xConeStart, rGrip * 0.96],
    ];
    const gMesh = new THREE.Mesh(makeLatheX(octProf, 28), rubberMat);
    gMesh.castShadow = true;
    inner.add(gMesh);
    // 7 textured elastomer grip ridges
    for (let i = 0; i < 7; i++) {
      const rx = xGripStart + 0.12 + (i / 6) * (xConeStart - xGripStart - 0.24);
      inner.add(new THREE.Mesh(makeTorusX(rx, rGrip * 0.95, 0.048, 10, 24), rubberMat));
    }
  } else if (spec.id === 'camlin_solo') {
    // Camlin Kokuyo Solo triangular-molded matte rubber grip section with comfort indentations
    const rubberMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.75,
      metalness: 0.0,
    });
    const gMesh = new THREE.Mesh(
      makeCylinderX(rGrip * 0.98, rGrip * 0.9, xGripStart, xConeStart, 3), // 3-sided triangular ergonomics!
      rubberMat
    );
    gMesh.castShadow = true;
    inner.add(gMesh);
    // Green accent ring at front of grip
    const greenRing = new THREE.Mesh(
      makeCylinderX(rGrip * 0.92, rGrip * 0.92, xConeStart - 0.06, xConeStart + 0.02, 24),
      new THREE.MeshPhysicalMaterial({ color: 0x16a34a, roughness: 0.3 })
    );
    inner.add(greenRing);
  } else if (spec.id === 'rayanolds_jetter') {
    // Reynolds Jetter fluted molded grip with 6 longitudinal anti-roll finger flutes
    const jetterBlueMat = new THREE.MeshPhysicalMaterial({
      color: 0x1d4ed8,
      roughness: 0.22,
      clearcoat: 0.85,
    });
    const gMesh = new THREE.Mesh(
      makeCylinderX(rBar * 0.98, rGrip * 0.92, xGripStart, xConeStart, 24),
      jetterBlueMat
    );
    gMesh.castShadow = true;
    inner.add(gMesh);
    // 6 fine longitudinal flutes around circumference
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const flute = new THREE.Mesh(
        new THREE.BoxGeometry(xConeStart - xGripStart - 0.2, 0.025, 0.035),
        new THREE.MeshStandardMaterial({ color: 0x172554, roughness: 0.4 })
      );
      flute.position.set(
        (xGripStart + xConeStart) * 0.5,
        Math.cos(ang) * (rGrip * 0.9),
        Math.sin(ang) * (rGrip * 0.9)
      );
      flute.rotation.x = ang;
      inner.add(flute);
    }
  } else if (spec.id === 'rorito_termax') {
    // Rorito Termax diamond-knurled dark gunmetal metallic grip with dual red silicone O-rings
    const knurlMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e293b,
      metalness: 0.92,
      roughness: 0.42,
      clearcoat: 0.2,
    });
    const gMesh = new THREE.Mesh(
      makeCylinderX(rGrip * 0.98, rGrip * 0.92, xGripStart, xConeStart, 32),
      knurlMat
    );
    gMesh.castShadow = true;
    inner.add(gMesh);
    // Dual high-traction red silicone rings embedded in knurled collar
    const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65 });
    inner.add(
      new THREE.Mesh(makeTorusX(xGripStart + 0.32, rGrip * 0.96, 0.038, 10, 24), redMat),
      new THREE.Mesh(makeTorusX(xConeStart - 0.32, rGrip * 0.92, 0.038, 10, 24), redMat)
    );
  } else if (spec.id === 'dollar_line') {
    // Dollar Clipper transparent ribbed acrylic grip window with longitudinal grip fins
    const clearGreenMat = new THREE.MeshPhysicalMaterial({
      color: 0xa7f3d0,
      transparent: true,
      opacity: 0.52,
      roughness: 0.12,
      clearcoat: 1.0,
      depthWrite: false,
    });
    const gMesh = new THREE.Mesh(
      makeCylinderX(rGrip * 0.95, rGrip * 0.88, xGripStart, xConeStart, 24),
      clearGreenMat
    );
    gMesh.renderOrder = 3;
    inner.add(gMesh);
    // 5 internal molded acrylic ribs
    for (let i = 0; i < 5; i++) {
      const rx = xGripStart + 0.14 + (i / 4) * (xConeStart - xGripStart - 0.28);
      inner.add(new THREE.Mesh(makeTorusX(rx, rGrip * 0.91, 0.03, 8, 20), clearGreenMat));
    }
  } else if (spec.id === 'unomax_geltron') {
    // Unomax Geltron crystal-violet translucent window showing needle spring & crimp
    const clearVioletMat = new THREE.MeshPhysicalMaterial({
      color: 0xe9d5ff,
      transparent: true,
      opacity: 0.42,
      roughness: 0.08,
      clearcoat: 1.0,
      depthWrite: false,
    });
    const gMesh = new THREE.Mesh(
      makeCylinderX(rGrip * 0.96, rGrip * 0.88, xGripStart, xConeStart, 28),
      clearVioletMat
    );
    gMesh.renderOrder = 3;
    inner.add(gMesh);
    // Needle collar ring at cone entry
    inner.add(
      new THREE.Mesh(
        makeCylinderX(rGrip * 0.9, rGrip * 0.9, xConeStart - 0.05, xConeStart + 0.02, 24),
        chromeMat
      )
    );
  } else if (SPEC_COLORED_PENS.has(spec.id)) {
    const gMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(spec.accentColor),
      roughness: 0.35,
    });
    const gMesh = new THREE.Mesh(
      makeCylinderX(rGrip * 0.96, rGrip * 0.9, xGripStart, xConeStart, 28),
      gMat
    );
    inner.add(gMesh);
  } else {
    // rayanolds_045: classic smooth ivory-white tapered lower barrel with subtle molded grip bands
    const whiteMat = new THREE.MeshPhysicalMaterial({
      color: 0xf7f4ec,
      roughness: 0.18,
      clearcoat: 0.85,
    });
    const gMesh = new THREE.Mesh(
      makeCylinderX(rBar * 0.98, rGrip * 0.92, xGripStart, xConeStart, 24),
      whiteMat
    );
    gMesh.castShadow = true;
    inner.add(gMesh);
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.28 });
    inner.add(
      new THREE.Mesh(makeCylinderX(rBar * 0.99, rBar * 0.99, xGripStart, xGripStart + 0.06, 24), ringMat)
    );
  }

  // -------------------------------------------------------------------------
  // 5. TAPERED NOZZLE CONE + PRECISION METAL BALL / NEEDLE TIP (xConeStart -> xTip)
  // -------------------------------------------------------------------------
  const xNibStart = xTip - (spec.id === 'trimax_gold' || spec.id === 'link_ocean' ? 0.34 : 0.24);
  const coneBaseR = spec.id === 'sello_gripper' ? rGrip * 0.86 : rGrip * 0.92;

  const coneProfile: Array<[number, number]> = [
    [xConeStart, coneBaseR],
    [xConeStart + 0.06, coneBaseR * 0.98],
    [xConeStart + (xNibStart - xConeStart) * 0.55, coneBaseR * 0.6],
    [xNibStart, spec.tipRadius * 1.38],
  ];

  let coneMat: THREE.Material;
  if (spec.id === 'sello_gripper' || spec.id === 'agani_icy') {
    coneMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.52,
      roughness: 0.1,
      clearcoat: 1.0,
      depthWrite: false,
    });
  } else if (spec.id === 'rayanolds_045') {
    coneMat = chromeMat;
  } else if (spec.id === 'trimax_gold') {
    coneMat = new THREE.MeshPhysicalMaterial({
      color: 0x153db0,
      roughness: 0.15,
      clearcoat: 0.95,
    });
  } else if (spec.id === 'link_ocean') {
    coneMat = new THREE.MeshPhysicalMaterial({
      color: 0xcffafe,
      transparent: true,
      opacity: 0.72,
      roughness: 0.1,
      clearcoat: 1.0,
    });
  } else if (spec.id === 'rayanolds_jetter') {
    // Reynolds Jetter has iconic shiny chrome tapered nozzle cone
    coneMat = chromeMat;
  } else if (spec.id === 'rorito_termax') {
    // Rorito Termax has diamond-turned dark gunmetal alloy cone
    coneMat = new THREE.MeshPhysicalMaterial({
      color: 0x334155,
      metalness: 0.94,
      roughness: 0.16,
      clearcoat: 0.5,
    });
  } else if (spec.id === 'unomax_geltron') {
    // Unomax Geltron has crystal-violet translucent cone leading to precision silver needle
    coneMat = new THREE.MeshPhysicalMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.76,
      roughness: 0.08,
      clearcoat: 1.0,
      depthWrite: false,
    });
  } else if (spec.id === 'dollar_line') {
    // Dollar Clipper has translucent emerald-tinted cone
    coneMat = new THREE.MeshPhysicalMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.65,
      roughness: 0.14,
      clearcoat: 0.95,
      depthWrite: false,
    });
  } else if (spec.id === 'camlin_solo') {
    // Camlin Kokuyo Solo has chrome-plated front nozzle collar
    coneMat = chromeMat;
  } else if (spec.id === 'classmate_octane') {
    // Classmate Octane has deep navy high-gloss nozzle cone
    coneMat = new THREE.MeshPhysicalMaterial({
      color: 0x172554,
      roughness: 0.14,
      clearcoat: 0.95,
    });
  } else {
    coneMat = chromeMat;
  }

  const coneMesh = new THREE.Mesh(makeLatheX(coneProfile, 28), coneMat);
  coneMesh.castShadow = true;
  if (
    spec.id === 'sello_gripper' ||
    spec.id === 'agani_icy' ||
    (SPEC_COLORED_PENS.has(spec.id) && spec.translucent)
  ) {
    coneMesh.renderOrder = 3;
  }
  inner.add(coneMesh);

  // Thin metal collar right before needle/ball nib
  if (spec.id === 'trimax_gold') {
    inner.add(
      new THREE.Mesh(
        makeCylinderX(coneBaseR * 1.01, coneBaseR * 1.01, xConeStart - 0.03, xConeStart + 0.04, 24),
        goldMat
      )
    );
  }

  // Precision stainless-steel tip & tungsten ball nib
  const isNeedle = spec.id === 'trimax_gold' || spec.id === 'link_ocean' || spec.id === 'unomax_geltron';
  const nibProfile: Array<[number, number]> = isNeedle
    ? [
        [xNibStart - 0.02, spec.tipRadius * 1.32],
        [xNibStart + 0.08, spec.tipRadius * 0.78],
        [xTip - 0.06, spec.tipRadius * 0.62],
        [xTip - 0.02, spec.tipRadius * 0.36],
        [xTip, 0.001],
      ]
    : [
        [xNibStart - 0.02, spec.tipRadius * 1.28],
        [xTip - 0.05, spec.tipRadius * 0.56],
        [xTip - 0.015, spec.tipRadius * 0.3],
        [xTip, 0.001],
      ];

  const nibMesh = new THREE.Mesh(makeLatheX(nibProfile, 20), nibSteelMat);
  nibMesh.castShadow = true;
  inner.add(nibMesh);

  // Tiny dark ink-tinted steel writing ball right at the apex
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.026, 10, 10),
    new THREE.MeshStandardMaterial({ color: spec.inkColor, metalness: 0.85, roughness: 0.15 })
  );
  ball.position.set(xTip - 0.015, 0, 0);
  inner.add(ball);

  return root;
}

/**
 * Returns the local radius at normalized fraction f in [-0.5, 0.5] to keep
 * the physics multi-sphere capsule strictly 1:1 matched with the 3D geometry.
 */
export function getPenRadiusAtFrac(spec: PenSpec, f: number): number {
  if (f <= -0.45) {
    const t = Math.max(0, (f + 0.5) / 0.05);
    return spec.capRadius * (0.62 + 0.3 * t);
  }
  if (f <= spec.capEndFrac) {
    return spec.capRadius;
  }
  if (f < spec.gripStartFrac) {
    return spec.barrelRadius;
  }
  if (f <= spec.coneStartFrac) {
    return spec.gripRadius;
  }
  const t = Math.min(1, (f - spec.coneStartFrac) / (0.5 - spec.coneStartFrac));
  const coneBase = spec.id === 'sello_gripper' ? spec.gripRadius * 0.86 : spec.gripRadius * 0.92;
  return Math.max(0.11, coneBase * (1 - t) + spec.tipRadius * 1.15 * t);
}
