import * as THREE from 'three';
import { eventBus } from '../core/EventBus.js';

/**
 * The 4 Optional Memory Collectibles Hidden in the Forest (GDD Day 5):
 *  1. Red Mitten
 *  2. Wooden Bowl
 *  3. Toy Sled
 *  4. Child's Drawing
 *
 * Holding all 4 unlocks the True Ending (Goodbye).
 * Items spawn ahead along Nico's exploration path as hidden cabinDistance
 * shrinks so they are genuinely discoverable in an endless looping forest.
 */

const MEMORY_DEFS = [
  {
    id: 'mitten',
    label: 'red mitten',
    material: 'fabric',
    spawnAtDistance: 0.96, // Spawns shortly after start so player discovers the mechanic naturally
    whisper: "Wren's red mitten.",
  },
  {
    id: 'bowl',
    label: 'wooden bowl',
    material: 'wood',
    spawnAtDistance: 0.72,
    whisper: 'The second bowl.',
  },
  {
    id: 'sled',
    label: 'toy sled',
    material: 'wood_metal',
    spawnAtDistance: 0.48,
    whisper: 'Her little wooden sled.',
  },
  {
    id: 'drawing',
    label: "child's drawing",
    material: 'paper',
    spawnAtDistance: 0.24,
    whisper: 'A drawing of two kids by a cabin.',
  },
];

const PICKUP_RADIUS = 2.6;

export class Collectibles {
  constructor(psxRenderer, horrorAudio = null) {
    this._psx = psxRenderer;
    this._scene = psxRenderer.scene;
    this._audio = horrorAudio;

    this._items = []; // { def, group, light, collected, spawned }
    this.collectedIds = new Set();
    this._nearestItem = null;
    this._enabled = true;

    this._geometries = [];
    this._materials = [];

    this._createMemoryMeshes();

    this._boundKeyDown = this._onKeyDown.bind(this);
    window.addEventListener('keydown', this._boundKeyDown);
  }

  setEnabled(enabled) {
    this._enabled = enabled;
    if (!enabled) {
      eventBus.emit('hud3d:prompt', { visible: false });
    }
  }

  _createMemoryMeshes() {
    const redMat = this._psx.createPsxMaterial({ color: 0xa6262a, flatShading: true });
    const woodMat = this._psx.createPsxMaterial({ color: 0x7a5136, flatShading: true });
    const paperMat = this._psx.createPsxMaterial({ color: 0xded6c3, flatShading: true });
    const darkMat = this._psx.createPsxMaterial({ color: 0x26201c, flatShading: true });
    this._materials.push(redMat, woodMat, paperMat, darkMat);

    for (const def of MEMORY_DEFS) {
      const group = new THREE.Group();

      if (def.id === 'mitten') {
        const palmGeo = new THREE.BoxGeometry(0.24, 0.08, 0.30);
        const thumbGeo = new THREE.BoxGeometry(0.10, 0.07, 0.14);
        this._geometries.push(palmGeo, thumbGeo);
        const palm = new THREE.Mesh(palmGeo, redMat);
        const thumb = new THREE.Mesh(thumbGeo, redMat);
        thumb.position.set(0.14, 0, 0.03);
        thumb.rotation.y = 0.5;
        group.add(palm, thumb);
        group.position.y = 0.06;
      } else if (def.id === 'bowl') {
        const bowlGeo = new THREE.CylinderGeometry(0.18, 0.11, 0.12, 8);
        this._geometries.push(bowlGeo);
        const bowl = new THREE.Mesh(bowlGeo, woodMat);
        bowl.position.y = 0.06;
        group.add(bowl);
      } else if (def.id === 'sled') {
        const deckGeo = new THREE.BoxGeometry(0.32, 0.04, 0.54);
        const runnerGeo = new THREE.BoxGeometry(0.04, 0.08, 0.58);
        this._geometries.push(deckGeo, runnerGeo);
        const deck = new THREE.Mesh(deckGeo, woodMat);
        deck.position.y = 0.10;
        const r1 = new THREE.Mesh(runnerGeo, darkMat);
        r1.position.set(-0.13, 0.04, 0);
        const r2 = new THREE.Mesh(runnerGeo, darkMat);
        r2.position.set(0.13, 0.04, 0);
        group.add(deck, r1, r2);
      } else {
        const sheetGeo = new THREE.BoxGeometry(0.34, 0.015, 0.26);
        this._geometries.push(sheetGeo);
        const sheet = new THREE.Mesh(sheetGeo, paperMat);
        sheet.position.y = 0.03;
        sheet.rotation.y = 0.4;
        group.add(sheet);
      }

      // Faint warm memory glint so player can spot it in the dark snow nearby
      const light = new THREE.PointLight(0xffd296, 1.4, 4.2, 1.8);
      light.position.set(0, 0.45, 0);
      group.add(light);

      group.visible = false;
      this._scene.add(group);

      this._items.push({
        def,
        group,
        light,
        spawned: false,
        collected: false,
      });
    }
  }

