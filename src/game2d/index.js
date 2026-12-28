import * as THREE from 'three';
import { eventBus } from '../core/EventBus.js';
import { settings } from '../core/Settings.js';

/**
 * Integrated 2D Top-Down Pixel Gameplay (Days 1–4, merged from `origin/2D`).
 *
 * Encapsulated into the shared lifecycle contract:
 *   - start2D(containerEl)
 *   - pause2D()
 *   - resume2D()
 *   - stop2D()
 *
 * Completing Day 4 (or pressing [5] to skip during testing) automatically emits
 * `game:triggerDay5` with the frozen 2D WebGL canvas so FreezeFoldTransition
 * folds the cozy clearing directly into Day 5's 3D PSX horror forest.
 */

const WORLD_W = 1800;
const WORLD_H = 960;
const SPEED = 220;
const FIRE_TIME = 19 * 60 + 35;
const FIRST_CHORE_TIME = 19 * 60 + 20;
const CHORE_STEP = 5;
const WOOD_NEED = 5;
const INTERACT_DISTANCE = 74;
const FISH_SPOT = { x: 410, y: 560 };
const FISH_TARGET = { x: 35, y: 610 };
const CHORES_BY_DAY = [
  ['rabbit', 'soup'],
  ['snowman', 'mitten'],
  ['decorate', 'fish'],
  [],
];
const ASSETS = '/assets/2d/sprites/';
const ENV = '/assets/2d/environments/';
const PIXEL_SCALE = 0.5;

const FOOTSTEP_FILES = Array.from({ length: 9 }, (_, i) =>
  `/assets/audio/sfx/snow_step_wet-${String(i + 1).padStart(2, '0')}.ogg`,
);

let session = null;

