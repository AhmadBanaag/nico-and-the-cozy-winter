import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { eventBus } from '../core/EventBus.js';

/**
 * The Stalker — 5-Stage Horror Entity AI (Stages 1–4 implemented here;
 * Stage 5 Final Chase hooks in Phase 6).
 *
 * Loads the approved Blender model (/assets/models/stalker.glb), re-wraps
 * every mesh material with PsxRenderer.createPsxMaterial() (preserving
 * vertex-color AO gradients and nearest-neighbor PSX textures), and executes
 * the GDD encounter loop:
 *  - 60-second active encounters followed by random cooldown gaps.
 *  - First-time 8-bit white-text survival hint per stage.
 *  - Stage 1 (The Shape): Freezes when seen; creeps closer when unseen.
 *  - Stage 2 (The Listener): Hunts sound (running / brisk movement).
 *  - Stage 3 (The Seeker): Drawn to active flashlight beam.
 *  - Stage 4 (The Mimic): Lures via Wren's voice; survive by walking away.
 */

const STAGE_HINTS = {
  1: 'Something is moving in the pines. Keep looking at it and back away.',
  2: "It can't see. Walk slowly, or stand still.",
  3: "It's drawn to light. Turn off the flashlight [F].",
  4: "That isn't her voice. Don't answer. Walk away.",
};

const ENCOUNTER_DURATION = 60.0;
const CAPTURE_DISTANCE = 1.85;

export class StalkerAI {
  constructor(psxRenderer, horrorAudio, options = {}) {
    this._psx = psxRenderer;
    this._scene = psxRenderer.scene;
    this._audio = horrorAudio;
    this._onCaptured = options.onCaptured || null;

    this.root = new THREE.Group();
    this.root.visible = false;
    this._scene.add(this.root);

    this._model = null;
    this._headPart = null;
    this._loaded = false;
    this._enabled = true;

    // Encounter state machine: 'COOLDOWN' | 'PRELUDE' | 'ACTIVE' | 'RETREATING' | 'CAPTURED'
    this.mode = 'COOLDOWN';
    this.stage = 1;
    this._timer = 20.0; // Initial grace period before first encounter
    this._cueTimer = 2.0;
    this._shownHints = new Set();

    // Mimic Stage 4 lure position
    this._mimicLurePos = new THREE.Vector3();

    this._loadModel();
  }

  _loadModel() {
    const loader = new GLTFLoader();
    loader.load(
      '/assets/models/stalker.glb',
      (gltf) => {
        const model = gltf.scene;
        // Scale slightly so the towering antler silhouette feels genuinely imposing (~2.95m)
        model.scale.setScalar(0.86);

        model.traverse((child) => {
          if (!child.isMesh) return;

          if (child.name === 'Monster_Head') {
            this._headPart = child;
          }

          const origMat = child.material;
          const hasVertexColors = Boolean(child.geometry?.attributes?.color);
          const map = origMat?.map || null;

          if (map) {
            map.minFilter = THREE.NearestFilter;
            map.magFilter = THREE.NearestFilter;
            map.generateMipmaps = false;
            map.needsUpdate = true;
          }

          // Re-wrap with PSX material for vertex jitter, matte shading & true-darkness response
          child.material = this._psx.createPsxMaterial({
            map,
            color: origMat?.color ? origMat.color.clone() : new THREE.Color(0xffffff),
            vertexColors: hasVertexColors,
            flatShading: true,
          });
        });

        this._model = model;
        this.root.add(model);
        this._loaded = true;
      },
      undefined,
      (err) => {
        console.error('[StalkerAI] Failed to load /assets/models/stalker.glb:', err);
      },
    );
  }

  setEnabled(enabled) {
    this._enabled = enabled;
  }

  /** Force-reset after capture or restart */
  reset(graceSeconds = 22.0) {
    this.mode = 'COOLDOWN';
    this._timer = graceSeconds;
    this.root.visible = false;
  }

