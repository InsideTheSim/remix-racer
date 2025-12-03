/**
 * Vehicle Entity
 *
 * Represents a vehicle in the game with position, rotation, and velocity.
 * Handles physics updates and rendering as a simple geometric shape.
 */

import GameSettings from '../config/GameSettings'
import type { VehicleState, VehicleStats, InputState, TrackData } from '../types'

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

  /**
   * Update vehicle physics based on input
   */
  update(dt: number, input: InputState, _track: TrackData): void {
    const dtSeconds = dt / 1000

    // Progressive steering - ramp up/down the steering input
    let targetSteering = 0
    if (input.left) targetSteering -= 1
    if (input.right) targetSteering += 1

    if (targetSteering !== 0) {
      // Ramp toward target steering
      const rampSpeed = this.steeringRampUp * dtSeconds
      if (this.steeringInput < targetSteering) {
        this.steeringInput = Math.min(this.steeringInput + rampSpeed, targetSteering)
      } else if (this.steeringInput > targetSteering) {
        this.steeringInput = Math.max(this.steeringInput - rampSpeed, targetSteering)
      }
    } else {
      // Return to center
      const rampSpeed = this.steeringRampDown * dtSeconds
      if (this.steeringInput > 0) {
        this.steeringInput = Math.max(0, this.steeringInput - rampSpeed)
      } else if (this.steeringInput < 0) {
        this.steeringInput = Math.min(0, this.steeringInput + rampSpeed)
      }
    }

    // Apply steering with progressive input and ease-out curve
    // Strong response at start, tapers off as we approach max (like sqrt)
    const absInput = Math.abs(this.steeringInput)
    const easedSteering = Math.sign(this.steeringInput) * (1 - Math.pow(1 - absInput, 2))

    // Reduce steering effectiveness at higher speeds
    // At max speed, steering is reduced to 40% effectiveness
    const speedRatio = this.state.velocity / this.stats.maxSpeed
    const speedSteeringFactor = 1 - (speedRatio * 0.6)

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

    // Update position
    this.state.x += this.state.velocityX * dtSeconds
    this.state.y += this.state.velocityY * dtSeconds
  }

  /**
   * Render the vehicle at a fixed screen position
   * (For the player vehicle, it's always center-bottom of screen)
   */
  render(screenX: number, screenY: number, scale: number = 1): void {
    this.graphics.clear()

    // Draw a simple triangle pointing up (will be rotated visually if needed)
    // For Mode 7, the player vehicle doesn't rotate on screen - the world rotates around it
    const size = 20 * scale
    const color = 0xff0000 // Red vehicle

    this.graphics.fillStyle(color)
    this.graphics.beginPath()
    this.graphics.moveTo(screenX, screenY - size) // Top point
    this.graphics.lineTo(screenX - size * 0.6, screenY + size * 0.5) // Bottom left
    this.graphics.lineTo(screenX + size * 0.6, screenY + size * 0.5) // Bottom right
    this.graphics.closePath()
    this.graphics.fillPath()

    // Add outline
    this.graphics.lineStyle(2, 0xffffff)
    this.graphics.strokePath()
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

  get velocity(): number {
    return this.state.velocity
  }

  get velocityX(): number {
    return this.state.velocityX
  }

  get velocityY(): number {
    return this.state.velocityY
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
