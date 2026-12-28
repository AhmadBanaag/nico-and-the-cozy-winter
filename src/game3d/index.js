import { PsxRenderer } from './PsxRenderer.js';
import { ForestWorld } from './ForestWorld.js';
import { PlayerController } from './PlayerController.js';
import { SurvivalSystems } from './SurvivalSystems.js';
import { Footprints } from './Footprints.js';
import { Collectibles } from './Collectibles.js';
import { HorrorAudio } from './HorrorAudio.js';
import { StalkerAI } from './StalkerAI.js';
import { audioManager } from '../core/AudioManager.js';
import { eventBus } from '../core/EventBus.js';

/**
 * 3D PSX Forest Session Controller (Phases 3–5).
 *
 * Orchestrates a single active instance of:
 *  - PsxRenderer (low-res PS1 pipeline + flashlight + floating warming mittens)
 *  - ForestWorld (endless looping pines, forest details, night sky, subtle shifts)
 *  - PlayerController (Pointer Lock, walk/run, head-bob, cold shiver, tree collision)
 *  - SurvivalSystems (flashlight drain, warmth/frost/breath, Hold [H], cabin distance)
 *  - Footprints (mirrored fading boot prints + creepy second set)
 *  - Collectibles (4 optional memory items)
 *  - HorrorAudio (spatial 3D HRTF cues, distorted cozy wind echo, sudden silence)
 *  - StalkerAI (stalker.glb + Stages 1–4 encounter loop + 8-bit hints)
 */

let psxRenderer = null;
let forestWorld = null;
let player = null;
let survival = null;
let footprints = null;
let collectibles = null;
let horrorAudio = null;
let stalker = null;
let lockHintEl = null;
let introHintTimer = null;
let captureResetTimer = null;

let rafId = null;
let running = false;
let paused = false;
let lastTime = 0;
let elapsedSec = 0;

function createLockHint(containerEl) {
  const el = document.createElement('div');
  el.className = 'psx-lock-hint';
  el.textContent = 'Click to look  ·  WASD Move  ·  Shift Run  ·  F Flashlight  ·  H Warm Hands  ·  Esc Pause';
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

    // Apply movement slowdown while warming hands + subtle cold shiver when freezing
    if (survival) {
      const shiver =
        !survival.isWarmingHands && survival.warmth <= 0.34
          ? Math.min(1, (0.34 - survival.warmth) / 0.28)
          : 0;
      player.setMovementConstraints({
        speedMultiplier: survival.isWarmingHands ? 0.45 : 1.0,
        shiverIntensity: shiver,
      });
    }

    player.update(dt);

    const playerState = player.getState();
    const forwardDir = player.getForwardDirection();

    forestWorld.update(player.position.x, player.position.z, forwardDir, dt);
    survival?.update(dt, playerState, elapsedSec);
    forestWorld.setSnowVisibility(survival ? (survival.currentBeamFactor ?? 1) : 1);
    footprints?.update(dt);
    collectibles?.update(
      player.position,
      forwardDir,
      survival ? survival.cabinDistance : 1.0,
      elapsedSec,
    );

    horrorAudio?.updateListener(psxRenderer.camera, dt);
    stalker?.update(
      dt,
      playerState,
      forwardDir,
      survival ? survival.getState() : null,
      elapsedSec,
    );

    // Animate flashlight dip/sway + floating PSX mittens alternating over-under rub
    psxRenderer.updateWarmHands(
      survival ? survival.handRaise : 0,
      elapsedSec,
      player.isMoving,
      player.isRunning,
    );

    psxRenderer.render(elapsedSec);
  } else if (psxRenderer) {
    psxRenderer.render(elapsedSec);
  }

  rafId = requestAnimationFrame(loop);
}

