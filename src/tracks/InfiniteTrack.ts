/**
 * Infinite Procedural Track Generator
 *
 * Generates track segments ahead of the player and discards old segments.
 * Track is made of connected segments with varying curves and straights.
 *
 * Key concepts:
 * - Track is defined as a series of segments with position, direction, and curvature
 * - Only segments near the player are kept in memory
 * - Wrong-way detection warns and respawns players going backwards
 */

import GameSettings from '../config/GameSettings'
import { SurfaceType, type TrackData } from '../types'

// A single track segment
interface TrackSegment {
  index: number // Segment index (for identification)
  startX: number // World position of segment start
  startY: number // World position of segment start
  direction: number // Direction in radians at segment start
  length: number // Length of this segment
  curvature: number // Curvature (0 = straight, positive = right turn, negative = left turn)
  // Cached end position
  endX: number
  endY: number
  endDirection: number
}

// Track generation parameters
const SEGMENT_LENGTH = 400 // Length of each segment
const ROAD_WIDTH = 500 // Width of the road
const CURB_WIDTH = 40 // Width of curbs
const STRIPE_WIDTH = 15 // Width of lane stripes

// How many segments to keep (ahead and behind player)
const SEGMENTS_AHEAD = 60 // Generate this many segments ahead
const SEGMENTS_BEHIND = 15 // Keep this many segments behind before cleanup

// Curvature limits - reduced to prevent sharp turns
const MAX_CURVATURE = 0.0012 // Maximum turn rate (gentle curves only)
const CURVATURE_CHANGE_RATE = 0.00025 // How fast curvature can change between segments (very smooth transitions)

// Direction limits to prevent track from looping back - STRICT
const MAX_DIRECTION_DEVIATION = Math.PI / 4 // Max 45 degrees from forward direction (0)
const DIRECTION_CORRECTION_STRENGTH = 0.8 // Strong push back toward forward

// Self-intersection prevention
const MIN_TRACK_SEPARATION = 1200 // Minimum distance between non-adjacent track segments

export class InfiniteTrack implements TrackData {
  readonly width: number = 100000 // Large virtual world
  readonly height: number = 100000

  // Track segments (sorted by index)
  private segments: TrackSegment[] = []
  private currentSegmentIndex: number = 0 // Segment the player is currently on
  private nextSegmentToGenerate: number = 0 // Next segment index to generate

  // Current target curvature (for smooth curves)
  private targetCurvature: number = 0
  private currentCurvature: number = 0

  // Random seed for reproducible generation
  private seed: number

  // Wrong-way tracking
  private _isWrongWay: boolean = false
  private _wrongWayTime: number = 0 // How long player has been going wrong way

  // Last known good position for respawn
  private _lastGoodPosition: { x: number; y: number; rotation: number } | null = null
  private _lastGoodSegmentIndex: number = 0

  // Cache for getTrackInfo to avoid redundant calculations
  // Key insight: getColorAt, getSurfaceAt, and getTrackNormal all call getTrackInfo
  // for the same coordinates within a single frame
  private _cachedTrackInfo: {
    x: number
    y: number
    result: {
      distance: number
      segment: TrackSegment | null
      progressAlongSegment: number
      trackDirection: number
      centerX: number
      centerY: number
    }
  } | null = null

  // Hint for faster segment lookup - start search near last found segment
  private _lastClosestSegmentIndex: number = 0

  constructor(seed?: number) {
    this.seed = seed ?? Math.random() * 10000

    // Generate initial segments
    this.generateInitialTrack()
  }

  private generateInitialTrack(): void {
    // Create the first segment at origin, heading up (+Y direction, which is rotation 0)
    const firstSegment: TrackSegment = {
      index: 0,
      startX: this.width / 2,
      startY: 1000, // Start near bottom
      direction: 0, // Heading "up" (+Y in our coordinate system)
      length: SEGMENT_LENGTH,
      curvature: 0,
      endX: 0,
      endY: 0,
      endDirection: 0,
    }

    this.calculateSegmentEnd(firstSegment)
    this.segments.push(firstSegment)
    this.nextSegmentToGenerate = 1

    // Generate initial segments ahead
    for (let i = 0; i < SEGMENTS_AHEAD; i++) {
      this.generateNextSegment()
    }
  }

