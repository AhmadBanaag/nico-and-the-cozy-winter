import { audioManager } from '../core/AudioManager.js';
import { FootstepAudio } from './audio/FootstepAudio.js';
import { InteractionAudio } from './audio/InteractionAudio.js';
import { AmbientAudio } from './audio/AmbientAudio.js';
import { MonsterAudio } from './audio/MonsterAudio.js';

/**
 * Unified 3D Horror Audio Coordinator (GDD Day 5).
 *
 * Composes:
 *  - FootstepAudio    (multi-layer physical snow footsteps)
 *  - InteractionAudio (4-stage material-specific snow pickups, gear, cold breath)
 *  - AmbientAudio     (seamless stereo winter wind, gusts, distant forest life, blizzard)
 *  - MonsterAudio     (stride-synced 3D spatial footsteps, proximity breathing, 5-beat physical grab)
 *
 * Syncs Web Audio HRTF 3D listener to the Three.js camera and manages dynamic
 * mixing (total silence preludes, chase ducking, pause/resume).
 */

const COZY_ECHO_NOTES = [523.25, 659.25, 587.33, 523.25, 440.0, 392.0];

export class HorrorAudio {
  constructor() {
    this.footsteps = new FootstepAudio();
    this.interactions = new InteractionAudio();
    this.ambient = new AmbientAudio();
    this.monster = new MonsterAudio();

    this._silenceTimer = 0;
    this._echoCooldown = 30 + Math.random() * 22;
    this._paused = false;
  }

  startAmbience() {
    this.ambient.start();
    this.monster._decodeJumpscareIfReady();
  }

  setAmbientMuted(muted) {
    this.ambient.setMuted(muted);
  }

  setPaused(paused) {
    this._paused = paused;
    this.ambient.setPaused(paused);
    this.monster.setPaused(paused);
  }

  /**
   * Sync Web Audio 3D listener with the player's camera & evolve dynamic ambience.
   */
  updateListener(camera, dt) {
    if (this._paused) return;

    const ctx = audioManager.getContext();
    if (ctx && ctx.state === 'running' && camera) {
      const listener = ctx.listener;
      const pos = camera.position;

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

      this.ambient.update(dt, pos);
    }

    // Manage sudden total silence window
    if (this._silenceTimer > 0) {
      this._silenceTimer -= dt;
      if (this._silenceTimer <= 0) {
        this.ambient.setMuted(false);
      }
      return;
    }

    // Periodically drift a distorted, detuned echo of the cozy 2D melody in the wind
    this._echoCooldown -= dt;
    if (this._echoCooldown <= 0) {
      this._echoCooldown = 38 + Math.random() * 28;
      this.playDistortedCozyEcho();
    }
  }

  /** Sudden total silence (GDD encounter prelude) */
  triggerTotalSilence(durationSec = 3.5) {
    this._silenceTimer = Math.max(this._silenceTimer, durationSec);
    this.ambient.setMuted(true);
  }

  /** Dynamic chase mixing: subtly pulls ambience down so monster footsteps & breathing lead */
  setChaseIntensity(intensity01) {
    if (this._silenceTimer > 0 || this._paused) return;
    const clamped = Math.max(0, Math.min(1, intensity01));
    audioManager.setAmbientMix(1.0 - clamped * 0.42, 0.35);
  }

  // --- Player Foley Delegation ---
  playPlayerStep(isRunning, opts) {
    if (this._paused) return;
    this.footsteps.playStep(isRunning, opts);
  }

  playSnowPickup(materialType) {
    if (this._paused) return;
    this.interactions.playSnowPickup(materialType);
  }

  playFlashlightClick(turningOn) {
    this.interactions.playFlashlightClick(turningOn);
  }

  playColdBreath(intensity) {
    if (this._paused) return;
    this.interactions.playColdBreath(intensity);
  }

  playHandRub() {
    if (this._paused) return;
    this.interactions.playHandRub();
  }

  playDynamoCrank(chargeRatio) {
    if (this._paused) return;
    this.interactions.playDynamoCrank(chargeRatio);
  }

