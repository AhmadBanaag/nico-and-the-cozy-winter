import { audioManager } from '../core/AudioManager.js';
import { uiState } from '../core/UIStateManager.js';
import { SNOWFLAKE_SVG } from './icons.js';

/**
 * Hand-crafted irregular wooden signboard SVG matching the reference title:
 * "Nico / and the / Cozy Winter" with snow caps, snowflake & pine ornaments.
 */
const TITLE_SIGNBOARD_SVG = `
<svg viewBox="0 0 640 275" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Nico and the Cozy Winter">
  <defs>
    <linearGradient id="plankGrad1" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#6d4c3e" />
      <stop offset="55%" stop-color="#573b30" />
      <stop offset="100%" stop-color="#432c23" />
    </linearGradient>
    <linearGradient id="plankGrad2" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#67473a" />
      <stop offset="60%" stop-color="#51362c" />
      <stop offset="100%" stop-color="#3e2820" />
    </linearGradient>
    <linearGradient id="snowGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffffff" />
      <stop offset="60%" stop-color="#dfeafa" />
      <stop offset="100%" stop-color="#b4cae6" />
    </linearGradient>
  </defs>

  <!-- Upper wooden plank -->
  <path
    d="M148 50 C205 16, 425 14, 488 52 L536 74 C558 84, 562 118, 540 132 L528 138 L108 140 C82 132, 74 96, 98 76 Z"
    fill="url(#plankGrad1)"
    stroke="#281813"
    stroke-width="6.5"
    stroke-linejoin="round"
  />
  <!-- Wood grain lines (upper plank) -->
  <path d="M132 95 Q280 86 510 98" stroke="#362119" stroke-width="3" fill="none" opacity="0.55" stroke-linecap="round" />
  <path d="M116 122 Q305 114 522 124" stroke="#362119" stroke-width="2.5" fill="none" opacity="0.45" stroke-linecap="round" />

  <!-- Lower wooden plank -->
  <path
    d="M92 140 L546 138 C572 148, 578 192, 558 220 C542 242, 488 242, 430 245 C360 248, 300 256, 232 246 C172 238, 118 246, 94 222 C74 202, 72 156, 92 140 Z"
    fill="url(#plankGrad2)"
    stroke="#281813"
    stroke-width="6.5"
    stroke-linejoin="round"
  />
  <!-- Wood grain lines (lower plank) -->
  <path d="M104 166 Q320 158 544 168" stroke="#321e16" stroke-width="3" fill="none" opacity="0.5" stroke-linecap="round" />
  <path d="M102 214 Q310 226 534 212" stroke="#321e16" stroke-width="3" fill="none" opacity="0.45" stroke-linecap="round" />

  <!-- Snow cap on top arch -->
  <path
    d="M150 56 C188 22, 260 12, 330 16 C402 20, 456 30, 492 56 C498 62, 486 72, 468 68 C430 56, 384 42, 326 38 C262 34, 214 48, 174 68 C156 76, 142 64, 150 56 Z"
    fill="url(#snowGrad)"
    stroke="#281813"
    stroke-width="5"
    stroke-linejoin="round"
  />
  <!-- Left snow patch -->
  <path
    d="M84 96 C88 72, 120 62, 148 64 C160 66, 162 78, 146 84 C126 90, 110 98, 96 106 C86 110, 82 104, 84 96 Z"
    fill="url(#snowGrad)"
    stroke="#281813"
    stroke-width="4.5"
    stroke-linejoin="round"
  />
  <!-- Right snow patch -->
  <path
    d="M494 68 C518 62, 548 74, 554 96 C556 104, 544 108, 534 100 C520 88, 506 84, 492 80 C482 76, 484 70, 494 68 Z"
    fill="url(#snowGrad)"
    stroke="#281813"
    stroke-width="4.5"
    stroke-linejoin="round"
  />

  <!-- Left decorative snowflake -->
  <g transform="translate(154, 84) scale(1.7)" stroke="#f5ead6" stroke-width="2.2" stroke-linecap="round" fill="none">
    <line x1="12" y1="2" x2="12" y2="22" />
    <line x1="3.5" y1="7" x2="20.5" y2="17" />
    <line x1="20.5" y1="7" x2="3.5" y2="17" />
    <polyline points="9.2 4.8 12 7.2 14.8 4.8" />
    <polyline points="9.2 19.2 12 16.8 14.8 19.2" />
    <polyline points="5.2 10.6 7.6 9.3 7.3 6.6" />
    <polyline points="18.8 13.4 16.4 14.7 16.7 17.4" />
    <polyline points="16.7 6.6 16.4 9.3 18.8 10.6" />
    <polyline points="7.3 17.4 7.6 14.7 5.2 13.4" />
  </g>

  <!-- Right decorative pine tree -->
  <g transform="translate(466, 94)" fill="#f5ead6">
    <polygon points="20,0 34,19 26,19 37,35 28,35 40,51 0,51 12,35 3,35 14,19 6,19" />
    <rect x="16" y="49" width="8" height="10" rx="2" />
  </g>

  <!-- Title Typography -->
  <text
    x="328"
    y="108"
    text-anchor="middle"
    fill="#f7ecda"
    stroke="#2a1a15"
    stroke-width="5"
    paint-order="stroke"
    font-family="'Fredoka', 'Nunito', sans-serif"
    font-size="76"
    font-weight="700"
    letter-spacing="1"
  >Nico</text>

  <text
    x="320"
    y="144"
    text-anchor="middle"
    fill="#f7ecda"
    stroke="#2a1a15"
    stroke-width="3.5"
    paint-order="stroke"
    font-family="'Fredoka', 'Nunito', sans-serif"
    font-size="31"
    font-weight="600"
  >and the</text>

  <text
    x="320"
    y="214"
    text-anchor="middle"
    fill="#f7ecda"
    stroke="#2a1a15"
    stroke-width="5"
    paint-order="stroke"
    font-family="'Fredoka', 'Nunito', sans-serif"
    font-size="68"
    font-weight="700"
    letter-spacing="0.5"
  >Cozy Winter</text>
</svg>
`;

