import * as THREE from 'three';

/**
 * Fading Snow Footprints & Creepy Second Set of Footprints (GDD Day 5).
 *
 * - Leaves pooled low-poly dark snow indentations behind Nico on every step.
 * - Footprints slowly fill in and fade away (~18s), making retracing unreliable.
 * - Periodically spawns a second parallel set of footprints beside Nico's path.
 */

const MAX_PRINTS = 96;
const PRINT_LIFETIME = 18.0;

export class Footprints {
  constructor(psxRenderer) {
    this._scene = psxRenderer.scene;
    this._pool = [];
    this._cursor = 0;
    this._leftFoot = true;

    // Creepy detail: occasionally mirror a second set of footprints beside Nico
    this._ghostStepsRemaining = 0;
    this._ghostCooldown = 14 + Math.random() * 10;
    this._ghostSide = 1;

    this._geo = new THREE.PlaneGeometry(0.18, 0.32);
    this._geo.rotateX(-Math.PI * 0.5);

    this._tex = psxRenderer.createPixelTexture(
      (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(26, 36, 56, 0.85)';
        ctx.fillRect(3, 2, 10, 7);
        ctx.fillRect(4, 10, 8, 4);
      },
      16,
      16,
    );

    for (let i = 0; i < MAX_PRINTS; i++) {
      const mat = new THREE.MeshLambertMaterial({
        map: this._tex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this._geo, mat);
      mesh.visible = false;
      mesh.position.y = 0.025;
      this._scene.add(mesh);
      this._pool.push({ mesh, mat, age: 0, active: false });
    }
  }

  _spawnPrint(x, z, yaw, scale = 1.0) {
    const slot = this._pool[this._cursor];
    this._cursor = (this._cursor + 1) % MAX_PRINTS;

    slot.mesh.position.set(x, 0.025, z);
    slot.mesh.rotation.y = yaw;
    slot.mesh.scale.set(scale, 1, scale);
    slot.mesh.visible = true;
    slot.mat.opacity = 0.72;
    slot.age = 0;
    slot.active = true;
  }

  addPlayerStep(position, yaw) {
    const sideSign = this._leftFoot ? -1 : 1;
    this._leftFoot = !this._leftFoot;

    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    // Offset slightly left/right for alternating boots
    const offset = sideSign * 0.16;
    this._spawnPrint(position.x + rightX * offset, position.z + rightZ * offset, yaw, 1.0);

    // Creepy detail: spawn a second smaller set of footprints walking right beside Nico
    if (this._ghostStepsRemaining > 0) {
      this._ghostStepsRemaining -= 1;
      const ghostOffset = this._ghostSide * 1.15 + sideSign * 0.12;
      this._spawnPrint(
        position.x + rightX * ghostOffset,
        position.z + rightZ * ghostOffset,
        yaw,
        0.78,
      );
    }
  }

  update(dt) {
    this._ghostCooldown -= dt;
    if (this._ghostCooldown <= 0) {
      this._ghostStepsRemaining = 6 + Math.floor(Math.random() * 6);
      this._ghostSide = Math.random() < 0.5 ? -1 : 1;
      this._ghostCooldown = 26 + Math.random() * 18;
    }

    for (const slot of this._pool) {
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= PRINT_LIFETIME) {
        slot.active = false;
        slot.mesh.visible = false;
        slot.mat.opacity = 0;
      } else {
        const lifeRatio = 1.0 - slot.age / PRINT_LIFETIME;
        slot.mat.opacity = 0.72 * lifeRatio;
      }
    }
  }

  dispose() {
    for (const slot of this._pool) {
      this._scene.remove(slot.mesh);
      slot.mat.dispose();
    }
    this._geo.dispose();
    this._tex.dispose();
  }
}
