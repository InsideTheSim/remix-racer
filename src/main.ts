import { initRemix } from "@insidethesim/remix-dev"
import { RaceScene } from "./scenes/RaceScene"
import GameSettings from "./config/GameSettings"

// SDK mock is automatically initialized by the framework (dev-init.ts)

// Game configuration
const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.WEBGL,
  width: GameSettings.canvas.width,
  height: GameSettings.canvas.height,
  scale: {
    mode: Phaser.Scale.FIT,
    parent: document.body,
    width: GameSettings.canvas.width,
    height: GameSettings.canvas.height,
  },
  backgroundColor: "#000000",
  scene: [RaceScene],
  fps: {
    target: 60,
    forceSetTimeOut: false,
  },
  render: {
    pixelArt: true,
    antialias: false, // Disable for crisp pixel upscaling
    roundPixels: true
  },
  input: {
    keyboard: true,
    touch: true,
    activePointers: 3, // Enable multitouch with 3 pointers
  },
}

// Create the game instance
const game = new Phaser.Game(config)

// Store globally for performance monitoring and HMR cleanup
;(window as any).game = game

// Initialize Remix framework after game is created
game.events.once("ready", () => {
  initRemix(game, {
    multiplayer: false
  })
})
