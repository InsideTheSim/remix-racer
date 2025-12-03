/**
 * Input System
 *
 * Handles keyboard input for desktop controls.
 * Mobile touch controls will be added later.
 *
 * Desktop controls:
 * - Left/Right arrows or A/D: Steer
 * - Down arrow or S: Brake
 * - Space: Use item (future)
 *
 * Auto-accelerate is enabled on desktop.
 */

import type { InputState } from '../types'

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

  // Current input state
  private state: InputState = {
    left: false,
    right: false,
    accelerate: true, // Auto-accelerate on desktop
    brake: false,
    useItem: false,
  }

  constructor(scene: Phaser.Scene) {
    this.scene = scene
    this.setupKeyboard()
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

  /**
   * Update input state - call this each frame
   */
  update(): InputState {
    if (!this.cursors || !this.wasd) return this.state

    // Steering
    this.state.left = this.cursors.left.isDown || this.wasd.left.isDown
    this.state.right = this.cursors.right.isDown || this.wasd.right.isDown

    // Brake
    this.state.brake = this.cursors.down.isDown || this.wasd.down.isDown

    // On desktop, always accelerate unless braking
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
  }
}
