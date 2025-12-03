/**
 * Mobile Controls
 *
 * Virtual joystick and brake button for touch devices.
 * - Left side: Virtual joystick that appears where the player touches
 * - Right side: Brake button (visual) + entire right half acts as brake zone
 * - Supports multitouch for simultaneous steering and braking
 */

export interface MobileInputState {
  steeringX: number // -1 to 1 (left to right)
  steeringY: number // -1 to 1 (not used currently, but available)
  brake: boolean
}

export class MobileControls {
  private scene: Phaser.Scene
  private enabled: boolean = false

  // Touch tracking - track which pointer (by index) is doing what
  private joystickPointer: Phaser.Input.Pointer | null = null
  private brakePointer: Phaser.Input.Pointer | null = null

  // Joystick state
  private joystickBaseX: number = 0
  private joystickBaseY: number = 0
  private joystickCurrentX: number = 0
  private joystickCurrentY: number = 0
  private joystickActive: boolean = false

  // Joystick configuration
  private readonly joystickRadius: number = 150 // Max distance for full steering (larger = less sensitive)
  private readonly joystickDeadzone: number = 11 // Small deadzone
  private readonly joystickThumbSize: number = 75 // Thumb circle size

  // Current input state
  private state: MobileInputState = {
    steeringX: 0,
    steeringY: 0,
    brake: false,
  }

  // Graphics
  private joystickGraphics!: Phaser.GameObjects.Graphics
  private brakeGraphics!: Phaser.GameObjects.Graphics

  // Screen dimensions
  private screenWidth: number = 0
  private screenHeight: number = 0

  // State tracking for efficient redraws (only redraw when state changes)
  private lastJoystickActive: boolean = false
  private lastBrakePressed: boolean = false
  private lastJoystickX: number = 0
  private lastJoystickY: number = 0

  constructor(scene: Phaser.Scene) {
    this.scene = scene
    this.screenWidth = scene.scale.width
    this.screenHeight = scene.scale.height

    // Check if touch is available
    this.enabled = this.scene.sys.game.device.input.touch

    if (this.enabled) {
      this.setupGraphics()
      this.setupTouchListeners()
    }
  }

  private setupGraphics(): void {
    // Joystick graphics (base + thumb)
    this.joystickGraphics = this.scene.add.graphics()
    this.joystickGraphics.setDepth(1001)
    this.joystickGraphics.setScrollFactor(0)

    // Brake button graphics
    this.brakeGraphics = this.scene.add.graphics()
    this.brakeGraphics.setDepth(1001)
    this.brakeGraphics.setScrollFactor(0)

    // Draw initial brake button (faint indicator)
    this.drawBrakeButton(false)
  }

  private setupTouchListeners(): void {
    // Use Phaser's pointer events for multitouch
    this.scene.input.on('pointerdown', this.onPointerDown, this)
    this.scene.input.on('pointermove', this.onPointerMove, this)
    this.scene.input.on('pointerup', this.onPointerUp, this)
    this.scene.input.on('pointerupoutside', this.onPointerUp, this)
  }

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    const halfWidth = this.screenWidth / 2

