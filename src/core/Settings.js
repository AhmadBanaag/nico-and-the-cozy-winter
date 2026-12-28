import { eventBus } from './EventBus.js';

const STORAGE_KEY = 'nico_cozy_winter_settings_v1';

export const DEFAULT_SETTINGS = Object.freeze({
  masterVolume: 0.8,
  musicVolume: 0.65,
  sfxVolume: 0.85,
  resolution: 'native', // 'native' | '1920x1080' | '1280x720' | '960x540'
  fullscreen: false,
  mouseSensitivity: 1.0,
  keyBindings: {
    move: 'WASD / Arrows',
    interact: 'E',
    sprint: 'Shift',
    flashlight: 'F',
    crankFlashlight: 'R (Hold)',
    warmHands: 'H (Hold)',
    pause: 'Esc',
  },
});

class SettingsStore {
  constructor() {
    this._data = this._load();
    this._applyResolution();

    document.addEventListener('fullscreenchange', () => {
      const isFs = Boolean(document.fullscreenElement);
      if (this._data.fullscreen !== isFs) {
        this._data.fullscreen = isFs;
        eventBus.emit('settings:changed', { settings: this.getAll() });
      }
    });
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_SETTINGS);
      const parsed = JSON.parse(raw);
      return {
        ...structuredClone(DEFAULT_SETTINGS),
        ...parsed,
        keyBindings: {
          ...DEFAULT_SETTINGS.keyBindings,
          ...(parsed.keyBindings || {}),
        },
        fullscreen: Boolean(document.fullscreenElement),
      };
    } catch {
      return structuredClone(DEFAULT_SETTINGS);
    }
  }

  getAll() {
    return structuredClone(this._data);
  }

  get(key) {
    return this._data[key];
  }

  update(partial, { persist = true } = {}) {
    this._data = { ...this._data, ...partial };
    if (persist) {
      this.save();
    }
    this._applyResolution();
    eventBus.emit('settings:changed', { settings: this.getAll() });
  }

  save() {
    try {
      const toStore = { ...this._data, fullscreen: false };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toStore));
    } catch (err) {
      console.warn('[Settings] Failed to persist settings:', err);
    }
  }

  reset() {
    this._data = structuredClone(DEFAULT_SETTINGS);
    this._data.fullscreen = Boolean(document.fullscreenElement);
    this.save();
    this._applyResolution();
    eventBus.emit('settings:changed', { settings: this.getAll() });
  }

  async setFullscreen(enabled) {
    try {
      if (enabled && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else if (!enabled && document.fullscreenElement) {
        await document.exitFullscreen();
      }
      this._data.fullscreen = Boolean(document.fullscreenElement);
      eventBus.emit('settings:changed', { settings: this.getAll() });
    } catch (err) {
      console.warn('[Settings] Fullscreen toggle blocked or unsupported:', err);
      this._data.fullscreen = Boolean(document.fullscreenElement);
      eventBus.emit('settings:changed', { settings: this.getAll() });
    }
  }

  _applyResolution() {
    const root = document.getElementById('game-root');
    if (!root) return;
    const res = this._data.resolution;
    if (!res || res === 'native') {
      root.style.maxWidth = '';
      root.style.maxHeight = '';
      root.dataset.resolution = 'native';
      return;
    }
    const [w, h] = res.split('x').map(Number);
    if (w && h) {
      root.style.maxWidth = `${w}px`;
      root.style.maxHeight = `${h}px`;
      root.dataset.resolution = res;
    }
  }
}

export const settings = new SettingsStore();
