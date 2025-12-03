# Remix Racer - Mode-7 Racing Game

An F-Zero inspired racing game with Mode-7 style pseudo-3D rendering and combat items, built on Phaser.js for the Remix platform.

## Project Overview

- **Framework**: Phaser 3.90+ with TypeScript
- **Build Tool**: Vite 7+
- **Platform**: Remix SDK (@insidethesim/remix-dev)
- **Rendering Style**: Mode-7 pseudo-3D with WebGL retro post-processing filter
- **Reference Games**: F-Zero (handling/energy), Mario Kart (items/pickups)

## Game Design Summary

### Race Format
- 4-track championship (Cup mode)
- 12 racers per race (1 player + 11 AI)
- 3 laps per track
- Scoring based on: finishing position, distance traveled, coins collected, remaining energy

### Core Mechanics
- **Energy System**: Depletes on barrier/vehicle collisions. Zero energy = elimination (game over)
- **Items**: 2-slot inventory, used in order acquired (FIFO like Mario Kart)
- **Item Types**: Missiles, land-mines, gravity traps, vision-scramblers, EMPs
- **Surfaces**: Road, fast road, recharge zones, boost pads, dirt/rough, barriers
- **Coins**: Collectible pickups that contribute to final score

### Vehicle Physics (Configurable via GameSettings)
- Acceleration, max speed, handling, grip, weight
- Grip affects drift behavior (adjustable from tight F-Zero to loose Mario Kart)
- Vehicle collisions: knockback + minor energy damage
- Barrier collisions: reflection + significant energy damage + sparks

---

## Development Philosophy

### Test-Driven Development (TDD)

**All new features MUST follow TDD practices:**

1. **Red**: Write a failing test first that defines the expected behavior
2. **Green**: Write the minimum code to make the test pass
3. **Refactor**: Clean up the code while keeping tests green

**Testing Requirements:**
- Unit tests for all game logic (physics, collision, AI, scoring, items)
- Integration tests for scene transitions and SDK interactions
- Test files live alongside source files: `FeatureName.ts` → `FeatureName.test.ts`
- Use Vitest for testing (compatible with Vite)
- Mock Phaser objects for unit tests; use headless mode for integration tests

**What to Test:**
- Mode-7 projection math and transformations
- Vehicle physics (acceleration, steering, drifting, grip variations)
- Collision detection (tile-based surfaces + polygon barriers)
- Lap timing and race position calculations
- Item effects, durations, and inventory management
- AI navigation, item usage, and rubber banding
- Scoring calculations across race events

---

## Modular Architecture

### Directory Structure
```
src/
├── main.ts                      # Game bootstrap and Phaser config
├── config/
│   ├── GameSettings.ts          # All tunable game constants
│   └── VehiclePresets.ts        # Vehicle stat configurations
├── scenes/
│   ├── BootScene.ts             # Asset preloading
│   ├── MenuScene.ts             # Main menu / vehicle select
│   ├── RaceScene.ts             # Main gameplay
│   ├── ResultsScene.ts          # Post-race results
│   └── ChampionshipScene.ts     # Cup standings between races
├── systems/
│   ├── Mode7Renderer.ts         # Mode-7 projection and rendering
│   ├── PhysicsSystem.ts         # Vehicle physics simulation
│   ├── CollisionSystem.ts       # Tile + polygon collision detection
│   ├── InputSystem.ts           # Keyboard, touch, virtual joystick
│   ├── AISystem.ts              # Waypoint navigation, difficulty, rubber banding
│   ├── ItemSystem.ts            # Item spawning, inventory, effects
│   ├── RaceManager.ts           # Laps, checkpoints, positions, timing
│   ├── ScoringSystem.ts         # Points calculation across events
│   └── AudioSystem.ts           # Sound and music management
├── entities/
│   ├── Vehicle.ts               # Base vehicle class
│   ├── PlayerVehicle.ts         # Player-controlled vehicle
│   ├── AIVehicle.ts             # CPU-controlled opponents
│   ├── Projectile.ts            # Missiles and other moving items
│   └── Pickup.ts                # Item boxes and coins
├── items/
│   ├── Item.ts                  # Base item interface
│   ├── Missile.ts               # Homing or straight projectile
│   ├── LandMine.ts              # Dropped behind vehicle
│   ├── GravityTrap.ts           # Area slow effect
│   ├── VisionScrambler.ts       # Screen distortion for target
│   └── EMP.ts                   # Disable nearby vehicles
├── tracks/
│   ├── Track.ts                 # Track data structure
│   ├── TiledLoader.ts           # Parse Tiled JSON exports
│   ├── SurfaceMap.ts            # Tile-based surface properties
│   └── BarrierCollider.ts       # Polygon-based barrier detection
├── rendering/
│   ├── SpriteScaler.ts          # Distance-based sprite scaling
│   ├── HorizonRenderer.ts       # Sky/background rendering
│   ├── RoadRenderer.ts          # Mode-7 road surface
│   ├── RetroFilter.ts           # WebGL post-processing shader
│   └── EffectsRenderer.ts       # Sparks, dust, boost flames
├── ui/
│   ├── HUD.ts                   # Speed, energy, position, lap, items
│   ├── VirtualJoystick.ts       # Mobile steering control
│   ├── TouchButtons.ts          # Gas, brake, item buttons
│   └── Countdown.ts             # Race start countdown
├── utils/
│   ├── MathUtils.ts             # Vector math, interpolation
│   ├── PolygonUtils.ts          # Polygon collision helpers
│   └── DebugOverlay.ts          # Development debugging tools
└── types/
    └── index.ts                 # TypeScript type definitions
```

