import { audioManager } from '../core/AudioManager.js';
import { terminalAudio } from './TerminalAudio.js';

/**
 * Manages the Phase 6 Ending presentation screens:
 *  - Bad (Lost): Pure black screen + 3 unanswered wooden door knocks (runs right after 3D JumpscareSequence)
 *  - Neutral (Warm) & True (Goodbye):
 *      Transition A (Sudden CRT Shut-Off Snap -> 0.5s pitch-black silence)
 *      -> Hard cut into a WebGL Cylindrical CRT Classic CMD Terminal typing out
 *         eerie memory-archive logs with backspace self-corrections and glitch tears.
 */
export class EndingOverlay {
  constructor(mountEl) {
    this._root = document.createElement('div');
    this._root.className = 'ending-layer';
    this._root.setAttribute('aria-label', 'Ending Presentation');

    this._root.innerHTML = `
      <div class="blackout-screen" data-blackout>
        <div class="blackout-text" data-blackout-text></div>
      </div>

      <div class="crt-snap-overlay" data-crt-snap aria-hidden="true">
        <div class="crt-snap-line"></div>
      </div>

      <div class="cmd-ending-screen" data-cmd-screen>
        <canvas class="cmd-crt-canvas" data-cmd-canvas></canvas>
        <div class="cmd-ending-actions" data-cmd-actions></div>
      </div>
    `;

    mountEl.appendChild(this._root);

    this._blackoutEl = this._root.querySelector('[data-blackout]');
    this._blackoutTextEl = this._root.querySelector('[data-blackout-text]');
    this._crtSnapEl = this._root.querySelector('[data-crt-snap]');
    this._cmdScreenEl = this._root.querySelector('[data-cmd-screen]');
    this._cmdCanvas = this._root.querySelector('[data-cmd-canvas]');
    this._cmdActionsEl = this._root.querySelector('[data-cmd-actions]');

    this._timers = [];
    this._runToken = 0;
    this._rafId = null;
    this._lines = [];
    this._glitchTimer = 0;

    // Offscreen 2D canvas for crisp full-screen 16:9 CMD terminal text rendering
    this._srcCanvas = document.createElement('canvas');
    this._srcCanvas.width = 1280;
    this._srcCanvas.height = 720;
    this._sctx = this._srcCanvas.getContext('2d');
    this._onResize = () => this._resizeCanvas();

    // Lazy WebGL Cylindrical CRT renderer state
    this._gl = null;
    this._glReady = false;
    this._glTex = null;
    this._uTime = null;
    this._uGlitch = null;
  }

  _delay(ms, fn) {
    const id = window.setTimeout(fn, ms);
    this._timers.push(id);
    return id;
  }

  _sleep(ms) {
    return new Promise((resolve) => this._delay(ms, resolve));
  }

  _playCrtPowerOffPop() {
    terminalAudio.playPowerOff();
  }

