import { eventBus } from './EventBus.js';
import { audioManager } from './AudioManager.js';

export const UIState = Object.freeze({
  MAIN_MENU: 'MAIN_MENU',
  SETTINGS: 'SETTINGS',
  LOADING_GAME: 'LOADING_GAME',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  EXITED: 'EXITED',
});

/**
 * Central Game & UI State Machine.
 * Manages transitions between Main Menu, Settings, Loading/Fade,
 * Active Gameplay (PSX 3D Forest or 2D mode), Pause Menu, and Exit.
 */
class UIStateManager {
  constructor() {
    this._state = UIState.MAIN_MENU;
    this._settingsReturnState = UIState.MAIN_MENU;
    this._activeMode = '3d'; // '3d' (PSX Forest) | '2d' (Cozy Top-Down)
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

  get mode() {
    return this._activeMode;
  }

  setMode(mode) {
    this._activeMode = mode === '2d' ? '2d' : '3d';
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

  _setFade(active) {
    const fadeEl = document.getElementById('screen-fade');
    fadeEl?.classList.toggle('is-active', Boolean(active));
  }

  _wait(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  _syncVisibility() {
    const { mainMenu, settingsMenu, pauseMenu, hud2d, hud3d, exitScreen, snow } = this._screens;

    mainMenu?.setVisible(this._state === UIState.MAIN_MENU);
    settingsMenu?.setVisible(this._state === UIState.SETTINGS);
    pauseMenu?.setVisible(this._state === UIState.PAUSED);
    exitScreen?.setVisible(this._state === UIState.EXITED);

    // Per GDD: 2D HUD only appears during 2D gameplay; 3D PSX forest uses diegetic frost + 8-bit dialogue only
    const inGameplaySession =
      this._state === UIState.PLAYING ||
      this._state === UIState.PAUSED ||
      (this._state === UIState.SETTINGS && this._settingsReturnState === UIState.PAUSED);

    // 2D pixel world renders its own built-in chore/cold/inventory HUD inside .game2d-root;
    // 3D PSX forest uses diegetic frost + 8-bit dialogue in hud3d.
    hud2d?.setVisible(false);
    hud3d?.setVisible(this._activeMode === '3d' && inGameplaySession);

    const showMenuBackdrop =
      this._state === UIState.MAIN_MENU ||
      this._state === UIState.EXITED ||
      (this._state === UIState.SETTINGS && this._settingsReturnState === UIState.MAIN_MENU);

    snow?.setActive(showMenuBackdrop);
    document.getElementById('menu-bg-layer')?.classList.toggle('is-visible', showMenuBackdrop);
  }

  async showMainMenu() {
    if (this._state === UIState.LOADING_GAME) return;

    const comingFromGameplay =
      this._state === UIState.PLAYING ||
      this._state === UIState.PAUSED ||
      this._settingsReturnState === UIState.PAUSED;

    if (comingFromGameplay) {
      this._state = UIState.LOADING_GAME;
      this._setFade(true);
      await this._wait(360);
      this._gameplayHooks.stop?.();
    }

    this._state = UIState.MAIN_MENU;
    this._settingsReturnState = UIState.MAIN_MENU;
    this._syncVisibility();
    audioManager.startMenuMusic();
    eventBus.emit('game:phase', { phase: 'menu' });

    if (comingFromGameplay) {
      await this._wait(60);
      this._setFade(false);
    }
  }

  async startGame() {
    if (this._state === UIState.LOADING_GAME || this._state === UIState.PLAYING) return;

    audioManager.stopMenuMusic();
    this._state = UIState.LOADING_GAME;
    this._settingsReturnState = UIState.MAIN_MENU;

    // 1. Fade Main Menu smoothly to black
    this._setFade(true);
    await this._wait(460);

    // 2. Hide menu & initialize PSX 3D Forest (or 2D mode)
    this._syncVisibility();
    this._gameplayHooks.start?.();

    // 3. Enter PLAYING state and fade smoothly into the forest
    this._state = UIState.PLAYING;
    this._syncVisibility();
    eventBus.emit('game:phase', { phase: this._activeMode === '2d' ? 'playing2d' : 'playing3d' });
    eventBus.emit('game:pause', { paused: false });

    await this._wait(80);
    this._setFade(false);
  }

  /**
   * Locks UI input during the 2D -> 3D Freeze-and-Fold transition and
   * seamlessly swaps active mode/HUD from 2D to 3D when complete.
   */
  beginDay5Transition(runTransitionFn) {
    if (this._state !== UIState.PLAYING) return;
    audioManager.stopMenuMusic();
    this._state = UIState.LOADING_GAME;
    this._syncVisibility(); // Immediately hides Hud2D while transition plays

    runTransitionFn(() => {
      this._activeMode = '3d';
      this._state = UIState.PLAYING;
      this._syncVisibility(); // Activates Hud3D
      eventBus.emit('game:phase', { phase: 'playing3d' });
      eventBus.emit('game:pause', { paused: false });
    });
  }

  pauseGame() {
    if (this._state !== UIState.PLAYING) return;
    audioManager.playMenuOpen();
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
    if (this._state === UIState.LOADING_GAME) return;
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
    if (this._state === UIState.LOADING_GAME) return;
    audioManager.stopMenuMusic();
    this._gameplayHooks.stop?.();
    this._state = UIState.EXITED;
    this._syncVisibility();
    try {
      window.close();
    } catch {
      // Browser tab falls back to cozy Exit screen
    }
  }
}

export const uiState = new UIStateManager();