### Module Principles
- Each system should be independently testable
- Use dependency injection over global state
- Scenes orchestrate systems; systems don't know about scenes
- Keep files under 300 lines; extract when they grow larger

---

## Rendering System

### Resolution Strategy
- **Display Resolution**: 720×1080 (2:3 aspect ratio, portrait for mobile)
- **Internal Render Resolution**: 360×540 (half resolution for performance)
- **Upscaling**: Nearest-neighbor to maintain clean pixels
- **Post-Processing**: WebGL retro filter applied after upscale

### Mode-7 Implementation
Mode-7 transforms a 2D track texture to simulate a 3D ground plane receding to the horizon.

```typescript
// Per-scanline projection formula
// screenY = row being rendered (0 = horizon, increases downward)
// z = depth at this scanline = focalLength / (screenY - horizonY)
// worldX = (screenX - centerX) * z + cameraX
// worldY = z + cameraY
```

### Render Layer Order (depth values)
1. Sky/horizon background (0-10)
2. Track surface with Mode-7 transform (10-20)
3. World objects: opponents, scenery, pickups (20-80)
4. Player vehicle (80-90)
5. Visual effects: sparks, dust, speed lines (90-100)
6. HUD and UI elements (100+)

### Performance Targets
- 60 FPS on both desktop and mobile devices
- Support 12 vehicles + 50 world objects without frame drops
- GPU-accelerated Mode-7 transformation
- Performance optimizations are critical for mobile; profile regularly

---

## Track System (Tiled Integration)

### Tiled Layer Structure
```
Track.tmx
├── Visual Layer (tile layer)      # Road, scenery tiles for rendering
├── Collision Layer (tile layer)   # Surface type per tile
├── Barriers (object layer)        # Polygon objects for walls
├── Waypoints (object layer)       # AI navigation path
├── Checkpoints (object layer)     # Race progress gates
├── Spawns (object layer)          # Start positions (12 required)
├── ItemBoxes (object layer)       # Item pickup locations
└── Coins (object layer)           # Coin pickup locations
```

### Surface Types (Tile Properties)
| Surface | Tile Property Value | Behavior |
|---------|---------------------|----------|
| Road | `surface: "road"` | Standard speed and grip |
| Fast Road | `surface: "fast"` | +15% max speed |
| Recharge | `surface: "recharge"` | Restores energy while on tile |
| Boost Pad | `surface: "boost"` | Instant speed burst |
| Dirt/Rough | `surface: "dirt"` | -30% speed, reduced grip |
| Off-Track | `surface: "off"` | Severe speed penalty |

### Barrier Collision
- Barriers defined as polygon objects in Tiled
- Support for complex non-rectangular shapes
- On collision: reflect velocity, apply energy damage, spawn sparks
- Barrier segment flashes at impact point

### Track Asset Requirements
- **Tileset**: Modular road/grass/barrier tiles (recommended 32×32 or 64×64)
- **Track Size**: Suggested 64×64 to 128×128 tiles
- **Sky Image**: Static background (720×540 or larger)

---

## Vehicle Physics