export class MainMenu {
  constructor(mountEl, confirmDialog = null) {
    this._confirmDialog = confirmDialog;
    this._root = document.createElement('section');
    this._root.className = 'ui-screen main-menu is-visible';
    this._root.setAttribute('aria-label', 'Main Menu');

    this._root.innerHTML = `
      <div class="title-signboard">
        ${TITLE_SIGNBOARD_SVG}
      </div>

      <nav class="main-menu__actions" aria-label="Main Navigation">
        <button type="button" class="wood-btn wood-btn--primary" data-action="play">
          ${SNOWFLAKE_SVG}
          <span>PLAY</span>
          ${SNOWFLAKE_SVG}
        </button>
        <button type="button" class="wood-btn" data-action="settings">
          ${SNOWFLAKE_SVG}
          <span>SETTINGS</span>
          ${SNOWFLAKE_SVG}
        </button>
        <button type="button" class="wood-btn wood-btn--compact" data-action="exit">
          ${SNOWFLAKE_SVG}
          <span>EXIT</span>
          ${SNOWFLAKE_SVG}
        </button>
      </nav>
    `;

    mountEl.appendChild(this._root);
    this._buttons = [...this._root.querySelectorAll('.wood-btn')];
    this._menuBg = document.getElementById('menu-bg-layer');

    this._bindEvents();
  }

  _bindEvents() {
    // Unlock cozy menu music on first pointer/key interaction
    const startAmbienceOnce = () => {
      if (uiState.state === 'MAIN_MENU') {
        audioManager.startMenuMusic();
      }
      window.removeEventListener('pointerdown', startAmbienceOnce);
      window.removeEventListener('keydown', startAmbienceOnce);
    };
    window.addEventListener('pointerdown', startAmbienceOnce);
    window.addEventListener('keydown', startAmbienceOnce);

    for (const btn of this._buttons) {
      btn.addEventListener('mouseenter', () => audioManager.playHover());
      btn.addEventListener('click', () => {
        audioManager.playClick();
        const action = btn.dataset.action;
        if (action === 'play') uiState.startGame();
        if (action === 'settings') uiState.openSettings();
        if (action === 'exit') {
          if (this._confirmDialog) {
            this._confirmDialog.open({
              title: 'EXIT GAME?',
              message: 'Are you sure you want to leave Nico and the Cozy Winter?',
              confirmLabel: 'EXIT',
              onConfirm: () => uiState.exitGame(),
            });
          } else {
            uiState.exitGame();
          }
        }
      });
    }

    // Keyboard navigation between menu buttons
    this._root.addEventListener('keydown', (e) => {
      const idx = this._buttons.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = this._buttons[(idx + 1 + this._buttons.length) % this._buttons.length];
        next.focus();
        audioManager.playHover();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = this._buttons[(idx - 1 + this._buttons.length) % this._buttons.length];
        prev.focus();
        audioManager.playHover();
      }
    });
  }

  setVisible(visible) {
    this._root.classList.toggle('is-visible', visible);
    if (visible) {
      this._buttons[0]?.focus({ preventScroll: true });
    }
  }
}
