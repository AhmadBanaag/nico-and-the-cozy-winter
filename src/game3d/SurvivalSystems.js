import { eventBus } from '../core/EventBus.js';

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
  constructor(psxRenderer, horrorAudio = null) {
    this._psx = psxRenderer;
    this._audio = horrorAudio;

    // Flashlight state (hand-crank dynamo: Hold [R] to recharge, never abruptly shuts off!)
    this.flashlightOn = true;
    this.flashlightForcedOff = false;
    this.battery = 1.0;
    this.currentBeamFactor = 1.0;
    this.isCranking = false;
    this.crankRaise = 0.0;
    this._crankSfxTimer = 0.0;
    this._dimHintShown = false;

    // Warmth & Hold [H] Hand-Warming state
    this.warmth = 1.0;
    this.isWarmingHands = false;
    this._wasWarmingLightOff = false;
    this.handRaise = 0.0; // 0..1 smooth animation blend
    this._breathTimer = 3.0;
    this._rubSfxTimer = 0.0;
    this._wasWarmingLightOff = false;
    this._lastWarmthEmit = 1.0;
    this._lastWarmingEmit = false;

    // Freezing hint flags (reset once warmed back above 65%)
    this._chillyHintShown = false;
    this._freezingHintShown = false;

    // Real dynamic cabin coordinates in the endless forest + disorienting forest shifts!
    // The cabin starts ~180m ahead; up to 3 times when the player gets close (before Stage 5),
    // the forest silently relocates the cabin to a new direction to confuse Nico.
    const initAngle = -Math.PI * 0.5 + (Math.random() - 0.5) * 0.7;
    this.cabinPos = {
      x: Math.cos(initAngle) * 180,
      z: Math.sin(initAngle) * 180,
    };
    this._shiftsRemaining = 3;
    this._shiftThresholdMeters = 75;
    this.distanceMeters = 180;
    this._lastMetersEmit = 180;

    // Normalized cabinDistance (1.0 = far start, 0.0 = cabin reached) driving Stalker stages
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
    eventBus.emit('hud3d:distance', { meters: this.distanceMeters, isClose: false, shifted: false });
  }

  setEnabled(enabled) {
    this._enabled = enabled;
    if (!enabled) {
      this.isWarmingHands = false;
      this.isCranking = false;
    }
  }

  _onBlur() {
    this.isWarmingHands = false;
    this.isCranking = false;
  }

  _onKeyDown(e) {
    if (!this._enabled) return;
    if (e.code === 'KeyF' && !e.repeat) {
      this.toggleFlashlight();
    } else if (e.code === 'KeyH') {
      this.isWarmingHands = true;
      this.isCranking = false;
    } else if (e.code === 'KeyR' && !this.flashlightForcedOff) {
      this.isCranking = true;
      this.isWarmingHands = false;
    }
  }

  _onKeyUp(e) {
    if (e.code === 'KeyH') {
      this.isWarmingHands = false;
    } else if (e.code === 'KeyR') {
      this.isCranking = false;
    }
  }

  toggleFlashlight() {
    if (this.flashlightForcedOff) {
      this._audio?.playFlashlightClick(false);
      return;
    }

    this.flashlightOn = !this.flashlightOn;
    this._audio?.playFlashlightClick(this.flashlightOn);
    eventBus.emit('survival:flashlight', { on: this.flashlightOn, battery: this.battery });
  }

  setFlashlightForcedOff(forced) {
    this.flashlightForcedOff = Boolean(forced);
    if (this.flashlightForcedOff && this.flashlightOn) {
      this.flashlightOn = false;
      this._audio?.playFlashlightClick(false);
    }
  }

  getCurrentStage() {
    if (this.cabinDistance <= 0.14) return 5; // Final Chase (The Hollow Winter)
    if (this.cabinDistance <= 0.34) return 3; // The Seeker
    if (this.cabinDistance <= 0.62) return 2; // The Listener
    return 1; // The Shape
  }

  getState() {
    const lightActuallyOn =
      this.flashlightOn && !this.flashlightForcedOff && !this.isWarmingHands && this.handRaise < 0.25;
    return {
      flashlightOn: lightActuallyOn,
      battery: this.battery,
      isCranking: this.isCranking,
      crankRaise: this.crankRaise,
      warmth: this.warmth,
      isWarmingHands: this.isWarmingHands,
      handRaise: this.handRaise,
      cabinDistance: this.cabinDistance,
      distanceMeters: this.distanceMeters,
      cabinPos: { ...this.cabinPos },
      stage: this.getCurrentStage(),
    };
  }

  /**
   * Relocates the cabin to a confusing new angle/distance around the player
   * so the endless liminal forest feels like it's shifting behind Nico's back.
   */
  _relocateCabin(playerX, playerZ) {
    // Pick a new angle at least 100° away from the previous cabin direction
    const oldAngle = Math.atan2(this.cabinPos.z - playerZ, this.cabinPos.x - playerX);
    const turn = (Math.random() < 0.5 ? 1 : -1) * (1.85 + Math.random() * 1.15);
    const newAngle = oldAngle + turn;

    // Each relocation pulls the final goal slightly closer overall so the player is never soft-locked
    const newDist = this._shiftsRemaining === 3 ? 135 : this._shiftsRemaining === 2 ? 105 : 80;
    this.cabinPos.x = playerX + Math.cos(newAngle) * newDist;
    this.cabinPos.z = playerZ + Math.sin(newAngle) * newDist;

    this._shiftsRemaining -= 1;
    this._shiftThresholdMeters = Math.max(42, this._shiftThresholdMeters - 14);
    this.distanceMeters = newDist;
    this._lastMetersEmit = Math.round(newDist);

    eventBus.emit('hud3d:distance', {
      meters: newDist,
      isClose: newDist <= 35,
      shifted: true,
    });
    eventBus.emit('cabin:shifted', { cabinPos: { ...this.cabinPos }, shiftsRemaining: this._shiftsRemaining });

    // Unsettling 8-bit monologue reacting to the shifting cabin distance
    const shiftLines = {
      2: 'Wait... why does the cabin feel farther away?',
      1: 'I was just right there... the forest is moving it.',
      0: "No... stop moving. I'm almost there.",
    };
    const line = shiftLines[this._shiftsRemaining];
    if (line) {
      eventBus.emit('hud3d:dialogue', {
        text: line,
        durationMs: 4600,
      });
    }
  }

  update(dt, playerState, elapsedSec) {
    if (!this._enabled || !playerState) return;

    // 1. Track real Euclidean distance to dynamic cabin + subtle psychological relocations
    const px = playerState.position.x;
    const pz = playerState.position.z;
    if (this._hasLastPos) {
      const stepDist = Math.hypot(px - this._lastPosX, pz - this._lastPosZ);
      if (stepDist > 0.001 && stepDist < 5.0) {
        this._distanceTraveled += stepDist;
      }
    }
    this._lastPosX = px;
    this._lastPosZ = pz;
    this._hasLastPos = true;

    const rawMeters = Math.hypot(px - this.cabinPos.x, pz - this.cabinPos.z);
    this.distanceMeters = rawMeters;

    // Confuse the player: when getting close during earlier shifts, the forest silently moves the cabin!
    if (this._shiftsRemaining > 0 && rawMeters <= this._shiftThresholdMeters) {
      this._relocateCabin(px, pz);
    } else {
      const rounded = Math.round(this.distanceMeters);
      if (rounded !== this._lastMetersEmit) {
        this._lastMetersEmit = rounded;
        eventBus.emit('hud3d:distance', {
          meters: rounded,
          isClose: rounded <= 35,
          shifted: false,
        });
      }
    }

    // Overall progress (1.0 -> 0.0) combines shifts completed + proximity to current cabin target
    const progressByTravel = Math.min(1, this._distanceTraveled / 280.0);
    const finalApproach = this._shiftsRemaining === 0 ? Math.max(0, 1 - this.distanceMeters / 80.0) : 0;
    this.cabinDistance = Math.max(0, 1.0 - Math.max(progressByTravel * 0.92, finalApproach));

    // 2. Smoothly raise/lower floating mittens when holding [H]
    if (this.isWarmingHands) {
      this.handRaise = Math.min(1, this.handRaise + dt * 4.8);
      this._rubSfxTimer -= dt;
      if (this.handRaise > 0.5 && this._rubSfxTimer <= 0) {
        this._audio?.playHandRub();
        this._rubSfxTimer = 0.23;
      }
    } else {
      this.handRaise = Math.max(0, this.handRaise - dt * 5.2);
      this._rubSfxTimer = 0.08;
    }

    // 3. Hand-Crank Dynamo Flashlight (Hold [R]): dims gently in the cold, NEVER shuts off abruptly!
    const crankingNow = this.isCranking && !this.flashlightForcedOff;
    if (crankingNow) {
      this.crankRaise = Math.min(1, this.crankRaise + dt * 6.0);
      this.battery = Math.min(1.0, this.battery + dt * 0.34);
      this._crankSfxTimer -= dt;
      if (this.crankRaise > 0.35 && this._crankSfxTimer <= 0) {
        this._audio?.playDynamoCrank(this.battery);
        this._crankSfxTimer = 0.21;
      }
      if (this.battery > 0.65) {
        this._dimHintShown = false;
      }
    } else {
      this.crankRaise = Math.max(0, this.crankRaise - dt * 5.5);
      this._crankSfxTimer = 0.05;

      if (this.flashlightOn && !this.flashlightForcedOff) {
        // Gentle cold drain down to a weak emergency glow floor (0.18) — never cuts to pitch-black!
        this.battery = Math.max(0.18, this.battery - dt * 0.0055);
        if (this.battery <= 0.35 && !this._dimHintShown) {
          this._dimHintShown = true;
          eventBus.emit('hud3d:dialogue', {
            text: 'The flashlight is dimming... Hold [R] to crank it.',
            durationMs: 4600,
          });
        }
      } else if (!this.flashlightForcedOff) {
        this.battery = Math.min(1.0, this.battery + dt * 0.015);
      }
    }

    // Auto-click flashlight OFF when starting to rub hands, and back ON when releasing [H]
    const warmingSuppressesLight = this.isWarmingHands && this.flashlightOn && !this.flashlightForcedOff;
    if (warmingSuppressesLight && !this._wasWarmingLightOff) {
      this._wasWarmingLightOff = true;
      this._audio?.playFlashlightClick(false);
    } else if (!this.isWarmingHands && this._wasWarmingLightOff) {
      this._wasWarmingLightOff = false;
      if (this.flashlightOn && !this.flashlightForcedOff) {
        this._audio?.playFlashlightClick(true);
      }
    }

    const lightIsActive =
      this.flashlightOn && !this.flashlightForcedOff && !this.isWarmingHands && this.handRaise < 0.25;
    let beamFactor = 0;
    if (this._psx?.flashlight) {
      if (lightIsActive) {
        beamFactor = 1.0;
        if (this.battery < 0.38) {
          const lowRatio = Math.max(0, (this.battery - 0.18) / 0.20);
          const flicker =
            !crankingNow && Math.sin(elapsedSec * 31.0) * Math.sin(elapsedSec * 17.0) > 0.72
              ? 0.68
              : 1.0;
          beamFactor *= (0.34 + 0.66 * lowRatio) * flicker;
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
        this._audio?.playColdBreath(chill);
        this._breathTimer = Math.max(1.4, 3.6 - chill * 2.1);
      }
    }
  }

  reset() {
    this.flashlightOn = true;
    this.flashlightForcedOff = false;
    this.battery = 1.0;
    this.isCranking = false;
    this.crankRaise = 0.0;
    this._dimHintShown = false;
    this.warmth = 1.0;
    this.isWarmingHands = false;
    this._wasWarmingLightOff = false;
    this.handRaise = 0.0;
    this._chillyHintShown = false;
    this._freezingHintShown = false;

    const initAngle = -Math.PI * 0.5 + (Math.random() - 0.5) * 0.7;
    this.cabinPos = {
      x: Math.cos(initAngle) * 180,
      z: Math.sin(initAngle) * 180,
    };
    this._shiftsRemaining = 3;
    this._shiftThresholdMeters = 75;
    this.distanceMeters = 180;
    this._lastMetersEmit = 180;
    this.cabinDistance = 1.0;
    this._distanceTraveled = 0;
    this._hasLastPos = false;

    eventBus.emit('hud3d:warmth', { warmth: 1.0, isWarming: false });
    eventBus.emit('hud3d:distance', { meters: 180, isClose: false, shifted: false });
  }

  dispose() {
    window.removeEventListener('keydown', this._boundKeyDown);
    window.removeEventListener('keyup', this._boundKeyUp);
    window.removeEventListener('blur', this._boundBlur);
  }
}
