# Mode 7 Racing Plugin
## Technical Specification Document

**Version:** 1.1
**Date:** December 2025
**Status:** Active Development
**Platform:** PhaserJS

---

## Executive Summary

This document outlines the systems and requirements for a Mode 7-style racing game plugin built on PhaserJS. The plugin will enable developers to create racing games reminiscent of classic SNES titles like F-Zero and Super Mario Kart, featuring the signature perspective-warped ground plane, world-space objects, and arcade-style vehicle physics.

The plugin is being developed initially as an integrated component of a standalone game ("Remix Racer"), with architecture decisions made to facilitate future extraction into a reusable, independently distributed package.

---

## Game Configuration (Remix Racer)

The following decisions have been finalized for the initial game implementation:

### Race Format
- **Championship Mode**: 4-track cup series
- **Racers**: 12 vehicles per race (1 player + 11 AI)
- **Laps**: 3 laps per track
- **Tracks**: 4 unique tracks at launch

### Scoring System
- **Position Points**: 1st=15, 2nd=12, 3rd=10, 4th=8, 5th=6, 6th=5, 7th=4, 8th=3, 9th=2, 10th-12th=1
- **Coin Bonus**: +1 point per coin collected during race
- **Energy Bonus**: +1 point per 10% energy remaining at finish
- **Distance Bonus**: Partial points for distance covered if eliminated

### Energy System
- Energy depletes on barrier and vehicle collisions
- Zero energy = instant elimination and game over
- Recharge zones restore energy while driving over them

### Item System
- 2-slot inventory (FIFO queue - first in, first out)
- Items used in order acquired
- Cannot pick up items when inventory is full
- Item types: Missiles, Land Mines, Gravity Traps, Vision Scramblers, EMPs
- AI opponents collect and use items

---

## 1. Rendering System

### 1.1 Overview

The rendering system is responsible for creating the signature Mode 7 visual effect: a flat track image transformed to simulate a 3D perspective as viewed from behind and above the player's vehicle.

### 1.2 Resolution Configuration

**Display Resolution**: 720×1080 pixels (2:3 aspect ratio, portrait orientation for mobile)

**Internal Render Resolution**: 360×540 pixels (half resolution for performance)

**Upscaling**: Nearest-neighbor filtering from internal to display resolution

**Post-Processing**: WebGL retro filter applied after upscaling for visual style

The system renders at half resolution internally, then upscales to the display resolution. This provides a clean, modern aesthetic while maintaining performance on mobile devices.

### 1.3 Render Layer Order

The visual elements must render in the following order from back to front (with depth values):

1. Sky/horizon background (depth 0-10)
2. Track surface with Mode 7 transformation (depth 10-20)
3. World objects: opponents, scenery, pickups (depth 20-80)
4. Player vehicle (depth 80-90)
5. Visual effects: sparks, dust, speed lines (depth 90-100)
6. Heads-up display (depth 100+)

### 1.4 Camera Behavior

The camera follows the player vehicle and must track the following properties:

- World position (X and Y coordinates on the track)
- Rotation/heading (the direction the vehicle is facing)
- Height above the track (affects perspective intensity)
- Field of view (affects how much track is visible laterally)

Note: Camera pitch for hill effects is not supported in this implementation.

### 1.5 Performance Targets

- 60 frames per second on both desktop and mobile devices
- Support 12 vehicles + 50 world objects without frame drops
- Mode 7 transformation must be GPU-accelerated
- Performance profiling is critical; optimize aggressively for mobile

---

## 2. Track System

### 2.1 Overview

The track system manages all data related to the racing circuit, including visual appearance, surface properties, object placement, and race configuration. Tracks are created using the Tiled map editor.

### 2.2 Tiled Map Structure

Each track is defined as a Tiled map (.tmx/.json) with the following layers:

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

### 2.3 Surface Types

Surface types are defined via tile properties in the Collision Layer:

