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
  1: "Don't look away... it moves closer when you aren't watching.",
  2: 'It appears when you move... freeze when you see it.',
  3: 'Keep your light on... it hunts in the dark. Hold [R] to crank.',
};

// Distance-based encounter windows along normalized cabinDistance (1.0 = start -> 0.0 = cabin)
// Evenly spaced across the 3 stalking stages before the Final Chase (The Hollow Winter):
const STAGE_WINDOWS = {
  1: { triggerAt: 0.90, clearProgress: 0.18 },
  2: { triggerAt: 0.62, clearProgress: 0.18 },
  3: { triggerAt: 0.34, clearProgress: 0.18 },
};
const MAX_STALK_STAGE = 3;
const CAPTURE_DISTANCE = 2.15;

export class StalkerAI {
  constructor(psxRenderer, horrorAudio, forestWorld, options = {}) {
    this._psx = psxRenderer;
    this._scene = psxRenderer.scene;
    this._audio = horrorAudio;
    this._forest = forestWorld;
    this._onCaptured = options.onCaptured || null;

    this.root = new THREE.Group();
    this.root.visible = false;
    this._scene.add(this.root);

    this._model = null;
    this._headPart = null;
    this._headPivot = null;
    this._armLeftPivot = null;
    this._armRightPivot = null;
    this._loaded = false;
    this._enabled = true;

    // Distance-driven encounter state machine: 'WAITING' | 'PRELUDE' | 'ACTIVE' | 'RETREATING' | 'FINAL_CHASE' | 'CAPTURED'
    this.mode = 'WAITING';
    this.stage = 1;
    this._timer = 0;
    this._cueTimer = 2.0;
    this._shownHints = new Set();
    this._completedStages = new Set();
    this._pendingStage = 1;
    this._encounterStartCabinDist = 1.0;

    // Tree-Peek Lean pose state (0 = standing/stalking, 1 = full tree-peek holding trunk)
    this._peekBlend = 0;
    this._wasPeeking = false;
    this._hunchAngle = 0;
    this._peekSide = 1;

    // Animation-synced monster footstep, proximity breathing, sighting sub-drop & heartbeat timers
    this._stepTimer = 0.4;
    this._breathTimer = 2.0;
    this._heartbeatTimer = 0.5;
    this._sightingTriggered = false;
    this._sightingCooldown = 0;

    // Stage 1 (Teleport when unseen) & Stage 2 (Movement-triggered random ambush) state
    this._unseenTimer = 0;
    this._teleportCooldown = 0;
    this._ambushVisible = false;
    this._ambushCooldown = 2.2;
    this._stillSafeTimer = 0;
    this._darkEmerged = false;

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
          if (child.name === 'Head_Pivot') this._headPivot = child;
          if (child.name === 'Arm_Left_Pivot') this._armLeftPivot = child;
          if (child.name === 'Arm_Right_Pivot') this._armRightPivot = child;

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
  reset() {
    this.mode = 'WAITING';
    this.stage = 1;
    this._timer = 0;
    this._completedStages.clear();
    this._pendingStage = 1;
    this._encounterStartCabinDist = 1.0;
    this._peekBlend = 0;
    this._wasPeeking = false;
    this._hunchAngle = 0;
    this._sightingTriggered = false;
    this._sightingCooldown = 0;
    this._heartbeatTimer = 0.5;
    this._unseenTimer = 0;
    this._teleportCooldown = 0;
    this._ambushVisible = false;
    this._ambushCooldown = 2.2;
    this._stillSafeTimer = 0;
    this._darkEmerged = false;
    if (this._model) {
      this._model.scale.setScalar(0.86);
      this._model.rotation.set(0, 0, 0);
      this._model.position.set(0, 0, 0);
    }
    this._headPivot?.rotation.set(0, 0, 0);
    this._armLeftPivot?.rotation.set(0, 0, 0);
    this._armRightPivot?.rotation.set(0, 0, 0);
    this.root.visible = false;
  }

  /** Activate Stage 5 relentless pursuit during Final Chase (The Hollow Winter) */
  startFinalChase(playerPos, forwardDir) {
    this.stage = 5;
    this.mode = 'FINAL_CHASE';
    this.root.position.set(
      playerPos.x - forwardDir.x * 16.0,
      0,
      playerPos.z - forwardDir.z * 16.0,
    );
    this.root.visible = true;
    this._sightingTriggered = false;
    this._cueTimer = 2.5;
  }

  /** True Ending: places the Stalker in the morning light & shrinks it into a small figure */
  setTrueEndingShrink(playerPos, forwardDir, progress01) {
    this.mode = 'ENDING';
    this.root.visible = true;
    this._sightingTriggered = false;
    this.root.position.set(
      playerPos.x + forwardDir.x * 7.5,
      0,
      playerPos.z + forwardDir.z * 7.5,
    );
    this.root.rotation.y = Math.atan2(
      playerPos.x - this.root.position.x,
      playerPos.z - this.root.position.z,
    );
    if (this._model) {
      const sc = 0.86 - progress01 * 0.54; // Shrinks down to ~0.32 (small child-like figure)
      this._model.scale.setScalar(sc);
      this._model.rotation.set(0, 0, 0);
      this._model.position.set(0, 0, 0);
    }
  }

  /** Spawns the Stalker at an unsettling distance in the fog around the player */
  _spawnForEncounter(playerPos, forwardDir, stage) {
    this.stage = Math.min(MAX_STALK_STAGE, Math.max(1, stage));
    this._unseenTimer = 0;
    this._teleportCooldown = 1.6;
    this._ambushVisible = false;
    this._ambushCooldown = 1.8 + Math.random() * 1.8;
    this._stillSafeTimer = 0;
    this._darkEmerged = false;

    const baseAngle = Math.atan2(forwardDir.x, forwardDir.z);
    const spread =
      this.stage === 1
        ? (Math.random() - 0.5) * 0.85
        : (Math.random() < 0.5 ? -1 : 1) * (0.85 + Math.random() * 1.3);
    const angle = baseAngle + spread;
    const dist = this.stage === 1 ? 18.0 : 16.5;

    this.root.position.set(
      playerPos.x + Math.sin(angle) * dist,
      0,
      playerPos.z + Math.cos(angle) * dist,
    );
    // Stage 2 starts hidden in the fog and ambushes at random times when the player moves
    this.root.visible = this.stage !== 2;
    this._sightingTriggered = false;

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
    this._audio?.playStageCue(this.stage, this.root.position, playerPos);
    this._cueTimer = 4.2;

    eventBus.emit('stalker:encounterStarted', { stage: this.stage });
  }

  /**
   * Teleports the Stalker to a random angle around the player at targetDist
   * (snapping behind a nearby pine trunk when available for Tree-Peek dread).
   */
  _teleportNearPlayer(playerPos, forwardDir, targetDist, preferFrontArc = false) {
    const baseAngle = Math.atan2(forwardDir.x, forwardDir.z);
    const offset = preferFrontArc
      ? (Math.random() - 0.5) * 1.5
      : (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 2.1);
    const angle = baseAngle + offset;
    const safeDist = Math.max(4.6, targetDist);

    let tx = playerPos.x + Math.sin(angle) * safeDist;
    let tz = playerPos.z + Math.cos(angle) * safeDist;

    // Snap behind a nearby pine trunk if one exists near the target spot (great Tree-Peek scares!)
    if (this._forest) {
      const trees = this._forest.getNearbyColliders(tx, tz, 3.2);
      if (trees.length > 0) {
        const tree = trees[0];
        const dx = tree.x - playerPos.x;
        const dz = tree.z - playerPos.z;
        const d = Math.hypot(dx, dz) || 1;
        if (d >= 4.4) {
          tx = tree.x + (dx / d) * 0.65;
          tz = tree.z + (dz / d) * 0.65;
        }
      }
    }

    this.root.position.set(tx, 0, tz);
    this.root.rotation.y = Math.atan2(playerPos.x - tx, playerPos.z - tz);
    this.root.visible = true;
    if (safeDist < 12.0) {
      this._sightingTriggered = false;
    }
    this._audio?.playBarkScrape(this.root.position, playerPos);
  }

  update(dt, playerState, forwardDir, survivalState, elapsedSec) {
    if (!this._enabled || !this._loaded || !playerState || !survivalState) return;

    const playerPos = playerState.position;
    if (this._sightingCooldown > 0) this._sightingCooldown -= dt;

    const cabinDist = survivalState.cabinDistance ?? 1.0;

    // Distance-driven encounter trigger: spawn Stages 1–3 evenly as Nico closes in on the cabin
    if (this.mode === 'WAITING') {
      for (let s = 1; s <= MAX_STALK_STAGE; s++) {
        if (!this._completedStages.has(s) && cabinDist <= STAGE_WINDOWS[s].triggerAt) {
          this._pendingStage = s;
          this.mode = 'PRELUDE';
          this._timer = 3.2; // Sudden total silence right before arrival
          this._audio?.triggerTotalSilence(3.4);
          break;
        }
      }
      return;
    }

    if (this.mode === 'PRELUDE') {
      this._timer -= dt;
      if (this._timer <= 0) {
        this.mode = 'ACTIVE';
        this._encounterStartCabinDist = cabinDist;
        this._spawnForEncounter(playerPos, forwardDir, this._pendingStage);
      }
      return;
    }

    if (this.mode === 'RETREATING') {
      const awayX = this.root.position.x - playerPos.x;
      const awayZ = this.root.position.z - playerPos.z;
      const dist = Math.hypot(awayX, awayZ) || 1;
      if (dist <= 1.75) {
        this.mode = 'CAPTURED';
        eventBus.emit('stalker:captured', { stage: this.stage });
        this._onCaptured?.(this.stage);
        return;
      }
      this.root.position.x += (awayX / dist) * 5.2 * dt;
      this.root.position.z += (awayZ / dist) * 5.2 * dt;
      // Smoothly unwind any tree-peek lean/arm pose while retreating into the fog
      if (this._model && this._peekBlend > 0.001) {
        this._peekBlend = Math.max(0, this._peekBlend - dt * 3.5);
        const p = this._peekBlend;
        const s = this._peekSide;
        this._model.rotation.set(this._hunchAngle * p, -0.32 * s * p, -0.22 * s * p);
        this._headPivot?.rotation.set(0.04 * p, 0.28 * s * p, -0.16 * s * p);
        this._armLeftPivot?.rotation.set(0, 0, 0);
        this._armRightPivot?.rotation.set(0, 0, 0);
      }
      this._timer -= dt;
      if (this._timer <= 0 || dist > 30) {
        this.root.visible = false;
        this.mode = 'WAITING';
        this._audio?.setChaseIntensity(0);
      }
      return;
    }

    if (this.mode === 'FINAL_CHASE') {
      const toPlayerX = playerPos.x - this.root.position.x;
      const toPlayerZ = playerPos.z - this.root.position.z;
      const dist = Math.hypot(toPlayerX, toPlayerZ) || 0.001;
      const dirX = toPlayerX / dist;
      const dirZ = toPlayerZ / dist;

      // Relentless pursuit: fast enough to terrify, fair enough for sprinting Nico to outpace
      const chaseSpeed = dist > 15 ? 5.6 : 4.35;
      this.root.position.x += dirX * chaseSpeed * dt;
      this.root.position.z += dirZ * chaseSpeed * dt;
      this.root.rotation.y = Math.atan2(toPlayerX, toPlayerZ);

      // Dynamic chase mixing + stride-synced heavy snow footsteps & raspy chase breathing
      const closeness = Math.max(0, Math.min(1, 1 - (dist - 3) / 18));
      this._audio?.setChaseIntensity(0.45 + closeness * 0.55);

      this._stepTimer -= dt * (chaseSpeed / 4.2);
      if (this._stepTimer <= 0) {
        this._stepTimer = 0.38 + Math.random() * 0.08;
        this._audio?.playMonsterFootstep(this.root.position, playerPos, true);
      }

      this._breathTimer -= dt;
      if (this._breathTimer <= 0 && dist < 18) {
        this._breathTimer = Math.max(1.15, 2.5 - closeness * 1.1);
        this._audio?.playProximityBreath(this.root.position, playerPos, 0.5 + closeness * 0.5);
      }

      // Pounding, escalating proximity heartbeat during Stage 5 Final Chase
      this._heartbeatTimer -= dt;
      if (this._heartbeatTimer <= 0) {
        this._heartbeatTimer = Math.max(0.32, 0.70 - closeness * 0.36);
        this._audio?.playHeartbeat(Math.min(1.0, 0.62 + closeness * 0.38));
      }

      // Pose 2: Hunched predatory chase lean + uneven stride
      if (this._model) {
        this._hunchAngle += (0.26 - this._hunchAngle) * Math.min(1, dt * 6);
        this._peekBlend += (0 - this._peekBlend) * Math.min(1, dt * 6);
        this._model.rotation.set(this._hunchAngle, 0, Math.sin(elapsedSec * 7.5) * 0.09);
        this._model.position.y = Math.abs(Math.sin(elapsedSec * 7.5)) * 0.11;
        this._headPivot?.rotation.set(-0.10, 0, Math.sin(elapsedSec * 7.5) * 0.06);
        // Arms reach forward hungrily while chasing
        this._armLeftPivot?.rotation.set(-0.68 + Math.sin(elapsedSec * 7.5) * 0.18, -0.10, 0.08);
        this._armRightPivot?.rotation.set(-0.68 - Math.sin(elapsedSec * 7.5) * 0.18, 0.10, -0.08);
      }

      if (dist <= CAPTURE_DISTANCE) {
        this.mode = 'CAPTURED';
        eventBus.emit('stalker:captured', { stage: 5 });
        this._onCaptured?.(5);
      }
      return;
    }

    if (this.mode !== 'ACTIVE') return;

    // --- ACTIVE DISTANCE-DRIVEN ENCOUNTER ---
    // The Stalker retreats once Nico pushes closer to the cabin by the stage's required distance!
    const win = STAGE_WINDOWS[this.stage] || STAGE_WINDOWS[MAX_STALK_STAGE];
    const progressMade = this._encounterStartCabinDist - cabinDist;
    if (progressMade >= win.clearProgress) {
      this._completedStages.add(this.stage);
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

    // First-sighting thrill: fire eerie riser + deep sub-drop the moment player spots the Stalker!
    const visiblyLit = this.root.visible && (survivalState.flashlightOn || dist < 9.0);
    if (isInPlayerView && visiblyLit && !this._sightingTriggered && this._sightingCooldown <= 0) {
      this._sightingTriggered = true;
      this._sightingCooldown = 14.0;
      this._audio?.playSightingSubDrop();
    }

    // Compute movement & teleport/ambush behavior based on reworked 3 Stages
    let moveSpeed = 0;
    let circleSpeed = 0;
    if (this._teleportCooldown > 0) this._teleportCooldown -= dt;

    if (this.stage === 1) {
      // Stage 1 — The Shape (Unseen Teleporting Stalker):
      // Freezes solid when watched. Turning away risks it teleporting closer to random spots around you!
      if (!isInPlayerView) {
        this._unseenTimer += dt;
        if (this._unseenTimer >= 1.25 && this._teleportCooldown <= 0 && dist > 5.4) {
          this._unseenTimer = 0;
          this._teleportCooldown = 2.6 + Math.random() * 1.8;
          const nextDist = Math.max(4.8, dist - (4.2 + Math.random() * 2.8));
          this._teleportNearPlayer(playerPos, forwardDir, nextDist, false);
        } else if (dist <= 5.4 && this._unseenTimer >= 0.75) {
          // Staying turned away while it's right behind you is deadly
          moveSpeed = 3.85;
        } else {
          moveSpeed = 1.65;
        }
      } else {
        this._unseenTimer = 0;
        moveSpeed = 0;
      }
    } else if (this.stage === 2) {
      // Stage 2 — The Listener (Movement-Triggered Random Appearances):
      // Lurks hidden in the fog and suddenly appears at random times while the player moves!
      const makingNoise = playerState.isMoving || survivalState.isCranking;
      if (!this._ambushVisible) {
        this.root.visible = false;
        if (makingNoise) {
          const rate = playerState.isRunning ? 2.4 : survivalState.isCranking ? 1.55 : 1.0;
          this._ambushCooldown -= dt * rate;
          if (this._ambushCooldown <= 0) {
            this._ambushVisible = true;
            this._stillSafeTimer = 0;
            const spawnDist = playerState.isRunning ? 7.5 + Math.random() * 2.5 : 9.5 + Math.random() * 3.5;
            this._teleportNearPlayer(playerPos, forwardDir, spawnDist, true);
            this._audio?.playProximityBreath(this.root.position, playerPos, 0.85);
          }
        }
        return; // Hidden — skip movement, footsteps & capture until it ambushes!
      }

      // Currently visible after ambushing: moving lets it rush you; freezing makes it fade back into fog!
      if (playerState.isRunning) {
        moveSpeed = 4.9;
        this._stillSafeTimer = 0;
      } else if (makingNoise) {
        moveSpeed = 3.1;
        this._stillSafeTimer = 0;
      } else {
        moveSpeed = 0;
        this._stillSafeTimer += dt;
        if (this._stillSafeTimer >= 2.4) {
          // Player froze long enough — fades back into the dark forest
          this._ambushVisible = false;
          this.root.visible = false;
          this._ambushCooldown = 3.2 + Math.random() * 3.4;
          this._audio?.setChaseIntensity(0);
          return;
        }
      }
    } else {
      // Stage 3 — The Dark Hunter (Chases You When Your Light Is OFF!):
      // Turning off [F] OR rubbing hands [H] plunges you into darkness and unleashes the Stalker!
      if (!survivalState.flashlightOn) {
        // Light is OFF -> emerge from the darkness and chase aggressively!
        if (!this._darkEmerged && dist > 15.0) {
          this._darkEmerged = true;
          this._teleportNearPlayer(playerPos, forwardDir, 10.5 + Math.random() * 3.0, true);
          this._audio?.playProximityBreath(this.root.position, playerPos, 0.9);
        }
        moveSpeed = 4.55;
      } else {
        this._darkEmerged = false;
        // Flashlight is ON -> bright beam holds it at bay; very dim battery lets it creep closer
        const bright = (survivalState.battery ?? 1.0) > 0.35;
        if (bright && isInPlayerView) {
          moveSpeed = dist < 13 ? -1.1 : 0.0;
          circleSpeed = 1.25;
        } else if (bright) {
          moveSpeed = 0.65;
          circleSpeed = 1.4;
        } else {
          // Dim battery (<35%) -> creeps steadily closer until you crank [R]!
          moveSpeed = 2.25;
        }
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

    // Pose 1 (Reference-Matched Tree-Peek Holding Trunk) vs Pose 2 (Hunched Stalk):
    // When near a pine trunk and stalking slowly/watching, tuck behind the trunk so only
    // the head, antler, scarf & outer shoulder peek out while the outer arm wraps across the bark!
    if (this._model) {
      const movingFast = Math.abs(moveSpeed) > 1.8;
      let wantPeek = false;
      let targetHunch = movingFast ? 0.22 : 0.08;

      if (!movingFast && this._forest) {
        const nearbyTrees = this._forest.getNearbyColliders(
          this.root.position.x,
          this.root.position.z,
          2.2,
        );
        if (nearbyTrees.length > 0) {
          const tree = nearbyTrees[0];
          const sideDot = (this.root.position.x - tree.x) * perpX + (this.root.position.z - tree.z) * perpZ;
          this._peekSide = sideDot >= 0 ? 1 : -1;
          wantPeek = true;
          targetHunch = 0.06;

          // Gently tuck behind the pine trunk relative to the player so body & inner arm hide behind bark
          const behindX = tree.x - dirToPlayerX * 0.62 + perpX * (this._peekSide * 0.08);
          const behindZ = tree.z - dirToPlayerZ * 0.62 + perpZ * (this._peekSide * 0.08);
          const tuckRate = Math.min(1, dt * 2.5);
          this.root.position.x += (behindX - this.root.position.x) * tuckRate;
          this.root.position.z += (behindZ - this.root.position.z) * tuckRate;
        }
      }

      const blend = Math.min(1, dt * 5.0);
      this._peekBlend += ((wantPeek ? 1 : 0) - this._peekBlend) * blend;
      this._hunchAngle += (targetHunch - this._hunchAngle) * blend;

      // Subtle antler-on-bark scrape the moment the Stalker tucks behind a pine trunk
      if (wantPeek && !this._wasPeeking && dist < 22) {
        this._audio?.playBarkScrape(this.root.position, playerPos);
      }
      this._wasPeeking = wantPeek;

      // Sync heavy snow footsteps with actual Stalker movement speed
      const actualSpeed = Math.hypot(moveSpeed, circleSpeed);
      if (actualSpeed > 0.65) {
        this._stepTimer -= dt * (actualSpeed / 2.6);
        if (this._stepTimer <= 0) {
          this._stepTimer = 0.62 + Math.random() * 0.14;
          this._audio?.playMonsterFootstep(this.root.position, playerPos, actualSpeed > 3.2);
        }
      }

      // Proximity-scaled breathing, pounding heartbeat & subtle chase ducking when creature gets close
      if (dist < 16) {
        const prox = Math.max(0, Math.min(1, 1 - (dist - 2.5) / 13.5));
        this._audio?.setChaseIntensity(prox * 0.65);

        this._heartbeatTimer -= dt;
        if (this._heartbeatTimer <= 0) {
          // Heartbeat accelerates from ~68 BPM (0.88s) to ~145 BPM (0.41s) as monster closes in
          this._heartbeatTimer = Math.max(0.41, 0.88 - prox * 0.47);
          this._audio?.playHeartbeat(0.22 + prox * 0.78);
        }

        if (dist < 14) {
          this._breathTimer -= dt;
          if (this._breathTimer <= 0) {
            this._breathTimer = Math.max(1.5, 3.4 - prox * 1.6);
            this._audio?.playProximityBreath(this.root.position, playerPos, 0.35 + prox * 0.65);
          }
        }
      } else {
        this._audio?.setChaseIntensity(0);
      }

      const p = this._peekBlend;
      const s = this._peekSide; // +1 = peeking right, -1 = peeking left
      const idleSway = movingFast ? Math.sin(elapsedSec * 6.5) * 0.07 : Math.sin(elapsedSec * 1.4) * 0.02;

      // Torso turns subtly toward the tree & leans head/outer shoulder past the bark
      this._model.rotation.set(
        this._hunchAngle,
        -0.32 * s * p,
        -0.22 * s * p + idleSway * (1 - p * 0.7),
      );
      this._model.position.y = movingFast ? Math.abs(Math.sin(elapsedSec * 6.5)) * 0.08 : 0;

      // Head turns back toward player & cocks sideways staring out from the bark edge
      if (this._headPivot) {
        this._headPivot.rotation.set(
          0.04 * p,
          0.28 * s * p,
          -0.16 * s * p,
        );
      }

      // Outer arm wraps across the front bark (back of hand facing player, fingers pressed into bark);
      // inner arm stays tucked completely behind the tree trunk!
      const outerArm = s > 0 ? this._armRightPivot : this._armLeftPivot;
      const innerArm = s > 0 ? this._armLeftPivot : this._armRightPivot;
      const walkSwing = movingFast ? Math.sin(elapsedSec * 6.5) * 0.22 : 0;

      if (outerArm) {
        outerArm.rotation.set(
          -1.00 * p + walkSwing * (1 - p),
          -0.26 * s * p,
          1.40 * s * p,
        );
      }
      if (innerArm) {
        innerArm.rotation.set(
          0.12 * p - walkSwing * (1 - p),
          0,
          0.15 * s * p,
        );
      }
    }

    // Periodic spatial 3D stage sound cue
    this._cueTimer -= dt;
    if (this._cueTimer <= 0) {
      this._mimicLurePos.set(this.root.position.x, 1.8, this.root.position.z);
      this._audio?.playStageCue(this.stage, this._mimicLurePos, playerPos);
      this._cueTimer = Math.max(3.2, 6.2 - this.stage * 0.6) + Math.random() * 2.4;
    }

    // Capture check!
    const newDist = Math.hypot(
      playerPos.x - this.root.position.x,
      playerPos.z - this.root.position.z,
    );
    if (newDist <= CAPTURE_DISTANCE) {
      this.mode = 'CAPTURED';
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
