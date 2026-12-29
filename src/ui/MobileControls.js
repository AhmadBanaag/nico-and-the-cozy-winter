import { eventBus } from '../core/EventBus.js';
import { mobileInput } from '../core/MobileInput.js';

/**
 * Style 1 — Minimalist Frosted Glass Mobile Controls HUD.
 *
 * Only mounts when `mobileInput.isMobile === true`.
 * Automatically switches between Phase 1 (2D) and Phase 2 (3D Horror) layouts,
 * supports simultaneous multi-touch (move + look + hold actions), and stays
 * hidden on Main Menu, Pause, Settings, Cutscenes, and Endings.
 */
export class MobileControls {
  constructor(mountEl, { onPause } = {}) {
    if (!mobileInput.isMobile) return;

    document.documentElement.classList.add('is-mobile-device');

    this._onPause = onPause || null;
    this._phase = 'menu';
    this._paused = false;
    this._guideActive = false;

    this._root = document.createElement('div');
    this._root.className = 'mobile-hud';
    this._root.setAttribute('aria-label', 'Mobile Touch Controls');
    this._root.innerHTML = `
      <div class="mobile-look-pad" data-look-pad aria-hidden="true"></div>

      <button type="button" class="mobile-pause-btn" data-mobile-pause aria-label="Pause Game">||</button>

      <div class="mobile-joy-zone" data-joy-zone>
        <div class="mobile-joy-base" data-joy-base>
          <div class="mobile-joy-knob" data-joy-knob></div>
        </div>
      </div>

      <div class="mobile-actions">
        <div class="mobile-act-row mobile-only-3d">
          <button type="button" class="mobile-btn mobile-btn--sub" data-hold="KeyH">WARM</button>
          <button type="button" class="mobile-btn mobile-btn--sub" data-hold="KeyR">CRANK</button>
          <button type="button" class="mobile-btn mobile-btn--sub" data-tap="KeyF">LIGHT</button>
        </div>
        <div class="mobile-act-row">
          <button type="button" class="mobile-btn mobile-btn--sub mobile-only-2d" data-tap="KeyH">WARM</button>
          <button type="button" class="mobile-btn mobile-btn--sub mobile-only-2d" data-tap="KeyB">BUILD</button>
          <button type="button" class="mobile-btn mobile-btn--sub mobile-only-3d" data-run>RUN</button>
          <button type="button" class="mobile-btn mobile-btn--main" data-tap="KeyE">
            <span>USE</span>
            <small>[E]</small>
          </button>
        </div>
      </div>
    `;
    mountEl.appendChild(this._root);

    this._bindJoystick();
    this._bindLookPad();
    this._bindButtons();

    eventBus.on('game:phase', ({ phase }) => {
      this._phase = phase || 'menu';
      this._syncVisibility();
    });
    eventBus.on('game:pause', ({ paused }) => {
      this._paused = Boolean(paused);
      if (this._paused) mobileInput.reset();
      this._syncVisibility();
    });
    eventBus.on('ui:guideActive', ({ active }) => {
      this._guideActive = Boolean(active);
      if (this._guideActive) mobileInput.reset();
      this._syncVisibility();
    });
  }

  _syncVisibility() {
    if (!this._root) return;
    const playing = (this._phase === 'playing2d' || this._phase === 'playing3d') && !this._paused && !this._guideActive;
    this._root.classList.toggle('is-visible', playing);
    this._root.classList.toggle('is-3d', this._phase === 'playing3d');
    if (!playing) {
      mobileInput.reset();
    }
  }

  _bindJoystick() {
    const base = this._root.querySelector('[data-joy-base]');
    const knob = this._root.querySelector('[data-joy-knob]');
    let activeId = null;
    const maxR = 38;

    const updateFromPointer = (clientX, clientY) => {
      const rect = base.getBoundingClientRect();
      const maxR = Math.max(24, rect.width * 0.34);
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const dead = 0.14;
      const nx = dx / maxR;
      const ny = dy / maxR;
      mobileInput.setMove(Math.abs(nx) < dead ? 0 : nx, Math.abs(ny) < dead ? 0 : ny);
    };

    const release = () => {
      activeId = null;
      knob.style.transform = 'translate(0px, 0px)';
      mobileInput.setMove(0, 0);
    };

    base.addEventListener('pointerdown', (e) => {
      if (activeId !== null) return;
      e.preventDefault();
      activeId = e.pointerId;
      base.setPointerCapture?.(e.pointerId);
      updateFromPointer(e.clientX, e.clientY);
    });
    base.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activeId) return;
      e.preventDefault();
      updateFromPointer(e.clientX, e.clientY);
    });
    base.addEventListener('pointerup', (e) => {
      if (e.pointerId === activeId) release();
    });
    base.addEventListener('pointercancel', (e) => {
      if (e.pointerId === activeId) release();
    });
  }

  _bindLookPad() {
    const pad = this._root.querySelector('[data-look-pad]');
    let lookId = null;
    let lastX = 0;
    let lastY = 0;

    pad.addEventListener('pointerdown', (e) => {
      if (this._phase !== 'playing3d' || lookId !== null) return;
      e.preventDefault();
      lookId = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      pad.setPointerCapture?.(e.pointerId);
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lookId) return;
      e.preventDefault();
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      mobileInput.addLookDelta(dx * 1.45, dy * 1.25);
    });
    const endLook = (e) => {
      if (e.pointerId === lookId) lookId = null;
    };
    pad.addEventListener('pointerup', endLook);
    pad.addEventListener('pointercancel', endLook);
  }

  _bindButtons() {
    // Pause button
    const pauseBtn = this._root.querySelector('[data-mobile-pause]');
    pauseBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this._onPause?.();
    });

    // Tap buttons (USE [E], LIGHT [F])
    this._root.querySelectorAll('[data-tap]').forEach((btn) => {
      const code = btn.getAttribute('data-tap');
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        btn.classList.add('is-pressed');
        mobileInput.tapKey(code);
      });
      const unpress = () => btn.classList.remove('is-pressed');
      btn.addEventListener('pointerup', unpress);
      btn.addEventListener('pointercancel', unpress);
    });

    // Hold buttons (CRANK [R], WARM [H])
    this._root.querySelectorAll('[data-hold]').forEach((btn) => {
      const code = btn.getAttribute('data-hold');
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        btn.classList.add('is-pressed');
        mobileInput.pressKey(code);
      });
      const release = () => {
        btn.classList.remove('is-pressed');
        mobileInput.releaseKey(code);
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    });

    // RUN hold button (3D sprint)
    const runBtn = this._root.querySelector('[data-run]');
    if (runBtn) {
      runBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        runBtn.classList.add('is-pressed');
        mobileInput.run = true;
      });
      const endRun = () => {
        runBtn.classList.remove('is-pressed');
        mobileInput.run = false;
      };
      runBtn.addEventListener('pointerup', endRun);
      runBtn.addEventListener('pointercancel', endRun);
      runBtn.addEventListener('pointerleave', endRun);
    }
  }
}
