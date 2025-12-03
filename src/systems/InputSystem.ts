/**
 * Input System
 *
 * Handles keyboard input for desktop and touch input for mobile.
 *
 * Desktop controls:
 * - Left/Right arrows or A/D: Steer
 * - Down arrow or S: Brake
 * - Space: Use item (future)
 *
 * Mobile controls:
 * - Left side: Virtual joystick (appears at touch position)
 * - Right side: Brake zone (entire right half of screen)
 *
 * Auto-accelerate is enabled on both platforms.
 */

import type { InputState } from '../types'
import { MobileControls } from '../ui/MobileControls'

export class InputSystem {
  private scene: Phaser.Scene
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys | null = null
  private wasd: {
    left: Phaser.Input.Keyboard.Key
    right: Phaser.Input.Keyboard.Key
    up: Phaser.Input.Keyboard.Key
    down: Phaser.Input.Keyboard.Key
  } | null = null
  private spaceKey: Phaser.Input.Keyboard.Key | null = null

  // Mobile controls
  private mobileControls: MobileControls | null = null
  private isMobile: boolean = false

  // Steering threshold for converting analog to digital
  private readonly steeringThreshold: number = 0.2

  // Current input state
  private state: InputState = {
    left: false,
    right: false,
    accelerate: true, // Auto-accelerate
    brake: false,
    useItem: false,
    steeringAmount: 0, // Analog steering -1 to 1
  }

  constructor(scene: Phaser.Scene) {
    this.scene = scene
    this.isMobile = scene.sys.game.device.input.touch

    this.setupKeyboard()
    this.setupMobileControls()
  }

  private setupKeyboard(): void {
    if (!this.scene.input.keyboard) return

    // Arrow keys
    this.cursors = this.scene.input.keyboard.createCursorKeys()

    // WASD keys
    this.wasd = {
      left: this.scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      right: this.scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      up: this.scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      down: this.scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
    }

    // Space for item
    this.spaceKey = this.scene.input.keyboard.addKey(
      Phaser.Input.Keyboard.KeyCodes.SPACE
    )
  }

  private setupMobileControls(): void {
    if (this.isMobile) {
      this.mobileControls = new MobileControls(this.scene)
    }
  }

  /**
   * Update input state - call this each frame
   */
  update(): InputState {
    // Update mobile controls graphics
    this.mobileControls?.update()

    // Get keyboard input
    const keyboardLeft = this.cursors?.left.isDown || this.wasd?.left.isDown || false
    const keyboardRight = this.cursors?.right.isDown || this.wasd?.right.isDown || false
    const keyboardBrake = this.cursors?.down.isDown || this.wasd?.down.isDown || false

    // Get mobile input
    let mobileLeft = false
    let mobileRight = false
    let mobileBrake = false
    let mobileSteeringAmount = 0

    if (this.mobileControls?.isEnabled()) {
      const mobileState = this.mobileControls.getState()
      mobileLeft = mobileState.steeringX < -this.steeringThreshold
      mobileRight = mobileState.steeringX > this.steeringThreshold
      mobileBrake = mobileState.brake
      mobileSteeringAmount = mobileState.steeringX // Pass through the analog value
    }

    // Combine keyboard and mobile input (OR them together)
    this.state.left = keyboardLeft || mobileLeft
    this.state.right = keyboardRight || mobileRight
    this.state.brake = keyboardBrake || mobileBrake

    // Calculate analog steering amount
    // Keyboard is digital (-1, 0, or 1), mobile is analog
    if (keyboardLeft || keyboardRight) {
      // Keyboard takes priority with full digital steering
      this.state.steeringAmount = (keyboardLeft ? -1 : 0) + (keyboardRight ? 1 : 0)
    } else {
      // Use mobile analog steering
      this.state.steeringAmount = mobileSteeringAmount
    }

    // Auto-accelerate unless braking
    this.state.accelerate = !this.state.brake

    // Item usage (just track if pressed this frame)
    this.state.useItem = this.spaceKey?.isDown ?? false

    return this.state
  }

  /**
   * Get current input state without updating
   */
  getState(): InputState {
    return { ...this.state }
  }

  /**
   * Check if any input is active
   */
  isActive(): boolean {
    return (
      this.state.left ||
      this.state.right ||
      this.state.brake ||
      this.state.useItem
    )
  }

  /**
   * Clean up resources
   */
  destroy(): void {
    // Phaser handles keyboard cleanup automatically
    this.mobileControls?.destroy()
  }
}
