import { eventBus } from './EventBus.js';
import { settings } from './Settings.js';

/**
 * Lightweight Web Audio synthesizer for sincere cozy UI sounds and
 * gentle winter music-box ambience. All gain buses respond live to
 * Settings (Master, Music, SFX).
 */
class AudioManager {
  constructor() {
    this._ctx = null;
    this._masterGain = null;
    this._musicGain = null;
    this._sfxGain = null;
    this._musicTimer = null;
    this._musicPlaying = false;
    this._noteIndex = 0;

    // Gentle cozy winter music-box melody in C major / A minor pentatonic
    this._melody = [
      523.25, 659.25, 783.99, 659.25,
      587.33, 659.25, 523.25, 440.0,
      392.0,  523.25, 659.25, 587.33,
      523.25, null,   440.0,  null,
    ];

    eventBus.on('settings:changed', ({ settings: s }) => {
      this._applyVolumes(s);
    });
  }

  unlock() {
    if (!this._ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this._ctx = new AudioCtx();

      this._masterGain = this._ctx.createGain();
      this._musicGain = this._ctx.createGain();
      this._sfxGain = this._ctx.createGain();

      this._musicGain.connect(this._masterGain);
      this._sfxGain.connect(this._masterGain);
      this._masterGain.connect(this._ctx.destination);

      this._applyVolumes(settings.getAll());
    }

    if (this._ctx.state === 'suspended') {
      this._ctx.resume().catch(() => {});
    }
  }

  getContext() {
    this.unlock();
    return this._ctx;
  }

  getSfxNode() {
    this.unlock();
    return this._sfxGain;
  }

  getMusicNode() {
    this.unlock();
    return this._musicGain;
  }

  _applyVolumes(s) {
    if (!this._ctx) return;
    const now = this._ctx.currentTime;
    this._masterGain.gain.setTargetAtTime(s.masterVolume, now, 0.03);
    this._musicGain.gain.setTargetAtTime(s.musicVolume * 0.22, now, 0.05);
    this._sfxGain.gain.setTargetAtTime(s.sfxVolume * 0.55, now, 0.03);
  }

  /** Soft wooden knock for button hover */
  playHover() {
    this.unlock();
    if (!this._ctx) return;
    const now = this._ctx.currentTime;

    const osc = this._ctx.createOscillator();
    const gain = this._ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.045);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    osc.connect(gain);
    gain.connect(this._sfxGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /** Warm wooden plank tap for button click */
  playClick() {
    this.unlock();
    if (!this._ctx) return;
    const now = this._ctx.currentTime;

    const osc = this._ctx.createOscillator();
    const overtone = this._ctx.createOscillator();
    const gain = this._ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.085);

    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(520, now);
    overtone.frequency.exponentialRampToValueAtTime(310, now + 0.06);

    gain.gain.setValueAtTime(0.4, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    overtone.connect(gain);
    gain.connect(this._sfxGain);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + 0.11);
    overtone.stop(now + 0.11);
  }

