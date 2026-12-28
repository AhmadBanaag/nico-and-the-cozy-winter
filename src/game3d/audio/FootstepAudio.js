import { audioManager } from '../../core/AudioManager.js';

/**
 * Physical Multi-Layer Snow Footstep Audio Engine (Phase 2).
 *
 * Pre-generates pooled variation AudioBuffers (zero per-step GC allocation)
 * combining 4 physical acoustic layers per footstep:
 *  1. Boot-heel sub-impact (damped 48–92 Hz snow-pack thump)
 *  2. Two-phase granular ice-crystal crunch (heel strike -> toe compression)
 *  3. Cold dry-snow compression creak (resonant 320–580 Hz formant)
 *  4. Subtle winter coat/trouser fabric brush
 *
 * Supports walking, running, and deep snow drifts with alternating L/R boot
 * stereo micro-panning, natural pitch/volume variation, and overlap prevention.
 */

const WALK_POOL_SIZE = 8;
const RUN_POOL_SIZE = 8;
const DEEP_POOL_SIZE = 4;

export class FootstepAudio {
  constructor() {
    this._initialized = false;
    this._walkPool = [];
    this._runPool = [];
    this._deepPool = [];
    this._lastIdx = -1;
    this._footSide = -1; // alternates -1 (left boot) / +1 (right boot)
    this._lastStepTime = 0;
  }

  _ensureInit() {
    if (this._initialized) return true;
    const ctx = audioManager.getContext();
    if (!ctx) return false;

    for (let i = 0; i < WALK_POOL_SIZE; i++) {
      this._walkPool.push(this._synthesizeSnowStepBuffer(ctx, 'walk', i));
    }
    for (let i = 0; i < RUN_POOL_SIZE; i++) {
      this._runPool.push(this._synthesizeSnowStepBuffer(ctx, 'run', i));
    }
    for (let i = 0; i < DEEP_POOL_SIZE; i++) {
      this._deepPool.push(this._synthesizeSnowStepBuffer(ctx, 'deep', i));
    }

    this._initialized = true;
    return true;
  }

  /**
   * Builds a physically layered snow footstep buffer with deterministic micro-variations.
   */
  _synthesizeSnowStepBuffer(ctx, mode, seedIdx) {
    const sr = ctx.sampleRate;
    const isRun = mode === 'run';
    const isDeep = mode === 'deep';
    const dur = isDeep ? 0.34 : isRun ? 0.20 : 0.25;
    const len = Math.floor(sr * dur);
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);

    // Deterministic pseudo-random per buffer variation so every step has unique crystal grain
    let s = (seedIdx + 1) * 9301 + (isRun ? 49297 : isDeep ? 17389 : 1013);
    const rand = () => {
      s = (s * 1664525 + 1013904223) & 0x7fffffff;
      return (s / 0x7fffffff) * 2 - 1;
    };

    // State variables for biquad/one-pole filters inside offline buffer synthesis
    let lpLow = 0;
    let lpMid = 0;
    let hpPrev = 0;
    let hpOut = 0;
    let creakPhase = 0;

    const heelFreq = (isRun ? 74 : isDeep ? 54 : 62) + rand() * 10;
    const creakFreq = (isRun ? 470 : 380) + rand() * 85;
    const toePeak = isRun ? 0.44 : isDeep ? 0.56 : 0.48;

    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const u = i / len;

      // 1. Boot-heel impact thump (fast punchy snow-pack compression)
      const thumpEnv = Math.exp(-t * (isRun ? 34 : 26));
      const thumpFreq = heelFreq * (1.0 + 0.55 * Math.exp(-t * 45));
      const thump = Math.sin(2 * Math.PI * thumpFreq * t) * thumpEnv * (isRun ? 0.46 : isDeep ? 0.34 : 0.26);

      // 2. Two-phase snow crunch envelope: heel-strike (0.04..0.28) + toe-off compression (0.34..0.78)
      const heelEnv = Math.exp(-Math.pow((u - 0.16) / 0.12, 2));
      const toeEnv = Math.exp(-Math.pow((u - toePeak) / (isDeep ? 0.22 : 0.16), 2));
      const crunchEnv = Math.min(1.0, heelEnv * 0.95 + toeEnv * (isDeep ? 1.15 : 0.85));

