import './ui/styles/tokens.css';
import './ui/styles/wooden-ui.css';
import './ui/styles/hud2d.css';
import './ui/styles/hud3d.css';
import './ui/styles/endings.css';
import './ui/styles/mobile.css';
import './game2d/game2d.css';

import { uiState } from './core/UIStateManager.js';
import { eventBus } from './core/EventBus.js';
import { SnowSystem } from './ui/SnowSystem.js';
import { MainMenu } from './ui/MainMenu.js';
import { SettingsMenu } from './ui/SettingsMenu.js';
import { PauseMenu } from './ui/PauseMenu.js';
import { Hud2D } from './ui/Hud2D.js';
import { Hud3D } from './ui/Hud3D.js';
import { ExitScreen } from './ui/ExitScreen.js';
import { EndingOverlay } from './ui/EndingOverlay.js';
import { ConfirmDialog } from './ui/ConfirmDialog.js';
import { DayCutsceneOverlay } from './ui/DayCutsceneOverlay.js';
import { MobileControls } from './ui/MobileControls.js';
import { initButtonSnowFX } from './ui/ButtonSnowFX.js';
import { start2D, pause2D, resume2D, stop2D } from './game2d/index.js';
import { start3D, pause3D, resume3D, stop3D } from './game3d/index.js';
import { FreezeFoldTransition } from './game3d/Transition.js';

function bootstrap() {
  const gameplayLayer = document.getElementById('gameplay-layer');
  const uiLayer = document.getElementById('ui-layer');
  const snowBg = document.getElementById('snow-canvas-bg');
  const snowFg = document.getElementById('snow-canvas-fg');

  const snow = new SnowSystem(snowBg, snowFg);
  initButtonSnowFX();
  const confirmDialog = new ConfirmDialog(uiLayer);
  const mainMenu = new MainMenu(uiLayer, confirmDialog);
  const settingsMenu = new SettingsMenu(uiLayer);
  const pauseMenu = new PauseMenu(uiLayer, confirmDialog);
  const hud2d = new Hud2D(uiLayer);
  const hud3d = new Hud3D(uiLayer);
  const exitScreen = new ExitScreen(uiLayer);
  const endingOverlay = new EndingOverlay(uiLayer);
  const dayCutscene = new DayCutsceneOverlay(uiLayer);
  new MobileControls(uiLayer, { onPause: () => uiState.pauseGame() });
  const transition = new FreezeFoldTransition();

  uiState.registerScreens({
    snow,
    mainMenu,
    settingsMenu,
    pauseMenu,
    hud2d,
    hud3d,
    exitScreen,
  });

  // Default PLAY now starts in the merged 2D Pixel Days 1–4 world -> Day 5 3D PSX Forest!
  // (?mode=3d remains available to jump directly into Day 5 3D horror for fast testing)
  const params = new URLSearchParams(window.location.search);
  const initialMode = params.get('mode') === '3d' ? '3d' : '2d';
  uiState.setMode(initialMode);

  const launch3D = async () => {
    await dayCutscene.playDay(5);
    if (uiState.state !== 'PLAYING' && uiState.state !== 'LOADING_GAME') return;
    start3D(gameplayLayer, {
      endingOverlay,
      onReturnToMainMenu: () => uiState.showMainMenu(),
      onUnexpectedUnlock: () => {
        if (uiState.state === 'PLAYING') {
          uiState.pauseGame();
        }
      },
    });
  };

  // Dynamic gameplay hooks route automatically to whichever half (2D or 3D) is currently active
  uiState.registerGameplayHooks({
    start: () => {
      uiState.setMode(initialMode);
      if (uiState.mode === '2d') {
        start2D(gameplayLayer, {
          playCutscene: (dayNum) => dayCutscene.playDay(dayNum),
        });
      } else {
        launch3D();
      }
    },
    pause: () => (uiState.mode === '2d' ? pause2D() : pause3D()),
    resume: () => (uiState.mode === '2d' ? resume2D() : resume3D()),
    stop: () => {
      dayCutscene.abort();
      transition.abort();
      stop2D();
      stop3D();
      uiState.setMode(initialMode);
    },
  });

  // Bridge for Team Member 1: emit `eventBus.emit('game:triggerDay5', { sourceCanvas })`
  // at the end of Day 4 to trigger the 2D -> 3D Freeze-and-Fold Transition into the PSX forest.
  eventBus.on('game:triggerDay5', ({ sourceCanvas } = {}) => {
    if (transition.active || uiState.mode !== '2d') return;

    const canvasToFreeze = sourceCanvas || gameplayLayer.querySelector('canvas');
    uiState.beginDay5Transition((completeHandoff) => {
      pause2D();
      transition.play(gameplayLayer, canvasToFreeze, {
        onMidpoint: () => {
          stop2D();
        },
        onComplete: () => {
          stop2D();
          launch3D();
          completeHandoff();
        },
      });
    });
  });

  uiState.showMainMenu();
}

bootstrap();
