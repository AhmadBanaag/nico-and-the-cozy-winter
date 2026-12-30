import * as THREE from 'three';
import { eventBus } from '../core/EventBus.js';
import { settings } from '../core/Settings.js';
import { audioManager } from '../core/AudioManager.js';
import { mobileInput } from '../core/MobileInput.js';
import { CampsiteDecor } from './CampsiteDecor.js';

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

const WORLD_W = 2880;
const WORLD_H = 1620;
const SPEED = 250;
const FIRE_TIME = 19 * 60 + 35;
const FIRST_CHORE_TIME = 19 * 60 + 20;
const CHORE_STEP = 5;
const WOOD_NEED = 5;
const INTERACT_DISTANCE = 90;
const FISH_SPOT = { x: 745, y: 1118 };
const FISH_TARGET = { x: 585, y: 1255 };
const CABIN_POS = { x: 1440, y: 444, baseY: 576 };
const FIRE_POS = { x: 1245, y: 675 };
const SOUP_POS = { x: 1535, y: 685 };
const TABLE_POS = { x: 1735, y: 660 };
const RABBIT_POS = { x: 1075, y: 645 };
const SIGNPOST_POS = { x: 1032, y: 636 };
const STUMP_POS = { x: 1632, y: 654 };
const SNOWMAN_POS = { x: 1815, y: 765 };
const LOST_FOUND_POS = { x: 1015, y: 715 };
const GIRL_SHADOW_POS = { x: 1120, y: 1320 };
const CHORES_BY_DAY = [
  ['rabbit', 'soup'],
  ['snowman', 'mitten'],
  ['decorate', 'fish'],
  [],
];
const ASSETS = '/assets/2d/sprites/';
const ENV = '/assets/2d/environments/';
const PIXEL_SCALE = 1.0;

// Deterministic varied winter forest + dense interlocking double-row border wall
// Mixes all 4 approved tree variants (lush pine, tall spruce, wide pine, winter oak).
function buildForestTrees() {
  let seed = 13379;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pickKind = (allowOak = true) => {
    const r = rand();
    if (allowOak && r < 0.14) return 'oak';
    if (r < 0.44) return 'lush';
    if (r < 0.74) return 'tall';
    return 'wide';
  };
  const trees = [];
  const pushTree = (x, y, baseSc = 1.04, allowOak = true) => {
    const kind = pickKind(allowOak);
    const sc = baseSc * (0.94 + rand() * 0.16);
    trees.push({ x: Math.round(x), y: Math.round(y), sc, kind, flip: rand() < 0.5 });
  };

  // --- 1. DENSE DOUBLE-ROW BORDER WALL AROUND ALL 4 EDGES ---
  // North border (back row + staggered front row; keep cabin roof cleanly framed)
  for (let x = 20; x <= WORLD_W - 20; x += 118) {
    pushTree(x + (rand() - 0.5) * 32, 165 + (rand() - 0.5) * 26, 1.12, false);
  }
  for (let x = 75; x <= WORLD_W - 60; x += 136) {
    if (x > 1200 && x < 1680) continue; // Keep cabin facade unobstructed
    pushTree(x + (rand() - 0.5) * 30, 258 + (rand() - 0.5) * 24, 1.06, true);
  }

  // South border (double row; skip icy creek exit x=405..725 so no tree stands in water!)
  for (let x = 30; x <= WORLD_W - 30; x += 118) {
    if (x > 405 && x < 725) continue;
    pushTree(x + (rand() - 0.5) * 28, 1625 + (rand() - 0.5) * 22, 1.14, false);
  }
  for (let x = 85; x <= WORLD_W - 75; x += 142) {
    if (x > 390 && x < 745) continue;
    pushTree(x + (rand() - 0.5) * 30, 1522 + (rand() - 0.5) * 24, 1.06, true);
  }

  // West border (double row; skip icy creek entrance y=685..925!)
  for (let y = 265; y <= WORLD_H - 120; y += 114) {
    if (y > 685 && y < 925) continue;
    pushTree(38 + (rand() - 0.5) * 22, y + (rand() - 0.5) * 26, 1.12, false);
  }
  for (let y = 330; y <= WORLD_H - 180; y += 138) {
    if (y > 665 && y < 950) continue;
    pushTree(118 + (rand() - 0.5) * 24, y + (rand() - 0.5) * 28, 1.05, true);
  }

  // East border (full dense double row)
  for (let y = 265; y <= WORLD_H - 120; y += 114) {
    pushTree(WORLD_W - 38 + (rand() - 0.5) * 22, y + (rand() - 0.5) * 26, 1.12, false);
  }
  for (let y = 330; y <= WORLD_H - 180; y += 138) {
    pushTree(WORLD_W - 122 + (rand() - 0.5) * 24, y + (rand() - 0.5) * 28, 1.05, true);
  }

  // --- 2. INTERIOR WINTER GROVES (organic, varied, clear walking paths) ---
  const interior = [
    // Northern yard framing
    [290, 420, 1.04], [485, 435, 1.06], [690, 415, 1.02], [900, 435, 1.03],
    [1965, 425, 1.04], [2185, 410, 1.07], [2405, 430, 1.04], [2610, 425, 1.08],
    // West pine grove (across the bridges)
    [350, 585, 1.00], [545, 608, 1.02], [295, 1185, 1.03], [345, 1385, 1.06],
    // East pine woods (spacious clearing for firewood, red mitten & garland)
    [2085, 640, 1.04], [2350, 615, 1.02], [2585, 655, 1.06],
    [2145, 945, 1.03], [2465, 965, 1.07], [2245, 1185, 1.05],
    [2535, 1245, 1.06], [2065, 1375, 1.03], [2385, 1410, 1.06],
    // South forest trail framing (foreshadowing Day 5)
    [1085, 1020, 1.03], [1825, 1040, 1.05], [1165, 1265, 1.06], [1765, 1280, 1.04],
    [965, 1395, 1.07], [1310, 1410, 1.04], [1635, 1415, 1.05], [1915, 1405, 1.07],
  ];
  for (const [x, y, sc] of interior) {
    pushTree(x, y, sc, true);
  }
  return trees;
}
const FOREST_TREES = buildForestTrees();

// Modular Y-depth-sorted winter bushes (all 4 variants, strictly clear of bridges, creek & pathways)
const FOREST_BUSHES = [
  // Cabin yard & fence corners
  { x: 945, y: 655, kind: 'holly', sc: 1.05 },
  { x: 1905, y: 660, kind: 'holly', sc: 1.08 },
  { x: 1185, y: 745, kind: 'tuft', sc: 1.0 },
  { x: 1695, y: 765, kind: 'juniper', sc: 1.0 },
  { x: 1965, y: 745, kind: 'hedge', sc: 1.02 },
  // West creek banks & western pine grove
  { x: 245, y: 545, kind: 'juniper', sc: 1.05 },
  { x: 445, y: 645, kind: 'holly', sc: 1.0 },
  { x: 655, y: 665, kind: 'tuft', sc: 1.0 },
  { x: 235, y: 1025, kind: 'hedge', sc: 1.02 },
  { x: 240, y: 1275, kind: 'holly', sc: 1.06 },
  { x: 385, y: 1325, kind: 'tuft', sc: 1.0 },
  // East pine woods clearings
  { x: 2215, y: 655, kind: 'holly', sc: 1.06 },
  { x: 2465, y: 725, kind: 'juniper', sc: 1.04 },
  { x: 2040, y: 865, kind: 'tuft', sc: 1.0 },
  { x: 2345, y: 1035, kind: 'hedge', sc: 1.05 },
  { x: 2565, y: 1095, kind: 'holly', sc: 1.02 },
  { x: 2110, y: 1215, kind: 'juniper', sc: 1.04 },
  { x: 2425, y: 1315, kind: 'tuft', sc: 1.0 },
  // South forest trail edges
  { x: 965, y: 955, kind: 'juniper', sc: 1.02 },
  { x: 1685, y: 1125, kind: 'holly', sc: 1.04 },
  { x: 1065, y: 1225, kind: 'hedge', sc: 1.0 },
  { x: 1585, y: 1285, kind: 'tuft', sc: 1.0 },
  { x: 855, y: 1325, kind: 'holly', sc: 1.05 },
  { x: 1855, y: 1345, kind: 'juniper', sc: 1.04 },
];

const FOOTSTEP_FILES = Array.from({ length: 9 }, (_, i) =>
  `/assets/audio/sfx/snow_step_wet-${String(i + 1).padStart(2, '0')}.ogg`,
);

let session = null;

