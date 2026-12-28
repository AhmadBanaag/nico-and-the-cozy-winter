import * as THREE from 'three';
import { PsxRenderer } from './PsxRenderer.js';
import { ForestWorld } from './ForestWorld.js';
import { PlayerController } from './PlayerController.js';
import { SurvivalSystems } from './SurvivalSystems.js';
import { Footprints } from './Footprints.js';
import { Collectibles } from './Collectibles.js';
import { HorrorAudio } from './HorrorAudio.js';
import { StalkerAI } from './StalkerAI.js';
import { FinalChase } from './FinalChase.js';
import { JumpscareSequence } from './JumpscareSequence.js';
import { eventBus } from '../core/EventBus.js';

/**
 * 3D PSX Forest Session Controller (Phases 3–6).
 *
 * Orchestrates:
 *  - PsxRenderer, ForestWorld, PlayerController
 *  - SurvivalSystems, Footprints, Collectibles
 *  - HorrorAudio, StalkerAI (with Tree-Peek Lean & Hunched Chase poses)
 *  - FinalChase (Stage 5 Hollow Winter: 6 scripted beats + Wren's Door)
 *  - Bad (Uncanny Realistic Jumpscare + 3 Knocks + Reset), Neutral (Warm), & True (Goodbye) Endings
 */

let psxRenderer = null;
let forestWorld = null;
let player = null;
let survival = null;
let footprints = null;
let collectibles = null;
let horrorAudio = null;
let stalker = null;
let finalChase = null;
let jumpscare = null;
let endingOverlayRef = null;
let onReturnToMainMenuRef = null;

let lockHintEl = null;
let introHintTimer = null;
let endingTimeoutId = null;
let endingAnimTimer = 0;
let playingTrueSunrise = false;

let rafId = null;
let running = false;
let paused = false;
let inEnding = false;
let lastTime = 0;
let elapsedSec = 0;

function createLockHint(containerEl) {
  const el = document.createElement('div');
  el.className = 'psx-lock-hint';
  el.textContent = 'Click to look  ·  WASD Move  ·  Shift Run  ·  F Light  ·  R Crank  ·  H Warm  ·  Esc Pause';
  containerEl.appendChild(el);
  return el;
}

function updateLockHint() {
  if (!lockHintEl) return;
  const shouldShow = running && !paused && !inEnding && player && !player.isLocked;
  lockHintEl.classList.toggle('is-visible', Boolean(shouldShow));
}

function triggerBadEnding() {
  if (inEnding || !running) return;
  inEnding = true;
  player?.setEnabled(false);
  player?.releaseLock();
  survival?.setEnabled(false);
  collectibles?.setEnabled(false);
  stalker?.setEnabled(false);
  finalChase?.reset();
  horrorAudio?.stopBlizzardRoar();
  horrorAudio?.setAmbientMuted(true);
  updateLockHint();

  // Hide 3D HUD during physical 3D jumpscare attack
  eventBus.emit('hud3d:prompt', { visible: false });
  eventBus.emit('hud3d:dialogue', { text: '' });

  const afterJumpscare = () => {
    endingOverlayRef?.playBadEndingBlackout({
      onKnocks: () => {
        horrorAudio?.playUnansweredDoorKnocks();
      },
      onComplete: () => {
        if (!running) return;
        // Restart in middle of forest with all items & progress lost + subtle change near spawn
        player.position.set(0, 1.62, 0);
        player.rotation.set(0, 0, 0, 'YXZ');
        survival.reset();
        collectibles.reset();
        stalker.reset(22.0);
        finalChase.reset();

        // Subtle creepy change near spawn: a waiting second set of footprints right beside Nico!
        for (let i = 0; i < 5; i++) {
          footprints?.addPlayerStep({ x: 0.9, z: -1.5 - i * 0.7 }, 0);
        }

        inEnding = false;
        player.setEnabled(true);
        survival.setEnabled(true);
        collectibles.setEnabled(true);
        stalker.setEnabled(true);
        horrorAudio?.setAmbientMuted(false);
        updateLockHint();

        eventBus.emit('hud3d:dialogue', {
          text: "I'm back where I started... something is different.",
          durationMs: 4600,
        });
      },
    });
  };

  // Run genuine 5-beat 3D PSX -> Realistic Monster Transformation & Physical Grab!
  if (jumpscare && player) {
    jumpscare.start(player.position, player.getForwardDirection(), afterJumpscare);
  } else {
    afterJumpscare();
  }
}

