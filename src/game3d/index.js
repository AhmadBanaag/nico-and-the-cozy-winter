import { PsxRenderer } from './PsxRenderer.js';
import { ForestWorld } from './ForestWorld.js';
import { PlayerController } from './PlayerController.js';
import { audioManager } from '../core/AudioManager.js';
import { eventBus } from '../core/EventBus.js';

/**
 * 3D PSX Forest Session Controller (Phase 3 Foundation).
 *
 * Orchestrates a single active instance of PsxRenderer, ForestWorld, and
 * PlayerController so opening Pause / Settings never recreates the scene
 * and returning to Main Menu disposes all WebGL resources cleanly.
 */

let psxRenderer = null;
let forestWorld = null;
let player = null;
let lockHintEl = null;

let rafId = null;
let running = false;
let paused = false;
let lastTime = 0;
let elapsedSec = 0;

function createLockHint(containerEl) {
  const el = document.createElement('div');
  el.className = 'psx-lock-hint';
  el.textContent = 'Click anywhere to look around  ·  WASD Move  ·  Shift Run  ·  Esc Pause';
  containerEl.appendChild(el);
  return el;
}

function updateLockHint() {
  if (!lockHintEl) return;
  const shouldShow = running && !paused && player && !player.isLocked;
  lockHintEl.classList.toggle('is-visible', Boolean(shouldShow));
}

function loop(now) {
  if (!running) return;
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (!paused && player && forestWorld && psxRenderer) {
    elapsedSec += dt;
    player.update(dt);
    forestWorld.update(
      player.position.x,
      player.position.z,
      player.getForwardDirection(),
      dt,
    );

    // Subtle handheld flashlight sway synced with movement
    if (psxRenderer.flashlightModel) {
      const sway = player.isMoving ? Math.sin(elapsedSec * (player.isRunning ? 11 : 6.5)) : 0;
      const swayAmp = player.isRunning ? 0.018 : 0.008;
      psxRenderer.flashlightModel.position.y = -0.22 + sway * swayAmp;
      psxRenderer.flashlightModel.position.x = 0.24 + Math.cos(elapsedSec * 3.2) * (swayAmp * 0.4);
    }

    psxRenderer.render(elapsedSec);
  } else if (psxRenderer) {
    // Keep frozen frame rendered cleanly behind Pause / Settings
    psxRenderer.render(elapsedSec);
  }

  rafId = requestAnimationFrame(loop);
}

export function start3D(containerEl, { onUnexpectedUnlock } = {}) {
  // Prevent duplicate game instances
  stop3D();

  psxRenderer = new PsxRenderer(containerEl, {
    internalHeight: 240,
    vertexJitterResolution: 165.0,
    affineStrength: 0.25,
    fogColor: 0x050811,
    fogDensity: 0.072,
    colorDepth: 28.0,
    ditherStrength: 0.85,
    grainStrength: 0.04,
  });

  forestWorld = new ForestWorld(psxRenderer, {
    enableEnvironmentalShifts: true,
  });

  player = new PlayerController(psxRenderer.camera, psxRenderer.canvas, forestWorld, {
    onStep: (isRunning) => {
      audioManager.playSnowStep(isRunning);
      eventBus.emit('player:step', { isRunning, position: player.position.clone() });
    },
    onLockChange: () => {
      updateLockHint();
    },
    onUnexpectedUnlock: () => {
      onUnexpectedUnlock?.();
    },
  });

  lockHintEl = createLockHint(containerEl);

  running = true;
  paused = false;
  elapsedSec = 0;
  lastTime = performance.now();

  player.setEnabled(true);
  audioManager.startForestWind();

  // Render first frame immediately before fade-in completes
  psxRenderer.render(0);
  updateLockHint();

  rafId = requestAnimationFrame(loop);
}

export function pause3D() {
  if (!running) return;
  paused = true;
  player?.setEnabled(false);
  player?.releaseLock();
  audioManager.setForestWindMuted(true);
  updateLockHint();
}

export function resume3D() {
  if (!running) return;
  paused = false;
  lastTime = performance.now();
  player?.setEnabled(true);
  player?.requestLock();
  audioManager.setForestWindMuted(false);
  updateLockHint();
}

export function stop3D() {
  running = false;
  paused = false;

  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }

  audioManager.stopForestWind();

  player?.dispose();
  forestWorld?.dispose();
  psxRenderer?.dispose();

  if (lockHintEl && lockHintEl.parentElement) {
    lockHintEl.parentElement.removeChild(lockHintEl);
  }

  player = null;
  forestWorld = null;
  psxRenderer = null;
  lockHintEl = null;
}

export function getPlayerState() {
  return player ? player.getState() : null;
}

export function getPsxRenderer() {
  return psxRenderer;
}
