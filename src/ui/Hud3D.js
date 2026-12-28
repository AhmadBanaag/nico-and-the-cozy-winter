import { eventBus } from '../core/EventBus.js';

/**
 * 3D Diegetic Horror HUD (Day 5 Forest).
 *
 * Strictly obeys the GDD:
 *  - No map, no health bar.
 *  - Warmth is shown purely through progressive screen-edge frost.
 *  - Phase/Stalker hints & memory lines appear in a stark 8-bit white-text box
 *    that types out and fades automatically without blocking controls.
 */
export class Hud3D {
  constructor(mountEl) {
    this._root = document.createElement('div');
    this._root.className = 'hud-3d';
    this._root.setAttribute('aria-label', '3D Forest HUD');

    this._root.innerHTML = `
      <div class="hud-3d__frost" data-hud3d-frost aria-hidden="true"></div>
      <div class="hud-3d__prompt" data-hud3d-prompt aria-live="polite"></div>
      <div class="hud-3d__dialogue" data-hud3d-dialogue role="status" aria-live="polite">
        <div class="hud-3d__dialogue-text" data-hud3d-dialogue-text></div>
      </div>
    `;

    mountEl.appendChild(this._root);

    this._frostEl = this._root.querySelector('[data-hud3d-frost]');
    this._promptEl = this._root.querySelector('[data-hud3d-prompt]');
    this._dialogueEl = this._root.querySelector('[data-hud3d-dialogue]');
    this._dialogueTextEl = this._root.querySelector('[data-hud3d-dialogue-text]');

    this._typeInterval = null;
    this._hideTimeout = null;
    this._paused = false;
    this._pendingHideMs = 0;
    this._hideStartedAt = 0;

    this._subscribeEvents();
  }

  _subscribeEvents() {
    eventBus.on('hud3d:warmth', ({ warmth }) => {
      // warmth: 1.0 = warm (no frost), 0.0 = freezing (heavy edge frost)
      const chill = Math.max(0, Math.min(1, 1 - warmth));
      // Subtle frost begins below 0.85 warmth, intensifies smoothly toward 0
      const frostOpacity = chill < 0.15 ? 0 : Math.min(0.95, ((chill - 0.15) / 0.85) ** 1.15);
      this._frostEl.style.opacity = frostOpacity.toFixed(3);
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
    this._frostEl.style.opacity = '0';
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