  // --- Monster Presence, Movement & 5-Beat Grab Delegation ---
  playMonsterFootstep(worldPos, playerPos, isChasing = false) {
    this.monster.playMonsterFootstep(worldPos, playerPos, isChasing);
  }

  playBarkScrape(worldPos, playerPos) {
    this.monster.playBarkScrape(worldPos, playerPos);
  }

  playProximityBreath(worldPos, playerPos, intensity = 0.5) {
    this.monster.playProximityBreath(worldPos, playerPos, intensity);
  }

  playSightingSubDrop() {
    this.monster.playSightingSubDrop();
  }

  playHeartbeat(intensity01 = 0.5) {
    this.monster.playHeartbeat(intensity01);
  }

  playJumpscareAudio(durationSec = 1.25) {
    this.monster.playJumpscareAudio(durationSec);
  }

  playJumpscareLunge() {
    this.monster.playJumpscareLunge();
  }

  playJumpscareGrab() {
    this.monster.playJumpscareGrab();
  }

  playJumpscareCloseup() {
    this.monster.playJumpscareCloseup();
  }

  playJumpscareFinalImpact() {
    this.monster.playJumpscareFinalImpact();
  }

  playUnansweredDoorKnocks() {
    this.monster.playUnansweredDoorKnocks();
  }

  startBlizzardRoar() {
    this.ambient.startBlizzardRoar();
  }

  playCabinStretchGroan() {
    this.ambient.playCabinStretchGroan();
  }

  stopBlizzardRoar() {
    this.ambient.stopBlizzardRoar();
  }

  /**
   * Plays the GDD directional sound cue for the Stalker's current stage (1..4)
   * with distance-filtered 3D HRTF positioning.
   */
  playStageCue(stage, worldPos, playerPos = null) {
    if (this._paused) return;
    const ctx = audioManager.getContext();
    if (!ctx || ctx.state !== 'running') return;

    if (stage === 1) this.monster.playBarkScrape(worldPos, playerPos);
    else if (stage === 2) this.monster.playProximityBreath(worldPos, playerPos, 0.72);
    else if (stage === 3) this._playDryFluttering(ctx, worldPos, playerPos);
    else if (stage >= 4) this._playMimicCall(ctx, worldPos, playerPos);
  }

  /** Stage 3 (The Seeker): Dry tattered cloth / pine-needle fluttering in the dark */
  _playDryFluttering(ctx, worldPos, playerPos) {
    const { input } = this.monster._createSpatialOut(ctx, worldPos, playerPos);
    const now = ctx.currentTime;

    for (let b = 0; b < 4; b++) {
      const t0 = now + b * 0.12 + Math.random() * 0.03;
      const dur = 0.08;
      const count = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, count, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < count; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / count) * Math.PI);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450 + b * 140, t0);
      bp.Q.value = 1.6;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.28, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(input);
      src.start(t0);
    }
  }

  /** Stage 4 (The Mimic): Faint, wind-warped distant familiar call */
  _playMimicCall(ctx, worldPos, playerPos) {
    const { input } = this.monster._createSpatialOut(ctx, worldPos, playerPos);
    const now = ctx.currentTime;

    [415.0, 349.2].forEach((f, idx) => {
      const t0 = now + idx * 0.44;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * (0.98 + Math.random() * 0.04), t0);
      osc.frequency.linearRampToValueAtTime(f * 0.90, t0 + 0.48);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(880, t0);
      filter.Q.setValueAtTime(3.2, t0);

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.24, t0 + 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.54);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(input);
      osc.start(t0);
      osc.stop(t0 + 0.58);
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

      const detuned = freq * (0.94 - idx * 0.008);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(detuned, t0);
      osc.frequency.linearRampToValueAtTime(detuned * 0.97, t0 + 0.85);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(600, t0);

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.16, t0 + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 1.1);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(musicOut);
      osc.start(t0);
      osc.stop(t0 + 1.15);
    });
  }

  /** Warm gentle sunrise chord for Neutral & True Endings */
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
    this.ambient.dispose();
    audioManager.setAmbientMix(1.0, 0.1);
  }
}