function triggerDoorEnding() {
  if (inEnding || !running) return;
  inEnding = true;
  player?.setEnabled(false);
  player?.releaseLock();
  survival?.setEnabled(false);
  collectibles?.setEnabled(false);
  horrorAudio?.setAmbientMuted(true);
  updateLockHint();

  const memoryCount = collectibles ? collectibles.getCollectedCount() : 0;
  const isTrue = memoryCount >= 4;

  horrorAudio?.playWarmEndingChord(isTrue);

  if (isTrue) {
    // True Ending (Goodbye): snow stops, morning sunrise illuminates the pines, Stalker shrinks!
    playingTrueSunrise = true;
    endingAnimTimer = 0;
    forestWorld?.setSnowVisibility(0);
    if (psxRenderer) {
      psxRenderer.scene.background = new THREE.Color(0x52465c);
      psxRenderer.scene.fog = new THREE.FogExp2(0x7c5c52, 0.032);
      const morningSun = new THREE.DirectionalLight(0xffcf8c, 2.4);
      morningSun.position.set(10, 18, 12);
      psxRenderer.scene.add(morningSun);
      const morningAmbient = new THREE.AmbientLight(0xd9a882, 0.85);
      psxRenderer.scene.add(morningAmbient);
    }

    endingTimeoutId = window.setTimeout(() => {
      endingTimeoutId = null;
      if (!running) return;
      endingOverlayRef?.showTrueEnding({
        onMainMenu: () => onReturnToMainMenuRef?.(),
      });
    }, 2600);
  } else {
    // Neutral Ending (Warm): loops back to Day 1
    endingOverlayRef?.showNeutralEnding({
      onRestartDay: () => {
        if (!running) return;
        player.position.set(0, 1.62, 0);
        player.rotation.set(0, 0, 0, 'YXZ');
        survival.reset();
        collectibles.reset();
        stalker.reset(22.0);
        finalChase.reset();
        inEnding = false;
        player.setEnabled(true);
        survival.setEnabled(true);
        collectibles.setEnabled(true);
        stalker.setEnabled(true);
        horrorAudio?.setAmbientMuted(false);
        updateLockHint();
      },
      onMainMenu: () => onReturnToMainMenuRef?.(),
    });
  }
}