  /** Soft chime when saving settings */
  playConfirm() {
    this.unlock();
    if (!this._ctx) return;
    const now = this._ctx.currentTime;
    [523.25, 659.25].forEach((freq, idx) => {
      const osc = this._ctx.createOscillator();
      const gain = this._ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.07);
      gain.gain.setValueAtTime(0.24, now + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.25);
      osc.connect(gain);
      gain.connect(this._sfxGain);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.26);
    });
  }

  startMenuMusic() {
    if (this._musicPlaying) return;
    this.unlock();
    if (!this._ctx) return;
    this._musicPlaying = true;
    this._noteIndex = 0;

    const tick = () => {
      if (!this._musicPlaying || !this._ctx) return;
      const freq = this._melody[this._noteIndex % this._melody.length];
      this._noteIndex += 1;

      if (freq && this._ctx.state === 'running') {
        const now = this._ctx.currentTime;
        const osc = this._ctx.createOscillator();
        const gain = this._ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.32, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);

        osc.connect(gain);
        gain.connect(this._musicGain);
        osc.start(now);
        osc.stop(now + 1.2);
      }
      this._musicTimer = window.setTimeout(tick, 720);
    };

    tick();
  }

  stopMenuMusic() {
    this._musicPlaying = false;
    if (this._musicTimer) {
      window.clearTimeout(this._musicTimer);
      this._musicTimer = null;
    }
  }

  /** Synthesized snow crunch footstep (quiet when walking, louder when running) */
  playSnowStep(isRunning = false) {
    this.unlock();
    if (!this._ctx || this._ctx.state !== 'running') return;
    const now = this._ctx.currentTime;
    const duration = isRunning ? 0.11 : 0.14;
    const sampleCount = Math.floor(this._ctx.sampleRate * duration);
    const buffer = this._ctx.createBuffer(1, sampleCount, this._ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < sampleCount; i++) {
      const env = Math.sin((i / sampleCount) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = this._ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this._ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isRunning ? 1350 : 920 + Math.random() * 180, now);
    filter.Q.setValueAtTime(1.1, now);

    const gain = this._ctx.createGain();
    gain.gain.setValueAtTime(isRunning ? 0.36 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this._sfxGain);
    noise.start(now);
    noise.stop(now + duration + 0.01);
  }

  /** Subtle cold winter wind bed for the 3D PSX forest */
  startForestWind() {
    this.unlock();
    if (!this._ctx || this._windSource) return;

    const sampleCount = this._ctx.sampleRate * 3;
    const buffer = this._ctx.createBuffer(1, sampleCount, this._ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < sampleCount; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 3.2;
    }

    const source = this._ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = this._ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;

    const gain = this._ctx.createGain();
    gain.gain.value = 0.16;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this._sfxGain);
    source.start();

    this._windSource = source;
    this._windGain = gain;
  }

  setForestWindMuted(muted) {
    if (!this._windGain || !this._ctx) return;
    this._windGain.gain.setTargetAtTime(muted ? 0.0 : 0.16, this._ctx.currentTime, 0.08);
  }

  stopForestWind() {
    if (this._windSource) {
      try {
        this._windSource.stop();
      } catch {
        // Already stopped
      }
      this._windSource.disconnect();
      this._windSource = null;
      this._windGain = null;
    }
  }

  /** Crisp mechanical switch click for toggling the flashlight */
  playFlashlightClick(turningOn = true) {
    this.unlock();
    if (!this._ctx || this._ctx.state !== 'running') return;
    const now = this._ctx.currentTime;

    const osc = this._ctx.createOscillator();
    const gain = this._ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(turningOn ? 1150 : 820, now);
    osc.frequency.exponentialRampToValueAtTime(turningOn ? 520 : 320, now + 0.035);

    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    osc.connect(gain);
    gain.connect(this._sfxGain);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  /** Cold heavy breathing sound scaled by chill intensity (0..1) */
  playBreath(intensity = 0.5) {
    this.unlock();
    if (!this._ctx || this._ctx.state !== 'running') return;
    const now = this._ctx.currentTime;
    const duration = 0.55 + intensity * 0.25;
    const sampleCount = Math.floor(this._ctx.sampleRate * duration);
    const buffer = this._ctx.createBuffer(1, sampleCount, this._ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < sampleCount; i++) {
      const t = i / sampleCount;
      const env = Math.sin(t * Math.PI) ** 1.6;
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = this._ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this._ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(620 + intensity * 260, now);
    filter.Q.setValueAtTime(2.4, now);

    const gain = this._ctx.createGain();
    gain.gain.setValueAtTime(0.06 + intensity * 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this._sfxGain);
    noise.start(now);
    noise.stop(now + duration + 0.02);
  }

  /** Soft muffled wool-mitten rubbing sound while warming hands (Hold H) */
  playHandRub() {
    this.unlock();
    if (!this._ctx || this._ctx.state !== 'running') return;
    const now = this._ctx.currentTime;
    const duration = 0.16;
    const sampleCount = Math.floor(this._ctx.sampleRate * duration);
    const buffer = this._ctx.createBuffer(1, sampleCount, this._ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < sampleCount; i++) {
      const env = Math.sin((i / sampleCount) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = this._ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this._ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520 + Math.random() * 140, now);
    filter.Q.setValueAtTime(1.4, now);

    const gain = this._ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this._sfxGain);
    noise.start(now);
    noise.stop(now + duration + 0.01);
  }

  /** Soft wistful chime when recovering one of Wren's 4 memory items */
  playMemoryChime() {
    this.unlock();
    if (!this._ctx || this._ctx.state !== 'running') return;
    const now = this._ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = this._ctx.createOscillator();
      const gain = this._ctx.createGain();
      osc.type = 'sine';
      const t0 = now + idx * 0.12;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.22, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.85);
      osc.connect(gain);
      gain.connect(this._sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.9);
    });
  }
}

export const audioManager = new AudioManager();
