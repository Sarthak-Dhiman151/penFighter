import * as THREE from 'three';
import { PenBarrelStyle } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeColorTex(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 8
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function finalizeDataTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

// Deterministic hash for natural repeatable grain
function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Generates high-resolution aged Indian school teakwood desk PBR maps.
 */
export function createDeskWoodTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const W = 1024;
  const H = 640;
  const [cMap, ctx] = makeCanvas(W, H);
  const [cBump, bCtx] = makeCanvas(W, H);
  const [cRough, rCtx] = makeCanvas(W, H);

  // Warm honey-amber aged teakwood base
  const baseGrad = ctx.createLinearGradient(0, 0, W, H);
  baseGrad.addColorStop(0, '#c38f54');
  baseGrad.addColorStop(0.5, '#cd9b60');
  baseGrad.addColorStop(1, '#b88247');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, W, H);

  // Satin varnished wood roughness (~0.42..0.62 -> 108..158)
  rCtx.fillStyle = '#7e7e7e';
  rCtx.fillRect(0, 0, W, H);

  // 3 wide horizontal desk planks with distinct warm tone variations
  const plankSplits = [0, 214, 428, H];
  const plankTints = ['rgba(255, 224, 178, 0.08)', 'rgba(130, 74, 24, 0.06)', 'rgba(210, 148, 82, 0.07)'];
  for (let p = 0; p < 3; p++) {
    const y0 = plankSplits[p];
    const ph = plankSplits[p + 1] - y0;
    ctx.fillStyle = plankTints[p];
    ctx.fillRect(0, y0, W, ph);

    // Fine flowing wood grain fibers per plank
    const seed = p * 37.3 + 11.7;
    for (let i = 0; i < 165; i++) {
      const baseY = y0 + (i / 165) * ph;
      const amp = 2.5 + hash2(i, seed) * 7.5;
      const freq = 0.004 + hash2(seed, i) * 0.006;
      const phase = hash2(i * 1.7, seed * 0.9) * Math.PI * 2;
      const dark = hash2(i + 5, seed) > 0.36;
      const alpha = 0.045 + hash2(i, seed + 2) * 0.085;

      ctx.beginPath();
      bCtx.beginPath();
      rCtx.beginPath();
      for (let x = 0; x <= W; x += 16) {
        const wy =
          baseY +
          Math.sin(x * freq + phase) * amp +
          Math.sin(x * freq * 2.4 - phase * 0.7) * (amp * 0.3);
        if (x === 0) {
          ctx.moveTo(x, wy);
          bCtx.moveTo(x, wy);
          rCtx.moveTo(x, wy);
        } else {
          ctx.lineTo(x, wy);
          bCtx.lineTo(x, wy);
          rCtx.lineTo(x, wy);
        }
      }
      ctx.lineWidth = 0.8 + hash2(i, seed + 9) * 2.1;
      ctx.strokeStyle = dark
        ? `rgba(88, 48, 16, ${alpha})`
        : `rgba(244, 206, 152, ${alpha * 0.75})`;
      ctx.stroke();

      bCtx.lineWidth = ctx.lineWidth * 0.8;
      bCtx.strokeStyle = dark ? `rgba(60,60,60,${alpha * 1.4})` : `rgba(180,180,180,${alpha * 0.9})`;
      bCtx.stroke();

      rCtx.lineWidth = ctx.lineWidth;
      rCtx.strokeStyle = dark ? `rgba(155,155,155,${alpha})` : `rgba(105,105,105,${alpha})`;
      rCtx.stroke();
    }

    // Subtle oval growth-ring cathedral knot in one spot per plank
    const kx = 180 + p * 320 + (hash2(p, 9) - 0.5) * 90;
    const ky = y0 + ph * (0.35 + hash2(p, 14) * 0.3);
    for (let r = 8; r <= 42; r += 6) {
      ctx.beginPath();
      ctx.ellipse(kx, ky, r * 2.7, r * 0.55, 0.04 * (p - 1), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(92, 50, 18, ${0.09 - r * 0.0014})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }

  // Crisp plank join seams
  for (let s = 1; s < 3; s++) {
    const sy = plankSplits[s];
    ctx.fillStyle = 'rgba(58, 30, 10, 0.42)';
    ctx.fillRect(0, sy - 1, W, 2.2);
    ctx.fillStyle = 'rgba(250, 218, 175, 0.16)';
    ctx.fillRect(0, sy + 1.5, W, 1.2);

    bCtx.fillStyle = '#363636';
    bCtx.fillRect(0, sy - 1.5, W, 3);
    rCtx.fillStyle = '#d4d4d4';
    rCtx.fillRect(0, sy - 1.5, W, 3);
  }

  // Polished center wear zone (where students write & fight pens — slightly smoother sheen!)
  const centerSheen = rCtx.createRadialGradient(W * 0.5, H * 0.5, 40, W * 0.5, H * 0.5, W * 0.45);
  centerSheen.addColorStop(0, 'rgba(92,92,92,0.35)');
  centerSheen.addColorStop(1, 'rgba(148,148,148,0.18)');
  rCtx.fillStyle = centerSheen;
  rCtx.fillRect(0, 0, W, H);

  // Subtle vintage classroom desk edge burnish (frames the playable arena naturally)
  const edgeGrad = ctx.createRadialGradient(W * 0.5, H * 0.5, H * 0.35, W * 0.5, H * 0.5, W * 0.62);
  edgeGrad.addColorStop(0, 'rgba(255,244,222,0.06)');
  edgeGrad.addColorStop(0.78, 'rgba(90,48,16,0.0)');
  edgeGrad.addColorStop(1, 'rgba(62,32,10,0.28)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, W, H);

  // Tiny authentic compass scratches & faint ink specks
  for (let i = 0; i < 42; i++) {
    const sx = 36 + hash2(i, 101) * (W - 72);
    const sy = 28 + hash2(i, 202) * (H - 56);
    const len = 8 + hash2(i, 303) * 28;
    const ang = (hash2(i, 404) - 0.5) * 0.9;
    ctx.strokeStyle = 'rgba(72, 42, 16, 0.14)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    ctx.stroke();

    bCtx.strokeStyle = 'rgba(55,55,55,0.28)';
    bCtx.lineWidth = 1;
    bCtx.beginPath();
    bCtx.moveTo(sx, sy);
    bCtx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    bCtx.stroke();
  }

  // Very subtle faded blue ballpoint corner tic-tac-toe (nostalgic Indian school touch)
  ctx.save();
  ctx.translate(92, 535);
  ctx.rotate(-0.12);
  ctx.strokeStyle = 'rgba(28, 56, 132, 0.2)';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(16, 0); ctx.lineTo(15, 48);
  ctx.moveTo(33, 1); ctx.lineTo(34, 49);
  ctx.moveTo(0, 16); ctx.lineTo(49, 15);
  ctx.moveTo(1, 33); ctx.lineTo(48, 34);
  ctx.stroke();
  // tiny X and O
  ctx.beginPath();
  ctx.moveTo(4, 4); ctx.lineTo(12, 12);
  ctx.moveTo(12, 4); ctx.lineTo(4, 12);
  ctx.moveTo(21, 21); ctx.lineTo(29, 29);
  ctx.moveTo(29, 21); ctx.lineTo(21, 29);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(24.5, 8, 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Subtle faded compass geometry circle + faint dashed centerline (helps spatial reading!)
  ctx.save();
  ctx.strokeStyle = 'rgba(65, 38, 14, 0.13)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(W * 0.5, H * 0.5, 68, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([7, 9]);
  ctx.beginPath();
  ctx.moveTo(W * 0.5, 22);
  ctx.lineTo(W * 0.5, H - 22);
  ctx.stroke();
  ctx.restore();

  // Subtle corner brass-inlay/chalk border frame around the top edge
  ctx.strokeStyle = 'rgba(255, 240, 210, 0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, W - 28, H - 28);

  return {
    map: finalizeColorTex(cMap),
    bumpMap: finalizeDataTex(cBump),
    roughnessMap: finalizeDataTex(cRough),
  };
}

/**
 * Generates authentic printed barrel texture for each Indian-inspired pen model.
 * UV convention on CylinderGeometry (axis Y, later rotated -PI/2 around Z so Y -> +X):
 * - X (u = 0..1): wraps around circumference (draw twice at 0.25 and 0.75 for both sides)
 * - Y (v = 0..1): 0 = top of canvas (tip side after flipY), H = bottom (cap side)
 */
export function createPenBarrelTexture(id: PenBarrelStyle): THREE.CanvasTexture {
  const W = 512;
  const H = 512;
  const [canvas, ctx] = makeCanvas(W, H);

  const drawVerticalBrand = (
    uCenter: number,
    drawFn: (c: CanvasRenderingContext2D) => void
  ) => {
    ctx.save();
    ctx.translate(W * uCenter, H * 0.5);
    ctx.rotate(-Math.PI / 2); // text reads horizontally along the pen axis (cap -> tip)
    drawFn(ctx);
    ctx.restore();
  };

  if (id === 'rayanolds_045') {
    // Classic warm ivory-white barrel with crisp navy blue print
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#f4f1ea');
    g.addColorStop(0.5, '#fcfaf5');
    g.addColorStop(1, '#f0ece3');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Subtle thin blue pinstripes near cap & grip ends
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 18, W, 8);
    ctx.fillRect(0, H - 28, W, 6);

    [0.25, 0.75].forEach((u) => {
      drawVerticalBrand(u, (c) => {
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        // Fine blue frame bar
        c.fillStyle = '#1e3a8a';
        c.font = '800 34px "Outfit", sans-serif';
        c.fillText('RAYANOLDS', -24, -12);
        c.fillStyle = '#dc2626';
        c.font = '800 30px "JetBrains Mono", monospace';
        c.fillText('045', 132, -12);
        c.fillStyle = '#1d4ed8';
        c.font = 'italic 600 20px "Plus Jakarta Sans", sans-serif';
        c.fillText('Fine Carbure • Classic Ball', 10, 22);
      });
    });
  } else if (id === 'trimax_gold') {
    // Deep translucent-style royal blue with gold/silver lettering (transparent overlay or rich blue)
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#1640b8');
    g.addColorStop(0.5, '#1d4ed8');
    g.addColorStop(1, '#14369e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Gold trim stripes
    ctx.fillStyle = '#e5b83b';
    ctx.fillRect(0, 12, W, 12);
    ctx.fillRect(0, H - 22, W, 10);

    // Subtle horizontal reflection ribbon
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fillRect(W * 0.12, 0, 28, H);
    ctx.fillRect(W * 0.62, 0, 28, H);

    [0.25, 0.75].forEach((u) => {
      drawVerticalBrand(u, (c) => {
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#f8fafc';
        c.font = '700 20px "Outfit", sans-serif';
        c.fillText('RAYANOLDS', -92, -18);
        c.fillStyle = '#f6d365';
        c.font = '900 40px "Outfit", sans-serif';
        c.fillText('TRIMAX', 8, -4);
        c.fillStyle = '#fef08a';
        c.font = '700 18px "JetBrains Mono", monospace';
        c.fillText('GOLD • LIQUID INK', 8, 28);
      });
    });
  } else if (id === 'sello_gripper') {
    // Crisp pearl white & subtle cool-silver stripe with bold cyan/blue Gripper logo
    ctx.fillStyle = '#f2f5f9';
    ctx.fillRect(0, 0, W, H);

    // Dynamic diagonal blue/cyan graphic band
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(0, 0, W, 28);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 28, W, 10);
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(0, H - 24, W, 24);

    [0.25, 0.75].forEach((u) => {
      drawVerticalBrand(u, (c) => {
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#0369a1';
        c.font = 'italic 800 26px "Outfit", sans-serif';
        c.fillText('sello', -116, -6);
        c.fillStyle = '#0f172a';
        c.font = '900 38px "Outfit", sans-serif';
        c.fillText('Gripper', 28, -6);
        c.fillStyle = '#0284c7';
        c.font = '700 16px "Plus Jakarta Sans", sans-serif';
        c.fillText('SOFT ELASTOMER • 0.5mm', 8, 26);
      });
    });
  } else if (id === 'sello_butterflow') {
    // Rich metallic cobalt blue with glossy silver swirl wave & crisp white script
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0f2557');
    g.addColorStop(0.5, '#1e3a8a');
    g.addColorStop(1, '#102350');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Flowing silver-cyan ribbon curves wrapping barrel
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    for (let y = 0; y <= H; y += 8) {
      const x = W * 0.5 + Math.sin(y * 0.025) * 190;
      if (y === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let y = 0; y <= H; y += 8) {
      const x = W * 0.5 + Math.sin(y * 0.025 + 0.5) * 190;
      if (y === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Chrome bands
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 14, W, 10);
    ctx.fillRect(0, H - 22, W, 10);

    [0.25, 0.75].forEach((u) => {
      drawVerticalBrand(u, (c) => {
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#e0f2fe';
        c.font = 'italic 700 22px "Outfit", sans-serif';
        c.fillText('sello', -125, -4);
        c.fillStyle = '#ffffff';
        c.font = 'italic 900 36px "Outfit", sans-serif';
        c.fillText('Butterflow', 24, -4);
        c.fillStyle = '#7dd3fc';
        c.font = '600 16px "Plus Jakarta Sans", sans-serif';
        c.fillText('SUPER SMOOTH INK', 10, 27);
      });
    });
  } else if (id === 'link_ocean') {
    // Transparent crisp aqua-tinted print for crystal clear hexagonal barrel
    ctx.fillStyle = '#dff6fc';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(8, 145, 178, 0.32)';
    ctx.fillRect(0, 0, W, 24);
    ctx.fillRect(0, H - 24, W, 24);

    [0.25, 0.75].forEach((u) => {
      drawVerticalBrand(u, (c) => {
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#0e7490';
        c.font = '900 30px "Outfit", sans-serif';
        c.fillText('LINK', -108, -6);
        c.fillStyle = '#0369a1';
        c.font = '800 34px "Outfit", sans-serif';
        c.fillText('Ocean Gel', 38, -6);
        c.fillStyle = '#0891b2';
        c.font = '700 16px "JetBrains Mono", monospace';
        c.fillText('WATERPROOF • 0.6', 6, 25);
      });
    });
  } else if (id === 'flare_writomax') {
    // Iconic 10,000-meter calibrated ruler scale printed along the jumbo barrel!
    ctx.fillStyle = '#e6f1fa';
    ctx.fillRect(0, 0, W, H);

    // Blue top/bottom rings
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(0, 0, W, 20);
    ctx.fillRect(0, H - 20, W, 20);

    // Draw ruler markings on two sides & bold brand on the other
    [0.25, 0.75].forEach((u) => {
      const cx = W * u;
      // Calibrated meter scale ticks
      const marks = ['1000m', '2000m', '4000m', '6000m', '8000m', '10000m'];
      ctx.strokeStyle = '#0f172a';
      ctx.fillStyle = '#0369a1';
      for (let i = 0; i <= 20; i++) {
        const y = 46 + (i / 20) * (H - 92);
        const major = i % 4 === 0;
        ctx.lineWidth = major ? 3.5 : 1.8;
        ctx.beginPath();
        ctx.moveTo(cx - 58, y);
        ctx.lineTo(cx - (major ? 22 : 36), y);
        ctx.stroke();

        if (major) {
          const idx = i / 4;
          ctx.save();
          ctx.translate(cx - 8, y);
          ctx.rotate(-Math.PI / 2);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = '700 14px "JetBrains Mono", monospace';
          ctx.fillText(marks[idx] || '', 0, 0);
          ctx.restore();
        }
      }

      // Brand next to scale
      ctx.save();
      ctx.translate(cx + 34, H * 0.5);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#dc2626';
      ctx.font = '900 28px "Outfit", sans-serif';
      ctx.fillText('FLARE', -118, 0);
      ctx.fillStyle = '#0f2f6b';
      ctx.font = '900 32px "Outfit", sans-serif';
      ctx.fillText('Writo-Max', 34, 0);
      ctx.restore();
    });
  } else if (id === 'agani_icy') {
    // Frosted ice-blue barrel with iconic bold red/orange ₹5 nostalgia label band
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#d8f1ff');
    g.addColorStop(0.5, '#eef9ff');
    g.addColorStop(1, '#cdeaff');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Bold crimson & amber racing stripes
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 14, W, 16);
    ctx.fillRect(0, H - 30, W, 16);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(0, 30, W, 6);

    [0.25, 0.75].forEach((u) => {
      drawVerticalBrand(u, (c) => {
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#dc2626';
        c.font = 'italic 900 36px "Outfit", sans-serif';
        c.fillText('AGANI', -84, -8);
        c.fillStyle = '#0369a1';
        c.font = '800 30px "Outfit", sans-serif';
        c.fillText('ICY GEL', 62, -8);
        c.fillStyle = '#1e3a8a';
        c.font = '700 18px "JetBrains Mono", monospace';
        c.fillText('★ 20-20 FAST FLOW ★', 0, 26);
      });
    });
  } else if (id === 'rayanolds_jetter') {
    // rayanolds_jetter: Iconic two-tone Reynolds Jetter: brushed stainless upper & royal-blue fluted lower
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#102a7a');
    g.addColorStop(0.48, '#1e40af');
    g.addColorStop(0.50, '#e2e8f0'); // Chrome junction band
    g.addColorStop(0.53, '#cbd5e1');
    g.addColorStop(1, '#94a3b8');   // Brushed stainless steel upper
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Fine brushed steel grain on upper half
    for (let y = Math.floor(H * 0.5); y < H; y += 2) {
      const a = 0.04 + hash2(y, 3.7) * 0.08;
      ctx.fillStyle = y % 4 === 0 ? `rgba(255,255,255,${a})` : `rgba(30,41,59,${a})`;
      ctx.fillRect(0, y, W, 1);
    }

    // Chrome center trim band
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, Math.floor(H * 0.49), W, 6);

    [0.25, 0.75].forEach((u) => {
      drawVerticalBrand(u, (c) => {
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#f8fafc';
        c.font = 'italic 900 34px "Outfit", sans-serif';
        c.fillText('Reynolds', -82, -8);
        c.fillStyle = '#facc15';
        c.font = '900 36px "Outfit", sans-serif';
        c.fillText('JETTER', 48, -8);
        c.fillStyle = '#bfdbfe';
        c.font = '700 16px "JetBrains Mono", monospace';
        c.fillText('RETRACTABLE • METALLIC', 0, 26);
      });
    });
  } else if (id === 'dollar_line') {
    // dollar_line: Dollar Clipper / SP-10 transluscent teal/emerald with ivory inner sleeve and white imprint
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#064e3b');
    g.addColorStop(0.5, '#047857');
    g.addColorStop(1, '#065f46');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Subtle ivory inner core reflection stripe
    ctx.fillStyle = 'rgba(241, 245, 249, 0.18)';
    ctx.fillRect(W * 0.18, 0, 32, H);
    ctx.fillRect(W * 0.68, 0, 32, H);

    // Crisp gold trim bands
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 14, W, 8);
    ctx.fillRect(0, H - 20, W, 8);

    [0.25, 0.75].forEach((u) => {
      drawVerticalBrand(u, (c) => {
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#fef3c7';
        c.font = '900 38px "Outfit", sans-serif';
        c.fillText('DOLLAR', -72, -6);
        c.fillStyle = '#34d399';
        c.font = '800 28px "Outfit", sans-serif';
        c.fillText('CLIPPER', 56, -6);
        c.fillStyle = '#a7f3d0';
        c.font = '700 16px "JetBrains Mono", monospace';
        c.fillText('SP-10 FINE WRITER • 0.5', 0, 26);
      });
    });
  } else if (id === 'classmate_octane') {
    // classmate_octane: Deep midnight navy barrel with dynamic fiery orange diagonal racing stripes & silver accents
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0f172a');
    g.addColorStop(0.5, '#172554');
    g.addColorStop(1, '#0b1329');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Energetic orange and neon-red speed chevron stripes
    for (let i = -2; i < 10; i++) {
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.moveTo(i * 84, 0);
      ctx.lineTo(i * 84 + 32, 0);
      ctx.lineTo(i * 84 + 32 - 110, H);
      ctx.lineTo(i * 84 - 110, H);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(i * 84 + 36, 0);
      ctx.lineTo(i * 84 + 44, 0);
      ctx.lineTo(i * 84 + 44 - 110, H);
      ctx.lineTo(i * 84 + 36 - 110, H);
      ctx.closePath();
      ctx.fill();
    }

    // Chrome junction rings
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 16, W, 8);
    ctx.fillRect(0, H - 24, W, 8);

    [0.25, 0.75].forEach((u) => {
      drawVerticalBrand(u, (c) => {
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#f8fafc';
        c.font = 'italic 800 28px "Outfit", sans-serif';
        c.fillText('classmate', -96, -6);
        c.fillStyle = '#ffedd5';
        c.font = '900 40px "Outfit", sans-serif';
        c.fillText('OCTANE', 38, -6);
        c.fillStyle = '#fb923c';
        c.font = '700 16px "JetBrains Mono", monospace';
        c.fillText('CONTOUR GEL • 0.5 FAST', 0, 28);
      });
    });
  } else if (id === 'camlin_solo') {
    // camlin_solo: Camlin Kokuyo Solo matte graphite barrel with neon green safety band and Japanese-styled typography
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#181e26');
    g.addColorStop(0.5, '#28323f');
    g.addColorStop(1, '#1b222c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Fine matte carbon texture
    for (let y = 0; y < H; y += 3) {
      ctx.fillStyle = hash2(y, 11) > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(0, y, W, 2);
    }

    // Neon green accent band near grip
    ctx.fillStyle = '#16a34a';
    ctx.fillRect(0, 14, W, 14);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(0, 28, W, 3);
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, H - 20, W, 8);

    [0.25, 0.75].forEach((u) => {
      drawVerticalBrand(u, (c) => {
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#e2e8f0';
        c.font = '800 32px "Outfit", sans-serif';
        c.fillText('camlin', -82, -6);
        c.fillStyle = '#4ade80';
        c.font = '900 34px "Outfit", sans-serif';
        c.fillText('SOLO', 32, -6);
        c.fillStyle = '#94a3b8';
        c.font = '700 16px "JetBrains Mono", monospace';
        c.fillText('KOKUYO RETRACTABLE • 0.7', 0, 26);
      });
    });
  } else if (id === 'unomax_geltron') {
    // unomax_geltron: Crystal-violet ultra-gel transparent body with electric magenta gradient and silver chevrons
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#581c87');
    g.addColorStop(0.5, '#9333ea');
    g.addColorStop(1, '#6b21a8');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Silver floating chevrons
    for (let i = -1; i < 7; i++) {
      ctx.fillStyle = 'rgba(245, 208, 254, 0.35)';
      ctx.beginPath();
      ctx.moveTo(i * 96, 0);
      ctx.lineTo(i * 96 + 34, 0);
      ctx.lineTo(i * 96 + 10, 70);
      ctx.lineTo(i * 96 - 24, 70);
      ctx.closePath();
      ctx.fill();
    }

    // Chrome rings
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 12, W, 8);
    ctx.fillRect(0, H - 18, W, 6);

    [0.25, 0.75].forEach((u) => {
      drawVerticalBrand(u, (c) => {
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#fdf4ff';
        c.font = '900 34px "Outfit", sans-serif';
        c.fillText('UNOMAX', -76, -6);
        c.fillStyle = '#f472b6';
        c.font = '900 34px "Outfit", sans-serif';
        c.fillText('GELTRON', 52, -6);
        c.fillStyle = '#e9d5ff';
        c.font = '700 16px "JetBrains Mono", monospace';
        c.fillText('ULTRA NEEDLE GEL • 0.5', 0, 26);
      });
    });
  } else if (id === 'rorito_termax') {
    // rorito_termax: Brushed charcoal-gunmetal alloy body with red racing blade stripes & laser-engraved typography
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#1e293b');
    g.addColorStop(0.3, '#334155');
    g.addColorStop(0.6, '#475569');
    g.addColorStop(1, '#1e293b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Fine circumferential brushed alloy hairlines
    for (let y = 0; y < H; y += 2) {
      const a = 0.04 + hash2(y, 9.1) * 0.09;
      ctx.fillStyle = y % 4 === 0 ? `rgba(255,255,255,${a})` : `rgba(15,23,42,${a})`;
      ctx.fillRect(0, y, W, 1);
    }

    // Anodized crimson red racing blade lines
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 16, W, 12);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(0, 28, W, 3);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, H - 22, W, 6);

    [0.25, 0.75].forEach((u) => {
      drawVerticalBrand(u, (c) => {
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#f8fafc';
        c.font = '900 34px "Outfit", sans-serif';
        c.fillText('RORITO', -78, -6);
        c.fillStyle = '#f87171';
        c.font = '900 34px "Outfit", sans-serif';
        c.fillText('TERMAX', 54, -6);
        c.fillStyle = '#cbd5e1';
        c.font = '700 16px "JetBrains Mono", monospace';
        c.fillText('STEEL GEL TANK • HEAVY', 0, 26);
      });
    });
  } else {
    // paker_vector: Anisotropic brushed stainless steel with crisp laser-etched branding
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#cfd6df');
    g.addColorStop(0.25, '#eef2f6');
    g.addColorStop(0.5, '#bcc5d0');
    g.addColorStop(0.75, '#edf1f6');
    g.addColorStop(1, '#cbd2dc');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Fine circumferential brushed steel hairlines
    for (let y = 0; y < H; y += 2) {
      const a = 0.04 + hash2(y, 7.3) * 0.09;
      ctx.fillStyle = y % 4 === 0 ? `rgba(255,255,255,${a})` : `rgba(40,50,65,${a})`;
      ctx.fillRect(0, y, W, 1);
    }

    // Subtle engraved gold/charcoal double band
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, H - 18, W, 4);

    [0.25, 0.75].forEach((u) => {
      drawVerticalBrand(u, (c) => {
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#1e293b';
        c.font = '800 28px "Outfit", sans-serif';
        c.fillText('P A K E R', -30, -6);
        c.fillStyle = '#475569';
        c.font = '600 16px "JetBrains Mono", monospace';
        c.fillText('VECTOR • STAINLESS', -30, 20);
      });
    });
  }

  return finalizeColorTex(canvas, 1, 1, 8);
}

