import { audioManager } from '../core/AudioManager.js';
import { uiState } from '../core/UIStateManager.js';
import { SNOWFLAKE_SVG } from './icons.js';

export class PauseMenu {
  constructor(mountEl, confirmDialog = null) {
    this._confirmDialog = confirmDialog;
    this._root = document.createElement('section');
    this._root.className = 'ui-screen modal-backdrop';
    this._root.setAttribute('role', 'dialog');
    this._root.setAttribute('aria-modal', 'true');
    this._root.setAttribute('aria-label', 'Pause Menu');

    this._root.innerHTML = `
      <div class="wood-panel wood-panel--narrow">
        <header class="wood-panel__header">
          ${SNOWFLAKE_SVG}
          <h2 class="wood-panel__title">PAUSED</h2>
          ${SNOWFLAKE_SVG}
        </header>

        <nav class="pause-menu__actions" aria-label="Pause Navigation">
          <button type="button" class="wood-btn wood-btn--primary" data-action="resume">
            ${SNOWFLAKE_SVG}
            <span>RESUME</span>
            ${SNOWFLAKE_SVG}
          </button>
          <button type="button" class="wood-btn" data-action="settings">
            ${SNOWFLAKE_SVG}
            <span>SETTINGS</span>
            ${SNOWFLAKE_SVG}
          </button>
          <button type="button" class="wood-btn" data-action="main-menu">
            ${SNOWFLAKE_SVG}
            <span>MAIN MENU</span>
            ${SNOWFLAKE_SVG}
          </button>
          <button type="button" class="wood-btn wood-btn--compact" data-action="quit">
            ${SNOWFLAKE_SVG}
            <span>QUIT GAME</span>
            ${SNOWFLAKE_SVG}
          </button>
        </nav>
      </div>
    `;

    mountEl.appendChild(this._root);
    this._bindEvents();
  }

  _bindEvents() {
    for (const btn of this._root.querySelectorAll('.wood-btn')) {
      btn.addEventListener('mouseenter', () => audioManager.playHover());
      btn.addEventListener('click', () => {
        audioManager.playClick();
        const action = btn.dataset.action;
        if (action === 'resume') uiState.resumeGame();
        if (action === 'settings') uiState.openSettings();
        if (action === 'main-menu') {
          if (this._confirmDialog) {
            this._confirmDialog.open({
              title: 'MAIN MENU?',
              message: 'Return to the Main Menu? Your current progress in the forest will be lost.',
              confirmLabel: 'LEAVE',
              onConfirm: () => uiState.showMainMenu(),
            });
          } else {
            uiState.showMainMenu();
          }
        }
        if (action === 'quit') {
          if (this._confirmDialog) {
            this._confirmDialog.open({
              title: 'QUIT GAME?',
              message: 'Are you sure you want to exit? Your current progress in the forest will be lost.',
              confirmLabel: 'EXIT',
              onConfirm: () => uiState.exitGame(),
            });
          } else {
            uiState.exitGame();
          }
        }
      });
    }
  }

  setVisible(visible) {
    this._root.classList.toggle('is-visible', visible);
    if (visible) {
      this._root.querySelector('[data-action="resume"]')?.focus({ preventScroll: true });
    }
  }
}
