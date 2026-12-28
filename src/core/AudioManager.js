import { eventBus } from './EventBus.js';
import { settings } from './Settings.js';

/**
 * Global Web Audio Mixer & Bus Manager.
 *
 * Hierarchy:
 *   [uiGain, playerGain, monsterGain, ambientGain] -> sfxGain  \
 *                                                                -> limiter (DynamicsCompressor) -> masterGain -> destination
 *   [musicGain] -----------------------------------------------/
 *
 * All gain buses respond live to Settings (Master, Music, SFX), support
 * smooth dynamic ducking during chases/grabs/silence, and protect against clipping.
 */
class AudioManager {
  constructor() {
    this._ctx = null;
    this._masterGain = null;
    this._limiter = null;
    this._musicGain = null;
    this._sfxGain = null;

    // Dedicated 3D horror sub-buses for clean dynamic mixing
    this._ambientGain = null;
    this._playerGain = null;
    this._monsterGain = null;
    this._uiGain = null;

    this._musicTimer = null;
    this._musicPlaying = false;
    this._noteIndex = 0;

    // Preloaded decoded UI SFX buffers (0ms latency)
    this._menuOpenRaw = null;
    this._menuOpenBuffer = null;
    this._preloadUiSamples();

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
      this._limiter = this._ctx.createDynamicsCompressor();
      this._limiter.threshold.value = -6.0;
      this._limiter.knee.value = 12.0;
      this._limiter.ratio.value = 8.0;
      this._limiter.attack.value = 0.004;
      this._limiter.release.value = 0.14;

      this._musicGain = this._ctx.createGain();
      this._sfxGain = this._ctx.createGain();

      this._ambientGain = this._ctx.createGain();
      this._playerGain = this._ctx.createGain();
      this._monsterGain = this._ctx.createGain();
      this._uiGain = this._ctx.createGain();

      // Default sub-bus balance (priority: Monster > Player > Ambient; restrained UI)
      this._ambientGain.gain.value = 0.82;
      this._playerGain.gain.value = 0.95;
      this._monsterGain.gain.value = 1.05;
      this._uiGain.gain.value = 0.45;

      this._ambientGain.connect(this._sfxGain);
      this._playerGain.connect(this._sfxGain);
      this._monsterGain.connect(this._sfxGain);
      this._uiGain.connect(this._sfxGain);

      this._sfxGain.connect(this._limiter);
      this._musicGain.connect(this._limiter);
      this._limiter.connect(this._masterGain);
      this._masterGain.connect(this._ctx.destination);

      this._applyVolumes(settings.getAll());
      this._decodeUiSamples();
    }

    if (this._ctx.state === 'suspended') {
      this._ctx.resume().catch(() => {});
    }
    this._decodeUiSamples();
  }

  _preloadUiSamples() {
    fetch('/assets/audio/ui/sfx_1_menu_open.mp3')
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => {
        if (!buf) return;
        this._menuOpenRaw = buf;
        this._decodeUiSamples();
      })
      .catch(() => {});
  }

  _decodeUiSamples() {
    if (this._menuOpenBuffer || !this._menuOpenRaw || !this._ctx) return;
    const copy = this._menuOpenRaw.slice(0);
    this._ctx.decodeAudioData(
      copy,
      (decoded) => {
        this._menuOpenBuffer = decoded;
      },
      () => {},
    );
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

  getBus(name) {
    this.unlock();
    if (name === 'ambient') return this._ambientGain;
    if (name === 'player') return this._playerGain;
    if (name === 'monster') return this._monsterGain;
    if (name === 'ui') return this._uiGain;
    if (name === 'music') return this._musicGain;
    return this._sfxGain;
  }

  /**
   * Smoothly ducks environmental ambience (e.g. during chases, grabs, or total silence)
   * without abruptly cutting off active spatial sources.
   */
  setAmbientMix(level, timeConstant = 0.18) {
    if (!this._ambientGain || !this._ctx) return;
    const clamped = Math.max(0, Math.min(1.2, level));
    this._ambientGain.gain.setTargetAtTime(clamped * 0.82, this._ctx.currentTime, timeConstant);
  }

  setPlayerMix(level, timeConstant = 0.12) {
    if (!this._playerGain || !this._ctx) return;
    const clamped = Math.max(0, Math.min(1.2, level));
    this._playerGain.gain.setTargetAtTime(clamped * 0.95, this._ctx.currentTime, timeConstant);
  }

  _applyVolumes(s) {
    if (!this._ctx) return;
    const now = this._ctx.currentTime;
    this._masterGain.gain.setTargetAtTime(s.masterVolume, now, 0.03);
    this._musicGain.gain.setTargetAtTime(s.musicVolume * 0.24, now, 0.05);
    this._sfxGain.gain.setTargetAtTime(s.sfxVolume * 0.72, now, 0.03);
  }

  // ------------------------------------------------------------------
  // Cozy Wooden & Retro PSX UI Sounds (Main Menu, Settings, Pause)
  // ------------------------------------------------------------------

  /** Trimmed Sound #1: Soft retro chime for opening menus or pausing */
  playMenuOpen() {
    this.unlock();
    if (!this._ctx || this._ctx.state !== 'running') return;

    if (this._menuOpenBuffer) {
      const src = this._ctx.createBufferSource();
      src.buffer = this._menuOpenBuffer;
      const gain = this._ctx.createGain();
      gain.gain.value = 0.62;
      src.connect(gain);
      gain.connect(this._uiGain);
      src.start(this._ctx.currentTime);
    } else {
      this.playClick();
    }
  }

  /** Hover sound intentionally muted — buttons only sound when clicked */
  playHover() {
    // No-op per user request
  }

  /** Restrained wooden plank tap for button click */
  playClick() {
    this.unlock();
    if (!this._ctx || this._ctx.state !== 'running') return;
    const now = this._ctx.currentTime;

    const osc = this._ctx.createOscillator();
    const overtone = this._ctx.createOscillator();
    const gain = this._ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(255, now);
    osc.frequency.exponentialRampToValueAtTime(138, now + 0.085);

    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(510, now);
    overtone.frequency.exponentialRampToValueAtTime(300, now + 0.06);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    overtone.connect(gain);
    gain.connect(this._uiGain);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + 0.11);
    overtone.stop(now + 0.11);
  }

  /** Soft chime when saving settings */
  playConfirm() {
    this.unlock();
    if (!this._ctx || this._ctx.state !== 'running') return;
    const now = this._ctx.currentTime;
    [523.25, 659.25].forEach((freq, idx) => {
      const osc = this._ctx.createOscillator();
      const gain = this._ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.07);
      gain.gain.setValueAtTime(0.22, now + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.25);
      osc.connect(gain);
      gain.connect(this._uiGain);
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
