/**
 * Mode 7 GPU Shader
 *
 * Performs Mode-7 perspective projection entirely on the GPU.
 * Uses Phaser's custom pipeline to render a full-screen quad with the Mode-7 effect.
 *
 * Key differences from CPU version that must be matched:
 * - Curb pattern: (segmentIndex + floor(progress * 4)) % 2
 * - Center stripe: floor(segmentIndex * 3 + progress * 6) % 2
 * - Need enough segments to cover full draw distance (~13 ahead)
 */

import GameSettings from '../config/GameSettings'

// Maximum segments we send to shader (must cover draw distance)
// With segment length 400 and draw distance 5000, need ~13 ahead
const MAX_SEGMENTS = 20

// Fragment shader for Mode-7 ground plane rendering
const MODE7_FRAG = `
precision highp float;

// Camera uniforms
uniform vec2 uCameraPos;
uniform float uCameraRot;
uniform float uCameraHeight;
uniform float uFocalLength;
uniform float uHorizonY;
uniform vec2 uResolution;
uniform float uDrawDistance;

// Track segment uniforms - need enough to cover draw distance
// Each segment: startX, startY, endX, endY (in uSegmentStart)
//               direction, length, curvature, index (in uSegmentData)
uniform vec4 uSegmentStart[${MAX_SEGMENTS}];
uniform vec4 uSegmentData[${MAX_SEGMENTS}];
uniform int uSegmentCount;

// Track parameters
uniform float uRoadWidth;
uniform float uCurbWidth;
uniform float uStripeWidth;

// Colors
uniform vec3 uColorRoad;
uniform vec3 uColorRoadEdge;
uniform vec3 uColorCurb;
uniform vec3 uColorCurbAlt;
uniform vec3 uColorGrass;
uniform vec3 uColorHorizon;

varying vec2 outTexCoord;

const float PI = 3.14159265359;
const float EPSILON = 0.0001;

/**
 * Calculate distance from point to a straight segment
 * Returns: x = signed distance, y = progress (0-1), z = 1 if valid, 0 if outside segment
 */
vec3 pointToStraightSegment(vec2 p, vec2 start, float direction, float segLength) {
  vec2 forward = vec2(sin(direction), cos(direction));
  vec2 toPoint = p - start;

  // Progress along segment (unclamped first to check validity)
  float proj = dot(toPoint, forward);

  // Normalize to progress [0-1]
  float progress = proj / segLength;

  // Check if point projects onto this segment (with generous tolerance)
  // Valid range: -0.1 to 1.1 (10% tolerance on each end)
  float isValid = (progress >= -0.1 && progress <= 1.1) ? 1.0 : 0.0;

  float clampedProj = clamp(proj, 0.0, segLength);
  vec2 closest = start + forward * clampedProj;

  // Signed distance (perpendicular, positive = right)
  vec2 perp = vec2(cos(direction), -sin(direction));
  float signedDist = dot(p - closest, perp);

  return vec3(signedDist, clamp(progress, 0.0, 1.0), isValid);
}

/**
 * Calculate distance from point to a curved segment
 * Returns: x = signed distance, y = progress (0-1), z = 1 if valid, 0 if outside segment
 */
vec3 pointToCurvedSegment(vec2 p, vec2 start, float direction, float segLength, float curvature) {
  // For very small curvature, treat as straight
  if (abs(curvature) < EPSILON) {
    return pointToStraightSegment(p, start, direction, segLength);
  }

  float radius = 1.0 / curvature;
  float absRadius = abs(radius);

  // Find arc center - perpendicular to track direction
  float perpDir = direction + (curvature > 0.0 ? PI / 2.0 : -PI / 2.0);
  vec2 center = start + vec2(sin(perpDir), cos(perpDir)) * absRadius;

  // Distance from arc center to point
  vec2 toPoint = p - center;
  float distFromCenter = length(toPoint);

  // Avoid division by zero
  if (distFromCenter < EPSILON) {
    return vec3(absRadius * sign(curvature), 0.5, 1.0);
  }

  // Signed distance from track centerline
  float signedDist = (distFromCenter - absRadius) * sign(curvature);

  // Calculate angles
  float pointAngle = atan(toPoint.x, toPoint.y);
  float startAngle = atan(start.x - center.x, start.y - center.y);

  // Total arc angle for this segment
  float totalArcAngle = segLength / absRadius;

  // Calculate angle difference and normalize to [-PI, PI] first
  float angleDiff = pointAngle - startAngle;
  // Normalize to [-PI, PI]
  angleDiff = mod(angleDiff + PI, 2.0 * PI) - PI;

  // For right turn (curvature > 0), positive angle = forward progress
  // For left turn (curvature < 0), negative angle = forward progress
  if (curvature < 0.0) {
    angleDiff = -angleDiff;
  }

  // If angleDiff is negative but close to 2*PI (wrapped around), fix it
  if (angleDiff < -PI * 0.5) {
    angleDiff += 2.0 * PI;
  }
  // If angleDiff is way too large, it wrapped the wrong way
  if (angleDiff > totalArcAngle + PI) {
    angleDiff -= 2.0 * PI;
  }

  float progress = angleDiff / totalArcAngle;

  // Check if point is within segment's arc range
  // Valid if progress is roughly in [0, 1]
  float isValid = (progress >= -0.1 && progress <= 1.1) ? 1.0 : 0.0;
  progress = clamp(progress, 0.0, 1.0);

  return vec3(signedDist, progress, isValid);
}

/**
 * Find closest segment and return track info
 * Returns: x = signed distance from center, y = segment index, z = progress within segment
 *
 * Algorithm:
 * 1. Search ALL segments for valid projections (where point falls within segment bounds)
 * 2. Among valid projections, pick the one with smallest perpendicular distance
 * 3. If no valid projection found, pick segment with smallest perpendicular distance overall
 *
 * Note: WebGL 1.0 doesn't allow variable array indexing, so we do everything in one pass
 */
vec3 getTrackInfo(vec2 worldPos) {
  // Track best valid projection (point falls within segment bounds)
  float minValidDist = 100000.0;
  vec3 validInfo = vec3(100000.0, 0.0, 0.0);
  float validSegIndex = 0.0;
  bool foundValid = false;

  // Track best overall (fallback if no valid projection)
  float minOverallDist = 100000.0;
  vec3 overallInfo = vec3(100000.0, 0.0, 0.0);
  float overallSegIndex = 0.0;

  for (int i = 0; i < ${MAX_SEGMENTS}; i++) {
    if (i >= uSegmentCount) break;

    vec2 start = uSegmentStart[i].xy;
    float direction = uSegmentData[i].x;
    float segLength = uSegmentData[i].y;
    float curvature = uSegmentData[i].z;
    float segIndex = uSegmentData[i].w;

    // Project point onto this segment
    vec3 info = pointToCurvedSegment(worldPos, start, direction, segLength, curvature);
    float absDist = abs(info.x);

    // Track best valid projection (isValid > 0.5 means point projects within segment)
    if (info.z > 0.5) {
      if (absDist < minValidDist) {
        minValidDist = absDist;
        validInfo = info;
        validSegIndex = segIndex;
        foundValid = true;
      }
    }

    // Track overall closest perpendicular distance as fallback
    if (absDist < minOverallDist) {
      minOverallDist = absDist;
      overallInfo = info;
      overallSegIndex = segIndex;
    }
  }

  // Prefer valid projection if found, otherwise use overall closest
  if (foundValid) {
    return vec3(validInfo.x, validSegIndex, validInfo.y);
  }
  return vec3(overallInfo.x, overallSegIndex, overallInfo.y);
}

/**
 * Get track color based on distance from centerline and world position
 *
 * For robustness, we use world-position-based patterns instead of segment indices
 * This ensures smooth, consistent patterns even at segment boundaries
 */
vec3 getTrackColor(float signedDist, float segmentIndex, float segmentProgress, vec2 worldPos) {
  float absDist = abs(signedDist);
  float halfRoad = uRoadWidth / 2.0;

  // Off track - grass with subtle grid
  if (absDist > halfRoad) {
    // Grid pattern for off-track
    float gridSize = 200.0;
    float lineWidth = 3.0;
    float gridX = mod(worldPos.x, gridSize);
    float gridY = mod(worldPos.y, gridSize);
    if (gridX < lineWidth || gridY < lineWidth) {
      return vec3(0.165, 0.102, 0.290); // Grid lines #2a1a4a
    }
    return uColorGrass;
  }

  // Curb (barrier) - alternating pattern based on world Y (track goes roughly +Y)
  if (absDist >= halfRoad - uCurbWidth) {
    // Use world Y position for pattern that follows track direction
    float patternSize = 100.0; // Length of each curb stripe
    float pattern = mod(floor(worldPos.y / patternSize), 2.0);
    return pattern < 1.0 ? uColorCurb : uColorCurbAlt;
  }

  // Center stripe (dashed) - world-Y based pattern
  if (absDist < uStripeWidth / 2.0) {
    // Dashed pattern along track (roughly Y direction)
    float dashLength = 66.67; // ~400/6 to match CPU stripe frequency
    float stripePattern = mod(floor(worldPos.y / dashLength), 2.0);
    if (stripePattern < 1.0) {
      return uColorRoadEdge;
    }
  }

  // Edge stripes (solid)
  float edgeDistance = halfRoad - uCurbWidth - uStripeWidth * 2.0;
  if (absDist >= edgeDistance && absDist <= edgeDistance + uStripeWidth) {
    return uColorRoadEdge;
  }

  // Main road surface
  return uColorRoad;
}

void main() {
  vec2 uv = outTexCoord;
  float screenY = uv.y;

  // Above horizon - discard to show sky behind
  if (screenY < uHorizonY) {
    discard;
  }

  // Calculate depth (z) at this scanline
  float pixelsFromHorizon = (screenY - uHorizonY) * uResolution.y;
  if (pixelsFromHorizon < 1.0) {
    gl_FragColor = vec4(uColorHorizon, 1.0);
    return;
  }

  float z = (uFocalLength * uCameraHeight) / pixelsFromHorizon;

  // Beyond draw distance - horizon color
  if (z > uDrawDistance) {
    gl_FragColor = vec4(uColorHorizon, 1.0);
    return;
  }

  // Calculate world position from screen position
  float screenX = (uv.x - 0.5) * uResolution.x;
  float localX = (screenX * z) / uFocalLength;
  float localY = z;

  // Apply camera rotation to transform to world space
  float cosR = cos(uCameraRot);
  float sinR = sin(uCameraRot);

  float worldX = uCameraPos.x + localX * cosR + localY * sinR;
  float worldY = uCameraPos.y - localX * sinR + localY * cosR;

  // Get track info: distance, segment index, progress
  vec2 worldPos = vec2(worldX, worldY);
  vec3 trackInfo = getTrackInfo(worldPos);

  // Get color based on track position
  vec3 color = getTrackColor(trackInfo.x, trackInfo.y, trackInfo.z, worldPos);

  // Distance fog (blend toward horizon at far distance)
  float fogFactor = z / uDrawDistance;
  fogFactor = fogFactor * fogFactor * 0.4; // Quadratic falloff, subtle
  color = mix(color, uColorHorizon, fogFactor);

  gl_FragColor = vec4(color, 1.0);
}
`

