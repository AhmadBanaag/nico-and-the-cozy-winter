import * as THREE from 'three';
import { settings } from '../core/Settings.js';
import { mobileInput } from '../core/MobileInput.js';

/**
 * Grounded First-Person Survival Horror Player Controller.
 *
 * Features:
 *  - Pointer Lock mouse look with live sensitivity from Settings & clamped pitch.
 *  - Deliberate walking & faster running (Shift) with smooth acceleration/deceleration.
 *  - Subtle speed-scaled head-bobbing + footstep cycle callback.
 *  - Multi-pass circle-vs-circle tree trunk collision detection.
 *  - Exposes clean state (isMoving, isRunning, movementSpeed, position, rotation).
 */

const EYE_HEIGHT = 1.62;
const PLAYER_RADIUS = 0.42;
const WALK_SPEED = 2.65;
const RUN_SPEED = 5.15;
const MAX_PITCH = THREE.MathUtils.degToRad(78);

export class PlayerController {
  constructor(camera, domElement, forestWorld, options = {}) {
    this._camera = camera;
    this._domElement = domElement;
    this._forest = forestWorld;
    this._onStep = options.onStep || null;
    this._onLockChange = options.onLockChange || null;
    this._onUnexpectedUnlock = options.onUnexpectedUnlock || null;

    this.position = new THREE.Vector3(0, EYE_HEIGHT, 0);
    this.rotation = new THREE.Euler(0, 0, 0, 'YXZ'); // yaw = y, pitch = x
    this._velocity = new THREE.Vector3();
    this._forwardDir = new THREE.Vector3(0, 0, -1);

    this._keys = new Set();
    this._enabled = false;
    this._isLocked = false;
    this._expectingUnlock = false;

    // Head-bob & footstep cycle
    this._bobTimer = 0;
    this._bobOffsetY = 0;
    this._bobOffsetX = 0;
    this._prevBobSin = 0;

    // Publicly readable player state
    this.isMoving = false;
    this.isRunning = false;
    this.movementSpeed = 0;
    this._speedMultiplier = 1.0;
    this._shiverIntensity = 0.0;

    this._camera.rotation.order = 'YXZ';
    this._syncCamera();

    this._boundKeyDown = this._onKeyDown.bind(this);
    this._boundKeyUp = this._onKeyUp.bind(this);
    this._boundMouseMove = this._onMouseMove.bind(this);
    this._boundCanvasClick = this._onCanvasClick.bind(this);
    this._boundPointerLockChange = this._onPointerLockChange.bind(this);
    this._boundPointerLockError = this._onPointerLockError.bind(this);
    this._boundBlur = this._onWindowBlur.bind(this);

    window.addEventListener('keydown', this._boundKeyDown);
    window.addEventListener('keyup', this._boundKeyUp);
    window.addEventListener('mousemove', this._boundMouseMove);
    window.addEventListener('blur', this._boundBlur);
    document.addEventListener('pointerlockchange', this._boundPointerLockChange);
    document.addEventListener('pointerlockerror', this._boundPointerLockError);
    this._domElement.addEventListener('click', this._boundCanvasClick);
  }

  get isLocked() {
    return this._isLocked;
  }

  setEnabled(enabled) {
    this._enabled = enabled;
    if (!enabled) {
      this._keys.clear();
      this._velocity.set(0, 0, 0);
      this.isMoving = false;
      this.isRunning = false;
      this.movementSpeed = 0;
    }
  }

