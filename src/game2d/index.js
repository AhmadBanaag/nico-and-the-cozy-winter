import { eventBus } from '../core/EventBus.js';
import { audioManager } from '../core/AudioManager.js';

/**
 * 2D Top-Down Gameplay Host (Integration Adapter for Team Member 1).
 *
 * Team Member 1 can replace the placeholder clearing inside this module
 * while keeping the exported lifecycle contract:
 *   - start2D(containerEl)
 *   - pause2D()
 *   - resume2D()
 *   - stop2D()
 *
 * Communicate with the HUD purely through `eventBus`:
 *   eventBus.emit('hud2d:day', { day: 1, timeText: '7:15 PM' })
 *   eventBus.emit('hud2d:goal', { text: 'Gather firewood', current: 0, target: 5 })
 *   eventBus.emit('hud2d:inventory', { slots: [...], activeIndex: 0 })
 *   eventBus.emit('hud2d:prompt', { visible: true, key: 'E', text: 'Gather firewood' })
 */

let canvas = null;
let ctx = null;
let rafId = null;
let paused = false;
let running = false;
let lastTime = 0;

const keys = new Set();

const state = {
  player: { x: 0.5, y: 0.58, speed: 0.24 },
  woodCount: 0,
  woodTarget: 5,
  logs: [],
  nearLogIndex: -1,
};

function resetPlaceholderState() {
  state.player.x = 0.5;
  state.player.y = 0.58;
  state.woodCount = 0;
  state.nearLogIndex = -1;
  state.logs = [
    { x: 0.34, y: 0.44, collected: false },
    { x: 0.67, y: 0.46, collected: false },
    { x: 0.26, y: 0.68, collected: false },
    { x: 0.72, y: 0.66, collected: false },
    { x: 0.48, y: 0.76, collected: false },
  ];
}

function emitHudSync() {
  eventBus.emit('hud2d:day', { day: 1, timeText: '7:15 PM' });
  eventBus.emit('hud2d:goal', {
    text: state.woodCount >= state.woodTarget ? 'Return to the cabin fireplace' : 'Gather firewood',
    current: state.woodCount < state.woodTarget ? state.woodCount : undefined,
    target: state.woodCount < state.woodTarget ? state.woodTarget : undefined,
  });
  eventBus.emit('hud2d:inventory', {
    slots: [{ id: 'firewood', label: 'Firewood', count: state.woodCount }, null, null, null, null],
    activeIndex: 0,
  });
}

function handleKeyDown(e) {
  if (!running || paused) return;
  const k = e.key.toLowerCase();
  keys.add(k);

  // Quick test shortcut in ?mode=2d to preview the Day 4 -> Day 5 Freeze-and-Fold Transition
  if (k === '5' && !e.repeat) {
    eventBus.emit('game:triggerDay5', { sourceCanvas: canvas });
    return;
  }

  if (k === 'e' && state.nearLogIndex !== -1) {
    const log = state.logs[state.nearLogIndex];
    if (log && !log.collected) {
      log.collected = true;
      state.woodCount += 1;
      audioManager.playClick();
      emitHudSync();
      eventBus.emit('hud2d:prompt', { visible: false });
    }
  }
}

function handleKeyUp(e) {
  keys.delete(e.key.toLowerCase());
}

function resizeCanvas() {
  if (!canvas || !canvas.parentElement) return;
  const rect = canvas.parentElement.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.floor(rect.width * dpr));
  canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function update(dt) {
  let dx = 0;
  let dy = 0;
  if (keys.has('w') || keys.has('arrowup')) dy -= 1;
  if (keys.has('s') || keys.has('arrowdown')) dy += 1;
  if (keys.has('a') || keys.has('arrowleft')) dx -= 1;
  if (keys.has('d') || keys.has('arrowright')) dx += 1;

  if (dx !== 0 || dy !== 0) {
    const len = Math.hypot(dx, dy);
    state.player.x = Math.min(0.92, Math.max(0.08, state.player.x + (dx / len) * state.player.speed * dt));
    state.player.y = Math.min(0.88, Math.max(0.28, state.player.y + (dy / len) * state.player.speed * dt));
  }

  let foundIndex = -1;
  for (let i = 0; i < state.logs.length; i++) {
    const log = state.logs[i];
    if (log.collected) continue;
    const dist = Math.hypot(state.player.x - log.x, state.player.y - log.y);
    if (dist < 0.075) {
      foundIndex = i;
      break;
    }
  }

  if (foundIndex !== state.nearLogIndex) {
    state.nearLogIndex = foundIndex;
    if (foundIndex !== -1) {
      eventBus.emit('hud2d:prompt', { visible: true, key: 'E', text: 'Gather firewood' });
    } else {
      eventBus.emit('hud2d:prompt', { visible: false });
    }
  }
}

