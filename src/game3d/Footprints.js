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

    this._geo = new THREE.PlaneGeometry(0.20, 0.34);
    this._geo.rotateX(-Math.PI * 0.5);

    this._tex = psxRenderer.createPixelTexture(
      (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);

        // Soft outer snow displacement rim
        ctx.fillStyle = 'rgba(42, 56, 82, 0.28)';
        ctx.beginPath();
        ctx.ellipse(16, 10, 6.4, 7.6, -0.06, 0, Math.PI * 2);
        ctx.ellipse(16.4, 23.2, 4.9, 5.2, 0.05, 0, Math.PI * 2);
        ctx.fill();

        // Main pressed boot sole (curved front toe + narrow arch + rounded heel)
        ctx.fillStyle = 'rgba(28, 39, 62, 0.65)';
        ctx.beginPath();
        ctx.ellipse(15.8, 9.8, 5.0, 6.4, -0.08, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.ellipse(16.6, 16.6, 2.8, 3.0, 0.12, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.ellipse(16.2, 23.2, 3.9, 4.2, 0.05, 0, Math.PI * 2);
        ctx.fill();

        // Deepest center depression
        ctx.fillStyle = 'rgba(15, 22, 38, 0.62)';
        ctx.beginPath();
        ctx.ellipse(15.8, 9.5, 3.2, 4.4, -0.08, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(16.2, 23.4, 2.4, 2.6, 0.05, 0, Math.PI * 2);
        ctx.fill();

        // Subtle snow highlight along upper-left rim
        ctx.fillStyle = 'rgba(225, 238, 255, 0.24)';
        ctx.fillRect(11, 5, 2, 4);
        ctx.fillRect(12, 20, 2, 3);
      },
      32,
      32,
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

  _spawnPrint(x, z, yaw, scale = 1.0, mirrorX = 1) {
    const slot = this._pool[this._cursor];
    this._cursor = (this._cursor + 1) % MAX_PRINTS;

    slot.mesh.position.set(x, 0.025, z);
    slot.mesh.rotation.y = yaw;
    slot.mesh.scale.set(scale * mirrorX, 1, scale);
    slot.mesh.visible = true;
    slot.mat.opacity = 0.84;
    slot.age = 0;
    slot.active = true;
  }

  addPlayerStep(position, yaw) {
    const sideSign = this._leftFoot ? -1 : 1;
    this._leftFoot = !this._leftFoot;

    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    // Offset slightly left/right for alternating boots (mirrored for left/right sole shape)
    const offset = sideSign * 0.16;
    this._spawnPrint(position.x + rightX * offset, position.z + rightZ * offset, yaw, 1.0, sideSign);

    // Creepy detail: spawn a second smaller set of footprints walking right beside Nico
    if (this._ghostStepsRemaining > 0) {
      this._ghostStepsRemaining -= 1;
      const ghostOffset = this._ghostSide * 1.15 + sideSign * 0.12;
      this._spawnPrint(
        position.x + rightX * ghostOffset,
        position.z + rightZ * ghostOffset,
        yaw,
        0.78,
        sideSign,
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
        slot.mat.opacity = 0.84 * lifeRatio;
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
