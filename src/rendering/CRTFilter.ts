/**
 * CRT Post-Processing Filter
 *
 * Applies retro CRT effects to the rendered image:
 * - Scanlines (aligned to internal resolution)
 * - Vignette (darkened edges)
 * - RGB phosphor pattern
 * - Optional bloom/glow
 * - Optional barrel distortion (screen curvature)
 * - Optional chromatic aberration
 */

import GameSettings from '../config/GameSettings'

// Fragment shader for CRT effect
const CRT_FRAG = `
precision mediump float;

uniform sampler2D uMainSampler;
uniform vec2 uResolution;
uniform float uScanlineIntensity;
uniform float uScanlineCount;
uniform float uVignetteIntensity;
uniform float uCurvature;
uniform float uRgbOffset;
uniform float uTime;

varying vec2 outTexCoord;

// Apply barrel distortion for CRT curvature
vec2 curveUV(vec2 uv) {
    if (uCurvature <= 0.0) return uv;

    // Center UV coordinates
    vec2 centered = uv * 2.0 - 1.0;

    // Apply barrel distortion
    float r2 = centered.x * centered.x + centered.y * centered.y;
    centered *= 1.0 + uCurvature * r2;

    // Convert back to 0-1 range
    return centered * 0.5 + 0.5;
}

// Calculate vignette darkening
float vignette(vec2 uv) {
    vec2 centered = uv * 2.0 - 1.0;
    float dist = length(centered);
    return 1.0 - smoothstep(0.5, 1.2, dist) * uVignetteIntensity;
}

// Calculate scanline darkness
float scanline(vec2 uv) {
    // Calculate which scanline we're on based on internal resolution
    // The scanlines should be every 2 pixels in display resolution
    // (since we upscaled from half resolution)
    float y = uv.y * uScanlineCount;
    float line = mod(floor(y), 2.0);

    // Darken every other line
    return 1.0 - line * uScanlineIntensity;
}

void main() {
    // Apply curvature distortion
    vec2 uv = curveUV(outTexCoord);

    // Check if we're outside the screen after distortion
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
        return;
    }

    vec4 color;

    // Apply chromatic aberration (RGB channel separation)
    if (uRgbOffset > 0.0) {
        vec2 offset = (uv - 0.5) * uRgbOffset;
        float r = texture2D(uMainSampler, uv + offset).r;
        float g = texture2D(uMainSampler, uv).g;
        float b = texture2D(uMainSampler, uv - offset).b;
        color = vec4(r, g, b, 1.0);
    } else {
        color = texture2D(uMainSampler, uv);
    }

    // Apply scanlines
    float scan = scanline(uv);
    color.rgb *= scan;

    // Apply vignette
    float vig = vignette(uv);
    color.rgb *= vig;

    // Slight brightness boost to compensate for darkening effects
    color.rgb *= 1.1;

    // Clamp to valid range
    color.rgb = clamp(color.rgb, 0.0, 1.0);

    gl_FragColor = color;
}
`

// Vertex shader (standard passthrough)
const CRT_VERT = `
precision mediump float;

attribute vec2 inPosition;
attribute vec2 inTexCoord;

varying vec2 outTexCoord;

void main() {
    outTexCoord = inTexCoord;
    gl_Position = vec4(inPosition, 0.0, 1.0);
}
`

export class CRTFilter extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline {
  private _scanlineIntensity: number
  private _scanlineCount: number
  private _vignetteIntensity: number
  private _curvature: number
  private _rgbOffset: number

  // Track whether constant uniforms have been set (only need to set once)
  private _constantsInitialized: boolean = false
  // Track if any adjustable values changed (to avoid redundant uniform uploads)
  private _uniformsDirty: boolean = true

  constructor(game: Phaser.Game) {
    super({
      game,
      name: 'CRTFilter',
      fragShader: CRT_FRAG,
      vertShader: CRT_VERT,
    })

    // Initialize from settings
    this._scanlineIntensity = GameSettings.crt.scanlineIntensity
    this._scanlineCount = GameSettings.render.height // Internal resolution height
    this._vignetteIntensity = GameSettings.crt.vignetteIntensity
    this._curvature = GameSettings.crt.curvature
    this._rgbOffset = GameSettings.crt.rgbOffset
  }

  onPreRender(): void {
    // Set constant uniforms only once (resolution and scanline count don't change)
    if (!this._constantsInitialized) {
      this.set2f('uResolution', GameSettings.canvas.width, GameSettings.canvas.height)
      this.set1f('uScanlineCount', this._scanlineCount)
      this._constantsInitialized = true
    }

    // Only update adjustable uniforms when they've changed
    if (this._uniformsDirty) {
      this.set1f('uScanlineIntensity', this._scanlineIntensity)
      this.set1f('uVignetteIntensity', this._vignetteIntensity)
      this.set1f('uCurvature', this._curvature)
      this.set1f('uRgbOffset', this._rgbOffset)
      this._uniformsDirty = false
    }

    // Time always changes, must update every frame
    this.set1f('uTime', this.game.loop.time / 1000)
  }

  // Setters for runtime adjustment (mark uniforms dirty to trigger update)
  set scanlineIntensity(value: number) {
    this._scanlineIntensity = value
    this._uniformsDirty = true
  }

  set vignetteIntensity(value: number) {
    this._vignetteIntensity = value
    this._uniformsDirty = true
  }

  set curvature(value: number) {
    this._curvature = value
    this._uniformsDirty = true
  }

  set rgbOffset(value: number) {
    this._rgbOffset = value
    this._uniformsDirty = true
  }

  // Getters
  get scanlineIntensity(): number {
    return this._scanlineIntensity
  }

  get vignetteIntensity(): number {
    return this._vignetteIntensity
  }

  get curvature(): number {
    return this._curvature
  }

  get rgbOffset(): number {
    return this._rgbOffset
  }
}

/**
 * Register the CRT filter with Phaser's renderer
 * Call this before creating any scenes that use the filter
 */
export function registerCRTFilter(game: Phaser.Game): void {
  if (game.renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) {
    game.renderer.pipelines.addPostPipeline('CRTFilter', CRTFilter)
  } else {
    console.warn('CRT filter requires WebGL renderer')
  }
}