| Surface Type | Tile Property | Behavior |
|--------------|---------------|----------|
| Road | `surface: "road"` | Standard driving surface with full speed and grip |
| Fast Road | `surface: "fast"` | +15% maximum speed |
| Recharge Zone | `surface: "recharge"` | Restores vehicle energy while driving over it |
| Boost Pad | `surface: "boost"` | Instant speed burst exceeding normal max speed |
| Dirt/Rough | `surface: "dirt"` | -30% maximum speed, reduced grip |
| Off-Track | `surface: "off"` | Severe speed penalty |

Track creators can define custom surface types with configurable properties.

### 2.4 Barrier System

Barriers are defined as polygon objects in Tiled, supporting complex non-rectangular shapes.

Barrier collision handling:
- Barriers must provide visual feedback when struck (the barrier segment flashes/illuminates at the impact location)
- The impact location must be identifiable in world space to enable the visual effect
- Velocity is reflected away from the barrier normal
- Significant energy damage is applied
- Spark particles spawn at collision point
- Screen shake (player vehicle only)

### 2.5 Track Asset Requirements

**Tileset**: Modular road/grass/barrier tiles
- Recommended tile size: 32×32 or 64×64 pixels
- Must include: road variants, grass/dirt, barriers, decorative elements

**Track Dimensions**: 64×64 to 128×128 tiles recommended

**Sky/Background**: Static background image (720×540 pixels or larger)

---

## 3. Vehicle Physics System

### 3.1 Overview

The vehicle physics system simulates the movement and handling of all vehicles in the game. This system is critical to the "game feel" and must be carefully tuned to provide responsive, satisfying controls.

### 3.2 Vehicle Properties

Each vehicle has the following core attributes:

**Position and Orientation**
- World X and Y coordinates
- Rotation angle (heading)
- Current velocity as a directional vector

**Performance Characteristics**
- Maximum speed
- Acceleration rate
- Handling/turn rate
- Grip (affects drift behavior and surface interactions, configurable from tight F-Zero style to loose Mario Kart style)
- Weight (affects collisions with other vehicles)

**Game State**
- Current energy level
- Boost fuel reserve
- Race position
- Current lap number
- Last checkpoint passed
- Item inventory (2 slots)

### 3.3 Movement Model

Vehicle movement follows these principles:

**Desktop**: Auto-accelerate is enabled. The vehicle automatically accelerates when not braking. Brake is an explicit input.

**Mobile**: Gas button must be held to accelerate. Releasing gas applies auto-brake.

Steering rotates the vehicle's heading. The rate of rotation is determined by the vehicle's handling stat and may be modified by current speed and surface grip.

The vehicle's velocity vector gradually aligns with its heading, with the rate of alignment determined by grip. Low grip allows the vehicle to slide or drift while turning. The grip value is configurable in GameSettings to allow tuning between tight (F-Zero) and loose (Mario Kart) handling.

### 3.4 Surface Interactions

Vehicle behavior is modified based on the surface type currently beneath it:

- Fast surfaces increase maximum speed by 15%
- Low grip surfaces reduce turning effectiveness and allow more sliding
- Rough surfaces reduce maximum speed by 30% and reduce grip
- Recharge zones restore energy at a steady rate while the vehicle is on them
- Boost pads apply an immediate speed increase that may exceed normal maximum speed

### 3.5 Collision Response

**Vehicle-Barrier Collision:**
1. Significant energy is deducted from the vehicle
2. The vehicle's velocity is reflected away from the barrier
3. Spark effects are spawned at the collision point
4. The barrier segment flashes to indicate the hit
5. A brief screen shake is applied (for player vehicle only)

**Vehicle-Vehicle Collision:**
1. Both vehicles are pushed apart based on relative weight
2. Minor energy loss is applied to both vehicles
3. Appropriate audio and visual feedback is triggered
4. No invulnerability period (knockback prevents collision spam)

### 3.6 Vehicle Presets

The following predefined vehicle configurations are available:

- **Balanced:** Average performance in all areas
- **Speedster:** High top speed, lower acceleration and handling
- **Grip:** Excellent handling and surface adhesion, moderate speed
- **Acceleration:** Quick to reach top speed, lower maximum speed
- **Tank:** Resistant to knockback from collisions, slower acceleration

Developers can create custom vehicle configurations by specifying individual property values.

---

## 4. World Object System

### 4.1 Overview

