# Nico and the Cozy Winter — 2D ↔ 3D Integration Guide

This guide explains how **Team Member 1's 2D Top-Down half (Days 1–4)** plugs directly into the shared UI shell, HUD, and **Day 5 3D PSX Horror Forest** without needing to touch any Three.js code.

---

## 1. Where to Put the 2D Game

Place your 2D modules inside `src/game2d/` and keep these 4 exported lifecycle functions in `src/game2d/index.js`:

```js
export function start2D(containerEl) { /* mount your <canvas> into containerEl & start loop */ }
export function pause2D() { /* freeze update loop & clear pressed keys */ }
export function resume2D() { /* resume update loop */ }
export function stop2D() { /* cancel RAF, remove listeners, remove ONLY your own <canvas> */ }
```

> **Important:** In `stop2D()`, remove only your own canvas (`canvas.parentElement.removeChild(canvas)`), not `containerEl.innerHTML = ''`, so the 2D → 3D transition overlay mounted in `containerEl` stays intact while folding away.

---

## 2. Updating the 2D HUD (`eventBus`)

Import `eventBus` from `../core/EventBus.js` and emit these events whenever state changes:

```js
import { eventBus } from '../core/EventBus.js';

// Top-left Day & Clock badge
eventBus.emit('hud2d:day', { day: 1, timeText: '7:15 PM' });

// Top-right Current Goal card
eventBus.emit('hud2d:goal', { text: 'Gather firewood', current: 2, target: 5 });

// Bottom-left 5-slot Inventory bar
eventBus.emit('hud2d:inventory', {
  slots: [{ id: 'firewood', label: 'Firewood', count: 2 }, null, null, null, null],
  activeIndex: 0,
});

// Contextual bottom-center interaction prompt
eventBus.emit('hud2d:prompt', { visible: true, key: 'E', text: 'Gather firewood' });
```

---

## 3. Triggering the Day 4 → Day 5 3D Horror Transition

At the end of Day 4 (when Nico steps out into the snow and the 2D world breaks), emit **one event**:

```js
eventBus.emit('game:triggerDay5', { sourceCanvas: your2DCanvas });
```

What happens automatically:
1. `Hud2D` hides and input locks so `Esc` cannot interrupt the transition.
2. `FreezeFoldTransition` (`src/game3d/Transition.js`) captures your final 2D `<canvas>` frame onto a subdivided 3D plane, cuts cozy audio, folds the 2D world down into 3D perspective, and dissolves it into darkness.
3. `stop2D()` is called cleanly, `start3D()` launches the full Day 5 PSX horror forest, and Pause / Resume / Settings / Main Menu automatically switch to 3D mode.

---

## 4. Switching Default `PLAY` Mode

- **Right now (development):** Clicking `PLAY` goes straight into the 3D PSX forest; open `http://localhost:5173/?mode=2d` to test the 2D clearing and press **`5`** to preview the live **2D → Freeze-and-Fold → 3D PSX Forest** transition.
- **When Days 1–4 are ready to ship:** In `src/main.js`, change:
  ```js
  const initialMode = params.get('mode') === '2d' ? '2d' : '3d';
  ```
  to:
  ```js
  const initialMode = params.get('mode') === '3d' ? '3d' : '2d';
  ```