function loop(now) {
  if (!running) return;
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (jumpscare?.active && psxRenderer) {
    elapsedSec += dt;
    jumpscare.update(dt);
    psxRenderer.render(elapsedSec);
    rafId = requestAnimationFrame(loop);
    return;
  }

  if (playingTrueSunrise && stalker && player && psxRenderer) {
    endingAnimTimer += dt;
    const shrinkProgress = Math.min(1, endingAnimTimer / 2.4);
    stalker.setTrueEndingShrink(player.position, player.getForwardDirection(), shrinkProgress);
    psxRenderer.render(elapsedSec);
    rafId = requestAnimationFrame(loop);
    return;
  }

  if (!paused && !inEnding && player && forestWorld && psxRenderer) {
    elapsedSec += dt;

    // Movement constraints: hand-warming slowdown, deep snow drift slowdown, & cold shiver
    if (survival) {
      const shiver =
        !survival.isWarmingHands && survival.warmth <= 0.34
          ? Math.min(1, (0.34 - survival.warmth) / 0.28)
          : 0;
      let speedMult = 1.0;
      if (survival.isWarmingHands) speedMult *= 0.45;
      if (survival.isCranking) speedMult *= 0.68;
      if (finalChase?.inDeepSnow) speedMult *= 0.48;

      player.setMovementConstraints({
        speedMultiplier: speedMult,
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

    // Trigger Stage 5 Final Chase when all shifts are complete and Nico approaches the cabin!
    if (
      finalChase &&
      !finalChase.active &&
      !finalChase.completed &&
      survival &&
      survival._shiftsRemaining === 0 &&
      survival.distanceMeters <= 44
    ) {
      finalChase.start(player.position, forwardDir);
    }

    finalChase?.update(dt, player.position, forwardDir, elapsedSec);

    horrorAudio?.updateListener(psxRenderer.camera, dt);
    stalker?.update(
      dt,
      playerState,
      forwardDir,
      survival ? survival.getState() : null,
      elapsedSec,
    );

    psxRenderer.updateWarmHands(
      survival ? survival.handRaise : 0,
      elapsedSec,
      player.isMoving,
      player.isRunning,
      survival ? survival.crankRaise : 0,
    );

    psxRenderer.render(elapsedSec);
  } else if (psxRenderer) {
    psxRenderer.render(elapsedSec);
  }

  rafId = requestAnimationFrame(loop);
}

export function start3D(containerEl, { onUnexpectedUnlock, endingOverlay, onReturnToMainMenu } = {}) {
  stop3D();

  endingOverlayRef = endingOverlay || null;
  onReturnToMainMenuRef = onReturnToMainMenu || null;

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

  horrorAudio = new HorrorAudio();
  survival = new SurvivalSystems(psxRenderer, horrorAudio);
  footprints = new Footprints(psxRenderer);
  collectibles = new Collectibles(psxRenderer, horrorAudio);
  stalker = new StalkerAI(psxRenderer, horrorAudio, forestWorld, {
    onCaptured: () => triggerBadEnding(),
  });
  finalChase = new FinalChase(psxRenderer, survival, stalker, horrorAudio, {
    onDoorOpened: () => triggerDoorEnding(),
  });
  jumpscare = new JumpscareSequence(psxRenderer, stalker, horrorAudio);

  player = new PlayerController(psxRenderer.camera, psxRenderer.canvas, forestWorld, {
    onStep: (isRunning) => {
      horrorAudio?.playPlayerStep(isRunning, {
        inDeepSnow: Boolean(finalChase?.inDeepSnow),
        speedRatio: player ? Math.min(1.1, player.movementSpeed / 2.2) : 1.0,
      });
      footprints?.addPlayerStep(player.position, player.rotation.y);
      eventBus.emit('player:step', { isRunning, position: player.position.clone() });
    },
    onLockChange: () => {
      updateLockHint();
    },
    onUnexpectedUnlock: () => {
      if (!inEnding) {
        onUnexpectedUnlock?.();
      }
    },
  });

  lockHintEl = createLockHint(containerEl);

  running = true;
  paused = false;
  inEnding = false;
  playingTrueSunrise = false;
  elapsedSec = 0;
  lastTime = performance.now();

  player.setEnabled(true);
  survival.setEnabled(true);
  collectibles.setEnabled(true);
  horrorAudio.startAmbience();

  introHintTimer = window.setTimeout(() => {
    if (running && !paused && !inEnding) {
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
  if (!running || inEnding) return;
  paused = true;
  player?.setEnabled(false);
  player?.releaseLock();
  survival?.setEnabled(false);
  collectibles?.setEnabled(false);
  stalker?.setEnabled(false);
  horrorAudio?.setPaused(true);
  if (finalChase?.active) {
    horrorAudio?.stopBlizzardRoar();
  }
  updateLockHint();
}

export function resume3D() {
  if (!running || inEnding) return;
  paused = false;
  lastTime = performance.now();
  player?.setEnabled(true);
  player?.requestLock();
  survival?.setEnabled(true);
  collectibles?.setEnabled(true);
  stalker?.setEnabled(true);
  horrorAudio?.setPaused(false);
  if (finalChase?.active) {
    horrorAudio?.startBlizzardRoar();
  }
  updateLockHint();
}

export function stop3D() {
  running = false;
  paused = false;
  inEnding = false;
  playingTrueSunrise = false;

  if (introHintTimer) {
    window.clearTimeout(introHintTimer);
    introHintTimer = null;
  }
  if (endingTimeoutId) {
    window.clearTimeout(endingTimeoutId);
    endingTimeoutId = null;
  }

  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }

  endingOverlayRef?.clear();

  jumpscare?.dispose();
  finalChase?.dispose();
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

  jumpscare = null;
  finalChase = null;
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