The world object system manages entities that exist within the track's world space but are rendered as 2D sprites transformed to screen space. This includes opponent vehicles, obstacles, pickups, and trackside scenery.

### 4.2 Object Categories

**Vehicles:** Player and AI-controlled racers (12 total). Always active, tracked for race position.

**Scenery:** Visual elements placed around the track (signs, trees, buildings). No gameplay interaction, purely decorative.

**Pickups:**
- Item boxes: Grant random item when collected
- Coins: Add to score when collected

**Projectiles:** Moving objects spawned during gameplay (missiles, etc.)

**Hazards:** Placed obstacles from items (land mines, gravity traps)

### 4.3 World-to-Screen Transformation

Objects positioned in world space must be transformed for screen display:

- Objects behind the camera should not be rendered
- Objects should scale based on distance from the camera (closer = larger)
- Objects should be positioned on screen based on their angle relative to the camera's view direction
- Objects must be depth-sorted so that closer objects render on top of farther objects

### 4.4 Object Visibility

Objects beyond a configurable maximum distance should not be rendered. Objects outside the horizontal viewing angle should not be rendered. The system must efficiently determine which objects are visible each frame without evaluating every object individually.

### 4.5 Object Lifecycle

- **Static:** Placed at track load, persist for entire race (scenery)
- **Respawning:** Reappear after a delay when collected (item boxes, coins)
- **Dynamic:** Created and destroyed during gameplay (projectiles, hazards)

---

## 5. AI System

### 5.1 Overview

The AI system controls 11 opponent vehicles, providing competitive racers that navigate the track, respond to race conditions, and use items.

### 5.2 Navigation

AI vehicles follow a predefined path of waypoints defined in the Tiled object layer. The AI steers toward the next waypoint in sequence and advances to the following waypoint when close enough to the current target.

Waypoints include:
- Position (X and Y coordinates)
- Suggested speed for the approaching section
- Corridor width (AI may vary its line within this corridor for natural movement)

### 5.3 Difficulty Scaling

AI behavior is configurable per-vehicle through two parameters:

**Skill (0-1):**
- Higher skill AI follows the racing line more precisely
- Higher skill AI maintains better speed through corners
- Higher skill AI makes fewer mistakes

**Aggression (0-1):**
- High aggression AI takes more risks and uses boost more frequently
- High aggression AI uses items more frequently
- Low aggression AI drives more conservatively

### 5.4 Rubber Banding

Catch-up logic is enabled by default to keep races competitive:

- AI vehicles behind the player receive subtle speed bonuses (+5-10%)
- AI vehicles far ahead of the player may slightly reduce speed
- Trailing racers receive better items from item boxes
- Intensity is configurable in GameSettings

### 5.5 Obstacle Avoidance

AI vehicles attempt to avoid:
- Other vehicles (player and AI) - steering around
- Barriers and track edges - pre-emptive steering
- Active hazards (land mines, gravity traps) - detection and avoidance

Avoidance should feel natural and not result in erratic behavior.

### 5.6 Item Usage

AI opponents collect items from item boxes and use them against other racers:
- Usage frequency based on aggression stat
- Target selection: nearest opponent or race leader
- Items are used strategically (e.g., missiles when target is ahead, mines when being chased)

---

## 6. Race Management System

### 6.1 Overview

The race management system coordinates the overall flow of a race, tracking progress and determining outcomes.

### 6.2 Race Phases

A race progresses through the following phases:

**Pre-Race:** Vehicles are positioned at 12 starting locations. 3-2-1-GO countdown sequence plays.

**Racing:** Vehicles are active and controlled. Lap times are tracked. Positions are calculated continuously.

**Finished:** Winner has crossed the finish line for lap 3. Remaining vehicles continue racing or time limit applies.

**Results:** Final standings and scores are displayed. Advance to next track or show championship results.

### 6.3 Position Tracking

Race position is determined by (in priority order):

1. Lap number (higher lap = better position)
2. Most recent checkpoint passed (later checkpoint = better position)
3. Distance to next checkpoint (closer = better position among vehicles at same checkpoint)

Position updates continuously during the race.

### 6.4 Lap Tracking

The system tracks:
- Current lap for each vehicle (3 laps per race)
- Time for each completed lap
- Best lap time achieved
- Total race time