function create2DSession(containerEl) {
  const rootEl = document.createElement('main');
  rootEl.className = 'game2d-root';
  rootEl.setAttribute('aria-label', 'Nico and the Cozy Winter 2D');
  rootEl.innerHTML = `
    <canvas id="world"></canvas>
    <div id="night-tint" aria-hidden="true"></div>
    <div id="cabin-glow" class="scene-glow" aria-hidden="true"></div>
    <div id="fire-glow" class="scene-glow" aria-hidden="true"></div>
    <section class="hud-panel day-panel">
      <div id="day-time" class="day-time">DAY 1 · 7:15 PM</div>
      <div id="cold-label" class="cold-label">CHILLY 20%</div>
      <div class="cold-track"><div id="cold-fill"></div></div>
    </section>
    <section class="hud-panel chores-panel">
      <div class="panel-title">TODAY'S COZY CHORES</div>
      <div id="current-goal" class="current-goal"></div>
      <div id="wood-goal" class="wood-goal"></div>
      <div id="task-list" class="task-list"></div>
    </section>
    <section class="hud-panel inventory-panel">
      <img src="/assets/2d/sprites/firewood.svg" alt="" />
      <span id="inventory">WOOD 0/5 · FISH 0</span>
    </section>
    <div id="prompt" class="prompt"></div>
    <div id="day-fade" class="day-fade" aria-hidden="true"></div>
    <div id="result" class="result hidden"></div>
    <div id="load-error" class="load-error hidden"></div>
  `;
  containerEl.appendChild(rootEl);

  const el = {
    root: rootEl,
    canvas: rootEl.querySelector('#world'),
    dayTime: rootEl.querySelector('#day-time'),
    coldLabel: rootEl.querySelector('#cold-label'),
    coldFill: rootEl.querySelector('#cold-fill'),
    goal: rootEl.querySelector('#current-goal'),
    woodGoal: rootEl.querySelector('#wood-goal'),
    tasks: rootEl.querySelector('#task-list'),
    inventory: rootEl.querySelector('#inventory'),
    prompt: rootEl.querySelector('#prompt'),
    result: rootEl.querySelector('#result'),
    dayFade: rootEl.querySelector('#day-fade'),
    cabinGlow: rootEl.querySelector('#cabin-glow'),
    fireGlow: rootEl.querySelector('#fire-glow'),
    error: rootEl.querySelector('#load-error'),
  };

  // --- Audio (synced live with global Settings sliders) ---
  const bgm = new Audio('/assets/audio/bgm/BGM_Snow_Theme_Slowed_Loop.ogg');
  bgm.loop = true;
  bgm.preload = 'auto';
  const pickupSound = new Audio('/assets/audio/sfx/pop1.wav');
  pickupSound.preload = 'auto';

  let audioStarted = false;
  let paused = false;
  let disposed = false;
  let rafId = null;

  const applyVolumes = () => {
    const master = settings.get('masterVolume') ?? 0.8;
    const music = settings.get('musicVolume') ?? 0.65;
    const sfx = settings.get('sfxVolume') ?? 0.85;
    bgm.volume = Math.max(0, Math.min(1, master * music * 0.85));
    pickupSound.volume = Math.max(0, Math.min(1, master * sfx * 0.55));
  };
  applyVolumes();
  const unsubSettings = eventBus.on('settings:changed', applyVolumes);

  function startAudio() {
    if (audioStarted || paused || disposed) return;
    applyVolumes();
    bgm.play().then(() => {
      audioStarted = true;
    }).catch(() => {});
  }

  function playFootstep() {
    if (paused || disposed) return;
    const master = settings.get('masterVolume') ?? 0.8;
    const sfx = settings.get('sfxVolume') ?? 0.85;
    const sound = new Audio(FOOTSTEP_FILES[Math.floor(Math.random() * FOOTSTEP_FILES.length)]);
    sound.volume = Math.max(0, Math.min(1, master * sfx * 0.14));
    sound.play().catch(() => {});
  }

  function playPickup() {
    if (paused || disposed) return;
    const sound = pickupSound.cloneNode();
    sound.volume = pickupSound.volume;
    sound.play().catch(() => {});
  }

  // --- Three.js 2D Orthographic Pixel Renderer ---
  // preserveDrawingBuffer: true ensures FreezeFoldTransition can snapshot the exact final 2D frame!
  const renderer = new THREE.WebGLRenderer({
    canvas: el.canvas,
    antialias: false,
    alpha: false,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x0c1435, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const initialBounds = el.canvas.getBoundingClientRect();
  renderer.setSize(
    Math.max(1, Math.round(initialBounds.width * PIXEL_SCALE)),
    Math.max(1, Math.round(initialBounds.height * PIXEL_SCALE)),
    false,
  );

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-512, 512, 420, -420, 0.1, 2000);
  camera.position.set(512, -290, 1000);
  camera.lookAt(512, -290, 0);

  const loader = new THREE.TextureLoader();
  const textureCache = new Map();
  function texture(path) {
    if (!textureCache.has(path)) {
      textureCache.set(path, new Promise((resolve, reject) => {
        loader.load(
          path,
          (loaded) => {
            loaded.colorSpace = THREE.SRGBColorSpace;
            loaded.generateMipmaps = false;
            loaded.minFilter = THREE.NearestFilter;
            loaded.magFilter = THREE.NearestFilter;
            resolve(loaded);
          },
          undefined,
          reject,
        );
      }));
    }
    return textureCache.get(path);
  }

  function spriteMaterial(map) {
    return new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  function addSprite(map, x, y, scaleX, scaleY, z, order = 0) {
    const width = map.image.naturalWidth || map.image.width;
    const height = map.image.naturalHeight || map.image.height;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width * scaleX, height * scaleY),
      spriteMaterial(map),
    );
    mesh.position.set(x, -y, z);
    mesh.renderOrder = order;
    scene.add(mesh);
    return mesh;
  }

  const state = {
    day: 1,
    minute: 19 * 60 + 15,
    cold: 20,
    wood: 0,
    fishCaught: 0,
    chores: [],
    done: { rabbit: false, soup: false, table: false, snowman: false, mitten: false, decorate: false, fish: false, fire: false },
    complete: false,
    finished: false,
    tooCold: false,
    finishTimer: 0,
    message: '',
    messageTime: 0,
    fishing: false,
    fishWait: 0,
    fishWindow: 0,
    fishWillBite: false,
    castFrameTimer: 0,
    ambient: 0,
    elapsed: 0,
    footstepTimer: 0,
    player: { x: 512, y: 450, facing: 1, animation: 'idle', frame: 0, animTime: 0 },
    keys: new Set(),
    objects: {},
    logs: [],
    treeCanopies: [],
    waves: [],
    snow: [],
  };
  const objects = state.objects;

  function choreTime(name) {
    return FIRST_CHORE_TIME + Math.max(state.chores.indexOf(name), 0) * CHORE_STEP;
  }
  function choreDone(name) {
    if (name === 'mitten') return state.done.mitten === true;
    if (name === 'decorate') return state.done.decorate === true;
    return Boolean(state.done[name]);
  }
  function choreName(name) {
    return (
      {
        rabbit: 'Wave to the rabbit',
        soup: 'Make a pot of soup',
        snowman: 'Build a snowman',
        mitten: 'Find and put away the red mitten',
        decorate: 'Decorate the cabin',
        fish: 'Catch a fish',
      }[name] || name
    );
  }
  function woodNeed() { return state.day === 4 ? 1 : WOOD_NEED; }
  function woodName() { return state.day === 4 ? 'Collect the last log' : 'Gather firewood'; }
  function clockText(total) {
    const value = Math.floor(total) % 1440;
    const hour24 = Math.floor(value / 60);
    const hour = (hour24 % 12) || 12;
    return `${hour}:${String(value % 60).padStart(2, '0')} ${hour24 < 12 ? 'AM' : 'PM'}`;
  }
  function setMessage(message, duration = 2.5) {
    state.message = message;
    state.messageTime = duration;
  }
  function allChoresDone() { return state.chores.every(choreDone); }

  function finishDayIfReady() {
    if (!state.done.fire || !allChoresDone() || state.complete) return;
    state.complete = true;
    state.finishTimer = 0;
    showResult(
      `Day ${state.day} complete!\n${state.day === 4 ? 'The forest waits beyond the snow.' : 'Tomorrow brings new cozy chores.'}`,
    );
    setMessage('The day is complete. Nico is ready to rest.');
  }

  function currentGoal() {
    for (const chore of state.chores) {
      if (choreDone(chore)) continue;
      if (state.minute < choreTime(chore)) {
        if (state.wood < woodNeed()) return `Gather firewood before the next chore at ${clockText(choreTime(chore))}.`;
        return `Next chore begins at ${clockText(choreTime(chore))}.`;
      }
      return `${choreName(chore)}.`;
    }
    if (state.wood < woodNeed()) return `${woodName()}.`;
    if (state.minute < FIRE_TIME) return 'Wait until 7:35 PM to light the fire.';
    return 'Place the last log in the fireplace.';
  }

  function taskLine(text, done, available, unlock = '') {
    if (done) return `<span class="task done">✓ ${text}</span>`;
    if (!available) return `<span class="task locked">LOCKED ${unlock} · ${text}</span>`;
    return `<span class="task">○ ${text}</span>`;
  }

  function updateHud() {
    el.dayTime.textContent = `DAY ${state.finished ? 5 : state.day} · ${clockText(state.minute)}`;
    el.coldLabel.textContent = state.finished ? 'THE COZY DAYS ARE COMPLETE' : `CHILLY ${Math.round(state.cold)}%`;
    el.coldFill.style.width = `${state.cold}%`;
    el.goal.textContent = state.finished ? 'Day 5 begins in the forest.' : currentGoal();
    el.woodGoal.textContent = state.finished ? '' : `${woodName()}: ${state.wood} / ${woodNeed()}`;
    el.inventory.textContent = `WOOD ${state.wood}/${woodNeed()} · FISH ${state.fishCaught}`;

    const taskRows = [];
    if (!state.finished) {
      taskRows.push(taskLine(woodName(), state.wood >= woodNeed(), true));
      for (const chore of state.chores) {
        taskRows.push(taskLine(choreName(chore), choreDone(chore), state.minute >= choreTime(chore), clockText(choreTime(chore))));
      }
      const fireReady = state.wood >= woodNeed() && state.minute >= FIRE_TIME;
      taskRows.push(taskLine('Light the fireplace', state.done.fire, fireReady, '7:35 PM'));
    }
    el.tasks.innerHTML = taskRows.join('');

    const interaction = closestInteraction();
    if (state.fishing && state.fishWindow > 0) el.prompt.textContent = 'BITE! Press E to reel in!';
    else if (state.messageTime > 0) el.prompt.textContent = state.message;
    else if (state.fishing) el.prompt.textContent = 'Line in the water... wait for a bite.';
    else if (interaction && !state.complete && !state.tooCold) el.prompt.textContent = `E · ${interaction.label}`;
    else if (state.complete || state.tooCold || state.finished) el.prompt.textContent = '';
    else el.prompt.textContent = 'WASD Move · E Interact · Warm up by soup or fire · Esc Pause';

    const position = screenPosition(state.player.x, state.player.y);
    const dayBox = rootEl.querySelector('.day-panel').getBoundingClientRect();
    const choreBox = rootEl.querySelector('.chores-panel').getBoundingClientRect();
    const underHud = [dayBox, choreBox].some(
      (box) =>
        position.x >= box.left - 48 &&
        position.x <= box.right + 48 &&
        position.y >= box.top - 48 &&
        position.y <= box.bottom + 48,
    );
    rootEl.querySelectorAll('.hud-panel').forEach((panel) => panel.classList.toggle('panel-faded', underHud));
  }

  function worldViewport() {
    const bounds = el.canvas.getBoundingClientRect();
    const viewportHeight = Math.max(bounds.height, 1);
    const viewportWidth = Math.max(bounds.width, 1);
    const h = 840;
    const aspect = viewportWidth / viewportHeight;
    return { height: h, width: h * aspect, pixelWidth: viewportWidth, pixelHeight: viewportHeight };
  }

  function screenPosition(x, y) {
    const { width, height, pixelWidth, pixelHeight } = worldViewport();
    const camX = THREE.MathUtils.clamp(state.player.x, width / 2, WORLD_W - width / 2);
    const camY = THREE.MathUtils.clamp(state.player.y - 160, height / 2, WORLD_H - height / 2);
    return {
      x: ((x - (camX - width / 2)) * pixelWidth) / width,
      y: ((y - (camY - height / 2)) * pixelHeight) / height,
    };
  }

  function updateCamera() {
    const { width, height } = worldViewport();
    const camX = THREE.MathUtils.clamp(state.player.x, width / 2, WORLD_W - width / 2);
    const camY = THREE.MathUtils.clamp(state.player.y - 160, height / 2, WORLD_H - height / 2);
    camera.left = -width / 2;
    camera.right = width / 2;
    camera.top = height / 2;
    camera.bottom = -height / 2;
    camera.position.set(camX, -camY, 1000);
    camera.lookAt(camX, -camY, 0);
    camera.updateProjectionMatrix();
  }

  function isBlocked(point, includeLogs = true) {
    const { x, y } = point;
    if (x < 50 || x > 1750 || y < 315 || y > 910) return true;
    if (y >= 42 && y <= 160 && Math.abs(x - 512) < (y - 42) * 1.65) return true;
    if (x >= 350 && x <= 674 && y > 155 && y < 300) return true;
    if (x >= 626 && x <= 660 && y > 52 && y < 150) return true;
    if (y >= 228 && y <= 240 && ((x >= 230 && x <= 350) || (x >= 675 && x <= 825))) return true;
    if (x < 460 && y > 520 && y < 640) return true;

    const trees = [
      [850, 675, 48],
      [1605, 445, 38], [1740, 610, 38], [1615, 805, 36],
      [1100, 372, 46], [1280, 560, 42], [1455, 365, 42], [1150, 852, 36], [1345, 790, 40], [1460, 907, 36],
    ];
    if (trees.some(([tx, ty, radius]) => Math.hypot(x - tx, y - ty) < radius)) return true;
    const solid = [
      [196, 327, 18], [520, 370, 26], [620, 370, 24], [720, 370, 26],
      ...(objects.snowman?.visible ? [[838, 480, 30]] : []),
      ...(objects.snowPile?.visible ? [[834, 461, 26]] : []),
      ...(objects.mitten?.visible ? [[objects.mitten.position.x, -objects.mitten.position.y, 12]] : []),
      ...(objects.lostFound?.visible ? [[300, 470, 24]] : []),
      ...(objects.decor?.visible ? [[objects.decor.position.x, -objects.decor.position.y, 20]] : []),
      ...(includeLogs ? state.logs.filter((log) => log.visible).map((log) => [log.x, log.y, log.radius]) : []),
    ];
    return solid.some(([sx, sy, radius]) => Math.hypot(x - sx, y - sy) < radius);
  }

  function clearPickupPoint(candidate, occupied) {
    if (isBlocked(candidate, false)) return false;
    const keepouts = [
      [850, 675, 140],
      [1605, 445, 128], [1740, 610, 128], [1615, 805, 126],
      [1100, 372, 140], [1280, 560, 136], [1455, 365, 136], [1150, 852, 130], [1345, 790, 134], [1460, 907, 130],
    ];
    if (keepouts.some(([x, y, r]) => Math.hypot(candidate.x - x, candidate.y - y) < r)) return false;
    if (candidate.x > 330 && candidate.x < 690 && candidate.y < 390) return false;
    const stations = [[196, 327], [512, 318], [520, 370], [620, 370], [720, 370], [FISH_SPOT.x, FISH_SPOT.y]];
    if (stations.some(([x, y]) => Math.hypot(candidate.x - x, candidate.y - y) < 100)) return false;
    return occupied.every((point) => Math.hypot(candidate.x - point.x, candidate.y - point.y) >= 170);
  }

  function spawnLogs() {
    const needed = woodNeed();
    state.logs.forEach((log) => { log.visible = false; log.mesh.visible = false; });
    const occupied = [{ x: state.player.x, y: state.player.y }];
    for (let index = 0; index < needed; index++) {
      let spot = null;
      for (let attempt = 0; attempt < 700 && !spot; attempt++) {
        const candidate = { x: 75 + Math.random() * 1640, y: 315 + Math.random() * 565 };
        if (clearPickupPoint(candidate, occupied)) spot = candidate;
      }
      spot ||= { x: 770 + index * 120, y: 700 };
      const log = state.logs[index];
      log.x = spot.x;
      log.y = spot.y;
      log.scale = 0.62 + Math.random() * 0.36;
      log.radius = log.scale * 24;
      log.visible = true;
      log.mesh.visible = true;
      const baseW = (log.texture.image.naturalWidth || 180) * log.scale;
      const baseH = (log.texture.image.naturalHeight || 100) * log.scale;
      log.mesh.geometry.dispose();
      log.mesh.geometry = new THREE.PlaneGeometry(baseW, baseH);
      log.mesh.position.set(spot.x, -spot.y, 2 + spot.y * 0.001);
      log.mesh.renderOrder = 2000 + Math.round(spot.y * 2);
      log.mesh.rotation.z = (Math.random() - 0.5) * 0.18;
      occupied.push(spot);
    }
    if (state.day === 2 && !state.done.mitten) spawnMitten();
    if (state.day === 3 && !state.done.decorate) spawnDecor();
  }

  function spawnMitten() {
    objects.mitten.visible = false;
    let spot = null;
    for (let attempt = 0; attempt < 500 && !spot; attempt++) {
      const candidate = { x: 75 + Math.random() * 1640, y: 315 + Math.random() * 565 };
      if (isBlocked(candidate, false)) continue;
      if (Math.hypot(candidate.x - 300, candidate.y - 470) < 110) continue;
      if (state.logs.some((log) => log.visible && Math.hypot(candidate.x - log.x, candidate.y - log.y) < 110)) continue;
      spot = candidate;
    }
    if (!spot) spot = { x: 1180, y: 700 };
    objects.mitten.position.set(spot.x, -spot.y, 2.6 + spot.y * 0.001);
    objects.mitten.renderOrder = 2000 + Math.round(spot.y * 2);
    objects.mitten.visible = true;
  }

  function spawnDecor() {
    objects.decor.visible = false;
    let spot = null;
    const occupied = state.logs.filter((log) => log.visible).map((log) => ({ x: log.x, y: log.y }));
    for (let attempt = 0; attempt < 700 && !spot; attempt++) {
      const candidate = { x: 75 + Math.random() * 1640, y: 315 + Math.random() * 565 };
      if (!clearPickupPoint(candidate, occupied)) continue;
      spot = candidate;
    }
    if (!spot) spot = { x: 1180, y: 700 };
    objects.decor.position.set(spot.x, -spot.y, 2.6 + spot.y * 0.001);
    objects.decor.renderOrder = 2000 + Math.round(spot.y * 2);
    objects.decor.visible = state.day === 3 && state.done.decorate === false;
  }

  function closestInteraction() {
    const candidates = [];
    state.logs.forEach((log, index) => {
      if (log.visible) candidates.push({ kind: 'wood', index, x: log.x, y: log.y, label: 'Gather firewood' });
    });
    for (const chore of state.chores) {
      if (choreDone(chore)) continue;
      let pos;
      if (chore === 'rabbit') pos = { x: 196, y: 327 };
      else if (chore === 'soup') pos = { x: 620, y: 370 };
      else if (chore === 'snowman') pos = { x: 834, y: 461 };
      else if (chore === 'mitten') pos = state.done.mitten ? { x: 300, y: 470 } : { x: objects.mitten.position.x, y: -objects.mitten.position.y };
      else if (chore === 'decorate') {
        pos = state.done.decorate === 'found'
          ? { x: 512, y: 318 }
          : { x: objects.decor.position.x, y: -objects.decor.position.y };
      } else pos = FISH_SPOT;
      const unlocked = state.minute >= choreTime(chore);
      const label = chore === 'decorate' && state.done.decorate === 'found' ? 'Hang the decorations' : choreName(chore);
      candidates.push({ kind: chore, x: pos.x, y: pos.y, label: unlocked ? label : `${label} (at ${clockText(choreTime(chore))})` });
    }
    const fishingLabel = state.chores.includes('fish') && !state.done.fish ? 'Catch a fish' : 'Fish (optional)';
    candidates.push({ kind: 'fishing', x: FISH_SPOT.x, y: FISH_SPOT.y, label: fishingLabel });
    let fireLabel = state.done.fire ? 'The fireplace is lit' : 'Place the last log';
    if (state.wood < woodNeed()) fireLabel = `Gather ${woodNeed() - state.wood} more wood`;
    else if (state.minute < FIRE_TIME) fireLabel = 'Light the fire at 7:35 PM';
    if (!state.done.fire) candidates.push({ kind: 'fire', x: 520, y: 370, label: fireLabel });

    let nearest = null;
    let distance = INTERACT_DISTANCE;
    for (const item of candidates) {
      const next = Math.hypot(state.player.x - item.x, state.player.y - item.y);
      if (next <= distance) { nearest = item; distance = next; }
    }
    return nearest;
  }

  function animateNico(name, duration = 0.2) {
    state.player.animation = name;
    state.player.frame = 0;
    state.player.animTime = duration;
  }

  function interact() {
    if (state.fishing) {
      if (state.fishWindow > 0) {
        state.fishCaught++;
        playPickup();
        if (state.chores.includes('fish')) state.done.fish = true;
        state.fishing = false;
        state.fishWindow = 0;
        animateNico('idle');
        setMessage(`Nice catch! You have caught ${state.fishCaught} fish.`);
        finishDayIfReady();
      } else if (state.fishWait > 0) setMessage('The bobber is drifting. Wait for a bite!');
      return;
    }
    const item = closestInteraction();
    if (!item) { setMessage('Move closer to something to interact.'); return; }
    switch (item.kind) {
      case 'fishing':
        if (state.chores.includes('fish') && !state.done.fish && state.minute < choreTime('fish')) {
          setMessage(`Fishing time starts at ${clockText(choreTime('fish'))}.`);
          return;
        }
        state.fishing = true;
        state.fishWait = 2 + Math.random() * 3;
        state.fishWindow = 0;
        state.fishWillBite = Math.random() < 0.5;
        state.castFrameTimer = 0;
        state.player.facing = -1;
        animateNico('cast');
        setMessage('Cast your line... wait for the bobber to dip!');
        break;
      case 'wood': {
        const log = state.logs[item.index];
        log.visible = false;
        log.mesh.visible = false;
        state.wood++;
        playPickup();
        setMessage(`${woodName()} (${state.wood}/${woodNeed()}).`);
        break;
      }
      case 'rabbit':
        if (state.minute < choreTime('rabbit')) setMessage(`The rabbit chore starts at ${clockText(choreTime('rabbit'))}.`);
        else { state.done.rabbit = true; objects.rabbit.scale.x = -Math.abs(objects.rabbit.scale.x); setMessage('The rabbit waves back.'); }
        break;
      case 'soup':
        if (state.minute < choreTime('soup')) setMessage(`Soup time starts at ${clockText(choreTime('soup'))}.`);
        else { state.done.soup = true; objects.soup.material.color.setRGB(1.12, 1.04, 0.82); setMessage('Soup is simmering. Take a moment to warm up.'); }
        break;
      case 'snowman':
        if (state.minute < choreTime('snowman')) setMessage(`Build the snowman at ${clockText(choreTime('snowman'))}.`);
        else {
          state.done.snowman = true;
          objects.snowman.visible = true;
          objects.snowPile.visible = false;
          setMessage('Nico gives the snowman a carrot nose and a scarf.');
        }
        break;
      case 'mitten':
        if (state.minute < choreTime('mitten')) setMessage(`Look for the mitten at ${clockText(choreTime('mitten'))}.`);
        else if (!state.done.mitten) {
          state.done.mitten = 'found';
          objects.mitten.visible = false;
          objects.lostFound.visible = true;
          playPickup();
          setMessage('Nico finds a small red mitten in the snow.');
        } else {
          state.done.mitten = true;
          objects.lostFound.visible = false;
          setMessage('The mitten goes safely in the lost and found.');
        }
        break;
      case 'decorate':
        if (state.minute < choreTime('decorate')) setMessage(`Cabin decorating starts at ${clockText(choreTime('decorate'))}.`);
        else if (state.done.decorate !== 'found') {
          state.done.decorate = 'found';
          objects.decor.visible = false;
          playPickup();
          setMessage('Nico finds the cabin decorations. Bring them back to the cabin.');
        } else {
          state.done.decorate = true;
          objects.decor.visible = false;
          objects.garland.visible = true;
          setMessage('Nico hangs warm lights around the cabin.');
        }
        break;
      case 'fire':
        if (state.wood < woodNeed()) setMessage(`The fire needs ${woodNeed() - state.wood} more piece(s) of wood.`);
        else if (state.minute < FIRE_TIME) setMessage('The evening is not over yet. Light the fire at 7:35 PM.');
        else {
          state.done.fire = true;
          objects.fireplace.material.color.setRGB(1.35, 0.8, 0.55);
          setMessage(allChoresDone() ? 'Nico places the last log in the fireplace.' : 'The fire is lit. Finish the remaining cozy chores.');
        }
        break;
    }
    finishDayIfReady();
    updateHud();
  }

  function showResult(text) {
    el.result.textContent = text;
    el.result.classList.remove('hidden');
  }
  function hideResult() { el.result.classList.add('hidden'); }

  function resetDay() {
    state.minute = 19 * 60 + 15;
    state.cold = 20;
    state.wood = 0;
    state.done = { rabbit: false, soup: false, table: false, snowman: false, mitten: false, decorate: false, fish: false, fire: false };
    state.complete = false;
    state.tooCold = false;
    state.finishTimer = 0;
    state.fishing = false;
    state.fishWait = 0;
    state.fishWindow = 0;
    state.fishWillBite = false;
    state.message = '';
    state.messageTime = 0;
    state.player.x = 512;
    state.player.y = 450;
    animateNico('idle');
    objects.soup.material.color.setRGB(1, 1, 1);
    objects.fireplace.material.color.setRGB(1, 1, 1);
    objects.garland.visible = state.day === 3 && state.done.decorate === true;
    objects.decor.visible = state.day === 3 && state.done.decorate === false;
    objects.snowman.visible = state.day > 2;
    objects.snowPile.visible = state.day === 2;
    objects.mitten.visible = state.day === 2;
    objects.lostFound.visible = false;
    setDayProps();
    spawnLogs();
    hideResult();
    updateHud();
  }

  function nextDay() {
    if (state.day >= 4) {
      // Seamless handoff into Day 5 3D PSX Horror Forest via Freeze-and-Fold Transition!
      state.day = 5;
      state.finished = true;
      state.complete = false;
      bgm.pause();
      eventBus.emit('game:triggerDay5', { sourceCanvas: el.canvas });
      return;
    }
    state.day++;
    state.chores = CHORES_BY_DAY[state.day - 1];
    resetDay();
    setMessage('A fresh day, with new cozy chores!');
  }

  function updateFishing(delta) {
    if (!state.fishing) return;
    state.fishWait -= delta;
    state.castFrameTimer += delta;
    if (state.player.animation === 'cast' && state.castFrameTimer > 0.2) state.player.frame = 1;
    if (state.fishWait > 0) return;
    if (state.fishWindow > 0) {
      state.fishWindow -= delta;
      if (state.fishWindow <= 0) {
        state.fishing = false;
        state.fishWindow = 0;
        animateNico('idle');
        setMessage('The fish slipped away. Try another cast.');
      }
      return;
    }
    if (state.fishWillBite) {
      state.fishWindow = 3;
      setMessage('A fish is nibbling! Press E to reel it in!', 1.2);
    } else {
      state.fishing = false;
      animateNico('idle');
      setMessage('No bite this time. Try another cast.');
    }
  }

  function updatePlayer(delta) {
    const input = new THREE.Vector2(
      (state.keys.has('KeyD') || state.keys.has('ArrowRight') ? 1 : 0) - (state.keys.has('KeyA') || state.keys.has('ArrowLeft') ? 1 : 0),
      (state.keys.has('KeyS') || state.keys.has('ArrowDown') ? 1 : 0) - (state.keys.has('KeyW') || state.keys.has('ArrowUp') ? 1 : 0),
    );
    if (state.fishing) input.set(0, 0);
    if (input.lengthSq() > 0) {
      state.footstepTimer -= delta;
      if (state.footstepTimer <= 0) {
        playFootstep();
        state.footstepTimer = 0.34;
      }
      input.normalize();
      state.player.facing = input.x ? Math.sign(input.x) : state.player.facing;
      const dx = input.x * SPEED * delta;
      const dy = input.y * SPEED * delta;
      const next = { x: state.player.x + dx, y: state.player.y + dy };
      if (!isBlocked(next)) { state.player.x = next.x; state.player.y = next.y; }
      else {
        if (!isBlocked({ x: state.player.x + dx, y: state.player.y })) state.player.x += dx;
        if (!isBlocked({ x: state.player.x, y: state.player.y + dy })) state.player.y += dy;
      }
      if (!state.fishing && state.player.animation !== 'walk') animateNico('walk', 0.14);
      state.player.animTime -= delta;
      if (!state.fishing && state.player.animTime <= 0) {
        state.player.frame = 1 - state.player.frame;
        state.player.animTime = 0.14;
      }
    } else if (!state.fishing && state.player.animation !== 'idle') animateNico('idle');
    if (input.lengthSq() === 0) state.footstepTimer = 0;
  }

  function moveSprite(mesh, x, y, depth, order) {
    mesh.position.x = x;
    mesh.position.y = -y;
    mesh.position.z = depth;
    mesh.renderOrder = order;
  }

  function updateScene(delta) {
    state.ambient += delta;
    const player = state.player;
    const current =
      player.animation === 'walk'
        ? player.frame ? objects.nicoWalk2 : objects.nicoWalk1
        : player.animation === 'cast'
          ? player.frame ? objects.nicoCast2 : objects.nicoCast1
          : objects.nicoIdle;
    objects.nico.material.map = current.material.map;
    objects.nico.material.needsUpdate = true;
    const idlePulse = player.animation === 'idle' ? 1 + Math.sin(state.ambient * 2.8) * 0.018 : 1;
    const walkBounce = player.animation === 'walk' ? 1 + Math.sin(state.ambient * 18) * 0.035 : 1;
    objects.nico.scale.x = objects.nicoBaseX * player.facing * idlePulse;
    objects.nico.scale.y = objects.nicoBaseY * idlePulse * walkBounce;
    moveSprite(objects.nico, player.x, player.y, 2.5 + player.y * 0.001, 3000 + Math.round(player.y * 2));

    const cabinScreen = screenPosition(512, 220);
    const fireScreen = screenPosition(520, 370);
    el.cabinGlow.style.left = `${cabinScreen.x}px`;
    el.cabinGlow.style.top = `${cabinScreen.y}px`;
    el.fireGlow.style.left = `${fireScreen.x}px`;
    el.fireGlow.style.top = `${fireScreen.y}px`;

    objects.rabbit.position.y = -(327 + Math.sin(state.ambient * 2.3) * 3);
    objects.rabbit.rotation.z = Math.sin(state.ambient * 2.3) * 0.035;
    objects.snowman.position.y = -(480 + Math.sin(state.ambient * 1.5 + 1) * 1);
    objects.soup.scale.setScalar(1 + Math.sin(state.ambient * 2.4) * 0.025);
    objects.fireplace.scale.setScalar(1 + Math.sin(state.ambient * 17) * 0.035);

    if (objects.fishingLine && objects.fishingBobber) {
      const startX = player.x - 18;
      const startY = -(player.y - 69);
      const endX = FISH_TARGET.x;
      const endY = -FISH_TARGET.y;
      const positions = objects.fishingLine.geometry.attributes.position;
      positions.setXYZ(0, startX, startY, 3.4);
      positions.setXYZ(1, (startX + endX) * 0.5, (startY + endY) * 0.5 + 24, 3.4);
      positions.setXYZ(2, endX, endY, 3.4);
      positions.needsUpdate = true;
      objects.fishingLine.visible = state.fishing;
      objects.fishingBobber.position.set(endX, endY, 3.5);
      objects.fishingBobber.visible = state.fishing;
      objects.fishingBobber.scale.setScalar(state.fishWindow > 0 ? 1.35 + Math.sin(state.ambient * 14) * 0.2 : 1);
    }

    state.snow.forEach((flake) => {
      flake.y += flake.speed * delta;
      flake.x += Math.sin(state.ambient + flake.phase) * 7 * delta;
      if (flake.y > 960) { flake.y = 300; flake.x = Math.random() * WORLD_W; }
      flake.mesh.position.set(flake.x, -flake.y, 1.2);
    });

    for (const tree of state.treeCanopies) {
      const behind = player.x >= tree.left && player.x <= tree.right && player.y < tree.base;
      tree.mesh.visible = behind;
    }

    for (const wave of state.waves) {
      const positions = wave.geometry.attributes.position;
      for (let i = 0; i < wave.count; i++) {
        const x = -22 + i * 3.2;
        positions.setXYZ(i, x, Math.sin(x * 0.09 + state.ambient * 1.7 + wave.phase) * 3, 0);
      }
      positions.needsUpdate = true;
    }
    updateCamera();
  }

  function warmup(delta) {
    const nearSoup = Math.hypot(state.player.x - 620, state.player.y - 370) < 110;
    const nearFire = Math.hypot(state.player.x - 520, state.player.y - 370) < 140;
    state.cold = THREE.MathUtils.clamp(state.cold + (nearSoup || nearFire ? -2.5 : 0.75) * delta, 0, 100);
    if (state.cold >= 100 && !state.tooCold) {
      state.tooCold = true;
      state.fishing = false;
      animateNico('idle');
      showResult('Brr! Nico needs a warm-up.\nPress R to try this day again.');
    }
  }

  function advanceGame(delta) {
    state.elapsed += delta;
    state.messageTime = Math.max(0, state.messageTime - delta);
    if (state.complete) {
      state.finishTimer += delta;
      if (state.finishTimer >= 1) el.dayFade.classList.add('active');
      if (state.finishTimer >= 1.95) {
        nextDay();
        el.dayFade.classList.remove('active');
      }
    } else if (!state.finished && !state.tooCold) {
      state.minute += delta * 0.25;
      updateFishing(delta);
      updatePlayer(delta);
      warmup(delta);
    }
    updateHud();
  }

  function addWaterWaves() {
    const centers = [[65, 565], [170, 605], [290, 558], [360, 595]];
    for (let index = 0; index < centers.length; index++) {
      const [x, y] = centers[index];
      const positions = new Float32Array(15 * 3);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const material = new THREE.LineBasicMaterial({ color: 0xc7e8e0, transparent: true, opacity: 0.78 });
      const mesh = new THREE.Line(geometry, material);
      mesh.position.set(x, -y, 0.4);
      mesh.renderOrder = 4;
      scene.add(mesh);
      state.waves.push({ geometry, count: 15, phase: index * 1.3 });
    }
  }

  function addSnow() {
    for (let i = 0; i < 92; i++) {
      const radius = 2.8 + Math.random() * 2.1;
      const mesh = new THREE.Mesh(
        new THREE.CircleGeometry(radius, 9),
        new THREE.MeshBasicMaterial({ color: 0xfffdf5, transparent: true, opacity: 0.88 + Math.random() * 0.12, depthTest: false }),
      );
      const flake = { mesh, x: Math.random() * WORLD_W, y: 300 + Math.random() * 660, speed: 18 + Math.random() * 30, phase: Math.random() * 10 };
      mesh.position.set(flake.x, -flake.y, 1.2);
      mesh.renderOrder = 5;
      scene.add(mesh);
      state.snow.push(flake);
    }
  }

  async function createTreeCanopies() {
    const image = new Image();
    image.src = `${ENV}winter_tree_canopies.svg`;
    await image.decode();
    if (disposed) return;
    const regions = [
      [750, 490, 200, 220, 760, 940, 700],
      [1025, 230, 210, 230, 1035, 1225, 449],
      [1150, 430, 225, 215, 1165, 1370, 630], [1325, 245, 220, 205, 1335, 1540, 437],
      [1035, 745, 220, 205, 1040, 1260, 911], [1245, 675, 225, 195, 1255, 1475, 854],
      [1385, 810, 151, 150, 1395, 1535, 958],
    ];
    regions.forEach(([sx, sy, sw, sh, left, right, base]) => {
      const canvas = document.createElement('canvas');
      canvas.width = sw;
      canvas.height = sh;
      canvas.getContext('2d').drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), spriteMaterial(map));
      mesh.position.set(sx + sw / 2, -(sy + sh / 2), 8);
      mesh.renderOrder = 10000;
      mesh.visible = false;
      scene.add(mesh);
      state.treeCanopies.push({ mesh, left, right, base });
    });
  }

  function setDayProps() {
    const tint = state.day === 1 ? 1 : state.day === 2 ? 0.97 : state.day === 3 ? 0.91 : 0.78;
    objects.background.material.color.setRGB(tint, Math.min(1, tint + 0.025), Math.min(1, tint + 0.06));
    objects.snowman.visible = state.day > 2 || (state.day === 2 && state.done.snowman);
    objects.snowPile.visible = state.day === 2 && !state.done.snowman;
    objects.mitten.visible = state.day === 2 && !state.done.mitten;
    objects.lostFound.visible = state.day === 2 && state.done.mitten === 'found';
    objects.decor.visible = state.day === 3 && state.done.decorate === false;
    objects.garland.visible = state.day === 3 && state.done.decorate === true;
  }

  async function createWorld() {
    const yardBase = new THREE.Mesh(
      new THREE.PlaneGeometry(WORLD_W, WORLD_H),
      new THREE.MeshBasicMaterial({ color: 0xf1eddf, depthTest: false, depthWrite: false }),
    );
    yardBase.position.set(WORLD_W / 2, -WORLD_H / 2, -21);
    yardBase.renderOrder = -1;
    scene.add(yardBase);

    const env = await texture(`${ENV}winter_clearing.svg`);
    if (disposed) return;
    const background = addSprite(env, 1536 / 2, WORLD_H / 2, 1, 1, -20, 0);
    background.material.depthTest = false;
    objects.background = background;

    const distantTree = await texture(`${ENV}winter_distant_tree.svg`);
    const extension = await texture(`${ENV}winter_extension.svg`);
    if (disposed) return;
    addSprite(extension, 1668, WORLD_H / 2, 1, 1, -19, 0);

    const horizonTrees = [
      [60, 242, 0.64], [180, 231, 0.70], [300, 246, 0.62],
      [1540, 242, 0.60], [1670, 231, 0.68], [1760, 246, 0.60],
      [1605, 445, 0.98], [1740, 610, 0.96], [1615, 805, 0.88],
    ];
    for (const [x, y, scale] of horizonTrees) {
      addSprite(distantTree, x, y, scale, scale, -10, 1);
    }

    const files = {
      rabbit: 'rabbit.svg', firewood: 'firewood.svg', soup: 'soup_pot.svg', fireplace: 'fireplace.svg',
      bowls: 'two_bowls.svg', snowman: 'snowman.svg', snowPile: 'snow_pile.svg', mitten: 'mitten.svg',
      lostFound: 'lost_found.svg', garland: 'cabin_garland.svg', nicoIdle: 'nico.svg',
      nicoWalk1: 'nico_walk_1.svg', nicoWalk2: 'nico_walk_2.svg', nicoCast1: 'nico_cast_1.svg', nicoCast2: 'nico_cast_2.svg',
    };
    const maps = Object.fromEntries(
      await Promise.all(Object.entries(files).map(async ([key, file]) => [key, await texture(`${ASSETS}${file}`)])),
    );
    if (disposed) return;

    objects.rabbit = addSprite(maps.rabbit, 196, 327, 0.3, 0.3, 2.4, 2654);
    objects.fireplace = addSprite(maps.fireplace, 520, 370, 0.55, 0.55, 2.5, 2740);
    objects.soup = addSprite(maps.soup, 620, 370, 0.7, 0.7, 2.5, 2740);
    objects.table = addSprite(maps.bowls, 720, 370, 0.48, 0.48, 2.5, 2740);
    objects.snowman = addSprite(maps.snowman, 838, 422, 0.5, 0.5, 2.7, 2844);
    objects.snowPile = addSprite(maps.snowPile, 834, 461, 0.48, 0.48, 2.8, 2922);
    objects.mitten = addSprite(maps.mitten, 720, 430, 0.42, 0.42, 2.6, 2860);
    objects.lostFound = addSprite(maps.lostFound, 300, 470, 0.58, 0.58, 2.7, 2940);
    objects.decor = addSprite(maps.garland, 810, 365, 0.55, 0.55, 2.6, 2730);
    objects.garland = addSprite(maps.garland, 512, 158, 0.62, 0.62, 3.1, 2600);

    const fishingGeometry = new THREE.BufferGeometry();
    fishingGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    objects.fishingLine = new THREE.Line(fishingGeometry, new THREE.LineBasicMaterial({ color: 0x594d3e, depthTest: false }));
    objects.fishingLine.renderOrder = 3805;
    objects.fishingLine.visible = false;
    scene.add(objects.fishingLine);
    objects.fishingBobber = new THREE.Mesh(
      new THREE.CircleGeometry(7, 12),
      new THREE.MeshBasicMaterial({ color: 0xe6784d, depthTest: false }),
    );
    objects.fishingBobber.renderOrder = 3806;
    objects.fishingBobber.visible = false;
    scene.add(objects.fishingBobber);
    objects.decor.visible = false;
    objects.garland.visible = false;

    objects.nicoBaseY = 0.38;
    objects.nicoIdle = addSprite(maps.nicoIdle, 0, 0, 0.28, 0.38, 2.95, 3900);
    objects.nicoWalk1 = addSprite(maps.nicoWalk1, 0, 0, 0.28, 0.38, 2.95, 3900);
    objects.nicoWalk2 = addSprite(maps.nicoWalk2, 0, 0, 0.28, 0.38, 2.95, 3900);
    objects.nicoCast1 = addSprite(maps.nicoCast1, 0, 0, 0.28, 0.38, 2.95, 3900);
    objects.nicoCast2 = addSprite(maps.nicoCast2, 0, 0, 0.28, 0.38, 2.95, 3900);
    objects.nico = addSprite(maps.nicoIdle, 512, 450, 0.28, 0.38, 2.95, 3900);
    objects.nicoBaseY = objects.nico.scale.y;
    objects.nicoBaseX = objects.nico.scale.x;
    [objects.nicoIdle, objects.nicoWalk1, objects.nicoWalk2, objects.nicoCast1, objects.nicoCast2].forEach((mesh) => { mesh.visible = false; });
    objects.nico.visible = true;

    for (let i = 0; i < 5; i++) {
      const mesh = addSprite(maps.firewood, 0, 0, 0.8, 0.8, 2, 0);
      mesh.visible = false;
      state.logs.push({ mesh, texture: maps.firewood, x: 0, y: 0, scale: 0.8, radius: 20, visible: false });
    }

    state.chores = CHORES_BY_DAY[0];
    spawnLogs();
    setDayProps();
    addWaterWaves();
    addSnow();
    await createTreeCanopies();
    if (disposed) return;
    updateCamera();
    updateHud();
    startAudio();
  }

  const onResize = () => {
    if (disposed) return;
    const bounds = el.canvas.getBoundingClientRect();
    renderer.setSize(
      Math.max(1, Math.round(bounds.width * PIXEL_SCALE)),
      Math.max(1, Math.round(bounds.height * PIXEL_SCALE)),
      false,
    );
    updateCamera();
  };

  const onKeyDown = (event) => {
    if (paused || disposed) return;
    startAudio();
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
    state.keys.add(event.code);
    if (event.repeat) return;
    // Quick shortcut [5] to jump straight into Day 4 -> Day 5 Freeze-and-Fold Transition
    if (event.code === 'Digit5') {
      bgm.pause();
      eventBus.emit('game:triggerDay5', { sourceCanvas: el.canvas });
      return;
    }
    if (event.code === 'KeyE' && !state.complete && !state.tooCold && !state.finished) interact();
    if (event.code === 'KeyR' && state.tooCold) resetDay();
  };

  const onKeyUp = (event) => state.keys.delete(event.code);
  const onPointerDown = () => { if (!paused && !disposed) startAudio(); };
  const onBlur = () => state.keys.clear();

  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('blur', onBlur);

  let previous = performance.now();
  function frame(now) {
    if (disposed) return;
    rafId = requestAnimationFrame(frame);
    const delta = Math.min((now - previous) / 1000, 0.05);
    previous = now;
    if (!paused && objects.nico) {
      try {
        advanceGame(delta);
        updateScene(delta);
        renderer.render(scene, camera);
      } catch (error) {
        console.error('[2D] Three.js frame failed:', error);
        el.error.textContent = `Three.js frame failed: ${error.message}`;
        el.error.classList.remove('hidden');
      }
    }
  }

  createWorld()
    .then(() => {
      if (!disposed) {
        previous = performance.now();
        rafId = requestAnimationFrame(frame);
      }
    })
    .catch((error) => {
      if (disposed) return;
      console.error('[2D] Could not load 2D assets:', error);
      el.error.textContent = `Could not load the game assets: ${error.message}`;
      el.error.classList.remove('hidden');
    });

  return {
    pause() {
      paused = true;
      state.keys.clear();
      bgm.pause();
      rootEl.classList.add('is-paused-blur');
    },
    resume() {
      paused = false;
      previous = performance.now();
      rootEl.classList.remove('is-paused-blur');
      if (audioStarted && !state.finished) {
        bgm.play().catch(() => {});
      }
    },
    dispose() {
      disposed = true;
      paused = true;
      if (rafId) cancelAnimationFrame(rafId);
      unsubSettings?.();
      bgm.pause();
      bgm.src = '';
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('blur', onBlur);
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (obj.material.map) obj.material.map.dispose();
          obj.material.dispose();
        }
      });
      renderer.dispose();
      // Remove ONLY our own root element so FreezeFoldTransition canvas stays intact!
      if (rootEl.parentElement) {
        rootEl.parentElement.removeChild(rootEl);
      }
    },
  };
}

export function start2D(containerEl) {
  stop2D();
  session = create2DSession(containerEl);
}

export function pause2D() {
  session?.pause();
}

export function resume2D() {
  session?.resume();
}

export function stop2D() {
  session?.dispose();
  session = null;
}