### Core Properties (per vehicle)
```typescript
interface VehicleStats {
  maxSpeed: number        // Top speed on normal road
  acceleration: number    // How quickly speed increases
  handling: number        // Turn rate
  grip: number           // 0-1, affects drift (low = slidey, high = tight)
  weight: number         // Affects vehicle-vehicle collisions
  energyMax: number      // Starting/max energy
  boostFuel: number      // Boost reserve capacity
}
```

### Vehicle Presets
- **Balanced**: Average all stats
- **Speedster**: High speed, low handling
- **Grip**: High handling/grip, moderate speed
- **Acceleration**: Quick off the line, lower top speed
- **Tank**: Heavy, resistant to knockback, slow acceleration

### Physics Model
- Throttle accelerates toward maxSpeed in facing direction
- Release throttle: gradual deceleration (drag)
- Steering rotates heading; rate modified by speed and grip
- Velocity vector aligns toward heading based on grip value
- Low grip = vehicle slides/drifts through turns

### Collision Response
**Vehicle-Vehicle:**
- Both pushed apart based on relative weight
- Minor energy damage to both
- No invulnerability (knockback prevents spam)

**Vehicle-Barrier:**
- Velocity reflected away from barrier normal
- Significant energy damage
- Spark particles at impact point
- Barrier segment flash effect
- Screen shake (player only)

---

## Item System

### Inventory
- 2 slots, FIFO queue (first picked up = first used)
- Cannot pick up items when inventory full
- Single button to use current item

### Item Pickups
- Placed via Tiled object layer
- Respawn after configurable delay
- Random item selection weighted by race position (rubber banding)

### Item Types
| Item | Effect | Duration |
|------|--------|----------|
| Missile | Fires forward, tracks nearest vehicle ahead | Until impact |
| Land Mine | Drops behind vehicle, explodes on contact | Persistent until triggered |
| Gravity Trap | Creates slow zone at target location | 5 seconds |
| Vision Scrambler | Distorts target's screen | 3 seconds |
| EMP | Disables vehicles in radius (speed = 0) | 2 seconds |

### AI Item Usage
- AI collects and uses items
- Usage frequency based on aggression stat
- Target selection: nearest opponent or race leader

---

## AI System

### Waypoint Navigation
- Waypoints defined in Tiled object layer
- Each waypoint has: position, suggested speed, corridor width
- AI steers toward next waypoint, advances when close enough
- AI varies line within corridor for natural movement

### Difficulty Scaling
```typescript
interface AIConfig {
  skill: number      // 0-1: racing line precision, cornering speed
  aggression: number // 0-1: boost usage, item usage frequency
}
```

### Rubber Banding (enabled by default)
- AI behind player receives subtle speed bonus (+5-10%)
- AI far ahead may slightly reduce speed
- Intensity configurable in GameSettings
- Affects item drop rates (trailing racers get better items)

### Obstacle Avoidance
- Avoid other vehicles (steering around)
- Avoid barriers (pre-emptive steering)
- Avoid active hazards (mines, gravity traps)

---

## Race Management

### Race Phases
1. **Pre-Race**: Vehicles at start positions, 3-2-1-GO countdown
2. **Racing**: Active gameplay, positions tracked
3. **Finished**: Winner crossed finish line, others continue or time limit
4. **Results**: Display standings, scores, advance to next track

### Position Calculation
Priority order:
1. Lap number (higher = better)
2. Last checkpoint passed (later = better)
3. Distance to next checkpoint (closer = better)

### Checkpoint System
- Checkpoints are polygon triggers in Tiled
- Must be passed in sequence
- Lap only counts if all checkpoints passed
- Anti-shortcut protection

### Scoring (per race)
- **Position Points**: 1st=15, 2nd=12, 3rd=10, 4th=8... down to 12th=1
- **Coin Bonus**: +1 point per coin collected
- **Energy Bonus**: +1 point per 10% energy remaining
- **Distance Bonus**: If eliminated, partial points for distance covered

### Championship
- 4 tracks in sequence
- Cumulative score across all races
- Final standings after Track 4

---

## Input System

### Desktop Controls
| Action | Key |
|--------|-----|
| Steer Left | Arrow Left / A |
| Steer Right | Arrow Right / D |
| Brake | Arrow Down / S |
| Use Item | Space / Enter |

Note: Auto-accelerate enabled (no gas button needed)

### Mobile Controls
- **Virtual Joystick**: Left side of screen, analog steering
- **Gas Button**: Right side, hold to accelerate (auto-brake on release)
- **Item Button**: Above gas button, tap to use item

