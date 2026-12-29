import * as THREE from 'three';

const STORAGE_KEY = 'nico_campsite_v1';
const GRID_SIZE = 48;

// Designated optional campsite area outside the locked cabin (existing world coords)
export const CAMPSITE_BOUNDS = {
  minX: 900,
  maxX: 1980,
  minY: 615,
  maxY: 1180,
};

export const DECOR_CATALOG = [
  {
    type: 'wooden_bench',
    name: 'Wooden Bench',
    cost: 3,
    minDay: 1,
    icon: '/assets/2d/sprites/deco_bench.png',
    scale: 2.8,
    desc: 'Sit and rest by the fire',
  },
  {
    type: 'wooden_table',
    name: 'Wooden Table',
    cost: 4,
    minDay: 1,
    icon: '/assets/2d/sprites/deco_table.png',
    scale: 2.8,
    desc: 'A cozy campsite table',
  },
  {
    type: 'wooden_sign',
    name: 'Wooden Sign',
    cost: 2,
    minDay: 1,
    icon: '/assets/2d/sprites/deco_sign.png',
    scale: 2.7,
    desc: 'Decorative campsite sign',
  },
  {
    type: 'snowman',
    name: 'Snowman',
    cost: 2,
    minDay: 2,
    icon: '/assets/2d/sprites/snowman.png',
    scale: 0.72,
    desc: 'Extra winter friend',
  },
  {
    type: 'lantern',
    name: 'Lantern',
    cost: 2,
    minDay: 3,
    icon: '/assets/2d/sprites/deco_lantern_lit.png',
    scale: 2.8,
    desc: 'Toggleable warm light',
  },
  {
    type: 'birdhouse',
    name: 'Birdhouse',
    cost: 3,
    minDay: 3,
    icon: '/assets/2d/sprites/deco_birdhouse.png',
    scale: 2.8,
    desc: 'Attracts winter birds',
  },
];

/**
 * Modular Optional Campsite Decoration System for Phase 1 (Days 1–4).
 * Extends the existing 2D Three.js scene, camera, interaction, and update loop
 * without altering any mandatory Day 1–4 progression or firewood requirements.
 */
export class CampsiteDecor {
  constructor(deps) {
    this._scene = deps.scene;
    this._camera = deps.camera;
    this._canvas = deps.canvas;
    this._rootEl = deps.rootEl;
    this._state = deps.state;
    this._maps = deps.maps;
    this._isBlocked = deps.isBlocked;
    this._mandatoryKeepouts = deps.mandatoryKeepouts || [];
    this._setMessage = deps.setMessage;
    this._showInspect = deps.showInspect;
    this._playPickup = deps.playPickup;
    this._spawnBurst = deps.spawnBurst;
    this._isMobile = Boolean(deps.isMobile);

    this.active = false;
    this.selectedType = 'wooden_bench';
    this.rotation = 0; // 0, 90, 180, 270
    this.sittingOn = null;
    this.craftWood = 3; // Separate optional crafting wood (never consumes mandatory firewood!)

    this._items = []; // Placed decoration runtime records
    this._previewPos = { x: 1440, y: 816 };
    this._previewValid = false;
    this._hasMousePos = false;
    this._disposed = false;
    this._tutorialShown = false;

    this._buildTextures = {
      wooden_bench: {
        0: this._maps.decoBench0,
        90: this._maps.decoBench90,
        180: this._maps.decoBench180,
        270: this._maps.decoBench270,
      },
      wooden_table: {
        0: this._maps.decoTable0,
        90: this._maps.decoTable90,
        180: this._maps.decoTable0,
        270: this._maps.decoTable90,
      },
      wooden_sign: {
        0: this._maps.decoSign0,
        90: this._maps.decoSign90,
        180: this._maps.decoSign180,
        270: this._maps.decoSign270,
      },
      snowman: this._maps.snowman,
      lantern: this._maps.decoLanternLit,
      lanternOff: this._maps.decoLanternOff,
      birdhouse: this._maps.decoBirdhouse,
    };

    // Soft radial warm glow texture for lit campsite lanterns
    this._glowTex = this._createGlowTexture();

    // Campsite boundary outline (only visible while Build Mode is open)
    this._zoneOutline = this._createZoneOutline();
    this._zoneOutline.visible = false;
    this._scene.add(this._zoneOutline);

    // Placement preview sprite mesh
    this._previewMesh = null;

    // Build Mode frosted UI drawer
    this._ui = this._createUI();
    this._rootEl.appendChild(this._ui);

    // Bind desktop pointer & mouse events on canvas
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onContextMenu = (e) => {
      if (this.active) {
        e.preventDefault();
        this.closeBuildMode();
      }
    };
    this._canvas.addEventListener('pointermove', this._onPointerMove);
    this._canvas.addEventListener('pointerdown', this._onPointerDown);
    this._canvas.addEventListener('contextmenu', this._onContextMenu);

    // Load persisted campsite decorations cleanly
    this._load();
    this._refreshUI();
  }

