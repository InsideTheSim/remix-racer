/**
 * Vehicle Entity
 *
 * Represents a vehicle in the game with position, rotation, and velocity.
 * Handles physics updates and rendering as a simple geometric shape.
 */

import GameSettings from '../config/GameSettings'
import { SurfaceType, type VehicleState, type VehicleStats, type InputState, type TrackData } from '../types'

export class Vehicle {
  // Position and movement state
  private state: VehicleState

  // Vehicle configuration
  private stats: VehicleStats

  // Steering state for progressive turning
  private steeringInput: number = 0 // Current steering strength (-1 to 1)
  private readonly steeringRampUp: number = 1.5 // How fast steering ramps up (per second) - slower for more progressive feel
  private readonly steeringRampDown: number = 12.0 // How fast steering returns to center (per second) - snaps back quickly

  // Visual representation (simple triangle for now)
  private graphics: Phaser.GameObjects.Graphics

  constructor(scene: Phaser.Scene, x: number, y: number, rotation: number) {
    this.state = {
      x,
      y,
      rotation,
      velocity: 0,
      velocityX: 0,
      velocityY: 0,
    }

    this.stats = {
      maxSpeed: GameSettings.vehicle.maxSpeed,
      acceleration: GameSettings.vehicle.acceleration,
      braking: GameSettings.vehicle.braking,
      handling: GameSettings.vehicle.handling,
      grip: GameSettings.vehicle.grip,
      weight: GameSettings.vehicle.weight,
    }

    // Create graphics for rendering the vehicle
    this.graphics = scene.add.graphics()
    this.graphics.setDepth(80) // Player vehicle layer
  }

  // Collision state for smooth push-back
  private pushVelocityX: number = 0
  private pushVelocityY: number = 0
  private readonly pushDecay: number = 0.92 // How quickly push velocity decays (higher = smoother, longer push)

  // Camera rotation offset from collision bounce (for animated camera catch-up)
  private _cameraRotationOffset: number = 0
  private readonly cameraRotationCatchUp: number = 0.15 // How fast camera catches up per frame

  // Visual twist effect state (purely cosmetic - does not affect physics)
  private visualTwist: number = 0 // Current twist amount (-1 to 1)
  private readonly twistSmoothing: number = 0.08 // How fast twist responds (slower = smoother)
  private isBraking: boolean = false
  private engineGlow: number = 0 // Engine glow intensity (0 to 1)

  // Collision tracking for external effects
  private _lastCollisionImpact: number = 0 // Impact speed of last collision (0 if no collision)