export function start3D(containerEl, { onUnexpectedUnlock } = {}) {
  stop3D();

  psxRenderer = new PsxRenderer(containerEl, {
    internalHeight: 240,
    vertexJitterResolution: 165.0,
    affineStrength: 0.25,
    fogColor: 0x000000,
    fogDensity: 0.072,
    colorDepth: 28.0,
    ditherStrength: 0.85,
    grainStrength: 0.04,
  });

  forestWorld = new ForestWorld(psxRenderer, {
    enableEnvironmentalShifts: true,
  });

  survival = new SurvivalSystems(psxRenderer);
  footprints = new Footprints(psxRenderer);
  collectibles = new Collectibles(psxRenderer);
  horrorAudio = new HorrorAudio();
  stalker = new StalkerAI(psxRenderer, horrorAudio, {
    onCaptured: () => {
      // Phase 5 capture hook (Phase 6 expands this into full Bad Ending + door knock + spawn shift)
      const fadeEl = document.getElementById('screen-fade');
      fadeEl?.classList.add('is-active');
      player?.setEnabled(false);
      captureResetTimer = window.setTimeout(() => {
        if (!running) return;
        player.position.set(0, 1.62, 0);
        survival.warmth = 1.0;
        survival.battery = 1.0;
        stalker?.reset(24.0);
        player?.setEnabled(true);
        fadeEl?.classList.remove('is-active');
        eventBus.emit('hud3d:dialogue', {
          text: "I'm back where I started...",
          durationMs: 4200,
        });
      }, 1500);
    },
  });

  player = new PlayerController(psxRenderer.camera, psxRenderer.canvas, forestWorld, {
    onStep: (isRunning) => {
      audioManager.playSnowStep(isRunning);
      footprints?.addPlayerStep(player.position, player.rotation.y);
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
  survival.setEnabled(true);
  collectibles.setEnabled(true);
  audioManager.startForestWind();

  // Opening Day 5 8-bit hint dialogue shortly after fade-in
  introHintTimer = window.setTimeout(() => {
    if (running && !paused) {
      eventBus.emit('hud3d:dialogue', {
        text: "It's freezing... Find the cabin. [F] Flashlight.",
        durationMs: 4800,
      });
    }
  }, 650);

  psxRenderer.render(0);
  updateLockHint();

  rafId = requestAnimationFrame(loop);
}

export function pause3D() {
  if (!running) return;
  paused = true;
  player?.setEnabled(false);
  player?.releaseLock();
  survival?.setEnabled(false);
  collectibles?.setEnabled(false);
  stalker?.setEnabled(false);
  horrorAudio?.setPaused(true);
  audioManager.setForestWindMuted(true);
  updateLockHint();
}

export function resume3D() {
  if (!running) return;
  paused = false;
  lastTime = performance.now();
  player?.setEnabled(true);
  player?.requestLock();
  survival?.setEnabled(true);
  collectibles?.setEnabled(true);
  stalker?.setEnabled(true);
  horrorAudio?.setPaused(false);
  audioManager.setForestWindMuted(false);
  updateLockHint();
}

export function stop3D() {
  running = false;
  paused = false;

  if (introHintTimer) {
    window.clearTimeout(introHintTimer);
    introHintTimer = null;
  }

  if (captureResetTimer) {
    window.clearTimeout(captureResetTimer);
    captureResetTimer = null;
  }

  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }

  audioManager.stopForestWind();

  stalker?.dispose();
  horrorAudio?.dispose();
  collectibles?.dispose();
  footprints?.dispose();
  survival?.dispose();
  player?.dispose();
  forestWorld?.dispose();
  psxRenderer?.dispose();

  if (lockHintEl && lockHintEl.parentElement) {
    lockHintEl.parentElement.removeChild(lockHintEl);
  }

  stalker = null;
  horrorAudio = null;
  collectibles = null;
  footprints = null;
  survival = null;
  player = null;
  forestWorld = null;
  psxRenderer = null;
  lockHintEl = null;
}

export function getPlayerState() {
  return player ? player.getState() : null;
}

export function getSurvivalState() {
  return survival ? survival.getState() : null;
}

export function getPsxRenderer() {
  return psxRenderer;
}