    // Check which side of screen
    if (pointer.x < halfWidth) {
      // Left side - joystick
      if (this.joystickPointer === null) {
        this.joystickPointer = pointer
        this.joystickBaseX = pointer.x
        this.joystickBaseY = pointer.y
        this.joystickCurrentX = pointer.x
        this.joystickCurrentY = pointer.y
        this.joystickActive = true
      }
    } else {
      // Right side - brake
      if (this.brakePointer === null) {
        this.brakePointer = pointer
        this.state.brake = true
      }
    }
  }

  private onPointerMove(pointer: Phaser.Input.Pointer): void {
    // Update joystick if this is the joystick pointer
    if (this.joystickPointer === pointer && this.joystickActive) {
      this.joystickCurrentX = pointer.x
      this.joystickCurrentY = pointer.y

      // Calculate offset from base
      const dx = this.joystickCurrentX - this.joystickBaseX
      const dy = this.joystickCurrentY - this.joystickBaseY
      const distance = Math.sqrt(dx * dx + dy * dy)

      // Apply deadzone
      if (distance < this.joystickDeadzone) {
        this.state.steeringX = 0
        this.state.steeringY = 0
      } else {
        // Normalize to -1 to 1, clamped at radius
        const clampedDistance = Math.min(distance, this.joystickRadius)
        const normalizedDistance = (clampedDistance - this.joystickDeadzone) / (this.joystickRadius - this.joystickDeadzone)
        const angle = Math.atan2(dy, dx)

        // Linear response - no easing, direct control
        this.state.steeringX = Math.cos(angle) * normalizedDistance
        this.state.steeringY = Math.sin(angle) * normalizedDistance
      }
    }
  }

  private onPointerUp(pointer: Phaser.Input.Pointer): void {
    // Only release joystick if this specific pointer was the joystick
    if (this.joystickPointer === pointer) {
      this.joystickPointer = null
      this.joystickActive = false
      this.state.steeringX = 0
      this.state.steeringY = 0
    }

    // Only release brake if this specific pointer was the brake
    if (this.brakePointer === pointer) {
      this.brakePointer = null
      this.state.brake = false
    }
  }

  private drawJoystick(): void {
    this.joystickGraphics.clear()

    if (!this.joystickActive) return

    // Draw base circle (faint) - larger
    this.joystickGraphics.lineStyle(4, 0x00ffff, 0.3)
    this.joystickGraphics.strokeCircle(this.joystickBaseX, this.joystickBaseY, this.joystickRadius)

    // Draw inner circle (deadzone indicator) - larger
    this.joystickGraphics.lineStyle(2, 0x00ffff, 0.2)
    this.joystickGraphics.strokeCircle(this.joystickBaseX, this.joystickBaseY, this.joystickDeadzone)

    // Calculate thumb position (clamped to radius)
    const dx = this.joystickCurrentX - this.joystickBaseX
    const dy = this.joystickCurrentY - this.joystickBaseY
    const distance = Math.sqrt(dx * dx + dy * dy)
    const clampedDistance = Math.min(distance, this.joystickRadius)

    let thumbX = this.joystickBaseX
    let thumbY = this.joystickBaseY
    if (distance > 0) {
      thumbX = this.joystickBaseX + (dx / distance) * clampedDistance
      thumbY = this.joystickBaseY + (dy / distance) * clampedDistance
    }

    // Draw thumb (solid circle) - larger
    this.joystickGraphics.fillStyle(0x00ffff, 0.6)
    this.joystickGraphics.fillCircle(thumbX, thumbY, this.joystickThumbSize)

    // Draw thumb outline
    this.joystickGraphics.lineStyle(4, 0x00ffff, 0.9)
    this.joystickGraphics.strokeCircle(thumbX, thumbY, this.joystickThumbSize)

    // Draw line from base to thumb
    this.joystickGraphics.lineStyle(3, 0x00ffff, 0.4)
    this.joystickGraphics.lineBetween(this.joystickBaseX, this.joystickBaseY, thumbX, thumbY)
  }

  private drawBrakeButton(pressed: boolean): void {
    this.brakeGraphics.clear()

    const buttonX = this.screenWidth - 120
    const buttonY = this.screenHeight - 220
    const buttonRadius = 80 // Larger brake button

    const alpha = pressed ? 0.9 : 0.3
    const fillAlpha = pressed ? 0.5 : 0.15

    // Button fill
    this.brakeGraphics.fillStyle(0xff0066, fillAlpha)
    this.brakeGraphics.fillCircle(buttonX, buttonY, buttonRadius)

    // Button outline
    this.brakeGraphics.lineStyle(5, 0xff0066, alpha)
    this.brakeGraphics.strokeCircle(buttonX, buttonY, buttonRadius)

    // "BRAKE" text indicator - draw a simple icon instead (two vertical lines)
    const lineHeight = 40
    const lineWidth = 10
    const gap = 25
    this.brakeGraphics.fillStyle(0xff0066, alpha)
    this.brakeGraphics.fillRect(buttonX - gap/2 - lineWidth, buttonY - lineHeight/2, lineWidth, lineHeight)
    this.brakeGraphics.fillRect(buttonX + gap/2, buttonY - lineHeight/2, lineWidth, lineHeight)
  }

  /**
   * Update graphics - call each frame
   * Optimized to only redraw when state actually changes
   */
  update(): void {
    if (!this.enabled) return

    // Only redraw joystick if state changed
    const joystickChanged = this.joystickActive !== this.lastJoystickActive ||
      (this.joystickActive && (
        Math.abs(this.joystickCurrentX - this.lastJoystickX) > 1 ||
        Math.abs(this.joystickCurrentY - this.lastJoystickY) > 1
      ))

    if (joystickChanged) {
      this.drawJoystick()
      this.lastJoystickActive = this.joystickActive
      this.lastJoystickX = this.joystickCurrentX
      this.lastJoystickY = this.joystickCurrentY
    }

    // Only redraw brake button if pressed state changed
    if (this.state.brake !== this.lastBrakePressed) {
      this.drawBrakeButton(this.state.brake)
      this.lastBrakePressed = this.state.brake
    }
  }

  /**
   * Get current mobile input state
   */
  getState(): MobileInputState {
    return { ...this.state }
  }

  /**
   * Check if mobile controls are enabled
   */
  isEnabled(): boolean {
    return this.enabled
  }

  /**
   * Clean up resources
   */
  destroy(): void {
    if (this.enabled) {
      this.scene.input.off('pointerdown', this.onPointerDown, this)
      this.scene.input.off('pointermove', this.onPointerMove, this)
      this.scene.input.off('pointerup', this.onPointerUp, this)
      this.scene.input.off('pointerupoutside', this.onPointerUp, this)
    }

    this.joystickGraphics?.destroy()
    this.brakeGraphics?.destroy()
  }
}
