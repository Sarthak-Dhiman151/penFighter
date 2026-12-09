import { PenAcousticType } from './types';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private lastPenHitMs = 0;
  private lastDeskHitMs = 0;
  private slideGain: GainNode | null = null;
  private slideFilter: BiquadFilterNode | null = null;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.createNoiseBuffer();
      this.setupSlideLoop();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.slideGain && this.ctx && m) {
      this.slideGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 1.2;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private setupSlideLoop(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1350;
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();

    this.slideFilter = filter;
    this.slideGain = gain;
  }

  public updateSlide(maxDeskSpeed: number): void {
    if (!this.ctx || !this.slideGain || !this.slideFilter) return;
    if (this.muted || maxDeskSpeed < 0.8) {
      this.slideGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      return;
    }
    const norm = Math.min(1, (maxDeskSpeed - 0.8) / 22);
    this.slideGain.gain.setTargetAtTime(norm * 0.038, this.ctx.currentTime, 0.03);
    this.slideFilter.frequency.setTargetAtTime(900 + norm * 1400, this.ctx.currentTime, 0.04);
  }

  public playFlick(power: number, hop: boolean): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const p = Math.max(0.15, Math.min(1, power));

    // Crisp finger-snap transient on plastic/wood
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400 + p * 900 + (hop ? 350 : 0), t);
    bp.Q.value = 2.2;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.001, t);
    nGain.gain.linearRampToValueAtTime(0.16 * p, t + 0.004);
    nGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.055);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(t);
    noise.stop(t + 0.06);

    // Body thump
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(hop ? 420 : 280 + p * 90, t);
    osc.frequency.exponentialRampToValueAtTime(95, t + 0.07);
    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.18 * p, t);
    oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    osc.connect(oGain);
    oGain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  public playPenCollision(
    speed: number,
    a: PenAcousticType = 'plastic',
    b: PenAcousticType = 'plastic',
    momentum = speed * 0.65
  ): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = performance.now();
    if (now - this.lastPenHitMs < 32) return;
    this.lastPenHitMs = now;

    const t = this.ctx.currentTime;
    const intensity = Math.max(0.08, Math.min(1, (speed / 20) * 0.55 + (momentum / 14) * 0.65));
    const jitter = 0.92 + Math.random() * 0.16;

    const hasMetal = a === 'metal' || b === 'metal';
    const bothMetal = a === 'metal' && b === 'metal';
    const isHollow = a === 'hollow_gel' || b === 'hollow_gel';
    const isHeavy = a === 'heavy_plastic' || b === 'heavy_plastic';

    // Primary resonant clack tone
    const baseFreq = bothMetal
      ? 2350
      : hasMetal
        ? 1850
        : isHollow
          ? 1480
          : isHeavy
            ? 880
            : 1220;

    const osc1 = this.ctx.createOscillator();
    osc1.type = hasMetal ? 'sine' : 'triangle';
    osc1.frequency.setValueAtTime(baseFreq * jitter, t);
    osc1.frequency.exponentialRampToValueAtTime(baseFreq * 0.68 * jitter, t + (hasMetal ? 0.14 : 0.055));

    const g1 = this.ctx.createGain();
    g1.gain.setValueAtTime(0.24 * intensity, t);
    g1.gain.exponentialRampToValueAtTime(0.0008, t + (hasMetal ? 0.16 : 0.06));
    osc1.connect(g1);
    g1.connect(this.ctx.destination);
    osc1.start(t);
    osc1.stop(t + 0.18);

    // Secondary harmonic ping (especially vivid for Paker Vector steel!)
    const osc2 = this.ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(baseFreq * (hasMetal ? 1.92 : 1.54) * jitter, t);
    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime((hasMetal ? 0.14 : 0.08) * intensity, t);
    g2.gain.exponentialRampToValueAtTime(0.0008, t + (hasMetal ? 0.22 : 0.04));
    osc2.connect(g2);
    g2.connect(this.ctx.destination);
    osc2.start(t);
    osc2.stop(t + 0.24);

    // Sharp click transient
    const ns = this.ctx.createBufferSource();
    ns.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 2800 * jitter;
    hp.Q.value = 1.8;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.18 * intensity, t);
    ng.gain.exponentialRampToValueAtTime(0.0008, t + 0.025);
    ns.connect(hp);
    hp.connect(ng);
    ng.connect(this.ctx.destination);
    ns.start(t);
    ns.stop(t + 0.03);
  }

  public playDeskTap(speed: number, acoustic: PenAcousticType = 'plastic'): void {
    if (this.muted || !this.ctx) return;
    const now = performance.now();
    if (now - this.lastDeskHitMs < 42) return;
    this.lastDeskHitMs = now;

    const t = this.ctx.currentTime;
    const intensity = Math.max(0.04, Math.min(0.85, speed / 12));
    const jitter = 0.9 + Math.random() * 0.2;

    // Warm hollow teakwood bench "tok"
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const f = acoustic === 'metal' ? 520 : acoustic === 'heavy_plastic' ? 310 : 410;
    osc.frequency.setValueAtTime(f * jitter, t);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.045);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.13 * intensity, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.05);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  public playObstacleHit(kind: 'eraser' | 'ruler', speed: number): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const intensity = Math.max(0.08, Math.min(0.9, speed / 14));

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    if (kind === 'eraser') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(195, t);
      osc.frequency.exponentialRampToValueAtTime(88, t + 0.08);
      g.gain.setValueAtTime(0.2 * intensity, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.095);
    } else {
      // Resonant 15cm steel ruler "zink!"
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1650 + Math.random() * 180, t);
      osc.frequency.exponentialRampToValueAtTime(1280, t + 0.22);
      g.gain.setValueAtTime(0.18 * intensity, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.25);
    }
  }

  public playEdgeTick(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.08);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  public playKO(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    // Dramatic downward whoosh + crisp impact chime
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(90, t + 0.36);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1200, t);
    lp.frequency.exponentialRampToValueAtTime(260, t + 0.36);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.4);

    // Floor clatter bounce slightly delayed
    [0.26, 0.35, 0.42].forEach((delay, idx) => {
      if (!this.ctx) return;
      const cl = this.ctx.createOscillator();
      cl.type = 'triangle';
      cl.frequency.setValueAtTime(920 - idx * 140, t + delay);
      cl.frequency.exponentialRampToValueAtTime(420, t + delay + 0.045);
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.09 / (idx + 1), t + delay);
      cg.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.05);
      cl.connect(cg);
      cg.connect(this.ctx.destination);
      cl.start(t + delay);
      cl.stop(t + delay + 0.055);
    });
  }

  public playVictoryBell(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    // Bright warm nostalgic chord
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const start = t + i * 0.075;
      osc.frequency.setValueAtTime(freq, start);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.11, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, start + 0.55);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.58);
    });
  }

  public playGripSave(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    // Short subtle elastomer-on-wood brake chirp
    const ns = this.ctx.createBufferSource();
    ns.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1900, t);
    bp.frequency.exponentialRampToValueAtTime(1100, t + 0.09);
    bp.Q.value = 6.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    ns.connect(bp);
    bp.connect(g);
    g.connect(this.ctx.destination);
    ns.start(t);
    ns.stop(t + 0.11);
  }

  public playHover(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1120, t);
    osc.frequency.exponentialRampToValueAtTime(640, t + 0.016);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.018, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.018);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.02);
  }

  public playClick(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(840, t);
    osc.frequency.exponentialRampToValueAtTime(320, t + 0.028);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.065, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.036);
  }
}

export const soundEngine = new SoundEngine();