  /**
   * Update vehicle physics based on input
   */
  update(dt: number, input: InputState, track: TrackData): void {
    const dtSeconds = dt / 1000

    // Reset collision impact for this frame
    this._lastCollisionImpact = 0

    // Get target steering from analog input (steeringAmount is -1 to 1)
    // This allows proportional control on mobile while keyboard still works
    let targetSteering = input.steeringAmount

    // Smoothly ramp toward target steering
    const rampSpeed = (targetSteering !== 0 ? this.steeringRampUp : this.steeringRampDown) * dtSeconds
    const steeringDiff = targetSteering - this.steeringInput

    if (Math.abs(steeringDiff) < rampSpeed) {
      this.steeringInput = targetSteering
    } else {
      this.steeringInput += Math.sign(steeringDiff) * rampSpeed
    }

    // Apply steering with progressive input and ease-out curve
    // Strong response at start, tapers off as we approach max (like sqrt)
    const absInput = Math.abs(this.steeringInput)
    const easedSteering = Math.sign(this.steeringInput) * (1 - Math.pow(1 - absInput, 2))

    // Reduce steering effectiveness at higher speeds
    // At max speed, steering is reduced to 40% effectiveness
    const steeringSpeedRatio = this.state.velocity / this.stats.maxSpeed
    const speedSteeringFactor = 1 - (steeringSpeedRatio * 0.6)

    this.state.rotation += easedSteering * this.stats.handling * speedSteeringFactor * dtSeconds

    // Acceleration/braking
    // Desktop mode: auto-accelerate unless braking
    const minSpeed = this.stats.maxSpeed * 0.2 // Can only brake down to 20% of max speed
    if (input.brake) {
      // Braking - but not below minimum speed
      this.state.velocity -= this.stats.braking * dtSeconds
      if (this.state.velocity < minSpeed) {
        this.state.velocity = minSpeed
      }
    } else if (input.accelerate) {
      // Accelerating
      this.state.velocity += this.stats.acceleration * dtSeconds
      if (this.state.velocity > this.stats.maxSpeed) {
        this.state.velocity = this.stats.maxSpeed
      }
    } else {
      // Coasting - apply friction
      this.state.velocity *= Math.pow(GameSettings.physics.friction, dtSeconds * 60)
    }

    // Calculate target velocity components based on facing direction
    // In our coordinate system: rotation 0 = facing "up" (+Y), positive rotation = clockwise
    const targetVX = Math.sin(this.state.rotation) * this.state.velocity
    const targetVY = Math.cos(this.state.rotation) * this.state.velocity

    // Lerp actual velocity toward target velocity (grip affects how quickly)
    const lerpFactor = 1 - Math.pow(1 - this.stats.grip, dtSeconds * 60)
    this.state.velocityX += (targetVX - this.state.velocityX) * lerpFactor
    this.state.velocityY += (targetVY - this.state.velocityY) * lerpFactor

    // Apply and decay push velocity (from barrier collisions)
    this.state.x += this.pushVelocityX * dtSeconds
    this.state.y += this.pushVelocityY * dtSeconds
    this.pushVelocityX *= this.pushDecay
    this.pushVelocityY *= this.pushDecay

    // Smoothly decay camera rotation offset (camera catches up to vehicle)
    this._cameraRotationOffset *= (1 - this.cameraRotationCatchUp)

    // Calculate speed ratio once (used for both twist and engine glow)
    const speedRatio = this.state.velocity / this.stats.maxSpeed

    // Update visual twist based on steering input
    // More dramatic at lower speeds (easier to lean into turns when slow)
    // and even more dramatic when braking (drifting)
    // At low speed: 1.6x twist, at max speed: 0.8x twist
    const speedTwistMultiplier = 1.6 - (speedRatio * 0.8)
    const brakeTwistMultiplier = input.brake ? 1.5 : 1.0
    const twistMultiplier = speedTwistMultiplier * brakeTwistMultiplier
    const targetTwist = this.steeringInput * twistMultiplier
    this.visualTwist += (targetTwist - this.visualTwist) * this.twistSmoothing
    this.isBraking = input.brake

    // Update engine glow based on acceleration
    // Braking cuts engine entirely, accelerating builds glow based on speed
    if (input.brake) {
      // Cut engine when braking
      this.engineGlow *= 0.85
    } else if (input.accelerate) {
      // Build up glow based on current speed ratio (reuse calculation from above)
      const targetGlow = 0.3 + speedRatio * 0.7 // 0.3 at rest, 1.0 at max speed
      this.engineGlow += (targetGlow - this.engineGlow) * 0.1
    } else {
      // Coasting - gentle decay
      this.engineGlow *= 0.95
    }

    // Update position
    this.state.x += this.state.velocityX * dtSeconds
    this.state.y += this.state.velocityY * dtSeconds

    // Check for barrier collision
    this.handleBarrierCollision(track)
  }

  /**
   * Handle collision with track barriers (curbs)
   * Bounces the vehicle back onto the track and reduces speed
   * Push strength is proportional to impact speed
   * Also nudges vehicle rotation toward track direction
   */
  private handleBarrierCollision(track: TrackData): void {
    const surface = track.getSurfaceAt(this.state.x, this.state.y)

    // Only handle barrier and off-track collisions
    if (surface !== SurfaceType.BARRIER && surface !== SurfaceType.OFF_TRACK) {
      return
    }

    // Get the normal pointing back toward the track
    const { nx, ny } = track.getTrackNormal(this.state.x, this.state.y)

    // Calculate dot product of velocity with normal (impact speed into barrier)
    const dot = this.state.velocityX * nx + this.state.velocityY * ny

    // Only apply bounce physics if moving into the barrier (dot < 0)
    let impactSpeed = 0
    if (dot < 0) {
      // Impact speed is how fast we're moving into the barrier
      impactSpeed = Math.abs(dot)

      // Store impact for external effects (screen flash, etc.)
      this._lastCollisionImpact = impactSpeed

      // Reflect velocity: v' = v - 2(v·n)n
      const bounce = GameSettings.collision.barrierBounce
      this.state.velocityX -= 2 * dot * nx * bounce
      this.state.velocityY -= 2 * dot * ny * bounce

      // Apply speed penalty
      this.state.velocity *= GameSettings.collision.barrierSpeedPenalty

      // Recalculate velocity magnitude from components
      const newSpeed = Math.sqrt(
        this.state.velocityX * this.state.velocityX +
        this.state.velocityY * this.state.velocityY
      )
      this.state.velocity = Math.min(this.state.velocity, newSpeed)

      // Reflect rotation off barrier and add camera offset for animated catch-up
      const rotationDelta = this.applySteeringCorrection(track, impactSpeed)
      // Camera offset is the opposite of rotation change - camera lags behind
      this._cameraRotationOffset -= rotationDelta
    }

    // Calculate push force: base amount + impact-speed-proportional amount
    // Higher speed impacts = stronger push back onto track
    const basePush = GameSettings.collision.pushOutBase
    const impactPush = impactSpeed * GameSettings.collision.pushOutImpactMultiplier
    const totalPush = basePush + impactPush

    // Add to push velocity for smooth animated push
    this.pushVelocityX += nx * totalPush
    this.pushVelocityY += ny * totalPush

    // Apply continuous push while in barrier (prevents escaping on steep turns)
    // This ensures the vehicle is always being pushed back onto the track
    const continuousPush = GameSettings.collision.continuousPushStrength
    this.pushVelocityX += nx * continuousPush * 0.016 // Approximate per-frame push
    this.pushVelocityY += ny * continuousPush * 0.016
  }