Laps are completed when a vehicle crosses the start/finish line after passing through all checkpoints in order.

### 6.5 Checkpoint System

Checkpoints are defined as polygon triggers in Tiled:
- Checkpoints must be passed in sequence
- A vehicle cannot complete a lap without passing all checkpoints
- Checkpoint state is tracked per-vehicle
- Provides anti-shortcut protection

### 6.6 Championship Mode

The game runs as a 4-track championship:
- Races are run in sequence (Track 1 → Track 2 → Track 3 → Track 4)
- Scores accumulate across all races
- Final championship standings shown after Track 4
- Player elimination ends the championship immediately

### 6.7 Events

The race system emits events that game code can respond to:

- Race countdown tick (3, 2, 1, GO)
- Race started
- Lap completed (with vehicle, lap number, lap time)
- Position changed (with vehicle, old position, new position)
- Checkpoint reached
- Item collected
- Item used
- Vehicle eliminated
- Race finished (with final standings)
- Championship complete (with final standings)

---

## 7. Item System

### 7.1 Overview

The item system provides combat mechanics inspired by Mario Kart but with a more aggressive, F-Zero-influenced tone.

### 7.2 Inventory

- 2 item slots per vehicle
- FIFO queue: first item picked up is first item used
- Cannot collect items when inventory is full
- Single button/action to use current (oldest) item

### 7.3 Item Pickups

Item boxes are placed in the Tiled object layer:
- Respawn after configurable delay (default: 10 seconds)
- Random item selection, weighted by race position:
  - Leaders get weaker items more often
  - Trailing racers get stronger items more often

### 7.4 Item Types

| Item | Effect | Duration/Behavior |
|------|--------|-------------------|
| Missile | Fires forward, tracks nearest vehicle ahead | Until impact; deals energy damage |
| Land Mine | Drops behind vehicle | Persistent until triggered; explodes on contact |
| Gravity Trap | Creates slow zone at target location | 5 seconds; slows all vehicles in radius |
| Vision Scrambler | Distorts target's screen | 3 seconds; static/interference effect |
| EMP | Disables vehicles in radius | 2 seconds; affected vehicles stop moving |

### 7.5 Item Counterplay

Each item should have clear counterplay:
- Missiles can be dodged with sharp turns
- Land mines are visible and can be driven around
- Gravity traps are visible and can be avoided
- Vision scrambler effect is temporary
- EMP has limited range

---

## 8. Input System

### 8.1 Overview

The input system translates player input into vehicle control signals, supporting both desktop and mobile platforms.

### 8.2 Desktop Controls

| Action | Primary Key | Alternate Key |
|--------|-------------|---------------|
| Steer Left | Arrow Left | A |
| Steer Right | Arrow Right | D |
| Brake | Arrow Down | S |
| Use Item | Space | Enter |

Note: Auto-accelerate is enabled on desktop. No gas button required.

### 8.3 Mobile Controls

**Virtual Joystick:** Left side of screen, provides analog steering input

**Gas Button:** Right side of screen, hold to accelerate (auto-brake when released)

**Item Button:** Above gas button, tap to use current item

**Touch Zone Layout:**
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

### 8.4 Configurability

The input system supports:
- Custom input implementations
- Adjustable sensitivity and dead zones
- Platform detection for automatic control scheme selection

---

## 9. Audio System

### 9.1 Overview

The plugin provides integration points for sound through an event system.

### 9.2 Sound Events

The following events are available for sound triggering:

- Engine (continuous, pitch varies with speed)
- Boost activated
- Boost depleted
- Barrier collision
- Vehicle collision
- Recharge zone (while on zone)
- Boost pad hit
- Lap completed
- Checkpoint reached
- Countdown ticks (3, 2, 1)
- Race start (GO)
- Race finish
- Item collected
- Item used (per item type)
- Item impact (missile hit, mine explosion, etc.)
- Vehicle eliminated

### 9.3 Integration

The plugin emits events that allow game code to trigger appropriate sounds. The plugin itself does not play audio directly.

---

## 10. Effects System

### 10.1 Particle Effects

