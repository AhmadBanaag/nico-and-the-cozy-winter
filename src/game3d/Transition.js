import * as THREE from 'three';
import { settings } from '../core/Settings.js';

/**
 * 2D -> 3D Freeze-and-Fold Transition (GDD Day 4 -> Day 5).
 *
 * Captures the final frame of the 2D top-down <canvas> onto a subdivided
 * Three.js plane rendered at PSX resolution, cuts all cozy audio into
 * dead silence, warps & folds the frozen 2D plane into 3D perspective,
 * and drops the player straight into the pitch-black PSX winter forest.
 */

const TOTAL_DURATION = 2.75; // seconds

export class FreezeFoldTransition {
  constructor() {
    this._active = false;
    this._rafId = null;
    this._renderer = null;
    this._scene = null;
    this._camera = null;
    this._mesh = null;
    this._texture = null;
    this._geometry = null;
    this._material = null;
    this._canvas = null;
    this._audioCtx = null;
  }

  get active() {
    return this._active;
  }

  /**
   * Starts the freeze-and-fold transition.
   * @param {HTMLElement} containerEl - Host container (#gameplay-layer)
   * @param {HTMLCanvasElement|null} sourceCanvas - Frozen 2D gameplay canvas (optional fallback)
   * @param {Object} callbacks - { onMidpoint, onComplete }
   */
  play(containerEl, sourceCanvas, { onMidpoint, onComplete } = {}) {
    this.abort();
    this._active = true;

    // 1. Snapshot the 2D canvas immediately so the 2D loop can stop cleanly underneath
    const snap = document.createElement('canvas');
    const srcW = sourceCanvas?.width || 640;
    const srcH = sourceCanvas?.height || 360;
    snap.width = Math.max(1, srcW);
    snap.height = Math.max(1, srcH);
    const sctx = snap.getContext('2d');

    if (sourceCanvas && sourceCanvas.width > 0 && sourceCanvas.height > 0) {
      sctx.drawImage(sourceCanvas, 0, 0, snap.width, snap.height);
    } else {
      // Clean fallback cozy night frame if no 2D canvas was provided
      const grad = sctx.createLinearGradient(0, 0, 0, snap.height);
      grad.addColorStop(0, '#1c2a4d');
      grad.addColorStop(1, '#2f426b');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, snap.width, snap.height);
    }

    // 2. Build low-res PSX transition WebGL canvas overlay
    const aspect = Math.max(0.5, (containerEl.clientWidth || window.innerWidth) / Math.max(1, containerEl.clientHeight || window.innerHeight));
    const internalH = 240;
    const internalW = Math.round(internalH * aspect);

    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(1);
    renderer.setSize(internalW, internalH, false);
    renderer.setClearColor(0x000000, 1);

