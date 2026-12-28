import { settings } from '../core/Settings.js';
import { audioManager } from '../core/AudioManager.js';
import { uiState } from '../core/UIStateManager.js';
import { SNOWFLAKE_SVG } from './icons.js';

export class SettingsMenu {
  constructor(mountEl) {
    this._root = document.createElement('section');
    this._root.className = 'ui-screen modal-backdrop';
    this._root.setAttribute('role', 'dialog');
    this._root.setAttribute('aria-modal', 'true');
    this._root.setAttribute('aria-label', 'Settings');

    this._toastTimer = null;

    this._root.innerHTML = `
      <div class="wood-panel">
        <header class="wood-panel__header">
          ${SNOWFLAKE_SVG}
          <h2 class="wood-panel__title">SETTINGS</h2>
          ${SNOWFLAKE_SVG}
        </header>

        <div class="wood-panel__body">
          <!-- Audio Settings -->
          <div class="settings-group">
            <div class="settings-group__heading">Audio</div>

            <label class="setting-row">
              <span class="setting-row__label">Master Volume</span>
              <span class="setting-row__control">
                <input type="range" class="wood-slider" data-setting="masterVolume" min="0" max="100" step="1" />
                <span class="setting-row__value" data-value="masterVolume">80%</span>
              </span>
            </label>

            <label class="setting-row">
              <span class="setting-row__label">Music Volume</span>
              <span class="setting-row__control">
                <input type="range" class="wood-slider" data-setting="musicVolume" min="0" max="100" step="1" />
                <span class="setting-row__value" data-value="musicVolume">65%</span>
              </span>
            </label>

            <label class="setting-row">
              <span class="setting-row__label">Sound Effects</span>
              <span class="setting-row__control">
                <input type="range" class="wood-slider" data-setting="sfxVolume" min="0" max="100" step="1" />
                <span class="setting-row__value" data-value="sfxVolume">85%</span>
              </span>
            </label>
          </div>

          <!-- Display Settings -->
          <div class="settings-group">
            <div class="settings-group__heading">Display</div>

            <div class="setting-row">
              <span class="setting-row__label">Fullscreen</span>
              <div class="setting-row__control">
                <button type="button" class="wood-toggle" data-setting="fullscreen" role="switch" aria-checked="false" aria-label="Toggle Fullscreen">
                  <span class="wood-toggle__knob"></span>
                </button>
                <span class="setting-row__value" data-value="fullscreen">Off</span>
              </div>
            </div>

            <label class="setting-row">
              <span class="setting-row__label">Resolution</span>
              <span class="setting-row__control">
                <select class="wood-select" data-setting="resolution">
                  <option value="native">Native (Fit Window)</option>
                  <option value="1920x1080">1920 × 1080</option>
                  <option value="1280x720">1280 × 720</option>
                  <option value="960x540">960 × 540</option>
                </select>
              </span>
            </label>
          </div>

          <!-- Controls Settings -->
          <div class="settings-group">
            <div class="settings-group__heading">Controls</div>

            <label class="setting-row">
              <span class="setting-row__label">Mouse Sensitivity</span>
              <span class="setting-row__control">
                <input type="range" class="wood-slider" data-setting="mouseSensitivity" min="20" max="250" step="5" />
                <span class="setting-row__value" data-value="mouseSensitivity">1.00x</span>
              </span>
            </label>

            <div class="keybind-grid" data-keybinds></div>
          </div>
        </div>

        <footer class="wood-panel__footer">
          <button type="button" class="wood-btn wood-btn--compact" data-action="back">BACK</button>
          <span class="settings-toast" data-toast role="status" aria-live="polite">Settings Saved!</span>
          <div style="display:flex; gap:10px;">
            <button type="button" class="wood-btn wood-btn--compact" data-action="reset">RESET</button>
            <button type="button" class="wood-btn wood-btn--compact" data-action="save">SAVE</button>
          </div>
        </footer>
      </div>
    `;

    mountEl.appendChild(this._root);
    this._bindEvents();
    this.refresh();
  }

