import { eventBus } from '../core/EventBus.js';
import { audioManager } from '../core/AudioManager.js';

/**
 * Core 3D Survival Mechanics (GDD Day 5):
 *  - Flashlight: toggleable [F], drains in the cold, flickers when low, recovers slowly when off.
 *  - Warmth: replaces a health bar; drains in the cold and recovers by holding [H] to warm hands
 *    (raises floating PSX mittens in alternating over-under rub).
 *  - Freezing Hints: 8-bit white-text dialogue warns player when chilly or freezing.
 *  - Hidden Distance to Cabin: shrinks as Nico explores, driving Stalker stages (1..5).
 */

const BASE_FLASHLIGHT_INTENSITY = 58.0;
const BASE_SPILL_INTENSITY = 10.0;

export class SurvivalSystems {
  constructor(psxRenderer) {
    this._psx = psxRenderer;

    // Flashlight state
    this.flashlightOn = true;
    this.flashlightForcedOff = false;
    this.battery = 1.0;
    this.currentBeamFactor = 1.0;

    // Warmth & Hold [H] Hand-Warming state
    this.warmth = 1.0;
    this.isWarmingHands = false;
    this.handRaise = 0.0; // 0..1 smooth animation blend
    this._breathTimer = 3.0;
    this._rubSfxTimer = 0.0;
    this._lastWarmthEmit = 1.0;
    this._lastWarmingEmit = false;

    // Freezing hint flags (reset once warmed back above 65%)
    this._chillyHintShown = false;
    this._freezingHintShown = false;

    // Hidden distance to cabin (1.0 = far start, 0.0 = cabin window appears)
    this.cabinDistance = 1.0;
    this._distanceTraveled = 0;
    this._lastPosX = 0;
    this._lastPosZ = 0;
    this._hasLastPos = false;

    this._enabled = true;
    this._boundKeyDown = this._onKeyDown.bind(this);
    this._boundKeyUp = this._onKeyUp.bind(this);
    this._boundBlur = this._onBlur.bind(this);

    window.addEventListener('keydown', this._boundKeyDown);
    window.addEventListener('keyup', this._boundKeyUp);
    window.addEventListener('blur', this._boundBlur);

    eventBus.emit('hud3d:warmth', { warmth: this.warmth, isWarming: false });
  }

  setEnabled(enabled) {
    this._enabled = enabled;
    if (!enabled) {
      this.isWarmingHands = false;
    }
  }

  _onBlur() {
    this.isWarmingHands = false;
  }

  _onKeyDown(e) {
    if (!this._enabled) return;
    if (e.code === 'KeyF' && !e.repeat) {
      this.toggleFlashlight();
    } else if (e.code === 'KeyH') {
      this.isWarmingHands = true;
    }
  }

  _onKeyUp(e) {
    if (e.code === 'KeyH') {
      this.isWarmingHands = false;
    }
  }

  toggleFlashlight() {
    if (this.flashlightForcedOff) {
      audioManager.playFlashlightClick(false);
      return;
    }
    if (!this.flashlightOn && this.battery <= 0.05) {
      audioManager.playFlashlightClick(false);
      eventBus.emit('hud3d:dialogue', {
        text: 'The battery is too cold...',
        durationMs: 2600,
      });
      return;
    }

    this.flashlightOn = !this.flashlightOn;
    audioManager.playFlashlightClick(this.flashlightOn);
    eventBus.emit('survival:flashlight', { on: this.flashlightOn, battery: this.battery });
  }

  setFlashlightForcedOff(forced) {
    this.flashlightForcedOff = Boolean(forced);
    if (this.flashlightForcedOff && this.flashlightOn) {
      this.flashlightOn = false;
      audioManager.playFlashlightClick(false);
    }
  }

  getCurrentStage() {
    if (this.cabinDistance <= 0.05) return 5;
    if (this.cabinDistance <= 0.25) return 4;
    if (this.cabinDistance <= 0.50) return 3;
    if (this.cabinDistance <= 0.75) return 2;
    return 1;
  }

  getState() {
    return {
      flashlightOn: this.flashlightOn && !this.flashlightForcedOff && this.battery > 0.01,
      battery: this.battery,
      warmth: this.warmth,
      isWarmingHands: this.isWarmingHands,
      handRaise: this.handRaise,
      cabinDistance: this.cabinDistance,
      stage: this.getCurrentStage(),
    };
  }

