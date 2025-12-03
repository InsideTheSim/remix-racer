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
import { Mode7RendererGPU } from '../rendering/Mode7RendererGPU'
import { CRTFilter, registerCRTFilter } from '../rendering/CRTFilter'
import { InfiniteTrack } from '../tracks/InfiniteTrack'
import { Vehicle } from '../entities/Vehicle'
import { InputSystem } from '../systems/InputSystem'
import { ScreenEffects } from '../systems/ScreenEffects'
import type { Mode7Camera } from '../types'

export class RaceScene extends Phaser.Scene {
  // Core systems - use union type for CPU/GPU renderer
  private mode7Renderer!: Mode7Renderer | Mode7RendererGPU
  private track!: InfiniteTrack
  private player!: Vehicle
  private inputSystem!: InputSystem
  private screenEffects!: ScreenEffects
  private crtFilter: CRTFilter | null = null

  // Wrong-way warning UI
  private wrongWayText!: Phaser.GameObjects.Text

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
  private lastDebugValues = { fps: 0, x: 0, y: 0, rot: 0, vel: 0 }

  constructor() {
    super({ key: 'RaceScene' })
  }

  init(): void {
    // Register CRT filter before scene starts
    registerCRTFilter(this.game)
  }

  create(): void {
    // Create infinite procedural track
    this.track = new InfiniteTrack()

    // Create Mode 7 renderer (GPU or CPU based on settings)
    if (GameSettings.mode7.useGPU) {
      this.mode7Renderer = new Mode7RendererGPU(this)
      console.log('[RaceScene] Using GPU Mode-7 renderer')
    } else {
      this.mode7Renderer = new Mode7Renderer(this)
      console.log('[RaceScene] Using CPU Mode-7 renderer')
    }

    // Get spawn position and create player
    const spawn = this.track.getSpawnPosition()
    this.player = new Vehicle(this, spawn.x, spawn.y, spawn.rotation)

    // Initialize camera to follow player
    this.camera.x = spawn.x
    this.camera.y = spawn.y
    this.camera.rotation = spawn.rotation

    // Set up input
    this.inputSystem = new InputSystem(this)

    // Set up screen effects
    this.screenEffects = new ScreenEffects(this)

    // Apply CRT filter to the camera
    if (GameSettings.crt.enabled) {
      this.setupCRTFilter()
    }

    // Create debug text
    this.debugText = this.add.text(10, 10, '', {
      fontSize: '21px',
      color: '#ffffff',
      backgroundColor: '#000000',
      padding: { x: 8, y: 8 },
    })
    this.debugText.setDepth(1000)
    this.debugText.setScrollFactor(0)

    // Create wrong-way warning text (hidden by default)
    this.wrongWayText = this.add.text(
      GameSettings.canvas.width / 2,
      GameSettings.canvas.height / 3,
      'WRONG WAY!',
      {
        fontSize: '48px',
        color: '#ff0000',
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 6,
      }
    )
    this.wrongWayText.setOrigin(0.5)
    this.wrongWayText.setDepth(1000)
    this.wrongWayText.setScrollFactor(0)
    this.wrongWayText.setVisible(false)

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
    // Clear track cache at start of frame (allows caching within a single frame)
    this.track.clearCache()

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

    // Update track (generates new segments, cleans up old ones)
    this.track.update(this.player.x, this.player.y, this.player.rotation)

    // Check for wrong-way driving
    const wrongWayStatus = this.track.updateWrongWay(dt)
    this.wrongWayText.setVisible(wrongWayStatus.warn)

    // Flash the warning text (use accumulated time instead of Date.now() to reduce overhead)
    if (wrongWayStatus.warn) {
      const flash = Math.sin(this.accumulator / 150) > 0
      this.wrongWayText.setAlpha(flash ? 1 : 0.5)
    }

    // Respawn if going wrong way too long
    if (wrongWayStatus.respawn) {
      this.respawnPlayer()
    }

    // Check for collision and trigger screen flash
    const impact = this.player.lastCollisionImpact
    if (impact > 0) {
      // Scale flash intensity based on impact speed
      // Typical impacts range from 200-800, so normalize to 0-1
      const intensity = Math.min(impact / 600, 1) * 0.5
      this.screenEffects.flash(0xff0044, intensity, 150)
    }

    // Update camera to follow player
    // Use cameraRotation for smooth animated bounce effect
    this.camera.x = this.player.x
    this.camera.y = this.player.y
    this.camera.rotation = this.player.cameraRotation
  }

  private respawnPlayer(): void {
    const respawn = this.track.getRespawnPosition()
    this.player.setPosition(respawn.x, respawn.y)
    this.player.setRotation(respawn.rotation)
    this.player.setVelocity(this.player.velocity * 0.5) // Keep some speed

    // Reset wrong-way tracking
    this.track.resetWrongWay()

    // Flash screen to indicate respawn
    this.screenEffects.flash(0xffffff, 0.8, 300)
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
    // Only update debug text when values actually change (reduces string allocations)
    const fps = Math.round(this.game.loop.actualFps)
    const x = Math.round(this.player.x)
    const y = Math.round(this.player.y)
    const rot = Math.round(this.player.rotation * (180 / Math.PI))
    const vel = Math.round(this.player.velocity)

    // Check if any values changed since last update
    const last = this.lastDebugValues
    if (fps === last.fps && x === last.x && y === last.y && rot === last.rot && vel === last.vel) {
      return // No change, skip expensive setText call
    }

    // Update cached values
    last.fps = fps
    last.x = x
    last.y = y
    last.rot = rot
    last.vel = vel

    // Only create strings and update text when necessary
    const input = this.inputSystem.getState()
    this.debugText.setText(
      `FPS: ${fps}\nPos: (${x}, ${y})\nRot: ${rot}°\nSpeed: ${vel}\nInput: L:${input.left} R:${input.right} B:${input.brake}`
    )
  }

  shutdown(): void {
    this.mode7Renderer?.destroy()
    this.player?.destroy()
    this.inputSystem?.destroy()
    this.screenEffects?.destroy()
    this.wrongWayText?.destroy()
  }
}