  _createGlowTexture() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(255, 214, 118, 0.72)');
    g.addColorStop(0.45, 'rgba(255, 168, 72, 0.28)');
    g.addColorStop(1, 'rgba(255, 150, 60, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _createZoneOutline() {
    const { minX, maxX, minY, maxY } = CAMPSITE_BOUNDS;
    const pts = [
      new THREE.Vector3(minX, -minY, 1.5),
      new THREE.Vector3(maxX, -minY, 1.5),
      new THREE.Vector3(maxX, -maxY, 1.5),
      new THREE.Vector3(minX, -maxY, 1.5),
      new THREE.Vector3(minX, -minY, 1.5),
    ];
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: 0x9ec8ff,
      transparent: true,
      opacity: 0.48,
      depthTest: false,
    });
    const line = new THREE.Line(geo, mat);
    line.renderOrder = 1500;
    return line;
  }

  _createUI() {
    const wrap = document.createElement('aside');
    wrap.className = 'build-panel hidden';
    wrap.setAttribute('aria-label', 'Campsite Build Mode');
    wrap.innerHTML = `
      <div class="build-panel__top">
        <span class="build-panel__title">CAMPSITE BUILD</span>
        <span class="build-panel__wood" data-craft-wood>Wood: 3</span>
      </div>
      <div class="build-panel__grid" data-build-grid></div>
      <div class="build-panel__footer">
        <span class="build-panel__hint" data-build-hint></span>
        <div class="build-panel__btns">
          <button type="button" class="build-act-btn" data-act="rotate">ROTATE [R]</button>
          <button type="button" class="build-act-btn build-act-btn--place" data-act="place">PLACE</button>
          <button type="button" class="build-act-btn" data-act="cancel">EXIT</button>
        </div>
      </div>
    `;

    wrap.querySelector('[data-act="rotate"]').addEventListener('click', (e) => {
      e.stopPropagation();
      this.rotateSelection();
    });
    wrap.querySelector('[data-act="place"]').addEventListener('click', (e) => {
      e.stopPropagation();
      this.placeSelected();
    });
    wrap.querySelector('[data-act="cancel"]').addEventListener('click', (e) => {
      e.stopPropagation();
      this.closeBuildMode();
    });
    return wrap;
  }

  addCraftWood(amount = 1) {
    this.craftWood = Math.min(99, this.craftWood + amount);
    this._save();
    this._refreshUI();
  }

  getCatalogDef(type) {
    return DECOR_CATALOG.find((d) => d.type === type) || DECOR_CATALOG[0];
  }

  isUnlocked(def) {
    return (this._state.day || 1) >= def.minDay;
  }

  toggleBuildMode() {
    if (this.active) this.closeBuildMode();
    else this.openBuildMode();
  }

  openBuildMode() {
    if (this._state.complete || this._state.tooCold || this._state.finished || this._state.fishing || this._state.minigame) {
      return;
    }
    this.standUp();
    this.active = true;
    this._zoneOutline.visible = true;
    this._ui.classList.remove('hidden');

    // Default preview right in front of Nico
    this._snapPreviewInFrontOfPlayer();
    this._rebuildPreviewMesh();
    this._refreshUI();

    if (!this._tutorialShown) {
      this._tutorialShown = true;
      this._setMessage(
        this._isMobile
          ? 'Walk to position decoration, then tap PLACE!'
          : 'Move mouse to position, Left-Click to place, R to rotate, B/Esc to exit.',
        3.6,
      );
    }
  }

  closeBuildMode() {
    if (!this.active) return;
    this.active = false;
    this._zoneOutline.visible = false;
    this._ui.classList.add('hidden');
    this._destroyPreviewMesh();
  }

  selectType(type) {
    const def = this.getCatalogDef(type);
    if (!this.isUnlocked(def)) return;
    this.selectedType = def.type;
    this.rotation = 0;
    if (this.active) this._rebuildPreviewMesh();
    this._refreshUI();
  }

  _getTextureFor(type, rotation = 0, lit = true) {
    if (type === 'lantern') {
      return lit ? this._buildTextures.lantern : this._buildTextures.lanternOff;
    }
    const entry = this._buildTextures[type];
    if (entry && !entry.isTexture) {
      const rot = ((Math.round(rotation / 90) * 90) % 360 + 360) % 360;
      return entry[rot] || entry[0];
    }
    return entry;
  }

  rotateSelection() {
    if (!this.active) return;
    this.rotation = (this.rotation + 90) % 360;
    this._rebuildPreviewMesh();
  }

  _snap(val) {
    return Math.round(val / GRID_SIZE) * GRID_SIZE;
  }

  _snapPreviewInFrontOfPlayer() {
    const p = this._state.player;
    const dirs = {
      up: [0, -72],
      down: [0, 72],
      left: [-72, 0],
      right: [72, 0],
    };
    const [ox, oy] = dirs[p.dir] || [0, 72];
    this._previewPos.x = this._snap(p.x + ox);
    this._previewPos.y = this._snap(p.y + 28 + oy);
  }

  _handlePointerMove(e) {
    if (!this.active || this._isMobile) return;
    const rect = this._canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    const worldX = this._camera.position.x + ndcX * ((this._camera.right - this._camera.left) * 0.5);
    const worldY = -this._camera.position.y - ndcY * ((this._camera.top - this._camera.bottom) * 0.5);

    this._hasMousePos = true;
    this._previewPos.x = this._snap(worldX);
    this._previewPos.y = this._snap(worldY);
  }

  _handlePointerDown(e) {
    if (!this.active || this._isMobile) return;
    if (e.button === 2) {
      e.preventDefault();
      this.closeBuildMode();
      return;
    }
    if (e.button === 0) {
      this._handlePointerMove(e);
      this.placeSelected();
    }
  }

  _isValidPlacement(x, y, def) {
    if (this.craftWood < def.cost) return false;
    // 1. Inside designated campsite bounds outside the cabin
    if (
      x < CAMPSITE_BOUNDS.minX ||
      x > CAMPSITE_BOUNDS.maxX ||
      y < CAMPSITE_BOUNDS.minY ||
      y > CAMPSITE_BOUNDS.maxY
    ) {
      return false;
    }
    // 2. Keep the central snow pathway from the cabin porch clear!
    if (x > 1355 && x < 1525 && y >= 580 && y <= 1180) return false;
    // 3. Must be walkable (not on cabin, fences, creek, or trees)
    if (this._isBlocked({ x, y }, false)) return false;
    // 3. Never overlap mandatory interaction stations or cabin porch path
    for (const [kx, ky, rad] of this._mandatoryKeepouts) {
      if (Math.hypot(x - kx, y - ky) < rad) return false;
    }
    // 4. Never overlap another placed decoration
    for (const item of this._items) {
      if (Math.hypot(x - item.x, y - item.y) < 58) return false;
    }
    return true;
  }

  _destroyPreviewMesh() {
    if (this._previewMesh) {
      this._scene.remove(this._previewMesh);
      this._previewMesh.geometry.dispose();
      this._previewMesh.material.dispose();
      this._previewMesh = null;
    }
  }

  _rebuildPreviewMesh() {
    this._destroyPreviewMesh();
    const def = this.getCatalogDef(this.selectedType);
    const tex = this._getTextureFor(def.type, this.rotation, true);
    if (!tex) return;
    const w = (tex.image?.naturalWidth || 32) * def.scale;
    const h = (tex.image?.naturalHeight || 32) * def.scale;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.68,
      color: 0x66ff88,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.renderOrder = 8700;
    this._scene.add(mesh);
    this._previewMesh = mesh;
    this._updatePreviewVisual();
  }

  _updatePreviewVisual() {
    if (!this._previewMesh) return;
    const def = this.getCatalogDef(this.selectedType);
    this._previewValid = this._isValidPlacement(this._previewPos.x, this._previewPos.y, def);
    this._previewMesh.position.set(this._previewPos.x, -(this._previewPos.y - 16), 3.6);
    const isDirectional = def.type === 'wooden_bench' || def.type === 'wooden_sign' || def.type === 'wooden_table';
    this._previewMesh.scale.x = !isDirectional && (this.rotation === 180 || this.rotation === 270) ? -1 : 1;
    this._previewMesh.rotation.z = 0;
    this._previewMesh.material.color.setHex(this._previewValid ? 0x6dff96 : 0xff6b6b);
  }

  placeSelected() {
    if (!this.active) return;
    const def = this.getCatalogDef(this.selectedType);
    if (this.craftWood < def.cost) {
      this._setMessage(`Need ${def.cost} Wood (gather or chop logs for Wood).`);
      return;
    }
    if (!this._isValidPlacement(this._previewPos.x, this._previewPos.y, def)) {
      this._setMessage('Cannot place here — stay inside the snowy campsite area.');
      return;
    }

    this.craftWood -= def.cost;
    const record = {
      id: `decoration_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      type: def.type,
      position: { x: this._previewPos.x, y: this._previewPos.y },
      rotation: this.rotation,
      lit: def.type === 'lantern',
    };
    this._spawnPlacedItem(record);
    this._save();
    this._playPickup();
    this._spawnBurst(record.position.x, record.position.y - 10, 0xffe2a8, 10);
    this._setMessage('Your campsite feels a little more like home.', 2.8);
    this._refreshUI();
  }

  _spawnPlacedItem(record) {
    const def = this.getCatalogDef(record.type);
    const tex = this._getTextureFor(record.type, record.rotation || 0, record.lit);
    if (!tex) return;

    const w = (tex.image?.naturalWidth || 32) * def.scale;
    const h = (tex.image?.naturalHeight || 32) * def.scale;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    const { x, y } = record.position;
    mesh.position.set(x, -(y - h * 0.28), 2.42 + y * 0.0005);
    mesh.renderOrder = 2000 + Math.round(y * 2);
    const isDirectional = def.type === 'wooden_bench' || def.type === 'wooden_sign' || def.type === 'wooden_table';
    mesh.scale.x = !isDirectional && (record.rotation === 180 || record.rotation === 270) ? -1 : 1;
    mesh.rotation.z = 0;
    this._scene.add(mesh);

    let glowMesh = null;
    if (record.type === 'lantern') {
      glowMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(170, 170),
        new THREE.MeshBasicMaterial({
          map: this._glowTex,
          transparent: true,
          opacity: record.lit ? 0.85 : 0,
          blending: THREE.AdditiveBlending,
          depthTest: false,
          depthWrite: false,
        }),
      );
      glowMesh.position.set(x + 8, -(y - 26), 2.38);
      glowMesh.renderOrder = 1995;
      glowMesh.visible = Boolean(record.lit);
      this._scene.add(glowMesh);
    }

    let birdMesh = null;
    if (record.type === 'birdhouse') {
      birdMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(10, 7),
        new THREE.MeshBasicMaterial({ color: 0x89c4f4, transparent: true, opacity: 0.92, depthTest: false }),
      );
      birdMesh.renderOrder = 8750;
      birdMesh.visible = false;
      this._scene.add(birdMesh);
    }

    this._items.push({
      ...record,
      x,
      y,
      mesh,
      glowMesh,
      birdMesh,
      birdPhase: Math.random() * 10,
    });
  }

  /** Returns optional [E] interaction candidate if Nico is standing next to a placed decoration */
  getInteractionCandidates() {
    if (this.active) return [];
    return this._items.map((item) => {
      let label = `Inspect ${this.getCatalogDef(item.type).name}`;
      if (item.type === 'wooden_bench') {
        label = this.sittingOn === item ? 'Stand up' : 'Sit on bench';
      } else if (item.type === 'lantern') {
        label = item.lit ? 'Turn off lantern' : 'Light lantern';
      } else if (item.type === 'wooden_sign') {
        label = 'Read campsite sign';
      } else if (item.type === 'wooden_table') {
        label = 'Check campsite table';
      }
      return { kind: 'decor', decorId: item.id, x: item.x, y: item.y, label };
    });
  }

  interactWith(decorId) {
    const item = this._items.find((d) => d.id === decorId);
    if (!item) return;

    if (item.type === 'wooden_bench') {
      if (this.sittingOn === item) {
        this.standUp();
      } else {
        this.sittingOn = item;
        this._state.player.x = item.x;
        this._state.player.y = item.y - 34;
        const dirMap = { 0: 'down', 90: 'right', 180: 'up', 270: 'left' };
        this._state.player.dir = dirMap[item.rotation || 0] || 'down';
        this._setMessage('Nico rests on the wooden bench. (Move or press E to stand)');
      }
      return;
    }

    if (item.type === 'lantern') {
      item.lit = !item.lit;
      item.mesh.material.map = item.lit ? this._buildTextures.lantern : this._buildTextures.lanternOff;
      item.mesh.material.needsUpdate = true;
      if (item.glowMesh) item.glowMesh.visible = item.lit;
      this._playPickup();
      this._save();
      this._setMessage(item.lit ? 'Warm lantern light glows across the snow.' : 'The campsite lantern goes dark.');
      return;
    }

    if (item.type === 'wooden_table') {
      this._showInspect('A sturdy wooden table outside the cabin. Room for two warm mugs.');
      return;
    }

    if (item.type === 'wooden_sign') {
      if (this._state.day === 4) {
        this._showInspect('"NICO\'S CAMP — STAY WARM." (...Did you write the back of this sign?)', true);
      } else {
        this._showInspect('"Nico\'s Cozy Camp — Keep the fire bright!"');
      }
      return;
    }

    if (item.type === 'birdhouse') {
      this._showInspect('A snug little birdhouse. A winter finch might stop by soon.');
      return;
    }

    if (item.type === 'snowman') {
      this._showInspect('A cheerful extra snowman keeping watch over Nico\'s camp.');
    }
  }

  standUp() {
    if (!this.sittingOn) return;
    this._state.player.y = this.sittingOn.y + 16;
    this.sittingOn = null;
  }

  /** Called every frame inside the existing 2D update loop (no extra RAF!) */
  update(delta, ambient) {
    if (this._disposed) return;

    // On mobile (or before desktop mouse moves), keep preview cleanly snapped in front of Nico
    if (this.active) {
      if (this._isMobile || !this._hasMousePos) {
        this._snapPreviewInFrontOfPlayer();
      }
      this._updatePreviewVisual();
    }

    // Subtle Day 4 narrative deterioration tint + animated lantern flicker & birdhouse visitor
    const dayTint = this._state.day === 4 ? 0.78 : 1.0;
    for (const item of this._items) {
      item.mesh.material.color.setRGB(dayTint, dayTint, Math.min(1, dayTint + 0.04));

      if (item.glowMesh && item.lit) {
        const flick = this._state.day === 4 ? (Math.sin(ambient * 17 + item.x) > -0.6 ? 0.72 : 0.22) : 0.78 + Math.sin(ambient * 4 + item.x) * 0.08;
        item.glowMesh.material.opacity = flick;
      }

      if (item.birdMesh) {
        const cycle = (ambient + item.birdPhase) % 9.0;
        const present = this._state.day < 4 && cycle < 3.6;
        item.birdMesh.visible = present;
        if (present) {
          const bx = item.x + Math.sin(cycle * 2.2) * 16;
          const by = item.y - 54 - Math.abs(Math.sin(cycle * 6.0)) * 7;
          item.birdMesh.position.set(bx, -by, 3.8);
        }
      }
    }
  }

  /** Called whenever a new Day starts so newly unlocked items appear in Build Mode */
  onDayChanged() {
    this._refreshUI();
  }

  _refreshUI() {
    const woodEl = this._ui.querySelector('[data-craft-wood]');
    if (woodEl) woodEl.textContent = `Wood: ${this.craftWood}`;

    const grid = this._ui.querySelector('[data-build-grid]');
    if (!grid) return;
    grid.innerHTML = '';

    for (const def of DECOR_CATALOG) {
      const unlocked = this.isUnlocked(def);
      const canAfford = this.craftWood >= def.cost;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'build-item';
      if (this.selectedType === def.type) card.classList.add('is-selected');
      if (!unlocked) card.classList.add('is-locked');
      else if (!canAfford) card.classList.add('is-poor');

      card.innerHTML = `
        <img src="${def.icon}" alt="${def.name}" />
        <span class="build-item__name">${def.name}</span>
        <span class="build-item__cost">${unlocked ? `${def.cost} Wood` : `Day ${def.minDay}`}</span>
      `;
      card.disabled = !unlocked;
      card.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectType(def.type);
      });
      grid.appendChild(card);
    }

    const activeDef = this.getCatalogDef(this.selectedType);
    const hintEl = this._ui.querySelector('[data-build-hint]');
    if (hintEl) {
      hintEl.textContent = this._isMobile
        ? `${activeDef.name} (${activeDef.cost} Wood) — Walk & tap PLACE`
        : `${activeDef.name} (${activeDef.cost} Wood) — Click snow to place · [R] Rotate · [B/Esc] Exit`;
    }
  }

  _save() {
    try {
      const payload = {
        craftWood: this.craftWood,
        campsiteDecorations: this._items.map((item) => ({
          id: item.id,
          type: item.type,
          position: { x: item.x, y: item.y },
          rotation: item.rotation || 0,
          lit: Boolean(item.lit),
        })),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }

  _load() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (typeof data.craftWood === 'number' && Number.isFinite(data.craftWood)) {
        this.craftWood = Math.max(0, Math.min(99, Math.floor(data.craftWood)));
      }
      if (Array.isArray(data.campsiteDecorations)) {
        const seen = new Set();
        let cleaned = false;
        for (const rec of data.campsiteDecorations) {
          if (!rec || !rec.id || seen.has(rec.id) || !rec.position) continue;
          // Auto-remove any previously placed decoration sitting in the middle of the main pathway
          if (rec.position.x > 1355 && rec.position.x < 1525 && rec.position.y >= 580 && rec.position.y <= 1180) {
            cleaned = true;
            continue;
          }
          seen.add(rec.id);
          this._spawnPlacedItem(rec);
        }
        if (cleaned) this._save();
      }
    } catch {
      // Ignore malformed storage
    }
  }

  dispose() {
    this._disposed = true;
    this.closeBuildMode();
    this._canvas.removeEventListener('pointermove', this._onPointerMove);
    this._canvas.removeEventListener('pointerdown', this._onPointerDown);
    this._canvas.removeEventListener('contextmenu', this._onContextMenu);

    this._scene.remove(this._zoneOutline);
    this._zoneOutline.geometry.dispose();
    this._zoneOutline.material.dispose();
    this._glowTex.dispose();

    for (const item of this._items) {
      this._scene.remove(item.mesh);
      item.mesh.geometry.dispose();
      item.mesh.material.dispose();
      if (item.glowMesh) {
        this._scene.remove(item.glowMesh);
        item.glowMesh.geometry.dispose();
        item.glowMesh.material.dispose();
      }
      if (item.birdMesh) {
        this._scene.remove(item.birdMesh);
        item.birdMesh.geometry.dispose();
        item.birdMesh.material.dispose();
      }
    }
    this._items = [];
    if (this._ui.parentElement) this._ui.parentElement.removeChild(this._ui);
  }
}
