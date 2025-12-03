# Mode-7 Racing Game - Implementation Plan

## Goal: Minimal Proof of Concept

Create a working Mode-7 renderer with geometric shapes on a procedurally generated track. No textures, no AI, no items - just the core rendering and vehicle movement to prove the concept works.

---

## Phase 1: Core Mode-7 Rendering (MVP)

### 1.1 Mode7Renderer System

The heart of Mode-7 is a per-scanline projection that transforms a 2D ground plane into a pseudo-3D view.

**Mathematical Foundation:**
```
For each horizontal scanline (screenY) from horizon to bottom:
  1. Calculate depth: z = focalLength / (screenY - horizonY)
  2. For each pixel (screenX) on that line:
     - Calculate world coordinates:
       worldX = (screenX - centerX) * z + cameraX
       worldY = z + cameraY
  3. Apply camera rotation to world coordinates
  4. Sample/draw from track data at transformed coordinates
```

**Implementation Approach:**
- Use WebGL shader for GPU-accelerated scanline rendering
- Render to internal resolution (360×540), then upscale to display (720×1080)
- Draw geometric shapes (colored rectangles) to represent track boundaries

**Files to Create:**
- `src/rendering/Mode7Renderer.ts` - Core projection math and WebGL shader
- `src/rendering/Mode7Pipeline.ts` - Phaser custom pipeline wrapper

### 1.2 Procedural Track Generation

For the proof of concept, generate a simple oval/rectangular track with colored bands.

**Track Representation:**
```typescript
interface TrackData {
  width: number        // World units
  height: number       // World units
  getSurfaceAt(x: number, y: number): SurfaceType
}
```

