import { audioManager } from '../core/AudioManager.js';

/**
 * Spatial 3D Horror Audio & Atmospheric Dread Engine (GDD Day 5).
 *
 * Uses Web Audio HRTF PannerNodes synced to the Three.js camera so every
 * Stalker cue (creaking wood, wet breathing, dry fluttering, Mimic voice)
 * is directionally audible in the darkness.
 *
 * Also drives GDD atmospheric details:
 *  - Wind morphing into slow, detuned echoes of the cozy 2D tune.
 *  - Sudden total silence before Stalker arrivals.
 */

const COZY_ECHO_NOTES = [523.25, 659.25, 587.33, 523.25, 440.0, 392.0];

export class HorrorAudio {
  constructor() {
    this._silenceTimer = 0;
    this._echoCooldown = 28 + Math.random() * 20;
    this._paused = false;
  }

  setPaused(paused) {
    this._paused = paused;
  }

  /**
   * Sync Web Audio 3D listener with the player's camera position & orientation.
   */
  updateListener(camera, dt) {
    if (this._paused) return;

    const ctx = audioManager.getContext();
    if (ctx && ctx.state === 'running' && camera) {
      const listener = ctx.listener;
      const pos = camera.position;

      // Forward (-Z in camera local space) & Up (+Y)
      const fwdX = -Math.sin(camera.rotation.y) * Math.cos(camera.rotation.x);
      const fwdY = Math.sin(camera.rotation.x);
      const fwdZ = -Math.cos(camera.rotation.y) * Math.cos(camera.rotation.x);

      if (listener.positionX) {
        listener.positionX.value = pos.x;
        listener.positionY.value = pos.y;
        listener.positionZ.value = pos.z;
        listener.forwardX.value = fwdX;
        listener.forwardY.value = fwdY;
        listener.forwardZ.value = fwdZ;
        listener.upX.value = 0;
        listener.upY.value = 1;
        listener.upZ.value = 0;
      } else if (listener.setPosition) {
        listener.setPosition(pos.x, pos.y, pos.z);
        listener.setOrientation(fwdX, fwdY, fwdZ, 0, 1, 0);
      }
    }

    // Manage sudden total silence window
    if (this._silenceTimer > 0) {
      this._silenceTimer -= dt;
      if (this._silenceTimer <= 0) {
        audioManager.setForestWindMuted(false);
      }
      return;
    }

    // Periodically drift a distorted, detuned echo of the cozy 2D melody in the wind
    this._echoCooldown -= dt;
    if (this._echoCooldown <= 0) {
      this._echoCooldown = 36 + Math.random() * 28;
      this.playDistortedCozyEcho();
    }
  }

  /** Sudden total silence (GDD creepy detail / encounter prelude) */
  triggerTotalSilence(durationSec = 3.5) {
    this._silenceTimer = Math.max(this._silenceTimer, durationSec);
    audioManager.setForestWindMuted(true);
  }

  _createPanner(ctx, worldPos) {
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 3.0;
    panner.maxDistance = 38.0;
    panner.rolloffFactor = 1.35;

    if (panner.positionX) {
      panner.positionX.value = worldPos.x;
      panner.positionY.value = worldPos.y ?? 1.8;
      panner.positionZ.value = worldPos.z;
    } else if (panner.setPosition) {
      panner.setPosition(worldPos.x, worldPos.y ?? 1.8, worldPos.z);
    }

    const sfxOut = audioManager.getSfxNode();
    if (sfxOut) panner.connect(sfxOut);
    return panner;
  }

  /**
   * Plays the GDD directional sound cue for the Stalker's current stage (1..4).
   */
  playStageCue(stage, worldPos) {
    if (this._paused) return;
    const ctx = audioManager.getContext();
    if (!ctx || ctx.state !== 'running') return;

    if (stage === 1) this._playCreakingWood(ctx, worldPos);
    else if (stage === 2) this._playWetBreathing(ctx, worldPos);
    else if (stage === 3) this._playDryFluttering(ctx, worldPos);
    else if (stage >= 4) this._playMimicCall(ctx, worldPos);
  }