/**
 * Generates engraved 15cm stainless steel classroom ruler texture.
 */
export function createSteelRulerTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 180);
  const g = ctx.createLinearGradient(0, 0, 0, 180);
  g.addColorStop(0, '#e5ebf2');
  g.addColorStop(0.5, '#cbd4df');
  g.addColorStop(1, '#dde4ec');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 180);

  // Fine brushed grain
  for (let y = 0; y < 180; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(30,41,59,0.06)';
    ctx.fillRect(0, y, 1024, 1);
  }

  // Metric millimeter & centimeter ticks along top edge
  ctx.strokeStyle = '#1e293b';
  ctx.fillStyle = '#0f172a';
  const left = 54;
  const right = 970;
  const totalMm = 150;
  for (let mm = 0; mm <= totalMm; mm++) {
    const x = left + (mm / totalMm) * (right - left);
    const isCm = mm % 10 === 0;
    const isHalf = mm % 5 === 0;
    ctx.lineWidth = isCm ? 2.6 : isHalf ? 1.8 : 1.1;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, isCm ? 54 : isHalf ? 38 : 24);
    ctx.stroke();

    if (isCm) {
      ctx.font = '700 22px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(String(mm / 10), x, 78);
    }
  }

  // Brand text
  ctx.font = '800 22px "Outfit", sans-serif';
  ctx.fillStyle = '#334155';
  ctx.textAlign = 'center';
  ctx.fillText('KAMLIN • STAINLESS STEEL • 15 CM', 512, 136);

  // Hanging hole at end
  ctx.beginPath();
  ctx.arc(26, 90, 12, 0, Math.PI * 2);
  ctx.fillStyle = '#5a3a1e';
  ctx.fill();
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2;
  ctx.stroke();

  return finalizeColorTex(canvas);
}

