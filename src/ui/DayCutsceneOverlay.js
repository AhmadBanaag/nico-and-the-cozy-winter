import { audioManager } from '../core/AudioManager.js';

const DAY_CUTSCENES = {
  1: {
    header: 'C:\\WINTER\\COZY_TAPE.EXE — DAY 01',
    status: '[07:15 PM]',
    vhs: 0.12,
    accent: '#f2cf8d',
    steps: [
      { type: 'line', cls: 'accent', text: 'DAY 1  —  7:15 PM', speed: 32, pause: 380 },
      { type: 'line', cls: 'dim', text: '--------------------------------------------------', speed: 5, pause: 180 },
      { type: 'line', cls: 'text', text: 'Winter has come to the little cabin in the pines.', speed: 26, pause: 340 },
      { type: 'line', cls: 'text', text: 'The days are short and the snow is soft.', speed: 26, pause: 360 },
      { type: 'line', cls: 'text', text: '', speed: 1, pause: 80 },
      { type: 'line', cls: 'text', text: 'Gather firewood, simmer warm soup, and wave to', speed: 24, pause: 120 },
      { type: 'line', cls: 'text', text: 'your forest neighbors before the evening chill.', speed: 24, pause: 400 },
      { type: 'line', cls: 'text', text: '', speed: 1, pause: 100 },
      { type: 'line', cls: 'accent', text: '> Stay close to home. Keep the fire going.', speed: 30, pause: 280 },
      { type: 'line', cls: 'accent', text: '> Set the table for two.', speed: 34, pause: 420 },
    ],
  },
  2: {
    header: 'C:\\WINTER\\COZY_TAPE.EXE — DAY 02',
    status: '[07:15 PM]',
    vhs: 0.34,
    accent: '#f2cf8d',
    steps: [
      { type: 'line', cls: 'accent', text: 'DAY 2  —  7:15 PM', speed: 32, pause: 380 },
      { type: 'line', cls: 'dim', text: '--------------------------------------------------', speed: 5, pause: 180 },
      { type: 'line', cls: 'text', text: 'The sky over the clearing is a shade darker tonight.', speed: 26, pause: 400 },
      { type: 'line', cls: 'text', text: 'Build a snowman before the wind picks up.', speed: 26, pause: 340 },
      { type: 'line', cls: 'text', text: '', speed: 1, pause: 100 },
      { type: 'line', cls: 'text', text: 'Some things get lost in winter.', speed: 28, pause: 420 },
      { type: 'line', cls: 'text', text: 'Nico is very good at putting them away.', speed: 28, pause: 460 },
      { type: 'line', cls: 'dim', text: '', speed: 1, pause: 150 },
      { type: 'line', cls: 'dim', text: '  [NOTE] The second bowl is still empty.', speed: 32, pause: 440, glitch: true },
    ],
  },
  3: {
    header: 'C:\\WINTER\\COZY_TAPE.EXE — DAY 03',
    status: '[TRACKING...]',
    vhs: 0.62,
    accent: '#e6c286',
    steps: [
      { type: 'line', cls: 'accent', text: 'DAY 3  —  7:15 PM', speed: 32, pause: 380 },
      { type: 'line', cls: 'dim', text: '--------------------------------------------------', speed: 5, pause: 180 },
      { type: 'line', cls: 'text', text: 'Decorate the cabin and fish by the frozen creek.', speed: 26, pause: 380 },
      { type: 'line', cls: 'text', text: 'The rabbit repeats the exact same greeting.', speed: 28, pause: 420 },
      { type: 'line', cls: 'text', text: '', speed: 1, pause: 120 },
      {
        type: 'correct',
        cls: 'warn',
        prefix: '> CABIN_CHECK: ',
        wrong: 'ALL DOORS ACCOUNTED FOR.',
        right: 'UNUSED DOOR BRIEFLY NOT FOUND.',
        pauseMid: 580,
        glitch: true,
      },
      { type: 'line', cls: 'dim', text: '', speed: 1, pause: 120 },
      { type: 'line', cls: 'text', text: 'Keep the fire lit. Everything is cozy.', speed: 32, pause: 440 },
    ],
  },
  4: {
    header: 'C:\\WINTER\\COZY_TAPE.EXE — DAY 04',
    status: '[SIGNAL_LOST]',
    vhs: 0.95,
    accent: '#e07a7a',
    steps: [
      { type: 'line', cls: 'warn', text: 'DAY 4  —  7:15 PM', speed: 34, pause: 400, glitch: true },
      { type: 'line', cls: 'dim', text: '--------------------------------------------------', speed: 5, pause: 200 },
      { type: 'line', cls: 'text', text: 'The colors have drained from the snow.', speed: 30, pause: 400 },
      { type: 'line', cls: 'text', text: 'Collect one last log for the fireplace.', speed: 30, pause: 460 },
      { type: 'line', cls: 'text', text: '', speed: 1, pause: 160 },
      {
        type: 'correct',
        cls: 'warn',
        prefix: '> ',
        wrong: 'STAY CLOSE TO HOME.',
        right: 'LET ME IN.',
        pauseMid: 720,
        glitch: true,
      },
      { type: 'line', cls: 'dim', text: '', speed: 1, pause: 140 },
      { type: 'line', cls: 'dim', text: '  [ERR] TAPE_END_REACHED — DO NOT OPEN THE DOOR', speed: 24, pause: 400, glitch: true },
    ],
  },
  5: {
    header: 'C:\\WINTER\\MEMORY_DUMP — DAY 05',
    status: '[00:00 ??]',
    vhs: 1.05,
    accent: '#e86868',
    steps: [
      { type: 'line', cls: 'warn', text: 'DAY 5  —  THE HOLLOW WINTER', speed: 34, pause: 420, glitch: true },
      { type: 'line', cls: 'dim', text: '--------------------------------------------------', speed: 5, pause: 180 },
      { type: 'line', cls: 'text', text: 'The cozy world has folded into the dark.', speed: 28, pause: 380 },
      { type: 'line', cls: 'text', text: 'Only your hand-crank flashlight remains.', speed: 28, pause: 400 },
      { type: 'line', cls: 'text', text: '', speed: 1, pause: 120 },
      { type: 'line', cls: 'warn', text: 'Something tall with a red scarf is in the pines.', speed: 30, pause: 460, glitch: true },
      { type: 'line', cls: 'accent', text: '> Find the 4 things you packed away... and get home.', speed: 32, pause: 440 },
    ],
  },
};