  /**
   * Reflect vehicle rotation off the barrier based on impact angle
   * Shallow angles (glancing) get full reflection, sharp angles (head-on) get dampened
   * Returns the rotation delta for camera animation
   */
  private applySteeringCorrection(track: TrackData, _impactSpeed: number): number {
    const { nx, ny } = track.getTrackNormal(this.state.x, this.state.y)

    // Get current heading as a vector
    const headingX = Math.sin(this.state.rotation)
    const headingY = Math.cos(this.state.rotation)

    // Calculate dot product of heading with normal
    // dot = -1 means head-on (180°), dot = 0 means parallel (90°)
    const dot = headingX * nx + headingY * ny

    // Only reflect if heading into the barrier (dot < 0)
    if (dot >= 0) return 0

    // Reflect heading: h' = h - 2(h·n)n
    const reflectX = headingX - 2 * dot * nx
    const reflectY = headingY - 2 * dot * ny

    // Convert reflected vector back to angle
    const reflectedAngle = Math.atan2(reflectX, reflectY)

    // Calculate angle difference
    let angleDiff = reflectedAngle - this.state.rotation
    while (angleDiff > Math.PI) angleDiff -= 2 * Math.PI
    while (angleDiff < -Math.PI) angleDiff += 2 * Math.PI

    // Scale correction based on impact angle:
    // - Shallow angle (dot close to 0): full reflection feels natural
    // - Sharp angle (dot close to -1): heavily dampen to avoid wild spins
    // absDot goes from 0 (glancing) to 1 (head-on)
    const absDot = Math.abs(dot)
    // Use a curve that dampens sharply as angle increases
    // At glancing (0): full correction, at head-on (1): only 10% correction
    const angleDampening = 1.0 - (absDot * absDot * 0.9)

    const correctionStrength = GameSettings.collision.steeringCorrection * angleDampening
    const rotationDelta = angleDiff * correctionStrength

    this.state.rotation += rotationDelta

    return rotationDelta
  }

