import { audioManager } from '../core/AudioManager.js';
import { SNOWFLAKE_SVG } from './icons.js';

/**
 * Reusable cozy wooden confirmation/warning dialog for destructive actions
 * (returning to Main Menu mid-game or Exiting the game).
 */
export class ConfirmDialog {
  constructor(mountEl) {
    this._root = document.createElement('section');
    this._root.className = 'ui-screen modal-backdrop confirm-backdrop';
    this._root.setAttribute('role', 'alertdialog');
    this._root.setAttribute('aria-modal', 'true');
    this._root.setAttribute('aria-label', 'Confirmation Warning');

    this._root.innerHTML = `
      <div class="wood-panel wood-panel--narrow confirm-dialog">
        <header class="wood-panel__header">
          ${SNOWFLAKE_SVG}
          <h2 class="wood-panel__title" data-confirm-title>WARNING</h2>
          ${SNOWFLAKE_SVG}
        </header>

        <p class="confirm-dialog__message" data-confirm-message></p>

        <div class="confirm-dialog__actions">
          <button type="button" class="wood-btn wood-btn--compact" data-confirm-cancel>
            ${SNOWFLAKE_SVG}
            <span>CANCEL</span>
            ${SNOWFLAKE_SVG}
          </button>
          <button type="button" class="wood-btn wood-btn--compact wood-btn--danger" data-confirm-ok>
            ${SNOWFLAKE_SVG}
            <span data-confirm-ok-label>CONFIRM</span>
            ${SNOWFLAKE_SVG}
          </button>
        </div>
      </div>
    `;

    mountEl.appendChild(this._root);

    this._titleEl = this._root.querySelector('[data-confirm-title]');
    this._messageEl = this._root.querySelector('[data-confirm-message]');
    this._okBtn = this._root.querySelector('[data-confirm-ok]');
    this._okLabelEl = this._root.querySelector('[data-confirm-ok-label]');
    this._cancelBtn = this._root.querySelector('[data-confirm-cancel]');

    this._onConfirm = null;
    this._isOpen = false;

    this._cancelBtn.addEventListener('click', () => {
      audioManager.playClick();
      this.close();
    });

    this._okBtn.addEventListener('click', () => {
      audioManager.playClick();
      const cb = this._onConfirm;
      this.close();
      cb?.();
    });

    // Capture Escape before UIStateManager so pressing Esc closes only the warning dialog
    window.addEventListener(
      'keydown',
      (e) => {
        if (this._isOpen && e.key === 'Escape') {
          e.preventDefault();
          e.stopImmediatePropagation();
          audioManager.playClick();
          this.close();
        }
      },
      true,
    );
  }

  get isOpen() {
    return this._isOpen;
  }

  open({ title, message, confirmLabel = 'CONFIRM', onConfirm }) {
    this._titleEl.textContent = title;
    this._messageEl.textContent = message;
    this._okLabelEl.textContent = confirmLabel;
    this._onConfirm = onConfirm || null;
    this._isOpen = true;
    this._root.classList.add('is-visible');
    this._cancelBtn.focus({ preventScroll: true });
  }

  close() {
    this._isOpen = false;
    this._onConfirm = null;
    this._root.classList.remove('is-visible');
  }
}