  _initCylindricalWebGL() {
    if (this._glReady) return Boolean(this._gl);
    this._glReady = true;
    const gl = this._cmdCanvas.getContext('webgl');
    if (!gl) return false;

    const vs = `
      attribute vec2 aPos;
      varying vec2 vUv;
      void main() {
        vUv = aPos * 0.5 + 0.5;
        gl_Position = vec4(aPos, 0.0, 1.0);
      }
    `;
    const fs = `
      precision mediump float;
      varying vec2 vUv;
      uniform sampler2D uTex;
      uniform float uTime;
      uniform float uGlitch;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;

        // Cylindrical CRT glass projection
        vec2 warped = vec2(
          p.x * (1.0 + 0.22 * (p.y * p.y) + 0.07 * (p.x * p.x)),
          p.y * (1.0 + 0.05 * (p.x * p.x) + 0.03 * (p.y * p.y))
        );

        vec2 corner = max(abs(warped) - vec2(0.89), 0.0) / 0.105;
        if (abs(warped.x) > 0.995 || abs(warped.y) > 0.995 || dot(corner, corner) > 1.0) {
          gl_FragColor = vec4(0.02, 0.025, 0.04, 1.0);
          return;
        }

        vec2 uv = warped * 0.5 + 0.5;
        uv.y = 1.0 - uv.y;

        // Drifting VHS tracking bar + brief glitch tear on creepy self-corrections
        float bandPos = fract(uTime * 0.13);
        float inBand = smoothstep(0.02, 0.0, abs(uv.y - bandPos));
        uv.x += sin(uv.y * 120.0 + uTime * 28.0) * (0.0022 * inBand + 0.009 * uGlitch);

        float ca = 0.0020 * abs(p.x) + 0.004 * uGlitch;
        float r = texture2D(uTex, vec2(clamp(uv.x + ca, 0.0, 1.0), uv.y)).r;
        float g = texture2D(uTex, uv).g;
        float b = texture2D(uTex, vec2(clamp(uv.x - ca, 0.0, 1.0), uv.y)).b;
        vec3 col = vec3(r, g, b);

        // Curved horizontal CRT scanlines
        col *= 0.85 + 0.15 * sin(uv.y * 540.0 * 1.65);

        // Faint static snow inside tracking bar
        float snow = hash(vec2(floor(uv.x * 260.0), floor(uv.y * 200.0) + floor(uTime * 24.0)));
        col += vec3(0.09, 0.11, 0.14) * inBand * step(0.68, snow);

        // Cylindrical glass vignette + faint tube reflection
        float vig = clamp(1.0 - 0.28 * (p.x * p.x) - 0.20 * (p.y * p.y), 0.28, 1.0);
        float sheen = max(0.0, 1.0 - dot(p + vec2(0.45, -0.52), p + vec2(0.45, -0.52)) * 1.4) * 0.045;
        col = col * vig + vec3(sheen);

        gl_FragColor = vec4(col, 1.0);
      }
    `;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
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
    this._uGlitch = gl.getUniformLocation(prog, 'uGlitch');
    return true;
  }