  /**
   * Render the vehicle at a fixed screen position with twist effect
   * (For the player vehicle, it's always center-bottom of screen)
   */
  render(screenX: number, screenY: number, scale: number = 1): void {
    this.graphics.clear()

    // Base size and apply scale
    const size = 53 * scale

    // Twist affects horizontal scaling and skew
    // twist ranges from -1.8 to 1.8 (more when braking)
    const twist = this.visualTwist
    const abstwist = Math.abs(twist)

    // Horizontal compression based on twist (ship appears to rotate in 3D)
    const horizScale = 1 - abstwist * 0.2

    // Vertical offset for wing tips (one goes up, one goes down)
    const wingTilt = twist * size * 0.15

    // Horizontal skew offset (ship leans into the turn)
    const skewOffset = twist * size * 0.1

    // Colors - brighter when drifting
    const driftGlow = this.isBraking ? 1.3 : 1.0
    const bodyColor = this.isBraking ? 0x00ffff : 0x00ccff    // Brighter cyan when drifting
    const accentColor = 0xff00ff  // Magenta accents
    const glowColor = 0x00ffff    // Bright cyan glow
    const trailColor = 0xff00ff   // Magenta drift trails

    // Calculate twisted vertices
    const noseX = screenX + skewOffset
    const noseY = screenY - size * 1.2

    const leftWingX = screenX - size * 0.6 * horizScale + skewOffset * 0.5
    const leftWingY = screenY + size * 0.3 - wingTilt

    const leftRearX = screenX - size * 0.25 * horizScale + skewOffset * 0.3
    const leftRearY = screenY + size * 0.5 - wingTilt * 0.5

    const rightRearX = screenX + size * 0.25 * horizScale + skewOffset * 0.3
    const rightRearY = screenY + size * 0.5 + wingTilt * 0.5

    const rightWingX = screenX + size * 0.6 * horizScale + skewOffset * 0.5
    const rightWingY = screenY + size * 0.3 + wingTilt

    // Main body - pointed arrow shape with twist
    this.graphics.fillStyle(bodyColor)
    this.graphics.beginPath()
    this.graphics.moveTo(noseX, noseY)
    this.graphics.lineTo(leftWingX, leftWingY)
    this.graphics.lineTo(leftRearX, leftRearY)
    this.graphics.lineTo(rightRearX, rightRearY)
    this.graphics.lineTo(rightWingX, rightWingY)
    this.graphics.closePath()
    this.graphics.fillPath()

    // Cockpit accent - also twisted
    const cockpitWidth = size * 0.18 * horizScale
    this.graphics.fillStyle(accentColor)
    this.graphics.beginPath()
    this.graphics.moveTo(screenX + skewOffset * 0.8, screenY - size * 0.5)
    this.graphics.lineTo(screenX - cockpitWidth + skewOffset * 0.5, screenY + size * 0.1)
    this.graphics.lineTo(screenX + cockpitWidth + skewOffset * 0.5, screenY + size * 0.1)
    this.graphics.closePath()
    this.graphics.fillPath()

    // Neon outline glow
    this.graphics.lineStyle(2 * driftGlow, glowColor, driftGlow > 1 ? 1 : 0.8)
    this.graphics.beginPath()
    this.graphics.moveTo(noseX, noseY)
    this.graphics.lineTo(leftWingX, leftWingY)
    this.graphics.lineTo(leftRearX, leftRearY)
    this.graphics.lineTo(rightRearX, rightRearY)
    this.graphics.lineTo(rightWingX, rightWingY)
    this.graphics.closePath()
    this.graphics.strokePath()

    // Engine glow spots at rear - intensity based on acceleration
    if (this.engineGlow > 0.05) {
      const glowIntensity = this.engineGlow
      const engineGlowSize = (3 + glowIntensity * 6) * scale

      // Outer glow (larger, more transparent)
      this.graphics.fillStyle(0xff6600, glowIntensity * 0.4)
      this.graphics.fillCircle(leftRearX, leftRearY + 4, engineGlowSize * 1.5)
      this.graphics.fillCircle(rightRearX, rightRearY + 4, engineGlowSize * 1.5)

      // Core glow (white hot center)
      this.graphics.fillStyle(0xffffff, glowIntensity)
      this.graphics.fillCircle(leftRearX, leftRearY, engineGlowSize * 0.5)
      this.graphics.fillCircle(rightRearX, rightRearY, engineGlowSize * 0.5)

      // Mid glow (orange/yellow)
      this.graphics.fillStyle(0xffaa00, glowIntensity * 0.8)
      this.graphics.fillCircle(leftRearX, leftRearY, engineGlowSize * 0.8)
      this.graphics.fillCircle(rightRearX, rightRearY, engineGlowSize * 0.8)

      // Engine flame trail when at high speed
      if (glowIntensity > 0.5) {
        const flameLength = glowIntensity * 25 * scale
        this.graphics.fillStyle(0xff4400, glowIntensity * 0.5)
        this.graphics.beginPath()
        this.graphics.moveTo(leftRearX - engineGlowSize * 0.3, leftRearY)
        this.graphics.lineTo(leftRearX + engineGlowSize * 0.3, leftRearY)
        this.graphics.lineTo(leftRearX, leftRearY + flameLength)
        this.graphics.closePath()
        this.graphics.fillPath()
        this.graphics.beginPath()
        this.graphics.moveTo(rightRearX - engineGlowSize * 0.3, rightRearY)
        this.graphics.lineTo(rightRearX + engineGlowSize * 0.3, rightRearY)
        this.graphics.lineTo(rightRearX, rightRearY + flameLength)
        this.graphics.closePath()
        this.graphics.fillPath()
      }
    }
  }

  // Getters
  get x(): number {
    return this.state.x
  }

  get y(): number {
    return this.state.y
  }

  get rotation(): number {
    return this.state.rotation
  }

  // Camera rotation includes offset for smooth bounce animation
  get cameraRotation(): number {
    return this.state.rotation + this._cameraRotationOffset
  }

  get velocity(): number {
    return this.state.velocity
  }

  get velocityX(): number {
    return this.state.velocityX
  }

  get velocityY(): number {
    return this.state.velocityY
  }

  /**
   * Get the impact speed of the last collision (0 if no collision this frame)
   * Used by RaceScene to trigger screen effects
   */
  get lastCollisionImpact(): number {
    return this._lastCollisionImpact
  }

  // Setters for spawning/respawning
  setPosition(x: number, y: number): void {
    this.state.x = x
    this.state.y = y
  }

  setRotation(rotation: number): void {
    this.state.rotation = rotation
  }

  setVelocity(velocity: number): void {
    this.state.velocity = velocity
    this.state.velocityX = Math.sin(this.state.rotation) * velocity
    this.state.velocityY = Math.cos(this.state.rotation) * velocity
  }

  /**
   * Clean up resources
   */
  destroy(): void {
    this.graphics.destroy()
  }
}
