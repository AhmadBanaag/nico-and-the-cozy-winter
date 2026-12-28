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

const TOTAL_DURATION = 1.25;

export class JumpscareSequence {
  constructor(psxRenderer, stalkerAI, horrorAudio) {
    this._psx = psxRenderer;
    this._stalker = stalkerAI;
    this._audio = horrorAudio;

    this.active = false;
    this._time = 0;
    this._onComplete = null;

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

    this._startPlayerPos = playerPos.clone();
    this._startForward = forwardDir.clone().normalize();

    // Position the realistic camera in local jumpscare space looking straight down -Z
    const rCam = this._psx.realisticCamera;
    rCam.position.set(0, 1.62, 0);
    rCam.rotation.set(0, 0, 0, 'YXZ');

    // SUDDEN JUMPSCARE: Immediately snap realistic 3D monster in front of the player & fire audio at t=0 (ZERO delay!)
    if (this._stalker?.root) {
      this._stalker.root.visible = false;
    }
    this._realRoot.visible = true;
    this._realRoot.position.set(0, -0.52, -1.72);
    this._realRoot.rotation.set(0.14, 0, 0);

    // Arms already lunging forward toward the lens, jaw snapping open
    this._headPivot?.rotation.set(0.06, 0, 0);
    this._jawPivot?.rotation.set(0.35, 0, 0);
    this._armLeft?.rotation.set(-1.38, -0.18, -0.18);
    this._armRight?.rotation.set(-1.38, 0.18, 0.18);

    this._psx.setRealisticOverlayOpacity(1.0);
    this._audio?.playJumpscareAudio(TOTAL_DURATION);
  }

  update(dt) {
    if (!this.active) return;
    this._time += dt;
    const t = this._time;

    const psxCam = this._psx.camera;
    const rCam = this._psx.realisticCamera;

    // Ensure PSX model stays hidden while the realistic 3D monster dominates the foreground
    if (this._stalker?.root) this._stalker.root.visible = false;
    this._psx.setRealisticOverlayOpacity(1.0);

    // ------------------------------------------------------------------
    // Beat 1 — Instant Sudden Lunge & Grab Slam (0.00..0.16s)
    // ------------------------------------------------------------------
    if (t < 0.16) {
      const p = t / 0.16;
      const ease = 1 - (1 - p) ** 3;
      const dist = 1.72 - ease * 0.44; // Instant slam 1.72m -> 1.28m (zero clipping!)

      this._realRoot.position.set(0, -0.52 - ease * 0.04, -dist);
      this._realRoot.rotation.x = 0.14 + ease * 0.04;

      if (this._armLeft && this._armRight) {
        this._armLeft.rotation.set(-1.38 - ease * 0.10, -0.18 - ease * 0.08, -0.18 - ease * 0.08);
        this._armRight.rotation.set(-1.38 - ease * 0.10, 0.18 + ease * 0.08, 0.18 + ease * 0.08);
      }
      if (this._jawPivot) {
        this._jawPivot.rotation.x = 0.35 + ease * 0.24;
      }

      const shake = 0.065;
      rCam.rotation.set(
        0.04 + (Math.random() - 0.5) * shake,
        (Math.random() - 0.5) * shake,
        (Math.random() - 0.5) * shake * 1.8,
      );
      psxCam.rotation.z = rCam.rotation.z;
      return;
    }

    // ------------------------------------------------------------------
    // Beat 2 — Violent Close-Up Thrash & Wide-Open Jaw (0.16..1.05s)
    // ------------------------------------------------------------------
    if (t < 1.05) {
      const p = (t - 0.16) / 0.89;
      const dist = 1.28 - p * 0.12; // 1.28m -> 1.16m (never clips lens!)

      this._realRoot.position.set(
        Math.sin(t * 42) * 0.025,
        -0.56 + Math.cos(t * 36) * 0.02,
        -dist,
      );
      this._realRoot.rotation.x = 0.18;

      if (this._armLeft && this._armRight) {
        const clawShake = Math.sin(t * 34) * 0.05;
        this._armLeft.rotation.set(-1.48 + clawShake, -0.26, -0.26);
        this._armRight.rotation.set(-1.48 - clawShake, 0.26, 0.26);
      }
      if (this._jawPivot) {
        this._jawPivot.rotation.x = 0.59 + Math.sin(t * 38) * 0.06;
      }
      if (this._headPivot) {
        this._headPivot.rotation.set(0.08, Math.sin(t * 28) * 0.06, Math.sin(t * 34) * 0.08);
      }

      const shake = 0.055;
      rCam.rotation.set(
        0.05 + (Math.random() - 0.5) * shake,
        (Math.random() - 0.5) * shake,
        (Math.random() - 0.5) * shake * 1.9,
      );
      psxCam.rotation.z = rCam.rotation.z;
      return;
    }

    // ------------------------------------------------------------------
    // Beat 3 — Final Attack Snap (1.05..1.25s) -> Instant Cut to Blackout
    // ------------------------------------------------------------------
    if (t < TOTAL_DURATION) {
      const p = (t - 1.05) / (TOTAL_DURATION - 1.05);
      this._realRoot.position.z = -1.16 + p * 0.06; // Safely outside near plane (1.10m)
      if (this._jawPivot) this._jawPivot.rotation.x = 0.62 + p * 0.08;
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