function create2DSession(containerEl, { playCutscene } = {}) {
  const rootEl = document.createElement('main');
  rootEl.className = 'game2d-root';
  rootEl.setAttribute('aria-label', 'Nico and the Cozy Winter 2D');
  rootEl.innerHTML = `
    <canvas id="world"></canvas>
    <div id="night-tint" aria-hidden="true"></div>
    <div id="cabin-glow" class="scene-glow" aria-hidden="true"></div>
    <div id="fire-glow" class="scene-glow" aria-hidden="true"></div>
    <section class="hud-panel day-panel">
      <div class="day-panel__row">
        <svg class="day-panel__flake" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M7.5 1h1v14h-1zM1 7.5h14v1H1zM3 3l10 10-.7.7L2.3 3.7zM13 3L3 13l-.7-.7 10-10z" fill="#b8c9e8"/>
        </svg>
        <div>
          <div id="day-num" class="day-num">Day 1</div>
          <div id="day-time" class="day-time">7:15 PM</div>
        </div>
      </div>
      <div class="cold-row">
        <span id="cold-label" class="cold-label">Chilly 20%</span>
      </div>
      <div class="cold-track"><div id="cold-fill"></div></div>
    </section>
    <section class="hud-panel chores-panel">
      <div class="panel-title">Current Goal:</div>
      <div id="current-goal" class="current-goal">◆ Gather firewood (0 / 5)</div>
      <div id="wood-goal" class="wood-goal"></div>
      <div id="task-list" class="task-list"></div>
    </section>
    <section class="hud-panel inventory-panel" aria-label="Inventory">
      <div class="inv-slot inv-slot--active">
        <img src="/assets/2d/sprites/firewood.png" alt="Firewood" />
        <span id="inventory" class="inv-count">0</span>
      </div>
      <div class="inv-slot" id="fish-slot">
        <img id="fish-icon" src="/assets/2d/sprites/fish.png" alt="Fish" class="hidden" />
        <span id="fish-count" class="inv-count"></span>
      </div>
      <div class="inv-slot" id="quest-slot">
        <img id="quest-icon" src="/assets/2d/sprites/button_eye.png" alt="Quest Item" class="hidden" />
        <span id="quest-count" class="inv-count"></span>
      </div>
      <div class="inv-slot"></div>
      <div class="inv-slot"></div>
      <button type="button" id="build-toggle-btn" class="inv-build-btn" title="Campsite Build Mode [B]">BUILD [B]</button>
    </section>
    <div id="minigame-panel" class="minigame-panel hidden">
      <div id="minigame-title" class="minigame-title"></div>
      <div class="minigame-track">
        <div id="minigame-zone" class="minigame-zone hidden"></div>
        <div id="minigame-fill" class="minigame-fill"></div>
        <div id="minigame-marker" class="minigame-marker hidden"></div>
      </div>
      <div id="minigame-progress-track" class="minigame-progress-track hidden">
        <div id="minigame-progress-fill" class="minigame-progress-fill"></div>
      </div>
      <div id="minigame-hint" class="minigame-hint"></div>
    </div>
    <div id="inspect-box" class="inspect-box hidden"></div>
    <div id="prompt" class="prompt"></div>
    <div class="crt-hud-scanlines" aria-hidden="true"></div>
    <div id="anomaly-flash" class="anomaly-flash hidden" aria-hidden="true">
      <img src="/assets/2d/anomalies/day3_flash.jpg" alt="" />
    </div>
    <div id="night1-guide" class="night1-guide hidden" role="dialog" aria-label="Night 1 Instructions">
      <div class="night1-guide__box">
        <div class="night1-guide__head">
          <span class="night1-guide__title">NIGHT 1 — INSTRUCTIONS</span>
          <span class="night1-guide__mode">${mobileInput.isMobile ? 'TOUCH CONTROLS' : 'KEYBOARD'}</span>
        </div>
        <p class="night1-guide__intro">
          Finish Nico's evening chores around the clearing, keep warm, and light the stone firepit to end the night.
        </p>
        <div class="night1-guide__list">
          <div class="night1-guide__item">
            <span class="night1-guide__key">${mobileInput.isMobile ? 'JOY' : 'WASD'}</span>
            <div class="night1-guide__desc">
              <strong>Move</strong>
              <span>Explore the yard and outer snowy woods.</span>
            </div>
          </div>
          <div class="night1-guide__item">
            <span class="night1-guide__key">${mobileInput.isMobile ? 'USE' : 'E'}</span>
            <div class="night1-guide__desc">
              <strong>Interact &amp; Chores</strong>
              <span>Hit inside the gold zone on timing bars.</span>
            </div>
          </div>
          <div class="night1-guide__item">
            <span class="night1-guide__key">${mobileInput.isMobile ? 'WARM' : 'H'}</span>
            <div class="night1-guide__desc">
              <strong>Warm Hands</strong>
              <span>Rub mittens anytime to lower Chilly.</span>
            </div>
          </div>
          <div class="night1-guide__item">
            <span class="night1-guide__key">${mobileInput.isMobile ? 'BUILD' : 'B'}</span>
            <div class="night1-guide__desc">
              <strong>Campsite (Optional)</strong>
              <span>Place wood decorations outside the cabin.</span>
            </div>
          </div>
        </div>
        <div class="night1-guide__foot">
          <span class="night1-guide__goal">Goal: Chores + 5 logs &rarr; Light the firepit</span>
          <button type="button" id="night1-guide-btn" class="night1-guide__btn">${mobileInput.isMobile ? 'TAP TO START' : 'GOT IT [E]'}</button>
        </div>
      </div>
    </div>
    <div id="day-fade" class="day-fade" aria-hidden="true"></div>
    <div id="result" class="result hidden"></div>
    <div id="load-error" class="load-error hidden"></div>
  `;
  containerEl.appendChild(rootEl);

  const el = {
    root: rootEl,
    canvas: rootEl.querySelector('#world'),
    dayNum: rootEl.querySelector('#day-num'),
    dayTime: rootEl.querySelector('#day-time'),
    coldLabel: rootEl.querySelector('#cold-label'),
    coldFill: rootEl.querySelector('#cold-fill'),
    goal: rootEl.querySelector('#current-goal'),
    woodGoal: rootEl.querySelector('#wood-goal'),
    tasks: rootEl.querySelector('#task-list'),
    inventory: rootEl.querySelector('#inventory'),
    fishIcon: rootEl.querySelector('#fish-icon'),
    fishCount: rootEl.querySelector('#fish-count'),
    questSlot: rootEl.querySelector('#quest-slot'),
    questIcon: rootEl.querySelector('#quest-icon'),
    questCount: rootEl.querySelector('#quest-count'),
    minigamePanel: rootEl.querySelector('#minigame-panel'),
    minigameTitle: rootEl.querySelector('#minigame-title'),
    minigameZone: rootEl.querySelector('#minigame-zone'),
    minigameFill: rootEl.querySelector('#minigame-fill'),
    minigameMarker: rootEl.querySelector('#minigame-marker'),
    minigameProgressTrack: rootEl.querySelector('#minigame-progress-track'),
    minigameProgressFill: rootEl.querySelector('#minigame-progress-fill'),
    minigameHint: rootEl.querySelector('#minigame-hint'),
    inspectBox: rootEl.querySelector('#inspect-box'),
    prompt: rootEl.querySelector('#prompt'),
    result: rootEl.querySelector('#result'),
    anomalyFlash: rootEl.querySelector('#anomaly-flash'),
    night1Guide: rootEl.querySelector('#night1-guide'),
    night1GuideBtn: rootEl.querySelector('#night1-guide-btn'),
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
  const jumpscareSound = new Audio('/assets/audio/jumpscare.mp3');
  jumpscareSound.preload = 'auto';
  let jumpscareRawBytes = null;
  let jumpscareBuffer = null;
  let jumpscareOnsetSec = 0;
  let activeJumpscareSrc = null;
  let anomalyFlashTimer = null;

  // Preload & decode jumpscare.mp3 via Web Audio so Day 3's flash hits at the exact loud onset (0ms delay!)
  function decodeJumpscareIfReady() {
    if (jumpscareBuffer || !jumpscareRawBytes) return;
    const ctx = audioManager.ctx;
    if (!ctx) return;
    const copy = jumpscareRawBytes.slice(0);
    ctx.decodeAudioData(
      copy,
      (decoded) => {
        jumpscareBuffer = decoded;
        const ch = decoded.getChannelData(0);
        const sr = decoded.sampleRate;
        let onsetSample = 0;
        for (let i = 0; i < ch.length; i++) {
          if (Math.abs(ch[i]) > 0.08) {
            onsetSample = Math.max(0, i - Math.floor(sr * 0.012));
            break;
          }
        }
        jumpscareOnsetSec = onsetSample / sr;
      },
      () => {},
    );
  }
  fetch('/assets/audio/jumpscare.mp3')
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .then((buf) => {
      if (!buf || disposed) return;
      jumpscareRawBytes = buf;
      decodeJumpscareIfReady();
    })
    .catch(() => {});

  let audioStarted = false;
  let paused = false;
  let cutsceneActive = false;
  let guideActive = false;
  let night1GuideShown = false;
  let disposed = false;
  let rafId = null;
  let campsite = null;

  function showNight1Guide() {
    if (night1GuideShown || disposed || !el.night1Guide) return;
    night1GuideShown = true;
    guideActive = true;
    state.keys.clear();
    el.night1Guide.classList.remove('hidden');
    eventBus.emit('ui:guideActive', { active: true });
  }

  function dismissNight1Guide() {
    if (!guideActive) return;
    guideActive = false;
    el.night1Guide?.classList.add('hidden');
    eventBus.emit('ui:guideActive', { active: false });
    previous = performance.now();
  }

  el.night1GuideBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    startAudio();
    dismissNight1Guide();
  });
  el.result?.addEventListener('click', (e) => {
    if (!state.tooCold || paused || disposed) return;
    e.stopPropagation();
    resetDay();
  });

  async function runDayCutscene(dayNum) {
    if (!playCutscene || disposed) return;
    cutsceneActive = true;
    state.keys.clear();
    bgm.pause();
    await playCutscene(dayNum);
    if (disposed) return;
    cutsceneActive = false;
    previous = performance.now();
    if (!paused) startAudio();
  }

  const applyVolumes = () => {
    const master = settings.get('masterVolume') ?? 0.8;
    const music = settings.get('musicVolume') ?? 0.65;
    const sfx = settings.get('sfxVolume') ?? 0.85;
    bgm.volume = Math.max(0, Math.min(1, master * music * 0.85));
    pickupSound.volume = Math.max(0, Math.min(1, master * sfx * 0.55));
    jumpscareSound.volume = Math.max(0, Math.min(1, master * sfx * 0.92));
  };
  applyVolumes();
  const unsubSettings = eventBus.on('settings:changed', applyVolumes);

  function startAudio() {
    if (paused || disposed) return;
    audioManager.unlock();
    decodeJumpscareIfReady();
    if (audioStarted) return;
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

  function stopDay3AnomalyFlash() {
    if (anomalyFlashTimer) {
      clearTimeout(anomalyFlashTimer);
      anomalyFlashTimer = null;
    }
    el.anomalyFlash?.classList.add('hidden');
    if (activeJumpscareSrc) {
      try { activeJumpscareSrc.stop(); } catch (_) {}
      try { activeJumpscareSrc.disconnect(); } catch (_) {}
      activeJumpscareSrc = null;
    }
    jumpscareSound.pause();
    jumpscareSound.currentTime = 0;
  }

  function maybeTriggerDay3FirstTaskFlash() {
    if (state.day !== 3 || state.day3FlashTriggered || paused || disposed) return;
    state.day3FlashTriggered = true;
    applyVolumes();
    audioManager.unlock();
    decodeJumpscareIfReady();
    el.anomalyFlash?.classList.remove('hidden');

    const flashDurationSec = 0.62;
    const ctx = audioManager.ctx;
    if (ctx && jumpscareBuffer && audioManager.sfxGain) {
      if (activeJumpscareSrc) {
        try { activeJumpscareSrc.stop(); } catch (_) {}
        activeJumpscareSrc = null;
      }
      const src = ctx.createBufferSource();
      src.buffer = jumpscareBuffer;
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(1.05, now);
      gain.gain.setValueAtTime(1.05, now + flashDurationSec - 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + flashDurationSec);
      src.connect(gain);
      gain.connect(audioManager.sfxGain);
      const maxPlay = Math.max(0.15, jumpscareBuffer.duration - jumpscareOnsetSec);
      src.start(now, jumpscareOnsetSec, Math.min(flashDurationSec + 0.04, maxPlay));
      activeJumpscareSrc = src;
      src.onended = () => {
        if (activeJumpscareSrc === src) activeJumpscareSrc = null;
      };
    } else {
      // Fallback if Web Audio buffer is still decoding
      try {
        jumpscareSound.currentTime = jumpscareOnsetSec > 0 ? jumpscareOnsetSec : 0.65;
      } catch (_) {
        jumpscareSound.currentTime = 0;
      }
      jumpscareSound.play().catch(() => {});
    }

    if (anomalyFlashTimer) clearTimeout(anomalyFlashTimer);
    anomalyFlashTimer = setTimeout(() => {
      anomalyFlashTimer = null;
      el.anomalyFlash?.classList.add('hidden');
      jumpscareSound.pause();
      jumpscareSound.currentTime = 0;
    }, Math.round(flashDurationSec * 1000));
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
  const initW = Math.max(1, Math.round(initialBounds.width * PIXEL_SCALE));
  const initH = Math.max(1, Math.round(initialBounds.height * PIXEL_SCALE));
  renderer.setSize(initW, initH, false);

  // Offscreen RenderTarget + Cylindrical CRT & Escalating VHS Post-Process Pass
  const rt = new THREE.WebGLRenderTarget(initW, initH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
  });
  const crtScene = new THREE.Scene();
  const crtCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const crtUniforms = {
    uTex: { value: rt.texture },
    uTime: { value: 0 },
    uCyl: { value: 0.14 },  // Preset 1: Subtle Cylindrical Arcade CRT curvature
    uVert: { value: 0.03 },
    uCa: { value: 0.0012 },
    uVhs: { value: 0.28 },  // Escalates smoothly Day 1 -> Day 4
    uResY: { value: initH },
  };
  const crtMaterial = new THREE.ShaderMaterial({
    uniforms: crtUniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      precision mediump float;
      varying vec2 vUv;
      uniform sampler2D uTex;
      uniform float uTime;
      uniform float uCyl;
      uniform float uVert;
      uniform float uCa;
      uniform float uVhs;
      uniform float uResY;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;

        // Subtle Cylindrical CRT glass projection
        vec2 warped = vec2(
          p.x * (1.0 + uCyl * (p.y * p.y) + 0.055 * (p.x * p.x)),
          p.y * (1.0 + uVert * (p.x * p.x) + 0.025 * (p.y * p.y))
        );

        // Rounded CRT glass bezel cutoff
        vec2 corner = max(abs(warped) - vec2(0.91), 0.0) / 0.088;
        if (abs(warped.x) > 0.996 || abs(warped.y) > 0.996 || dot(corner, corner) > 1.0) {
          gl_FragColor = vec4(0.025, 0.035, 0.065, 1.0);
          return;
        }

        vec2 uv = warped * 0.5 + 0.5;

        // Escalating VHS drifting tracking band + horizontal tape wobble
        float bandSpeed = 0.11 + uVhs * 0.07;
        float bandPos = fract(1.0 - uTime * bandSpeed);
        float bandDist = abs(uv.y - bandPos);
        float inBand = smoothstep(0.018 + uVhs * 0.008, 0.0, bandDist) * uVhs;
        uv.x += sin(uv.y * 130.0 + uTime * 24.0) * 0.0026 * inBand;

        // Subtle RGB chromatic split near curved horizontal edges
        float caShift = uCa * abs(p.x);
        float r = texture2D(uTex, vec2(clamp(uv.x + caShift, 0.0, 1.0), uv.y)).r;
        float g = texture2D(uTex, uv).g;
        float b = texture2D(uTex, vec2(clamp(uv.x - caShift, 0.0, 1.0), uv.y)).b;
        vec3 col = vec3(r, g, b);

        // Curved horizontal CRT scanlines
        float scanAmp = 0.085 + uVhs * 0.035;
        float scan = (1.0 - scanAmp) + scanAmp * sin(uv.y * max(240.0, uResY * 0.65) * 3.14159);
        col *= scan;

        // VHS tracking static snow + occasional faint horizontal static hairlines
        float snow = hash(vec2(floor(uv.x * 260.0), floor(uv.y * 220.0) + floor(uTime * 24.0)));
        col += vec3(0.11, 0.14, 0.19) * inBand * (0.38 + 0.62 * step(0.66, snow));
        float strayThresh = mix(0.9985, 0.9935, clamp(uVhs, 0.0, 1.0));
        float strayLine = step(strayThresh, hash(vec2(floor(uv.y * 240.0), floor(uTime * 16.0)))) * uVhs;
        col += vec3(0.09, 0.12, 0.17) * strayLine;

        // Gentle cylindrical tube edge vignette + faint glass sheen
        float vig = clamp(1.0 - 0.20 * (p.x * p.x) - 0.15 * (p.y * p.y), 0.35, 1.0);
        float sheen = max(0.0, 1.0 - dot(p + vec2(0.42, -0.52), p + vec2(0.42, -0.52)) * 1.45) * 0.038;
        col = col * vig + vec3(sheen, sheen * 1.04, sheen * 1.14);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const crtQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), crtMaterial);
  crtScene.add(crtQuad);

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
    fishTarget: { x: FISH_TARGET.x, y: FISH_TARGET.y },
    castFrameTimer: 0,
    ambient: 0,
    elapsed: 0,
    footstepTimer: 0,
    pickupTimer: 0,
    warmTimer: 0,
    warmCooldown: 0,
    warmParticleTimer: 0,
    rabbitWaveTimer: 0,
    rabbitPos: { x: RABBIT_POS.x, y: RABBIT_POS.y },
    minigame: null,
    inspectText: '',
    inspectTimer: 0,
    inspectEerie: false,
    eerieFootprintTimer: 4.5,
    stalkerVanished: false,
    girlShadowState: 'idle',
    girlShadowVanishTimer: 0,
    day3FlashTriggered: false,
    idleHintTimer: 0,
    glitchTiles: [],
    glitchTextures: [],
    player: { x: 1440, y: 690, dir: 'down', facing: 1, animation: 'idle', frame: 0, animTime: 0 },
    keys: new Set(),
    objects: {},
    logs: [],
    treeMeshes: [],
    treeCanopies: [],
    waves: [],
    creekFish: [],
    smoke: [],
    embers: [],
    bursts: [],
    snow: [],
    footprints: [],
    footstepSide: 1,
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
        mitten: 'Find and put away the loose button eye',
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
  function showInspect(text, eerie = false, duration = 3.6) {
    state.inspectText = text;
    state.inspectEerie = eerie;
    state.inspectTimer = duration;
  }
  function spawnBurst(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(6, 6),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false }),
      );
      mesh.position.set(x, -y, 4.2);
      mesh.renderOrder = 8900;
      scene.add(mesh);
      const ang = -Math.PI * (0.15 + Math.random() * 0.7);
      const spd = 65 + Math.random() * 95;
      state.bursts.push({
        mesh, x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        life: 0.55 + Math.random() * 0.3,
      });
    }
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
      if (chore === 'mitten' && state.done.mitten === 'found') {
        return 'Put the loose button eye in the Lost & Found.';
      }
      if (chore === 'decorate' && state.done.decorate === 'found') {
        return 'Hang the decorations on the cabin.';
      }
      return `${choreName(chore)}.`;
    }
    if (state.wood < woodNeed()) return `${woodName()} (woods or chopping stump).`;
    return 'Light the fireplace to warm the cabin.';
  }

  function taskLine(text, done, available, unlock = '') {
    if (done) return `<span class="task done">✓ ${text}</span>`;
    if (!available) return `<span class="task locked">LOCKED ${unlock} · ${text}</span>`;
    return `<span class="task">○ ${text}</span>`;
  }

  function updateHud() {
    el.dayNum.textContent = `Day ${state.finished ? 5 : state.day}`;
    el.dayTime.textContent = clockText(state.minute);
    el.coldLabel.textContent = state.finished
      ? 'Cozy days complete'
      : state.warmTimer > 0
        ? `Warming hands... ${Math.round(state.cold)}%`
        : state.cold >= 40
          ? `Chilly ${Math.round(state.cold)}% · [H] Warm`
          : `Chilly ${Math.round(state.cold)}%`;
    el.coldFill.style.width = `${state.cold}%`;
    el.goal.textContent = state.finished ? '◆ Day 5 begins in the forest.' : `◆ ${currentGoal()}`;
    el.woodGoal.textContent = state.finished ? '' : `${woodName()} (${state.wood} / ${woodNeed()})`;
    el.inventory.textContent = `${state.wood}`;
    if (el.fishIcon) el.fishIcon.classList.toggle('hidden', state.fishCaught <= 0);
    el.fishCount.textContent = state.fishCaught > 0 ? `${state.fishCaught}` : '';

    // Slot 3: Carried quest item (Day 2 Loose Button Eye or Day 3 Cabin Decorations)
    const carryingButton = state.day === 2 && state.done.mitten === 'found';
    const carryingDecor = state.day === 3 && state.done.decorate === 'found';
    if (el.questSlot && el.questIcon && el.questCount) {
      const hasQuestItem = carryingButton || carryingDecor;
      el.questSlot.classList.toggle('inv-slot--quest', hasQuestItem);
      el.questIcon.classList.toggle('hidden', !hasQuestItem);
      if (carryingButton) {
        if (!el.questIcon.src.endsWith('button_eye.png')) el.questIcon.src = '/assets/2d/sprites/button_eye.png';
        el.questIcon.alt = 'Loose Button Eye';
        el.questCount.textContent = '1';
      } else if (carryingDecor) {
        if (!el.questIcon.src.endsWith('cabin_garland.png')) el.questIcon.src = '/assets/2d/sprites/cabin_garland.png';
        el.questIcon.alt = 'Cabin Decorations';
        el.questCount.textContent = '1';
      } else {
        el.questCount.textContent = '';
      }
    }

    const taskRows = [];
    if (!state.finished) {
      taskRows.push(taskLine(woodName(), state.wood >= woodNeed(), true));
      for (const chore of state.chores) {
        taskRows.push(taskLine(choreName(chore), choreDone(chore), true));
      }
      const fireReady = state.wood >= woodNeed() && allChoresDone();
      taskRows.push(taskLine('Light the fireplace', state.done.fire, fireReady, 'Finish chores'));
    }
    el.tasks.innerHTML = taskRows.join('');

    if (state.minigame) {
      const mg = state.minigame;
      el.minigamePanel.classList.remove('hidden');
      const inCooldown = (mg.cooldown || 0) > 0;
      el.minigamePanel.classList.toggle('is-cooldown', inCooldown);
      el.minigameTitle.textContent = mg.title;
      el.minigameHint.textContent = inCooldown
        ? `${mg.missText || 'Missed! Recovering...'} (${mg.cooldown.toFixed(1)}s)`
        : mg.hint;
      const isTiming = mg.kind === 'chop' || mg.kind === 'soup' || mg.kind === 'snowman';
      const hasSeparateProgress = mg.kind === 'soup' || mg.kind === 'snowman';
      el.minigameZone.classList.toggle('hidden', !isTiming || inCooldown);
      el.minigameMarker.classList.toggle('hidden', !isTiming || inCooldown);
      if (isTiming) {
        el.minigameZone.style.left = `${(mg.zoneStart * 100).toFixed(1)}%`;
        el.minigameZone.style.width = `${(mg.zoneWidth * 100).toFixed(1)}%`;
        el.minigameMarker.style.left = `${Math.round(mg.pos * 100)}%`;
      }
      if (inCooldown) {
        const pct = Math.max(0, Math.min(100, (mg.cooldown / (mg.cooldownMax || 1)) * 100));
        el.minigameFill.style.width = `${Math.round(pct)}%`;
      } else {
        el.minigameFill.style.width = isTiming ? '0%' : `${Math.round((mg.fill || 0) * 100)}%`;
      }
      if (el.minigameProgressTrack && el.minigameProgressFill) {
        el.minigameProgressTrack.classList.toggle('hidden', !hasSeparateProgress);
        if (hasSeparateProgress) {
          el.minigameProgressFill.style.width = `${Math.round((mg.fill || 0) * 100)}%`;
        }
      }
    } else {
      el.minigamePanel.classList.add('hidden');
      el.minigamePanel.classList.remove('is-cooldown');
      el.minigameProgressTrack?.classList.add('hidden');
    }

    if (state.inspectTimer > 0 && state.inspectText) {
      el.inspectBox.textContent = state.inspectText;
      el.inspectBox.classList.toggle('is-eerie', state.inspectEerie);
      el.inspectBox.classList.remove('hidden');
    } else {
      el.inspectBox.classList.add('hidden');
    }

    const interaction = closestInteraction();
    let promptText = '';
    if (state.minigame) {
      const mg = state.minigame;
      promptText = (mg.cooldown || 0) > 0
        ? 'Recovering... wait a moment!'
        : mg.kind === 'fish'
          ? '[E] Tap fast to reel!'
          : '[E] Hit inside the gold zone! (ESC cancel)';
    }
    else if (state.fishing && state.fishWindow > 0) promptText = '[E] Reel in!';
    else if (state.messageTime > 0) promptText = state.message;
    else if (state.fishing) promptText = 'Line in the water... wait for a bite.';
    else if (interaction && !state.complete && !state.tooCold) promptText = `[E] ${interaction.label}`;

    if (promptText.startsWith('[E] ')) {
      el.prompt.innerHTML = `<span class="prompt-keycap">E</span>${promptText.slice(4)}`;
    } else {
      el.prompt.textContent = promptText;
    }
    el.prompt.classList.toggle('hidden', !promptText);
    rootEl.classList.toggle('is-build-open', Boolean(campsite?.active));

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
    const aspect = viewportWidth / viewportHeight;
    // Crisp 16-bit viewport zoom while smoothly scrolling across the 2880x1620 forest!
    const h = 880;
    const w = Math.min(WORLD_W, h * aspect);
    return { height: h, width: w, pixelWidth: viewportWidth, pixelHeight: viewportHeight };
  }

  function screenPosition(x, y) {
    const { width, height, pixelWidth, pixelHeight } = worldViewport();
    const camX = THREE.MathUtils.clamp(state.player.x, width / 2, WORLD_W - width / 2);
    const camY = THREE.MathUtils.clamp(state.player.y - 40, height / 2, WORLD_H - height / 2);
    return {
      x: ((x - (camX - width / 2)) * pixelWidth) / width,
      y: ((y - (camY - height / 2)) * pixelHeight) / height,
    };
  }

  function updateCamera() {
    const { width, height } = worldViewport();
    const camX = THREE.MathUtils.clamp(state.player.x, width / 2, WORLD_W - width / 2);
    const camY = THREE.MathUtils.clamp(state.player.y - 40, height / 2, WORLD_H - height / 2);
    camera.left = -width / 2;
    camera.right = width / 2;
    camera.top = height / 2;
    camera.bottom = -height / 2;
    camera.position.set(camX, -camY, 1000);
    camera.lookAt(camX, -camY, 0);
    camera.updateProjectionMatrix();
  }

  // Exact icy creek water polygon (3x scaled from winter_ground.png) -> ZERO invisible water walls!
  const CREEK_WATER_POLY = [
    [0, 738], [276, 750], [546, 774], [714, 804], [756, 894],
    [732, 1035], [696, 1275], [678, 1620],
    [444, 1620], [468, 1275], [492, 1002], [462, 906], [246, 888], [0, 870],
  ];

  function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1];
      const xj = poly[j][0], yj = poly[j][1];
      const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function isOnBridge(x, footY) {
    const onMainBridge = x >= 385 && x <= 805 && footY >= 1062 && footY <= 1182;
    const onNorthBridge = x >= 246 && x <= 354 && footY >= 700 && footY <= 942;
    return onMainBridge || onNorthBridge;
  }

  // Dynamic Riverbank Fishing: cast from ANY walkable bank along the creek (or either bridge)
  function findRiverCast(px, py) {
    const footY = py + 44;
    if (pointInPoly(px, footY, CREEK_WATER_POLY) && !isOnBridge(px, footY)) return null;
    let best = null;
    let bestDist = 112;
    for (let a = 0; a < 24; a++) {
      const ang = (a / 24) * Math.PI * 2;
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      for (let r = 28; r <= 108; r += 10) {
        const wx = px + dx * r;
        const wy = footY + dy * r;
        if (pointInPoly(wx, wy, CREEK_WATER_POLY) && !isOnBridge(wx, wy)) {
          if (r < bestDist) {
            bestDist = r;
            let tx = wx;
            let ty = wy;
            for (let extra = 20; extra <= 65; extra += 15) {
              const ex = px + dx * (r + extra);
              const ey = footY + dy * (r + extra);
              if (pointInPoly(ex, ey, CREEK_WATER_POLY) && !isOnBridge(ex, ey)) {
                tx = ex;
                ty = ey;
              }
            }
            best = { tx, ty, dx, dy };
          }
          break;
        }
      }
    }
    return best;
  }

  function isBlocked(point, includeLogs = true) {
    const { x, y } = point;
    // Check physical collisions at Nico's BOOTS (footY = y + 44), not his chest!
    const footY = includeLogs ? y + 44 : y;

    if (x < 145 || x > WORLD_W - 145 || footY < 295 || footY > WORLD_H - 115) return true;

    // Log cabin footprint (px x=428..532, y=138..196 -> world x=1284..1596, footY=414..592)
    if (x >= 1270 && x <= 1610 && footY > 400 && footY < 596) return true;

    // Fences flanking cabin yard (exact pixel-aligned footprints)
    if (footY >= 540 && footY <= 574 && ((x >= 1060 && x <= 1242) || (x >= 1640 && x <= 1836))) return true;
    if (footY >= 702 && footY <= 736 && x >= 1700 && x <= 1956) return true;

    // Icy creek water (exact polygon match!) — BOTH wooden bridges are 100% walkable!
    const onMainBridge = x >= 385 && x <= 805 && footY >= 1062 && footY <= 1182;
    const onNorthBridge = x >= 246 && x <= 354 && footY >= 700 && footY <= 942;
    if (!onMainBridge && !onNorthBridge && pointInPoly(x, footY, CREEK_WATER_POLY)) {
      return true;
    }

    // Individual depth-sorted winter tree trunks (exact trunk base at (tx, ty)!)
    for (const tree of FOREST_TREES) {
      const halfW = tree.kind === 'wide' ? 32 : tree.kind === 'tall' ? 23 : 27;
      if (Math.abs(x - tree.x) < halfW * tree.sc && Math.abs(footY - tree.y) < 22 * tree.sc) {
        return true;
      }
    }

    const solid = [
      [RABBIT_POS.x, RABBIT_POS.y + 20, 24],
      [FIRE_POS.x, FIRE_POS.y + 18, 34],
      [SOUP_POS.x, SOUP_POS.y + 18, 26],
      [TABLE_POS.x, TABLE_POS.y + 16, 30],
      ...(objects.snowman?.visible ? [[SNOWMAN_POS.x, SNOWMAN_POS.y + 52, 38]] : []),
      ...(objects.snowPile?.visible ? [[SNOWMAN_POS.x, SNOWMAN_POS.y + 42, 30]] : []),
      ...(objects.lostFound?.visible ? [[LOST_FOUND_POS.x, LOST_FOUND_POS.y + 20, 26]] : []),
    ];
    return solid.some(([sx, sy, radius]) => Math.hypot(x - sx, footY - sy) < radius);
  }

  function clearPickupPoint(candidate, occupied) {
    if (isBlocked(candidate, false)) return false;
    if (candidate.x < 240 || candidate.x > WORLD_W - 240 || candidate.y < 480 || candidate.y > WORLD_H - 220) return false;
    // Strict keepout around every winter tree trunk AND canopy silhouette so logs NEVER clip into trees!
    for (const tree of FOREST_TREES) {
      if (Math.hypot(candidate.x - tree.x, candidate.y - tree.y) < 135 * tree.sc) return false;
      if (Math.abs(candidate.x - tree.x) < 105 * tree.sc && candidate.y > tree.y - 220 * tree.sc && candidate.y < tree.y + 45) return false;
    }
    // Keep clear of all modular winter bushes
    if (FOREST_BUSHES.some((b) => Math.hypot(candidate.x - b.x, candidate.y - b.y) < 86)) return false;
    // Keep clear of both bridges
    if (candidate.x > 330 && candidate.x < 850 && candidate.y > 1010 && candidate.y < 1220) return false;
    if (candidate.x > 210 && candidate.x < 390 && candidate.y > 660 && candidate.y < 980) return false;
    const stations = [
      [RABBIT_POS.x, RABBIT_POS.y], [1440, 690], [FIRE_POS.x, FIRE_POS.y],
      [SOUP_POS.x, SOUP_POS.y], [TABLE_POS.x, TABLE_POS.y], [FISH_SPOT.x, FISH_SPOT.y],
      [SNOWMAN_POS.x, SNOWMAN_POS.y], [CABIN_POS.x, CABIN_POS.baseY],
    ];
    if (stations.some(([x, y]) => Math.hypot(candidate.x - x, candidate.y - y) < 120)) return false;
    return occupied.every((point) => Math.hypot(candidate.x - point.x, candidate.y - point.y) >= 195);
  }

  function spawnLogs() {
    const needed = woodNeed();
    state.logs.forEach((log) => { log.visible = false; log.mesh.visible = false; });
    const occupied = [{ x: state.player.x, y: state.player.y }];
    for (let index = 0; index < needed; index++) {
      let spot = null;
      for (let attempt = 0; attempt < 700 && !spot; attempt++) {
        // Spawn firewood logs naturally across the Cabin Yard + East/West/South outer woods!
        const candidate = { x: 220 + Math.random() * (WORLD_W - 440), y: 480 + Math.random() * (WORLD_H - 680) };
        if (clearPickupPoint(candidate, occupied)) spot = candidate;
      }
      spot ||= { x: 1180 + index * 150, y: 920 };
      const log = state.logs[index];
      log.x = spot.x;
      log.y = spot.y;
      log.scale = 2.6 + Math.random() * 0.5;
      log.radius = 22;
      log.visible = true;
      log.mesh.visible = true;
      const baseW = (log.texture.image.naturalWidth || 22) * log.scale;
      const baseH = (log.texture.image.naturalHeight || 16) * log.scale;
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
      const candidate = { x: 1850 + Math.random() * 750, y: 520 + Math.random() * 820 };
      if (!clearPickupPoint(candidate, [])) continue;
      spot = candidate;
    }
    if (!spot) spot = { x: 2180, y: 780 };
    objects.mitten.position.set(spot.x, -spot.y, 2.6 + spot.y * 0.001);
    objects.mitten.renderOrder = 2000 + Math.round(spot.y * 2);
    objects.mitten.visible = true;
  }

  function spawnDecor() {
    objects.decor.visible = false;
    let spot = null;
    const occupied = state.logs.filter((log) => log.visible).map((log) => ({ x: log.x, y: log.y }));
    for (let attempt = 0; attempt < 700 && !spot; attempt++) {
      const candidate = { x: 260 + Math.random() * (WORLD_W - 520), y: 520 + Math.random() * (WORLD_H - 720) };
      if (!clearPickupPoint(candidate, occupied)) continue;
      spot = candidate;
    }
    if (!spot) spot = { x: 2050, y: 760 };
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
      if (choreDone(chore) || chore === 'fish') continue;
      let pos;
      if (chore === 'rabbit') pos = state.rabbitPos;
      else if (chore === 'soup') pos = SOUP_POS;
      else if (chore === 'snowman') pos = SNOWMAN_POS;
      else if (chore === 'mitten') pos = state.done.mitten ? LOST_FOUND_POS : { x: objects.mitten.position.x, y: -objects.mitten.position.y };
      else if (chore === 'decorate') {
        pos = state.done.decorate === 'found'
          ? { x: CABIN_POS.x, y: CABIN_POS.baseY + 25 }
          : { x: objects.decor.position.x, y: -objects.decor.position.y };
      }
      if (!pos) continue;
      const label = chore === 'decorate' && state.done.decorate === 'found' ? 'Hang the decorations' : choreName(chore);
      candidates.push({ kind: chore, x: pos.x, y: pos.y, label });
    }
    if (state.wood < woodNeed()) {
      candidates.push({ kind: 'chop', x: STUMP_POS.x, y: STUMP_POS.y, label: 'Chop firewood at stump' });
    } else {
      candidates.push({ kind: 'chop', x: STUMP_POS.x, y: STUMP_POS.y, label: 'Chop craft wood at stump' });
    }
    const riverCast = findRiverCast(state.player.x, state.player.y);
    if (riverCast) {
      const fishingLabel = state.chores.includes('fish') && !state.done.fish ? 'Catch a fish' : 'Fish (optional)';
      // Slightly offset virtual distance so picking up a log right at Nico's feet still wins over fishing
      candidates.push({
        kind: 'fishing',
        x: state.player.x + riverCast.dx * 56,
        y: state.player.y + riverCast.dy * 56,
        cast: riverCast,
        label: fishingLabel,
      });
    }
    let fireLabel = state.done.fire ? 'The fireplace is lit' : 'Light the fireplace';
    if (state.wood < woodNeed()) fireLabel = `Gather ${woodNeed() - state.wood} more wood`;
    else if (!allChoresDone()) fireLabel = 'Finish chores before lighting fire';
    if (!state.done.fire) candidates.push({ kind: 'fire', x: FIRE_POS.x, y: FIRE_POS.y, label: fireLabel });

    // Optional placed campsite decorations (sit on bench, toggle lantern, read sign, etc.)
    if (campsite) {
      candidates.push(...campsite.getInteractionCandidates());
    }

    // Inspectable GDD story objects (Signpost, Two Bowls, Cabin Door)
    candidates.push({ kind: 'inspect_sign', x: SIGNPOST_POS.x, y: SIGNPOST_POS.y + 18, label: 'Read signpost' });
    candidates.push({ kind: 'inspect_bowls', x: TABLE_POS.x, y: TABLE_POS.y + 12, label: 'Check the two bowls' });
    candidates.push({ kind: 'inspect_cabin', x: CABIN_POS.x, y: CABIN_POS.baseY + 28, label: 'Check cabin door' });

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

  function startHandWarming() {
    if (state.complete || state.tooCold || state.finished || state.fishing || state.minigame || campsite?.active) return;
    if (state.warmTimer > 0) return;
    if (state.warmCooldown > 0) {
      setMessage(`Hands just warmed up — wait ${Math.ceil(state.warmCooldown)}s.`, 1.2);
      return;
    }
    campsite?.standUp();
    state.warmTimer = 1.5;
    state.warmCooldown = 2.6;
    state.warmParticleTimer = 0.1;
    state.player.dir = 'down';
    animateNico('warm', 0.12);
    setMessage('Nico rubs his mittens together to warm up...', 1.6);
  }

  function rollTimingRound(mg) {
    if (mg.kind === 'chop') {
      mg.zoneWidth = 0.17 + Math.random() * 0.08;
      mg.speed = 1.05 + Math.random() * 1.1;
    } else if (mg.kind === 'soup') {
      mg.zoneWidth = 0.22 + Math.random() * 0.09;
      mg.speed = 0.90 + Math.random() * 0.9;
    } else {
      mg.zoneWidth = 0.20 + Math.random() * 0.08;
      mg.speed = 1.00 + Math.random() * 0.95;
    }
    mg.zoneStart = 0.10 + Math.random() * (0.80 - mg.zoneWidth);
    const startLeft = Math.random() < 0.5;
    mg.pos = startLeft ? 0.02 : 0.98;
    mg.dir = startLeft ? 1 : -1;
  }

  function interact() {
    if (state.warmTimer > 0) return;
    state.idleHintTimer = 0;
    if (state.minigame) {
      const mg = state.minigame;
      if ((mg.cooldown || 0) > 0) return;
      const inZone = mg.pos >= mg.zoneStart && mg.pos <= (mg.zoneStart + mg.zoneWidth);
      if (mg.kind === 'chop') {
        if (inZone) {
          const needMore = state.wood < woodNeed();
          if (needMore) state.wood++;
          campsite?.addCraftWood(1);
          playPickup();
          spawnBurst(STUMP_POS.x, STUMP_POS.y - 10, 0x9c6844, 12);
          state.minigame = null;
          setMessage(
            needMore
              ? `Clean split! (${state.wood}/${woodNeed()} firewood, +1 Craft Wood)`
              : `Clean split! (+1 Craft Wood for Campsite Build [B])`,
          );
          if (needMore && state.wood >= woodNeed()) maybeTriggerDay3FirstTaskFlash();
        } else {
          mg.cooldown = 1.2;
          mg.cooldownMax = 1.2;
          mg.missText = 'Axe slipped! Recovering...';
          setMessage('The axe glanced off! Wait for recovery...', 1.2);
        }
        updateHud();
        return;
      }
      if (mg.kind === 'fish') {
        mg.fill = Math.min(1, mg.fill + 0.30);
        playPickup();
        spawnBurst(state.fishTarget.x, state.fishTarget.y, 0x9cc6ee, 7);
        if (mg.fill >= 1) {
          state.fishCaught++;
          if (state.chores.includes('fish')) {
            state.done.fish = true;
            state.minute += 5;
            maybeTriggerDay3FirstTaskFlash();
          }
          state.fishing = false;
          state.fishWindow = 0;
          state.minigame = null;
          animateNico('idle');
          setMessage(`Nice catch! Reeled in fish #${state.fishCaught}!`);
          finishDayIfReady();
        }
        updateHud();
        return;
      }
      if (mg.kind === 'soup') {
        if (inZone) {
          mg.fill = Math.min(1, mg.fill + 0.34);
          playPickup();
          spawnBurst(SOUP_POS.x, SOUP_POS.y - 16, 0xe8effa, 8);
          if (mg.fill >= 1) {
            state.done.soup = true;
            state.minute += 5;
            state.minigame = null;
            if (objects.soupSteamTex) {
              objects.soup.material.map = objects.soupSteamTex;
              objects.soup.material.needsUpdate = true;
            }
            setMessage('Warm soup is simmering! (Stand nearby to warm up)');
            showInspect('Two bowls wait on the table beside the pot. Always room for two.');
            finishDayIfReady();
          } else {
            rollTimingRound(mg);
          }
        } else {
          mg.cooldown = 1.0;
          mg.cooldownMax = 1.0;
          mg.missText = 'Splashed! Steady the ladle...';
        }
        updateHud();
        return;
      }
      if (mg.kind === 'snowman') {
        if (inZone) {
          mg.fill = Math.min(1, mg.fill + 0.34);
          playPickup();
          spawnBurst(SNOWMAN_POS.x, SNOWMAN_POS.y + 15, 0xeef5ff, 12);
          if (mg.fill >= 1) {
            state.done.snowman = true;
            state.minute += 5;
            state.minigame = null;
            objects.snowman.visible = true;
            objects.snowPile.visible = false;
            const smX = SNOWMAN_POS.x;
            const smY = SNOWMAN_POS.y + 52;
            const dx = state.player.x - smX;
            const dy = (state.player.y + 44) - smY;
            const dist = Math.hypot(dx, dy);
            if (dist < 52) {
              const nx = dist > 0.01 ? dx / dist : -1;
              const ny = dist > 0.01 ? dy / dist : 0;
              state.player.x = smX + nx * 54;
              state.player.y = smY + ny * 54 - 44;
            }
            setMessage('Nico gives the snowman a carrot nose and a scarf!');
            finishDayIfReady();
          } else {
            rollTimingRound(mg);
          }
        } else {
          mg.cooldown = 1.0;
          mg.cooldownMax = 1.0;
          mg.missText = 'Snow crumbled! Recovering...';
        }
        updateHud();
        return;
      }
    }

    if (state.fishing) {
      if (state.fishWindow > 0) {
        state.minigame = {
          kind: 'fish',
          fill: 0.28,
          title: 'FISH ON THE LINE!',
          hint: 'Tap [E] fast to reel it in!',
        };
        playPickup();
        spawnBurst(state.fishTarget.x, state.fishTarget.y, 0x9cc6ee, 10);
      } else if (state.fishWait > 0) {
        setMessage('The bobber is drifting. Wait for a bite!');
      }
      return;
    }
    const item = closestInteraction();
    if (!item) { setMessage('Move closer to something to interact.'); return; }
    switch (item.kind) {
      case 'decor':
        campsite?.interactWith(item.decorId);
        break;
      case 'chop': {
        const mg = {
          kind: 'chop',
          pos: 0.05,
          dir: 1,
          speed: 1.5,
          zoneStart: 0.35,
          zoneWidth: 0.22,
          cooldown: 0,
          cooldownMax: 1.2,
          fill: 0,
          title: 'CHOPPING STUMP',
          hint: 'Press [E] inside the gold zone!',
        };
        rollTimingRound(mg);
        state.minigame = mg;
        break;
      }
      case 'inspect_sign':
        if (state.day === 1) showInspect('"Stay close to home. Keep the fire going."');
        else if (state.day === 2) showInspect('"Stay close to home. The snow gets deep past the pines."');
        else if (state.day === 3) showInspect('"Stay close to home. Do not walk past the southern treeline."');
        else showInspect('"L E T   M E   I N ."', true, 4.2);
        break;
      case 'inspect_bowls':
        if (state.day === 1) showInspect('Two bowls set out for soup. Always room for two.');
        else if (state.day === 2) showInspect('The soup pot is always full, though the pantry is bare.');
        else showInspect('The second bowl sits empty. Why is the pot still full?', true);
        break;
      case 'inspect_cabin':
        if (state.day === 1) showInspect('A height chart hangs beside a door Nico never opens.');
        else if (state.day === 2) showInspect('The cabin is warm inside. One little door down the hall stays shut.');
        else if (state.day === 3) showInspect('Wait... the unused door briefly vanished from the wall.', true);
        else showInspect('The pantry is bare. Something scrapes an empty bowl inside.', true);
        break;
      case 'fishing':
        state.fishing = true;
        state.fishTarget = item.cast
          ? { x: item.cast.tx, y: item.cast.ty }
          : { x: FISH_TARGET.x, y: FISH_TARGET.y };
        state.fishWait = 1.6 + Math.random() * 2.2;
        state.fishWindow = 0;
        state.fishWillBite = true;
        state.castFrameTimer = 0;
        state.player.facing = state.fishTarget.x >= state.player.x ? 1 : -1;
        animateNico('cast');
        setMessage('Cast your line... watch the creek fish & bobber!');
        break;
      case 'wood': {
        const log = state.logs[item.index];
        log.visible = false;
        log.mesh.visible = false;
        state.wood++;
        campsite?.addCraftWood(1);
        state.pickupTimer = 0.48;
        animateNico('pickup', 0.24);
        playPickup();
        spawnBurst(log.x, log.y, 0xd8e6fa, 7);
        setMessage(`${woodName()} (${state.wood}/${woodNeed()}).`);
        if (state.wood >= woodNeed()) maybeTriggerDay3FirstTaskFlash();
        break;
      }
      case 'rabbit':
        state.done.rabbit = true;
        state.minute += 5;
        state.rabbitWaveTimer = 3.2;
        setMessage(state.day === 3 ? 'The rabbit waves the exact same way again.' : 'The rabbit waves back and hops closer!');
        break;
      case 'soup': {
        const mg = {
          kind: 'soup',
          pos: 0.05,
          dir: 1,
          speed: 1.2,
          zoneStart: 0.35,
          zoneWidth: 0.26,
          cooldown: 0,
          cooldownMax: 1.0,
          fill: 0.02,
          title: 'SIMMERING SOUP',
          hint: 'Press [E] in the gold zone to stir!',
        };
        rollTimingRound(mg);
        state.minigame = mg;
        break;
      }
      case 'snowman': {
        const mg = {
          kind: 'snowman',
          pos: 0.05,
          dir: 1,
          speed: 1.35,
          zoneStart: 0.35,
          zoneWidth: 0.24,
          cooldown: 0,
          cooldownMax: 1.0,
          fill: 0.02,
          title: 'PACKING SNOWMAN',
          hint: 'Press [E] in the gold zone to pack snow!',
        };
        rollTimingRound(mg);
        state.minigame = mg;
        break;
      }
      case 'mitten':
        if (!state.done.mitten) {
          state.done.mitten = 'found';
          objects.mitten.visible = false;
          objects.lostFound.visible = true;
          state.pickupTimer = 0.48;
          animateNico('pickup', 0.24);
          playPickup();
          spawnBurst(objects.mitten.position.x, -objects.mitten.position.y, 0x98aac8, 9);
          setMessage('Nico finds a loose button eye in the snow.');
        } else {
          state.done.mitten = true;
          state.minute += 5;
          objects.lostFound.visible = false;
          setMessage('The loose button eye goes safely in the lost and found.');
        }
        break;
      case 'decorate':
        if (state.done.decorate !== 'found') {
          state.done.decorate = 'found';
          objects.decor.visible = false;
          state.pickupTimer = 0.48;
          animateNico('pickup', 0.24);
          playPickup();
          setMessage('Nico finds the cabin decorations. Bring them back to the cabin.');
        } else {
          state.done.decorate = true;
          state.minute += 5;
          objects.decor.visible = false;
          objects.garland.visible = true;
          setMessage('Nico hangs warm lights around the cabin.');
          maybeTriggerDay3FirstTaskFlash();
        }
        break;
      case 'fire':
        if (state.wood < woodNeed()) setMessage(`The fire needs ${woodNeed() - state.wood} more piece(s) of wood.`);
        else if (!allChoresDone()) setMessage('Finish the other cozy chores before lighting the fire.');
        else {
          state.done.fire = true;
          state.minute = FIRE_TIME;
          if (objects.fireLit1Tex) {
            objects.fireplace.material.map = objects.fireLit1Tex;
            objects.fireplace.material.needsUpdate = true;
          }
          spawnBurst(FIRE_POS.x, FIRE_POS.y - 10, 0xffb854, 14);
          setMessage('Nico lights the warm fire.');
        }
        break;
    }
    finishDayIfReady();
    updateHud();
  }

  function showResult(text, retryable = false) {
    el.result.textContent = text;
    el.result.classList.toggle('is-retryable', retryable);
    el.result.classList.remove('hidden');
  }
  function hideResult() {
    el.result.classList.add('hidden');
    el.result.classList.remove('is-retryable');
  }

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
    state.player.x = 1440;
    state.player.y = 690;
    state.rabbitPos = { x: RABBIT_POS.x, y: RABBIT_POS.y };
    state.minigame = null;
    state.warmTimer = 0;
    state.warmCooldown = 0;
    state.inspectTimer = 0;
    state.stalkerVanished = false;
    state.girlShadowState = 'idle';
    state.girlShadowVanishTimer = 0;
    state.day3FlashTriggered = false;
    state.idleHintTimer = 0;
    stopDay3AnomalyFlash();
    animateNico('idle');
    if (objects.soupIdleTex) {
      objects.soup.material.map = objects.soupIdleTex;
      objects.soup.material.needsUpdate = true;
    }
    if (objects.fireUnlitTex) {
      objects.fireplace.material.map = objects.fireUnlitTex;
      objects.fireplace.material.needsUpdate = true;
    }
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
    campsite?.onDayChanged();
    setMessage('A fresh day, with new cozy chores!');
    runDayCutscene(state.day);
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
    if (state.warmCooldown > 0) state.warmCooldown = Math.max(0, state.warmCooldown - delta);
    if (state.warmTimer > 0) {
      state.warmTimer = Math.max(0, state.warmTimer - delta);
      state.cold = Math.max(0, state.cold - 19 * delta);
      state.warmParticleTimer -= delta;
      if (state.warmParticleTimer <= 0) {
        state.warmParticleTimer = 0.30;
        spawnBurst(state.player.x, state.player.y - 6, 0xffe4b0, 3);
      }
      if (state.warmTimer <= 0) {
        animateNico('idle');
      }
      return;
    }
    if (state.pickupTimer > 0) {
      state.pickupTimer -= delta;
      if (state.pickupTimer <= 0) {
        state.pickupTimer = 0;
        animateNico('idle');
      }
      return;
    }

    const input = new THREE.Vector2(
      (state.keys.has('KeyD') || state.keys.has('ArrowRight') ? 1 : 0) - (state.keys.has('KeyA') || state.keys.has('ArrowLeft') ? 1 : 0) + mobileInput.moveX,
      (state.keys.has('KeyS') || state.keys.has('ArrowDown') ? 1 : 0) - (state.keys.has('KeyW') || state.keys.has('ArrowUp') ? 1 : 0) + mobileInput.moveY,
    );
    if (state.fishing || state.minigame) input.set(0, 0);
    if (input.lengthSq() > 0) {
      campsite?.standUp();
      state.footstepTimer -= delta;
      if (state.footstepTimer <= 0) {
        playFootstep();
        stampFootprint(state.player.x, state.player.y + 34);
        state.footstepTimer = 0.32;
      }
      // Track 4-way facing direction (left/right/up/down)
      if (Math.abs(input.x) >= Math.abs(input.y) && input.x !== 0) {
        state.player.dir = input.x > 0 ? 'right' : 'left';
        state.player.facing = Math.sign(input.x);
      } else if (input.y !== 0) {
        state.player.dir = input.y > 0 ? 'down' : 'up';
      }
      input.normalize();
      const dx = input.x * SPEED * delta;
      const dy = input.y * SPEED * delta;
      const next = { x: state.player.x + dx, y: state.player.y + dy };
      if (!isBlocked(next)) { state.player.x = next.x; state.player.y = next.y; }
      else {
        if (!isBlocked({ x: state.player.x + dx, y: state.player.y })) state.player.x += dx;
        if (!isBlocked({ x: state.player.x, y: state.player.y + dy })) state.player.y += dy;
      }
      if (!state.fishing && state.player.animation !== 'walk') animateNico('walk', 0.16);
      state.player.animTime -= delta;
      if (!state.fishing && state.player.animTime <= 0) {
        state.player.frame = (state.player.frame + 1) % 4; // 0(idle)->1(stepL)->2(idle)->3(stepR)
        state.player.animTime = 0.16;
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
    const frames = objects.nicoFrames;
    let activeTex = frames.down[0];

    if (player.animation === 'warm' && state.warmTimer > 0 && frames.warm) {
      activeTex = frames.warm[Math.floor(state.ambient * 8.5) % frames.warm.length];
    } else if (player.animation === 'pickup' && state.pickupTimer > 0) {
      activeTex = state.pickupTimer > 0.24 ? frames.pickup[0] : frames.pickup[1];
    } else if (player.animation === 'cast' || state.fishing) {
      if (state.fishWindow > 0) activeTex = frames.fish[2]; // Bite / reel pose!
      else activeTex = state.castFrameTimer > 0.22 ? frames.fish[1] : frames.fish[0];
    } else if (player.animation === 'walk') {
      const dirSet = frames[player.dir] || frames.down;
      const seq = [0, 1, 0, 2];
      activeTex = dirSet[seq[player.frame % 4]];
    } else {
      const dirSet = frames[player.dir] || frames.down;
      activeTex = dirSet[0];
    }

    if (objects.nico.material.map !== activeTex) {
      objects.nico.material.map = activeTex;
      objects.nico.material.needsUpdate = true;
    }
    const idlePulse = player.animation === 'idle' ? 1 + Math.sin(state.ambient * 2.8) * 0.015 : 1;
    objects.nico.scale.x = objects.nicoBaseX * idlePulse;
    objects.nico.scale.y = objects.nicoBaseY * idlePulse;
    moveSprite(objects.nico, player.x, player.y, 2.5 + player.y * 0.001, 2000 + Math.round((player.y + 44) * 2));

    const cabinScreen = screenPosition(CABIN_POS.x, CABIN_POS.y + 85);
    const fireScreen = screenPosition(FIRE_POS.x, FIRE_POS.y);
    el.cabinGlow.style.left = `${cabinScreen.x}px`;
    el.cabinGlow.style.top = `${cabinScreen.y}px`;
    el.fireGlow.style.left = `${fireScreen.x}px`;
    el.fireGlow.style.top = `${fireScreen.y}px`;
    el.fireGlow.style.opacity = state.done.fire ? '1' : '0';

    // 5-frame animated winter rabbit (idle ear-twitch, cozy hop, Day 1 wave, & friendly yard follow!)
    if (objects.rabbitFrames) {
      let rTex = objects.rabbitFrames.idle[0];
      let hopLift = 0;
      let moving = false;

      // After waving on Day 1, the rabbit hops happily near Nico around the cabin yard!
      if (state.done.rabbit && state.rabbitWaveTimer <= 0) {
        const tx = THREE.MathUtils.clamp(player.x - 78, 960, 1880);
        const ty = THREE.MathUtils.clamp(player.y + 12, 610, 880);
        const dx = tx - state.rabbitPos.x;
        const dy = ty - state.rabbitPos.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 34) {
          moving = true;
          const step = Math.min(dist, 92 * delta);
          state.rabbitPos.x += (dx / dist) * step;
          state.rabbitPos.y += (dy / dist) * step;
          objects.rabbit.scale.x = dx >= 0 ? Math.abs(objects.rabbit.scale.x) : -Math.abs(objects.rabbit.scale.x);
        }
      }

      if (state.rabbitWaveTimer > 0) {
        state.rabbitWaveTimer = Math.max(0, state.rabbitWaveTimer - delta);
        rTex = Math.floor(state.ambient * 4.5) % 2 === 0 ? objects.rabbitFrames.wave[0] : objects.rabbitFrames.wave[1];
        hopLift = Math.abs(Math.sin(state.ambient * 6.5)) * 4;
      } else if (moving) {
        const hp = (state.ambient * 3.4) % 1.0;
        rTex = hp < 0.6 ? objects.rabbitFrames.hop : objects.rabbitFrames.idle[0];
        hopLift = Math.sin(hp * Math.PI) * 14;
      } else {
        const hopPhase = state.ambient % 5.6;
        if (hopPhase < 0.42) {
          rTex = objects.rabbitFrames.hop;
          hopLift = Math.sin((hopPhase / 0.42) * Math.PI) * 14;
        } else {
          rTex = Math.floor(state.ambient * 1.4) % 3 === 0 ? objects.rabbitFrames.idle[1] : objects.rabbitFrames.idle[0];
        }
      }
      if (objects.rabbit.material.map !== rTex) {
        objects.rabbit.material.map = rTex;
        objects.rabbit.material.needsUpdate = true;
      }
      objects.rabbit.position.x = state.rabbitPos.x;
      objects.rabbit.position.y = -(state.rabbitPos.y - hopLift);
      objects.rabbit.renderOrder = 2000 + Math.round((state.rabbitPos.y + 30) * 2);
      objects.rabbit.rotation.z = 0;
    }

    // Cabin chimney smoke puffs drifting softly into the winter sky
    for (const puff of state.smoke) {
      puff.age += delta;
      if (puff.age > puff.maxAge) {
        puff.age = 0;
        puff.x = 1524 + (Math.random() - 0.5) * 10;
        puff.y = 308;
      }
      const p = puff.age / puff.maxAge;
      puff.x += (12 + Math.sin(state.ambient * 1.4 + puff.phase) * 8) * delta;
      puff.y -= 26 * delta;
      puff.mesh.position.set(puff.x, -puff.y, 4.0);
      puff.mesh.scale.setScalar(0.6 + p * 1.35);
      puff.mesh.material.opacity = Math.sin(p * Math.PI) * 0.32;
    }

    // Warm orange embers rising above the lit fireplace
    for (const emb of state.embers) {
      emb.mesh.visible = state.done.fire;
      if (!state.done.fire) continue;
      emb.age += delta;
      if (emb.age > emb.maxAge) {
        emb.age = 0;
        emb.x = FIRE_POS.x + (Math.random() - 0.5) * 26;
        emb.y = FIRE_POS.y - 6;
      }
      const p = emb.age / emb.maxAge;
      emb.x += Math.sin(state.ambient * 5 + emb.phase) * 14 * delta;
      emb.y -= 42 * delta;
      emb.mesh.position.set(emb.x, -emb.y, 4.1);
      emb.mesh.material.opacity = (1 - p) * 0.9;
    }

    // Woodchip / snow / water splash burst particles
    for (let i = state.bursts.length - 1; i >= 0; i--) {
      const b = state.bursts[i];
      b.life -= delta;
      if (b.life <= 0) {
        scene.remove(b.mesh);
        b.mesh.geometry.dispose();
        b.mesh.material.dispose();
        state.bursts.splice(i, 1);
        continue;
      }
      b.x += b.vx * delta;
      b.y += b.vy * delta;
      b.vy += 260 * delta;
      b.mesh.position.set(b.x, -b.y, 4.2);
      b.mesh.material.opacity = Math.min(1, b.life * 1.8);
    }

    // Day 2–4 Eerie GDD Details!
    // Day 2+: Mysterious second set of faint footprints near the cabin steps
    if (state.day >= 2) {
      state.eerieFootprintTimer -= delta;
      if (state.eerieFootprintTimer <= 0) {
        state.eerieFootprintTimer = 6.5 + Math.random() * 5.0;
        stampFootprint(1440 + (Math.random() - 0.5) * 70, 620 + Math.random() * 65);
      }
    }
    // Day 2: Little Girl's Shadow in the outer snowy corner (vanishes when Nico walks closer!)
    if (objects.girlShadow && objects.girlShadowFrames) {
      const showGirl = state.day === 2 && state.girlShadowState !== 'gone';
      objects.girlShadow.visible = showGirl;
      if (showGirl) {
        if (state.girlShadowState === 'idle') {
          const cyc = Math.floor(state.ambient * 2.2) % 6;
          const idx = cyc === 5 ? 2 : (cyc % 2);
          const tex = objects.girlShadowFrames[idx];
          if (objects.girlShadow.material.map !== tex) {
            objects.girlShadow.material.map = tex;
            objects.girlShadow.material.needsUpdate = true;
          }
          objects.girlShadow.position.x = GIRL_SHADOW_POS.x;
          objects.girlShadow.material.opacity = 0.86 + Math.sin(state.ambient * 3.0) * 0.08;
          const distToGirl = Math.hypot(player.x - GIRL_SHADOW_POS.x, player.y - GIRL_SHADOW_POS.y);
          if (distToGirl < 235) {
            state.girlShadowState = 'vanishing';
            state.girlShadowVanishTimer = 0;
          }
        } else if (state.girlShadowState === 'vanishing') {
          state.girlShadowVanishTimer += delta;
          const tex = state.girlShadowVanishTimer < 0.26
            ? objects.girlShadowFrames[3]
            : objects.girlShadowFrames[4];
          if (objects.girlShadow.material.map !== tex) {
            objects.girlShadow.material.map = tex;
            objects.girlShadow.material.needsUpdate = true;
          }
          objects.girlShadow.position.x = GIRL_SHADOW_POS.x + (Math.random() - 0.5) * 10;
          objects.girlShadow.material.opacity = Math.max(0, 1 - state.girlShadowVanishTimer / 0.54);
          if (state.girlShadowVanishTimer >= 0.54) {
            state.girlShadowState = 'gone';
            objects.girlShadow.visible = false;

    // Objective Guide Arrows (Style B: orbiting pointer around Nico + target bounce marker)
    objects.guideArrow = addSprite(maps.guideArrow, 1440, 690, 2.2, 2.2, 8.5, 9200);
    objects.guideArrow.material.depthTest = false;
    objects.guideArrow.visible = false;
    objects.targetArrow = addSprite(maps.guideArrow, LOST_FOUND_POS.x, LOST_FOUND_POS.y - 52, 2.4, 2.4, 8.5, 9200);
    objects.targetArrow.material.depthTest = false;
    objects.targetArrow.visible = false;
          }
        }
      }
    }

    // Day 3: Subtle distant Stalker silhouette peeking past the southern treeline (vanishes if Nico approaches!)
    if (objects.distantStalker) {
      const showStalker = state.day === 3 && !state.stalkerVanished;
      objects.distantStalker.visible = showStalker;
      if (showStalker) {
        const distToStalker = Math.hypot(player.x - 1440, player.y - 1475);
        if (distToStalker < 410) {
          state.stalkerVanished = true;
          objects.distantStalker.visible = false;
          showInspect('Something was standing between the southern pines...', true, 3.4);
        }
      }
    }
    // Day 4: Flickering cabin lantern glow + Glitchy Floor Tiles
    if (state.day === 4) {
      el.cabinGlow.style.opacity = Math.sin(state.ambient * 19) > -0.65 ? '0.88' : '0.28';
      for (const gt of state.glitchTiles) {
        gt.timer -= delta;
        if (gt.timer <= 0) {
          gt.timer = 0.08 + Math.random() * 0.42;
          const active = Math.random() < 0.72;
          gt.mesh.visible = active;
          if (active && state.glitchTextures.length > 0) {
            const nextTex = state.glitchTextures[Math.floor(Math.random() * state.glitchTextures.length)];
            if (gt.mesh.material.map !== nextTex) {
              gt.mesh.material.map = nextTex;
              gt.mesh.material.needsUpdate = true;
            }
            const jx = (Math.random() < 0.35) ? (Math.floor(Math.random() * 3) - 1) * 12 : 0;
            const jy = (Math.random() < 0.25) ? (Math.floor(Math.random() * 3) - 1) * 6 : 0;
            gt.mesh.position.set(gt.baseX + jx, -(gt.baseY + jy), -18.5);
            gt.mesh.material.opacity = 0.48 + Math.random() * 0.42;
          }
        }
      }
    } else {
      el.cabinGlow.style.opacity = '1';
      for (const gt of state.glitchTiles) {
        if (gt.mesh.visible) gt.mesh.visible = false;
      }
    }
    objects.snowman.position.y = -(SNOWMAN_POS.y + Math.sin(state.ambient * 1.5 + 1) * 1);
    objects.soup.scale.setScalar(1 + (state.done.soup ? Math.sin(state.ambient * 3.8) * 0.035 : 0));

    // Flickering animated pixel flame once the firepit is lit!
    if (state.done.fire && objects.fireLit1Tex && objects.fireLit2Tex) {
      const fTex = Math.floor(state.ambient * 7) % 2 === 0 ? objects.fireLit1Tex : objects.fireLit2Tex;
      if (objects.fireplace.material.map !== fTex) {
        objects.fireplace.material.map = fTex;
        objects.fireplace.material.needsUpdate = true;
      }
      objects.fireplace.scale.setScalar(1 + Math.sin(state.ambient * 16) * 0.03);
    } else {
      objects.fireplace.scale.setScalar(1);
    }

    if (objects.fishingLine && objects.fishingBobber) {
      const startX = player.x + (player.facing >= 0 ? 18 : -18);
      const startY = -(player.y - 69);
      const endX = state.fishTarget.x;
      const endY = -state.fishTarget.y;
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
      flake.x += Math.sin(state.ambient + flake.phase) * 9 * delta;
      if (flake.y > WORLD_H) { flake.y = 40; flake.x = Math.random() * WORLD_W; }
      flake.mesh.position.set(flake.x, -flake.y, 9.2);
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

    // Animate underwater swimming fish silhouettes & water ripples inside the icy creek!
    let closestFishIdx = -1;
    if (state.fishing && state.creekFish.length > 0) {
      let bestFd = Infinity;
      for (let i = 0; i < state.creekFish.length; i++) {
        const fd = Math.hypot(state.fishTarget.x - state.creekFish[i].x, state.fishTarget.y - state.creekFish[i].y);
        if (fd < bestFd) { bestFd = fd; closestFishIdx = i; }
      }
    }
    for (let idx = 0; idx < state.creekFish.length; idx++) {
      const f = state.creekFish[idx];
      if (state.fishing && idx === closestFishIdx) {
        // Nearest fish gently swims toward Nico's fishing bobber!
        const dx = state.fishTarget.x - f.x;
        const dy = state.fishTarget.y - f.y;
        const d = Math.hypot(dx, dy);
        if (d > 14) {
          f.vx = (dx / d) * 44;
          f.vy = (dy / d) * 44;
        }
      }
      f.x += f.vx * delta;
      f.y += (f.vy + Math.sin(state.ambient * 2.4 + f.phase) * 8) * delta;
      if (f.x < f.minX) { f.x = f.minX; f.vx = Math.abs(f.vx); }
      if (f.x > f.maxX) { f.x = f.maxX; f.vx = -Math.abs(f.vx); }
      if (f.y < f.minY) { f.y = f.minY; f.vy = Math.abs(f.vy); }
      if (f.y > f.maxY) { f.y = f.maxY; f.vy = -Math.abs(f.vy); }

      f.group.position.set(f.x, -f.y, 0.45);
      f.group.scale.x = f.vx >= 0 ? 1 : -1;
      f.tail.rotation.z = Math.sin(state.ambient * 9.0 + f.phase) * 0.35;

      const rr = (state.ambient * 0.65 + f.phase) % 1.0;
      f.ripple.scale.set(0.65 + rr * 1.15, (0.65 + rr * 1.15) * 0.48, 1);
      f.ripple.material.opacity = (1.0 - rr) * 0.32;
    }

    // Gently fade 2D snow footprints over 12s
    for (const fp of state.footprints) {
      if (fp.age < 12.0) {
        fp.age += delta;
        const alpha = Math.max(0, 1 - fp.age / 12.0) * 0.55;
        fp.mesh.material.opacity = alpha;
        if (fp.age >= 12.0) fp.mesh.visible = false;
      }
    }
    // Update optional campsite decorations, placement preview & lantern glow
    campsite?.update(delta, state.ambient);

    // Mode 1: Smart Idle Hint Arrow (Style B)
    // Shows immediately for carried drop-off items or when the firepit is ready,
    // and fades in automatically after 6s without chore progress to guide players to their next task.
    if (objects.guideArrow && objects.targetArrow) {
      let target = null;
      let forceShow = false;

      if (state.day === 2 && state.done.mitten === 'found') {
        target = { x: LOST_FOUND_POS.x, y: LOST_FOUND_POS.y, bobY: LOST_FOUND_POS.y - 52 };
        forceShow = true;
      } else if (state.day === 3 && state.done.decorate === 'found') {
        target = { x: CABIN_POS.x, y: CABIN_POS.baseY + 25, bobY: CABIN_POS.baseY - 40 };
        forceShow = true;
      } else if (!state.done.fire && state.wood >= woodNeed() && allChoresDone()) {
        target = { x: FIRE_POS.x, y: FIRE_POS.y, bobY: FIRE_POS.y - 54 };
        forceShow = true;
      } else if (state.idleHintTimer >= 6.0) {
        // Guide to next uncompleted chore, or nearest firewood log / chopping stump
        for (const chore of state.chores) {
          if (choreDone(chore)) continue;
          if (chore === 'rabbit') target = { x: state.rabbitPos.x, y: state.rabbitPos.y, bobY: state.rabbitPos.y - 46 };
          else if (chore === 'soup') target = { x: SOUP_POS.x, y: SOUP_POS.y, bobY: SOUP_POS.y - 48 };
          else if (chore === 'snowman') target = { x: SNOWMAN_POS.x, y: SNOWMAN_POS.y, bobY: SNOWMAN_POS.y - 54 };
          else if (chore === 'mitten' && objects.mitten?.visible) {
            const mx = objects.mitten.position.x, my = -objects.mitten.position.y;
            target = { x: mx, y: my, bobY: my - 40 };
          } else if (chore === 'decorate' && objects.decor?.visible) {
            const dx2 = objects.decor.position.x, dy2 = -objects.decor.position.y;
            target = { x: dx2, y: dy2, bobY: dy2 - 42 };
          } else if (chore === 'fish') {
            target = { x: FISH_SPOT.x, y: FISH_SPOT.y, bobY: FISH_SPOT.y - 48 };
          }
          if (target) break;
        }
        if (!target && state.wood < woodNeed()) {
          let bestLog = null;
          let bestD = Infinity;
          for (const log of state.logs) {
            if (!log.visible) continue;
            const d = Math.hypot(log.x - player.x, log.y - player.y);
            if (d < bestD) { bestD = d; bestLog = log; }
          }
          if (bestLog) {
            target = { x: bestLog.x, y: bestLog.y, bobY: bestLog.y - 42 };
          } else {
            target = { x: STUMP_POS.x, y: STUMP_POS.y, bobY: STUMP_POS.y - 48 };
          }
        }
      }

      const canShow = Boolean(target) && !state.complete && !state.tooCold && !state.finished && !state.minigame && !state.fishing && !campsite?.active;
      if (canShow) {
        const fadeIn = forceShow ? 1 : Math.min(1, (state.idleHintTimer - 6.0) / 0.65);
        const dx = target.x - player.x;
        const dy = target.y - player.y;
        const dist = Math.hypot(dx, dy);
        // Orbiting arrow around Nico pointing straight toward objective
        objects.guideArrow.visible = dist > 110;
        if (objects.guideArrow.visible) {
          const ang = Math.atan2(dy, dx);
          const orbitR = 68 + Math.sin(state.ambient * 5.2) * 6;
          objects.guideArrow.position.set(
            player.x + Math.cos(ang) * orbitR,
            -(player.y + Math.sin(ang) * orbitR),
            8.5,
          );
          objects.guideArrow.rotation.z = Math.atan2(-dy, dx);
          objects.guideArrow.material.opacity = fadeIn;
        }
        // Bouncing downward arrow directly above the target
        objects.targetArrow.visible = true;
        objects.targetArrow.position.set(
          target.x,
          -(target.bobY + Math.sin(state.ambient * 5.0) * 7),
          8.5,
        );
        objects.targetArrow.rotation.z = -Math.PI / 2;
        objects.targetArrow.material.opacity = fadeIn;
      } else {
        objects.guideArrow.visible = false;
        objects.targetArrow.visible = false;
      }
    }

    updateCamera();
  }

  function stampFootprint(x, y) {
    if (!state.footprints.length) return;
    let oldest = state.footprints[0];
    for (const fp of state.footprints) {
      if (fp.age > oldest.age) oldest = fp;
    }
    state.footstepSide *= -1;
    oldest.age = 0;
    oldest.mesh.visible = true;
    oldest.mesh.material.opacity = 0.55;
    oldest.mesh.position.set(x + state.footstepSide * 7, -(y + (Math.random() - 0.5) * 4), 0.2);
  }

  function warmup(delta) {
    const nearSoup = state.done.soup && Math.hypot(state.player.x - SOUP_POS.x, state.player.y - SOUP_POS.y) < 135;
    const nearFire = state.done.fire && Math.hypot(state.player.x - FIRE_POS.x, state.player.y - FIRE_POS.y) < 165;
    const nearPorch = Math.hypot(state.player.x - CABIN_POS.x, state.player.y - (CABIN_POS.baseY + 40)) < 145;
    state.cold = THREE.MathUtils.clamp(state.cold + (nearSoup || nearFire || nearPorch ? -2.8 : 0.72) * delta, 0, 100);
    if (state.cold >= 100 && !state.tooCold) {
      state.tooCold = true;
      state.fishing = false;
      state.minigame = null;
      animateNico('idle');
      showResult(
        mobileInput.isMobile
          ? 'Brr! Nico needs a warm-up.\nTap here to try this day again.'
          : 'Brr! Nico needs a warm-up.\nPress R or click here to try this day again.',
        true,
      );
    }
  }

  function advanceGame(delta) {
    state.elapsed += delta;
    state.messageTime = Math.max(0, state.messageTime - delta);
    state.inspectTimer = Math.max(0, state.inspectTimer - delta);

    // Update active tactile mini-games
    if (state.minigame) {
      const mg = state.minigame;
      if (mg.kind === 'chop' || mg.kind === 'soup' || mg.kind === 'snowman') {
        if ((mg.cooldown || 0) > 0) {
          mg.cooldown = Math.max(0, mg.cooldown - delta);
          if (mg.cooldown === 0) {
            rollTimingRound(mg);
          }
        } else {
          mg.pos += mg.dir * delta * (mg.speed || 1.45);
          if (mg.pos >= 1) { mg.pos = 1; mg.dir = -1; }
          else if (mg.pos <= 0) { mg.pos = 0; mg.dir = 1; }
        }
      } else if (mg.kind === 'fish') {
        const pull = 0.21 + Math.sin(state.elapsed * 5.2) * 0.06;
        mg.fill = Math.max(0, mg.fill - delta * pull);
        if (mg.fill <= 0) {
          state.minigame = null;
          state.fishing = false;
          state.fishWindow = 0;
          animateNico('idle');
          setMessage('The fish slipped off the hook! Cast again.');
        }
      }
    }

    if (state.complete) {
      state.finishTimer += delta;
      if (state.finishTimer >= 1) el.dayFade.classList.add('active');
      if (state.finishTimer >= 1.95) {
        nextDay();
        el.dayFade.classList.remove('active');
      }
    } else if (!state.finished && !state.tooCold) {
      state.minute += delta * 0.25;
      if (!state.minigame && !state.fishing && !campsite?.active) {
        state.idleHintTimer += delta;
      } else {
        state.idleHintTimer = 0;
      }
      updateFishing(delta);
      updatePlayer(delta);
      warmup(delta);
    }
    updateHud();
  }

  function addWaterWaves() {
    // Strictly inside open icy water — never overlapping either wooden bridge!
    const centers = [[145, 815], [475, 825], [645, 855], [580, 1280], [560, 1440]];
    for (let index = 0; index < centers.length; index++) {
      const [x, y] = centers[index];
      const positions = new Float32Array(15 * 3);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const material = new THREE.LineBasicMaterial({ color: 0x7e96bf, transparent: true, opacity: 0.62 });
      const mesh = new THREE.Line(geometry, material);
      mesh.position.set(x, -y, 0.4);
      mesh.renderOrder = 4;
      scene.add(mesh);
      state.waves.push({ geometry, count: 15, phase: index * 1.3 });
    }
  }

  function addCreekFish() {
    // 4 subtle underwater swimming fish shadows + gentle water ripples strictly inside the creek water
    const zones = [
      { x: 580, y: 1295, minX: 505, maxX: 655, minY: 1220, maxY: 1475, vx: 26, vy: 12 },
      { x: 545, y: 1410, minX: 495, maxX: 645, minY: 1240, maxY: 1510, vx: -22, vy: -10 },
      { x: 165, y: 810, minX: 70, maxX: 230, minY: 775, maxY: 845, vx: 24, vy: 6 },
      { x: 560, y: 835, minX: 430, maxX: 665, minY: 800, maxY: 875, vx: -20, vy: 8 },
    ];
    zones.forEach((z, idx) => {
      const group = new THREE.Group();
      // Dark underwater fish oval body
      const bodyGeo = new THREE.CircleGeometry(11, 10);
      bodyGeo.scale(1.35, 0.52, 1);
      const bodyMat = new THREE.MeshBasicMaterial({ color: 0x0e1a30, transparent: true, opacity: 0.66, depthTest: false });
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.renderOrder = 4;
      group.add(body);

      // Wiggling tail fin
      const tailShape = new THREE.Shape();
      tailShape.moveTo(0, 0);
      tailShape.lineTo(-9, 6);
      tailShape.lineTo(-9, -6);
      tailShape.closePath();
      const tail = new THREE.Mesh(
        new THREE.ShapeGeometry(tailShape),
        new THREE.MeshBasicMaterial({ color: 0x0e1a30, transparent: true, opacity: 0.66, depthTest: false }),
      );
      tail.position.set(-12, 0, 0);
      tail.renderOrder = 4;
      group.add(tail);

      // Soft moonlit water ripple ring around swimming fish
      const ripple = new THREE.Mesh(
        new THREE.RingGeometry(12, 14.5, 18),
        new THREE.MeshBasicMaterial({ color: 0x99bce8, transparent: true, opacity: 0.28, depthTest: false }),
      );
      ripple.renderOrder = 4;
      group.add(ripple);

      group.position.set(z.x, -z.y, 0.45);
      scene.add(group);
      state.creekFish.push({ ...z, group, tail, ripple, phase: idx * 1.7 });
    });
  }

  function addAtmosphereParticles() {
    // 1. Cozy cabin chimney smoke puffs
    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.Mesh(
        new THREE.CircleGeometry(10, 8),
        new THREE.MeshBasicMaterial({ color: 0xc8d6ec, transparent: true, opacity: 0.22, depthTest: false }),
      );
      mesh.renderOrder = 8600;
      scene.add(mesh);
      state.smoke.push({ mesh, x: 1524, y: 308, age: i * 0.45, maxAge: 3.4, phase: i * 1.1 });
    }
    // 2. Warm floating firepit embers (visible once fireplace is lit)
    for (let i = 0; i < 10; i++) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(4, 4),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xffc864 : 0xff7b38, transparent: true, opacity: 0, depthTest: false }),
      );
      mesh.visible = false;
      mesh.renderOrder = 8650;
      scene.add(mesh);
      state.embers.push({ mesh, x: FIRE_POS.x, y: FIRE_POS.y, age: i * 0.2, maxAge: 1.8, phase: i * 0.9 });
    }
    // 3. Day 3 distant Stalker silhouette peeking past the southern treeline
    const sg = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 92),
      new THREE.MeshBasicMaterial({ color: 0x070a14, transparent: true, opacity: 0.92, depthTest: false }),
    );
    const scarf = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 9),
      new THREE.MeshBasicMaterial({ color: 0x7c1c22, transparent: true, opacity: 0.92, depthTest: false }),
    );
    scarf.position.set(0, 18, 0.05);
    sg.add(body);
    sg.add(scarf);
    sg.position.set(1440, -1475, 2.35);
    sg.renderOrder = 2000 + Math.round(1475 * 2);
    sg.visible = false;
    scene.add(sg);
    objects.distantStalker = sg;
  }

  function addSnow() {
    for (let i = 0; i < 140; i++) {
      const radius = 2.6 + Math.random() * 2.0;
      const mesh = new THREE.Mesh(
        new THREE.CircleGeometry(radius, 8),
        new THREE.MeshBasicMaterial({ color: 0xe6effc, transparent: true, opacity: 0.78 + Math.random() * 0.2, depthTest: false }),
      );
      const flake = { mesh, x: Math.random() * WORLD_W, y: Math.random() * WORLD_H, speed: 20 + Math.random() * 34, phase: Math.random() * 10 };
      mesh.position.set(flake.x, -flake.y, 9.2);
      mesh.renderOrder = 9500;
      scene.add(mesh);
      state.snow.push(flake);
    }
  }

  async function createTreeCanopies() {
    // Modular pine trees are individually Y-depth-sorted inside createWorld()!
  }

  function setDayProps() {
    const tint = state.day === 1 ? 1 : state.day === 2 ? 0.96 : state.day === 3 ? 0.90 : 0.78;
    objects.background.material.color.setRGB(tint, Math.min(1, tint + 0.02), Math.min(1, tint + 0.05));
    // Day 2 starts with a snow pile to build into the snowman; Day 3+ keeps the built snowman!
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
      new THREE.MeshBasicMaterial({ color: 0x38466c, depthTest: false, depthWrite: false }),
    );
    yardBase.position.set(WORLD_W / 2, -WORLD_H / 2, -21);
    yardBase.renderOrder = -1;
    scene.add(yardBase);

    // Modular 16-bit ground map (960x540 scaled exact 3x -> 2880x1620)
    const env = await texture(`${ENV}winter_ground.png`);
    if (disposed) return;
    const background = addSprite(env, WORLD_W / 2, WORLD_H / 2, 3.0, 3.0, -20, 0);
    background.material.depthTest = false;
    objects.background = background;

    // Pooled 2D snow footprints (28 subtle dark-indigo prints)
    const fpGeo = new THREE.PlaneGeometry(14, 9);
    for (let i = 0; i < 28; i++) {
      const fpMat = new THREE.MeshBasicMaterial({
        color: 0x283458,
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
      });
      const fpMesh = new THREE.Mesh(fpGeo, fpMat);
      fpMesh.renderOrder = 3;
      fpMesh.visible = false;
      scene.add(fpMesh);
      state.footprints.push({ mesh: fpMesh, age: 99 });
    }

    const files = {
      treeLush: 'pine_lush.png', treeTall: 'pine_tall.png',
      treeWide: 'pine_wide.png', treeOak: 'winter_oak.png',
      bushHolly: 'bush_holly.png', bushJuniper: 'bush_juniper.png',
      bushHedge: 'bush_hedge.png', bushTuft: 'bush_tuft.png',
      cabin: 'cabin.png',
      rabbitIdle0: 'rabbit_idle_0.png', rabbitIdle1: 'rabbit_idle_1.png',
      rabbitHop: 'rabbit_hop.png', rabbitWave0: 'rabbit_wave_0.png', rabbitWave1: 'rabbit_wave_1.png',
      firewood: 'firewood.png',
      soup: 'soup_pot.png', soupSteam: 'soup_pot_steaming.png',
      fireUnlit: 'firepit_unlit.png', fireLit1: 'firepit_lit_1.png', fireLit2: 'firepit_lit_2.png',
      bowls: 'two_bowls.png', snowman: 'snowman.png', snowPile: 'snow_pile.png', mitten: 'button_eye.png',
      lostFound: 'lost_found.png', garland: 'cabin_garland.png',
      decoBench0: 'deco_bench_0.png', decoBench90: 'deco_bench_90.png',
      decoBench180: 'deco_bench_180.png', decoBench270: 'deco_bench_270.png',
      decoTable0: 'deco_table_0.png', decoTable90: 'deco_table_90.png',
      decoLanternLit: 'deco_lantern_lit.png', decoLanternOff: 'deco_lantern.png',
      decoBirdhouse: 'deco_birdhouse.png',
      decoSign0: 'deco_sign_0.png', decoSign90: 'deco_sign_90.png',
      decoSign180: 'deco_sign_180.png', decoSign270: 'deco_sign_270.png',
      nicoDown0: 'nico_down_0.png', nicoDown1: 'nico_down_1.png', nicoDown2: 'nico_down_2.png',
      nicoUp0: 'nico_up_0.png', nicoUp1: 'nico_up_1.png', nicoUp2: 'nico_up_2.png',
      nicoLeft0: 'nico_left_0.png', nicoLeft1: 'nico_left_1.png', nicoLeft2: 'nico_left_2.png',
      nicoRight0: 'nico_right_0.png', nicoRight1: 'nico_right_1.png', nicoRight2: 'nico_right_2.png',
      nicoFish0: 'nico_fish_0.png', nicoFish1: 'nico_fish_1.png', nicoFish2: 'nico_fish_2.png',
      nicoPick0: 'nico_pickup_0.png', nicoPick1: 'nico_pickup_1.png',
      nicoWarm0: 'nico_warm_0.png', nicoWarm1: 'nico_warm_1.png',
      nicoWarm2: 'nico_warm_2.png', nicoWarm3: 'nico_warm_3.png',
      girlShadow0: 'girl_shadow_0.png', girlShadow1: 'girl_shadow_1.png',
      girlShadow2: 'girl_shadow_2.png', girlShadow3: 'girl_shadow_3.png',
      girlShadow4: 'girl_shadow_4.png',
      guideArrow: 'guide_arrow.png',
    };
    const maps = Object.fromEntries(
      await Promise.all(Object.entries(files).map(async ([key, file]) => [key, await texture(`${ASSETS}${file}`)])),
    );
    if (disposed) return;

    const PX = 3.0;

    // 1. Place modular transparent Log Cabin (Y-depth-sorted at its porch base!)
    objects.cabin = addSprite(maps.cabin, CABIN_POS.x, CABIN_POS.y, PX, PX, 2.2, 2000 + Math.round(CABIN_POS.baseY * 2));

    // 2. Place all varied transparent winter trees + dense border wall (true Y-depth-sorted!)
    const treeMaps = {
      lush: maps.treeLush,
      tall: maps.treeTall,
      wide: maps.treeWide,
      oak: maps.treeOak,
    };
    for (const tree of FOREST_TREES) {
      const tMap = treeMaps[tree.kind] || maps.treeLush;
      const treeH = (tMap.image.naturalHeight || 88) * PX * tree.sc;
      const centerY = tree.y - treeH * 0.43;
      const tMesh = addSprite(tMap, tree.x, centerY, PX * tree.sc, PX * tree.sc, 2.3 + tree.y * 0.0005, 2000 + Math.round(tree.y * 2));
      if (tree.flip) tMesh.scale.x *= -1;
    }

    // 2b. Place modular Y-depth-sorted winter bushes (all 4 variants)
    const bushMaps = {
      holly: maps.bushHolly,
      juniper: maps.bushJuniper,
      hedge: maps.bushHedge,
      tuft: maps.bushTuft,
    };
    for (const b of FOREST_BUSHES) {
      const bMap = bushMaps[b.kind] || maps.bushHolly;
      const bH = (bMap.image.naturalHeight || 28) * PX * b.sc;
      const bMesh = addSprite(bMap, b.x, b.y - bH * 0.35, PX * b.sc, PX * b.sc, 2.35 + b.y * 0.0005, 2000 + Math.round(b.y * 2));
      if (b.x % 2 === 1) bMesh.scale.x *= -1;
    }

    // 3. Place ALL Task-Matched Interactive Chore Stations clearly visible & matching the world!
    objects.soupIdleTex = maps.soup;
    objects.soupSteamTex = maps.soupSteam;
    objects.fireUnlitTex = maps.fireUnlit;
    objects.fireLit1Tex = maps.fireLit1;
    objects.fireLit2Tex = maps.fireLit2;
    objects.rabbitFrames = {
      idle: [maps.rabbitIdle0, maps.rabbitIdle1],
      hop: maps.rabbitHop,
      wave: [maps.rabbitWave0, maps.rabbitWave1],
    };

    objects.rabbit = addSprite(maps.rabbitIdle0, RABBIT_POS.x, RABBIT_POS.y, PX, PX, 2.4, 2000 + Math.round((RABBIT_POS.y + 30) * 2));
    objects.fireplace = addSprite(maps.fireUnlit, FIRE_POS.x, FIRE_POS.y, PX, PX, 2.4, 2000 + Math.round((FIRE_POS.y + 24) * 2));
    objects.soup = addSprite(maps.soup, SOUP_POS.x, SOUP_POS.y, PX, PX, 2.4, 2000 + Math.round((SOUP_POS.y + 24) * 2));
    objects.table = addSprite(maps.bowls, TABLE_POS.x, TABLE_POS.y, PX, PX, 2.4, 2000 + Math.round((TABLE_POS.y + 22) * 2));
    objects.snowman = addSprite(maps.snowman, SNOWMAN_POS.x, SNOWMAN_POS.y, 0.85, 0.85, 2.5, 2000 + Math.round((SNOWMAN_POS.y + 55) * 2));
    objects.snowPile = addSprite(maps.snowPile, SNOWMAN_POS.x, SNOWMAN_POS.y + 30, PX, PX, 2.5, 2000 + Math.round((SNOWMAN_POS.y + 45) * 2));
    objects.mitten = addSprite(maps.mitten, 2180, 780, PX, PX, 2.5, 2000 + Math.round(780 * 2));
    objects.lostFound = addSprite(maps.lostFound, LOST_FOUND_POS.x, LOST_FOUND_POS.y, PX, PX, 2.5, 2000 + Math.round((LOST_FOUND_POS.y + 25) * 2));
    objects.decor = addSprite(maps.garland, 2050, 760, PX, PX, 2.5, 2000 + Math.round(760 * 2));
    objects.garland = addSprite(maps.garland, CABIN_POS.x, CABIN_POS.y + 12, 3.8, 3.8, 3.1, 2000 + Math.round((CABIN_POS.baseY + 20) * 2));

    const fishingGeometry = new THREE.BufferGeometry();
    fishingGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    objects.fishingLine = new THREE.Line(fishingGeometry, new THREE.LineBasicMaterial({ color: 0x9aaec8, depthTest: false }));
    objects.fishingLine.renderOrder = 8500;
    objects.fishingLine.visible = false;
    scene.add(objects.fishingLine);
    objects.fishingBobber = new THREE.Mesh(
      new THREE.CircleGeometry(7, 12),
      new THREE.MeshBasicMaterial({ color: 0xe6784d, depthTest: false }),
    );
    objects.fishingBobber.renderOrder = 8501;
    objects.fishingBobber.visible = false;
    scene.add(objects.fishingBobber);
    objects.decor.visible = false;
    objects.garland.visible = false;

    objects.nicoFrames = {
      down: [maps.nicoDown0, maps.nicoDown1, maps.nicoDown2],
      up: [maps.nicoUp0, maps.nicoUp1, maps.nicoUp2],
      left: [maps.nicoLeft0, maps.nicoLeft1, maps.nicoLeft2],
      right: [maps.nicoRight0, maps.nicoRight1, maps.nicoRight2],
      fish: [maps.nicoFish0, maps.nicoFish1, maps.nicoFish2],
      pickup: [maps.nicoPick0, maps.nicoPick1],
      warm: [maps.nicoWarm0, maps.nicoWarm1, maps.nicoWarm2, maps.nicoWarm3],
    };
    objects.nico = addSprite(maps.nicoDown0, 1440, 690, PX, PX, 2.95, 3900);
    objects.nicoBaseY = objects.nico.scale.y;
    objects.nicoBaseX = objects.nico.scale.x;
    objects.nico.visible = true;

    // Day 2: Little Girl's Shadow in the outer snowy corner
    objects.girlShadowFrames = [
      maps.girlShadow0, maps.girlShadow1, maps.girlShadow2, maps.girlShadow3, maps.girlShadow4,
    ];
    objects.girlShadow = addSprite(
      maps.girlShadow0,
      GIRL_SHADOW_POS.x,
      GIRL_SHADOW_POS.y,
      PX,
      PX,
      2.35,
      2000 + Math.round((GIRL_SHADOW_POS.y + 42) * 2),
    );
    objects.girlShadow.visible = false;

    // Objective Guide Arrows (Style B: orbiting pointer around Nico + target bounce marker)
    objects.guideArrow = addSprite(maps.guideArrow, 1440, 690, 2.2, 2.2, 8.5, 9200);
    objects.guideArrow.material.depthTest = false;
    objects.guideArrow.visible = false;
    objects.targetArrow = addSprite(maps.guideArrow, LOST_FOUND_POS.x, LOST_FOUND_POS.y - 52, 2.4, 2.4, 8.5, 9200);
    objects.targetArrow.material.depthTest = false;
    objects.targetArrow.visible = false;

    // Day 4: Procedural pixel glitch floor tiles (non-blocking visual corruption)
    const makeGlitchTex = (variant) => {
      const c = document.createElement('canvas');
      c.width = 16;
      c.height = 16;
      const g = c.getContext('2d');
      if (variant === 0) {
        // Void/static checkerboard
        for (let y = 0; y < 16; y += 2) {
          for (let x = 0; x < 16; x += 2) {
            g.fillStyle = ((x + y) / 2) % 2 === 0 ? '#090d1a' : '#2a375e';
            g.fillRect(x, y, 2, 2);
          }
        }
        g.fillStyle = '#a82638';
        g.fillRect(0, 6, 16, 2);
      } else if (variant === 1) {
        // Horizontal VHS snow tear bars
        g.fillStyle = '#141c36';
        g.fillRect(0, 0, 16, 16);
        g.fillStyle = '#5a72a8';
        g.fillRect(2, 2, 12, 3);
        g.fillRect(0, 9, 14, 2);
        g.fillStyle = '#c43246';
        g.fillRect(4, 13, 10, 2);
      } else if (variant === 2) {
        // Inverted cold-cyan & abyssal scanline block
        g.fillStyle = '#070a14';
        g.fillRect(0, 0, 16, 16);
        for (let y = 0; y < 16; y += 4) {
          g.fillStyle = y === 8 ? '#72a8d8' : '#222f54';
          g.fillRect(0, y, 16, 2);
        }
      } else {
        // Scattered dark snow-static corruption
        g.fillStyle = '#1b2442';
        g.fillRect(0, 0, 16, 16);
        const pts = [[1,2,'#070a14'],[5,4,'#8aa2d4'],[10,3,'#b82c3e'],[3,10,'#070a14'],[8,11,'#6d88c2'],[12,13,'#070a14']];
        for (const [px, py, col] of pts) {
          g.fillStyle = col;
          g.fillRect(px, py, 3, 2);
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };
    state.glitchTextures = [0, 1, 2, 3].map(makeGlitchTex);
    const glitchCoords = [
      // Around cabin clearing & southern path
      [1180, 620], [1310, 740], [1440, 810], [1575, 760], [1690, 610],
      [1230, 880], [1385, 955], [1515, 930], [1660, 865], [1780, 950],
      [1110, 780], [1020, 895], [1290, 1065], [1455, 1110], [1615, 1085],
      [1370, 1245], [1525, 1290], [1205, 1210], [1695, 1215], [1435, 1380],
      // East pine woods
      [1940, 710], [2060, 825], [2185, 735], [2290, 880], [1985, 1015],
      [2130, 1095], [2340, 1060], [2020, 1220], [2210, 1310],
      // West bank & creek approach
      [895, 790], [965, 995], [855, 1120], [1045, 1175], [910, 1310],
    ];
    for (const [gx, gy] of glitchCoords) {
      const sz = 42 + ((gx + gy) % 3) * 10;
      const mat = new THREE.MeshBasicMaterial({
        map: state.glitchTextures[(gx + gy) % 4],
        transparent: true,
        opacity: 0.72,
        depthTest: false,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz), mat);
      mesh.position.set(gx, -gy, -18.5);
      mesh.renderOrder = 2;
      mesh.visible = false;
      scene.add(mesh);
      state.glitchTiles.push({
        mesh,
        baseX: gx,
        baseY: gy,
        timer: Math.random() * 0.3,
      });
    }

    for (let i = 0; i < 5; i++) {
      const mesh = addSprite(maps.firewood, 0, 0, PX, PX, 2, 0);
      mesh.visible = false;
      state.logs.push({ mesh, texture: maps.firewood, x: 0, y: 0, scale: PX, radius: 22, visible: false });
    }

    state.chores = CHORES_BY_DAY[0];
    spawnLogs();
    setDayProps();
    addWaterWaves();
    addCreekFish();
    addAtmosphereParticles();
    addSnow();

    // Optional Campsite Decoration System (reuses existing scene, camera & loop)
    campsite = new CampsiteDecor({
      scene,
      camera,
      canvas: el.canvas,
      rootEl,
      state,
      maps,
      isBlocked,
      mandatoryKeepouts: [
        [CABIN_POS.x, CABIN_POS.baseY + 20, 120],
        [FIRE_POS.x, FIRE_POS.y, 92],
        [SOUP_POS.x, SOUP_POS.y, 82],
        [TABLE_POS.x, TABLE_POS.y, 82],
        [STUMP_POS.x, STUMP_POS.y, 82],
        [SIGNPOST_POS.x, SIGNPOST_POS.y, 76],
        [RABBIT_POS.x, RABBIT_POS.y, 76],
        [SNOWMAN_POS.x, SNOWMAN_POS.y + 30, 92],
        [LOST_FOUND_POS.x, LOST_FOUND_POS.y, 76],
        [FISH_SPOT.x, FISH_SPOT.y, 96],
      ],
      setMessage,
      showInspect,
      playPickup,
      spawnBurst,
      isMobile: mobileInput.isMobile,
    });
    rootEl.querySelector('#build-toggle-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      campsite?.toggleBuildMode();
    });

    const startDayParam = parseInt(new URLSearchParams(window.location.search).get('day') || '1', 10);
    const initialDay = [1, 2, 3, 4].includes(startDayParam) ? startDayParam : 1;
    if (initialDay !== 1) {
      state.day = initialDay;
      state.chores = CHORES_BY_DAY[initialDay - 1];
      resetDay();
    }

    await createTreeCanopies();
    if (disposed) return;
    updateCamera();
    updateHud();
    if (playCutscene) {
      await runDayCutscene(initialDay);
    } else {
      startAudio();
    }
    if (!disposed && initialDay === 1) showNight1Guide();
  }

  const onResize = () => {
    if (disposed) return;
    const bounds = el.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(bounds.width * PIXEL_SCALE));
    const h = Math.max(1, Math.round(bounds.height * PIXEL_SCALE));
    renderer.setSize(w, h, false);
    rt.setSize(w, h);
    crtUniforms.uResY.value = h;
    updateCamera();
  };

  const onKeyDown = (event) => {
    if (paused || cutsceneActive || disposed) return;
    startAudio();
    if (guideActive) {
      if (['KeyE', 'Space', 'Enter', 'Escape'].includes(event.code)) {
        event.preventDefault();
        event.stopPropagation();
        dismissNight1Guide();
      }
      return;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
    state.keys.add(event.code);
    if (event.repeat) return;
    // Build Mode controls: [B] toggle, [R] rotate, [Esc] exit Build Mode without opening Pause
    if (event.code === 'KeyB' && !state.complete && !state.tooCold && !state.finished) {
      campsite?.toggleBuildMode();
      return;
    }
    if (campsite?.active) {
      if (event.code === 'KeyR') {
        campsite.rotateSelection();
        return;
      }
      if (event.code === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        campsite.closeBuildMode();
        return;
      }
    }
    if (event.code === 'Escape' && state.minigame) {
      event.preventDefault();
      event.stopPropagation();
      state.minigame = null;
      updateHud();
      return;
    }
    if (event.code === 'KeyH' && !state.complete && !state.tooCold && !state.finished) {
      startHandWarming();
      return;
    }
    // Quick test shortcuts [1]-[4] to jump immediately to Day 1-4, and [5] for Day 5 3D
    if (['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(event.code)) {
      const targetDay = parseInt(event.code.replace('Digit', ''), 10);
      state.day = targetDay;
      state.chores = CHORES_BY_DAY[targetDay - 1];
      resetDay();
      setMessage(`Jumped to Day ${targetDay}.`, 1.8);
      return;
    }
    if (event.code === 'Digit5') {
      bgm.pause();
      eventBus.emit('game:triggerDay5', { sourceCanvas: el.canvas });
      return;
    }
    if (event.code === 'KeyE' && !state.complete && !state.tooCold && !state.finished) interact();
    if (state.tooCold && ['KeyR', 'KeyE', 'Space', 'Enter'].includes(event.code)) resetDay();
  };

  const onKeyUp = (event) => state.keys.delete(event.code);
  const onPointerDown = () => { if (!paused && !disposed) startAudio(); };
  const onBlur = () => state.keys.clear();

  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('blur', onBlur);

  let previous = performance.now();
  function frame(now) {
    if (disposed) return;
    rafId = requestAnimationFrame(frame);
    const delta = Math.min((now - previous) / 1000, 0.05);
    previous = now;
    if (!paused && !cutsceneActive && objects.nico) {
      try {
        if (!guideActive) advanceGame(delta);
        updateScene(delta);
        // Escalating VHS intensity from Day 1 (cozy CRT) -> Day 4 (degrading haunted tape)
        const vhsLevels = [0.28, 0.48, 0.74, 1.05];
        const caLevels = [0.0012, 0.0016, 0.0022, 0.0030];
        const dayIdx = Math.max(0, Math.min(3, (state.day || 1) - 1));
        crtUniforms.uTime.value = state.elapsed;
        crtUniforms.uVhs.value = vhsLevels[dayIdx];
        crtUniforms.uCa.value = caLevels[dayIdx];

        renderer.setRenderTarget(rt);
        renderer.render(scene, camera);
        renderer.setRenderTarget(null);
        renderer.render(crtScene, crtCamera);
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
      campsite?.closeBuildMode();
      stopDay3AnomalyFlash();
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
      guideActive = false;
      eventBus.emit('ui:guideActive', { active: false });
      if (rafId) cancelAnimationFrame(rafId);
      unsubSettings?.();
      stopDay3AnomalyFlash();
      bgm.pause();
      bgm.src = '';
      jumpscareSound.pause();
      jumpscareSound.src = '';
      for (const tex of state.glitchTextures) tex.dispose();
      state.glitchTextures = [];
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('blur', onBlur);
      campsite?.dispose();
      campsite = null;
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (obj.material.map) obj.material.map.dispose();
          obj.material.dispose();
        }
      });
      rt.dispose();
      crtQuad.geometry.dispose();
      crtMaterial.dispose();
      renderer.dispose();
      // Remove ONLY our own root element so FreezeFoldTransition canvas stays intact!
      if (rootEl.parentElement) {
        rootEl.parentElement.removeChild(rootEl);
      }
    },
  };
}

export function start2D(containerEl, options = {}) {
  stop2D();
  session = create2DSession(containerEl, options);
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
