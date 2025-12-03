/**
 * Mode 7 Renderer
 *
 * Renders a 2D ground plane with pseudo-3D perspective transformation.
 * Uses CPU rendering to a canvas texture for easier debugging and iteration.
 *
 * The Mode 7 effect works by:
 * 1. For each horizontal scanline from horizon to bottom of screen
 * 2. Calculate the depth (z) at that scanline
 * 3. For each pixel on that scanline, project back to world coordinates
 * 4. Sample the track data at those world coordinates
 * 5. Draw the pixel with the appropriate color
 */

import GameSettings from '../config/GameSettings'
import type { Mode7Camera, TrackData } from '../types'

export class Mode7Renderer {
  private scene: Phaser.Scene
  private graphics: Phaser.GameObjects.Graphics

  // Cached values for performance
  private readonly width: number
  private readonly height: number
  private readonly horizonY: number
  private readonly focalLength: number
  private readonly centerX: number
  private readonly scaleX: number
  private readonly scaleY: number

  constructor(scene: Phaser.Scene) {
    this.scene = scene
    this.width = GameSettings.render.width
    this.height = GameSettings.render.height
    this.horizonY = GameSettings.mode7.horizonY
    this.focalLength = GameSettings.mode7.focalLength
    this.centerX = this.width / 2

    // Calculate scale factors for internal to display resolution
    this.scaleX = GameSettings.canvas.width / this.width
    this.scaleY = GameSettings.canvas.height / this.height

    // Create graphics object for drawing
    this.graphics = scene.add.graphics()
    this.graphics.setDepth(10) // Track layer
  }

  /**
   * Render the Mode 7 ground plane
   * Uses horizontal line segments for efficient rendering
   */
  render(camera: Mode7Camera, track: TrackData): void {
    const cos = Math.cos(camera.rotation)
    const sin = Math.sin(camera.rotation)

    // Clear previous frame
    this.graphics.clear()

    // Draw sky
    this.graphics.fillStyle(GameSettings.colors.sky)
    this.graphics.fillRect(
      0,
      0,
      GameSettings.canvas.width,
      this.horizonY * this.scaleY
    )

    // Draw horizon line
    this.graphics.fillStyle(GameSettings.colors.horizon)
    this.graphics.fillRect(
      0,
      this.horizonY * this.scaleY,
      GameSettings.canvas.width,
      2 * this.scaleY
    )

    // Render each scanline from horizon to bottom
    // We'll sample at intervals and draw colored line segments
    const sampleStep = 2 // Sample every N pixels for performance
    const drawDistance = GameSettings.mode7.drawDistance

    for (let screenY = this.horizonY + 1; screenY < this.height; screenY++) {
      // Calculate depth at this scanline
      const z = (this.focalLength * camera.height) / (screenY - this.horizonY)

      const displayY = screenY * this.scaleY

      // If beyond draw distance, fill with horizon color
      if (z > drawDistance) {
        this.graphics.fillStyle(GameSettings.colors.horizon)
        this.graphics.fillRect(0, displayY, GameSettings.canvas.width, this.scaleY)
        continue
      }

      // Track color runs for efficient drawing
      let runStartX = 0
      let runColor = -1

      for (let screenX = 0; screenX <= this.width; screenX += sampleStep) {
        // Calculate world-space offset from camera (in camera's local space)
        // localX = horizontal offset (positive = right)
        // localY = forward offset (positive = in front of camera)
        const localX = ((screenX - this.centerX) * z) / this.focalLength
        const localY = z

        // Apply camera rotation to transform from camera space to world space
        // rotation = 0 means facing +Y (north), rotation = PI/2 means facing +X (east)
        // Forward vector: (sin(rotation), cos(rotation))
        // Right vector: (cos(rotation), -sin(rotation))
        const worldX = camera.x + localX * cos + localY * sin
        const worldY = camera.y - localX * sin + localY * cos

        // Sample track color at world position
        const color = track.getColorAt(worldX, worldY)

        // If color changed, draw the previous run
        if (color !== runColor) {
          if (runColor !== -1) {
            this.graphics.fillStyle(runColor)
            this.graphics.fillRect(
              runStartX * this.scaleX,
              displayY,
              (screenX - runStartX) * this.scaleX,
              this.scaleY
            )
          }
          runStartX = screenX
          runColor = color
        }
      }

      // Draw final run
      if (runColor !== -1) {
        this.graphics.fillStyle(runColor)
        this.graphics.fillRect(
          runStartX * this.scaleX,
          displayY,
          (this.width - runStartX) * this.scaleX,
          this.scaleY
        )
      }
    }
  }

  /**
   * Get the graphics object
   */
  getGraphics(): Phaser.GameObjects.Graphics {
    return this.graphics
  }

  /**
   * Clean up resources
   */
  destroy(): void {
    this.graphics.destroy()
  }
}