**Barrier Sparks:** Burst of spark particles when a vehicle hits a barrier. Spawned at the collision point in world space.

**Dust/Smoke:** Trail of particles when driving on rough surfaces. Follows vehicle position.

**Boost Flames:** Flame or exhaust effect when boost is active. Attached to vehicle position.

**Explosions:** When mines or missiles impact. Includes particle burst and flash.

### 10.2 Screen Effects

**Speed Lines:** Radial lines at screen edges that intensify as vehicle speed increases.

**Screen Shake:** Brief camera displacement on barrier impacts. Intensity varies with impact severity.

**Flash Effects:** Brief color overlay for damage taken, boost activated, lap completed.

**Vision Scrambler:** Static/distortion overlay when hit by Vision Scrambler item.

### 10.3 World Effects

**Barrier Glow:** When a barrier is struck, that segment illuminates briefly in world space.

**Item Spawn:** Subtle glow/rotation on pickup items.

### 10.4 Performance Considerations

All effects are configurable in intensity or can be disabled for performance scaling on lower-end devices.

---

## 11. Developer Experience

### 11.1 Plugin Integration

The plugin integrates cleanly with PhaserJS scenes. Developers can add Mode 7 racing capabilities to a scene with minimal boilerplate.

### 11.2 Configuration

All major systems are configurable through GameSettings. Sensible defaults are provided so that a basic racing game can be created with minimal configuration.

### 11.3 Extensibility

Developers can:
- Define custom surface types with custom behaviors
- Create custom vehicle configurations
- Implement custom AI behaviors
- Add custom visual effects
- Override or extend default systems
- Add new item types

### 11.4 Events and Callbacks

The plugin provides rich events that allow game code to respond to race happenings. This enables developers to build custom HUD elements, trigger cutscenes, play sounds, award achievements, and implement any game-specific logic.

### 11.5 Future Extraction

Although the plugin is initially being developed as part of Remix Racer, architectural decisions favor eventual extraction into a standalone package:

- Clear boundaries between plugin systems and game-specific code
- No hard dependencies on game-specific assets or configuration
- Well-defined public interfaces for all systems
- Comprehensive documentation of intended usage

---

## 12. Asset Requirements

### 12.1 Track Assets

For each track (4 required for launch):

- Tiled map file (.tmx or .json export)
- Tileset image(s) (32×32 or 64×64 pixel tiles)
- Sky/background image (720×540 or larger)

### 12.2 Vehicle Assets

For each vehicle:
- Vehicle sprite (single image or spritesheet for rotation angles)
- Vehicle configuration (performance stats)

### 12.3 Effect Assets

- Spark particle sprites
- Dust/smoke particle sprites
- Boost flame sprites or animation frames
- Explosion sprites

### 12.4 Item Assets

- Item box sprite (pickup)
- Coin sprite (pickup)
- Missile sprite
- Land mine sprite
- Gravity trap effect
- EMP effect
- Vision scrambler effect overlay

### 12.5 UI Assets

- Speed indicator graphics
- Energy bar graphics
- Position indicator graphics
- Lap counter graphics
- Timer display font
- Item inventory slots
- Virtual joystick graphics
- Touch button graphics

---

## 13. Technical Constraints

### 13.1 Platform

- PhaserJS 3.90+
- WebGL required for Mode 7 effects and post-processing
- TypeScript for all game code

### 13.2 Browser Support

- Desktop: Chrome, Firefox, Safari, Edge (current versions)
- Mobile: iOS Safari, Android Chrome

### 13.3 Performance Targets

- 60 FPS on both desktop and mobile at 720×1080 display resolution
- Mode 7 effect GPU-accelerated
- 12 vehicles + 50 world objects without frame rate degradation
- Aggressive optimization required for mobile; profile regularly

---

## 14. Milestones and Priorities

### 14.1 Phase 1: Core Rendering

Deliverables:
- Mode 7 shader/pipeline rendering a static track from Tiled
- Camera controls for position and rotation
- Basic sky/horizon rendering
- Half-resolution rendering with nearest-neighbor upscaling
- WebGL retro post-processing filter

Success Criteria: A track image visibly warps with correct perspective as camera values change programmatically.