function render() {
  if (!canvas || !ctx) return;
  const w = canvas.parentElement.clientWidth;
  const h = canvas.parentElement.clientHeight;

  // Cozy snowy ground
  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0, '#1e2c52');
  bgGrad.addColorStop(1, '#31446e');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Cabin silhouette at top center with warm glowing window
  const cabW = Math.min(220, w * 0.24);
  const cabH = cabW * 0.56;
  const cabX = w * 0.5 - cabW * 0.5;
  const cabY = h * 0.11;

  // Warm lantern glow on snow
  const glow = ctx.createRadialGradient(w * 0.5, cabY + cabH, 10, w * 0.5, cabY + cabH, cabW * 0.95);
  glow.addColorStop(0, 'rgba(255, 198, 92, 0.32)');
  glow.addColorStop(1, 'rgba(255, 198, 92, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#4e3429';
  ctx.strokeStyle = '#1b110d';
  ctx.lineWidth = 3;
  ctx.fillRect(cabX, cabY + cabH * 0.25, cabW, cabH * 0.75);
  ctx.strokeRect(cabX, cabY + cabH * 0.25, cabW, cabH * 0.75);

  // Snowy roof
  ctx.beginPath();
  ctx.moveTo(cabX - 16, cabY + cabH * 0.3);
  ctx.lineTo(w * 0.5, cabY - 12);
  ctx.lineTo(cabX + cabW + 16, cabY + cabH * 0.3);
  ctx.closePath();
  ctx.fillStyle = '#dce9f8';
  ctx.fill();
  ctx.stroke();

  // Warm cabin window
  ctx.fillStyle = '#ffcb6b';
  ctx.fillRect(cabX + cabW * 0.64, cabY + cabH * 0.48, cabW * 0.2, cabH * 0.28);
  ctx.strokeRect(cabX + cabW * 0.64, cabY + cabH * 0.48, cabW * 0.2, cabH * 0.28);

  // Collectible firewood logs
  for (let i = 0; i < state.logs.length; i++) {
    const log = state.logs[i];
    if (log.collected) continue;
    const lx = log.x * w;
    const ly = log.y * h;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.fillStyle = i === state.nearLogIndex ? '#a86b42' : '#7a4d32';
    ctx.strokeStyle = '#1d120c';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-16, -7, 32, 14, 5);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Nico placeholder sprite (navy coat + red scarf)
  const px = state.player.x * w;
  const py = state.player.y * h;
  ctx.fillStyle = 'rgba(10, 15, 30, 0.35)';
  ctx.beginPath();
  ctx.ellipse(px, py + 16, 14, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Coat
  ctx.fillStyle = '#243a68';
  ctx.strokeStyle = '#131a2b';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(px - 11, py - 4, 22, 19, 6);
  ctx.fill();
  ctx.stroke();

  // Red scarf
  ctx.fillStyle = '#b53a38';
  ctx.beginPath();
  ctx.roundRect(px - 12, py - 6, 24, 7, 3);
  ctx.fill();
  ctx.stroke();

  // Head
  ctx.fillStyle = '#f5d6c3';
  ctx.beginPath();
  ctx.arc(px, py - 14, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Dark messy hair cap
  ctx.fillStyle = '#1e2438';
  ctx.beginPath();
  ctx.arc(px, py - 17, 11.5, Math.PI, Math.PI * 2);
  ctx.fill();

  // Subtle helper text for placeholder mode (positioned cleanly at top-center)
  ctx.fillStyle = 'rgba(236, 244, 255, 0.65)';
  ctx.font = '500 13px Fredoka, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('WASD Move · E Gather · [5] Trigger Day 5 Transition · Esc Pause', w * 0.5, 28);
}

function loop(now) {
  if (!running) return;
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (!paused) {
    update(dt);
  }
  render();

  rafId = requestAnimationFrame(loop);
}

export function start2D(containerEl) {
  stop2D();
  resetPlaceholderState();

  canvas = document.createElement('canvas');
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  containerEl.innerHTML = '';
  containerEl.appendChild(canvas);

  ctx = canvas.getContext('2d');
  resizeCanvas();

  running = true;
  paused = false;
  lastTime = performance.now();

  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);

  emitHudSync();
  eventBus.emit('hud2d:prompt', { visible: false });
  rafId = requestAnimationFrame(loop);
}

export function pause2D() {
  paused = true;
  keys.clear();
}

export function resume2D() {
  paused = false;
  lastTime = performance.now();
}

export function stop2D() {
  running = false;
  paused = false;
  keys.clear();
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  window.removeEventListener('resize', resizeCanvas);
  window.removeEventListener('keydown', handleKeyDown);
  window.removeEventListener('keyup', handleKeyUp);
  if (canvas && canvas.parentElement) {
    canvas.parentElement.removeChild(canvas);
  }
  canvas = null;
  ctx = null;
}
