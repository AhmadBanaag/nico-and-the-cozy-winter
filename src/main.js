import './ui/styles/tokens.css';
import './ui/styles/wooden-ui.css';
import './ui/styles/hud2d.css';

import { uiState } from './core/UIStateManager.js';
import { SnowSystem } from './ui/SnowSystem.js';
import { MainMenu } from './ui/MainMenu.js';
import { SettingsMenu } from './ui/SettingsMenu.js';
import { PauseMenu } from './ui/PauseMenu.js';
import { Hud2D } from './ui/Hud2D.js';
import { ExitScreen } from './ui/ExitScreen.js';
import { start2D, pause2D, resume2D, stop2D } from './game2d/index.js';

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
  const exitScreen = new ExitScreen(uiLayer);

  uiState.registerScreens({
    snow,
    mainMenu,
    settingsMenu,
    pauseMenu,
    hud2d,
    exitScreen,
  });

  uiState.registerGameplayHooks({
    start: () => start2D(gameplayLayer),
    pause: () => pause2D(),
    resume: () => resume2D(),
    stop: () => stop2D(),
  });

  uiState.showMainMenu();
}

bootstrap();