  _onKeyDown(e) {
    if (!this._enabled) return;
    if (e.code === 'KeyE' && !e.repeat && this._nearestItem) {
      this._collect(this._nearestItem);
    }
  }

  _collect(item) {
    if (item.collected) return;
    item.collected = true;
    item.group.visible = false;
    this.collectedIds.add(item.def.id);
    this._nearestItem = null;

    // Physical 4-stage snow displacement + material-specific pickup Foley
    this._audio?.playSnowPickup(item.def.material);
    eventBus.emit('hud3d:prompt', { visible: false });
    eventBus.emit('hud3d:dialogue', {
      text: item.def.whisper,
      durationMs: 4200,
    });
    eventBus.emit('collectibles:updated', {
      collectedCount: this.collectedIds.size,
      total: MEMORY_DEFS.length,
      id: item.def.id,
    });
  }

  update(playerPos, forwardDir, cabinDistance, elapsedSec) {
    if (!this._enabled || !playerPos) return;

    // Spawn each memory item subtly ahead in the fog once cabinDistance crosses its threshold
    for (const item of this._items) {
      if (!item.spawned && !item.collected && cabinDistance <= item.def.spawnAtDistance) {
        const distAhead = 11.5 + Math.random() * 4.5;
        const sideOffset = (Math.random() - 0.5) * 7.0;
        const rightX = -forwardDir.z;
        const rightZ = forwardDir.x;

        item.group.position.x = playerPos.x + forwardDir.x * distAhead + rightX * sideOffset;
        item.group.position.z = playerPos.z + forwardDir.z * distAhead + rightZ * sideOffset;
        item.group.visible = true;
        item.spawned = true;
      }

      // Subtle pulse on the faint memory glint
      if (item.spawned && !item.collected) {
        item.light.intensity = 1.15 + Math.sin(elapsedSec * 2.4) * 0.35;
      }
    }

    // Check proximity for [E] pickup prompt
    let closest = null;
    let closestDist = PICKUP_RADIUS;
    for (const item of this._items) {
      if (!item.spawned || item.collected) continue;
      const d = Math.hypot(playerPos.x - item.group.position.x, playerPos.z - item.group.position.z);
      if (d < closestDist) {
        closestDist = d;
        closest = item;
      }
    }

    if (closest !== this._nearestItem) {
      this._nearestItem = closest;
      if (closest) {
        eventBus.emit('hud3d:prompt', {
          visible: true,
          text: `[E] Pick up ${closest.def.label}`,
        });
      } else {
        eventBus.emit('hud3d:prompt', { visible: false });
      }
    }
  }

  getCollectedCount() {
    return this.collectedIds.size;
  }

  reset() {
    this.collectedIds.clear();
    this._nearestItem = null;
    for (const item of this._items) {
      item.spawned = false;
      item.collected = false;
      item.group.visible = false;
    }
    eventBus.emit('hud3d:prompt', { visible: false });
  }

  dispose() {
    window.removeEventListener('keydown', this._boundKeyDown);
    for (const item of this._items) {
      this._scene.remove(item.group);
    }
    for (const g of this._geometries) g.dispose();
    for (const m of this._materials) m.dispose();
  }
}
