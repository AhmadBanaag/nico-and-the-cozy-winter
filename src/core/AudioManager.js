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

    // Preloaded decoded UI SFX buffers (0ms latency)
    this._menuOpenRaw = null;
    this._menuOpenBuffer = null;
    this._sleighBellRaw = null;
    this._sleighBellBuffer = null;
    this._preloadUiSamples();

    // Main Menu background music (user-provided track, looped cleanly)
    this._menuBgm = new Audio('/assets/audio/bgm/menu_theme.mp3');
    this._menuBgm.loop = true;
    this._menuBgm.preload = 'auto';
    this._menuMusicWanted = false;
    this._menuFadeTimer = null;
    this._applyMenuBgmVolume(settings.getAll());

    // Auto-start menu music on first user gesture if browser blocked initial autoplay
    const resumeIfWanted = () => {
      if (this._menuMusicWanted && this._menuBgm.paused) {
        this._applyMenuBgmVolume(settings.getAll());
        this._menuBgm.play().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', resumeIfWanted, { passive: true });
    window.addEventListener('keydown', resumeIfWanted, { passive: true });

    eventBus.on('settings:changed', ({ settings: s }) => {
      this._applyVolumes(s);
      this._applyMenuBgmVolume(s);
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

    fetch('/assets/audio/ui/sfx_button_bell.mp3')
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => {
        if (!buf) return;
        this._sleighBellRaw = buf;
        this._decodeUiSamples();
      })
      .catch(() => {});
  }

  _decodeUiSamples() {
    if (!this._ctx) return;
    if (!this._menuOpenBuffer && this._menuOpenRaw) {
      const copy = this._menuOpenRaw.slice(0);
      this._ctx.decodeAudioData(
        copy,
        (decoded) => {
          this._menuOpenBuffer = decoded;
        },
        () => {},
      );
    }
    if (!this._sleighBellBuffer && this._sleighBellRaw) {
      const copy = this._sleighBellRaw.slice(0);
      this._ctx.decodeAudioData(
        copy,
        (decoded) => {
          this._sleighBellBuffer = decoded;
        },
        () => {},
      );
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

  /** Button click sound: user-provided sleigh bell (2.6s smooth fade-out, no cutoff) */
  playClick() {
    this.unlock();
    if (!this._ctx || this._ctx.state !== 'running') return;
    const buf = this._sleighBellBuffer || this._menuOpenBuffer;
    if (!buf) return;

    const src = this._ctx.createBufferSource();
    src.buffer = buf;
    const gain = this._ctx.createGain();
    gain.gain.value = 0.54;
    src.connect(gain);
    gain.connect(this._uiGain);
    src.start(this._ctx.currentTime);
  }

  /** Settings confirm sound: uses the same sleigh bell */
  playConfirm() {
    this.playClick();
  }

  _applyMenuBgmVolume(s) {
    if (!this._menuBgm || !s) return;
    const master = s.masterVolume ?? 0.8;
    const music = s.musicVolume ?? 0.65;
    this._menuBgm.volume = Math.max(0, Math.min(1, master * music * 0.62));
  }

  startMenuMusic() {
    this._menuMusicWanted = true;
    if (this._menuFadeTimer) {
      clearInterval(this._menuFadeTimer);
      this._menuFadeTimer = null;
    }
    this._applyMenuBgmVolume(settings.getAll());
    if (this._menuBgm.paused) {
      this._menuBgm.play().catch(() => {});
    }
  }

  stopMenuMusic() {
    this._menuMusicWanted = false;
    if (this._menuFadeTimer) {
      clearInterval(this._menuFadeTimer);
      this._menuFadeTimer = null;
    }
    if (this._menuBgm.paused) return;

    // Smooth 320ms fade-out into gameplay so there is zero abrupt cut
    const startVol = this._menuBgm.volume;
    let step = 0;
    const steps = 10;
    this._menuFadeTimer = window.setInterval(() => {
      step += 1;
      const frac = Math.max(0, 1 - step / steps);
      this._menuBgm.volume = startVol * frac;
      if (step >= steps) {
        clearInterval(this._menuFadeTimer);
        this._menuFadeTimer = null;
        this._menuBgm.pause();
        this._menuBgm.currentTime = 0;
      }
    }, 32);
  }
}

export const audioManager = new AudioManager();
