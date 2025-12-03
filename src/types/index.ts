/**
 * Core type definitions for Remix Racer
 */

// =============================================================================
// Surface Types
// =============================================================================

export enum SurfaceType {
  ROAD = 'road',
  FAST = 'fast',
  RECHARGE = 'recharge',
  BOOST = 'boost',
  DIRT = 'dirt',
  OFF_TRACK = 'off',
  BARRIER = 'barrier',
}

export interface SurfaceProperties {
  type: SurfaceType
  color: number // Hex color for geometric rendering
  speedModifier: number // 1.0 = normal, 1.15 = fast, 0.7 = dirt
  gripModifier: number // 1.0 = normal, 0.5 = low grip
}

// =============================================================================
// Camera
// =============================================================================

export interface Mode7Camera {
  x: number // World position X
  y: number // World position Y
  rotation: number // Heading in radians (0 = north/up, PI/2 = east/right)
  height: number // Height above ground plane (affects perspective)
  fov: number // Field of view in radians
}

// =============================================================================
// Vehicle
// =============================================================================

export interface VehicleState {
  x: number // World position X
  y: number // World position Y
  rotation: number // Facing direction in radians
  velocity: number // Current speed (scalar, moves in facing direction)
  velocityX: number // X component of velocity (for drift)
  velocityY: number // Y component of velocity (for drift)
}

export interface VehicleStats {
  maxSpeed: number
  acceleration: number
  braking: number
  handling: number // Turn rate in radians per second
  grip: number // 0-1, affects how quickly velocity aligns to heading
  weight: number // Affects collision knockback
}

// =============================================================================
// Track
// =============================================================================

export interface TrackData {
  width: number // World units
  height: number // World units
  getSurfaceAt(x: number, y: number): SurfaceType
  getColorAt(x: number, y: number): number
  // Get the normal vector pointing toward the track centerline (for barrier collision)
  getTrackNormal(x: number, y: number): { nx: number; ny: number }
  // Get the tangent vector indicating track direction (for steering correction on impact)
  // Returns unit vector pointing in the "forward" racing direction
  getTrackTangent(x: number, y: number): { tx: number; ty: number }
}

// =============================================================================
// Rendering
// =============================================================================

export interface Mode7Config {
  internalWidth: number // Internal render resolution width
  internalHeight: number // Internal render resolution height
  displayWidth: number // Display resolution width
  displayHeight: number // Display resolution height
  horizonY: number // Screen Y position of horizon (in internal coords)
  focalLength: number // Affects perspective intensity
  drawDistance: number // Max distance to render
}

export interface CRTConfig {
  enabled: boolean
  scanlineIntensity: number // 0-1, how dark the scanlines
  scanlineCount: number // Number of scanlines (should match internal height)
  vignetteIntensity: number // 0-1, edge darkening
  bloomIntensity: number // 0-1, glow effect
  curvature: number // 0-1, barrel distortion
  rgbOffset: number // Chromatic aberration amount
}

// =============================================================================
// Input
// =============================================================================

export interface InputState {
  left: boolean
  right: boolean
  accelerate: boolean
  brake: boolean
  useItem: boolean
  steeringAmount: number // -1 to 1 for analog steering (0 = center, negative = left, positive = right)
}

// =============================================================================
// World Objects (Billboards)
// =============================================================================

export interface WorldObject {
  x: number // World position X
  y: number // World position Y
  width: number // Base width in world units
  height: number // Base height in world units
  color: number // Hex color for geometric rendering
  type: 'marker' | 'scenery' | 'pickup'
}

export interface ScreenObject {
  screenX: number
  screenY: number
  scale: number
  depth: number // For sorting (smaller = further away)
  worldObject: WorldObject
}
