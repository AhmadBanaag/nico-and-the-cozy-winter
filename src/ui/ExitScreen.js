import { audioManager } from '../core/AudioManager.js';
import { uiState } from '../core/UIStateManager.js';
import { SNOWFLAKE_SVG } from './icons.js';

/**
 * Cozy fallback screen for web browsers when window.close() is blocked.
 */
export class ExitScreen {
  constructor(mountEl) {
    this._root = document.createElement('section');
    this._root.className = 'ui-screen modal-backdrop';
    this._root.setAttribute('aria-label', 'Goodbye Screen');

    this._root.innerHTML = `
      <div class="wood-panel wood-panel--narrow">
        <header class="wood-panel__header">
          ${SNOWFLAKE_SVG}
          <h2 class="wood-panel__title">STAY WARM</h2>
          ${SNOWFLAKE_SVG}
        </header>
        <p class="exit-screen__copy">
          The fire is warm and the snow is soft.<br />
          You may now safely close this browser tab.
        </p>
        <div class="pause-menu__actions">
          <button type="button" class="wood-btn" data-action="return">
            ${SNOWFLAKE_SVG}
            <span>RETURN TO TITLE</span>
            ${SNOWFLAKE_SVG}
          </button>
        </div>
      </div>
    `;

    mountEl.appendChild(this._root);

    const btn = this._root.querySelector('[data-action="return"]');
    btn.addEventListener('mouseenter', () => audioManager.playHover());
    btn.addEventListener('click', () => {
      audioManager.playClick();
      uiState.showMainMenu();
    });
  }

  setVisible(visible) {
    this._root.classList.toggle('is-visible', visible);
  }
}