  _resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(window.innerWidth * dpr));
    const h = Math.max(1, Math.floor(window.innerHeight * dpr));
    if (this._cmdCanvas.width !== w || this._cmdCanvas.height !== h) {
      this._cmdCanvas.width = w;
      this._cmdCanvas.height = h;
    }
    if (this._gl) this._gl.viewport(0, 0, w, h);
  }

  _redrawTerminalCanvas(now) {
    const ctx = this._sctx;
    const COLORS = {
      text: '#e8ecf4',
      dim: '#7b8496',
      warn: '#e86868',
      accent: '#f2cf8d',
    };

    ctx.fillStyle = '#040507';
    ctx.fillRect(0, 0, 1280, 720);

    // Classic CMD title bar (enlarged full-screen, cleanly inset inside cylindrical FOV)
    ctx.fillStyle = '#161a22';
    ctx.fillRect(58, 44, 1164, 40);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.strokeRect(58, 44, 1164, 40);
    ctx.font = 'bold 20px Consolas, "Courier New", monospace';
    ctx.fillStyle = '#e8ecf4';
    ctx.fillText('C:\\WINDOWS\\system32\\cmd.exe — NICO.EXE', 78, 70);
    ctx.fillStyle = '#7b8496';
    ctx.fillText('[SESSION_CLOSED]', 1020, 70);

    ctx.font = '23px Consolas, "Courier New", monospace';
    let y = 132;
    let lastX = 82;
    let lastY = y;
    for (const ln of this._lines) {
      ctx.fillStyle = COLORS[ln.cls] || COLORS.text;
      ctx.fillText(ln.text, 82, y);
      lastX = 82 + ctx.measureText(ln.text).width + 6;
      lastY = y;
      y += 33;
    }

    // Blinking block cursor
    if (Math.floor(now / 420) % 2 === 0) {
      ctx.fillStyle = '#e8ecf4';
      ctx.fillRect(lastX, lastY - 20, 13, 24);
    }
  }

  _startRenderLoop() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    const hasGL = this._initCylindricalWebGL();
    this._resizeCanvas();
    window.addEventListener('resize', this._onResize);
    let prev = performance.now();

    const loop = (now) => {
      const dt = Math.min((now - prev) / 1000, 0.05);
      prev = now;
      this._glitchTimer = Math.max(0, this._glitchTimer - dt);

      this._redrawTerminalCanvas(now);

      if (hasGL && this._gl) {
        const gl = this._gl;
        gl.bindTexture(gl.TEXTURE_2D, this._glTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this._srcCanvas);
        gl.uniform1f(this._uTime, now * 0.001);
        gl.uniform1f(this._uGlitch, this._glitchTimer > 0 ? 1.0 : 0.0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        const fallback = this._cmdCanvas.getContext('2d');
        fallback?.drawImage(this._srcCanvas, 0, 0);
      }

      this._rafId = requestAnimationFrame(loop);
    };
    this._rafId = requestAnimationFrame(loop);
  }

  clear() {
    this._runToken += 1;
    for (const id of this._timers) window.clearTimeout(id);
    this._timers = [];
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    window.removeEventListener('resize', this._onResize);
    this._lines = [];
    this._glitchTimer = 0;
    terminalAudio.stopStaticBed();
    this._root.classList.remove('is-visible', 'is-instant');
    this._blackoutEl.classList.remove('is-active');
    this._blackoutTextEl.textContent = '';
    this._crtSnapEl.classList.remove('is-running');
    this._cmdScreenEl.classList.remove('is-active');
    this._cmdActionsEl.classList.remove('is-visible');
    this._cmdActionsEl.innerHTML = '';
  }

  /**
   * Synthesizes a realistic, unsettling metallic spoon scraping against an empty ceramic bowl.
   */
  _playSpoonScrape() {
    try {
      const ctx = audioManager.getContext();
      if (!ctx || ctx.state !== 'running') return;
      const out = audioManager.getBus('ui') || ctx.destination;
      const now = ctx.currentTime;

      const dur = 0.42;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const t = i / ctx.sampleRate;
        const env = Math.sin((t / dur) * Math.PI) * Math.exp(-t * 1.4);
        // Subtle metallic-on-ceramic friction harmonics
        const ring =
          Math.sin(Math.PI * 2 * (1860 + t * 240) * t) * 0.28 +
          Math.sin(Math.PI * 2 * (3120 - t * 180) * t) * 0.18;
        const grit = (Math.random() * 2 - 1) * 0.42;
        data[i] = (ring + grit) * env;
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2150, now);
      bp.frequency.linearRampToValueAtTime(2650, now + dur);
      bp.Q.value = 3.2;

      const g = ctx.createGain();
      g.gain.value = 0.45;

      src.connect(bp);
      bp.connect(g);
      g.connect(out);
      src.start(now);
    } catch {}
  }

  /**
   * Bad Ending Blackout (follows the sudden 3D JumpscareSequence):
   * Pure black silence -> 3 slow echoes of a spoon scraping an empty bowl
   * -> 3 full seconds of lingering dread before returning Nico to the forest.
   */
  playBadEndingBlackout({ onComplete }) {
    this.clear();
    this._root.classList.add('is-visible');
    this._blackoutEl.classList.add('is-active');
    this._blackoutTextEl.textContent = '';

    this._delay(850, () => {
      this._playSpoonScrape();
      this._blackoutTextEl.textContent = 'Scrape...';
    });

    this._delay(850 + 820, () => {
      this._playSpoonScrape();
      this._blackoutTextEl.textContent = 'Scrape...  scrape...';
    });

    this._delay(850 + 1640, () => {
      this._playSpoonScrape();
      this._blackoutTextEl.textContent = 'Scrape...  scrape...  scrape...';
    });

    this._delay(850 + 1640 + 3000, () => {
      this.clear();
      onComplete?.();
    });
  }

  /**
   * Shared Transition A (Sudden CRT Power-Off Snap -> 0.55s black silence)
   * -> Hard cut into Cylindrical Classic CMD Terminal typing script.
   */
  async _playCmdEnding(script, buttons) {
    this.clear();
    const token = ++this._runToken;

    // 1. Sudden CRT TV Shut-Off Collapse (no soft fade!)
    this._root.classList.add('is-visible', 'is-instant');
    this._crtSnapEl.classList.add('is-running');
    this._playCrtPowerOffPop();

    // Hold 3.8 seconds of eerie pitch-black silence before snapping the Cylindrical CMD terminal on
    await this._sleep(3800);
    if (token !== this._runToken) return;

    this._crtSnapEl.classList.remove('is-running');
    this._cmdScreenEl.classList.add('is-active');
    terminalAudio.playPowerOn();
    terminalAudio.startStaticBed(0.55);
    this._startRenderLoop();

    // 2. Type out the weird memory-archive CMD script with mechanical key clacks & glitch crackles
    for (const step of script) {
      if (token !== this._runToken) return;
      if (step.glitch) {
        this._glitchTimer = 0.36;
        terminalAudio.playGlitchTear();
      }

      const row = { cls: step.cls || 'text', text: '' };
      this._lines.push(row);

      if (step.type === 'line') {
        for (const ch of step.text) {
          if (token !== this._runToken) return;
          row.text += ch;
          if (ch !== ' ') terminalAudio.playKey(false);
          await this._sleep(step.speed + Math.random() * 12);
        }
        await this._sleep(step.pause || 200);
      } else if (step.type === 'correct') {
        for (const ch of step.prefix) {
          if (token !== this._runToken) return;
          row.text += ch;
          if (ch !== ' ') terminalAudio.playKey(false);
          await this._sleep(22);
        }
        for (const ch of step.wrong) {
          if (token !== this._runToken) return;
          row.text += ch;
          if (ch !== ' ') terminalAudio.playKey(false);
          await this._sleep(32);
        }
        await this._sleep(step.pauseMid || 640);
        for (let i = 0; i < step.wrong.length; i++) {
          if (token !== this._runToken) return;
          row.text = row.text.slice(0, -1);
          terminalAudio.playKey(true);
          await this._sleep(34);
        }
        terminalAudio.playGlitchTear();
        await this._sleep(160);
        for (const ch of step.right) {
          if (token !== this._runToken) return;
          row.text += ch;
          if (ch !== ' ') terminalAudio.playKey(false);
          await this._sleep(32);
        }
        await this._sleep(380);
      }
    }

    if (token !== this._runToken) return;
    this._renderCmdButtons(buttons);
  }

  showNeutralEnding({ onRestartDay, onMainMenu }) {
    const script = [
      { type: 'line', cls: 'dim', text: 'WINTER_ARCHIVE_OS [Version 1.94.05]', speed: 12, pause: 240 },
      { type: 'line', cls: 'dim', text: '(c) 1994 Hollow Pine Memory Tape. All rights reserved.', speed: 10, pause: 360 },
      { type: 'line', cls: 'dim', text: '', speed: 1, pause: 100 },
      { type: 'line', cls: 'text', text: 'C:\\NICO> verify_door --lock', speed: 30, pause: 320 },
      { type: 'line', cls: 'dim', text: '  [OK] CABIN_DOOR_LATCHED', speed: 14, pause: 180 },
      { type: 'line', cls: 'warn', text: '  [ERR] BEAR_INCOMPLETE — ROOM_WREN.LOCKED', speed: 18, pause: 440, glitch: true },
      { type: 'line', cls: 'text', text: '  [OK] SOUP_SIMMERING  (PANTRY: EMPTY)', speed: 18, pause: 340 },
      { type: 'line', cls: 'dim', text: '', speed: 1, pause: 80 },
      {
        type: 'correct',
        cls: 'warn',
        prefix: 'C:\\NICO> set_table --bowls ',
        wrong: '1',
        right: '2   // WHY IS THE POT ALWAYS FULL?',
        pauseMid: 680,
        glitch: true,
      },
      { type: 'line', cls: 'dim', text: '', speed: 1, pause: 100 },
      { type: 'line', cls: 'text', text: '  REWINDING TAPE TO DAY_01 ... 7:15 PM', speed: 32, pause: 480 },
      { type: 'line', cls: 'accent', text: '  > EVERYTHING IS WARM AND SAFE.', speed: 44, pause: 420 },
      { type: 'line', cls: 'dim', text: '  [ENDING: WARM — LOOP RESTARTED]', speed: 20, pause: 160 },
    ];

    this._playCmdEnding(script, [
      { label: '> REPLAY_TAPE.EXE', action: () => { this.clear(); onRestartDay?.(); } },
      { label: '> RETURN_TO_MENU', action: () => { this.clear(); onMainMenu?.(); } },
    ]);
  }

  showTrueEnding({ onMainMenu }) {
    const script = [
      { type: 'line', cls: 'dim', text: 'WINTER_ARCHIVE_OS [Version 1.94.05]', speed: 12, pause: 240 },
      { type: 'line', cls: 'text', text: 'C:\\NICO> restore_memory --all', speed: 28, pause: 260 },
      { type: 'line', cls: 'dim', text: '  [OK] BEAR_HEAD.DAT   [OK] BEAR_BODY.DAT', speed: 12, pause: 140 },
      { type: 'line', cls: 'dim', text: '  [OK] BEAR_ARMS.DAT   [OK] BEAR_LEGS.DAT', speed: 12, pause: 320 },
      { type: 'line', cls: 'text', text: "  Wren's room unlocked. Nico sits by the fire and puts the bear together.", speed: 24, pause: 420 },
      { type: 'line', cls: 'dim', text: '', speed: 1, pause: 80 },
      {
        type: 'correct',
        cls: 'warn',
        prefix: '  RECONSTRUCTING: ',
        wrong: 'WREN_TEDDY_BEAR.OBJ',
        right: 'ERROR — IT IS NO LONGER A BEAR.',
        pauseMid: 680,
        glitch: true,
      },
      { type: 'line', cls: 'warn', text: "  Wren's body lies still by the fire. There is nowhere left to hide.", speed: 28, pause: 520, glitch: true },
      { type: 'line', cls: 'warn', text: '  That winter there was no food. Nico survived the only way left.', speed: 28, pause: 580, glitch: true },
      { type: 'line', cls: 'dim', text: '', speed: 1, pause: 100 },
      { type: 'line', cls: 'text', text: '  At the door, the creature shrinks into a small girl in a red scarf.', speed: 28, pause: 480 },
      { type: 'line', cls: 'text', text: '  Morning reaches the pines.', speed: 32, pause: 420 },
      { type: 'line', cls: 'accent', text: '  > WREN... I AM SORRY.', speed: 62, pause: 420 },
      { type: 'line', cls: 'dim', text: '  [TRUE ENDING — TAPE ARCHIVED]', speed: 20, pause: 160 },
    ];

    this._playCmdEnding(script, [
      { label: '> RETURN_TO_MENU', action: () => { this.clear(); onMainMenu?.(); } },
    ]);
  }

  _renderCmdButtons(buttons) {
    this._cmdActionsEl.innerHTML = '';
    for (const def of buttons) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cmd-term-btn';
      btn.textContent = def.label;
      btn.addEventListener('click', async () => {
        audioManager.playClick();
        // Turn off the CMD terminal with the CRT power-off line collapse + shutoff SFX before leaving!
        terminalAudio.stopStaticBed();
        this._cmdActionsEl.classList.remove('is-visible');
        this._cmdScreenEl.classList.remove('is-active');
        this._crtSnapEl.classList.remove('is-running');
        void this._crtSnapEl.offsetWidth;
        this._crtSnapEl.classList.add('is-running');
        this._playCrtPowerOffPop();
        await new Promise((r) => window.setTimeout(r, 340));
        def.action();
      });
      this._cmdActionsEl.appendChild(btn);
    }
    this._cmdActionsEl.classList.add('is-visible');
  }
}