  /** Spawns the Stalker at an unsettling distance in the fog around the player */
  _spawnForEncounter(playerPos, forwardDir, stage) {
    this.stage = Math.min(4, Math.max(1, stage));

    // Stage 1 spawns slightly ahead/off-angle so the player spots it in the flashlight;
    // later stages spawn at trickier flanking angles.
    const baseAngle = Math.atan2(forwardDir.x, forwardDir.z);
    const spread =
      this.stage === 1
        ? (Math.random() - 0.5) * 0.9
        : (Math.random() < 0.5 ? -1 : 1) * (0.85 + Math.random() * 1.4);
    const angle = baseAngle + spread;
    const dist = this.stage === 1 ? 19.0 : 17.5 - this.stage * 1.2;

    this.root.position.set(
      playerPos.x + Math.sin(angle) * dist,
      0,
      playerPos.z + Math.cos(angle) * dist,
    );
    this.root.visible = true;

    // Mimic voice origin slightly offset in the fog
    this._mimicLurePos.copy(this.root.position);
    this._mimicLurePos.y = 1.7;

    // Show clean 8-bit white-text survival hint the first time this stage occurs
    if (!this._shownHints.has(this.stage) && STAGE_HINTS[this.stage]) {
      this._shownHints.add(this.stage);
      eventBus.emit('hud3d:dialogue', {
        text: STAGE_HINTS[this.stage],
        durationMs: 5200,
      });
    }

    // Immediate opening directional sound cue
    this._audio?.playStageCue(this.stage, this.root.position);
    this._cueTimer = 4.2;

    eventBus.emit('stalker:encounterStarted', { stage: this.stage });
  }

