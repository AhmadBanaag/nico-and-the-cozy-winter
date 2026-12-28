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
    this._initSnowParticles();
    this._initNightSky();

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
    this._rockMat = this._psx.createPsxMaterial({
      color: 0x4b5361,
      flatShading: true,
    });
    this._snowCapMat = this._psx.createPsxMaterial({
      color: 0xc2cde0,
      flatShading: true,
    });
    this._cutWoodMat = this._psx.createPsxMaterial({
      color: 0x8a7058,
      flatShading: true,
    });

    this._sharedMaterials.push(
      this._snowMat,
      this._barkMat,
      this._foliageMat,
      this._tuftMat,
      this._rockMat,
      this._snowCapMat,
      this._cutWoodMat,
    );

    // Reusable low-poly geometries for placeholder pine trees & forest details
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

    // Environmental detail props: boulders, chopped stumps, fallen logs, snow mounds & dead twigs
    this._rockGeo = new THREE.DodecahedronGeometry(0.55, 0);
    this._stumpGeo = new THREE.CylinderGeometry(0.28, 0.36, 0.52, 6);
    this._stumpGeo.translate(0, 0.26, 0);
    this._stumpTopGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.04, 6);
    this._stumpTopGeo.translate(0, 0.52, 0);
    this._fallenLogGeo = new THREE.CylinderGeometry(0.17, 0.21, 2.2, 6);
    this._fallenLogGeo.rotateZ(Math.PI * 0.5);
    this._fallenLogGeo.translate(0, 0.16, 0);
    this._snowMoundGeo = new THREE.ConeGeometry(1.1, 0.42, 6);
    this._snowMoundGeo.translate(0, 0.18, 0);
    this._scratchGeo = new THREE.BoxGeometry(0.06, 0.46, 0.04);

    this._sharedGeometries.push(
      this._trunkGeo,
      this._coneLowerGeo,
      this._coneMidGeo,
      this._coneTopGeo,
      this._tuftGeo,
      this._rockGeo,
      this._stumpGeo,
      this._stumpTopGeo,
      this._fallenLogGeo,
      this._snowMoundGeo,
      this._scratchGeo,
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
   * Local 3D falling snow particles drifting around the player in the darkness.
   */
  _initSnowParticles() {
    const count = 260;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 28;
      positions[i * 3 + 1] = Math.random() * 9.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 28;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xd0dff2,
      size: 0.08,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.7,
    });
    this._sharedGeometries.push(geo);
    this._sharedMaterials.push(mat);

    this._snowPoints = new THREE.Points(geo, mat);
    this._scene.add(this._snowPoints);
  }

  /**
   * Scales unlit snow particle visibility with active illumination so snow specks
   * do not glow in pitch blackness when the flashlight is off.
   */
  setSnowVisibility(factor) {
    if (!this._snowPoints) return;
    const clamped = Math.max(0, Math.min(1, factor));
    this._snowPoints.visible = clamped > 0.01;
    this._snowPoints.material.opacity = 0.68 * clamped;
  }

  /**
   * Distant cold PSX moon and sparse stars high overhead in the black sky.
   * Uses fog: false so they remain faintly visible overhead without lighting
   * up the unlit forest floor or trees.
   */
  _initNightSky() {
    this._skyGroup = new THREE.Group();

    // Pixelated low-res pale winter moon
    const moonTex = this._psx.createPixelTexture(
      (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        const cx = w * 0.5;
        const cy = h * 0.5;
        const r = w * 0.42;
        ctx.fillStyle = '#d8e0ee';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();

        // Subtle pixelated lunar craters
        ctx.fillStyle = '#aeb9cc';
        ctx.fillRect(cx - 5, cy - 4, 4, 4);
        ctx.fillRect(cx + 3, cy + 2, 5, 4);
        ctx.fillRect(cx - 2, cy + 5, 3, 3);
        ctx.fillRect(cx + 2, cy - 6, 3, 2);
      },
      32,
      32,
    );
    this._sharedTextures.push(moonTex);

    const moonGeo = new THREE.PlaneGeometry(5.6, 5.6);
    const moonMat = new THREE.MeshBasicMaterial({
      map: moonTex,
      transparent: true,
      fog: false,
      depthWrite: false,
    });
    const moonMesh = new THREE.Mesh(moonGeo, moonMat);
    moonMesh.position.set(16, 29, -46);
    moonMesh.lookAt(0, 1.6, 0);
    moonMesh.renderOrder = -10;
    this._skyGroup.add(moonMesh);

    // Faint cold moon halo
    const haloTex = this._psx.createPixelTexture(
      (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
        g.addColorStop(0, 'rgba(180, 200, 235, 0.28)');
        g.addColorStop(0.5, 'rgba(130, 155, 200, 0.08)');
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      },
      32,
      32,
    );
    this._sharedTextures.push(haloTex);

    const haloGeo = new THREE.PlaneGeometry(14, 14);
    const haloMat = new THREE.MeshBasicMaterial({
      map: haloTex,
      transparent: true,
      fog: false,
      depthWrite: false,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.position.set(16.2, 29.2, -46.5);
    haloMesh.lookAt(0, 1.6, 0);
    haloMesh.renderOrder = -11;
    this._skyGroup.add(haloMesh);

    // Sparse crisp stars across the upper night sky dome
    const starCount = 150;
    const starPositions = new Float32Array(starCount * 3);
    const rand = mulberry32(771998);
    for (let i = 0; i < starCount; i++) {
      const theta = rand() * Math.PI * 2;
      // Keep stars strictly above the tree-line horizon (elevation 18°..85°)
      const elev = 0.32 + rand() * 1.15;
      const dist = 52;
      starPositions[i * 3] = Math.cos(theta) * Math.cos(elev) * dist;
      starPositions[i * 3 + 1] = Math.sin(elev) * dist;
      starPositions[i * 3 + 2] = Math.sin(theta) * Math.cos(elev) * dist;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xcbd8f0,
      size: 0.42,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.65,
      fog: false,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    stars.renderOrder = -12;
    this._skyGroup.add(stars);

    this._sharedGeometries.push(moonGeo, haloGeo, starGeo);
    this._sharedMaterials.push(moonMat, haloMat, starMat);
    this._scene.add(this._skyGroup);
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

      // GDD creepy detail: occasional pine trunk with the same pale scratch mark
      if (trees.length === 2 && rand() < 0.45) {
        const scratch = new THREE.Mesh(this._scratchGeo, this._cutWoodMat);
        scratch.position.set(0.32, 1.45, 0.14);
        scratch.rotation.z = 0.35;
        mesh.add(scratch);
      }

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

    // Add environmental details: snow-dusted boulders, chopped stumps, fallen logs, snow drifts & dead tufts
    for (let i = 0; i < 4; i++) {
      const rx = baseWorldX + (rand() - 0.5) * (CHUNK_SIZE - 3);
      const rz = baseWorldZ + (rand() - 0.5) * (CHUNK_SIZE - 3);
      if (Math.hypot(rx, rz) < SPAWN_CLEAR_RADIUS) continue;
      const rock = new THREE.Mesh(this._rockGeo, this._rockMat);
      rock.position.set(rx, 0.16, rz);
      rock.rotation.set(rand() * 2, rand() * 3, rand() * 2);
      rock.scale.set(0.7 + rand() * 0.8, 0.45 + rand() * 0.45, 0.7 + rand() * 0.8);
      group.add(rock);
    }

    for (let i = 0; i < 2; i++) {
      const sx = baseWorldX + (rand() - 0.5) * (CHUNK_SIZE - 4);
      const sz = baseWorldZ + (rand() - 0.5) * (CHUNK_SIZE - 4);
      if (Math.hypot(sx, sz) < SPAWN_CLEAR_RADIUS) continue;
      const stump = new THREE.Group();
      stump.add(new THREE.Mesh(this._stumpGeo, this._barkMat));
      stump.add(new THREE.Mesh(this._stumpTopGeo, this._cutWoodMat));
      stump.position.set(sx, 0, sz);
      stump.rotation.y = rand() * Math.PI * 2;
      group.add(stump);
    }

    // Fallen snow-dusted log
    const lx = baseWorldX + (rand() - 0.5) * (CHUNK_SIZE - 5);
    const lz = baseWorldZ + (rand() - 0.5) * (CHUNK_SIZE - 5);
    if (Math.hypot(lx, lz) >= SPAWN_CLEAR_RADIUS) {
      const log = new THREE.Mesh(this._fallenLogGeo, this._barkMat);
      log.position.set(lx, 0, lz);
      log.rotation.y = rand() * Math.PI * 2;
      group.add(log);
    }

    // Low snow drift mounds
    for (let i = 0; i < 3; i++) {
      const mx = baseWorldX + (rand() - 0.5) * (CHUNK_SIZE - 4);
      const mz = baseWorldZ + (rand() - 0.5) * (CHUNK_SIZE - 4);
      const mound = new THREE.Mesh(this._snowMoundGeo, this._snowCapMat);
      mound.position.set(mx, 0, mz);
      mound.scale.set(0.9 + rand() * 0.9, 0.7 + rand() * 0.7, 0.9 + rand() * 0.9);
      group.add(mound);
    }

    // Sparse dead winter grass tufts
    for (let i = 0; i < 7; i++) {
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

    // Keep distant moon & stars anchored around the player's horizontal position
    if (this._skyGroup) {
      this._skyGroup.position.set(playerX, 0, playerZ);
    }

    // Update drifting 3D snow particles centered around the player
    if (this._snowPoints && dt > 0) {
      this._snowPoints.position.set(playerX, 0, playerZ);
      const posAttr = this._snowPoints.geometry.getAttribute('position');
      for (let i = 0; i < posAttr.count; i++) {
        let y = posAttr.getY(i) - dt * (1.1 + (i % 5) * 0.16);
        let x = posAttr.getX(i) + Math.sin(y * 1.3 + i) * dt * 0.25;
        if (y < 0.05) y = 9.2;
        if (x > 14) x = -14;
        if (x < -14) x = 14;
        posAttr.setXY(i, x, y);
      }
      posAttr.needsUpdate = true;
    }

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
    if (this._snowPoints) {
      this._scene.remove(this._snowPoints);
    }
    if (this._skyGroup) {
      this._scene.remove(this._skyGroup);
    }
    for (const geo of this._sharedGeometries) geo.dispose();
    for (const mat of this._sharedMaterials) mat.dispose();
    for (const tex of this._sharedTextures) tex.dispose();
  }
}