  private calculateSegmentEnd(segment: TrackSegment): void {
    if (Math.abs(segment.curvature) < 0.0001) {
      // Straight segment
      segment.endX = segment.startX + Math.sin(segment.direction) * segment.length
      segment.endY = segment.startY + Math.cos(segment.direction) * segment.length
      segment.endDirection = segment.direction
    } else {
      // Curved segment - calculate arc
      const radius = 1 / segment.curvature
      const arcAngle = segment.length / Math.abs(radius)

      // Center of the turning circle
      const perpDir = segment.direction + (segment.curvature > 0 ? Math.PI / 2 : -Math.PI / 2)
      const centerX = segment.startX + Math.sin(perpDir) * Math.abs(radius)
      const centerY = segment.startY + Math.cos(perpDir) * Math.abs(radius)

      // End direction
      segment.endDirection = segment.direction + arcAngle * Math.sign(segment.curvature)

      // End position
      const endPerpDir = segment.endDirection + (segment.curvature > 0 ? -Math.PI / 2 : Math.PI / 2)
      segment.endX = centerX + Math.sin(endPerpDir) * Math.abs(radius)
      segment.endY = centerY + Math.cos(endPerpDir) * Math.abs(radius)
    }
  }

  private seededRandom(): number {
    // Simple seeded random using sine
    this.seed = (this.seed * 9301 + 49297) % 233280
    return this.seed / 233280
  }

  /**
   * Check if a point is too close to any existing segment (except recent ones)
   */
  private wouldCauseIntersection(x: number, y: number, skipRecentCount: number = 20): boolean {
    const segmentCount = this.segments.length
    const checkUpTo = Math.max(0, segmentCount - skipRecentCount)

    for (let i = 0; i < checkUpTo; i++) {
      const segment = this.segments[i]
      // Check distance to segment start and end
      const dx1 = x - segment.startX
      const dy1 = y - segment.startY
      const dist1 = Math.sqrt(dx1 * dx1 + dy1 * dy1)

      const dx2 = x - segment.endX
      const dy2 = y - segment.endY
      const dist2 = Math.sqrt(dx2 * dx2 + dy2 * dy2)

      if (dist1 < MIN_TRACK_SEPARATION || dist2 < MIN_TRACK_SEPARATION) {
        return true
      }
    }
    return false
  }

  private generateNextSegment(): void {
    const lastSegment = this.segments[this.segments.length - 1]

    // Normalize direction to -PI to PI range (0 = forward/up)
    let currentDirection = lastSegment.endDirection
    while (currentDirection > Math.PI) currentDirection -= 2 * Math.PI
    while (currentDirection < -Math.PI) currentDirection += 2 * Math.PI

    // STRICT direction enforcement - always bias toward forward
    // The further we've deviated, the stronger the correction
    const deviationRatio = Math.abs(currentDirection) / MAX_DIRECTION_DEVIATION
    let curvatureBias = 0

    if (deviationRatio > 0.3) {
      // Start gentle correction at 30% deviation
      const correctionIntensity = Math.min(1, (deviationRatio - 0.3) / 0.7) // 0 to 1 as we go from 30% to 100%
      curvatureBias = -Math.sign(currentDirection) * correctionIntensity * DIRECTION_CORRECTION_STRENGTH * MAX_CURVATURE
    }

    // Force hard correction if we're at the limit
    if (Math.abs(currentDirection) >= MAX_DIRECTION_DEVIATION * 0.9) {
      // Near limit - force strong correction, override any curves
      this.targetCurvature = 0
      curvatureBias = -Math.sign(currentDirection) * MAX_CURVATURE
    } else if (this.seededRandom() < 0.10) {
      // Occasionally change target curvature (less frequently)
      if (this.seededRandom() < 0.45) {
        // Go straight (more likely)
        this.targetCurvature = 0
      } else {
        // Random curve - but only allow curves that don't worsen deviation
        let newCurvature = (this.seededRandom() - 0.5) * 2 * MAX_CURVATURE

        // Block curves that would increase deviation
        if (currentDirection > 0 && newCurvature > 0) {
          newCurvature = -Math.abs(newCurvature) * 0.5 // Force gentle left
        } else if (currentDirection < 0 && newCurvature < 0) {
          newCurvature = Math.abs(newCurvature) * 0.5 // Force gentle right
        }

        this.targetCurvature = newCurvature
      }
    }

    // Apply correction bias to target
    const biasedTarget = this.targetCurvature + curvatureBias

    // Smoothly interpolate toward target curvature
    const curvatureDiff = biasedTarget - this.currentCurvature
    const maxChange = CURVATURE_CHANGE_RATE
    if (Math.abs(curvatureDiff) < maxChange) {
      this.currentCurvature = biasedTarget
    } else {
      this.currentCurvature += Math.sign(curvatureDiff) * maxChange
    }

    // Clamp curvature to max
    this.currentCurvature = Math.max(-MAX_CURVATURE, Math.min(MAX_CURVATURE, this.currentCurvature))

    // Create candidate segment
    const newSegment: TrackSegment = {
      index: this.nextSegmentToGenerate,
      startX: lastSegment.endX,
      startY: lastSegment.endY,
      direction: lastSegment.endDirection,
      length: SEGMENT_LENGTH,
      curvature: this.currentCurvature,
      endX: 0,
      endY: 0,
      endDirection: 0,
    }

    this.calculateSegmentEnd(newSegment)

    // Check for self-intersection - if it would intersect, go straight instead
    if (this.wouldCauseIntersection(newSegment.endX, newSegment.endY)) {
      // Force straight and recalculate
      this.currentCurvature = 0
      this.targetCurvature = 0
      newSegment.curvature = 0
      this.calculateSegmentEnd(newSegment)
    }

    this.segments.push(newSegment)
    this.nextSegmentToGenerate++
  }

