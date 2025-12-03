/**
 * Mode 7 Renderer (GPU Version)
 *
 * Uses a WebGL shader for Mode-7 perspective projection.
 * Renders the ground plane to a full-screen quad using a custom pipeline.
 *
 * This eliminates ~69,000 CPU calculations per frame by moving:
 * - Mode-7 projection math to GPU
 * - Track distance calculations to GPU
 * - Color/surface lookups to GPU
 */

import GameSettings from '../config/GameSettings'
import type { Mode7Camera } from '../types'
import type { InfiniteTrack } from '../tracks/InfiniteTrack'
import { Mode7Pipeline, registerMode7Pipeline, MAX_SEGMENTS } from './Mode7Shader'

// Building definition for the skyline
interface Building {
  angle: number
  width: number
  height: number
  style: 'tower' | 'spire' | 'dome' | 'block'
  color: number
  glowColor: number
}

export class Mode7RendererGPU {
  private scene: Phaser.Scene
  private graphics: Phaser.GameObjects.Graphics
  private groundQuad: Phaser.GameObjects.Image | null = null
  private pipeline: Mode7Pipeline | null = null

  // Cached values
  private readonly width: number
  private readonly height: number
  private readonly horizonY: number
  private readonly scaleX: number
  private readonly scaleY: number

  // Skyline buildings
  private readonly buildings: Building[]

  // GPU availability
  private gpuAvailable: boolean = false

  constructor(scene: Phaser.Scene) {
    this.scene = scene
    this.width = GameSettings.render.width
    this.height = GameSettings.render.height
    this.horizonY = GameSettings.mode7.horizonY
    this.scaleX = GameSettings.canvas.width / this.width
    this.scaleY = GameSettings.canvas.height / this.height

    // Generate skyline
    this.buildings = this.generateSkyline()

    // Create graphics for sky and skyline
    this.graphics = scene.add.graphics()
    this.graphics.setDepth(10)

    // Set up GPU pipeline
    this.setupGPUPipeline()
  }

  private setupGPUPipeline(): void {
    try {
      // Register and get the pipeline
      this.pipeline = registerMode7Pipeline(this.scene.game)

      if (this.pipeline) {
        // Create a full-screen quad for the ground plane
        // We'll use a simple white texture that the shader will replace
        const texture = this.scene.textures.createCanvas('mode7Ground', GameSettings.canvas.width, GameSettings.canvas.height)
        if (texture) {
          // Fill with a placeholder color
          const ctx = texture.getContext()
          ctx.fillStyle = '#1a0a2e'
          ctx.fillRect(0, 0, GameSettings.canvas.width, GameSettings.canvas.height)
          texture.refresh()

          // Create image and apply pipeline
          this.groundQuad = this.scene.add.image(
            GameSettings.canvas.width / 2,
            GameSettings.canvas.height / 2,
            'mode7Ground'
          )
          this.groundQuad.setDepth(5) // Below sky graphics
          this.groundQuad.setPipeline(this.pipeline)

          this.gpuAvailable = true
          console.log('[Mode7] GPU rendering enabled')
        }
      }
    } catch (e) {
      console.warn('[Mode7] GPU setup failed:', e)
      this.gpuAvailable = false
    }
  }

  private generateSkyline(): Building[] {
    const buildings: Building[] = []
    const numBuildings = 60

    const buildingColors = [0x0a0a1a, 0x0f0f25, 0x141430, 0x0a0a20]
    const glowColors = [0x00ffff, 0xff00ff, 0x00ff88, 0xffaa00]

    for (let i = 0; i < numBuildings; i++) {
      const angle = (i / numBuildings) * Math.PI * 2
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

    buildings.sort((a, b) => a.angle - b.angle)
    return buildings
  }

  /**
   * Render the Mode 7 ground plane
   */
  render(camera: Mode7Camera, track: InfiniteTrack): void {
    this.graphics.clear()

    if (this.gpuAvailable && this.pipeline) {
      // Update shader uniforms
      this.pipeline.setCamera(camera.x, camera.y, camera.rotation, camera.height)

      // Get nearby segments for the shader (need enough to cover draw distance)
      const segments = track.getNearbySegments(camera.x, camera.y, MAX_SEGMENTS)
      this.pipeline.setSegments(segments)
    }

    // Draw sky (above horizon)
    this.graphics.fillStyle(GameSettings.colors.sky)
    this.graphics.fillRect(
      0,
      0,
      GameSettings.canvas.width,
      this.horizonY * this.scaleY
    )

    // Draw city skyline
    this.renderSkyline(camera.rotation)

    // Draw horizon line
    this.graphics.fillStyle(GameSettings.colors.horizon)
    this.graphics.fillRect(
      0,
      this.horizonY * this.scaleY,
      GameSettings.canvas.width,
      2 * this.scaleY
    )
  }

  private renderSkyline(cameraRotation: number): void {
    const horizonScreenY = this.horizonY * this.scaleY
    const screenWidth = GameSettings.canvas.width
    const fov = Math.PI * 0.5
    const halfFov = fov / 2

    for (const building of this.buildings) {
      let relativeAngle = building.angle - cameraRotation

      while (relativeAngle > Math.PI) relativeAngle -= Math.PI * 2
      while (relativeAngle < -Math.PI) relativeAngle += Math.PI * 2

      if (Math.abs(relativeAngle) > halfFov) continue

      const screenX = screenWidth / 2 + Math.tan(relativeAngle) * (screenWidth / 2) / Math.tan(halfFov)

      if (screenX < -50 || screenX > screenWidth + 50) continue

      const scaledHeight = building.height * this.scaleY
      const scaledWidth = building.width * this.scaleX
      const buildingTop = horizonScreenY - scaledHeight
      const buildingLeft = screenX - scaledWidth / 2

      this.graphics.fillStyle(building.color)

      switch (building.style) {
        case 'tower':
          this.graphics.fillRect(buildingLeft, buildingTop, scaledWidth, scaledHeight)
          this.graphics.fillRect(screenX - 1, buildingTop - scaledHeight * 0.2, 2, scaledHeight * 0.2)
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
          this.graphics.beginPath()
          this.graphics.moveTo(screenX, buildingTop)
          this.graphics.lineTo(buildingLeft, horizonScreenY)
          this.graphics.lineTo(buildingLeft + scaledWidth, horizonScreenY)
          this.graphics.closePath()
          this.graphics.fillPath()
          this.graphics.fillStyle(building.glowColor, 0.8)
          this.graphics.fillCircle(screenX, buildingTop + 3, 3)
          break

        case 'dome':
          const domeHeight = scaledHeight * 0.3
          const boxHeight = scaledHeight - domeHeight
          this.graphics.fillRect(buildingLeft, buildingTop + domeHeight, scaledWidth, boxHeight)
          this.graphics.beginPath()
          this.graphics.arc(screenX, buildingTop + domeHeight, scaledWidth / 2, Math.PI, 0)
          this.graphics.fillPath()
          this.graphics.lineStyle(2, building.glowColor, 0.7)
          this.graphics.strokeCircle(screenX, buildingTop + domeHeight, scaledWidth / 2 + 2)
          break

        case 'block':
          this.graphics.fillRect(buildingLeft, buildingTop, scaledWidth, scaledHeight)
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

  getGraphics(): Phaser.GameObjects.Graphics {
    return this.graphics
  }

  isGPUEnabled(): boolean {
    return this.gpuAvailable
  }

  destroy(): void {
    this.graphics.destroy()
    this.groundQuad?.destroy()
    if (this.scene.textures.exists('mode7Ground')) {
      this.scene.textures.remove('mode7Ground')
    }
  }
}