**Surface Types (geometric colors):**
- Road: Gray (#444444)
- Road edges: White stripes
- Off-track: Green (grass)
- Track boundary: Red/white curbs

**Files to Create:**
- `src/tracks/ProceduralTrack.ts` - Generates a simple test track
- `src/types/index.ts` - Type definitions

### 1.3 Camera System

Track camera position and rotation, following the player vehicle.

**Camera Properties:**
```typescript
interface Camera {
  x: number           // World position X
  y: number           // World position Y
  rotation: number    // Heading in radians
  height: number      // Height above ground (affects perspective)
  fov: number         // Field of view
}
```

**Files to Create:**
- `src/systems/CameraSystem.ts` - Camera following and interpolation

---

## Phase 2: Basic Vehicle Physics

### 2.1 Vehicle Movement

Implement simple arcade-style vehicle physics:
- Forward movement in facing direction
- Rotation (steering)
- Velocity with friction/drag
- No collision yet - just movement

**Vehicle State:**
```typescript
interface Vehicle {
  x: number
  y: number
  rotation: number    // Facing direction
  velocity: number    // Current speed
  maxSpeed: number
  acceleration: number
  handling: number    // Turn rate
}
```

**Files to Create:**
- `src/entities/Vehicle.ts` - Base vehicle class
- `src/systems/PhysicsSystem.ts` - Movement updates

### 2.2 Input System

Desktop keyboard controls only for MVP:
- Left/Right arrows: Steer
- Auto-accelerate (always moving forward)
- Down arrow: Brake

**Files to Create:**
- `src/systems/InputSystem.ts` - Keyboard input handling

---

## Phase 3: Visual Integration

### 3.1 Player Vehicle Sprite

Render the player vehicle as a simple colored rectangle or triangle, positioned at the bottom-center of the screen (fixed screen position, world rotates around it).

### 3.2 World Objects (Billboards)

Add simple geometric shapes as roadside objects to demonstrate depth scaling:
- Colored rectangles at track edges
- Scale based on distance from camera
- Depth sorting

**Files to Create:**
- `src/rendering/SpriteScaler.ts` - Distance-based sprite scaling

### 3.3 Sky/Horizon

Simple solid color or gradient for the sky portion above the horizon line.

**Files to Create:**
- `src/rendering/HorizonRenderer.ts` - Background rendering

### 3.4 CRT Post-Processing Effect

Apply retro CRT effects as a post-processing pass. Must align with our internal resolution (360×540) so scanlines appear at the correct pixel boundaries.

**CRT Effect Components:**
1. **Scanlines** - Horizontal darkened lines every other row at internal resolution
2. **RGB phosphor pattern** - Subtle RGB subpixel simulation
3. **Vignette** - Darkened edges like a curved CRT screen
4. **Bloom/glow** - Slight color bleeding on bright areas
5. **Chromatic aberration** - Subtle RGB channel separation at edges (optional)
6. **Screen curvature** - Barrel distortion simulating curved glass (optional)

**Implementation Approach:**
- WebGL fragment shader applied as final post-processing pass
- Operates on the upscaled image (720×1080)
- Scanline calculation based on internal resolution: `scanline = floor(screenY / 2) % 2`
- Configurable intensity for each effect

**Shader Uniforms:**
```glsl
uniform float scanlineIntensity;    // 0.0-1.0, how dark the scanlines are
uniform float scanlineCount;        // Should match internal height (540)
uniform float vignetteIntensity;    // Edge darkening strength
uniform float bloomIntensity;       // Glow amount
uniform float curvature;            // Barrel distortion amount
uniform vec2 resolution;            // Display resolution (720, 1080)
```

**Files to Create:**
- `src/rendering/CRTFilter.ts` - WebGL post-processing shader/pipeline

---

## Phase 4: Scene Integration

### 4.1 RaceScene

Main gameplay scene that orchestrates all systems:
1. Create Mode7Renderer
2. Generate procedural track
3. Spawn player vehicle
4. Handle input → physics → camera → render loop

**Files to Create/Modify:**
- `src/scenes/RaceScene.ts` - Main gameplay scene
- Modify `src/main.ts` to use RaceScene

### 4.2 Game Loop

Fixed timestep physics with variable rendering:
```typescript
update(time, delta) {
  this.accumulator += delta
  while (this.accumulator >= FIXED_TIMESTEP) {
    this.physicsStep(FIXED_TIMESTEP)
    this.accumulator -= FIXED_TIMESTEP
  }
  this.render()
}
```

---

## Implementation Order

1. **Types & Config** - Set up type definitions and settings
2. **Mode7Renderer** - Get the ground plane rendering with test pattern
3. **ProceduralTrack** - Generate simple track data
4. **Vehicle + Physics** - Basic movement
5. **InputSystem** - Keyboard controls
6. **CameraSystem** - Camera follows vehicle
7. **RaceScene** - Wire everything together
8. **Billboards** - Add roadside markers for depth perception
9. **Polish** - Horizon, colors, feel

---

## Technical Decisions

### Shader vs CPU Rendering

**Decision: Start with CPU rendering, optimize to shader later**

Reasoning:
- CPU rendering is easier to debug and iterate on
- Can draw to a RenderTexture or canvas
- Optimize to WebGL shader once the math is proven correct

### Coordinate System

- World space: Y increases "forward" (north), X increases "right" (east)
- Camera at (x, y) looking in direction of `rotation` (0 = north, π/2 = east)
- Screen space: Standard Phaser (0,0 top-left)

### Resolution

- Internal render: 360×540 (half resolution)
- Display: 720×1080 (2:3 portrait)
- Nearest-neighbor upscaling for crisp pixels

---

## Files to Create (Summary)

```
src/
├── types/
│   └── index.ts                 # Type definitions
├── config/
│   └── GameSettings.ts          # (modify) Add Mode7 + CRT settings
├── rendering/
│   ├── Mode7Renderer.ts         # Core projection
│   ├── HorizonRenderer.ts       # Sky background
│   ├── SpriteScaler.ts          # Billboard scaling
│   └── CRTFilter.ts             # CRT post-processing shader
├── systems/
│   ├── InputSystem.ts           # Keyboard controls
│   ├── PhysicsSystem.ts         # Vehicle physics
│   └── CameraSystem.ts          # Camera following
├── entities/
│   └── Vehicle.ts               # Vehicle class
├── tracks/
│   └── ProceduralTrack.ts       # Test track generator
└── scenes/
    └── RaceScene.ts             # Main gameplay scene
```

---

## Success Criteria

The proof of concept is complete when:
1. ✅ A ground plane renders with Mode-7 perspective warping
2. ✅ A vehicle (colored shape) can be controlled with keyboard
3. ✅ The camera follows the vehicle and rotates with it
4. ✅ Track boundaries are visible (different colored areas)
5. ✅ Roadside markers show correct depth scaling
6. ✅ CRT effect with scanlines aligned to internal resolution
7. ✅ Runs at 60 FPS on desktop

---

## Questions to Resolve During Implementation

1. Should the Mode-7 render to a separate canvas/texture or directly to the game canvas?
2. What's the optimal horizon line position (affects visible track distance)?
3. How to handle the "near clipping" where scanlines get extremely stretched?

These will be answered through experimentation during implementation.
