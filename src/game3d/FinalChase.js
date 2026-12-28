import * as THREE from 'three';
import { eventBus } from '../core/EventBus.js';
import { audioManager } from '../core/AudioManager.js';

/**
 * Stage 5 Final Chase — The Hollow Winter (GDD Pages 4 & 6).
 *
 * Overhauled climax:
 *  - Wren's wooden door mounted FLUSH onto the front facade of the cabin
 *    alongside the warm glowing window (zero floating standalone door).
 *  - Surreal stretching / receding cabin & golden glow animation as Nico runs
 *    toward it, paired with a clamped camera FOV dolly-zoom vertigo pull and
 *    deep reality-warp groan.
 *  - Shifting pines, slowing deep snow drifts, looping forest, giant memories,
 *    flashlight dying, urgent 8-bit dialogue lines, blizzard chase score, and
 *    escalating pounding heartbeat.
 */

const BASE_FOV = 68;
const MAX_STRETCH_FOV = 82;

export class FinalChase {
  constructor(psxRenderer, survival, stalker, horrorAudio, { onDoorOpened } = {}) {
    this._psx = psxRenderer;
    this._scene = psxRenderer.scene;
    this._camera = psxRenderer.camera;
    this._survival = survival;
    this._stalker = stalker;
    this._audio = horrorAudio;
    this._onDoorOpened = onDoorOpened || null;

    this.active = false;
    this.completed = false;
    this._stretchTriggered = false;
    this._stretchProgress = 0; // 0..1 surreal elongation while receding
    this._loopTriggered = false;
    this._nearDoorPromptShown = false;
    this._nearDoor = false;
    this.inDeepSnow = false;
    this._corridorPerpX = 1;
    this._corridorPerpZ = 0;
    this._baseCabinPos = new THREE.Vector3();
    this._corridorDir = new THREE.Vector2(0, -1);

    this._root = new THREE.Group();
    this._root.visible = false;
    this._scene.add(this._root);

    this._geometries = [];
    this._materials = [];
    this._slidingTrees = [];
    this._snowDrifts = [];
    this._memoryProps = [];

    this._cabinGroup = null;
    this._winLight = null;
    this._doorLight = null;
    this._glowHaloMesh = null;
    this._winMesh = null;
    this._doorWorldPos = new THREE.Vector3();

    this._buildAssets();

    this._boundKeyDown = this._onKeyDown.bind(this);
    window.addEventListener('keydown', this._boundKeyDown);
  }