/**
 * Dual-tone Indian school rubber eraser textures (classic red/blue ink eraser & white/blue dust-free).
 */
export function createEraserTexture(kind: 'redblue' | 'whiteblue'): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  if (kind === 'redblue') {
    ctx.fillStyle = '#d9534f';
    ctx.fillRect(0, 0, 320, 256);
    ctx.fillStyle = '#3b6ea5';
    ctx.fillRect(320, 0, 192, 256);
    ctx.fillStyle = '#2d5582';
    ctx.fillRect(314, 0, 10, 256);

    ctx.fillStyle = '#fff5e6';
    ctx.font = '800 38px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NATRAJ', 160, 118);
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.fillText('621 • PLUMP', 160, 152);
    ctx.fillStyle = '#dbeafe';
    ctx.font = '800 24px "Outfit", sans-serif';
    ctx.fillText('INK', 416, 134);
  } else {
    ctx.fillStyle = '#f8f7f2';
    ctx.fillRect(0, 0, 512, 256);
    // Cardboard sleeve on center-right
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(150, 0, 250, 256);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(150, 18, 250, 12);
    ctx.fillRect(150, 226, 250, 12);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 42px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('APSRA', 275, 122);
    ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#fde68a';
    ctx.fillText('NON-DUST', 275, 156);
  }

  // Subtle matte rubber speckles
  for (let i = 0; i < 400; i++) {
    const x = hash2(i, 12) * 512;
    const y = hash2(i, 34) * 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }

  return finalizeColorTex(canvas);
}

