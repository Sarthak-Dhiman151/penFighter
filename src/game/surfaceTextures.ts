import * as THREE from 'three';

export interface SurfaceTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function toTexture(c: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/**
 * Procedural PBR-ish maps for non-teak table surfaces (laminate, cork, felt, glass, marble).
 */
export function createSurfaceTextures(
  id: 'laminate' | 'cork' | 'felt' | 'glass' | 'marble'
): SurfaceTextureSet {
  const W = 512;
  const H = 512;
  const [cM, m] = makeCanvas(W, H);
  const [cB, b] = makeCanvas(W, H);
  const [cR, r] = makeCanvas(W, H);

  // Neutral bump & roughness base; each case overrides as needed
  b.fillStyle = '#808080';
  b.fillRect(0, 0, W, H);

  if (id === 'laminate') {
    m.fillStyle = '#d9d3c3';
    m.fillRect(0, 0, W, H);
    for (let i = 0; i < 9000; i++) {
      const x = hash2(i, 3) * W;
      const y = hash2(i, 9) * H;
      m.fillStyle = hash2(i, 17) > 0.5 ? 'rgba(170,162,146,0.10)' : 'rgba(250,247,238,0.12)';
      m.fillRect(x, y, 2, 2);
    }
    r.fillStyle = '#8a8a8a';
    r.fillRect(0, 0, W, H);
  } else if (id === 'cork') {
    m.fillStyle = '#b98a55';
    m.fillRect(0, 0, W, H);
    const cols = ['#8f6236', '#d4a871', '#a57443', '#6e4a27', '#c99a63'];
    for (let i = 0; i < 2600; i++) {
      const x = hash2(i, 5) * W;
      const y = hash2(i, 13) * H;
      const s = 1.5 + hash2(i, 21) * 4;
      m.globalAlpha = 0.75;
      m.fillStyle = cols[i % cols.length];
      m.beginPath();
      m.ellipse(x, y, s, s * 0.8, hash2(i, 2) * Math.PI, 0, Math.PI * 2);
      m.fill();
      // Granule relief for bump map
      const g = Math.floor(90 + hash2(i, 31) * 140);
      b.fillStyle = `rgb(${g},${g},${g})`;
      b.beginPath();
      b.arc(x, y, s, 0, Math.PI * 2);
      b.fill();
    }
    m.globalAlpha = 1;
    r.fillStyle = '#a0a0a0';
    r.fillRect(0, 0, W, H);
  } else if (id === 'felt') {
    m.fillStyle = '#2f5a52';
    m.fillRect(0, 0, W, H);
    for (let i = 0; i < 9000; i++) {
      const x = hash2(i, 7) * W;
      const y = hash2(i, 11) * H;
      const a = hash2(i, 19) * Math.PI;
      const len = 3 + hash2(i, 23) * 6;
      m.strokeStyle = hash2(i, 29) > 0.5 ? 'rgba(120,175,160,0.16)' : 'rgba(10,30,28,0.18)';
      m.lineWidth = 1;
      m.beginPath();
      m.moveTo(x, y);
      m.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      m.stroke();
      b.strokeStyle = `rgba(${Math.floor(90 + hash2(i, 37) * 120)},0,0,0.5)`;
      b.beginPath();
      b.moveTo(x, y);
      b.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      b.stroke();
    }
    r.fillStyle = '#d0d0d0';
    r.fillRect(0, 0, W, H);
  } else if (id === 'glass') {
    const g = m.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#e6f6f9');
    g.addColorStop(0.5, '#cfe9ee');
    g.addColorStop(1, '#b6d9e2');
    m.fillStyle = g;
    m.fillRect(0, 0, W, H);
    for (let i = 0; i < 6; i++) {
      m.fillStyle = 'rgba(255,255,255,0.32)';
      m.beginPath();
      const x = hash2(i, 41) * W;
      m.moveTo(x, 0);
      m.lineTo(x + 40, 0);
      m.lineTo(x - 60, H);
      m.lineTo(x - 100, H);
      m.closePath();
      m.fill();
    }
    r.fillStyle = '#2a2a2a';
    r.fillRect(0, 0, W, H);
  } else {
    // marble
    m.fillStyle = '#ece8e1';
    m.fillRect(0, 0, W, H);
    for (let i = 0; i < 10; i++) {
      const cx = hash2(i, 51) * W;
      const cy = hash2(i, 53) * H;
      const rg = m.createRadialGradient(cx, cy, 4, cx, cy, 120 + hash2(i, 57) * 100);
      rg.addColorStop(0, 'rgba(200,192,180,0.28)');
      rg.addColorStop(1, 'rgba(200,192,180,0)');
      m.fillStyle = rg;
      m.fillRect(0, 0, W, H);
    }
    for (let i = 0; i < 16; i++) {
      let x = hash2(i, 61) * W;
      let y = 0;
      m.beginPath();
      m.moveTo(x, y);
      m.strokeStyle = `rgba(120,113,102,${0.3 + hash2(i, 63) * 0.35})`;
      m.lineWidth = 0.8 + hash2(i, 67) * 2.2;
      while (y < H) {
        y += 18 + hash2(i, y) * 20;
        x += (hash2(i, y + 3) - 0.5) * 40;
        m.lineTo(x, y);
      }
      m.stroke();
    }
    r.fillStyle = '#4a4a4a';
    r.fillRect(0, 0, W, H);
  }

  return {
    map: toTexture(cM, true),
    bumpMap: toTexture(cB, false),
    roughnessMap: toTexture(cR, false),
  };
}