      // Granular ice-crystal micro-bursts (sparse high-energy impulses + crisp noise)
      const rawNoise = rand();
      const sparkle = Math.abs(rawNoise) > 0.72 ? rawNoise * 2.1 : rawNoise * 0.48;

      // High-pass for crisp ice-crystal grit (>1.6 kHz)
      hpOut = 0.86 * (hpOut + sparkle - hpPrev);
      hpPrev = sparkle;

      // Band-shaped snow body (300–1400 Hz)
      lpMid += 0.16 * (rawNoise - lpMid);
      lpLow += 0.035 * (rawNoise - lpLow);
      const snowBody = (lpMid - lpLow) * (isRun ? 1.85 : isDeep ? 2.1 : 1.35);

      // 3. Cold dry-snow compression creak/squeak (subtle narrowband friction)
      creakPhase += (2 * Math.PI * (creakFreq + Math.sin(u * 14) * 28)) / sr;
      const creakEnv = Math.exp(-Math.pow((u - 0.32) / 0.18, 2));
      const creak = Math.sin(creakPhase) * creakEnv * (0.055 + 0.035 * Math.abs(lpMid)) * (isDeep ? 1.25 : 0.85);

      // 4. Subtle winter coat/fabric swish near the end of stride
      const clothEnv = Math.exp(-Math.pow((u - 0.65) / 0.20, 2));
      const cloth = (lpMid - lpLow) * clothEnv * (isRun ? 0.24 : 0.12);

      const gritGain = isRun ? 0.48 : isDeep ? 0.40 : 0.32;
      const sample = thump + (hpOut * gritGain + snowBody * 0.42) * crunchEnv + creak + cloth;

      // Soft-clip to keep dynamic punch without harsh digital peaks
      out[i] = Math.tanh(sample * 1.15);
    }

    return buf;
  }

  /**
   * Plays a synchronized snow footstep on the player bus.
   * @param {boolean} isRunning
   * @param {Object} [opts] - { inDeepSnow?: boolean, speedRatio?: number }
   */
  playStep(isRunning = false, opts = {}) {
    if (!this._ensureInit()) return;
    const ctx = audioManager.getContext();
    const outBus = audioManager.getBus('player');
    if (!ctx || !outBus || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    // Prevent accidental double-triggers / overlapping footsteps
    const minGap = isRunning ? 0.17 : 0.28;
    if (now - this._lastStepTime < minGap) return;
    this._lastStepTime = now;

    const inDeepSnow = Boolean(opts.inDeepSnow);
    const pool = inDeepSnow ? this._deepPool : isRunning ? this._runPool : this._walkPool;

    // Pick a different variation than the previous step
    let idx = Math.floor(Math.random() * pool.length);
    if (idx === this._lastIdx && pool.length > 1) {
      idx = (idx + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length;
    }
    this._lastIdx = idx;
    this._footSide *= -1;

    const src = ctx.createBufferSource();
    src.buffer = pool[idx];
    // Natural pitch variation between left/right boots and snow density
    const baseRate = isRunning ? 1.04 : inDeepSnow ? 0.88 : 0.96;
    src.playbackRate.value = baseRate + (Math.random() - 0.5) * 0.14;

    // Slight tonal filter variation per step
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = (isRunning ? 4200 : inDeepSnow ? 2400 : 3100) + (Math.random() - 0.5) * 650;

    const gain = ctx.createGain();
    const speedScale = Math.max(0.55, Math.min(1.15, opts.speedRatio ?? 1.0));
    const baseVol = isRunning ? 0.52 : inDeepSnow ? 0.44 : 0.30;
    gain.gain.value = baseVol * speedScale * (0.90 + Math.random() * 0.20);

    // Subtle L/R stereo placement for left/right boot immersion
    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = this._footSide * 0.12;
      src.connect(tone);
      tone.connect(gain);
      gain.connect(panner);
      panner.connect(outBus);
    } else {
      src.connect(tone);
      tone.connect(gain);
      gain.connect(outBus);
    }

    src.start(now);
  }
}
