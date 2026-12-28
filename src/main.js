import './ui/styles/tokens.css';
import './ui/styles/wooden-ui.css';
import './ui/styles/hud2d.css';
import './ui/styles/hud3d.css';
import './ui/styles/endings.css';

import { uiState } from './core/UIStateManager.js';
import { SnowSystem } from './ui/SnowSystem.js';
import { MainMenu } from './ui/MainMenu.js';
import { SettingsMenu } from './ui/SettingsMenu.js';
import { PauseMenu } from './ui/PauseMenu.js';
import { Hud2D } from './ui/Hud2D.js';
import { Hud3D } from './ui/Hud3D.js';
import { ExitScreen } from './ui/ExitScreen.js';
import { EndingOverlay } from './ui/EndingOverlay.js';
import { start2D, pause2D, resume2D, stop2D } from './game2d/index.js';
import { start3D, pause3D, resume3D, stop3D } from './game3d/index.js';

function bootstrap() {
  const gameplayLayer = document.getElementById('gameplay-layer');
  const uiLayer = document.getElementById('ui-layer');
  const snowBg = document.getElementById('snow-canvas-bg');
  const snowFg = document.getElementById('snow-canvas-fg');

  const snow = new SnowSystem(snowBg, snowFg);
  const mainMenu = new MainMenu(uiLayer);
  const settingsMenu = new SettingsMenu(uiLayer);
  const pauseMenu = new PauseMenu(uiLayer);
  const hud2d = new Hud2D(uiLayer);
  const hud3d = new Hud3D(uiLayer);
  const exitScreen = new ExitScreen(uiLayer);
  const endingOverlay = new EndingOverlay(uiLayer);

  uiState.registerScreens({
    snow,
    mainMenu,
    settingsMenu,
    pauseMenu,
    hud2d,
    hud3d,
    exitScreen,
  });

  // Default PLAY goes straight into the Phase 3 PSX 3D Forest; ?mode=2d remains available for 2D integration testing
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode') === '2d' ? '2d' : '3d';
  uiState.setMode(mode);

  if (mode === '2d') {
    uiState.registerGameplayHooks({
      start: () => start2D(gameplayLayer),
      pause: () => pause2D(),
      resume: () => resume2D(),
      stop: () => stop2D(),
    });
  } else {
    uiState.registerGameplayHooks({
      start: () =>
        start3D(gameplayLayer, {
          endingOverlay,
          onReturnToMainMenu: () => uiState.showMainMenu(),
          onUnexpectedUnlock: () => {
            if (uiState.state === 'PLAYING') {
              uiState.pauseGame();
            }
          },
        }),
      pause: () => pause3D(),
      resume: () => resume3D(),
      stop: () => stop3D(),
    });
  }

  uiState.showMainMenu();
}

bootstrap();
