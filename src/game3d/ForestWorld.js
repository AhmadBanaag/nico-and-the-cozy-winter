import * as THREE from 'three';

/**
 * Endless Looping PSX Forest Environment.
 *
 * Uses a 5x5 chunk grid centered on the player that wraps seamlessly beyond
 * the dense fog radius. Placeholder low-poly pine trees share geometry and
 * PSX materials and are constructed through a replaceable factory so final
 * .glb assets can be dropped in later without rewriting world generation.
 */

const CHUNK_SIZE = 24;
const GRID_RADIUS = 2; // 5x5 chunks = 120m x 120m active area
const TREES_PER_CHUNK = 14;
const MIN_TREE_SPACING = 3.1;
const SPAWN_CLEAR_RADIUS = 4.8;
const SNOW_TILE_SIZE = 8;

function hashCoords(cx, cz) {
  let h = Math.imul(cx, 374761393) + Math.imul(cz, 668265263);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class ForestWorld {
  constructor(psxRenderer, options = {}) {
    this._psx = psxRenderer;
    this._scene = psxRenderer.scene;
    this.enableEnvironmentalShifts = options.enableEnvironmentalShifts ?? true;

    this._chunks = new Map(); // key "cx,cz" -> { cx, cz, group, trees: [{ mesh, x, z, radius, baseX, baseZ }] }
    this._currentChunkX = null;
    this._currentChunkZ = null;
    this._shiftTimer = 5.5;

    this._sharedGeometries = [];
    this._sharedMaterials = [];
    this._sharedTextures = [];

    this._initSharedAssets();
    this._initGroundSnow();

    // Replaceable tree builder (swap to .glb loader factory in future polish phase)
    this._treeFactory = (scaleY, scaleXZ, rotY) => this._buildPlaceholderPine(scaleY, scaleXZ, rotY);

    // Populate initial chunks around origin (0, 0)
    this.update(0, 0, new THREE.Vector3(0, 0, -1), 0);
  }

  _initSharedAssets() {
    // Low-res pixelated snow ground texture (matches 3D reference image's blocky snow tiles)
    const snowTex = this._psx.createPixelTexture(
      (ctx, w, h) => {
        for (let y = 0; y < h; y += 4) {
          for (let x = 0; x < w; x += 4) {
            const n = Math.sin(x * 0.45 + y * 0.31) * 0.5 + Math.cos(x * 0.21 - y * 0.62) * 0.5;
            const shade = Math.floor(156 + n * 22 + (Math.random() - 0.5) * 18);
            const r = Math.max(110, Math.min(205, shade - 8));
            const g = Math.max(115, Math.min(212, shade - 2));
            const b = Math.max(128, Math.min(228, shade + 10));
            ctx.fillStyle = `rgb(${r},${g},${b})`;
            ctx.fillRect(x, y, 4, 4);
          }
        }
      },
      64,
      64,
      18,
      18,
    );

    // Low-res dark pine bark texture
    const barkTex = this._psx.createPixelTexture(
      (ctx, w, h) => {
        ctx.fillStyle = '#241a15';
        ctx.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x += 2) {
          for (let y = 0; y < h; y += 4) {
            const v = Math.random();
            if (v > 0.6) {
              ctx.fillStyle = '#31231c';
              ctx.fillRect(x, y, 2, 4);
            } else if (v < 0.25) {
              ctx.fillStyle = '#140e0b';
              ctx.fillRect(x, y, 2, 5);
            }
          }
        }
      },
      32,
      64,
      1,
      2,
    );

    // Low-res dark muted pine needles texture
    const foliageTex = this._psx.createPixelTexture(
      (ctx, w, h) => {
        ctx.fillStyle = '#131d21';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 4) {
          for (let x = 0; x < w; x += 4) {
            const v = Math.random();
            if (v > 0.72) {
              ctx.fillStyle = '#1e2c33';
              ctx.fillRect(x, y, 4, 4);
            } else if (v < 0.22) {
              ctx.fillStyle = '#0b1114';
              ctx.fillRect(x, y, 4, 4);
            }
          }
        }
      },
      32,
      32,
      1,
      1,
    );

    this._sharedTextures.push(snowTex, barkTex, foliageTex);

    this._snowMat = this._psx.createPsxMaterial({
      map: snowTex,
      color: 0xd0d8e6,
      flatShading: false,
    });
    this._barkMat = this._psx.createPsxMaterial({
      map: barkTex,
      color: 0x8f7d72,
      flatShading: true,
    });
    this._foliageMat = this._psx.createPsxMaterial({
      map: foliageTex,
      color: 0x7b8f99,
      flatShading: true,
    });
    this._tuftMat = this._psx.createPsxMaterial({
      color: 0x20272a,
      flatShading: true,
    });

    this._sharedMaterials.push(this._snowMat, this._barkMat, this._foliageMat, this._tuftMat);

    // Reusable low-poly geometries for placeholder pine trees & dead grass tufts
    this._trunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 4.4, 6);
    this._trunkGeo.translate(0, 2.2, 0);

    this._coneLowerGeo = new THREE.ConeGeometry(2.1, 3.6, 7);
    this._coneLowerGeo.translate(0, 4.2, 0);

    this._coneMidGeo = new THREE.ConeGeometry(1.65, 3.2, 7);
    this._coneMidGeo.translate(0, 6.1, 0);

    this._coneTopGeo = new THREE.ConeGeometry(1.15, 2.7, 6);
    this._coneTopGeo.translate(0, 7.8, 0);

    this._tuftGeo = new THREE.ConeGeometry(0.18, 0.55, 4);
    this._tuftGeo.translate(0, 0.27, 0);

    this._sharedGeometries.push(
      this._trunkGeo,
      this._coneLowerGeo,
      this._coneMidGeo,
      this._coneTopGeo,
      this._tuftGeo,
    );
  }

  _initGroundSnow() {
    const planeSize = SNOW_TILE_SIZE * 18; // 144m x 144m
    const geo = new THREE.PlaneGeometry(planeSize, planeSize, 48, 48);
    geo.rotateX(-Math.PI * 0.5);
    this._sharedGeometries.push(geo);

    this._groundMesh = new THREE.Mesh(geo, this._snowMat);
    this._groundMesh.position.y = 0;
    this._scene.add(this._groundMesh);
  }

  /**
   * Swap placeholder pine construction with final .glb cloning later without
   * changing chunk generation, wrapping, or collision code.
   */
  setTreeFactory(factoryFn) {
    this._treeFactory = factoryFn;
  }

  _buildPlaceholderPine(scaleY, scaleXZ, rotY) {
    const group = new THREE.Group();

    const trunk = new THREE.Mesh(this._trunkGeo, this._barkMat);
    const c1 = new THREE.Mesh(this._coneLowerGeo, this._foliageMat);
    const c2 = new THREE.Mesh(this._coneMidGeo, this._foliageMat);
    const c3 = new THREE.Mesh(this._coneTopGeo, this._foliageMat);

    group.add(trunk, c1, c2, c3);
    group.scale.set(scaleXZ, scaleY, scaleXZ);
    group.rotation.y = rotY;
    return group;
  }

  _chunkKey(cx, cz) {
    return `${cx},${cz}`;
  }

  _createChunk(cx, cz) {
    const rand = mulberry32(hashCoords(cx, cz));
    const group = new THREE.Group();
    const trees = [];
    const baseWorldX = cx * CHUNK_SIZE;
    const baseWorldZ = cz * CHUNK_SIZE;

    let attempts = 0;
    const maxAttempts = TREES_PER_CHUNK * 7;

    while (trees.length < TREES_PER_CHUNK && attempts < maxAttempts) {
      attempts += 1;
      const localX = (rand() - 0.5) * (CHUNK_SIZE - 2.2);
      const localZ = (rand() - 0.5) * (CHUNK_SIZE - 2.2);
      const wx = baseWorldX + localX;
      const wz = baseWorldZ + localZ;

      // Keep spawn area clear so the player never starts inside a tree
      if (Math.hypot(wx, wz) < SPAWN_CLEAR_RADIUS) continue;

      // Enforce minimum spacing between trees inside the chunk
      let tooClose = false;
      for (const existing of trees) {
        if (Math.hypot(wx - existing.x, wz - existing.z) < MIN_TREE_SPACING) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const scaleY = 0.88 + rand() * 0.34;
      const scaleXZ = 0.86 + rand() * 0.28;
      const rotY = rand() * Math.PI * 2;
      const colliderRadius = 0.44 * scaleXZ;

      const mesh = this._treeFactory(scaleY, scaleXZ, rotY);
      mesh.position.set(wx, 0, wz);
      group.add(mesh);

      trees.push({
        mesh,
        x: wx,
        z: wz,
        baseX: wx,
        baseZ: wz,
        radius: colliderRadius,
      });
    }

    // Add a few sparse dead winter grass tufts for ground texture contrast (no collision)
    for (let i = 0; i < 6; i++) {
      const tx = baseWorldX + (rand() - 0.5) * (CHUNK_SIZE - 2);
      const tz = baseWorldZ + (rand() - 0.5) * (CHUNK_SIZE - 2);
      const tuft = new THREE.Mesh(this._tuftGeo, this._tuftMat);
      tuft.position.set(tx, 0, tz);
      tuft.rotation.y = rand() * Math.PI * 2;
      tuft.scale.set(0.8 + rand() * 0.6, 0.7 + rand() * 0.7, 0.8 + rand() * 0.6);
      group.add(tuft);
    }

    this._scene.add(group);
    return { cx, cz, group, trees };
  }

  _removeChunk(key) {
    const chunk = this._chunks.get(key);
    if (!chunk) return;
    this._scene.remove(chunk.group);
    this._chunks.delete(key);
  }

  /**
   * Update active chunk grid around player, keep ground plane aligned seamlessly,
   * and perform subtle behind-the-back environmental shifts.
   */
  update(playerX, playerZ, forwardDir, dt) {
    // Snap ground snow plane in tile-sized increments so texture never jumps
    const snappedGroundX = Math.floor(playerX / SNOW_TILE_SIZE) * SNOW_TILE_SIZE;
    const snappedGroundZ = Math.floor(playerZ / SNOW_TILE_SIZE) * SNOW_TILE_SIZE;
    this._groundMesh.position.set(snappedGroundX, 0, snappedGroundZ);

    const cx = Math.floor((playerX + CHUNK_SIZE * 0.5) / CHUNK_SIZE);
    const cz = Math.floor((playerZ + CHUNK_SIZE * 0.5) / CHUNK_SIZE);

    if (cx !== this._currentChunkX || cz !== this._currentChunkZ) {
      this._currentChunkX = cx;
      this._currentChunkZ = cz;
      this._syncChunks(cx, cz);
    }

    if (this.enableEnvironmentalShifts && dt > 0 && forwardDir) {
      this._shiftTimer -= dt;
      if (this._shiftTimer <= 0) {
        this._shiftTimer = 6.0 + Math.random() * 4.5;
        this._performSubtleBehindShift(playerX, playerZ, forwardDir);
      }
    }
  }

  _syncChunks(centerCx, centerCz) {
    const neededKeys = new Set();

    for (let dx = -GRID_RADIUS; dx <= GRID_RADIUS; dx++) {
      for (let dz = -GRID_RADIUS; dz <= GRID_RADIUS; dz++) {
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        const key = this._chunkKey(cx, cz);
        neededKeys.add(key);
        if (!this._chunks.has(key)) {
          this._chunks.set(key, this._createChunk(cx, cz));
        }
      }
    }

    for (const key of [...this._chunks.keys()]) {
      if (!neededKeys.has(key)) {
        this._removeChunk(key);
      }
    }
  }

  /**
   * Unsettling environmental behavior:
   * Subtly nudges 1–2 trees strictly behind the player's field of view and
   * safely outside immediate collision distance so familiar arrangements feel "off"
   * when the player looks back.
   */
  _performSubtleBehindShift(playerX, playerZ, forwardDir) {
    const candidates = [];

    for (const chunk of this._chunks.values()) {
      for (const tree of chunk.trees) {
        const toTreeX = tree.x - playerX;
        const toTreeZ = tree.z - playerZ;
        const dist = Math.hypot(toTreeX, toTreeZ);

        // Must be far enough not to interfere with movement, close enough to notice if turning back
        if (dist < 8.5 || dist > 26.0) continue;

        const dot = (toTreeX * forwardDir.x + toTreeZ * forwardDir.z) / dist;
        if (dot < -0.4) {
          candidates.push(tree);
        }
      }
    }

    if (candidates.length === 0) return;

    const shiftCount = Math.min(2, candidates.length);
    for (let i = 0; i < shiftCount; i++) {
      const idx = Math.floor(Math.random() * candidates.length);
      const tree = candidates.splice(idx, 1)[0];

      const angle = Math.random() * Math.PI * 2;
      const offset = 0.9 + Math.random() * 1.4;
      const nextX = tree.baseX + Math.cos(angle) * offset;
      const nextZ = tree.baseZ + Math.sin(angle) * offset;

      // Ensure shifted position stays safely away from the player
      if (Math.hypot(nextX - playerX, nextZ - playerZ) < 7.0) continue;

      tree.x = nextX;
      tree.z = nextZ;
      tree.mesh.position.set(nextX, 0, nextZ);
    }
  }

  /**
   * Returns tree trunk colliders near (x, z) for fast circle-vs-circle collision.
   */
  getNearbyColliders(x, z, searchRadius = 4.0) {
    const result = [];
    const cx = Math.floor((x + CHUNK_SIZE * 0.5) / CHUNK_SIZE);
    const cz = Math.floor((z + CHUNK_SIZE * 0.5) / CHUNK_SIZE);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const chunk = this._chunks.get(this._chunkKey(cx + dx, cz + dz));
        if (!chunk) continue;
        for (const tree of chunk.trees) {
          const distSq = (tree.x - x) ** 2 + (tree.z - z) ** 2;
          const maxR = searchRadius + tree.radius;
          if (distSq <= maxR * maxR) {
            result.push(tree);
          }
        }
      }
    }

    return result;
  }

  dispose() {
    for (const key of [...this._chunks.keys()]) {
      this._removeChunk(key);
    }
    if (this._groundMesh) {
      this._scene.remove(this._groundMesh);
    }
    for (const geo of this._sharedGeometries) geo.dispose();
    for (const mat of this._sharedMaterials) mat.dispose();
    for (const tex of this._sharedTextures) tex.dispose();
  }
}