  requestLock() {
    if (mobileInput.isMobile) return;
    if (!this._domElement || document.pointerLockElement === this._domElement) return;
    try {
      const promise = this._domElement.requestPointerLock?.();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {});
      }
    } catch {
      // Browser may require a direct click gesture; user can click canvas
    }
  }

  releaseLock() {
    if (document.pointerLockElement === this._domElement) {
      this._expectingUnlock = true;
      document.exitPointerLock?.();
    }
  }

  _onCanvasClick() {
    if (this._enabled && !this._isLocked) {
      this.requestLock();
    }
  }

  _onPointerLockChange() {
    const nowLocked = document.pointerLockElement === this._domElement;
    const wasLocked = this._isLocked;
    this._isLocked = nowLocked;
    this._onLockChange?.(nowLocked);

    if (wasLocked && !nowLocked) {
      if (this._expectingUnlock) {
        this._expectingUnlock = false;
      } else if (this._enabled) {
        // User pressed Esc to exit pointer lock during gameplay -> open Pause Menu
        this._onUnexpectedUnlock?.();
      }
    }
  }

  _onPointerLockError() {
    this._isLocked = false;
    this._onLockChange?.(false);
  }

  _onWindowBlur() {
    this._keys.clear();
  }

  _onKeyDown(e) {
    if (!this._enabled) return;
    this._keys.add(e.code);
  }

  _onKeyUp(e) {
    this._keys.delete(e.code);
  }

  _onMouseMove(e) {
    if (!this._enabled || !this._isLocked) return;

    const sens = settings.get('mouseSensitivity') ?? 1.0;
    const baseFactor = 0.0021 * sens;

    // Clamp huge single-frame mouse spikes that some browsers emit on lock acquire
    const dx = Math.max(-120, Math.min(120, e.movementX || 0));
    const dy = Math.max(-120, Math.min(120, e.movementY || 0));

    this.rotation.y -= dx * baseFactor;
    this.rotation.x = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.rotation.x - dy * baseFactor));
  }

  getForwardDirection() {
    this._forwardDir.set(-Math.sin(this.rotation.y), 0, -Math.cos(this.rotation.y)).normalize();
    return this._forwardDir;
  }

  getState() {
    return {
      isMoving: this.isMoving,
      isRunning: this.isRunning,
      movementSpeed: this.movementSpeed,
      position: this.position.clone(),
      rotation: this.rotation.clone(),
    };
  }

  setMovementConstraints({ speedMultiplier = 1.0, shiverIntensity = 0.0 } = {}) {
    this._speedMultiplier = speedMultiplier;
    this._shiverIntensity = shiverIntensity;
  }

  update(dt) {
    if (!this._enabled) {
      this._syncCamera();
      return;
    }

    // Apply mobile touch-drag camera look delta (3D right-screen drag)
    if (mobileInput.isMobile) {
      const { dx, dy } = mobileInput.consumeLookDelta();
      if (dx !== 0 || dy !== 0) {
        const sens = settings.get('mouseSensitivity') ?? 1.0;
        const baseFactor = 0.0028 * sens;
        this.rotation.y -= dx * baseFactor;
        this.rotation.x = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.rotation.x - dy * baseFactor));
      }
    }

    // Input direction in local horizontal plane (keyboard + mobile virtual joystick)
    let moveForward = -mobileInput.moveY;
    let moveRight = mobileInput.moveX;
    if (this._keys.has('KeyW') || this._keys.has('ArrowUp')) moveForward += 1;
    if (this._keys.has('KeyS') || this._keys.has('ArrowDown')) moveForward -= 1;
    if (this._keys.has('KeyD') || this._keys.has('ArrowRight')) moveRight += 1;
    if (this._keys.has('KeyA') || this._keys.has('ArrowLeft')) moveRight -= 1;

    const hasInput = Math.abs(moveForward) > 0.01 || Math.abs(moveRight) > 0.01;
    const canSprint = this._speedMultiplier >= 0.95;
    const wantsRun =
      canSprint &&
      (this._keys.has('ShiftLeft') || this._keys.has('ShiftRight') || mobileInput.run) &&
      hasInput &&
      moveForward >= 0;
    const targetSpeed = (wantsRun ? RUN_SPEED : WALK_SPEED) * this._speedMultiplier;

    let desiredVx = 0;
    let desiredVz = 0;

    if (hasInput) {
      const len = Math.hypot(moveForward, moveRight);
      const nf = moveForward / len;
      const nr = moveRight / len;

      const sinY = Math.sin(this.rotation.y);
      const cosY = Math.cos(this.rotation.y);

      // Forward is (-sinY, -cosY), Right is (cosY, -sinY)
      desiredVx = (-sinY * nf + cosY * nr) * targetSpeed;
      desiredVz = (-cosY * nf - sinY * nr) * targetSpeed;
    }

    // Natural acceleration & deceleration
    const damping = hasInput ? 10.5 : 13.0;
    const blend = 1 - Math.exp(-damping * dt);
    this._velocity.x += (desiredVx - this._velocity.x) * blend;
    this._velocity.z += (desiredVz - this._velocity.z) * blend;

    const horizontalSpeed = Math.hypot(this._velocity.x, this._velocity.z);
    if (horizontalSpeed < 0.02 && !hasInput) {
      this._velocity.x = 0;
      this._velocity.z = 0;
    }

    // Apply movement
    this.position.x += this._velocity.x * dt;
    this.position.z += this._velocity.z * dt;

    // Resolve circle-vs-circle collisions with nearby tree trunks (2 passes to prevent wedging)
    this._resolveTreeCollisions();

    // Update exposed movement state
    this.movementSpeed = Math.hypot(this._velocity.x, this._velocity.z);
    this.isMoving = this.movementSpeed > 0.15;
    this.isRunning = this.isMoving && wantsRun && this.movementSpeed > WALK_SPEED * 1.15;

    // Head-bobbing & snow footstep timing
    if (this.isMoving) {
      const bobFreq = this.isRunning ? 11.2 : 6.8;
      const bobAmpY = this.isRunning ? 0.075 : 0.038;
      const bobAmpX = this.isRunning ? 0.032 : 0.016;
      const speedRatio = Math.min(1, this.movementSpeed / WALK_SPEED);

      this._bobTimer += dt * bobFreq;
      const sinVal = Math.sin(this._bobTimer);

      // Trigger subtle snow step sound at the trough of each stride
      if (this._prevBobSin >= -0.75 && sinVal < -0.75) {
        this._onStep?.(this.isRunning);
      }
      this._prevBobSin = sinVal;

      const targetY = sinVal * bobAmpY * speedRatio;
      const targetX = Math.cos(this._bobTimer * 0.5) * bobAmpX * speedRatio;
      this._bobOffsetY += (targetY - this._bobOffsetY) * Math.min(1, dt * 14);
      this._bobOffsetX += (targetX - this._bobOffsetX) * Math.min(1, dt * 14);
    } else {
      const settle = Math.min(1, dt * 10);
      this._bobOffsetY += (0 - this._bobOffsetY) * settle;
      this._bobOffsetX += (0 - this._bobOffsetX) * settle;
      this._prevBobSin = 0;
    }

    this._syncCamera();
  }

  _resolveTreeCollisions() {
    if (!this._forest) return;
    const colliders = this._forest.getNearbyColliders(this.position.x, this.position.z, 2.2);
    if (colliders.length === 0) return;

    for (let pass = 0; pass < 2; pass++) {
      for (const tree of colliders) {
        const dx = this.position.x - tree.x;
        const dz = this.position.z - tree.z;
        const minDist = PLAYER_RADIUS + tree.radius;
        const distSq = dx * dx + dz * dz;

        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          if (dist > 0.0001) {
            const overlap = minDist - dist;
            const nx = dx / dist;
            const nz = dz / dist;
            this.position.x += nx * overlap;
            this.position.z += nz * overlap;
          } else {
            this.position.x += minDist;
          }
        }
      }
    }
  }

  _syncCamera() {
    const cosY = Math.cos(this.rotation.y);
    const sinY = Math.sin(this.rotation.y);

    // Subtle involuntary cold shiver micro-tremor when freezing
    let shX = 0;
    let shY = 0;
    if (this._shiverIntensity > 0.01 && this._enabled) {
      const now = performance.now() * 0.045;
      shX = Math.sin(now * 1.7) * 0.0045 * this._shiverIntensity;
      shY = Math.cos(now * 2.3) * 0.0038 * this._shiverIntensity;
    }

    this._camera.position.set(
      this.position.x + cosY * this._bobOffsetX,
      EYE_HEIGHT + this._bobOffsetY,
      this.position.z - sinY * this._bobOffsetX,
    );
    this._camera.rotation.set(this.rotation.x + shY, this.rotation.y + shX, 0, 'YXZ');
  }

  dispose() {
    this.releaseLock();
    window.removeEventListener('keydown', this._boundKeyDown);
    window.removeEventListener('keyup', this._boundKeyUp);
    window.removeEventListener('mousemove', this._boundMouseMove);
    window.removeEventListener('blur', this._boundBlur);
    document.removeEventListener('pointerlockchange', this._boundPointerLockChange);
    document.removeEventListener('pointerlockerror', this._boundPointerLockError);
    this._domElement?.removeEventListener('click', this._boundCanvasClick);
  }
}