    const el = renderer.domElement;
    el.className = 'psx-transition-canvas';
    el.style.position = 'absolute';
    el.style.inset = '0';
    el.style.width = '100%';
    el.style.height = '100%';
    el.style.zIndex = '40';
    el.style.imageRendering = 'pixelated';
    el.style.pointerEvents = 'none';
    containerEl.appendChild(el);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);

    const fov = 56;
    const camera = new THREE.PerspectiveCamera(fov, aspect, 0.05, 60);
    const camZ = 2.6;
    camera.position.set(0, 0, camZ);
    camera.lookAt(0, 0, 0);

    // Compute exact plane size to fill the viewport at z = 0
    const planeH = 2 * Math.tan(THREE.MathUtils.degToRad(fov * 0.5)) * camZ;
    const planeW = planeH * aspect;

    const geometry = new THREE.PlaneGeometry(planeW, planeH, 28, 18);
    const basePos = new Float32Array(geometry.attributes.position.array);

    const texture = new THREE.CanvasTexture(snap);
    texture.minFilter = THREE.NearestFilter;
    texture.magFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.SRGBColorSpace;

    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 1.0,
      side: THREE.DoubleSide,
      color: new THREE.Color(0xffffff),
    });

    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);

    this._renderer = renderer;
    this._scene = scene;
    this._camera = camera;
    this._mesh = mesh;
    this._texture = texture;
    this._geometry = geometry;
    this._material = material;
    this._canvas = el;

    // 3. Play unsettling low-frequency warp drop
    this._playWarpDropSound();

    // 4. Animate the 4-beat freeze-and-fold sequence
    const startTime = performance.now();
    let midpointFired = false;

    const tick = (now) => {
      if (!this._active) return;
      const t = (now - startTime) / 1000;

      if (t >= TOTAL_DURATION) {
        this.abort();
        onComplete?.();
        return;
      }

      const posAttr = geometry.attributes.position;

      // Beat 1 (0.00..0.60s): Frozen frame + subtle PSX scanline tear twitches
      if (t < 0.60) {
        const glitch = t > 0.25 ? Math.sin(t * 68) * 0.012 : 0;
        for (let i = 0; i < posAttr.count; i++) {
          const bx = basePos[i * 3];
          const by = basePos[i * 3 + 1];
          const tear = Math.abs(by - Math.sin(t * 24) * 0.6) < 0.14 ? glitch * 3.5 : 0;
          posAttr.setXYZ(i, bx + tear, by, 0);
        }
        posAttr.needsUpdate = true;
      }
      // Beat 2 (0.60..1.90s): Fold & pitch 2D world downward into 3D ground plane!
      else if (t < 1.90) {
        if (!midpointFired) {
          midpointFired = true;
          onMidpoint?.();
        }
        const p = (t - 0.60) / 1.30;
        const ease = p * p * (3 - 2 * p);

        // Pitch top-down world backward into a 3D floor plane
        mesh.rotation.x = -ease * 1.24;
        mesh.position.y = -ease * 0.85;
        mesh.position.z = -ease * 1.15;

        // Bend edges upward/inward like folding paper into a dark forest corridor
        for (let i = 0; i < posAttr.count; i++) {
          const bx = basePos[i * 3];
          const by = basePos[i * 3 + 1];
          const edgeFactor = Math.abs(bx) / (planeW * 0.5);
          const foldZ = Math.pow(edgeFactor, 2.2) * ease * 1.35 + Math.sin(by * 3.5 + t * 6.0) * 0.04 * ease;
          posAttr.setXYZ(i, bx, by, foldZ);
        }
        posAttr.needsUpdate = true;

        // Desaturate warm cozy colors into cold blue-black night
        const tint = 1 - ease * 0.55;
        material.color.setRGB(tint * 0.85, tint * 0.9, tint * 1.05);

        // Pull camera forward & down into first-person perspective
        camera.position.set(0, ease * 0.15, camZ - ease * 1.05);
        camera.rotation.z = Math.sin(p * Math.PI) * 0.04;
      }
      // Beat 3 (1.90..2.75s): Collapse & dissolve into true darkness
      else {
        const p = (t - 1.90) / (TOTAL_DURATION - 1.90);
        const ease = 1 - (1 - p) ** 2;

        mesh.rotation.x = -1.24 - ease * 0.30;
        mesh.position.y = -0.85 - ease * 0.65;
        mesh.position.z = -1.15 - ease * 2.2;
        material.opacity = Math.max(0, 1 - ease * 1.12);
        camera.position.z = (camZ - 1.05) - ease * 0.65;
        camera.rotation.z = 0;
      }

      renderer.render(scene, camera);
      this._rafId = requestAnimationFrame(tick);
    };

    renderer.render(scene, camera);
    this._rafId = requestAnimationFrame(tick);
  }

  _playWarpDropSound() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      this._audioCtx = ctx;
      const now = ctx.currentTime;
      const vol = (settings.get('masterVolume') ?? 0.8) * (settings.get('sfxVolume') ?? 0.85);
      if (vol <= 0.001) return;

      // Deep sub-bass pitch drop starting when the fold begins (0.55s)
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(110, now + 0.50);
      osc.frequency.exponentialRampToValueAtTime(28, now + 2.55);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(320, now + 0.50);
      filter.frequency.exponentialRampToValueAtTime(65, now + 2.55);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.setValueAtTime(0.0001, now + 0.48);
      gain.gain.linearRampToValueAtTime(0.28 * vol, now + 0.72);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.65);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + 0.48);
      osc.stop(now + 2.7);
    } catch {
      // Ignore autoplay restrictions
    }
  }

  abort() {
    this._active = false;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    this._geometry?.dispose();
    this._material?.dispose();
    this._texture?.dispose();
    this._renderer?.dispose();
    if (this._canvas?.parentElement) {
      this._canvas.parentElement.removeChild(this._canvas);
    }
    if (this._audioCtx) {
      this._audioCtx.close().catch(() => {});
      this._audioCtx = null;
    }
    this._renderer = null;
    this._scene = null;
    this._camera = null;
    this._mesh = null;
    this._texture = null;
    this._geometry = null;
    this._material = null;
    this._canvas = null;
  }
}