  /** Stage 1 (The Shape): Creaking wood in the pines */
  _playCreakingWood(ctx, worldPos) {
    const now = ctx.currentTime;
    const panner = this._createPanner(ctx, worldPos);

    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92 + Math.random() * 22, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 1.15);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(14 + Math.random() * 8, now);
    lfoGain.gain.setValueAtTime(16, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(360, now);
    filter.Q.setValueAtTime(4.5, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.45, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(panner);

    osc.start(now);
    lfo.start(now);
    osc.stop(now + 1.25);
    lfo.stop(now + 1.25);
  }

  /** Stage 2 (The Listener): Wet, raspy breathing */
  _playWetBreathing(ctx, worldPos) {
    const now = ctx.currentTime;
    const panner = this._createPanner(ctx, worldPos);
    const duration = 1.35;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < sampleCount; i++) {
      const t = i / sampleCount;
      const env = Math.sin(t * Math.PI) ** 1.4;
      const wetMod = 0.65 + 0.35 * Math.sin(t * Math.PI * 26);
      data[i] = (Math.random() * 2 - 1) * env * wetMod;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(440, now);
    filter.frequency.linearRampToValueAtTime(280, now + duration);
    filter.Q.setValueAtTime(3.2, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.55, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  /** Stage 3 (The Seeker): Dry fluttering in the dark */
  _playDryFluttering(ctx, worldPos) {
    const now = ctx.currentTime;
    const panner = this._createPanner(ctx, worldPos);

    for (let b = 0; b < 5; b++) {
      const t0 = now + b * 0.11 + Math.random() * 0.03;
      const dur = 0.075;
      const count = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, count, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < count; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / count) * Math.PI);
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;

      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(1600 + b * 180, t0);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.32, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      src.start(t0);
      src.stop(t0 + dur + 0.01);
    }
  }

  /** Stage 4 (The Mimic): Extra phantom footstep + eerie distant familiar call */
  _playMimicCall(ctx, worldPos) {
    const now = ctx.currentTime;
    const panner = this._createPanner(ctx, worldPos);

    // Soft hollow two-note eerie vocal call (like a distant child's voice warped by wind)
    const freqs = [415.0, 349.2];
    freqs.forEach((f, idx) => {
      const t0 = now + idx * 0.42;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * (0.98 + Math.random() * 0.04), t0);
      osc.frequency.linearRampToValueAtTime(f * 0.91, t0 + 0.45);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(980, t0);
      filter.Q.setValueAtTime(3.0, t0);

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.28, t0 + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.52);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      osc.start(t0);
      osc.stop(t0 + 0.55);
    });
  }

  /** Distorted, detuned echo of the cozy 2D melody drifting in the wind */
  playDistortedCozyEcho() {
    if (this._paused) return;
    const ctx = audioManager.getContext();
    const musicOut = audioManager.getMusicNode();
    if (!ctx || !musicOut || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    COZY_ECHO_NOTES.forEach((freq, idx) => {
      const t0 = now + idx * 0.95;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      // Slightly flat & warbling for eerie memory distortion
      const detuned = freq * (0.94 - idx * 0.008);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(detuned, t0);
      osc.frequency.linearRampToValueAtTime(detuned * 0.97, t0 + 0.85);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(620, t0);

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.18, t0 + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 1.1);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(musicOut);
      osc.start(t0);
      osc.stop(t0 + 1.15);
    });
  }

  /** Single loud capture shriek (the only jumpscare in the game) */
  playCaptureShriek() {
    const ctx = audioManager.getContext();
    const sfxOut = audioManager.getSfxNode();
    if (!ctx || !sfxOut || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const dur = 0.85;

    [680, 742, 1390].forEach((f) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.42, now + dur);

      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      osc.connect(gain);
      gain.connect(sfxOut);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    });
  }

  /** Three slow, hollow unanswered wooden door knocks in the dark (Bad Ending) */
  playUnansweredDoorKnocks() {
    const ctx = audioManager.getContext();
    const sfxOut = audioManager.getSfxNode();
    if (!ctx || !sfxOut || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    [0.0, 0.58, 1.18].forEach((offset) => {
      const t0 = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(145, t0);
      osc.frequency.exponentialRampToValueAtTime(62, t0 + 0.11);

      gain.gain.setValueAtTime(0.55, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);

      osc.connect(gain);
      gain.connect(sfxOut);
      osc.start(t0);
      osc.stop(t0 + 0.16);
    });
  }

  /** Roaring blizzard wind layer for Stage 5 Final Chase */
  startBlizzardRoar() {
    const ctx = audioManager.getContext();
    const sfxOut = audioManager.getSfxNode();
    if (!ctx || !sfxOut || this._blizzardSrc) return;

    const count = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, count, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < count; i++) {
      last = (last + 0.05 * (Math.random() * 2 - 1)) / 1.05;
      data[i] = last * 4.5;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 480;
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.value = 0.001;
    gain.gain.linearRampToValueAtTime(0.42, ctx.currentTime + 1.2);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(sfxOut);
    src.start();

    this._blizzardSrc = src;
    this._blizzardGain = gain;
  }

  stopBlizzardRoar() {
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

  /** Warm crackling fireplace + gentle sunrise chord for Neutral & True Endings */
  playWarmEndingChord(isTrueEnding = false) {
    const ctx = audioManager.getContext();
    const musicOut = audioManager.getMusicNode();
    if (!ctx || !musicOut || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const notes = isTrueEnding ? [261.63, 329.63, 392.0, 523.25, 659.25] : [261.63, 329.63, 392.0];
    notes.forEach((freq, i) => {
      const t0 = now + i * 0.16;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.22, t0 + 0.35);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 4.8);

      osc.connect(gain);
      gain.connect(musicOut);
      osc.start(t0);
      osc.stop(t0 + 5.0);
    });
  }

  dispose() {
    this._silenceTimer = 0;
    this.stopBlizzardRoar();
  }
}
