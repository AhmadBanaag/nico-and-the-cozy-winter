import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * 3D PSX-to-Realistic Jumpscare Transformation & Physical Attack Sequence.
 *
 * Strictly 3D (NO PNGs or flat overlays):
 *  - Preloads /assets/models/stalker_realistic.glb into PsxRenderer.realisticScene
 *    (native HD resolution, smooth shading, realistic PBR lighting) while the forest
 *    remains 100% low-res PSX underneath.
 *  - Drives the 5-beat physical attack animation:
 *      1. Approach (0.00–0.22s): Original PSX stalker.glb surges toward camera.
 *      2. Lunge (0.22–0.58s): Elongated arms extend forward; smooth PSX -> Realistic 3D handoff.
 *      3. Grab (0.58–0.94s): Realistic 3D arms & clawed hands physically wrap around camera.
 *      4. Close-Up (0.94–1.44s): Pulls player into realistic face; Jaw_Pivot hinges open!
 *      5. Final Attack (1.44–1.68s): Final snap + shriek -> hands off to blackout & 3 knocks.
 */

const TOTAL_DURATION = 1.68;

export class JumpscareSequence {
  constructor(psxRenderer, stalkerAI, horrorAudio) {
    this._psx = psxRenderer;
    this._stalker = stalkerAI;
    this._audio = horrorAudio;

    this.active = false;
    this._time = 0;
    this._onComplete = null;
    this._shriekPlayed = false;

    this._realRoot = new THREE.Group();
    this._realRoot.visible = false;
    this._psx.realisticScene.add(this._realRoot);

    this._headPivot = null;
    this._jawPivot = null;
    this._armLeft = null;
    this._armRight = null;
    this._loaded = false;

    this._loadRealisticModel();
  }

  _loadRealisticModel() {
    const loader = new GLTFLoader();
    loader.load(
      '/assets/models/stalker_realistic.glb',
      (gltf) => {
        const model = gltf.scene;
        model.scale.setScalar(0.86);

        model.traverse((child) => {
          if (child.name === 'Head_Pivot') this._headPivot = child;
          if (child.name === 'Jaw_Pivot') this._jawPivot = child;
          if (child.name === 'Arm_Left_Pivot') this._armLeft = child;
          if (child.name === 'Arm_Right_Pivot') this._armRight = child;

          if (child.isMesh && child.material) {
            // Ensure smooth linear high-res filtering & realistic lighting response
            if (child.material.map) {
              child.material.map.minFilter = THREE.LinearMipmapLinearFilter;
              child.material.map.magFilter = THREE.LinearFilter;
              child.material.map.needsUpdate = true;
            }
            if (child.geometry?.attributes?.color) {
              child.material.vertexColors = true;
            }
            child.material.needsUpdate = true;
          }
        });

        this._realRoot.add(model);
        this._loaded = true;
      },
      undefined,
      (err) => {
        console.error('[JumpscareSequence] Failed to load /assets/models/stalker_realistic.glb:', err);
      },
    );
  }

  start(playerPos, forwardDir, onComplete) {
    this.active = true;
    this._time = 0;
    this._onComplete = onComplete;
    this._shriekPlayed = false;

    this._startPlayerPos = playerPos.clone();
    this._startForward = forwardDir.clone().normalize();

    // Position the realistic camera in local jumpscare space looking straight down -Z
    const rCam = this._psx.realisticCamera;
    rCam.position.set(0, 1.62, 0);
    rCam.rotation.set(0, 0, 0, 'YXZ');

    // Place realistic monster facing camera along -Z (rotated to face +Z toward camera)
    this._realRoot.visible = true;
    this._realRoot.position.set(0, -0.42, -2.8);
    this._realRoot.rotation.set(0, 0, 0);

    // Reset articulated pivots
    this._headPivot?.rotation.set(0, 0, 0);
    this._jawPivot?.rotation.set(0, 0, 0);
    this._armLeft?.rotation.set(0, 0, 0);
    this._armRight?.rotation.set(0, 0, 0);

    // Beat 1 starts in pure PSX form (realistic overlay starts at 0)
    this._psx.setRealisticOverlayOpacity(0);
    if (this._stalker?.root) {
      this._stalker.root.visible = true;
    }
  }

