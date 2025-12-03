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
  },

  // CRT post-processing effect
  crt: {
    enabled: true,
    scanlineIntensity: 0.15, // Subtle scanlines
    vignetteIntensity: 0.3, // Edge darkening
    bloomIntensity: 0.1, // Slight glow
    curvature: 0.02, // Very subtle barrel distortion
    rgbOffset: 0.001, // Subtle chromatic aberration
  },

  // Default vehicle stats
  vehicle: {
    maxSpeed: 1500,
    acceleration: 400,
    braking: 600,
    handling: 3.5, // Radians per second (increased for responsiveness)
    grip: 0.4, // How quickly velocity aligns to heading (lower = more drift)
    weight: 1.0,
  },

  // Physics constants
  physics: {
    fixedTimestep: 1000 / 60, // 60 Hz physics
    friction: 0.98, // Velocity multiplier per frame when not accelerating
    turnSpeedFactor: 0.7, // Reduce turning at high speed
  },

  // Track colors (geometric rendering)
  colors: {
    road: 0x444444,
    roadEdge: 0xffffff,
    grass: 0x228b22,
    curb: 0xff0000,
    curbAlt: 0xffffff,
    sky: 0x87ceeb,
    horizon: 0x4a7c4e,
  },
}

export default GameSettings