  _buildAssets() {
    const woodDark = this._psx.createPsxMaterial({ color: 0x3b261c, flatShading: true });
    const woodMid = this._psx.createPsxMaterial({ color: 0x6b4732, flatShading: true });
    const snowMat = this._psx.createPsxMaterial({ color: 0xc8d5e8, flatShading: true });
    const trunkMat = this._psx.createPsxMaterial({ color: 0x261a14, flatShading: true });
    const pineMat = this._psx.createPsxMaterial({ color: 0x121d22, flatShading: true });
    const bowlMat = this._psx.createPsxMaterial({ color: 0xa68968, flatShading: true });
    const windowGlowMat = new THREE.MeshBasicMaterial({ color: 0xffcf70, fog: false });

    this._materials.push(woodDark, woodMid, snowMat, trunkMat, pineMat, bowlMat, windowGlowMat);

    // --- 1. Glowing Cabin with Flush-Mounted Door & Warm Window Beacon ---
    this._cabinGroup = new THREE.Group();
    const cabinBodyGeo = new THREE.BoxGeometry(7.2, 4.2, 5.6);
    const roofGeo = new THREE.ConeGeometry(5.8, 2.8, 4);
    const winGeo = new THREE.PlaneGeometry(1.5, 1.4);
    const haloGeo = new THREE.PlaneGeometry(4.6, 3.8);
    const frameGeo = new THREE.BoxGeometry(1.52, 2.58, 0.22);
    const panelGeo = new THREE.BoxGeometry(1.20, 2.30, 0.14);
    const knobGeo = new THREE.SphereGeometry(0.065, 6, 6);
    const crackGlowGeo = new THREE.PlaneGeometry(1.26, 0.14);
    this._geometries.push(cabinBodyGeo, roofGeo, winGeo, haloGeo, frameGeo, panelGeo, knobGeo, crackGlowGeo);

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffc864,
      transparent: true,
      opacity: 0.22,
      fog: false,
      depthWrite: false,
    });
    this._materials.push(haloMat);

    const cabinBody = new THREE.Mesh(cabinBodyGeo, woodDark);
    cabinBody.position.y = 2.1;
    const roof = new THREE.Mesh(roofGeo, snowMat);
    roof.position.y = 5.4;
    roof.rotation.y = Math.PI * 0.25;

    // Warm glowing cabin window mounted beside the door on the front facade (z = +2.80)
    const winMesh = new THREE.Mesh(winGeo, windowGlowMat);
    winMesh.position.set(1.65, 2.25, 2.84);
    this._winMesh = winMesh;

    // Soft additive-feel glowing flare halo stretching with the window light
    const glowHalo = new THREE.Mesh(haloGeo, haloMat);
    glowHalo.position.set(0.8, 2.0, 2.92);
    this._glowHaloMesh = glowHalo;

    // Wren's wooden door mounted FLUSH onto the front wall of the cabin (z = +2.80)
    const doorFrame = new THREE.Mesh(frameGeo, woodDark);
    doorFrame.position.set(-0.65, 1.29, 2.80);
    const doorPanel = new THREE.Mesh(panelGeo, woodMid);
    doorPanel.position.set(-0.65, 1.22, 2.87);
    const doorKnob = new THREE.Mesh(knobGeo, windowGlowMat);
    doorKnob.position.set(-0.22, 1.15, 2.97);
    // Warm golden light spilling under the door threshold
    const crackGlow = new THREE.Mesh(crackGlowGeo, windowGlowMat);
    crackGlow.position.set(-0.65, 0.08, 2.95);

    // Warm beacon lights casting golden light across the snow & surrounding pines
    const winLight = new THREE.PointLight(0xffb85c, 48, 34, 1.15);
    winLight.position.set(1.4, 2.4, 4.4);
    const doorLight = new THREE.PointLight(0xffca7a, 22, 16, 1.25);
    doorLight.position.set(-0.65, 1.75, 4.1);
    this._winLight = winLight;
    this._doorLight = doorLight;

    this._cabinGroup.add(
      cabinBody,
      roof,
      winMesh,
      glowHalo,
      doorFrame,
      doorPanel,
      doorKnob,
      crackGlow,
      winLight,
      doorLight,
    );
    this._root.add(this._cabinGroup);

    // --- 3. Beat 1: Shifting Pines ---
    const tGeo = new THREE.CylinderGeometry(0.28, 0.44, 4.8, 6);
    const cGeo = new THREE.ConeGeometry(2.1, 4.2, 6);
    this._geometries.push(tGeo, cGeo);

    for (let i = 0; i < 4; i++) {
      const tree = new THREE.Group();
      const tr = new THREE.Mesh(tGeo, trunkMat);
      tr.position.y = 2.4;
      const co = new THREE.Mesh(cGeo, pineMat);
      co.position.y = 5.2;
      tree.add(tr, co);
      tree.visible = false;
      this._root.add(tree);
      this._slidingTrees.push({ mesh: tree, side: i % 2 === 0 ? -1 : 1, baseOffset: 4.8 });
    }

    // --- 4. Beat 2: Deep Snow Drifts (slow Nico) ---
    const driftGeo = new THREE.ConeGeometry(2.4, 0.85, 7);
    this._geometries.push(driftGeo);
    for (let i = 0; i < 4; i++) {
      const drift = new THREE.Mesh(driftGeo, snowMat);
      drift.position.y = 0.3;
      drift.visible = false;
      this._root.add(drift);
      this._snowDrifts.push(drift);
    }

    // --- 5. Beat 4: Giant Intruding Memories (Giant Sled & Giant Table w/ Two Bowls) ---
    const giantSled = new THREE.Group();
    const deckGeo = new THREE.BoxGeometry(2.8, 0.25, 4.8);
    const runGeo = new THREE.BoxGeometry(0.22, 0.65, 5.2);
    this._geometries.push(deckGeo, runGeo);
    const deck = new THREE.Mesh(deckGeo, woodMid);
    deck.position.y = 0.8;
    const r1 = new THREE.Mesh(runGeo, woodDark);
    r1.position.set(-1.1, 0.35, 0);
    const r2 = new THREE.Mesh(runGeo, woodDark);
    r2.position.set(1.1, 0.35, 0);
    giantSled.add(deck, r1, r2);
    giantSled.visible = false;

    const giantTable = new THREE.Group();
    const topGeo = new THREE.BoxGeometry(4.2, 0.28, 2.4);
    const legGeo = new THREE.BoxGeometry(0.28, 2.2, 0.28);
    const bGeo = new THREE.CylinderGeometry(0.45, 0.28, 0.32, 8);
    this._geometries.push(topGeo, legGeo, bGeo);
    const top = new THREE.Mesh(topGeo, woodMid);
    top.position.y = 2.2;
    giantTable.add(top);
    [[-1.8, -0.9], [1.8, -0.9], [-1.8, 0.9], [1.8, 0.9]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, woodDark);
      leg.position.set(lx, 1.1, lz);
      giantTable.add(leg);
    });
    [-0.95, 0.95].forEach((bx) => {
      const bowl = new THREE.Mesh(bGeo, bowlMat);
      bowl.position.set(bx, 2.5, 0);
      giantTable.add(bowl);
    });
    giantTable.visible = false;

    this._root.add(giantSled, giantTable);
    this._memoryProps.push(giantSled, giantTable);
  }

  _restoreCameraFov() {
    if (this._camera && Math.abs(this._camera.fov - BASE_FOV) > 0.01) {
      this._camera.fov = BASE_FOV;
      this._camera.updateProjectionMatrix();
    }
  }

  _onKeyDown(e) {
    if (!this.active || this.completed) return;
    if (e.code === 'KeyE' && !e.repeat && this._nearDoor) {
      this.completed = true;
      this.active = false;
      this._nearDoor = false;
      this._restoreCameraFov();
      audioManager.playClick();
      eventBus.emit('hud3d:prompt', { visible: false });
      this._audio?.stopBlizzardRoar();
      this._onDoorOpened?.();
    }
  }

  /**
   * Begins Stage 5 Final Chase with the glowing cabin window ahead in the fog.
   */
  start(playerPos, forwardDir) {
    if (this.active || this.completed) return;
    this.active = true;
    this._stretchTriggered = false;
    this._stretchProgress = 0;
    this._loopTriggered = false;
    this._nearDoorPromptShown = false;
    this._root.visible = true;

    this._placeCabinRelative(playerPos, forwardDir, 44.0);
    this._stalker?.startFinalChase(playerPos, forwardDir);
    this._audio?.startBlizzardRoar();

    eventBus.emit('hud3d:dialogue', {
      text: 'The cabin window. Run!',
      durationMs: 3800,
    });
  }

  _placeCabinRelative(playerPos, dir, distance) {
    const cx = playerPos.x + dir.x * distance;
    const cz = playerPos.z + dir.z * distance;
    const yawToPlayer = Math.atan2(playerPos.x - cx, playerPos.z - cz);

    this._corridorDir.set(dir.x, dir.z).normalize();
    this._baseCabinPos.set(cx, 0, cz);
    this._cabinGroup.position.set(cx, 0, cz);
    this._cabinGroup.rotation.y = yawToPlayer;
    this._cabinGroup.scale.set(1, 1, 1);

    // Sync world-space front door target flush with the cabin wall (local z = +2.85)
    this._syncDoorWorldPos();

    // Update cabin target in SurvivalSystems so the top-center meter tracks the live door!
    if (this._survival) {
      this._survival.cabinPos.x = this._doorWorldPos.x;
      this._survival.cabinPos.z = this._doorWorldPos.z;
    }

    // Place shifting pines, snow drifts, and giant memory obstacles along the run corridor
    const perpX = -dir.z;
    const perpZ = dir.x;
    this._corridorPerpX = perpX;
    this._corridorPerpZ = perpZ;

    this._slidingTrees.forEach((st, i) => {
      const d = 10 + i * 7.5;
      st.mesh.position.set(
        playerPos.x + dir.x * d + perpX * st.side * st.baseOffset,
        0,
        playerPos.z + dir.z * d + perpZ * st.side * st.baseOffset,
      );
      st.mesh.visible = true;
    });

    this._snowDrifts.forEach((drift, i) => {
      const d = 12 + i * 7.2;
      const side = i % 2 === 0 ? -1.4 : 1.4;
      drift.position.set(
        playerPos.x + dir.x * d + perpX * side,
        0.3,
        playerPos.z + dir.z * d + perpZ * side,
      );
      drift.visible = true;
    });

    this._memoryProps.forEach((prop, i) => {
      const d = 18 + i * 11;
      const side = i === 0 ? -2.2 : 2.2;
      prop.position.set(
        playerPos.x + dir.x * d + perpX * side,
        0,
        playerPos.z + dir.z * d + perpZ * side,
      );
      prop.rotation.y = yawToPlayer + (i === 0 ? 0.5 : -0.35);
      prop.visible = true;
    });
  }

  _syncDoorWorldPos() {
    // Compute the world coordinates of the front door (local z = +2.85) on the cabin facade
    const sinY = Math.sin(this._cabinGroup.rotation.y);
    const cosY = Math.cos(this._cabinGroup.rotation.y);
    const localZ = 2.85 * this._cabinGroup.scale.z;
    this._doorWorldPos.set(
      this._cabinGroup.position.x + sinY * localZ,
      0,
      this._cabinGroup.position.z + cosY * localZ,
    );
  }

  update(dt, playerPos, forwardDir, elapsedSec) {
    if (!this.active || this.completed || !playerPos) {
      this.inDeepSnow = false;
      return;
    }

    this._syncDoorWorldPos();
    const doorDist = Math.hypot(
      playerPos.x - this._doorWorldPos.x,
      playerPos.z - this._doorWorldPos.z,
    );

    // Beat 1: Pines slide subtly inward perpendicular to the chase corridor
    for (const st of this._slidingTrees) {
      const squeeze = Math.sin(elapsedSec * 1.4) * 0.4;
      st.mesh.position.x += this._corridorPerpX * -st.side * squeeze * dt;
      st.mesh.position.z += this._corridorPerpZ * -st.side * squeeze * dt;
    }

    // Beat 2: Deep snow drifts slow Nico if stepped into
    let slowed = false;
    for (const drift of this._snowDrifts) {
      if (Math.hypot(playerPos.x - drift.position.x, playerPos.z - drift.position.z) < 2.15) {
        slowed = true;
        break;
      }
    }
    this.inDeepSnow = slowed;

    // Surreal House Stretch Beat: as Nico nears the cabin the first time (< 30m),
    // the house stretches taller/deeper and glides back into the blizzard!
    if (!this._stretchTriggered && !this._loopTriggered && doorDist < 30.0) {
      this._stretchTriggered = true;
      this._audio?.playCabinStretchGroan();
      eventBus.emit('hud3d:dialogue', {
        text: 'Why is it stretching away from me?!',
        durationMs: 3600,
      });
    }

    // Animate stretch factor & glowing golden beacon flare
    const targetStretch = this._stretchTriggered && doorDist > 14.0 ? 1.0 : 0.0;
    this._stretchProgress += (targetStretch - this._stretchProgress) * Math.min(1, dt * 2.2);
    const sp = this._stretchProgress;

    const pulse = 0.88 + 0.16 * Math.sin(elapsedSec * 6.5);
    this._cabinGroup.scale.set(
      1.0 + sp * 0.10,
      1.0 + sp * 0.72,
      1.0 + sp * 0.85,
    );

    if (this._stretchTriggered && !this._loopTriggered) {
      // Pull cabin slightly further back along the corridor while stretching
      const pullBack = sp * 11.0;
      this._cabinGroup.position.set(
        this._baseCabinPos.x + this._corridorDir.x * pullBack,
        0,
        this._baseCabinPos.z + this._corridorDir.y * pullBack,
      );
      this._syncDoorWorldPos();
      if (this._survival) {
        this._survival.cabinPos.x = this._doorWorldPos.x;
        this._survival.cabinPos.z = this._doorWorldPos.z;
      }
    }

    // Stretch & flare the warm golden window/door light across the falling snow
    if (this._winLight) {
      this._winLight.intensity = (48 + sp * 52) * pulse;
      this._winLight.distance = 34 + sp * 18;
    }
    if (this._doorLight) {
      this._doorLight.intensity = (22 + sp * 28) * pulse;
    }
    if (this._glowHaloMesh) {
      this._glowHaloMesh.scale.set(1.0 + sp * 0.85, 1.0 + sp * 1.15, 1.0);
      this._glowHaloMesh.material.opacity = (0.20 + sp * 0.24) * pulse;
    }

    // Clamped camera FOV vertigo pull during the stretch
    if (this._camera) {
      const targetFov = BASE_FOV + sp * (MAX_STRETCH_FOV - BASE_FOV);
      if (Math.abs(this._camera.fov - targetFov) > 0.05) {
        this._camera.fov += (targetFov - this._camera.fov) * Math.min(1, dt * 4.5);
        this._camera.updateProjectionMatrix();
      }
    }

    // Beat 3: The forest loops! Once Nico pushes back to < 22m, cabin suddenly glows BEHIND him!
    if (!this._loopTriggered && this._stretchTriggered && doorDist < 22.0) {
      this._loopTriggered = true;
      const behindDir = { x: -forwardDir.x, z: -forwardDir.z };
      this._placeCabinRelative(playerPos, behindDir, 38.0);
      eventBus.emit('hud3d:dialogue', {
        text: "Don't look back... keep running!",
        durationMs: 3600,
      });
      return;
    }

    // Beat 5: The light dies! Once looped and within 24m of the cabin door, flashlight fails!
    if (this._loopTriggered && doorDist < 24.0 && this._survival && !this._survival.flashlightForcedOff) {
      this._survival.setFlashlightForcedOff(true);
      eventBus.emit('hud3d:dialogue', {
        text: 'The light died... follow the glow!',
        durationMs: 3600,
      });
    }

    // Final approach encouragement line
    if (this._loopTriggered && !this._nearDoorPromptShown && doorDist < 12.0) {
      this._nearDoorPromptShown = true;
      eventBus.emit('hud3d:dialogue', {
        text: 'Almost there... open the door!',
        durationMs: 3200,
      });
    }

    // Beat 6: Wren's door flush on the cabin front facade (<= 3.6m interaction radius)
    const isNear = this._loopTriggered && doorDist <= 3.6;
    if (isNear !== this._nearDoor) {
      this._nearDoor = isNear;
      eventBus.emit('hud3d:prompt', {
        visible: isNear,
        text: "[E] Open Wren's door",
      });
    }
  }

  reset() {
    this.active = false;
    this.completed = false;
    this._stretchTriggered = false;
    this._stretchProgress = 0;
    this._loopTriggered = false;
    this._nearDoorPromptShown = false;
    this._nearDoor = false;
    this.inDeepSnow = false;
    this._corridorPerpX = 1;
    this._corridorPerpZ = 0;
    this._cabinGroup.scale.set(1, 1, 1);
    this._restoreCameraFov();
    this._root.visible = false;
    this._audio?.stopBlizzardRoar();
    eventBus.emit('hud3d:prompt', { visible: false });
  }

  dispose() {
    window.removeEventListener('keydown', this._boundKeyDown);
    this._restoreCameraFov();
    this._audio?.stopBlizzardRoar();
    this._scene.remove(this._root);
    for (const g of this._geometries) g.dispose();
    for (const m of this._materials) m.dispose();
  }
}
