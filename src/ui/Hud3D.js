import { eventBus } from '../core/EventBus.js';

const FROST_W = 320;
const FROST_H = 180;
const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/**
 * 3D Diegetic Horror HUD (Day 5 Forest).
 *
 * Strictly obeys the GDD:
 *  - No map, no health bar.
 *  - Option C: 4x4 Bayer Ordered-Dithered PSX Frost Rim + cold breath vapor.
 *  - Raw 8-bit white-text-only dialogue box for freezing/phase/Stalker hints.
 */
export class Hud3D {
  constructor(mountEl) {
    this._root = document.createElement('div');
    this._root.className = 'hud-3d';
    this._root.setAttribute('aria-label', '3D Forest HUD');

    this._root.innerHTML = `
      <canvas class="hud-3d__frost-canvas" width="${FROST_W}" height="${FROST_H}" data-hud3d-frost aria-hidden="true"></canvas>
      <div class="hud-3d__breath" data-hud3d-breath aria-hidden="true"></div>
      <div class="hud-3d__prompt" data-hud3d-prompt aria-live="polite"></div>
      <div class="hud-3d__dialogue" data-hud3d-dialogue role="status" aria-live="polite">
        <div class="hud-3d__dialogue-text" data-hud3d-dialogue-text></div>
      </div>
    `;

    mountEl.appendChild(this._root);

    this._frostCanvas = this._root.querySelector('[data-hud3d-frost]');
    this._frostCtx = this._frostCanvas.getContext('2d');
    this._breathEl = this._root.querySelector('[data-hud3d-breath]');
    this._promptEl = this._root.querySelector('[data-hud3d-prompt]');
    this._dialogueEl = this._root.querySelector('[data-hud3d-dialogue]');
    this._dialogueTextEl = this._root.querySelector('[data-hud3d-dialogue-text]');

    this._lastFrostStep = -1;
    this._isWarming = false;
    this._currentWarmth = 1.0;

    this._typeInterval = null;
    this._hideTimeout = null;
    this._paused = false;
    this._pendingHideMs = 0;
    this._hideStartedAt = 0;

    this._subscribeEvents();
  }

  _subscribeEvents() {
    eventBus.on('hud3d:warmth', ({ warmth, isWarming = false }) => {
      this._currentWarmth = warmth;
      this._isWarming = isWarming;
      this._renderDitheredFrost(warmth);
      this._updateBreathVisual();
    });

    eventBus.on('hud3d:prompt', ({ visible, text = '' }) => {
      this._promptEl.textContent = text;
      this._promptEl.classList.toggle('is-shown', Boolean(visible && text));
    });

    eventBus.on('hud3d:dialogue', ({ text, durationMs = 4600 }) => {
      if (!text) {
        this.clearDialogue();
        return;
      }
      this.showDialogue(text, durationMs);
    });

    eventBus.on('game:pause', ({ paused }) => {
      this._setPaused(Boolean(paused));
    });

    eventBus.on('game:phase', ({ phase }) => {
      if (phase === 'menu') {
        this.reset();
      }
    });
  }

  /**
   * Option C: Renders a crisp 4x4 Bayer ordered-dithered PS1 frost rim
   * around the screen edges, quantized into smooth steps for zero CPU waste.
   */
  _renderDitheredFrost(warmth) {
    const chill = Math.max(0, Math.min(1, 1 - warmth));
    const str = chill <= 0.14 ? 0 : Math.min(1, (chill - 0.14) / 0.86);
    const step = Math.round(str * 28);
    if (step === this._lastFrostStep) return;
    this._lastFrostStep = step;

    const ctx = this._frostCtx;
    ctx.clearRect(0, 0, FROST_W, FROST_H);
    if (step === 0) return;

    const strength = step / 28;
    for (let y = 0; y < FROST_H; y += 2) {
      for (let x = 0; x < FROST_W; x += 2) {
        const nx = (x - FROST_W * 0.5) / (FROST_W * 0.5);
        const ny = (y - FROST_H * 0.5) / (FROST_H * 0.5);
        const dist = Math.hypot(nx, ny);
        const edge = Math.max(0, (dist - (1.08 - strength * 0.48)) / 0.56);
        if (edge <= 0) continue;

        const threshold = (BAYER_4X4[(y >> 1) & 3][(x >> 1) & 3] + 0.5) / 16;
        if (edge * strength > threshold) {
          ctx.fillStyle =
            edge > 0.72
              ? 'rgba(220, 238, 255, 0.82)'
              : 'rgba(148, 192, 238, 0.58)';
          ctx.fillRect(x, y, 2, 2);
        }
      }
    }
  }

  _updateBreathVisual() {
    const chill = 1 - this._currentWarmth;
    const show = this._isWarming || this._currentWarmth <= 0.58;
    this._breathEl.classList.toggle('is-exhaling', show);
    const alpha = this._isWarming ? 0.55 : Math.min(0.68, chill * 0.78);
    this._breathEl.style.setProperty('--breath-alpha', alpha.toFixed(2));
  }

  showDialogue(text, durationMs = 4600) {
    this.clearDialogue();

    this._dialogueEl.classList.add('is-shown');
    let idx = 0;

    this._typeInterval = window.setInterval(() => {
      if (this._paused) return;
      idx += 1;
      const slice = text.slice(0, idx);
      if (idx < text.length) {
        this._dialogueTextEl.innerHTML = `${this._escapeHtml(slice)}<span class="hud-3d__cursor"></span>`;
      } else {
        this._dialogueTextEl.textContent = text;
        window.clearInterval(this._typeInterval);
        this._typeInterval = null;
        this._scheduleHide(durationMs);
      }
    }, 30);
  }

  _scheduleHide(ms) {
    this._pendingHideMs = ms;
    this._hideStartedAt = performance.now();
    this._hideTimeout = window.setTimeout(() => {
      this._dialogueEl.classList.remove('is-shown');
      this._hideTimeout = null;
      this._pendingHideMs = 0;
    }, ms);
  }

  _setPaused(paused) {
    this._paused = paused;
    if (paused && this._hideTimeout) {
      const elapsed = performance.now() - this._hideStartedAt;
      this._pendingHideMs = Math.max(400, this._pendingHideMs - elapsed);
      window.clearTimeout(this._hideTimeout);
      this._hideTimeout = null;
    } else if (!paused && !this._hideTimeout && this._pendingHideMs > 0) {
      this._scheduleHide(this._pendingHideMs);
    }
  }

  clearDialogue() {
    if (this._typeInterval) {
      window.clearInterval(this._typeInterval);
      this._typeInterval = null;
    }
    if (this._hideTimeout) {
      window.clearTimeout(this._hideTimeout);
      this._hideTimeout = null;
    }
    this._pendingHideMs = 0;
    this._dialogueEl.classList.remove('is-shown');
    this._dialogueTextEl.textContent = '';
  }

  reset() {
    this.clearDialogue();
    this._lastFrostStep = -1;
    this._frostCtx.clearRect(0, 0, FROST_W, FROST_H);
    this._breathEl.classList.remove('is-exhaling');
    this._promptEl.classList.remove('is-shown');
    this._promptEl.textContent = '';
  }

  _escapeHtml(str) {
    return str
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
  }

  setVisible(visible) {
    this._root.classList.toggle('is-visible', visible);
    if (!visible) {
      this._promptEl.classList.remove('is-shown');
    }
  }
}