// Vertex shader
const MODE7_VERT = `
precision mediump float;

uniform mat4 uProjectionMatrix;

attribute vec2 inPosition;
attribute vec2 inTexCoord;

varying vec2 outTexCoord;

void main() {
  outTexCoord = inTexCoord;
  gl_Position = uProjectionMatrix * vec4(inPosition, 0.0, 1.0);
}
`

/**
 * Mode7 Graphics Pipeline
 */
export class Mode7Pipeline extends Phaser.Renderer.WebGL.Pipelines.SinglePipeline {
  private segmentStarts: Float32Array
  private segmentData: Float32Array
  private segmentCount: number = 0

  private cameraX: number = 0
  private cameraY: number = 0
  private cameraRot: number = 0
  private cameraHeight: number = 100

  constructor(game: Phaser.Game) {
    super({
      game,
      name: 'Mode7Pipeline',
      fragShader: MODE7_FRAG,
      vertShader: MODE7_VERT,
    })

    // Allocate arrays for segment data
    this.segmentStarts = new Float32Array(MAX_SEGMENTS * 4)
    this.segmentData = new Float32Array(MAX_SEGMENTS * 4)
  }

  onBind(): void {
    super.onBind()

    // Camera
    this.set2f('uCameraPos', this.cameraX, this.cameraY)
    this.set1f('uCameraRot', this.cameraRot)
    this.set1f('uCameraHeight', this.cameraHeight)

    // Projection
    this.set2f('uResolution', GameSettings.canvas.width, GameSettings.canvas.height)
    this.set1f('uFocalLength', GameSettings.mode7.focalLength)
    this.set1f('uHorizonY', GameSettings.mode7.horizonY / GameSettings.render.height)
    this.set1f('uDrawDistance', GameSettings.mode7.drawDistance)

    // Track parameters
    this.set1f('uRoadWidth', 500)
    this.set1f('uCurbWidth', 40)
    this.set1f('uStripeWidth', 15)

    // Colors
    this.setColorUniform('uColorRoad', GameSettings.colors.road)
    this.setColorUniform('uColorRoadEdge', GameSettings.colors.roadEdge)
    this.setColorUniform('uColorCurb', GameSettings.colors.curb)
    this.setColorUniform('uColorCurbAlt', GameSettings.colors.curbAlt)
    this.setColorUniform('uColorGrass', GameSettings.colors.grass)
    this.setColorUniform('uColorHorizon', GameSettings.colors.horizon)

    // Segments
    this.set1i('uSegmentCount', this.segmentCount)

    for (let i = 0; i < MAX_SEGMENTS; i++) {
      const si = i * 4
      this.set4f(
        `uSegmentStart[${i}]`,
        this.segmentStarts[si + 0],
        this.segmentStarts[si + 1],
        this.segmentStarts[si + 2],
        this.segmentStarts[si + 3]
      )
      this.set4f(
        `uSegmentData[${i}]`,
        this.segmentData[si + 0],
        this.segmentData[si + 1],
        this.segmentData[si + 2],
        this.segmentData[si + 3]
      )
    }
  }

