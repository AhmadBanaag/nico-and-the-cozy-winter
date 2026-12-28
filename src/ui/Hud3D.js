import { eventBus } from '../core/EventBus.js';

const FROST_W = 480;
const FROST_H = 270;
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
      <div class="hud-3d__distance" data-hud3d-distance aria-live="off">180m</div>
      <div class="hud-3d__prompt" data-hud3d-prompt aria-live="polite"></div>
      <div class="hud-3d__dialogue" data-hud3d-dialogue role="status" aria-live="polite">
        <div class="hud-3d__dialogue-text" data-hud3d-dialogue-text></div>
      </div>
    `;

    mountEl.appendChild(this._root);

    this._frostCanvas = this._root.querySelector('[data-hud3d-frost]');
    this._frostCtx = this._frostCanvas.getContext('2d');
    this._breathEl = this._root.querySelector('[data-hud3d-breath]');
    this._distanceEl = this._root.querySelector('[data-hud3d-distance]');
    this._promptEl = this._root.querySelector('[data-hud3d-prompt]');
    this._dialogueEl = this._root.querySelector('[data-hud3d-dialogue]');
    this._dialogueTextEl = this._root.querySelector('[data-hud3d-dialogue-text]');

    this._lastFrostStep = -1;
    this._isWarming = false;
    this._currentWarmth = 1.0;

    this._lastDistanceState = { meters: 180, isClose: false };
    this._memoryOverrideTimer = null;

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

    eventBus.on('hud3d:distance', ({ meters, isClose = false, shifted = false }) => {
      this._lastDistanceState = { meters, isClose };
      if (this._memoryOverrideTimer) return;
      this._distanceEl.textContent = `${Math.max(0, Math.round(meters))}m`;
      this._distanceEl.classList.toggle('is-close', Boolean(isClose));
      if (shifted) {
        this._distanceEl.classList.remove('is-shifted');
        void this._distanceEl.offsetWidth;
        this._distanceEl.classList.add('is-shifted');
      }
    });

    eventBus.on('collectibles:updated', ({ collectedCount, total }) => {
      if (this._memoryOverrideTimer) {
        window.clearTimeout(this._memoryOverrideTimer);
      }
      this._distanceEl.textContent = `${collectedCount} / ${total}`;
      this._distanceEl.classList.add('is-close');
      this._distanceEl.classList.remove('is-shifted');
      void this._distanceEl.offsetWidth;
      this._distanceEl.classList.add('is-shifted');

      this._memoryOverrideTimer = window.setTimeout(() => {
        this._memoryOverrideTimer = null;
        this._distanceEl.textContent = `${Math.max(0, Math.round(this._lastDistanceState.meters))}m`;
        this._distanceEl.classList.toggle('is-close', Boolean(this._lastDistanceState.isClose));
      }, 2800);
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
   * Fine 1px PSX Frost: soft icy edge underlay + 1x1 Bayer micro-stipple
   * (4x finer than the blocky 2x2 version while preserving the PS1 look).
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

    // Soft icy translucent rim underlay
    const grad = ctx.createRadialGradient(
      FROST_W * 0.5,
      FROST_H * 0.5,
      FROST_H * (0.50 - strength * 0.16),
      FROST_W * 0.5,
      FROST_H * 0.5,
      FROST_W * 0.62,
    );
    grad.addColorStop(0, 'rgba(170, 210, 248, 0)');
    grad.addColorStop(0.75, `rgba(150, 196, 242, ${(strength * 0.20).toFixed(2)})`);
    grad.addColorStop(1, `rgba(215, 236, 255, ${(strength * 0.54).toFixed(2)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, FROST_W, FROST_H);

    // Crisp 1px Bayer micro-stipple
    const img = ctx.getImageData(0, 0, FROST_W, FROST_H);
    const data = img.data;
    const halfW = FROST_W * 0.5;
    const halfH = FROST_H * 0.5;

    for (let y = 0; y < FROST_H; y++) {
      const ny = (y - halfH) / halfH;
      const nySq = ny * ny;
      const bayerRow = BAYER_4X4[y & 3];
      const rowOffset = y * FROST_W;

      for (let x = 0; x < FROST_W; x++) {
        const nx = (x - halfW) / halfW;
        const dist = Math.sqrt(nx * nx + nySq);
        const edge = (dist - (1.04 - strength * 0.42)) / 0.54;
        if (edge <= 0) continue;

        const th = (bayerRow[x & 3] + 0.5) / 16;
        if (edge * strength > th) {
          const idx = (rowOffset + x) * 4;
          data[idx] = 225;
          data[idx + 1] = 240;
          data[idx + 2] = 255;
          data[idx + 3] = Math.min(255, data[idx + 3] + Math.floor(edge * strength * 145));
        }
      }
    }
    ctx.putImageData(img, 0, 0);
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
    this._root.classList.toggle('is-paused-blur', paused);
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
    this._root.classList.remove('is-paused-blur');
    if (this._memoryOverrideTimer) {
      window.clearTimeout(this._memoryOverrideTimer);
      this._memoryOverrideTimer = null;
    }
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