### Touch Zones Layout
```
┌─────────────────────────────┐
│                             │
│  [Joystick]       [Item]    │
│    Zone           Button    │
│                             │
│                   [Gas]     │
│                   Button    │
└─────────────────────────────┘
```

---

## Effects System

### Particle Effects
- **Barrier Sparks**: Burst at collision point
- **Dust/Smoke**: Trail on rough surfaces
- **Boost Flames**: Exhaust when boosting
- **Explosion**: When mine/missile hits

### Screen Effects
- **Speed Lines**: Radial lines intensify with speed
- **Screen Shake**: On barrier impacts (player only)
- **Flash**: Damage taken, boost activated, lap complete
- **Vision Scrambler**: Static/distortion overlay

### World Effects
- **Barrier Glow**: Hit segment illuminates briefly
- **Item Spawn**: Subtle glow/rotation on pickups

---

## SDK Integration

```typescript
import { initRemix } from "@insidethesim/remix-dev"

game.events.once("ready", () => {
  initRemix(game, { multiplayer: false })
})
```

**Events to Handle:**
- `play_again`: Reset to Track 1, new championship
- `toggle_mute`: Mute/unmute all audio

**Game Over (elimination or championship complete):**
```typescript
window.FarcadeSDK.singlePlayer.actions.gameOver({
  score: totalChampionshipScore
})
```

---

## Canvas Configuration

```typescript
const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.WEBGL,
  width: 720,
  height: 1080,
  scale: { mode: Phaser.Scale.FIT },
  render: {
    pixelArt: false,
    antialias: false  // For crisp upscaling
  },
  fps: { target: 60 }
}
```

---

## Code Style

### TypeScript
- Enable `strict` mode
- Define interfaces for all data structures
- Use enums for fixed sets: `SurfaceType`, `ItemType`, `RacePhase`
- Avoid `any`; use `unknown` with type guards

### Naming Conventions
- Classes: `PascalCase` (e.g., `PlayerVehicle`, `Mode7Renderer`)
- Methods: `camelCase` (e.g., `updatePosition`, `fireItem`)
- Constants: `SCREAMING_SNAKE_CASE` (e.g., `MAX_SPEED`, `RESPAWN_DELAY`)
- Private members: underscore prefix (e.g., `_velocity`, `_itemSlots`)

### File Organization
- One class per file
- Types exported from `types/index.ts`
- Imports: external → internal → relative

---

## Development Commands

```bash
pnpm dev      # Start development server
pnpm build    # Production build
pnpm preview  # Preview production build
pnpm deploy   # Deploy to Remix platform
pnpm test     # Run Vitest tests
```

---

## Common Patterns

### Fixed Timestep Physics
```typescript
private accumulator = 0
private readonly FIXED_TIMESTEP = 1000 / 60

update(time: number, delta: number): void {
  this.accumulator += delta
  while (this.accumulator >= this.FIXED_TIMESTEP) {
    this.physicsStep(this.FIXED_TIMESTEP)
    this.accumulator -= this.FIXED_TIMESTEP
  }
}
```

### Object Pooling (for projectiles, particles)
```typescript
class ProjectilePool {
  private pool: Projectile[] = []

  spawn(x: number, y: number, type: ItemType): Projectile {
    const projectile = this.pool.find(p => !p.active) || this.createNew()
    projectile.activate(x, y, type)
    return projectile
  }

  release(projectile: Projectile): void {
    projectile.deactivate()
  }
}
```

### Event Emitter for Race Events
```typescript
// RaceManager emits events that other systems subscribe to
raceManager.on('lapComplete', (vehicle, lapTime) => {
  audioSystem.playLapSound()
  if (vehicle.isPlayer) hud.showLapTime(lapTime)
})
```

---

## Debugging

- **DebugOverlay**: Toggle with backtick (`) key
  - FPS counter
  - Vehicle position/velocity
  - Current surface type
  - AI waypoint visualization
  - Collision shape outlines
- Log SDK events during development
- The user cannot test in browser; they will test for you

---

## Notes for AI Assistants

- The user cannot play games in the browser - they will test for you
- Always write tests before implementing new features (TDD)
- Keep Mode-7 renderer as a separate, testable system
- Update this CLAUDE.md when architecture changes
- Prioritize mobile performance (60 FPS target is mandatory)
- When implementing items, ensure each has clear counterplay
- Rubber banding should feel fair, not punishing skilled play
- Test AI behavior at multiple skill levels