  private cleanupOldSegments(): void {
    // Remove segments that are too far behind the player
    const minIndex = this.currentSegmentIndex - SEGMENTS_BEHIND
    while (this.segments.length > 0 && this.segments[0].index < minIndex) {
      this.segments.shift()
    }
  }

  /**
   * Find the closest segment to a world position
   * Optimized: starts search near the last found segment for better cache locality
   */
  private findClosestSegment(x: number, y: number): TrackSegment | null {
    const len = this.segments.length
    if (len === 0) return null

    let closest: TrackSegment | null = null
    let closestDist = Infinity
    let closestIndex = 0

    // Start search near the last closest segment for better performance
    // Most queries will be near the player's current position
    const startIdx = Math.min(this._lastClosestSegmentIndex, len - 1)

    // Search forward from hint
    for (let i = startIdx; i < len; i++) {
      const segment = this.segments[i]
      const dx = x - segment.startX
      const dy = y - segment.startY
      const dist = dx * dx + dy * dy

      if (dist < closestDist) {
        closestDist = dist
        closest = segment
        closestIndex = i
      }
    }

    // Search backward from hint (in case player moved backward)
    for (let i = startIdx - 1; i >= 0; i--) {
      const segment = this.segments[i]
      const dx = x - segment.startX
      const dy = y - segment.startY
      const dist = dx * dx + dy * dy

      if (dist < closestDist) {
        closestDist = dist
        closest = segment
        closestIndex = i
      }
    }

    // Update hint for next search
    this._lastClosestSegmentIndex = closestIndex

    return closest
  }

  /**
   * Find the segment by index
   */
  private findSegmentByIndex(index: number): TrackSegment | null {
    for (const segment of this.segments) {
      if (segment.index === index) return segment
    }
    return null
  }

  /**
   * Get the centerline point on a segment at a given progress (0-1)
   */
  private getPointOnSegment(segment: TrackSegment, progress: number): { x: number; y: number; direction: number } {
    const dist = progress * segment.length

    if (Math.abs(segment.curvature) < 0.0001) {
      // Straight segment
      return {
        x: segment.startX + Math.sin(segment.direction) * dist,
        y: segment.startY + Math.cos(segment.direction) * dist,
        direction: segment.direction,
      }
    } else {
      // Curved segment
      const radius = 1 / segment.curvature
      const arcAngle = dist / Math.abs(radius)
      const perpDir = segment.direction + (segment.curvature > 0 ? Math.PI / 2 : -Math.PI / 2)
      const centerX = segment.startX + Math.sin(perpDir) * Math.abs(radius)
      const centerY = segment.startY + Math.cos(perpDir) * Math.abs(radius)

      const currentDirection = segment.direction + arcAngle * Math.sign(segment.curvature)
      const endPerpDir = currentDirection + (segment.curvature > 0 ? -Math.PI / 2 : Math.PI / 2)

      return {
        x: centerX + Math.sin(endPerpDir) * Math.abs(radius),
        y: centerY + Math.cos(endPerpDir) * Math.abs(radius),
        direction: currentDirection,
      }
    }
  }