  update(dt, playerState, elapsedSec) {
    if (!this._enabled || !playerState) return;

    // 1. Track exploration distance -> shrinks hidden cabinDistance
    const px = playerState.position.x;
    const pz = playerState.position.z;
    if (this._hasLastPos) {
      const stepDist = Math.hypot(px - this._lastPosX, pz - this._lastPosZ);
      if (stepDist > 0.001 && stepDist < 5.0) {
        this._distanceTraveled += stepDist;
        this.cabinDistance = Math.max(0, 1.0 - this._distanceTraveled / 280.0);
      }
    }
    this._lastPosX = px;
    this._lastPosZ = pz;
    this._hasLastPos = true;

    // 2. Smoothly raise/lower floating mittens when holding [H]
    if (this.isWarmingHands) {
      this.handRaise = Math.min(1, this.handRaise + dt * 4.8);
      this._rubSfxTimer -= dt;
      if (this.handRaise > 0.5 && this._rubSfxTimer <= 0) {
        audioManager.playHandRub();
        this._rubSfxTimer = 0.23;
      }
    } else {
      this.handRaise = Math.max(0, this.handRaise - dt * 5.2);
      this._rubSfxTimer = 0.08;
    }

    // 3. Flashlight cold drain & intensity (dims slightly when dipped for hand-warming)
    if (this.flashlightOn && !this.flashlightForcedOff) {
      this.battery = Math.max(0, this.battery - dt * 0.012);
      if (this.battery <= 0.001) {
        this.flashlightOn = false;
        audioManager.playFlashlightClick(false);
        eventBus.emit('hud3d:dialogue', {
          text: 'The flashlight died in the cold.',
          durationMs: 3200,
        });
      }
    } else if (!this.flashlightForcedOff) {
      this.battery = Math.min(1.0, this.battery + dt * 0.022);
    }

    const lightIsActive = this.flashlightOn && !this.flashlightForcedOff && this.battery > 0.001;
    let beamFactor = 0;
    if (this._psx?.flashlight) {
      if (lightIsActive) {
        beamFactor = 1.0 - this.handRaise * 0.42;
        if (this.battery < 0.28) {
          const lowRatio = this.battery / 0.28;
          const flicker = Math.sin(elapsedSec * 37.0) * Math.sin(elapsedSec * 19.0) > 0.55 ? 0.35 : 1.0;
          beamFactor *= (0.35 + 0.65 * lowRatio) * flicker;
        }
        this._psx.flashlight.intensity = BASE_FLASHLIGHT_INTENSITY * beamFactor;
        if (this._psx.flashlightSpill) {
          this._psx.flashlightSpill.intensity = BASE_SPILL_INTENSITY * beamFactor;
        }
      } else {
        this._psx.flashlight.intensity = 0;
        if (this._psx.flashlightSpill) {
          this._psx.flashlightSpill.intensity = 0;
        }
      }
    }
    this.currentBeamFactor = beamFactor;

    // 4. Warmth: drains in the blizzard cold; Hold [H] to warm hands and recover!
    if (this.isWarmingHands && this.handRaise > 0.35) {
      this.warmth = Math.min(1.0, this.warmth + dt * 0.16);
    } else if (playerState.isMoving) {
      this.warmth = Math.max(0.05, this.warmth - dt * 0.0075);
    } else {
      this.warmth = Math.max(0.04, this.warmth - dt * 0.0135);
    }

    // Reset freezing hint flags once player warms back up
    if (this.warmth > 0.68) {
      this._chillyHintShown = false;
      this._freezingHintShown = false;
    }

    // Trigger 8-bit freezing hint dialogue boxes
    if (!this.isWarmingHands) {
      if (this.warmth <= 0.22 && !this._freezingHintShown) {
        this._freezingHintShown = true;
        this._chillyHintShown = true;
        eventBus.emit('hud3d:dialogue', {
          text: "I can't feel my hands... Hold [H] to warm up!",
          durationMs: 4800,
        });
      } else if (this.warmth <= 0.46 && !this._chillyHintShown) {
        this._chillyHintShown = true;
        eventBus.emit('hud3d:dialogue', {
          text: "I'm getting cold... Hold [H] to warm my hands.",
          durationMs: 4600,
        });
      }
    }

    if (
      Math.abs(this.warmth - this._lastWarmthEmit) >= 0.01 ||
      this.isWarmingHands !== this._lastWarmingEmit
    ) {
      this._lastWarmthEmit = this.warmth;
      this._lastWarmingEmit = this.isWarmingHands;
      eventBus.emit('hud3d:warmth', { warmth: this.warmth, isWarming: this.isWarmingHands });
    }

    // 5. Diegetic heavy breathing when cold
    if (this.warmth < 0.72) {
      const chill = 1.0 - this.warmth;
      this._breathTimer -= dt;
      if (this._breathTimer <= 0) {
        audioManager.playBreath(chill);
        this._breathTimer = Math.max(1.4, 3.6 - chill * 2.1);
      }
    }
  }

  dispose() {
    window.removeEventListener('keydown', this._boundKeyDown);
    window.removeEventListener('keyup', this._boundKeyUp);
    window.removeEventListener('blur', this._boundBlur);
  }
}
