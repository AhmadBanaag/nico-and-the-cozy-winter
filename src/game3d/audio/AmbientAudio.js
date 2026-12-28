import { audioManager } from '../../core/AudioManager.js';

/**
 * Dynamic Snowy Forest Ambient Soundscape (Phase 4).
 *
 * Replaces static 3-second brown noise with an evolving, non-repetitive
 * winter atmosphere:
 *  - Seamless 8-second stereo wind bed (cross-faded loop edges -> zero seam)
 *  - Dual filtered layers: low sub-pressure forest air + sweeping pine-needle canopy hiss
 *  - Organic slow wind gust modulation (never robotic or periodic)
 *  - 3D positional distant forest life (creaking snow-weighted pines, falling snow clumps, dry twig snaps)
 *  - Roaring Stage 5 blizzard layer that ducks cleanly so the chasing monster stays audible
 */

export class AmbientAudio {
  constructor() {
    this._running = false;
    this._paused = false;
    this._muted = false;
    this._blizzardActive = false;

    this._windLowSrc = null;
    this._windCanopySrc = null;
    this._windLowFilter = null;
    this._windCanopyFilter = null;
    this._windLowGain = null;
    this._windCanopyGain = null;

    this._blizzardSrc = null;
    this._blizzardGain = null;

    this._gustPhase = Math.random() * 100;
    this._detailTimer = 5.0 + Math.random() * 6.0;
  }