/**
 * Classic Indian school terrazzo/mosaic chip floor tile texture.
 */
export function createTerrazzoFloorTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#b9b09f';
  ctx.fillRect(0, 0, 512, 512);

  // Tile grid (2x2)
  ctx.strokeStyle = 'rgba(70, 62, 52, 0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, 256, 256);
  ctx.strokeRect(256, 0, 256, 256);
  ctx.strokeRect(0, 256, 256, 256);
  ctx.strokeRect(256, 256, 256, 256);

  // Marble terrazzo chips
  const colors = ['#d8d1c4', '#7e766b', '#524b42', '#9e8f7b', '#e6dfd3'];
  for (let i = 0; i < 650; i++) {
    const x = hash2(i, 3.1) * 512;
    const y = hash2(i, 9.7) * 512;
    const s = 2.5 + hash2(i, 17.3) * 6.5;
    ctx.fillStyle = colors[i % colors.length];
    ctx.globalAlpha = 0.48;
    ctx.beginPath();
    ctx.ellipse(x, y, s, s * 0.65, hash2(i, 2.2) * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  return finalizeColorTex(canvas, 8, 8, 4);
}

/**
 * Distant classroom green chalkboard with subtle chalk physics/geometry sketches.
 */
export function createChalkboardTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 420);
  const g = ctx.createLinearGradient(0, 0, 1024, 420);
  g.addColorStop(0, '#1f4232');
  g.addColorStop(0.5, '#254d3b');
  g.addColorStop(1, '#1b3a2c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 420);

  // Chalk dust smudges
  for (let i = 0; i < 60; i++) {
    const x = hash2(i, 41) * 1024;
    const y = hash2(i, 73) * 420;
    const r = 30 + hash2(i, 19) * 90;
    const rg = ctx.createRadialGradient(x, y, 2, x, y, r);
    rg.addColorStop(0, 'rgba(235, 242, 232, 0.05)');
    rg.addColorStop(1, 'rgba(235, 242, 232, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Nostalgic subtle physics formulas & torque diagram!
  ctx.strokeStyle = 'rgba(240, 244, 235, 0.42)';
  ctx.fillStyle = 'rgba(240, 244, 235, 0.42)';
  ctx.lineWidth = 2.5;
  ctx.font = '600 32px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('PERIOD 7 — PHYSICS', 56, 68);
  ctx.font = '500 28px "JetBrains Mono", monospace';
  ctx.fillText('τ = r × F', 72, 148);
  ctx.fillText('L = I · ω', 72, 204);
  ctx.fillText('p = m · v', 72, 260);

  // Subtle vector sketch on right
  ctx.beginPath();
  ctx.arc(760, 210, 88, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(672, 210);
  ctx.lineTo(848, 210);
  ctx.moveTo(848, 210);
  ctx.lineTo(848, 120);
  ctx.stroke();

  return finalizeColorTex(canvas);
}
