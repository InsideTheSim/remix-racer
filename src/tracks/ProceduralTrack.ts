/**
 * Procedural Track Generator
 *
 * Generates a test track for the Mode 7 proof of concept.
 * Uses geometric shapes and solid colors - no textures.
 *
 * Track layout: Elongated oval with one tight hairpin section.
 * Optimized for performance with simple distance calculations.
 */

import GameSettings from '../config/GameSettings'
import { SurfaceType, type TrackData } from '../types'

export class ProceduralTrack implements TrackData {
  readonly width: number = 14000 // World units
  readonly height: number = 10000 // World units

  // Track geometry - Elongated stadium with a chicane
  private readonly centerX: number
  private readonly centerY: number
  private readonly straightLength: number = 5000 // Long straights
  private readonly mainRadius: number = 1800 // Main corner radius
  private readonly hairpinRadius: number = 800 // Tighter hairpin
  private readonly roadWidth: number = 500
  private readonly curbWidth: number = 40
  private readonly stripeWidth: number = 15
  private readonly stripeLength: number = 80
  private readonly stripeGap: number = 80

  constructor() {
    this.centerX = this.width / 2
    this.centerY = this.height / 2
  }

  /**
   * Calculate distance to the track centerline
   * Track is an elongated oval with one end having a tighter hairpin
   */
  private getTrackDistance(x: number, y: number): { distance: number; trackPos: number } {
    const dx = x - this.centerX
    const dy = y - this.centerY

    const halfStraight = this.straightLength / 2

    // Right end - tight hairpin (radius = hairpinRadius)
    if (dx > halfStraight) {
      const circleX = this.centerX + halfStraight
      const cdx = x - circleX
      const distFromCenter = Math.sqrt(cdx * cdx + dy * dy)
      const angle = Math.atan2(dy, cdx)
      const trackPos = this.straightLength + (angle + Math.PI / 2) * this.hairpinRadius
      return { distance: distFromCenter - this.hairpinRadius, trackPos }
    }
    // Left end - sweeping curve (radius = mainRadius)
    else if (dx < -halfStraight) {
      const circleX = this.centerX - halfStraight
      const cdx = x - circleX
      const distFromCenter = Math.sqrt(cdx * cdx + dy * dy)
      const angle = Math.atan2(dy, cdx)
      const trackPos = this.straightLength * 2 + Math.PI * this.hairpinRadius +
                       (angle - Math.PI / 2 + Math.PI) * this.mainRadius
      return { distance: distFromCenter - this.mainRadius, trackPos }
    }
    // Bottom straight
    else if (dy > 0) {
      const trackPos = this.straightLength + Math.PI * this.hairpinRadius + (dx + halfStraight)
      return { distance: dy - this.hairpinRadius, trackPos }
    }
    // Top straight
    else {
      const trackPos = halfStraight - dx
      return { distance: -dy - this.mainRadius, trackPos }
    }
  }

  /**
   * Get the surface type at a world position
   */
  getSurfaceAt(x: number, y: number): SurfaceType {
    const { distance } = this.getTrackDistance(x, y)
    const absDistance = Math.abs(distance)
    const halfRoad = this.roadWidth / 2

    // Check if on road
    if (absDistance <= halfRoad) {
      // Check curbs at edges
      if (absDistance >= halfRoad - this.curbWidth) {
        return SurfaceType.BARRIER
      }
      return SurfaceType.ROAD
    }

    // Everything else is off-track (grass)
    return SurfaceType.OFF_TRACK
  }

  /**
   * Get the color at a world position (for rendering)
   */
  getColorAt(x: number, y: number): number {
    const { distance, trackPos } = this.getTrackDistance(x, y)
    const absDistance = Math.abs(distance)
    const halfRoad = this.roadWidth / 2

    // Check if on road
    if (absDistance <= halfRoad) {
      // Outer curb (positive distance = outside of track)
      if (distance > 0 && absDistance >= halfRoad - this.curbWidth) {
        return this.getCurbColor(trackPos)
      }
      // Inner curb (negative distance = inside of track)
      if (distance < 0 && absDistance >= halfRoad - this.curbWidth) {
        return this.getCurbColor(trackPos)
      }

      // Center dashed line
      if (absDistance < this.stripeWidth / 2) {
        const segmentLength = this.stripeLength + this.stripeGap
        const segmentPos = trackPos % segmentLength
        if (segmentPos < this.stripeLength) {
          return GameSettings.colors.roadEdge
        }
      }

      // Road edge lines
      const edgeDistance = halfRoad - this.curbWidth - this.stripeWidth
      if (absDistance >= edgeDistance - this.stripeWidth / 2 &&
          absDistance <= edgeDistance + this.stripeWidth / 2) {
        return GameSettings.colors.roadEdge
      }

      return GameSettings.colors.road
    }

    // Grass with checker pattern
    return this.getGrassColor(x, y)
  }

  /**
   * Get curb color with alternating red/white pattern
   */
  private getCurbColor(trackPos: number): number {
    const segmentLength = 150 // Length of each curb segment
    const segmentIndex = Math.floor(trackPos / segmentLength)

    return segmentIndex % 2 === 0
      ? GameSettings.colors.curb
      : GameSettings.colors.curbAlt
  }

  /**
   * Get grass color with subtle checker pattern
   */
  private getGrassColor(x: number, y: number): number {
    const gridSize = 400
    const gridX = Math.floor(x / gridSize)
    const gridY = Math.floor(y / gridSize)

    if ((gridX + gridY) % 2 === 0) {
      return GameSettings.colors.grass
    } else {
      const base = GameSettings.colors.grass
      const r = Math.max(0, ((base >> 16) & 0xff) - 15)
      const g = Math.max(0, ((base >> 8) & 0xff) - 15)
      const b = Math.max(0, (base & 0xff) - 15)
      return (r << 16) | (g << 8) | b
    }
  }

  /**
   * Get a spawn position on the track (for placing the player)
   */
  getSpawnPosition(): { x: number; y: number; rotation: number } {
    // Start on the top straight, facing right toward the hairpin
    return {
      x: this.centerX - 1500,
      y: this.centerY - this.mainRadius,
      rotation: Math.PI / 2, // Facing right (east)
    }
  }

  /**
   * Get the center of the track
   */
  getCenter(): { x: number; y: number } {
    return { x: this.centerX, y: this.centerY }
  }
}
