import * as THREE from 'three';
import { eventBus } from '../core/EventBus.js';
import { audioManager } from '../core/AudioManager.js';

/**
 * Stage 5 Final Chase — The Hollow Winter (GDD Pages 4 & 6).
 *
 * Triggers when Nico nears the locked-in cabin. Spawns the glowing cabin window
 * beacon through the black fog and executes all 6 scripted GDD chase beats:
 *  1. Trees shift (pines slide sideways to close paths)
 *  2. Snow rises (deep drifts slow Nico unless avoided)
 *  3. The forest loops (cabin suddenly glows behind Nico)
 *  4. Memories intrude (giant sled & table with two bowls block the way)
 *  5. The light dies (flashlight fails; only cabin window guides Nico)
 *  6. Wren's standalone door in the snow ([E] Open Wren's door -> Ending)
 */

export class FinalChase {
  constructor(psxRenderer, survival, stalker, horrorAudio, { onDoorOpened } = {}) {
    this._psx = psxRenderer;
    this._scene = psxRenderer.scene;
    this._survival = survival;
    this._stalker = stalker;
    this._audio = horrorAudio;
    this._onDoorOpened = onDoorOpened || null;

    this.active = false;
    this.completed = false;
    this._beat = 0;
    this._loopTriggered = false;
    this._nearDoor = false;
    this.inDeepSnow = false;
    this._corridorPerpX = 1;
    this._corridorPerpZ = 0;

    this._root = new THREE.Group();
    this._root.visible = false;
    this._scene.add(this._root);

    this._geometries = [];
    this._materials = [];
    this._slidingTrees = [];
    this._snowDrifts = [];
    this._memoryProps = [];

    this._cabinGroup = null;
    this._doorGroup = null;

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

    // --- 1. Glowing Cabin & Warm Window Beacon ---
    this._cabinGroup = new THREE.Group();
    const cabinBodyGeo = new THREE.BoxGeometry(7.2, 4.2, 5.6);
    const roofGeo = new THREE.ConeGeometry(5.8, 2.8, 4);
    const winGeo = new THREE.PlaneGeometry(1.5, 1.4);
    this._geometries.push(cabinBodyGeo, roofGeo, winGeo);

    const cabinBody = new THREE.Mesh(cabinBodyGeo, woodDark);
    cabinBody.position.y = 2.1;
    const roof = new THREE.Mesh(roofGeo, snowMat);
    roof.position.y = 5.4;
    roof.rotation.y = Math.PI * 0.25;

    const winMesh = new THREE.Mesh(winGeo, windowGlowMat);
    winMesh.position.set(0, 2.2, 2.84);

    // Warm beacon glow visible through the pitch-black forest
    const winLight = new THREE.PointLight(0xffb85c, 42, 30, 1.2);
    winLight.position.set(0, 2.4, 4.2);

    this._cabinGroup.add(cabinBody, roof, winMesh, winLight);
    this._root.add(this._cabinGroup);

    // --- 2. Beat 6: Wren's Standalone Wooden Door in the Snow ---
    this._doorGroup = new THREE.Group();
    const frameGeo = new THREE.BoxGeometry(1.5, 2.55, 0.24);
    const panelGeo = new THREE.BoxGeometry(1.18, 2.28, 0.14);
    const knobGeo = new THREE.SphereGeometry(0.06, 6, 6);
    this._geometries.push(frameGeo, panelGeo, knobGeo);

    const frame = new THREE.Mesh(frameGeo, woodDark);
    frame.position.y = 1.28;
    const panel = new THREE.Mesh(panelGeo, woodMid);
    panel.position.set(0, 1.22, 0.06);
    const knob = new THREE.Mesh(knobGeo, windowGlowMat);
    knob.position.set(0.42, 1.15, 0.16);
    const doorLight = new THREE.PointLight(0xffca7a, 12, 10, 1.4);
    doorLight.position.set(0, 1.8, 1.1);

    this._doorGroup.add(frame, panel, knob, doorLight);
    this._root.add(this._doorGroup);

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

  _onKeyDown(e) {
    if (!this.active || this.completed) return;
    if (e.code === 'KeyE' && !e.repeat && this._nearDoor) {
      this.completed = true;
      this.active = false;
      this._nearDoor = false;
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
    this._beat = 1;
    this._loopTriggered = false;
    this._root.visible = true;

    this._placeCabinRelative(playerPos, forwardDir, 44.0);
    this._stalker?.startFinalChase(playerPos, forwardDir);
    this._audio?.startBlizzardRoar();

    eventBus.emit('hud3d:dialogue', {
      text: 'The cabin window. Run.',
      durationMs: 4200,
    });
  }

  _placeCabinRelative(playerPos, dir, distance) {
    const cx = playerPos.x + dir.x * distance;
    const cz = playerPos.z + dir.z * distance;
    const yawToPlayer = Math.atan2(playerPos.x - cx, playerPos.z - cz);

    this._cabinGroup.position.set(cx, 0, cz);
    this._cabinGroup.rotation.y = yawToPlayer;

    // Place Wren's standalone door 6.5m in front of the cabin
    const doorX = cx - dir.x * 6.5;
    const doorZ = cz - dir.z * 6.5;
    this._doorGroup.position.set(doorX, 0, doorZ);
    this._doorGroup.rotation.y = yawToPlayer;

    // Update cabin target in SurvivalSystems so the top-center meter tracks the live beacon!
    if (this._survival) {
      this._survival.cabinPos.x = doorX;
      this._survival.cabinPos.z = doorZ;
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

  update(dt, playerPos, forwardDir, elapsedSec) {
    if (!this.active || this.completed || !playerPos) {
      this.inDeepSnow = false;
      return;
    }

    const doorDist = Math.hypot(
      playerPos.x - this._doorGroup.position.x,
      playerPos.z - this._doorGroup.position.z,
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

    // Beat 3: The forest loops! Once Nico gets halfway (~22m), cabin suddenly moves BEHIND him!
    if (!this._loopTriggered && doorDist < 22.0) {
      this._loopTriggered = true;
      const behindDir = { x: -forwardDir.x, z: -forwardDir.z };
      this._placeCabinRelative(playerPos, behindDir, 38.0);
      eventBus.emit('hud3d:dialogue', {
        text: "The cabin... it's behind me!",
        durationMs: 3600,
      });
      return;
    }

    // Beat 5: The light dies! Once looped and within 24m of Wren's door, flashlight fails!
    if (this._loopTriggered && doorDist < 24.0 && this._survival && !this._survival.flashlightForcedOff) {
      this._survival.setFlashlightForcedOff(true);
      eventBus.emit('hud3d:dialogue', {
        text: 'The light died... follow the window!',
        durationMs: 3600,
      });
    }

    // Beat 6: Wren's standalone door interaction
    const isNear = this._loopTriggered && doorDist <= 3.0;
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
    this._loopTriggered = false;
    this._nearDoor = false;
    this.inDeepSnow = false;
    this._corridorPerpX = 1;
    this._corridorPerpZ = 0;
    this._root.visible = false;
    this._audio?.stopBlizzardRoar();
    eventBus.emit('hud3d:prompt', { visible: false });
  }

  dispose() {
    window.removeEventListener('keydown', this._boundKeyDown);
    this._audio?.stopBlizzardRoar();
    this._scene.remove(this._root);
    for (const g of this._geometries) g.dispose();
    for (const m of this._materials) m.dispose();
  }
}
