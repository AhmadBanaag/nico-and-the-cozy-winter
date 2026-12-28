import * as THREE from 'three';

/**
 * Reusable PSX-inspired 3D Rendering Pipeline.
 *
 * Features:
 *  - Fixed low-resolution internal WebGLRenderTarget (e.g., 384x216 / 480x270 / 320x240)
 *    upscaled with nearest-neighbor filtering and CSS pixelated rendering.
 *  - Single-pass retro post-processing (PS1 15-bit color quantization, 4x4 Bayer dithering,
 *    subtle animated film grain, and dark tunnel vignette).
 *  - Reusable PSX material factory with screen-space vertex jitter and subtle affine warp.
 *  - Dense THREE.FogExp2 and deliberately dark survival-horror lighting + camera flashlight.
 */

const POST_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const POST_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uColorDepth;
  uniform float uDitherStrength;
  uniform float uGrainStrength;
  uniform float uVignetteStrength;

  varying vec2 vUv;

  // 4x4 Bayer ordered dithering matrix (normalized -0.5..0.5)
  float bayer4x4(vec2 pos) {
    int x = int(mod(pos.x, 4.0));
    int y = int(mod(pos.y, 4.0));
    int index = y * 4 + x;
    float m = 0.0;
    if (index == 0) m = 0.0;
    else if (index == 1) m = 8.0;
    else if (index == 2) m = 2.0;
    else if (index == 3) m = 10.0;
    else if (index == 4) m = 12.0;
    else if (index == 5) m = 4.0;
    else if (index == 6) m = 14.0;
    else if (index == 7) m = 6.0;
    else if (index == 8) m = 3.0;
    else if (index == 9) m = 11.0;
    else if (index == 10) m = 1.0;
    else if (index == 11) m = 9.0;
    else if (index == 12) m = 15.0;
    else if (index == 13) m = 7.0;
    else if (index == 14) m = 13.0;
    else m = 5.0;
    return (m / 16.0) - 0.5;
  }

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    // Snap UV to internal low-res texel centers for crisp PS1 pixels
    vec2 pixelCoord = floor(vUv * uResolution);
    vec2 snappedUv = (pixelCoord + 0.5) / uResolution;

    vec3 color = texture2D(tDiffuse, snappedUv).rgb;

    // Encode linear WebGLRenderTarget output to sRGB so lit midtones stay accurate
    color = pow(max(color, vec3(0.0)), vec3(1.0 / 2.2));

    // Subtle dark vignette framing the flashlight cone
    vec2 centered = vUv - 0.5;
    float vig = 1.0 - dot(centered, centered) * uVignetteStrength;
    color *= clamp(vig, 0.25, 1.0);

    // Mask grain & dithering near pure black so unilluminated areas remain true black (never lifted)
    float luma = dot(color, vec3(0.299, 0.587, 0.114));
    float litMask = smoothstep(0.008, 0.055, luma);

    // Subtle animated film grain (only on illuminated pixels)
    float grain = (hash12(pixelCoord + floor(uTime * 18.0)) - 0.5) * uGrainStrength * litMask;
    color += grain;

    // PS1 ordered dithering + color depth quantization (only on illuminated pixels)
    float dither = bayer4x4(pixelCoord) * (uDitherStrength / uColorDepth) * litMask;
    color = floor((clamp(color, 0.0, 1.0) + dither) * uColorDepth + 0.5) / uColorDepth;

    gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  }
