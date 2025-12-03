/**
 * Screen Effects System
 *
 * Handles full-screen visual effects like flashes and shakes.
 * These are overlay effects that don't affect gameplay.
 */

export class ScreenEffects {
  private scene: Phaser.Scene
  private flashOverlay: Phaser.GameObjects.Rectangle | null = null

  constructor(scene: Phaser.Scene) {
    this.scene = scene
    this.createOverlays()
  }

  private createOverlays(): void {
    // Create flash overlay covering entire screen
    this.flashOverlay = this.scene.add.rectangle(
      this.scene.scale.width / 2,
      this.scene.scale.height / 2,
      this.scene.scale.width,
      this.scene.scale.height,
      0xffffff,
      0 // Start fully transparent
    )
    this.flashOverlay.setDepth(999) // Below UI but above game
    this.flashOverlay.setScrollFactor(0)
  }

  /**
   * Flash the screen with a color
   * @param color Hex color (default: white)
   * @param intensity Starting alpha (0-1, default: 0.6)
   * @param duration Fade duration in ms (default: 150)
   */
  flash(color: number = 0xffffff, intensity: number = 0.6, duration: number = 150): void {
    if (!this.flashOverlay) return

    // Set color and intensity
    this.flashOverlay.setFillStyle(color, intensity)

    // Fade out
    this.scene.tweens.add({
      targets: this.flashOverlay,
      alpha: 0,
      duration: duration,
      ease: 'Power2',
      onStart: () => {
        if (this.flashOverlay) {
          this.flashOverlay.alpha = 1
        }
      },
    })
  }

  /**
   * Red damage flash (for barrier collision)
   */
  damageFlash(): void {
    this.flash(0xff0044, 0.4, 200)
  }

  /**
   * White impact flash (for hard collision)
   */
  impactFlash(): void {
    this.flash(0xffffff, 0.5, 100)
  }

  /**
   * Cyan energy flash (for energy effects)
   */
  energyFlash(): void {
    this.flash(0x00ffff, 0.3, 150)
  }

  /**
   * Clean up resources
   */
  destroy(): void {
    this.flashOverlay?.destroy()
  }
}