  /**
   * Get the track centerline position ahead of a given segment/progress
   * Used for calculating push direction toward where the track is going
   */
  private getTrackCenterAhead(segmentIndex: number, progress: number, lookAheadDistance: number): { x: number; y: number } | null {
    let remainingDistance = lookAheadDistance
    let currentSegmentIndex = segmentIndex
    let currentProgress = progress

    // Walk forward along the track
    while (remainingDistance > 0) {
      const segment = this.findSegmentByIndex(currentSegmentIndex)
      if (!segment) {
        // No more segments ahead
        return null
      }

      const remainingInSegment = (1 - currentProgress) * segment.length

      if (remainingDistance <= remainingInSegment) {
        // Target is within this segment
        const targetProgress = currentProgress + (remainingDistance / segment.length)
        const point = this.getPointOnSegment(segment, targetProgress)
        return { x: point.x, y: point.y }
      }

      // Move to next segment
      remainingDistance -= remainingInSegment
      currentSegmentIndex++
      currentProgress = 0
    }

    return null
  }

  /**
   * Clear the track info cache - call at start of each frame
   * This ensures cache is only used for same-frame queries
   */
  clearCache(): void {
    this._cachedTrackInfo = null
  }

  /**
   * Get distance from track centerline and progress along segment
   * Also returns the actual centerline point for accurate collision response
   * OPTIMIZED: Uses caching to avoid recalculating for the same position within a frame
   */
  private getTrackInfo(x: number, y: number): {
    distance: number
    segment: TrackSegment | null
    progressAlongSegment: number
    trackDirection: number
    centerX: number  // The actual centerline point X
    centerY: number  // The actual centerline point Y
  } {
    // Check cache first (same coordinates within a frame)
    if (this._cachedTrackInfo &&
        this._cachedTrackInfo.x === x &&
        this._cachedTrackInfo.y === y) {
      return this._cachedTrackInfo.result
    }

    const segment = this.findClosestSegment(x, y)
    if (!segment) {
      const result = { distance: 1000, segment: null, progressAlongSegment: 0, trackDirection: 0, centerX: x, centerY: y }
      this._cachedTrackInfo = { x, y, result }
      return result
    }

    // Project point onto segment
    if (Math.abs(segment.curvature) < 0.0001) {
      // Straight segment
      const dx = x - segment.startX
      const dy = y - segment.startY

      // Forward direction
      const fx = Math.sin(segment.direction)
      const fy = Math.cos(segment.direction)

      // Progress along segment
      const progress = dx * fx + dy * fy
      const clampedProgress = Math.max(0, Math.min(segment.length, progress))

      // Closest point on centerline
      const closestX = segment.startX + fx * clampedProgress
      const closestY = segment.startY + fy * clampedProgress

      // Distance from centerline (signed: positive = right of track)
      const perpX = Math.cos(segment.direction) // Perpendicular (to the right)
      const perpY = -Math.sin(segment.direction)
      const distance = (x - closestX) * perpX + (y - closestY) * perpY

      const result = {
        distance,
        segment,
        progressAlongSegment: clampedProgress / segment.length,
        trackDirection: segment.direction,
        centerX: closestX,
        centerY: closestY,
      }
      this._cachedTrackInfo = { x, y, result }
      return result
    } else {
      // Curved segment
      const radius = 1 / segment.curvature
      const perpDir = segment.direction + (segment.curvature > 0 ? Math.PI / 2 : -Math.PI / 2)
      const arcCenterX = segment.startX + Math.sin(perpDir) * Math.abs(radius)
      const arcCenterY = segment.startY + Math.cos(perpDir) * Math.abs(radius)

      // Distance from turn center (arc center, not track center)
      const dx = x - arcCenterX
      const dy = y - arcCenterY
      const distFromArcCenter = Math.sqrt(dx * dx + dy * dy)

      // Signed distance from track centerline
      const distance = (distFromArcCenter - Math.abs(radius)) * Math.sign(segment.curvature)

      // Angle from arc center
      const angle = Math.atan2(dx, dy)

      // Calculate the centerline point - project from arc center at the track radius
      const centerX = arcCenterX + (dx / distFromArcCenter) * Math.abs(radius)
      const centerY = arcCenterY + (dy / distFromArcCenter) * Math.abs(radius)

      // Calculate progress along curve
      const startAngle = Math.atan2(
        segment.startX - arcCenterX,
        segment.startY - arcCenterY
      )
      let angleDiff = angle - startAngle
      if (segment.curvature > 0) {
        while (angleDiff < 0) angleDiff += 2 * Math.PI
        while (angleDiff > 2 * Math.PI) angleDiff -= 2 * Math.PI
      } else {
        while (angleDiff > 0) angleDiff -= 2 * Math.PI
        while (angleDiff < -2 * Math.PI) angleDiff += 2 * Math.PI
        angleDiff = Math.abs(angleDiff)
      }

      const arcLength = segment.length
      const totalArcAngle = arcLength / Math.abs(radius)
      const progress = Math.min(1, Math.max(0, angleDiff / totalArcAngle))

      // Track direction at this point
      const trackDirection = segment.direction + angleDiff * Math.sign(segment.curvature)

      const result = {
        distance,
        segment,
        progressAlongSegment: progress,
        trackDirection,
        centerX,
        centerY,
      }
      this._cachedTrackInfo = { x, y, result }
      return result
    }
  }