/**
 * Fullscreen Cylindrical CRT Terminal Cutscene Overlay (Days 1–5).
 * Includes crisp mechanical typing clicks, escalating VHS static hiss, and glitch crackles.
 */
export class DayCutsceneOverlay {
  constructor(mountEl) {
    this._root = document.createElement('div');
    this._root.className = 'cutscene-layer';
    this._root.setAttribute('aria-label', 'Day Intro Cutscene');
    this._root.innerHTML = `
      <canvas class="cutscene-canvas" data-cutscene-canvas></canvas>
      <div class="crt-snap-overlay" data-cutscene-snap aria-hidden="true">
        <div class="crt-snap-line"></div>
      </div>
    `;
    mountEl.appendChild(this._root);

    this._canvas = this._root.querySelector('[data-cutscene-canvas]');
    this._snapEl = this._root.querySelector('[data-cutscene-snap]');
    this._closing = false;
    this._inLeadIn = false;
    this._srcCanvas = document.createElement('canvas');
    this._srcCanvas.width = 1280;
    this._srcCanvas.height = 720;
    this._sctx = this._srcCanvas.getContext('2d');

    this._gl = null;
    this._glReady = false;
    this._glTex = null;
    this._uTime = null;
    this._uVhs = null;
    this._uGlitch = null;

    this._active = false;
    this._activeDay = 1;
    this._lines = [];
    this._finishedTyping = false;
    this._glitchTimer = 0;
    this._runToken = 0;
    this._timers = [];
    this._rafId = null;
    this._resolveActive = null;

    // Web Audio static bed nodes (cleaned up strictly on close/abort)
    this._staticSrc = null;
    this._staticGain = null;
    this._lastTickAt = 0;

    this._onKeyDown = (e) => {
      if (!this._active) return;
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this._handleAdvance(e.code === 'Escape');
      }
    };
    this._onClick = () => {
      if (!this._active) return;
      this._handleAdvance(false);
    };
    this._onResize = () => this._resizeCanvas();
  }

  _resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(window.innerWidth * dpr));
    const h = Math.max(1, Math.floor(window.innerHeight * dpr));
    if (this._canvas.width !== w || this._canvas.height !== h) {
      this._canvas.width = w;
      this._canvas.height = h;
    }
    if (this._gl) this._gl.viewport(0, 0, w, h);
  }

  get isActive() {
    return this._active;
  }

  _delay(ms, fn) {
    const id = window.setTimeout(fn, ms);
    this._timers.push(id);
    return id;
  }

  _sleep(ms) {
    return new Promise((resolve) => this._delay(ms, resolve));
  }

  _startStaticBed(vhsLevel) {
    this._stopStaticBed();
    try {
      const ctx = audioManager.getContext();
      if (!ctx || ctx.state !== 'running') return;
      const out = audioManager.getBus('ui') || ctx.destination;

      // 2-second loopable soft VHS tape hiss buffer
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let prev = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        prev = prev * 0.72 + w * 0.28;
        data[i] = prev * 0.65;
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1850 + vhsLevel * 900;
      bp.Q.value = 0.85;

      const gain = ctx.createGain();
      const targetVol = 0.03 + vhsLevel * 0.14;
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(targetVol, ctx.currentTime + 0.25);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(out);
      src.start();

      this._staticSrc = src;
      this._staticGain = gain;
    } catch {
      // Ignore if audio context not yet unlocked
    }
  }

  _stopStaticBed() {
    if (this._staticSrc) {
      try {
        this._staticSrc.stop();
        this._staticSrc.disconnect();
      } catch {}
      this._staticSrc = null;
    }
    if (this._staticGain) {
      try {
        this._staticGain.disconnect();
      } catch {}
      this._staticGain = null;
    }
  }

  _playTypeTick(isBackspace = false) {
    const nowMs = performance.now();
    if (nowMs - this._lastTickAt < 28) return;
    this._lastTickAt = nowMs;

    try {
      const ctx = audioManager.getContext();
      if (!ctx || ctx.state !== 'running') return;
      const out = audioManager.getBus('ui') || ctx.destination;
      const now = ctx.currentTime;

      // Crisp, subtle retro terminal keystroke click
      const len = Math.floor(ctx.sampleRate * 0.016);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.0035));
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;

      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = isBackspace
        ? 1100 + Math.random() * 180
        : 2200 + Math.random() * 550;
      filt.Q.value = 2.0;

      const g = ctx.createGain();
      g.gain.value = isBackspace ? 0.22 : 0.16;

      src.connect(filt);
      filt.connect(g);
      g.connect(out);
      src.start(now);
    } catch {}
  }

  _playGlitchCrackle() {
    try {
      const ctx = audioManager.getContext();
      if (!ctx || ctx.state !== 'running') return;
      const out = audioManager.getBus('ui') || ctx.destination;
      const now = ctx.currentTime;

      const len = Math.floor(ctx.sampleRate * 0.11);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const spike = Math.random() < 0.18 ? 1.0 : 0.25;
        data[i] = (Math.random() * 2 - 1) * spike * Math.exp(-i / (ctx.sampleRate * 0.045));
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;

      const filt = ctx.createBiquadFilter();
      filt.type = 'highpass';
      filt.frequency.value = 950;

      const g = ctx.createGain();
      g.gain.value = 0.28;

      src.connect(filt);
      filt.connect(g);
      g.connect(out);
      src.start(now);
    } catch {}
  }

  _initWebGL() {
    if (this._glReady) return Boolean(this._gl);
    this._glReady = true;
    const gl = this._canvas.getContext('webgl');
    if (!gl) return false;

    const vs = `attribute vec2 aPos; varying vec2 vUv; void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos,0.0,1.0); }`;
    const fs = `
      precision mediump float; varying vec2 vUv;
      uniform sampler2D uTex; uniform float uTime; uniform float uVhs; uniform float uGlitch;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        vec2 w = vec2(p.x * (1.0 + 0.16 * p.y * p.y + 0.055 * p.x * p.x), p.y * (1.0 + 0.035 * p.x * p.x + 0.025 * p.y * p.y));
        vec2 c = max(abs(w) - vec2(0.92), 0.0) / 0.08;
        if (abs(w.x) > 0.998 || abs(w.y) > 0.998 || dot(c,c) > 1.0) { gl_FragColor = vec4(0.012,0.015,0.024,1.0); return; }
        vec2 uv = w * 0.5 + 0.5; uv.y = 1.0 - uv.y;

        float bandPos = fract(uTime * (0.10 + uVhs * 0.06));
        float inBand = smoothstep(0.02, 0.0, abs(uv.y - bandPos)) * uVhs;
        uv.x += sin(uv.y * 120.0 + uTime * 26.0) * (0.0022 * inBand + 0.0085 * uGlitch);

        float ca = (0.0012 + uVhs * 0.0018) * abs(p.x) + 0.004 * uGlitch;
        float r = texture2D(uTex, vec2(clamp(uv.x + ca, 0.0, 1.0), uv.y)).r;
        float g = texture2D(uTex, uv).g;
        float b = texture2D(uTex, vec2(clamp(uv.x - ca, 0.0, 1.0), uv.y)).b;
        vec3 col = vec3(r, g, b);

        col *= 0.88 + 0.12 * sin(uv.y * 720.0 * 1.45);
        float snow = hash(vec2(floor(uv.x * 280.0), floor(uv.y * 220.0) + floor(uTime * 24.0)));
        col += vec3(0.09, 0.11, 0.14) * inBand * step(0.68, snow);

        float vig = clamp(1.0 - 0.22 * p.x * p.x - 0.15 * p.y * p.y, 0.34, 1.0);
        gl_FragColor = vec4(col * vig, 1.0);
      }
    `;
    const comp = (t, s) => {
      const sh = gl.createShader(t);
      gl.shaderSource(sh, s);
      gl.compileShader(sh);
      return sh;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, comp(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, comp(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this._gl = gl;
    this._glTex = tex;
    this._uTime = gl.getUniformLocation(prog, 'uTime');
    this._uVhs = gl.getUniformLocation(prog, 'uVhs');
    this._uGlitch = gl.getUniformLocation(prog, 'uGlitch');
    return true;
  }

  _redrawTerminal(now) {
    const cfg = DAY_CUTSCENES[this._activeDay] || DAY_CUTSCENES[1];
    const COLORS = {
      text: '#e6ebf4',
      dim: '#7a8499',
      warn: '#e86868',
      accent: cfg.accent,
    };
    const ctx = this._sctx;
    ctx.fillStyle = '#040508';
    ctx.fillRect(0, 0, 1280, 720);

    ctx.fillStyle = '#141822';
    ctx.fillRect(58, 44, 1164, 40);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.strokeRect(58, 44, 1164, 40);
    ctx.font = 'bold 20px Consolas, "Courier New", monospace';
    ctx.fillStyle = '#e8ecf4';
    ctx.fillText(cfg.header, 78, 70);
    ctx.fillStyle = this._activeDay >= 4 ? '#e86868' : '#8d98b0';
    ctx.fillText(cfg.status, 1020, 70);

    ctx.font = '25px Consolas, "Courier New", monospace';
    let y = 148;
    let lx = 84;
    let ly = y;
    for (const ln of this._lines) {
      ctx.fillStyle = COLORS[ln.cls] || COLORS.text;
      ctx.fillText(ln.text, 84, y);
      lx = 84 + ctx.measureText(ln.text).width + 6;
      ly = y;
      y += 40;
    }

    if (Math.floor(now / 420) % 2 === 0) {
      ctx.fillStyle = this._activeDay >= 4 ? '#e86868' : '#e8ecf4';
      ctx.fillRect(lx, ly - 22, 14, 26);
    }

    if (this._finishedTyping) {
      ctx.font = 'bold 20px Consolas, "Courier New", monospace';
      const alpha = 0.55 + 0.45 * Math.sin(now * 0.005);
      ctx.fillStyle = `rgba(232, 238, 248, ${alpha.toFixed(2)})`;
      ctx.fillText(`[ PRESS SPACE OR CLICK TO BEGIN DAY ${this._activeDay} ]`, 392, 650);
    } else {
      ctx.font = '17px Consolas, "Courier New", monospace';
      ctx.fillStyle = 'rgba(130, 142, 168, 0.65)';
      ctx.fillText('[ESC / CLICK TO SKIP]', 975, 652);
    }
  }

  _startRenderLoop() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    const hasGL = this._initWebGL();
    let prev = performance.now();

    const loop = (now) => {
      if (!this._active) return;
      const dt = Math.min((now - prev) / 1000, 0.05);
      prev = now;
      this._glitchTimer = Math.max(0, this._glitchTimer - dt);
      this._redrawTerminal(now);

      const cfg = DAY_CUTSCENES[this._activeDay] || DAY_CUTSCENES[1];
      if (hasGL && this._gl) {
        const gl = this._gl;
        gl.bindTexture(gl.TEXTURE_2D, this._glTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this._srcCanvas);
        gl.uniform1f(this._uTime, now * 0.001);
        gl.uniform1f(this._uVhs, cfg.vhs);
        gl.uniform1f(this._uGlitch, this._glitchTimer > 0 ? 1.0 : 0.0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        this._canvas.getContext('2d')?.drawImage(this._srcCanvas, 0, 0);
      }
      this._rafId = requestAnimationFrame(loop);
    };
    this._rafId = requestAnimationFrame(loop);
  }

  _playCrtSnapPop() {
    try {
      const ctx = audioManager.getContext();
      if (!ctx || ctx.state !== 'running') return;
      const out = audioManager.getBus('ui') || ctx.destination;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(195, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
      g.gain.setValueAtTime(0.26, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.17);
    } catch {}
  }

  async _closeWithCrtShutoff() {
    if (this._closing) return;
    this._closing = true;
    const done = this._resolveActive;
    this._resolveActive = null;

    // 1. Stop typing & static immediately, then play classic CRT TV power-off line collapse
    this._runToken += 1;
    for (const id of this._timers) window.clearTimeout(id);
    this._timers = [];
    this._stopStaticBed();
    this._canvas.style.opacity = '0';
    this._snapEl.classList.add('is-running');
    this._playCrtSnapPop();

    // 2. Hold 3.0 seconds of quiet darkness after the terminal turns off
    await new Promise((r) => window.setTimeout(r, 3000));
    if (!this._active) return;

    // 3. Smoothly fade out the black screen (850ms) into the Day!
    this._snapEl.classList.remove('is-running');
    this._root.classList.add('is-fading-out');
    await new Promise((r) => window.setTimeout(r, 850));

    this.abort();
    done?.();
  }

  _handleAdvance(forceClose) {
    if (this._closing) return;
    if (forceClose || this._finishedTyping) {
      this._closeWithCrtShutoff();
      return;
    }
    // If still in the 3.5s dark lead-in, allow Esc/click to skip straight to completed terminal
    this._inLeadIn = false;
    this._canvas.style.opacity = '1';
    this._runToken += 1;
    for (const id of this._timers) window.clearTimeout(id);
    this._timers = [];
    const cfg = DAY_CUTSCENES[this._activeDay] || DAY_CUTSCENES[1];
    this._lines = cfg.steps.map((s) => ({
      cls: s.cls || 'text',
      text: s.type === 'correct' ? `${s.prefix}${s.right}` : s.text,
    }));
    this._finishedTyping = true;
    this._startRenderLoop();
  }

  playDay(dayNum) {
    this.abort();
    const cfg = DAY_CUTSCENES[dayNum];
    if (!cfg) return Promise.resolve();

    this._active = true;
    this._closing = false;
    this._inLeadIn = true;
    this._activeDay = dayNum;
    this._lines = [];
    this._finishedTyping = false;
    this._glitchTimer = 0;

    const token = ++this._runToken;
    this._canvas.style.opacity = '0';
    this._snapEl.classList.remove('is-running');
    this._root.classList.add('is-visible');
    this._resizeCanvas();
    window.addEventListener('resize', this._onResize);
    window.addEventListener('keydown', this._onKeyDown, true);
    this._root.addEventListener('click', this._onClick);

    return new Promise((resolve) => {
      this._resolveActive = resolve;

      (async () => {
        // 3.5 seconds of quiet darkness before the CRT terminal snaps on
        await this._sleep(3500);
        if (token !== this._runToken) return;

        this._inLeadIn = false;
        this._canvas.style.opacity = '1';
        this._startStaticBed(cfg.vhs);
        this._startRenderLoop();
        this._resizeCanvas();

        for (const step of cfg.steps) {
          if (token !== this._runToken) return;
          if (step.glitch) {
            this._glitchTimer = 0.34;
            this._playGlitchCrackle();
          }

          const row = { cls: step.cls || 'text', text: '' };
          this._lines.push(row);

          if (step.type === 'line') {
            for (const ch of step.text) {
              if (token !== this._runToken) return;
              row.text += ch;
              if (ch !== ' ' && ch !== '-') this._playTypeTick(false);
              await this._sleep(step.speed + Math.random() * 10);
            }
            await this._sleep(step.pause || 200);
          } else if (step.type === 'correct') {
            for (const ch of step.prefix) {
              if (token !== this._runToken) return;
              row.text += ch;
              if (ch !== ' ') this._playTypeTick(false);
              await this._sleep(24);
            }
            for (const ch of step.wrong) {
              if (token !== this._runToken) return;
              row.text += ch;
              if (ch !== ' ') this._playTypeTick(false);
              await this._sleep(32);
            }
            await this._sleep(step.pauseMid || 600);
            for (let i = 0; i < step.wrong.length; i++) {
              if (token !== this._runToken) return;
              row.text = row.text.slice(0, -1);
              this._playTypeTick(true);
              await this._sleep(32);
            }
            this._glitchTimer = 0.42;
            this._playGlitchCrackle();
            await this._sleep(160);
            for (const ch of step.right) {
              if (token !== this._runToken) return;
              row.text += ch;
              if (ch !== ' ') this._playTypeTick(false);
              await this._sleep(44);
            }
            await this._sleep(380);
          }
        }
        if (token === this._runToken) {
          this._finishedTyping = true;
        }
      })();
    });
  }

  abort() {
    this._runToken += 1;
    this._active = false;
    this._closing = false;
    this._inLeadIn = false;
    this._resolveActive = null;
    for (const id of this._timers) window.clearTimeout(id);
    this._timers = [];
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    this._stopStaticBed();
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('keydown', this._onKeyDown, true);
    this._root.removeEventListener('click', this._onClick);
    this._snapEl.classList.remove('is-running');
    this._canvas.style.opacity = '1';
    this._root.classList.remove('is-visible', 'is-fading-out');
  }
}
