/**
 * Race Scene
 *
 * Main gameplay scene that orchestrates all systems:
 * - Mode 7 rendering
 * - Vehicle physics
 * - Input handling
 * - CRT post-processing
 */

import GameSettings from '../config/GameSettings'
import { Mode7Renderer } from '../rendering/Mode7Renderer'
import { CRTFilter, registerCRTFilter } from '../rendering/CRTFilter'
import { ProceduralTrack } from '../tracks/ProceduralTrack'
import { Vehicle } from '../entities/Vehicle'
import { InputSystem } from '../systems/InputSystem'
import type { Mode7Camera } from '../types'

export class RaceScene extends Phaser.Scene {
  // Core systems
  private mode7Renderer!: Mode7Renderer
  private track!: ProceduralTrack
  private player!: Vehicle
  private inputSystem!: InputSystem
  private crtFilter: CRTFilter | null = null

  // Camera state
  private camera: Mode7Camera = {
    x: 0,
    y: 0,
    rotation: 0,
    height: GameSettings.mode7.cameraHeight,
    fov: GameSettings.mode7.fov,
  }

  // Fixed timestep accumulator
  private accumulator: number = 0
  private readonly FIXED_TIMESTEP = GameSettings.physics.fixedTimestep

  // Debug display
  private debugText!: Phaser.GameObjects.Text

  constructor() {
    super({ key: 'RaceScene' })
  }

  init(): void {
    // Register CRT filter before scene starts
    registerCRTFilter(this.game)
  }

  create(): void {
    // Create track
    this.track = new ProceduralTrack()

    // Create Mode 7 renderer
    this.mode7Renderer = new Mode7Renderer(this)

    // Get spawn position and create player
    const spawn = this.track.getSpawnPosition()
    this.player = new Vehicle(this, spawn.x, spawn.y, spawn.rotation)

    // Initialize camera to follow player
    this.camera.x = spawn.x
    this.camera.y = spawn.y
    this.camera.rotation = spawn.rotation

    // Set up input
    this.inputSystem = new InputSystem(this)

    // Apply CRT filter to the camera
    if (GameSettings.crt.enabled) {
      this.setupCRTFilter()
    }

    // Create debug text
    this.debugText = this.add.text(10, 10, '', {
      fontSize: '14px',
      color: '#ffffff',
      backgroundColor: '#000000',
      padding: { x: 5, y: 5 },
    })
    this.debugText.setDepth(1000)
    this.debugText.setScrollFactor(0)

    // Make canvas focusable and focus it for keyboard input
    this.game.canvas.setAttribute('tabindex', '0')
    this.game.canvas.style.outline = 'none' // Remove focus outline
    this.game.canvas.focus()

    // Also focus on click
    this.input.on('pointerdown', () => {
      this.game.canvas.focus()
    })


    // Initial render
    this.renderMode7()
  }

  private setupCRTFilter(): void {
    try {
      // Get the main camera and apply the CRT post-processing pipeline
      const camera = this.cameras.main
      camera.setPostPipeline(CRTFilter)

      // Get reference to the filter for runtime adjustments
      const pipelines = camera.getPostPipeline(CRTFilter)
      if (Array.isArray(pipelines) && pipelines.length > 0) {
        this.crtFilter = pipelines[0] as CRTFilter
      } else if (pipelines) {
        this.crtFilter = pipelines as CRTFilter
      }
    } catch (e) {
      console.warn('Failed to setup CRT filter:', e)
    }
  }

  update(time: number, delta: number): void {
    // Fixed timestep physics
    this.accumulator += delta

    while (this.accumulator >= this.FIXED_TIMESTEP) {
      this.physicsStep(this.FIXED_TIMESTEP)
      this.accumulator -= this.FIXED_TIMESTEP
    }

    // Render (variable rate)
    this.renderMode7()
    this.renderPlayer()
    this.updateDebug()
  }

  private physicsStep(dt: number): void {
    // Get input
    const input = this.inputSystem.update()

    // Update player physics
    this.player.update(dt, input, this.track)

    // Update camera to follow player
    this.camera.x = this.player.x
    this.camera.y = this.player.y
    this.camera.rotation = this.player.rotation
  }

  private renderMode7(): void {
    this.mode7Renderer.render(this.camera, this.track)
  }

  private renderPlayer(): void {
    // Player vehicle is rendered at fixed screen position (bottom center)
    // The world rotates around the player, so the vehicle sprite stays fixed
    const screenX = GameSettings.canvas.width / 2
    const screenY = GameSettings.canvas.height - 150

    this.player.render(screenX, screenY, 2)
  }

  private updateDebug(): void {
    const fps = Math.round(this.game.loop.actualFps)
    const pos = `Pos: (${Math.round(this.player.x)}, ${Math.round(this.player.y)})`
    const rot = `Rot: ${(this.player.rotation * (180 / Math.PI)).toFixed(1)}°`
    const vel = `Speed: ${Math.round(this.player.velocity)}`
    const input = this.inputSystem.getState()
    const inputStr = `Input: L:${input.left} R:${input.right} B:${input.brake}`

    this.debugText.setText([`FPS: ${fps}`, pos, rot, vel, inputStr].join('\n'))
  }

  shutdown(): void {
    this.mode7Renderer?.destroy()
    this.player?.destroy()
    this.inputSystem?.destroy()
  }
}