  setCamera(x: number, y: number, rotation: number, height: number): void {
    this.cameraX = x
    this.cameraY = y
    this.cameraRot = rotation
    this.cameraHeight = height
  }

  setSegments(segments: Array<{
    startX: number
    startY: number
    endX: number
    endY: number
    direction: number
    length: number
    curvature: number
    index: number
  }>): void {
    this.segmentCount = Math.min(segments.length, MAX_SEGMENTS)

    for (let i = 0; i < this.segmentCount; i++) {
      const seg = segments[i]
      const si = i * 4

      this.segmentStarts[si + 0] = seg.startX
      this.segmentStarts[si + 1] = seg.startY
      this.segmentStarts[si + 2] = seg.endX
      this.segmentStarts[si + 3] = seg.endY

      this.segmentData[si + 0] = seg.direction
      this.segmentData[si + 1] = seg.length
      this.segmentData[si + 2] = seg.curvature
      this.segmentData[si + 3] = seg.index
    }
  }

  private setColorUniform(name: string, hex: number): void {
    const r = ((hex >> 16) & 0xff) / 255
    const g = ((hex >> 8) & 0xff) / 255
    const b = (hex & 0xff) / 255
    this.set3f(name, r, g, b)
  }
}

export function registerMode7Pipeline(game: Phaser.Game): Mode7Pipeline | null {
  if (game.renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) {
    const pipeline = new Mode7Pipeline(game)
    game.renderer.pipelines.add('Mode7Pipeline', pipeline)
    console.log('[Mode7] GPU pipeline registered')
    return pipeline
  }
  console.warn('[Mode7] GPU pipeline requires WebGL renderer')
  return null
}

export { MAX_SEGMENTS }