### 14.2 Phase 2: Vehicle Physics

Deliverables:
- Player vehicle with steering and brake
- Auto-accelerate on desktop, gas button on mobile
- Surface detection from Tiled collision layer
- Surface property effects on vehicle behavior
- Polygon barrier collision with reflection
- Energy system with damage and elimination

Success Criteria: A vehicle can drive around a track, respond to different surfaces, and bounce off barriers with appropriate energy loss.

### 14.3 Phase 3: World Objects & Pickups

Deliverables:
- World-to-screen transformation for sprites
- Depth sorting
- Visibility culling
- Coin pickups
- Item box pickups
- Item inventory system (2 slots, FIFO)

Success Criteria: Objects render correctly as the player drives past. Coins and items can be collected.

### 14.4 Phase 4: Items

Deliverables:
- All 5 item types implemented (Missile, Land Mine, Gravity Trap, Vision Scrambler, EMP)
- Item usage from inventory
- Projectile physics (missiles)
- Hazard placement (mines, traps)
- Effect application (vision scrambler, EMP)

Success Criteria: All items function correctly and have visible effects.

### 14.5 Phase 5: Race Logic

Deliverables:
- Lap and checkpoint tracking (3 laps)
- Position calculation for 12 vehicles
- Race phase state machine
- Scoring system (position, coins, energy)
- Race events
- Pre-race countdown

Success Criteria: A single-player time trial can be completed with accurate lap times, scoring, and a finish state.

### 14.6 Phase 6: AI Opponents

Deliverables:
- Waypoint-based navigation from Tiled
- AI vehicle control for 11 opponents
- Multiple AI vehicles racing simultaneously
- Difficulty scaling (skill and aggression)
- Rubber banding (enabled by default)
- AI item collection and usage

Success Criteria: A race with 12 vehicles (player + 11 AI) that navigate the track, compete for position, and use items.

### 14.7 Phase 7: Mobile Input

Deliverables:
- Virtual joystick for steering
- Gas button with auto-brake on release
- Item usage button
- Touch zone layout
- Platform detection

Success Criteria: Game is fully playable on mobile with touch controls.

### 14.8 Phase 8: Championship Mode

Deliverables:
- 4-track sequence
- Cumulative scoring
- Between-race standings
- Final championship results
- Play again flow

Success Criteria: A complete 4-race championship can be played from start to finish.

### 14.9 Phase 9: Polish and Effects

Deliverables:
- Barrier hit effects (sparks, barrier glow, screen shake)
- Speed lines
- Dust and boost effects
- Explosion effects
- All screen effects (flash, vision scrambler)
- Audio event integration

Success Criteria: The game feels responsive and satisfying, with clear visual feedback for all player actions.

---

## Appendix A: Reference Games

The following games serve as primary references for the intended look and feel:

- **F-Zero (SNES, 1990):** Defines the core Mode 7 racing aesthetic and high-speed feel. Key reference for vehicle handling, energy mechanics, and barrier mechanics.

- **Super Mario Kart (SNES, 1992):** Reference for item systems, item inventory, and pickup mechanics. The 2-slot FIFO inventory is inspired by Mario Kart.

- **F-Zero X (N64, 1998):** While fully 3D, provides reference for energy mechanics, boost systems, and the more aggressive/serious racing tone.

---

## Appendix B: Glossary

**Mode 7:** A graphics mode on the SNES that could rotate and scale a background layer, used to create pseudo-3D effects. In this document, refers to any technique that recreates this visual style.

**World Space:** The 2D coordinate system of the track. Objects and vehicles have positions in world space.

**Screen Space:** The 2D coordinate system of the display. Objects are transformed from world space to screen space for rendering.

**Collision Map / Property Map:** A data representation of the track that encodes surface types at each location, separate from the visual appearance.

**Waypoint:** A navigation target used by AI vehicles to follow the intended racing line.

**Rubber Banding:** A game design technique where AI opponents speed up when behind and slow down when ahead to keep races competitive.

**FIFO:** First In, First Out. Items are used in the order they were collected.

**Tiled:** A popular open-source map editor used to create 2D game levels. Tracks are authored in Tiled and exported for use in the game.

---

*End of Document*