  _bindEvents() {
    // Volume & sensitivity sliders update live
    const sliders = this._root.querySelectorAll('.wood-slider');
    for (const slider of sliders) {
      slider.addEventListener('input', () => {
        const key = slider.dataset.setting;
        const val = Number(slider.value) / 100;
        settings.update({ [key]: val }, { persist: false });
        this._updateValueLabel(key, val);
      });
      slider.addEventListener('change', () => {
        audioManager.playHover();
      });
    }

    // Fullscreen toggle
    const fsToggle = this._root.querySelector('[data-setting="fullscreen"]');
    fsToggle.addEventListener('click', async () => {
      audioManager.playClick();
      const next = fsToggle.getAttribute('aria-checked') !== 'true';
      await settings.setFullscreen(next);
      this.refresh();
    });

    // Resolution select
    const resSelect = this._root.querySelector('[data-setting="resolution"]');
    resSelect.addEventListener('change', () => {
      audioManager.playClick();
      settings.update({ resolution: resSelect.value }, { persist: false });
    });

    // Footer buttons
    for (const btn of this._root.querySelectorAll('[data-action]')) {
      btn.addEventListener('mouseenter', () => audioManager.playHover());
      btn.addEventListener('click', () => {
        const action = btn.dataset.action;
        if (action === 'save') {
          settings.save();
          audioManager.playConfirm();
          this._showToast('Settings Saved!');
        } else if (action === 'reset') {
          audioManager.playClick();
          settings.reset();
          this.refresh();
          this._showToast('Defaults Restored');
        } else if (action === 'back') {
          settings.save();
          audioManager.playClick();
          uiState.closeSettings();
        }
      });
    }
  }

  _updateValueLabel(key, value) {
    const label = this._root.querySelector(`[data-value="${key}"]`);
    if (!label) return;
    if (key === 'mouseSensitivity') {
      label.textContent = `${value.toFixed(2)}x`;
    } else {
      label.textContent = `${Math.round(value * 100)}%`;
    }
  }

  _showToast(message) {
    const toast = this._root.querySelector('[data-toast]');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-shown');
    if (this._toastTimer) window.clearTimeout(this._toastTimer);
    this._toastTimer = window.setTimeout(() => {
      toast.classList.remove('is-shown');
    }, 1800);
  }

  refresh() {
    const current = settings.getAll();

    for (const key of ['masterVolume', 'musicVolume', 'sfxVolume', 'mouseSensitivity']) {
      const slider = this._root.querySelector(`[data-setting="${key}"]`);
      if (slider) slider.value = String(Math.round(current[key] * 100));
      this._updateValueLabel(key, current[key]);
    }

    const fsToggle = this._root.querySelector('[data-setting="fullscreen"]');
    const fsLabel = this._root.querySelector('[data-value="fullscreen"]');
    if (fsToggle && fsLabel) {
      fsToggle.setAttribute('aria-checked', String(Boolean(current.fullscreen)));
      fsLabel.textContent = current.fullscreen ? 'On' : 'Off';
    }

    const resSelect = this._root.querySelector('[data-setting="resolution"]');
    if (resSelect) resSelect.value = current.resolution;

    const kbGrid = this._root.querySelector('[data-keybinds]');
    if (kbGrid) {
      const labels = {
        move: 'Move',
        interact: 'Interact',
        sprint: 'Run',
        flashlight: 'Flashlight',
        warmHands: 'Warm Hands',
        pause: 'Pause',
      };
      kbGrid.innerHTML = Object.entries(current.keyBindings)
        .map(
          ([k, binding]) => `
            <div class="keybind-item">
              <span>${labels[k] || k}</span>
              <span class="keybind-cap">${binding}</span>
            </div>
          `,
        )
        .join('');
    }
  }

  setVisible(visible) {
    this._root.classList.toggle('is-visible', visible);
    if (visible) this.refresh();
  }
}
