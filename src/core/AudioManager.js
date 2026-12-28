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

    // Preloaded decoded UI SFX buffer (user-provided sound #1, 0ms latency)
    this._menuOpenRaw = null;
    this._menuOpenBuffer = null;
    this._preloadUiSamples();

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
  // Uniform UI Sound (User-Provided Trimmed Sound #1 Only)
  // ------------------------------------------------------------------

  /** Plays the user-provided trimmed sound #1 uniformly for all button clicks & menu opens */
  playMenuOpen() {
    this.unlock();
    if (!this._ctx || this._ctx.state !== 'running') return;
    if (!this._menuOpenBuffer) return;

    const src = this._ctx.createBufferSource();
    src.buffer = this._menuOpenBuffer;
    const gain = this._ctx.createGain();
    gain.gain.value = 0.58;
    src.connect(gain);
    gain.connect(this._uiGain);
    src.start(this._ctx.currentTime);
  }

  /** Hover sound intentionally muted — buttons only sound when clicked */
  playHover() {
    // No-op
  }

  /** Uniform button click sound (uses the user-provided sound #1) */
  playClick() {
    this.playMenuOpen();
  }

  /** Uniform settings confirm sound (uses the user-provided sound #1) */
  playConfirm() {
    this.playMenuOpen();
  }

  startMenuMusic() {
    // Removed synthesized music-box melody per user request
  }

  stopMenuMusic() {
    // No-op
  }
}

export const audioManager = new AudioManager();
