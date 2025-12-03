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

// Building definition for the skyline
interface Building {
  angle: number      // Position around the horizon (0-2PI)
  width: number      // Width in screen pixels
  height: number     // Height in screen pixels
  style: 'tower' | 'spire' | 'dome' | 'block'
  color: number      // Base color
  glowColor: number  // Window/accent glow color
}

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

  // Skyline buildings
  private readonly buildings: Building[]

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

    // Generate the city skyline
    this.buildings = this.generateSkyline()

    // Create graphics object for drawing
    this.graphics = scene.add.graphics()
    this.graphics.setDepth(10) // Track layer
  }

  /**
   * Generate a procedural futuristic city skyline
   */
  private generateSkyline(): Building[] {
    const buildings: Building[] = []
    const numBuildings = 60

    // Colors for the futuristic city
    const buildingColors = [0x0a0a1a, 0x0f0f25, 0x141430, 0x0a0a20]
    const glowColors = [0x00ffff, 0xff00ff, 0x00ff88, 0xffaa00]

    for (let i = 0; i < numBuildings; i++) {
      const angle = (i / numBuildings) * Math.PI * 2

      // Vary building properties
      const style = (['tower', 'spire', 'dome', 'block'] as const)[Math.floor(Math.random() * 4)]
      const baseHeight = 20 + Math.random() * 60
      const height = style === 'spire' ? baseHeight * 1.5 : baseHeight
      const width = style === 'block' ? 15 + Math.random() * 25 : 8 + Math.random() * 15

      buildings.push({
        angle,
        width,
        height,
        style,
        color: buildingColors[Math.floor(Math.random() * buildingColors.length)],
        glowColor: glowColors[Math.floor(Math.random() * glowColors.length)],
      })
    }

    // Sort by angle for consistent rendering
    buildings.sort((a, b) => a.angle - b.angle)
    return buildings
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

    // Draw city skyline (before horizon line so buildings sit on it)
    this.renderSkyline(camera.rotation)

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
   * Render the futuristic city skyline
   * Buildings rotate with the camera to create parallax effect
   */
  private renderSkyline(cameraRotation: number): void {
    const horizonScreenY = this.horizonY * this.scaleY
    const screenWidth = GameSettings.canvas.width

    // Use tangent for proper perspective projection (no fish-eye)
    const fov = Math.PI * 0.5 // 90 degree field of view
    const halfFov = fov / 2

    for (const building of this.buildings) {
      // Calculate screen X position based on camera rotation
      // The building's angle is in world space, subtract camera rotation to get screen space
      let relativeAngle = building.angle - cameraRotation

      // Normalize to -PI to PI
      while (relativeAngle > Math.PI) relativeAngle -= Math.PI * 2
      while (relativeAngle < -Math.PI) relativeAngle += Math.PI * 2

      // Only render buildings within field of view
      if (Math.abs(relativeAngle) > halfFov) continue

      // Use tangent for proper perspective (linear screen mapping)
      // tan(angle) gives the x offset on a flat screen
      const screenX = screenWidth / 2 + Math.tan(relativeAngle) * (screenWidth / 2) / Math.tan(halfFov)

      // Skip if off screen
      if (screenX < -50 || screenX > screenWidth + 50) continue

      // Uniform scaling (no distance distortion)
      const scaledHeight = building.height * this.scaleY
      const scaledWidth = building.width * this.scaleX

      const buildingTop = horizonScreenY - scaledHeight
      const buildingLeft = screenX - scaledWidth / 2

      // Draw building based on style
      this.graphics.fillStyle(building.color)

      switch (building.style) {
        case 'tower':
          // Rectangular tower with antenna
          this.graphics.fillRect(buildingLeft, buildingTop, scaledWidth, scaledHeight)
          // Antenna
          this.graphics.fillRect(
            screenX - 1,
            buildingTop - scaledHeight * 0.2,
            2,
            scaledHeight * 0.2
          )
          // Glowing windows (horizontal stripes)
          this.graphics.fillStyle(building.glowColor, 0.6)
          for (let wy = 0.2; wy < 0.9; wy += 0.15) {
            this.graphics.fillRect(
              buildingLeft + scaledWidth * 0.1,
              buildingTop + scaledHeight * wy,
              scaledWidth * 0.8,
              2
            )
          }
          break

        case 'spire':
          // Triangular spire
          this.graphics.beginPath()
          this.graphics.moveTo(screenX, buildingTop)
          this.graphics.lineTo(buildingLeft, horizonScreenY)
          this.graphics.lineTo(buildingLeft + scaledWidth, horizonScreenY)
          this.graphics.closePath()
          this.graphics.fillPath()
          // Glowing tip
          this.graphics.fillStyle(building.glowColor, 0.8)
          this.graphics.fillCircle(screenX, buildingTop + 3, 3)
          break

        case 'dome':
          // Building with dome top
          const domeHeight = scaledHeight * 0.3
          const boxHeight = scaledHeight - domeHeight
          this.graphics.fillRect(buildingLeft, buildingTop + domeHeight, scaledWidth, boxHeight)
          // Dome (approximated with arc)
          this.graphics.beginPath()
          this.graphics.arc(screenX, buildingTop + domeHeight, scaledWidth / 2, Math.PI, 0)
          this.graphics.fillPath()
          // Glowing ring around dome
          this.graphics.lineStyle(2, building.glowColor, 0.7)
          this.graphics.strokeCircle(screenX, buildingTop + domeHeight, scaledWidth / 2 + 2)
          break

        case 'block':
          // Wide rectangular block
          this.graphics.fillRect(buildingLeft, buildingTop, scaledWidth, scaledHeight)
          // Grid of windows
          this.graphics.fillStyle(building.glowColor, 0.5)
          const windowSize = 3
          const windowGap = 6
          for (let wx = buildingLeft + 4; wx < buildingLeft + scaledWidth - 4; wx += windowGap) {
            for (let wy = buildingTop + 4; wy < horizonScreenY - 4; wy += windowGap) {
              this.graphics.fillRect(wx, wy, windowSize, windowSize)
            }
          }
          break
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