`;

export class PsxRenderer {
  constructor(containerEl, options = {}) {
    this._container = containerEl;
    this.config = {
      internalWidth: options.internalWidth ?? 426,
      internalHeight: options.internalHeight ?? 240,
      vertexJitterResolution: options.vertexJitterResolution ?? 160.0,
      affineStrength: options.affineStrength ?? 0.28,
      fogColor: options.fogColor ?? 0x000000,
      fogDensity: options.fogDensity ?? 0.072,
      colorDepth: options.colorDepth ?? 28.0, // ~5-bit retro banding
      ditherStrength: options.ditherStrength ?? 0.85,
      grainStrength: options.grainStrength ?? 0.042,
      vignetteStrength: options.vignetteStrength ?? 1.15,
    };

    this._patchedShaders = new Set();

    // Core WebGL renderer (no antialiasing for authentic crisp pixels)
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.canvas = this.renderer.domElement;
    this.canvas.className = 'psx-canvas';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.display = 'block';
    this.canvas.style.imageRendering = 'pixelated';

    this._container.innerHTML = '';
    this._container.appendChild(this.canvas);

    // Main 3D scene & dense horror fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.config.fogColor);
    this.scene.fog = new THREE.FogExp2(this.config.fogColor, this.config.fogDensity);

    // First-person camera
    const aspect = this.config.internalWidth / this.config.internalHeight;
    this.camera = new THREE.PerspectiveCamera(68, aspect, 0.1, 65);
    this.scene.add(this.camera);

    // Deliberately minimal, dark horror lighting
    this._setupLighting();

    // Low-resolution offscreen render target
    this._renderTarget = new THREE.WebGLRenderTarget(
      this.config.internalWidth,
      this.config.internalHeight,
      {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        format: THREE.RGBAFormat,
        depthBuffer: true,
        generateMipmaps: false,
      },
    );

    // Single-pass retro post-processing quad
    this._postScene = new THREE.Scene();
    this._postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._postUniforms = {
      tDiffuse: { value: this._renderTarget.texture },
      uResolution: { value: new THREE.Vector2(this.config.internalWidth, this.config.internalHeight) },
      uTime: { value: 0 },
      uColorDepth: { value: this.config.colorDepth },
      uDitherStrength: { value: this.config.ditherStrength },
      uGrainStrength: { value: this.config.grainStrength },
      uVignetteStrength: { value: this.config.vignetteStrength },
    };

    const postGeo = new THREE.PlaneGeometry(2, 2);
    const postMat = new THREE.ShaderMaterial({
      vertexShader: POST_VERTEX_SHADER,
      fragmentShader: POST_FRAGMENT_SHADER,
      uniforms: this._postUniforms,
      depthTest: false,
      depthWrite: false,
    });
    this._postMesh = new THREE.Mesh(postGeo, postMat);
    this._postScene.add(this._postMesh);

    this._handleResize = this.resize.bind(this);
    window.addEventListener('resize', this._handleResize);
    this._initRealisticJumpscareLayer();
    this.resize();
  }

  /**
   * Dedicated native-resolution transparent WebGL layer used ONLY for the
   * realistic 3D monster during the jumpscare transformation.
   * Keeps the forest 100% low-res PSX while ONLY the monster renders in high-res 3D.
   */
  _initRealisticJumpscareLayer() {
    this.realisticRenderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.realisticRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.realisticRenderer.outputColorSpace = THREE.SRGBColorSpace;
    this.realisticRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.realisticRenderer.toneMappingExposure = 1.15;

    this.realisticCanvas = this.realisticRenderer.domElement;
    this.realisticCanvas.className = 'realistic-jumpscare-canvas';
    this.realisticCanvas.style.position = 'absolute';
    this.realisticCanvas.style.inset = '0';
    this.realisticCanvas.style.width = '100%';
    this.realisticCanvas.style.height = '100%';
    this.realisticCanvas.style.pointerEvents = 'none';
    this.realisticCanvas.style.opacity = '0';
    this.realisticCanvas.style.display = 'none';
    this.realisticCanvas.style.zIndex = '2';

    this._container.appendChild(this.realisticCanvas);

    this.realisticScene = new THREE.Scene();
    this.realisticCamera = new THREE.PerspectiveCamera(64, 16 / 9, 0.05, 25);
    this.realisticCamera.position.set(0, 1.62, 0);
    this.realisticScene.add(this.realisticCamera);

    // Dramatic close-up horror lighting strictly for the realistic 3D monster
    const key = new THREE.SpotLight(0xfff4e4, 48, 12, Math.PI * 0.34, 0.45, 1.2);
    key.position.set(0.22, 0.12, 0.15);
    const keyTarget = new THREE.Object3D();
    keyTarget.position.set(0, 0.15, -3.0);
    this.realisticCamera.add(key);
    this.realisticCamera.add(keyTarget);
    key.target = keyTarget;

    const rim = new THREE.DirectionalLight(0x6c88b8, 1.35);
    rim.position.set(-2.5, 3.5, 2.0);
    this.realisticScene.add(rim);

    const fill = new THREE.AmbientLight(0x1b2230, 0.45);
    this.realisticScene.add(fill);

    this._realisticOverlayOpacity = 0;
  }

  setRealisticOverlayOpacity(opacity) {
    const clamped = Math.max(0, Math.min(1, opacity));
    this._realisticOverlayOpacity = clamped;
    if (!this.realisticCanvas) return;
    if (clamped <= 0.001) {
      this.realisticCanvas.style.display = 'none';
      this.realisticCanvas.style.opacity = '0';
    } else {
      this.realisticCanvas.style.display = 'block';
      this.realisticCanvas.style.opacity = clamped.toFixed(3);
    }
  }

  _setupLighting() {
    // True darkness: zero global ambient or hemisphere fill so unilluminated trees
    // merge completely into blackness with zero visible silhouettes.
    // Only intentional light sources (flashlight, cabin window, etc.) reveal geometry.

    // Real handheld flashlight: tight, focused circular inner beam aimed straight ahead
    this.flashlight = new THREE.SpotLight(0xfff3df, 58.0, 38, Math.PI * 0.145, 0.30, 1.15);
    this.flashlight.position.set(0.16, -0.14, -0.05);

    this.flashlightTarget = new THREE.Object3D();
    this.flashlightTarget.position.set(0, -0.22, -12);
    this.camera.add(this.flashlight);
    this.camera.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // Subtle soft outer optic spill ring (like a real flashlight lens)
    this.flashlightSpill = new THREE.SpotLight(0xd8e4f8, 10.0, 22, Math.PI * 0.25, 0.85, 1.35);
    this.flashlightSpill.position.set(0.16, -0.14, -0.05);
    this.flashlightSpill.target = this.flashlightTarget;
    this.camera.add(this.flashlightSpill);

    // Low-poly handheld flashlight viewmodel in lower-right corner
    this._createFlashlightViewmodel();

    // Floating low-poly PSX red mittens for Hold [H] Warm Hands (alternating over-under rub)
    this._createWarmHandsViewmodel();
  }

  _createWarmHandsViewmodel() {
    const group = new THREE.Group();
    const mittenMat = this.createPsxMaterial({ color: 0xa42a2e, flatShading: true });
    const thumbMat = this.createPsxMaterial({ color: 0x7e1e22, flatShading: true });
    const cuffMat = this.createPsxMaterial({ color: 0xc2cfe0, flatShading: true });

    const buildMitten = (side) => {
      const m = new THREE.Group();

      // Main faceted low-poly mitten palm/fingers
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.048, 0.145), mittenMat);
      m.add(palm);

      // Tapered rounded-ish low-poly mitten fingertip cap
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.040, 0.055), mittenMat);
      tip.position.set(0, 0, -0.088);
      m.add(tip);

      // Thumb on inner side
      const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.036, 0.072), thumbMat);
      thumb.position.set(-side * 0.062, -0.005, -0.015);
      thumb.rotation.y = side * 0.45;
      m.add(thumb);

      // Short floating white winter cuff (no arm!)
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.055, 6), cuffMat);
      cuff.rotation.x = Math.PI * 0.5;
      cuff.position.set(0, 0, 0.095);
      m.add(cuff);

      return m;
    };

    this._leftMitten = buildMitten(-1);
    this._rightMitten = buildMitten(1);
    group.add(this._leftMitten, this._rightMitten);

    // Tiny ultra-short-range light strictly on the mittens when warming (0.7m reach, never lights trees)
    this._handsLight = new THREE.PointLight(0xdce6f5, 0, 0.72, 2.0);
    this._handsLight.position.set(0, 0.14, 0.08);
    group.add(this._handsLight);

    group.position.set(0, -0.45, -0.42);
    group.visible = false;
    this.camera.add(group);
    this.warmHandsGroup = group;
  }

  /**
   * Animates the floating PSX mittens (Hold [H]) and the hand-crank dynamo
   * flashlight viewmodel (Hold [R]).
   */
  updateWarmHands(handRaise, elapsedSec, isMoving, isRunning, crankRaise = 0) {
    // 1. Flashlight viewmodel sway, dip (Hold H), or raise & dynamo crank (Hold R)
    if (this.flashlightModel) {
      const sway = isMoving ? Math.sin(elapsedSec * (isRunning ? 11 : 6.5)) : 0;
      const swayAmp = isRunning ? 0.018 : 0.008;
      const crankJolt = crankRaise > 0.05 ? Math.sin(elapsedSec * 22.0) * 0.006 * crankRaise : 0;
      this.flashlightModel.position.y = -0.22 + sway * swayAmp - handRaise * 0.24 + crankRaise * 0.06 + crankJolt;
      this.flashlightModel.position.x = 0.24 + Math.cos(elapsedSec * 3.2) * (swayAmp * 0.4) + handRaise * 0.08 - crankRaise * 0.07;
      this.flashlightModel.rotation.x = 0.06 - handRaise * 0.75 + crankRaise * 0.14;
      this.flashlightModel.rotation.y = 0.12 + crankRaise * 0.36;
      this.flashlightModel.rotation.z = crankRaise * 0.22 + crankJolt * 4.0;

      if (this._crankPivot) {
        if (crankRaise > 0.05) {
          this._crankPivot.rotation.x -= 0.32 * crankRaise;
        }
      }
    }

    // Dip flashlight aim downward slightly while rubbing hands
    if (this.flashlightTarget) {
      this.flashlightTarget.position.y = -0.22 - handRaise * 4.2;
    }

    // 2. Floating PSX mittens alternating over-under rub
    if (!this.warmHandsGroup) return;
    if (handRaise <= 0.01) {
      this.warmHandsGroup.visible = false;
      this._handsLight.intensity = 0;
      return;
    }

    this.warmHandsGroup.visible = true;
    this.warmHandsGroup.position.set(0, -0.44 + handRaise * 0.26, -0.40);
    this._handsLight.intensity = 0.75 * handRaise;

    // Smoothly alternate which hand is on top every ~2 rubs so the motion feels natural
    const swapWave = Math.sin(elapsedSec * 2.1); // -1..+1
    const topBlend = Math.max(-1, Math.min(1, swapWave * 2.2)); // smooth plateau at +1 (right on top) or -1 (left on top)
    const rub = Math.sin(elapsedSec * 14.5) * handRaise;

    const topY = 0.032;
    const botY = -0.022;
    const rightY = botY + (topBlend * 0.5 + 0.5) * (topY - botY);
    const leftY = topY - (topBlend * 0.5 + 0.5) * (topY - botY);

    // Top hand glides briskly across the back of the lower hand; lower hand counters slightly
    const rightIsTop = topBlend >= 0;
    const rightSlide = rightIsTop ? rub * 0.055 : -rub * 0.016;
    const leftSlide = rightIsTop ? -rub * 0.016 : rub * 0.055;

    this._leftMitten.position.set(-0.028 + leftSlide * 0.75, leftY, leftSlide * 0.45);
    this._leftMitten.rotation.set(0.28, -0.58, -0.18 + (rightIsTop ? 0 : rub * 0.14));

    this._rightMitten.position.set(0.028 - rightSlide * 0.75, rightY, rightSlide * 0.45);
    this._rightMitten.rotation.set(0.28, 0.58, 0.18 - (rightIsTop ? rub * 0.14 : 0));
  }

  _createFlashlightViewmodel() {
    const group = new THREE.Group();
    const bodyMat = this.createPsxMaterial({ color: 0x1d2028, flatShading: true });
    const headMat = this.createPsxMaterial({ color: 0x2b303c, flatShading: true });

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.26, 7), bodyMat);
    body.rotation.x = Math.PI * 0.5;
    group.add(body);

    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.036, 0.08, 7), headMat);
    head.rotation.x = Math.PI * 0.5;
    head.position.z = -0.15;
    group.add(head);

    // Side dynamo hand-crank lever (spins visibly when holding [R])
    const crankMat = this.createPsxMaterial({ color: 0x626b7a, flatShading: true });
    const crankPivot = new THREE.Group();
    crankPivot.position.set(-0.036, 0.0, 0.02);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.055, 0.012), crankMat);
    arm.position.set(-0.006, 0.024, 0);
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.028, 5), headMat);
    knob.rotation.z = Math.PI * 0.5;
    knob.position.set(-0.022, 0.048, 0);
    crankPivot.add(arm, knob);
    group.add(crankPivot);
    this._crankPivot = crankPivot;

    group.position.set(0.24, -0.22, -0.36);
    group.rotation.set(0.06, 0.12, 0);
    this.camera.add(group);
    this.flashlightModel = group;
  }

  /**
   * Reusable PSX material helper.
   * Uses matte per-pixel MeshPhongMaterial (zero specular gloss) so the
   * flashlight projects a crisp circular beam onto snow & trees while still
   * applying screen-space vertex jitter, subtle affine UV warp, and FogExp2.
   */
  createPsxMaterial(params = {}) {
    const mat = new THREE.MeshPhongMaterial({
      flatShading: true,
      shininess: 0,
      specular: 0x000000,
      ...params,
    });

    const jitterRes = this.config.vertexJitterResolution;
    const affine = this.config.affineStrength;

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uJitterRes = { value: jitterRes };
      shader.uniforms.uAffineStrength = { value: affine };
      this._patchedShaders.add(shader);

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uJitterRes;
           uniform float uAffineStrength;
           varying float vPsxAffineW;`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
           // PS1 screen-space vertex snapping (vertex jitter)
           if (uJitterRes > 0.0 && gl_Position.w > 0.001) {
             vec4 snapped = gl_Position;
             snapped.xyz = gl_Position.xyz / gl_Position.w;
             vec2 grid = vec2(uJitterRes, uJitterRes * 0.75);
             snapped.xy = floor(grid * snapped.xy + 0.5) / grid;
             snapped.xyz *= gl_Position.w;
             gl_Position = snapped;
           }
           vPsxAffineW = mix(1.0, max(gl_Position.w, 0.2), uAffineStrength);`,
        );

      // Subtle affine-like UV warp when a texture map is present
      if (params.map) {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
           #ifdef USE_MAP
             vMapUv *= vPsxAffineW;
           #endif`,
        );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
             varying float vPsxAffineW;`,
          )
          .replace(
            '#include <map_fragment>',
            `#ifdef USE_MAP
               vec4 sampledDiffuseColor = texture2D( map, vMapUv / max(vPsxAffineW, 0.001) );
               diffuseColor *= sampledDiffuseColor;
             #endif`,
          );
      }
    };

    mat.customProgramCacheKey = () =>
      `psx_phong_${Boolean(params.map)}_${Boolean(params.flatShading)}_${Boolean(params.vertexColors)}`;

    return mat;
  }

  /**
   * Generates a low-resolution nearest-neighbor procedural canvas texture.
   */
  createPixelTexture(drawFn, width = 64, height = 64, repeatX = 1, repeatY = 1) {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d');
    drawFn(ctx, width, height);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.needsUpdate = true;
    return tex;
  }

  /** Dynamically adjust internal PSX resolution (e.g., 320x240 or 480x270) */
  setInternalResolution(width, height) {
    this.config.internalWidth = width;
    this.config.internalHeight = height;
    this._renderTarget.setSize(width, height);
    this._postUniforms.uResolution.value.set(width, height);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  setFogDensity(density) {
    this.config.fogDensity = density;
    if (this.scene.fog) {
      this.scene.fog.density = density;
    }
  }

  setVertexJitter(resolution) {
    this.config.vertexJitterResolution = resolution;
    for (const shader of this._patchedShaders) {
      if (shader.uniforms.uJitterRes) {
        shader.uniforms.uJitterRes.value = resolution;
      }
    }
  }

  resize() {
    if (!this._container) return;
    const rect = this._container.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const viewportAspect = w / h;

    // Keep configured internal height and adapt width to preserve aspect ratio cleanly
    const internalH = this.config.internalHeight;
    const internalW = Math.max(160, Math.round(internalH * viewportAspect));

    this.config.internalWidth = internalW;
    this._renderTarget.setSize(internalW, internalH);
    this._postUniforms.uResolution.value.set(internalW, internalH);

    // Set drawing buffer to low-res internal size; CSS scales it up with pixelated filtering
    this.renderer.setSize(internalW, internalH, false);
    this.camera.aspect = viewportAspect;
    this.camera.updateProjectionMatrix();

    // Keep native-HD realistic jumpscare layer synced to full viewport resolution
    if (this.realisticRenderer && this.realisticCamera) {
      this.realisticRenderer.setSize(w, h, false);
      this.realisticCamera.aspect = viewportAspect;
      this.realisticCamera.updateProjectionMatrix();
    }
  }

  render(elapsedSec) {
    this._postUniforms.uTime.value = elapsedSec;

    // Pass 1: Render 3D forest into low-resolution PSX render target
    this.renderer.setRenderTarget(this._renderTarget);
    this.renderer.render(this.scene, this.camera);

    // Pass 2: Blit low-res PSX forest to screen with dithering, color quantization & film grain
    this.renderer.setRenderTarget(null);
    this.renderer.render(this._postScene, this._postCamera);

    // Pass 3 (Jumpscare ONLY): Render high-detail 3D realistic monster at native HD over PSX forest
    if (this._realisticOverlayOpacity > 0.001 && this.realisticRenderer) {
      this.realisticRenderer.render(this.realisticScene, this.realisticCamera);
    }
  }

  dispose() {
    window.removeEventListener('resize', this._handleResize);
    this._renderTarget.dispose();
    this._postMesh.geometry.dispose();
    this._postMesh.material.dispose();
    this.renderer.dispose();
    this._patchedShaders.clear();
    if (this.canvas && this.canvas.parentElement) {
      this.canvas.parentElement.removeChild(this.canvas);
    }
    if (this.realisticRenderer) {
      this.realisticRenderer.dispose();
    }
    if (this.realisticCanvas && this.realisticCanvas.parentElement) {
      this.realisticCanvas.parentElement.removeChild(this.realisticCanvas);
    }
  }
}