  /**
   * Update track generation based on player position
   */
  update(playerX: number, playerY: number, playerRotation: number): void {
    const info = this.getTrackInfo(playerX, playerY)

    if (info.segment) {
      this.currentSegmentIndex = info.segment.index

      // Check for wrong-way driving
      // Compare player rotation to track direction
      let angleDiff = playerRotation - info.trackDirection
      while (angleDiff > Math.PI) angleDiff -= 2 * Math.PI
      while (angleDiff < -Math.PI) angleDiff += 2 * Math.PI

      // If facing more than 100 degrees away from track direction, wrong way
      this._isWrongWay = Math.abs(angleDiff) > (100 * Math.PI / 180)

      // Store good position if going the right way and on the track
      if (!this._isWrongWay && Math.abs(info.distance) < ROAD_WIDTH / 2 - CURB_WIDTH) {
        this._lastGoodPosition = {
          x: playerX,
          y: playerY,
          rotation: info.trackDirection,
        }
        this._lastGoodSegmentIndex = info.segment.index
      }
    }

    // Generate more segments ahead if needed
    const highestSegmentNeeded = this.currentSegmentIndex + SEGMENTS_AHEAD
    while (this.nextSegmentToGenerate <= highestSegmentNeeded) {
      this.generateNextSegment()
    }

    // Cleanup old segments
    this.cleanupOldSegments()
  }

  /**
   * Track wrong-way time and return if respawn is needed
   */
  updateWrongWay(dt: number): { warn: boolean; respawn: boolean } {
    if (this._isWrongWay) {
      this._wrongWayTime += dt
      // Warn after 1 second, respawn after 3 seconds
      return {
        warn: this._wrongWayTime > 1000,
        respawn: this._wrongWayTime > 3000,
      }
    } else {
      this._wrongWayTime = 0
      return { warn: false, respawn: false }
    }
  }

  /**
   * Get respawn position (last known good position or track start)
   */
  getRespawnPosition(): { x: number; y: number; rotation: number } {
    if (this._lastGoodPosition) {
      return { ...this._lastGoodPosition }
    }
    return this.getSpawnPosition()
  }

  /**
   * Reset wrong-way timer (after respawn)
   */
  resetWrongWay(): void {
    this._wrongWayTime = 0
    this._isWrongWay = false
  }

  // TrackData interface implementation

  getSurfaceAt(x: number, y: number): SurfaceType {
    const info = this.getTrackInfo(x, y)
    const absDistance = Math.abs(info.distance)
    const halfRoad = ROAD_WIDTH / 2

    if (absDistance <= halfRoad) {
      // On curb (barrier)
      if (absDistance >= halfRoad - CURB_WIDTH) {
        return SurfaceType.BARRIER
      }
      return SurfaceType.ROAD
    }

    return SurfaceType.OFF_TRACK
  }

  getColorAt(x: number, y: number): number {
    const info = this.getTrackInfo(x, y)
    const absDistance = Math.abs(info.distance)
    const halfRoad = ROAD_WIDTH / 2

    if (absDistance <= halfRoad) {
      // Curbs
      if (absDistance >= halfRoad - CURB_WIDTH) {
        // Alternating curb pattern based on segment
        const segmentPattern = info.segment ? info.segment.index : 0
        const positionPattern = Math.floor(info.progressAlongSegment * 4)
        return (segmentPattern + positionPattern) % 2 === 0
          ? GameSettings.colors.curb
          : GameSettings.colors.curbAlt
      }

      // Center stripe (dashed)
      if (absDistance < STRIPE_WIDTH / 2) {
        const stripePattern = info.segment
          ? Math.floor((info.segment.index + info.progressAlongSegment * 2) * 3) % 2
          : 0
        if (stripePattern === 0) {
          return GameSettings.colors.roadEdge
        }
      }

      // Edge stripes
      const edgeDistance = halfRoad - CURB_WIDTH - STRIPE_WIDTH * 2
      if (absDistance >= edgeDistance && absDistance <= edgeDistance + STRIPE_WIDTH) {
        return GameSettings.colors.roadEdge
      }

      return GameSettings.colors.road
    }

    // Off-track grid pattern
    return this.getOffTrackColor(x, y)
  }