  update(dt, playerState, forwardDir, survivalState, elapsedSec) {
    if (!this._enabled || !this._loaded || !playerState || !survivalState) return;

    const playerPos = playerState.position;

    // Reserve Stage 5 for Phase 6 Final Chase
    const targetStage = Math.min(4, survivalState.stage || 1);

    if (this.mode === 'COOLDOWN') {
      this._timer -= dt;
      if (this._timer <= 0) {
        this.mode = 'PRELUDE';
        this._timer = 3.2; // Sudden total silence right before arrival
        this._audio?.triggerTotalSilence(3.4);
      }
      return;
    }

    if (this.mode === 'PRELUDE') {
      this._timer -= dt;
      if (this._timer <= 0) {
        this.mode = 'ACTIVE';
        this._timer = ENCOUNTER_DURATION;
        this._spawnForEncounter(playerPos, forwardDir, targetStage);
      }
      return;
    }

    if (this.mode === 'RETREATING') {
      const awayX = this.root.position.x - playerPos.x;
      const awayZ = this.root.position.z - playerPos.z;
      const dist = Math.hypot(awayX, awayZ) || 1;
      this.root.position.x += (awayX / dist) * 5.2 * dt;
      this.root.position.z += (awayZ / dist) * 5.2 * dt;
      this._timer -= dt;
      if (this._timer <= 0 || dist > 30) {
        this.root.visible = false;
        this.mode = 'COOLDOWN';
        // GDD: 1 to 3 minutes gap, shorter in later stages (tuned tightly for engaging pacing)
        const baseGap = Math.max(38, 82 - this.stage * 12);
        this._timer = baseGap + Math.random() * 35;
      }
      return;
    }

    if (this.mode !== 'ACTIVE') return;

    // --- ACTIVE 60-SECOND ENCOUNTER ---
    this._timer -= dt;
    if (this._timer <= 0) {
      this.mode = 'RETREATING';
      this._timer = 4.0;
      eventBus.emit('stalker:retreated', { stage: this.stage });
      return;
    }

    const toPlayerX = playerPos.x - this.root.position.x;
    const toPlayerZ = playerPos.z - this.root.position.z;
    const dist = Math.hypot(toPlayerX, toPlayerZ) || 0.001;
    const dirToPlayerX = toPlayerX / dist;
    const dirToPlayerZ = toPlayerZ / dist;

    // Face Nico (Blender -Y front exported to glTF +Z / -Z; orient cleanly toward player)
    const lookYaw = Math.atan2(toPlayerX, toPlayerZ);
    this.root.rotation.y = lookYaw;

    // Check if the player is looking directly at the Stalker
    const dirToStalkerX = -dirToPlayerX;
    const dirToStalkerZ = -dirToPlayerZ;
    const viewDot = forwardDir.x * dirToStalkerX + forwardDir.z * dirToStalkerZ;
    const isInPlayerView = viewDot > 0.56 && dist < 27.0;

    // Compute movement speed based on current GDD Stage + mixed rules
    let moveSpeed = 0;
    let circleSpeed = 0;

    if (this.stage === 1) {
      // Stage 1 — The Shape: Creeps closer when unseen; freezes when watched
      if (!isInPlayerView) {
        moveSpeed = 3.1;
      }
    } else if (this.stage === 2) {
      // Stage 2 — The Listener: Blind, hunts by sound
      if (playerState.isRunning) {
        moveSpeed = 4.7;
      } else if (playerState.movementSpeed > 1.8) {
        moveSpeed = 1.65;
      } else if (playerState.isMoving) {
        circleSpeed = 1.1; // Slowly stalks perimeter while player walks quietly
      } else {
        circleSpeed = 0.75; // Player is standing still — safe
      }
    } else if (this.stage === 3) {
      // Stage 3 — The Seeker: Drawn to flashlight beam (+ mixed rule: loud running)
      if (survivalState.flashlightOn) {
        moveSpeed = 3.85;
      } else if (playerState.isRunning) {
        moveSpeed = 2.4;
      } else {
        // Flashlight is OFF — loses track and drifts cautiously around
        moveSpeed = dist < 10 ? -0.6 : 0.0;
        circleSpeed = 1.3;
      }
    } else {
      // Stage 4 — The Mimic: Lures with Wren's voice; walking toward it closes the trap,
      // walking away keeps you safe (+ mixed rule: flashlight speeds it up slightly)
      const movingTowardStalker =
        playerState.isMoving && viewDot > 0.35;
      if (movingTowardStalker) {
        moveSpeed = 4.25;
      } else if (survivalState.flashlightOn && isInPlayerView) {
        moveSpeed = 2.5;
      } else if (playerState.isMoving && viewDot < -0.15) {
        // Walking away from the voice -> safely outpacing it
        moveSpeed = 0.65;
      } else {
        moveSpeed = 1.25;
      }
    }

    // Apply stalk movement + circling
    const perpX = -dirToPlayerZ;
    const perpZ = dirToPlayerX;
    this.root.position.x += (dirToPlayerX * moveSpeed + perpX * circleSpeed) * dt;
    this.root.position.z += (dirToPlayerZ * moveSpeed + perpZ * circleSpeed) * dt;

    // Keep within reasonable fog tether if player runs far away in Stage 1/2
    if (dist > 28.0) {
      this.root.position.x = playerPos.x - dirToPlayerX * 26.0;
      this.root.position.z = playerPos.z - dirToPlayerZ * 26.0;
    }

    // Subtle eerie procedural breathing sway & stalk bob
    if (this._model) {
      const movingNow = Math.abs(moveSpeed) > 0.3 || Math.abs(circleSpeed) > 0.3;
      this._model.position.y = movingNow ? Math.abs(Math.sin(elapsedSec * 5.2)) * 0.06 : 0;
      this._model.rotation.z = Math.sin(elapsedSec * 1.4) * 0.03;
    }

    // Periodic spatial 3D stage sound cue
    this._cueTimer -= dt;
    if (this._cueTimer <= 0) {
      this._mimicLurePos.set(this.root.position.x, 1.8, this.root.position.z);
      this._audio?.playStageCue(this.stage, this._mimicLurePos);
      this._cueTimer = Math.max(3.2, 6.2 - this.stage * 0.6) + Math.random() * 2.4;
    }

    // Capture check!
    const newDist = Math.hypot(
      playerPos.x - this.root.position.x,
      playerPos.z - this.root.position.z,
    );
    if (newDist <= CAPTURE_DISTANCE) {
      this.mode = 'CAPTURED';
      this._audio?.playCaptureShriek();
      eventBus.emit('stalker:captured', { stage: this.stage });
      this._onCaptured?.(this.stage);
    }
  }

  dispose() {
    this._scene.remove(this.root);
    this.root.traverse((child) => {
      if (child.isMesh) {
        child.geometry?.dispose();
        child.material?.dispose();
      }
    });
  }
}
