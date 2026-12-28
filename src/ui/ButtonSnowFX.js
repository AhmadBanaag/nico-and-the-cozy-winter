/**
 * Global Snow Shake-Off Particle Burst for Wooden Storybook Buttons (.wood-btn).
 * Triggers a powdery snow shake-off burst from the top snowcap ledge ONLY on click,
 * and auto-pauses its animation loop whenever no particles are active (0% idle cost).
 */
export function initButtonSnowFX() {
  const canvas = document.createElement('canvas');
  canvas.id = 'btn-snow-fx-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
    zIndex: '9999',
  });
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  const particles = [];
  let rafId = null;

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
    canvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  const tick = () => {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += 0.016;
      p.x += p.vx + Math.sin(p.age * 7.5 + p.phase) * 0.35;
      p.y += p.vy;
      p.vy += 0.085; // Gentle powdery gravity
      p.life -= p.decay;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      ctx.fillStyle = `rgba(242, 248, 255, ${(p.life * 0.92).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (particles.length > 0) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = null;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  };

  const spawnBurst = (btn) => {
    const rect = btn.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    // Brief tactile snow-shake micro-jiggle on the clicked plank
    btn.classList.remove('is-snow-shaking');
    void btn.offsetWidth;
    btn.classList.add('is-snow-shaking');
    window.setTimeout(() => btn.classList.remove('is-snow-shaking'), 210);

    const count = rect.width > 180 ? 22 : 14;
    for (let i = 0; i < count; i++) {
      const frac = Math.random();
      particles.push({
        x: rect.left + 8 + frac * (rect.width - 16),
        y: rect.top - 4 + Math.random() * 10,
        vx: (Math.random() - 0.5) * 2.1 + (frac < 0.2 ? -0.6 : frac > 0.8 ? 0.6 : 0),
        vy: 0.35 + Math.random() * 1.85,
        r: 1.5 + Math.random() * 2.3,
        life: 0.95 + Math.random() * 0.25,
        decay: 0.018 + Math.random() * 0.014,
        phase: Math.random() * 6.28,
        age: 0,
      });
    }
    if (!rafId) rafId = requestAnimationFrame(tick);
  };

  document.addEventListener('click', (event) => {
    const btn = event.target?.closest?.('.wood-btn');
    if (btn && !btn.disabled) {
      spawnBurst(btn);
    }
  }, true);
}
