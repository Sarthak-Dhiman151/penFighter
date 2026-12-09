// Generates procedural "Crumpled Indian School Notebook Paper" & "Ballpoint Pen Cross-Hatch"
// textures on startup and binds them to CSS custom properties on :root.

function hash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Generates a realistic crumpled ruled notebook paper texture with:
 * - Multi-scale polyhedral crumple facets (light ridges + shadow valleys)
 * - Sharp paper fold crease lines
 * - Faint horizontal school-notebook blue ruled lines
 * - Fine paper fibers & tiny ballpoint ink specks
 */
function buildCrumpledPaperDataUrl(ruled = true): string {
  const W = 512;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // 1. Base warm off-white school notebook paper
  ctx.fillStyle = '#f6f0e2';
  ctx.fillRect(0, 0, W, H);

  // 2. Soft low-frequency paper blotches & age toning
  for (let i = 0; i < 28; i++) {
    const cx = hash(i, 1.3) * W;
    const cy = hash(i, 2.7) * H;
    const r = 60 + hash(i, 4.1) * 130;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    const warm = i % 2 === 0;
    g.addColorStop(0, warm ? 'rgba(214, 196, 162, 0.14)' : 'rgba(255, 253, 247, 0.22)');
    g.addColorStop(1, 'rgba(246, 240, 226, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // 3. Crumpled paper facets & sharp crease ridges (simulates a page crumpled & flattened out)
  for (let i = 0; i < 64; i++) {
    const x1 = hash(i, 11.1) * W;
    const y1 = hash(i, 17.3) * H;
    const ang = hash(i, 23.7) * Math.PI * 2;
    const len = 70 + hash(i, 31.9) * 240;
    const x2 = x1 + Math.cos(ang) * len;
    const y2 = y1 + Math.sin(ang) * len;

    // Normal vector perpendicular to crease
    const nx = -Math.sin(ang);
    const ny = Math.cos(ang);
    const spread = 10 + hash(i, 41.2) * 24;

    const grad = ctx.createLinearGradient(
      (x1 + x2) * 0.5 - nx * spread,
      (y1 + y2) * 0.5 - ny * spread,
      (x1 + x2) * 0.5 + nx * spread,
      (y1 + y2) * 0.5 + ny * spread
    );
    grad.addColorStop(0, 'rgba(130, 114, 88, 0)');
    grad.addColorStop(0.46, 'rgba(128, 112, 86, 0.11)');
    grad.addColorStop(0.51, 'rgba(255, 254, 250, 0.28)');
    grad.addColorStop(1, 'rgba(255, 254, 250, 0)');

    ctx.save();
    ctx.strokeStyle = grad;
    ctx.lineWidth = spread * 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    // Slight organic bend in the fold crease
    const mx = (x1 + x2) * 0.5 + nx * (hash(i, 53.1) - 0.5) * 18;
    const my = (y1 + y2) * 0.5 + ny * (hash(i, 61.7) - 0.5) * 18;
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(mx, my, x2, y2);
    ctx.stroke();

    // Fine crisp white/shadow ridge core along the fold
    ctx.strokeStyle =
      i % 3 === 0 ? 'rgba(115, 98, 72, 0.13)' : 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(mx, my, x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  // 4. Ruled Indian school notebook horizontal blue lines (slightly wavy from paper crumples)
  if (ruled) {
    const lineSpacing = 28;
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(42, 102, 198, 0.20)';
    for (let y = lineSpacing; y < H; y += lineSpacing) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 24) {
        const wobbleY = y + Math.sin(x * 0.045 + y * 0.1) * 0.65;
        if (x === 0) ctx.moveTo(x, wobbleY);
        else ctx.lineTo(x, wobbleY);
      }
      ctx.stroke();
    }
  }

  // 5. Fine paper fibers & tiny stray blue ballpoint ink specks
  for (let i = 0; i < 1200; i++) {
    const x = hash(i, 71.3) * W;
    const y = hash(i, 83.9) * H;
    if (i < 22) {
      // Tiny accidental ballpoint ink speck
      ctx.fillStyle = 'rgba(20, 44, 118, 0.22)';
      ctx.fillRect(x, y, 1.5, 1.5);
    } else {
      ctx.fillStyle =
        i % 2 === 0 ? 'rgba(110, 95, 70, 0.055)' : 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(x, y, 2, 1);
    }
  }

  return canvas.toDataURL('image/png');
}

/**
 * Generates a dark ballpoint-ink scribbled header texture so dark headers look
 * shaded in with dense pen strokes on crumpled paper rather than flat digital black.
 */
function buildDarkInkScribbleDataUrl(): string {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#152244';
  ctx.fillRect(0, 0, S, S);

  // Dense diagonal ballpoint pen cross-hatching
  ctx.strokeStyle = 'rgba(10, 17, 36, 0.72)';
  ctx.lineWidth = 1.4;
  for (let i = -S; i < S * 2; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i - S, S);
    ctx.stroke();
  }

  // Occasional paper-tooth gaps & pen sheen highlights
  ctx.strokeStyle = 'rgba(246, 240, 226, 0.09)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 42; i++) {
    const x = hash(i, 9.1) * S;
    const y = hash(i, 14.7) * S;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 9, y - 9);
    ctx.stroke();
  }

  return canvas.toDataURL('image/png');
}

let initialized = false;

export function initPaperTheme(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  const crumpledUrl = buildCrumpledPaperDataUrl(true);
  const darkInkUrl = buildDarkInkScribbleDataUrl();

  const root = document.documentElement;
  root.style.setProperty('--crumpled-paper-img', `url("${crumpledUrl}")`);
  root.style.setProperty('--dark-ink-img', `url("${darkInkUrl}")`);
}
