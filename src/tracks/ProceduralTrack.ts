/**
 * Procedural Track Generator
 *
 * Generates a test track for the Mode 7 proof of concept.
 * Uses geometric shapes and solid colors - no textures.
 *
 * Track layout: Stadium oval (two straights connected by semicircles).
 * Optimized for performance with simple distance calculations.
 */

import GameSettings from '../config/GameSettings'
import { SurfaceType, type TrackData } from '../types'

export class ProceduralTrack implements TrackData {
  readonly width: number = 14000 // World units
  readonly height: number = 10000 // World units

  // Track geometry - Stadium oval (two parallel straights + two semicircles)
  private readonly centerX: number
  private readonly centerY: number
  private readonly straightLength: number = 5000 // Long straights (horizontal)
  private readonly cornerRadius: number = 1400 // Radius of the semicircle ends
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
   * Track is a stadium oval: two horizontal straights connected by two semicircles
   *
   * Layout:
   *   ────────────────────  <- top straight at y = centerY - cornerRadius
   *  (                    ) <- left and right semicircles
   *   ────────────────────  <- bottom straight at y = centerY + cornerRadius
   */
  private getTrackDistance(x: number, y: number): { distance: number; trackPos: number } {
    const dx = x - this.centerX
    const dy = y - this.centerY

    const halfStraight = this.straightLength / 2

    // Right semicircle (x > centerX + halfStraight)
    if (dx > halfStraight) {
      const circleX = this.centerX + halfStraight
      const cdx = x - circleX
      const distFromCenter = Math.sqrt(cdx * cdx + dy * dy)
      const angle = Math.atan2(dy, cdx) // -PI to PI, 0 = right
      // Track position: top straight ends, then go around right curve
      // At top (angle = -PI/2), trackPos = straightLength
      // At bottom (angle = PI/2), trackPos = straightLength + PI * cornerRadius
      const normalizedAngle = angle + Math.PI / 2 // 0 at top, PI at bottom
      const trackPos = this.straightLength + normalizedAngle * this.cornerRadius
      return { distance: distFromCenter - this.cornerRadius, trackPos }
    }
    // Left semicircle (x < centerX - halfStraight)
    else if (dx < -halfStraight) {
      const circleX = this.centerX - halfStraight
      const cdx = x - circleX
      const distFromCenter = Math.sqrt(cdx * cdx + dy * dy)
      const angle = Math.atan2(dy, cdx) // -PI to PI, PI/-PI = left
      // At bottom (angle = PI/2), trackPos = 2*straightLength + PI*cornerRadius
      // At top (angle = -PI/2), trackPos = 2*straightLength + 2*PI*cornerRadius
      const normalizedAngle = angle - Math.PI / 2 // Starts at PI/2 - PI/2 = 0 at bottom
      const wrappedAngle = normalizedAngle < 0 ? normalizedAngle + 2 * Math.PI : normalizedAngle
      const trackPos = 2 * this.straightLength + Math.PI * this.cornerRadius + wrappedAngle * this.cornerRadius
      return { distance: distFromCenter - this.cornerRadius, trackPos }
    }
    // Bottom straight (between the two semicircles, y > centerY)
    else if (dy > 0) {
      // Runs from right (x = centerX + halfStraight) to left (x = centerX - halfStraight)
      // Track position continues from right semicircle
      const distAlongStraight = halfStraight - dx // 0 at right end, straightLength at left
      const trackPos = this.straightLength + Math.PI * this.cornerRadius + distAlongStraight
      return { distance: dy - this.cornerRadius, trackPos }
    }
    // Top straight (between the two semicircles, y <= centerY)
    else {
      // Runs from left (x = centerX - halfStraight) to right (x = centerX + halfStraight)
      const distAlongStraight = dx + halfStraight // 0 at left end, straightLength at right
      const trackPos = distAlongStraight
      return { distance: -dy - this.cornerRadius, trackPos }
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
   * Get off-track color with futuristic grid pattern
   * Creates a subtle glowing grid effect like a holographic floor
   */
  private getGrassColor(x: number, y: number): number {
    const gridSize = 200
    const gridX = x % gridSize
    const gridY = y % gridSize
    const lineWidth = 3

    // Draw grid lines with a subtle glow
    const onGridLine = gridX < lineWidth || gridY < lineWidth

    if (onGridLine) {
      // Neon grid lines - subtle purple/blue glow
      return 0x2a1a4a
    } else {
      // Dark void between grid lines
      const base = GameSettings.colors.grass
      // Add very subtle variation for depth
      const cellX = Math.floor(x / gridSize)
      const cellY = Math.floor(y / gridSize)
      if ((cellX + cellY) % 3 === 0) {
        // Slightly lighter cells scattered for visual interest
        const r = ((base >> 16) & 0xff) + 8
        const g = ((base >> 8) & 0xff) + 5
        const b = (base & 0xff) + 12
        return (r << 16) | (g << 8) | b
      }
      return base
    }
  }

  /**
   * Get a spawn position on the track (for placing the player)
   */
  getSpawnPosition(): { x: number; y: number; rotation: number } {
    // Start on the top straight, facing right toward the right curve
    return {
      x: this.centerX - 1500,
      y: this.centerY - this.cornerRadius,
      rotation: Math.PI / 2, // Facing right (east)
    }
  }

  /**
   * Get the center of the track
   */
  getCenter(): { x: number; y: number } {
    return { x: this.centerX, y: this.centerY }
  }

  /**
   * Get the normal vector pointing toward the track centerline (the road itself)
   * Used for barrier collision - the normal points from the barrier back onto the track
   *
   * For outside barriers: points inward toward road
   * For inside barriers: points outward toward road
   */
  getTrackNormal(x: number, y: number): { nx: number; ny: number } {
    const { distance } = this.getTrackDistance(x, y)
    const dx = x - this.centerX
    const dy = y - this.centerY
    const halfStraight = this.straightLength / 2

    // Determine if we're on the inside (negative distance) or outside (positive distance)
    // of the track centerline. We need to flip the normal for inside barriers.
    const flipForInside = distance < 0 ? -1 : 1

    // Right semicircle
    if (dx > halfStraight) {
      const circleX = this.centerX + halfStraight
      const cdx = x - circleX
      const len = Math.sqrt(cdx * cdx + dy * dy)
      if (len === 0) return { nx: -1 * flipForInside, ny: 0 }
      // Normal points toward/away from circle center based on inside/outside
      return { nx: (-cdx / len) * flipForInside, ny: (-dy / len) * flipForInside }
    }
    // Left semicircle
    else if (dx < -halfStraight) {
      const circleX = this.centerX - halfStraight
      const cdx = x - circleX
      const len = Math.sqrt(cdx * cdx + dy * dy)
      if (len === 0) return { nx: 1 * flipForInside, ny: 0 }
      // Normal points toward/away from circle center based on inside/outside
      return { nx: (-cdx / len) * flipForInside, ny: (-dy / len) * flipForInside }
    }
    // Bottom straight
    else if (dy > 0) {
      // Outside: push up (toward center), Inside: push down (away from center)
      return { nx: 0, ny: -1 * flipForInside }
    }
    // Top straight
    else {
      // Outside: push down (toward center), Inside: push up (away from center)
      return { nx: 0, ny: 1 * flipForInside }
    }
  }

  /**
   * Get the tangent vector indicating the track's forward racing direction
   * Used to nudge vehicle rotation toward correct direction on barrier impact
   *
   * Racing direction is clockwise:
   * - Top straight: left to right (+X)
   * - Right curve: top to bottom (clockwise around right semicircle)
   * - Bottom straight: right to left (-X)
   * - Left curve: bottom to top (clockwise around left semicircle)
   */
  getTrackTangent(x: number, y: number): { tx: number; ty: number } {
    const dx = x - this.centerX
    const dy = y - this.centerY
    const halfStraight = this.straightLength / 2

    // Right semicircle - tangent is perpendicular to radius, clockwise
    if (dx > halfStraight) {
      const circleX = this.centerX + halfStraight
      const cdx = x - circleX
      const cdy = y - this.centerY
      const len = Math.sqrt(cdx * cdx + cdy * cdy)
      if (len === 0) return { tx: 0, ty: 1 }
      // Perpendicular clockwise: (y, -x) normalized
      return { tx: cdy / len, ty: -cdx / len }
    }
    // Left semicircle - tangent is perpendicular to radius, clockwise
    else if (dx < -halfStraight) {
      const circleX = this.centerX - halfStraight
      const cdx = x - circleX
      const cdy = y - this.centerY
      const len = Math.sqrt(cdx * cdx + cdy * cdy)
      if (len === 0) return { tx: 0, ty: -1 }
      // Perpendicular clockwise: (y, -x) normalized
      return { tx: cdy / len, ty: -cdx / len }
    }
    // Bottom straight - racing direction is right to left (-X)
    else if (dy > 0) {
      return { tx: -1, ty: 0 }
    }
    // Top straight - racing direction is left to right (+X)
    else {
      return { tx: 1, ty: 0 }
    }
  }
}
