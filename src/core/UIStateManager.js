import { eventBus } from './EventBus.js';
import { audioManager } from './AudioManager.js';

export const UIState = Object.freeze({
  MAIN_MENU: 'MAIN_MENU',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  SETTINGS: 'SETTINGS',
  EXITED: 'EXITED',
});

/**
 * Central UI State Machine.
 * Tracks transitions between Main Menu, Gameplay, Pause Menu, and Settings
 * while ensuring Settings returns to whichever screen opened it.
 */
class UIStateManager {
  constructor() {
    this._state = UIState.MAIN_MENU;
    this._settingsReturnState = UIState.MAIN_MENU;
    this._screens = {};
    this._gameplayHooks = {
      start: null,
      pause: null,
      resume: null,
      stop: null,
    };

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this._handleEscape();
      }
    });
  }

  get state() {
    return this._state;
  }

  registerScreens(screens) {
    this._screens = { ...this._screens, ...screens };
  }

  registerGameplayHooks(hooks) {
    this._gameplayHooks = { ...this._gameplayHooks, ...hooks };
  }

  _handleEscape() {
    if (this._state === UIState.PLAYING) {
      this.pauseGame();
    } else if (this._state === UIState.PAUSED) {
      this.resumeGame();
    } else if (this._state === UIState.SETTINGS) {
      this.closeSettings();
    }
  }

  _syncVisibility() {
    const { mainMenu, settingsMenu, pauseMenu, hud2d, exitScreen, snow } = this._screens;

    mainMenu?.setVisible(this._state === UIState.MAIN_MENU);
    settingsMenu?.setVisible(this._state === UIState.SETTINGS);
    pauseMenu?.setVisible(this._state === UIState.PAUSED);
    hud2d?.setVisible(this._state === UIState.PLAYING || this._state === UIState.PAUSED || (this._state === UIState.SETTINGS && this._settingsReturnState === UIState.PAUSED));
    exitScreen?.setVisible(this._state === UIState.EXITED);

    // Keep cozy menu background & snowfall running on Main Menu, Settings (from menu), and Exit screen
    const showMenuBackdrop =
      this._state === UIState.MAIN_MENU ||
      this._state === UIState.EXITED ||
      (this._state === UIState.SETTINGS && this._settingsReturnState === UIState.MAIN_MENU);
    snow?.setActive(showMenuBackdrop);
    document.getElementById('menu-bg-layer')?.classList.toggle('is-visible', showMenuBackdrop);
  }

  showMainMenu() {
    if (this._state === UIState.PLAYING || this._state === UIState.PAUSED || this._settingsReturnState === UIState.PAUSED) {
      this._gameplayHooks.stop?.();
    }
    this._state = UIState.MAIN_MENU;
    this._settingsReturnState = UIState.MAIN_MENU;
    this._syncVisibility();
    eventBus.emit('game:phase', { phase: 'menu' });
  }

  startGame() {
    audioManager.stopMenuMusic();
    this._state = UIState.PLAYING;
    this._settingsReturnState = UIState.MAIN_MENU;
    this._gameplayHooks.start?.();
    this._syncVisibility();
    eventBus.emit('game:phase', { phase: 'playing2d' });
    eventBus.emit('game:pause', { paused: false });
  }

  pauseGame() {
    if (this._state !== UIState.PLAYING) return;
    audioManager.playClick();
    this._state = UIState.PAUSED;
    this._gameplayHooks.pause?.();
    this._syncVisibility();
    eventBus.emit('game:pause', { paused: true });
  }

  resumeGame() {
    if (this._state !== UIState.PAUSED) return;
    audioManager.playClick();
    this._state = UIState.PLAYING;
    this._gameplayHooks.resume?.();
    this._syncVisibility();
    eventBus.emit('game:pause', { paused: false });
  }

  openSettings() {
    this._settingsReturnState = this._state === UIState.PAUSED ? UIState.PAUSED : UIState.MAIN_MENU;
    this._state = UIState.SETTINGS;
    this._screens.settingsMenu?.refresh();
    this._syncVisibility();
  }

  closeSettings() {
    this._state = this._settingsReturnState;
    this._syncVisibility();
  }

  exitGame() {
    audioManager.stopMenuMusic();
    this._gameplayHooks.stop?.();
    this._state = UIState.EXITED;
    this._syncVisibility();
    // Attempt native window close (works in Electron/PWA); fallback shows cozy goodbye screen
    try {
      window.close();
    } catch {
      // Browser tab will show cozy Exit screen with Return to Title option
    }
  }
}

export const uiState = new UIStateManager();
