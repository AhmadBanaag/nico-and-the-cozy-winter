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
}

export const audioManager = new AudioManager();