  /**
   * Builds a seamless loopable stereo pink/brown noise buffer with crossfaded edges.
   */
  _createSeamlessStereoNoise(ctx, seconds = 8) {
    const sr = ctx.sampleRate;
    const len = sr * seconds;
    const fadeLen = Math.floor(sr * 0.75);
    const buf = ctx.createBuffer(2, len, sr);

    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0;
      const raw = new Float32Array(len + fadeLen);

      for (let i = 0; i < raw.length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        b3 = 0.850 * b3 + white * 0.085;
        raw[i] = (b0 + b1 + b2 + b3) * 0.65;
      }

      // Crossfade the tail over the head so loop wrap is 100% inaudible
      for (let i = 0; i < len; i++) {
        if (i < fadeLen) {
          const t = i / fadeLen;
          data[i] = raw[i] * t + raw[len + i] * (1 - t);
        } else {
          data[i] = raw[i];
        }
      }
    }
    return buf;
  }

  start() {
    if (this._running) return;
    const ctx = audioManager.getContext();
    const ambBus = audioManager.getBus('ambient');
    if (!ctx || !ambBus) return;

    this._running = true;
    const stereoNoise = this._createSeamlessStereoNoise(ctx, 8);

    // Layer 1: Low cold forest air pressure bed (80–280 Hz)
    const lowSrc = ctx.createBufferSource();
    lowSrc.buffer = stereoNoise;
    lowSrc.loop = true;

    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = 'lowpass';
    lowFilter.frequency.value = 190;
    lowFilter.Q.value = 0.8;

    const lowGain = ctx.createGain();
    lowGain.gain.value = 0.24;

    lowSrc.connect(lowFilter);
    lowFilter.connect(lowGain);
    lowGain.connect(ambBus);
    lowSrc.start();

    // Layer 2: Wind sweeping through distant pine needles (550–1500 Hz bandpass)
    const canSrc = ctx.createBufferSource();
    canSrc.buffer = stereoNoise;
    canSrc.loop = true;
    canSrc.playbackRate.value = 1.13; // Offset phase from Layer 1

    const canFilter = ctx.createBiquadFilter();
    canFilter.type = 'bandpass';
    canFilter.frequency.value = 780;
    canFilter.Q.value = 1.6;

    const canGain = ctx.createGain();
    canGain.gain.value = 0.075;

    canSrc.connect(canFilter);
    canFilter.connect(canGain);
    canGain.connect(ambBus);
    canSrc.start();

    this._windLowSrc = lowSrc;
    this._windCanopySrc = canSrc;
    this._windLowFilter = lowFilter;
    this._windCanopyFilter = canFilter;
    this._windLowGain = lowGain;
    this._windCanopyGain = canGain;
  }

  setPaused(paused) {
    this._paused = paused;
    this._syncMuteState();
  }

  setMuted(muted) {
    this._muted = muted;
    this._syncMuteState();
  }

  _syncMuteState() {
    const silent = this._paused || this._muted;
    audioManager.setAmbientMix(silent ? 0.0 : 1.0, silent ? 0.08 : 0.35);
  }

  /**
   * Evolves wind gusts and spawns subtle 3D positional distant forest details.
   */
  update(dt, playerPos) {
    if (!this._running || this._paused || this._muted) return;
    const ctx = audioManager.getContext();
    if (!ctx || ctx.state !== 'running') return;

    this._gustPhase += dt;
    // Layered irrational frequencies -> organic, non-repeating wind swells
    const gust =
      0.5 +
      0.28 * Math.sin(this._gustPhase * 0.23) +
      0.16 * Math.sin(this._gustPhase * 0.61 + 1.4) +
      0.08 * Math.sin(this._gustPhase * 1.37 + 0.7);

    const now = ctx.currentTime;
    if (this._windLowFilter && this._windLowGain) {
      this._windLowFilter.frequency.setTargetAtTime(145 + gust * 155, now, 0.25);
      this._windLowGain.gain.setTargetAtTime(0.18 + gust * 0.14, now, 0.25);
    }
    if (this._windCanopyFilter && this._windCanopyGain) {
      this._windCanopyFilter.frequency.setTargetAtTime(620 + gust * 680, now, 0.25);
      this._windCanopyGain.gain.setTargetAtTime(0.035 + gust * 0.09, now, 0.25);
    }

    // Periodic subtle distant forest life (creaking pine, falling snow clump, dry twig snap)
    if (playerPos && !this._blizzardActive) {
      this._detailTimer -= dt;
      if (this._detailTimer <= 0) {
        this._detailTimer = 7.5 + Math.random() * 11.0;
        this._playRandomDistantDetail(ctx, playerPos);
      }
    }
  }

  _createDistantPanner(ctx, playerPos, minDist = 11, maxDist = 26) {
    const angle = Math.random() * Math.PI * 2;
    const dist = minDist + Math.random() * (maxDist - minDist);
    const wx = playerPos.x + Math.cos(angle) * dist;
    const wz = playerPos.z + Math.sin(angle) * dist;

    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 3.5;
    panner.maxDistance = 36.0;
    panner.rolloffFactor = 1.4;

    if (panner.positionX) {
      panner.positionX.value = wx;
      panner.positionY.value = 1.5 + Math.random() * 4.0;
      panner.positionZ.value = wz;
    } else if (panner.setPosition) {
      panner.setPosition(wx, 2.5, wz);
    }

    // Air absorption low-pass so distant forest sounds feel genuinely far away
    const airLp = ctx.createBiquadFilter();
    airLp.type = 'lowpass';
    airLp.frequency.value = Math.max(650, 3200 - dist * 90);

    const ambBus = audioManager.getBus('ambient');
    airLp.connect(panner);
    if (ambBus) panner.connect(ambBus);
    return airLp;
  }

  _playRandomDistantDetail(ctx, playerPos) {
    const roll = Math.random();
    const out = this._createDistantPanner(ctx, playerPos);
    const now = ctx.currentTime;

    if (roll < 0.42) {
      // Distant snow-weighted pine tree groan/creak
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      const bp = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(72 + Math.random() * 24, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 1.25);

      lfo.frequency.value = 9 + Math.random() * 6;
      lfoG.gain.value = 10;
      lfo.connect(lfoG);
      lfoG.connect(osc.frequency);

      bp.type = 'bandpass';
      bp.frequency.value = 280;
      bp.Q.value = 5.0;

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.3);

      osc.connect(bp);
      bp.connect(gain);
      gain.connect(out);
      osc.start(now);
      lfo.start(now);
      osc.stop(now + 1.35);
      lfo.stop(now + 1.35);
    } else if (roll < 0.78) {
      // Heavy snow clump sliding off a distant pine branch into soft snow
      const dur = 0.42;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const u = i / len;
        const env = Math.pow(Math.sin(u * Math.PI), 1.4);
        lp += 0.15 * ((Math.random() * 2 - 1) - lp);
        data[i] = lp * env * 2.4;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.value = 0.28;
      src.connect(gain);
      gain.connect(out);
      src.start(now);
    } else {
      // Crisp distant dry branch snap in the freezing cold
      const dur = 0.065;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const t = i / ctx.sampleRate;
        data[i] = (Math.random() * 2 - 1) * Math.exp(-t * 75);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1450;
      bp.Q.value = 2.0;
      const gain = ctx.createGain();
      gain.gain.value = 0.34;
      src.connect(bp);
      bp.connect(gain);
      gain.connect(out);
      src.start(now);
    }
  }

  /** Roaring Stage 5 blizzard layer (keeps monster footsteps & breathing clear in the mix) */
  startBlizzardRoar() {
    if (this._blizzardSrc) return;
    const ctx = audioManager.getContext();
    const ambBus = audioManager.getBus('ambient');
    if (!ctx || !ambBus) return;

    this._blizzardActive = true;
    const buf = this._createSeamlessStereoNoise(ctx, 6);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 540;
    filter.Q.value = 0.75;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.32, ctx.currentTime + 1.4);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ambBus);
    src.start();

    this._blizzardSrc = src;
    this._blizzardGain = gain;
  }

  stopBlizzardRoar() {
    this._blizzardActive = false;
    if (this._blizzardSrc) {
      try {
        this._blizzardSrc.stop();
      } catch {
        // Already stopped
      }
      this._blizzardSrc.disconnect();
      this._blizzardSrc = null;
      this._blizzardGain = null;
    }
  }

  dispose() {
    this._running = false;
    this.stopBlizzardRoar();
    [this._windLowSrc, this._windCanopySrc].forEach((src) => {
      if (src) {
        try {
          src.stop();
        } catch {
          // Already stopped
        }
        src.disconnect();
      }
    });
    this._windLowSrc = null;
    this._windCanopySrc = null;
    this._windLowFilter = null;
    this._windCanopyFilter = null;
    this._windLowGain = null;
    this._windCanopyGain = null;
  }
}
