/**
 * Game Settings for Remix Racer
 * Centralized configuration for all tunable game parameters
 */

export const GameSettings = {
  // Display resolution (what the player sees)
  canvas: {
    width: 720,
    height: 1080,
  },

  // Internal render resolution (half of display for retro effect)
  render: {
    width: 360,
    height: 540,
  },

  // Mode 7 projection settings
  mode7: {
    horizonY: 160, // Screen Y where horizon sits (in internal coords)
    focalLength: 200, // Affects perspective intensity
    drawDistance: 5000, // Max world units to render (increased for larger track)
    cameraHeight: 100, // Default camera height above ground
    fov: Math.PI / 3, // 60 degree field of view
    useGPU: false, // Use CPU rendering (GPU shader has curve rendering issues)
  },

  // CRT post-processing effect
  crt: {
    enabled: true,
    scanlineIntensity: 0.35, // More dramatic scanlines (was 0.15)
    vignetteIntensity: 0.4, // Stronger edge darkening (was 0.3)
    bloomIntensity: 0.15, // More glow (was 0.1)
    curvature: 0.03, // Slightly more barrel distortion (was 0.02)
    rgbOffset: 0.002, // More chromatic aberration (was 0.001)
  },

  // Default vehicle stats
  vehicle: {
    maxSpeed: 1500,
    acceleration: 400,
    braking: 600,
    handling: 3.5, // Radians per second (increased for responsiveness)
    grip: 0.55, // How quickly velocity aligns to heading (higher = easier recovery)
    weight: 1.0,
  },

  // Physics constants
  physics: {
    fixedTimestep: 1000 / 60, // 60 Hz physics
    friction: 0.98, // Velocity multiplier per frame when not accelerating
    turnSpeedFactor: 0.7, // Reduce turning at high speed
  },

  // Collision settings
  collision: {
    barrierBounce: 0.6, // Velocity multiplier when bouncing off barrier
    barrierSpeedPenalty: 0.7, // Speed multiplied by this on barrier hit
    pushOutBase: 350, // Base push force when in barrier (increased to keep on track)
    pushOutImpactMultiplier: 1.2, // Multiplier for impact-speed-based push (increased)
    steeringCorrection: 0.35, // How much to reflect rotation off barrier (0-1, where 1.0 = full reflection)
    continuousPushStrength: 500, // Force applied every frame while in barrier
  },

  // Track colors (geometric rendering) - F-Zero futuristic theme
  colors: {
    road: 0x1a1a2e,        // Dark blue-purple metallic track
    roadEdge: 0x00ffff,    // Cyan neon lane markers
    grass: 0x0d0d1a,       // Very dark purple/void (not grass - more like the void/abyss)
    curb: 0xff00ff,        // Magenta neon barrier
    curbAlt: 0x00ffff,     // Cyan neon barrier (alternating)
    sky: 0x0a0a1f,         // Deep space dark blue
    horizon: 0x1a0a2e,     // Purple-tinted horizon glow
  },
}

export default GameSettings