  update(dt) {
    if (!this.active) return;
    this._time += dt;
    const t = this._time;

    const psxCam = this._psx.camera;
    const rCam = this._psx.realisticCamera;

    // ------------------------------------------------------------------
    // Beat 1 — Approach (0.00..0.22s): Pure PSX form surges forward
    // ------------------------------------------------------------------
    if (t < 0.22) {
      const p = t / 0.22;
      const dist = 3.1 - p * 0.95; // 3.1m -> 2.15m
      if (this._stalker?.root) {
        this._stalker.root.visible = true;
        this._stalker.root.position.set(
          this._startPlayerPos.x + this._startForward.x * dist,
          0,
          this._startPlayerPos.z + this._startForward.z * dist,
        );
        this._stalker.root.rotation.y = Math.atan2(
          this._startPlayerPos.x - this._stalker.root.position.x,
          this._startPlayerPos.z - this._stalker.root.position.z,
        );
      }
      this._psx.setRealisticOverlayOpacity(0);
      return;
    }

    // ------------------------------------------------------------------
    // Beat 2 — Lunge & PSX -> Realistic Transformation (0.22..0.58s)
    // ------------------------------------------------------------------
    if (t < 0.58) {
      const p = (t - 0.22) / 0.36;
      const ease = 1 - (1 - p) ** 3;
      const dist = 2.15 - ease * 0.95; // 2.15m -> 1.20m

      // Hide PSX model cleanly once realistic 3D model takes over (zero duplication!)
      if (this._stalker?.root) {
        this._stalker.root.visible = p < 0.45;
        this._stalker.root.position.set(
          this._startPlayerPos.x + this._startForward.x * dist,
          0,
          this._startPlayerPos.z + this._startForward.z * dist,
        );
      }

      this._psx.setRealisticOverlayOpacity(Math.min(1, p * 1.45));

      this._realRoot.position.set(0, -0.52 + ease * 0.08, -dist);
      this._realRoot.rotation.x = ease * 0.14;

      // Elongated arms rapidly pitch forward & extend toward the player!
      if (this._armLeft && this._armRight) {
        this._armLeft.rotation.set(ease * 1.35, ease * 0.22, -ease * 0.18);
        this._armRight.rotation.set(ease * 1.35, -ease * 0.22, ease * 0.18);
      }
      return;
    }

    // Ensure PSX model is hidden for Beats 3–5 (ONLY high-detail 3D model visible over PSX forest)
    if (this._stalker?.root) this._stalker.root.visible = false;
    this._psx.setRealisticOverlayOpacity(1.0);

    // ------------------------------------------------------------------
    // Beat 3 — Physical Grab (0.58..0.94s): Arms wrap around camera!
    // ------------------------------------------------------------------
    if (t < 0.94) {
      const p = (t - 0.58) / 0.36;
      const ease = 1 - (1 - p) ** 2;
      const dist = 1.20 - ease * 0.32; // 1.20m -> 0.88m

      this._realRoot.position.set(0, -0.44 - ease * 0.06, -dist);
      this._realRoot.rotation.x = 0.14 + ease * 0.08;

      // Arms sweep inward to physically grab both sides of the player's camera
      if (this._armLeft && this._armRight) {
        this._armLeft.rotation.set(1.35 + ease * 0.18, 0.22 - ease * 0.62, -0.18 + ease * 0.35);
        this._armRight.rotation.set(1.35 + ease * 0.18, -0.22 + ease * 0.62, 0.18 - ease * 0.35);
      }

      // Camera grab jolt
      const shake = (1 - p * 0.4) * 0.035;
      rCam.rotation.set(
        0.08 * ease + (Math.random() - 0.5) * shake,
        (Math.random() - 0.5) * shake,
        (Math.random() - 0.5) * shake * 1.5,
      );
      psxCam.rotation.z = rCam.rotation.z;
      return;
    }

    // ------------------------------------------------------------------
    // Beat 4 — Close-Up & Mouth Opens (0.94..1.44s)
    // ------------------------------------------------------------------
    if (t < 1.44) {
      const p = (t - 0.94) / 0.50;
      const ease = 1 - (1 - p) ** 2;

      if (!this._shriekPlayed) {
        this._shriekPlayed = true;
        this._audio?.playCaptureShriek();
      }

      // Pull camera straight into the realistic skull face!
      const dist = 0.88 - ease * 0.26; // 0.88m -> 0.62m
      this._realRoot.position.set(0, -0.50 - ease * 0.06, -dist);

      // Mouth hinges wide open revealing realistic needle-teeth & dark throat!
      if (this._jawPivot) {
        this._jawPivot.rotation.x = ease * 0.42;
      }
      if (this._headPivot) {
        this._headPivot.rotation.z = Math.sin(t * 28) * 0.05;
        this._headPivot.rotation.x = 0.10 + ease * 0.08;
      }

      // Violent horror tremor
      const shake = 0.05;
      rCam.rotation.set(
        0.12 + (Math.random() - 0.5) * shake,
        (Math.random() - 0.5) * shake,
        (Math.random() - 0.5) * shake * 1.8,
      );
      psxCam.rotation.z = rCam.rotation.z;
      return;
    }

    // ------------------------------------------------------------------
    // Beat 5 — Final Attack Snap (1.44..1.68s) -> Blackout & 3 Knocks
    // ------------------------------------------------------------------
    if (t < TOTAL_DURATION) {
      const p = (t - 1.44) / (TOTAL_DURATION - 1.44);
      this._realRoot.position.z = -0.62 + p * 0.24;
      if (this._jawPivot) this._jawPivot.rotation.x = 0.42 + p * 0.18;
      rCam.rotation.z = (Math.random() - 0.5) * 0.14;
      return;
    }

    // Complete -> clean up 3D jumpscare layer & trigger blackout + 3 unanswered knocks
    this.stop();
    const cb = this._onComplete;
    this._onComplete = null;
    cb?.();
  }

  stop() {
    this.active = false;
    this._realRoot.visible = false;
    this._psx.setRealisticOverlayOpacity(0);
    if (this._psx?.camera) {
      this._psx.camera.rotation.z = 0;
    }
  }

  dispose() {
    this.stop();
    this._psx.realisticScene.remove(this._realRoot);
    this._realRoot.traverse((child) => {
      if (child.isMesh) {
        child.geometry?.dispose();
        child.material?.dispose();
      }
    });
  }
}
