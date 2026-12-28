import { eventBus } from '../core/EventBus.js';
import { audioManager } from '../core/AudioManager.js';

/**
 * Core 3D Survival Mechanics (GDD Day 5):
 *  - Flashlight: toggleable (F), drains in the cold, flickers when low, recovers slowly when off.
 *  - Warmth: replaces a health bar; drives screen frost (hud3d:warmth) and heavier breathing.
 *  - Hidden Distance to Cabin: shrinks as Nico explores, driving Stalker stages (1..5).
 */

const BASE_FLASHLIGHT_INTENSITY = 58.0;
const BASE_SPILL_INTENSITY = 10.0;

export class SurvivalSystems {
  constructor(psxRenderer) {
    this._psx = psxRenderer;

    // Flashlight state
    this.flashlightOn = true;
    this.flashlightForcedOff = false; // Used in Final Chase Beat 5
    this.battery = 1.0; // 0..1
    this._darkAdaptation = 0.0; // 0 = bright-adapted (light ON), 1 = eye dark-adapted (light OFF)

    // Warmth state (1.0 = warm, 0.0 = freezing)
    this.warmth = 1.0;
    this._breathTimer = 3.0;
    this._lastWarmthEmit = 1.0;

    // Hidden distance to cabin (1.0 = far start, 0.0 = cabin window appears)
    this.cabinDistance = 1.0;
    this._distanceTraveled = 0;
    this._lastPosX = 0;
    this._lastPosZ = 0;
    this._hasLastPos = false;

    this._enabled = true;
    this._boundKeyDown = this._onKeyDown.bind(this);
    window.addEventListener('keydown', this._boundKeyDown);

    eventBus.emit('hud3d:warmth', { warmth: this.warmth });
  }

  setEnabled(enabled) {
    this._enabled = enabled;
  }

  _onKeyDown(e) {
    if (!this._enabled) return;
    if (e.code === 'KeyF' && !e.repeat) {
      this.toggleFlashlight();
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

  /**
   * Maps hidden cabinDistance (1.0 -> 0.0) to GDD Stalker stage (1..5).
   */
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
        // ~280m of exploration brings Nico from 1.0 -> 0.0 (cabin window appears)
        this.cabinDistance = Math.max(0, 1.0 - this._distanceTraveled / 280.0);
      }
    }
    this._lastPosX = px;
    this._lastPosZ = pz;
    this._hasLastPos = true;

    // 2. Flashlight cold drain & slow recovery when switched off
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

    // Apply flashlight intensity with realistic low-battery dimming & flicker.
    // Outside the flashlight beam (or when OFF), scene receives zero ambient illumination
    // so unlit trees merge completely into blackness.
    const lightIsActive = this.flashlightOn && !this.flashlightForcedOff && this.battery > 0.001;
    let beamFactor = 0;
    if (this._psx?.flashlight) {
      if (lightIsActive) {
        beamFactor = 1.0;
        if (this.battery < 0.28) {
          const lowRatio = this.battery / 0.28;
          const flicker = Math.sin(elapsedSec * 37.0) * Math.sin(elapsedSec * 19.0) > 0.55 ? 0.35 : 1.0;
          beamFactor = (0.35 + 0.65 * lowRatio) * flicker;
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

    // 3. Warmth drain (faster when standing still, slight warmth when moving/running)
    if (playerState.isRunning) {
      this.warmth = Math.min(1.0, this.warmth + dt * 0.014);
    } else if (playerState.isMoving) {
      this.warmth = Math.max(0.08, this.warmth - dt * 0.0045);
    } else {
      this.warmth = Math.max(0.05, this.warmth - dt * 0.011);
    }

    if (Math.abs(this.warmth - this._lastWarmthEmit) >= 0.01) {
      this._lastWarmthEmit = this.warmth;
      eventBus.emit('hud3d:warmth', { warmth: this.warmth });
    }

    // 4. Diegetic heavy breathing when cold (warmth < 0.72)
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
  }
}