  private getOffTrackColor(x: number, y: number): number {
    const gridSize = 200
    const gridX = ((x % gridSize) + gridSize) % gridSize
    const gridY = ((y % gridSize) + gridSize) % gridSize
    const lineWidth = 3

    if (gridX < lineWidth || gridY < lineWidth) {
      return 0x2a1a4a // Grid lines
    }

    return GameSettings.colors.grass
  }

  getTrackNormal(x: number, y: number): { nx: number; ny: number } {
    const info = this.getTrackInfo(x, y)

    if (!info.segment) {
      return { nx: 0, ny: -1 }
    }

    // Calculate direction from player position to the track centerline point
    // This gives us the exact push direction regardless of curve geometry
    const dx = info.centerX - x
    const dy = info.centerY - y
    const len = Math.sqrt(dx * dx + dy * dy)

    if (len < 0.001) {
      // Already at center, use perpendicular to track direction as fallback
      const perpX = Math.cos(info.trackDirection)
      const perpY = -Math.sin(info.trackDirection)
      const sign = info.distance > 0 ? -1 : 1
      return { nx: perpX * sign, ny: perpY * sign }
    }

    // Normalize the vector pointing toward centerline
    return { nx: dx / len, ny: dy / len }
  }

  getTrackTangent(x: number, y: number): { tx: number; ty: number } {
    const info = this.getTrackInfo(x, y)

    if (!info.segment) {
      return { tx: 0, ty: 1 }
    }

    // Forward direction along track
    return {
      tx: Math.sin(info.trackDirection),
      ty: Math.cos(info.trackDirection),
    }
  }

  getSpawnPosition(): { x: number; y: number; rotation: number } {
    if (this.segments.length === 0) {
      return { x: this.width / 2, y: 1000, rotation: 0 }
    }

    const firstSegment = this.segments[0]
    return {
      x: firstSegment.startX,
      y: firstSegment.startY,
      rotation: firstSegment.direction,
    }
  }

  get isWrongWay(): boolean {
    return this._isWrongWay
  }

  get wrongWayTime(): number {
    return this._wrongWayTime
  }

  /**
   * Get nearby segments for GPU rendering
   * Returns segments closest to the given position for shader upload
   *
   * With draw distance 5000 and segment length 400, we need ~13 segments ahead
   * to cover the full view. Bias heavily toward ahead since Mode-7 looks forward.
   */
  getNearbySegments(x: number, y: number, maxSegments: number = 20): Array<{
    startX: number
    startY: number
    endX: number
    endY: number
    direction: number
    length: number
    curvature: number
    index: number
  }> {
    // Find the closest segment first
    const closest = this.findClosestSegment(x, y)
    if (!closest) return []

    // Get segments around the closest one
    const result: Array<{
      startX: number
      startY: number
      endX: number
      endY: number
      direction: number
      length: number
      curvature: number
      index: number
    }> = []

    // Find index of closest segment in array
    let closestIdx = 0
    for (let i = 0; i < this.segments.length; i++) {
      if (this.segments[i].index === closest.index) {
        closestIdx = i
        break
      }
    }

    // Bias heavily toward ahead - Mode-7 view is forward-looking
    // With draw distance 5000 and segment length 400, need ~13 segments ahead
    const segmentsBehind = 3  // A few behind for side views
    const segmentsAhead = maxSegments - segmentsBehind - 1  // Rest ahead (16 for maxSegments=20)

    const startIdx = Math.max(0, closestIdx - segmentsBehind)
    const endIdx = Math.min(this.segments.length, closestIdx + segmentsAhead + 1)

    for (let i = startIdx; i < endIdx && result.length < maxSegments; i++) {
      const seg = this.segments[i]
      result.push({
        startX: seg.startX,
        startY: seg.startY,
        endX: seg.endX,
        endY: seg.endY,
        direction: seg.direction,
        length: seg.length,
        curvature: seg.curvature,
        index: seg.index,
      })
    }

    return result
  }
}
