/**
 * Lightweight dual-layer Snow Particle System.
 * Renders subtle distant snow behind UI and gentle larger flakes in front
 * with horizontal wind sway and zero interference with pointer input.
 */
export class SnowSystem {
  constructor(bgCanvas, fgCanvas) {
    this._bgCanvas = bgCanvas;
    this._fgCanvas = fgCanvas;
    this._bgCtx = bgCanvas.getContext('2d');
    this._fgCtx = fgCanvas.getContext('2d');

    this._active = true;
    this._rafId = null;
    this._lastTime = 0;

    this._bgFlakes = [];
    this._fgFlakes = [];

    this._handleResize = this._resize.bind(this);
    window.addEventListener('resize', this._handleResize);

    this._resize();
    this._seedParticles();
    this._startLoop();
  }

  _resize() {
    const parent = this._bgCanvas.parentElement;
    if (!parent) return;
    const width = Math.max(1, parent.clientWidth);
    const height = Math.max(1, parent.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    for (const canvas of [this._bgCanvas, this._fgCanvas]) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    this._width = width;
    this._height = height;
  }

  _createFlake(layer) {
    const isFg = layer === 'fg';
    return {
      x: Math.random() * (this._width || 1280),
      y: Math.random() * (this._height || 720),
      radius: isFg ? 2.2 + Math.random() * 2.4 : 1.0 + Math.random() * 1.6,
      speedY: isFg ? 36 + Math.random() * 32 : 14 + Math.random() * 20,
      driftAmp: isFg ? 18 + Math.random() * 22 : 8 + Math.random() * 12,
      driftFreq: 0.4 + Math.random() * 0.7,
      phase: Math.random() * Math.PI * 2,
      alpha: isFg ? 0.48 + Math.random() * 0.34 : 0.25 + Math.random() * 0.35,
    };
  }

  _seedParticles() {
    this._bgFlakes = Array.from({ length: 58 }, () => this._createFlake('bg'));
    this._fgFlakes = Array.from({ length: 22 }, () => this._createFlake('fg'));
  }

  setActive(active) {
    if (this._active === active) return;
    this._active = active;
    this._bgCanvas.style.opacity = active ? '1' : '0';
    this._fgCanvas.style.opacity = active ? '1' : '0';

    if (active) {
      this._resize();
      this._startLoop();
    } else if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
      this._bgCtx.clearRect(0, 0, this._width, this._height);
      this._fgCtx.clearRect(0, 0, this._width, this._height);
    }
  }

  _startLoop() {
    if (this._rafId) return;
    this._lastTime = performance.now();
    const step = (now) => {
      if (!this._active) {
        this._rafId = null;
        return;
      }
      const dt = Math.min((now - this._lastTime) / 1000, 0.05);
      this._lastTime = now;

      this._updateAndDraw(this._bgCtx, this._bgFlakes, dt, now * 0.001);
      this._updateAndDraw(this._fgCtx, this._fgFlakes, dt, now * 0.001);

      this._rafId = requestAnimationFrame(step);
    };
    this._rafId = requestAnimationFrame(step);
  }

  _updateAndDraw(ctx, flakes, dt, timeSec) {
    ctx.clearRect(0, 0, this._width, this._height);

    for (const f of flakes) {
      f.y += f.speedY * dt;
      f.x += Math.sin(timeSec * f.driftFreq + f.phase) * f.driftAmp * dt;

      if (f.y > this._height + f.radius * 2) {
        f.y = -f.radius * 2;
        f.x = Math.random() * this._width;
      }
      if (f.x < -10) f.x = this._width + 10;
      if (f.x > this._width + 10) f.x = -10;

      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(236, 244, 255, ${f.alpha.toFixed(2)})`;
      ctx.fill();
    }
  }

  destroy() {
    this.setActive(false);
    window.removeEventListener('resize', this._handleResize);
  }
}
