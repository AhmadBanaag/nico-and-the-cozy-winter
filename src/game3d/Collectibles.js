import * as THREE from 'three';
import { eventBus } from '../core/EventBus.js';

/**
 * The 4 Optional Memory Collectibles Hidden in the Forest (Updated Lore — Day 5):
 *  1. Teddy Bear Head (one button eye missing)
 *  2. Teddy Bear Body (torn seams, pale stuffing)
 *  3. Teddy Bear Arms (small stitched cloth arms)
 *  4. Teddy Bear Legs (worn plush legs)
 *
 * Holding all 4 pieces of Wren's teddy bear unlocks the True Ending.
 * Items spawn ahead along Nico's exploration path as hidden cabinDistance
 * shrinks so they are genuinely discoverable in an endless looping forest.
 */

const MEMORY_DEFS = [
  {
    id: 'bear_head',
    label: "teddy bear's head",
    material: 'fabric',
    spawnAtDistance: 0.96,
    whisper: "A teddy bear's head... one button eye is missing.",
  },
  {
    id: 'bear_body',
    label: "teddy bear's body",
    material: 'fabric',
    spawnAtDistance: 0.72,
    whisper: "The bear's body. That winter... there was no food left.",
  },
  {
    id: 'bear_arms',
    label: "teddy bear's arms",
    material: 'fabric',
    spawnAtDistance: 0.48,
    whisper: 'Its little arms... the pantry was bare, and the hunger grew.',
  },
  {
    id: 'bear_legs',
    label: "teddy bear's legs",
    material: 'fabric',
    spawnAtDistance: 0.24,
    whisper: 'The last piece. It belongs to Wren... bring it home.',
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
    const plushMat = this._psx.createPsxMaterial({ color: 0x7b563b, flatShading: true });
    const snoutMat = this._psx.createPsxMaterial({ color: 0xb08b6a, flatShading: true });
    const stuffMat = this._psx.createPsxMaterial({ color: 0xd9d2c5, flatShading: true });
    const darkMat = this._psx.createPsxMaterial({ color: 0x161210, flatShading: true });
    const socketMat = this._psx.createPsxMaterial({ color: 0x2a1a14, flatShading: true });
    const threadMat = this._psx.createPsxMaterial({ color: 0x8f2429, flatShading: true });
    this._materials.push(plushMat, snoutMat, stuffMat, darkMat, socketMat, threadMat);

    const track = (geo) => {
      this._geometries.push(geo);
      return geo;
    };

    for (const def of MEMORY_DEFS) {
      const group = new THREE.Group();

      if (def.id === 'bear_head') {
        const skull = new THREE.Mesh(track(new THREE.SphereGeometry(0.19, 7, 6)), plushMat);
        skull.scale.set(1.06, 0.96, 0.98);
        skull.position.y = 0.19;
        group.add(skull);

        const earGeo = track(new THREE.SphereGeometry(0.075, 6, 5));
        for (const sx of [-1, 1]) {
          const ear = new THREE.Mesh(earGeo, plushMat);
          ear.scale.set(1, 1, 0.6);
          ear.position.set(sx * 0.16, 0.34, -0.02);
          group.add(ear);
        }

        const snout = new THREE.Mesh(track(new THREE.SphereGeometry(0.085, 6, 5)), snoutMat);
        snout.scale.set(1.1, 0.8, 0.9);
        snout.position.set(0, 0.15, 0.16);
        group.add(snout);

        const nose = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, 0.036, 0.035)), darkMat);
        nose.position.set(0, 0.17, 0.23);
        group.add(nose);

        // Left glossy button eye + right empty torn socket with red thread
        const eyeL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.032, 0.018, 7)), darkMat);
        eyeL.rotation.x = Math.PI / 2;
        eyeL.position.set(-0.075, 0.23, 0.168);
        group.add(eyeL);

        const socketR = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.03, 0.016, 6)), socketMat);
        socketR.rotation.x = Math.PI / 2;
        socketR.position.set(0.075, 0.23, 0.164);
        group.add(socketR);

        const thread = new THREE.Mesh(track(new THREE.BoxGeometry(0.012, 0.055, 0.012)), threadMat);
        thread.position.set(0.082, 0.195, 0.175);
        thread.rotation.z = 0.25;
        group.add(thread);

        const stuffGeo = track(new THREE.DodecahedronGeometry(0.042, 0));
        for (let i = 0; i < 3; i++) {
          const puff = new THREE.Mesh(stuffGeo, stuffMat);
          puff.position.set((i - 1) * 0.055, 0.03, (i % 2) * 0.03 - 0.01);
          group.add(puff);
        }
      } else if (def.id === 'bear_body') {
        const torso = new THREE.Mesh(track(new THREE.SphereGeometry(0.21, 7, 6)), plushMat);
        torso.scale.set(0.95, 1.18, 0.78);
        torso.position.y = 0.16;
        torso.rotation.x = Math.PI * 0.36;
        group.add(torso);

        const belly = new THREE.Mesh(track(new THREE.SphereGeometry(0.145, 7, 5)), snoutMat);
        belly.scale.set(0.92, 1.05, 0.55);
        belly.position.set(0, 0.20, 0.07);
        belly.rotation.x = Math.PI * 0.36;
        group.add(belly);

        const stitchGeo = track(new THREE.BoxGeometry(0.04, 0.012, 0.012));
        for (let i = 0; i < 4; i++) {
          const st = new THREE.Mesh(stitchGeo, darkMat);
          st.position.set(0, 0.24 - i * 0.025, 0.15 - i * 0.05);
          group.add(st);
        }

        const stuffGeo = track(new THREE.DodecahedronGeometry(0.048, 0));
        for (let i = 0; i < 4; i++) {
          const puff = new THREE.Mesh(stuffGeo, stuffMat);
          puff.position.set((i - 1.5) * 0.045, 0.28 + (i % 2) * 0.02, -0.14);
          group.add(puff);
        }

        const snag = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.022, 0.035)), threadMat);
        snag.position.set(0.04, 0.29, -0.12);
        snag.rotation.y = 0.4;
        group.add(snag);
      } else if (def.id === 'bear_arms') {
        const limbGeo = track(new THREE.CylinderGeometry(0.055, 0.068, 0.34, 6));
        const pawGeo = track(new THREE.SphereGeometry(0.068, 6, 5));
        const stuffGeo = track(new THREE.DodecahedronGeometry(0.046, 0));
        for (const [x, z, rotY] of [[-0.04, -0.06, 0.38], [0.05, 0.08, -0.52]]) {
          const ag = new THREE.Group();
          const limb = new THREE.Mesh(limbGeo, plushMat);
          limb.rotation.z = Math.PI / 2;
          ag.add(limb);
          const paw = new THREE.Mesh(pawGeo, snoutMat);
          paw.position.x = 0.17;
          ag.add(paw);
          const stuff = new THREE.Mesh(stuffGeo, stuffMat);
          stuff.position.x = -0.18;
          ag.add(stuff);
          ag.position.set(x, 0.07, z);
          ag.rotation.y = rotY;
          group.add(ag);
        }
      } else {
        const thighGeo = track(new THREE.CylinderGeometry(0.068, 0.078, 0.34, 6));
        const footGeo = track(new THREE.SphereGeometry(0.085, 6, 5));
        const padGeo = track(new THREE.CylinderGeometry(0.052, 0.052, 0.02, 6));
        const stuffGeo = track(new THREE.DodecahedronGeometry(0.052, 0));
        for (const [x, z, rotY] of [[-0.05, -0.09, 0.25], [0.04, 0.10, -0.35]]) {
          const lg = new THREE.Group();
          const thigh = new THREE.Mesh(thighGeo, plushMat);
          thigh.rotation.z = Math.PI / 2;
          lg.add(thigh);
          const foot = new THREE.Mesh(footGeo, plushMat);
          foot.scale.set(0.85, 1.15, 0.9);
          foot.position.set(0.18, 0.02, 0);
          lg.add(foot);
          const pad = new THREE.Mesh(padGeo, snoutMat);
          pad.rotation.z = Math.PI / 2;
          pad.position.set(0.24, 0.02, 0);
          lg.add(pad);
          const stuff = new THREE.Mesh(stuffGeo, stuffMat);
          stuff.position.x = -0.18;
          lg.add(stuff);
          lg.position.set(x, 0.08, z);
          lg.rotation.y = rotY;
          group.add(lg);
        }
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
