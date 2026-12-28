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

    // Encode linear WebGLRenderTarget output to sRGB so dark midtones stay readable
    color = pow(max(color, vec3(0.0)), vec3(1.0 / 2.2));

    // Subtle dark vignette framing the flashlight cone
    vec2 centered = vUv - 0.5;
    float vig = 1.0 - dot(centered, centered) * uVignetteStrength;
    color *= clamp(vig, 0.3, 1.0);

    // Subtle animated film grain
    float grain = (hash12(pixelCoord + floor(uTime * 18.0)) - 0.5) * uGrainStrength;
    color += grain;

    // PS1 ordered dithering + color depth quantization
    float dither = bayer4x4(pixelCoord) * (uDitherStrength / uColorDepth);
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
      fogColor: options.fogColor ?? 0x050811,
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
    this.resize();
  }

  _setupLighting() {
    // Minimal cold night ambient so sides/behind stay dark outside the flashlight beam
    const ambient = new THREE.AmbientLight(0x131d30, 0.34);
    this.scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0x182540, 0x070b14, 0.24);
    this.scene.add(hemi);

    // Real handheld flashlight: tight, focused circular inner beam aimed straight ahead
    this.flashlight = new THREE.SpotLight(0xfff3df, 54.0, 38, Math.PI * 0.145, 0.30, 1.15);
    this.flashlight.position.set(0.16, -0.14, -0.05);

    this.flashlightTarget = new THREE.Object3D();
    this.flashlightTarget.position.set(0, -0.22, -12);
    this.camera.add(this.flashlight);
    this.camera.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // Subtle soft outer optic spill ring (like a real flashlight lens) — NOT a 360° player halo
    this.flashlightSpill = new THREE.SpotLight(0xd8e4f8, 9.5, 22, Math.PI * 0.25, 0.85, 1.35);
    this.flashlightSpill.position.set(0.16, -0.14, -0.05);
    this.flashlightSpill.target = this.flashlightTarget;
    this.camera.add(this.flashlightSpill);

    // Keep tiny nearFill reference for compatibility (effectively off so no 360° halo around player)
    this.nearFill = new THREE.PointLight(0x8aa2c4, 0.0, 4.0, 2.0);
    this.nearFill.position.set(0, -0.2, -0.5);
    this.camera.add(this.nearFill);

    // Low-poly handheld flashlight viewmodel in lower-right corner
    this._createFlashlightViewmodel();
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
      `psx_lambert_${Boolean(params.map)}_${Boolean(params.flatShading)}`;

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
  }

  render(elapsedSec) {
    this._postUniforms.uTime.value = elapsedSec;

    // Pass 1: Render 3D scene into low-resolution render target
    this.renderer.setRenderTarget(this._renderTarget);
    this.renderer.render(this.scene, this.camera);

    // Pass 2: Blit to screen with PS1 dithering, color quantization & film grain
    this.renderer.setRenderTarget(null);
    this.renderer.render(this._postScene, this._postCamera);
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
  }
}
