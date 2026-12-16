# The browser game (M2)

A playable campaign of 12 original arenas, drawn on a Canvas 2D context with procedural graphics
only, served as a static page on GitHub Pages. The human always drives tank 0 (amber); every enemy
is driven by the rule tier of its chassis ([rule-bots.md](rule-bots.md)).

## Controls

| Input              | Effect                                                             |
| ------------------ | ------------------------------------------------------------------ |
| WASD or arrows     | Drive in screen directions (the hull turns to follow)              |
| Mouse              | The turret turns toward the pointer, at the chassis' turret speed  |
| Left button (hold) | Fire whenever the gun is loaded (5 bullets in flight at most)      |
| Space              | Drop a mine (2 at most on the field; it arms after one second)     |
| P or Esc           | Pause / resume; Q in the pause quits to the menu                   |
| Enter or click     | Menus and banners; W/S choose, A/D change the level or the enemies |

Bullets bounce once off walls and hit every tank, the shooter included; mine blasts too.

## Flow

```mermaid
stateDiagram-v2
    [*] --> menu
    menu --> briefing: Start campaign / chosen level
    briefing --> playing: 150 ticks, or confirm after 20
    briefing --> menu: quit
    playing --> paused: P / Esc
    paused --> playing: P / Esc
    paused --> menu: Q
    playing --> cleared: every enemy destroyed
    playing --> defeated: your tank destroyed (also when both sides fall together)
    cleared --> briefing: next level
    cleared --> victory: after the last level
    defeated --> briefing: same level, lives left
    defeated --> gameover: no lives left
    victory --> menu
    gameover --> menu
```

The session starts with 3 lives. Each attempt at a level has its own seed,
`(level + 1) × 1000 + attempt`: a retry starts differently (spawn jitter, bot choices), and the same
attempt plays the same way in every browser, because the engine and the bots are deterministic.

## Campaign

24 × 16 tiles each (the canvas is 960 × 640 px, 40 px per tile), in `levels/campaign/*.json`. They
are for the game only: training and test arenas for the networks are separate (M3, M4).

| #   | Name           | Enemies                        | Idea                                                |
| --- | -------------- | ------------------------------ | --------------------------------------------------- |
| 1   | Boot Sequence  | Sentry                         | One fixed turret behind a small block: learn to aim |
| 2   | Twin Pylons    | 2 Sentry                       | Two angles of fire, pillars for cover               |
| 3   | Patrol Route   | Rover, Sentry                  | A moving enemy among wall segments                  |
| 4   | Ditchwater     | 2 Rover                        | Ditches stop tanks, not bullets                     |
| 5   | Crate Yard     | 2 Rover, Sentry                | Crates for cover; mines blow them away              |
| 6   | Lancer Gate    | Sentry, Lancer, Sentry         | A dodging enemy behind a wall with gaps             |
| 7   | Crossfire      | 2 Lancer                       | Two dodgers on both sides of a central ditch        |
| 8   | Switchback     | Sentry, Rover, Lancer          | Long corridors and a hairpin                        |
| 9   | Warden's Den   | Rover, Warden, Rover           | The first bank shots and mines, from a walled den   |
| 10  | Minefield Ring | Warden, Lancer                 | A ring of walls around the middle                   |
| 11  | Bastion        | Sentry, Warden, Warden         | Two mine layers and a fortified corner              |
| 12  | Final Array    | Lancer, Warden, Warden, Lancer | Four enemies, every mechanic at once                |

`tests/game/campaign.test.ts` checks that every file is bundled in order, ids and names are unique,
every level is 24 × 16, the player can drive to every enemy spawn, the first level is a single
sentry and the last has the largest squad.

## Rendering

The look is the project's own "circuit board": dark navy floor with a faint trace grid and solder
points, walls filled dark teal and outlined in cyan only on the faces open to the floor, ditches with
ripples, copper crates with bracing, scorch marks where tanks and mines blew up. Each chassis has its
own colour (player amber, sentry slate, rover lime, lancer coral, warden violet, neuro magenta).
Tanks are two treads and a body rotated with the hull, a dome and a barrel rotated with the turret;
bullets are bright cores with a trail in the shooter's colour; a mine's light is grey while arming,
red when armed, and blinks faster in the last two seconds of its fuse.

## Modules

| Module                 | Logic                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/game/demo.ts`     | The demo: `parseDemo` reads `?demo[=level]`, `&enemies=` (`easy`, `medium`, `hard` or `rules`) and `&capture` from the URL (bad values fall back to level 1 against Hard); the Warden rule bot (`DEMO_PILOT`) plays in the player's seat. `CaptureHandle.advance(ticks)` runs fixed ticks and draws one frame, which `scripts/gif.ts` records.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `src/game/main.ts`     | Entry point: `boot(document)` sizes `canvas#game` to 960 × 640, attaches the input to the window and the canvas, creates the session on the campaign and starts the loop on `requestAnimationFrame`. Returns `null` without a window, a canvas or a 2D context; `stop()` ends the loop and removes the listeners. With `?demo` in the URL the session gets a pilot and starts at once; with `&capture` no loop runs and `window.neuroTanksCapture` advances the game frame by frame (see `src/game/demo.ts`).                                                                                                                                                                                                                                                                              |
| `src/game/theme.ts`    | Canvas size, palette, chassis colours and labels, `font()`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `src/game/campaign.ts` | Imports the level JSON files (import attributes, bundled by Vite) in play order and validates them with `parseLevel` at load.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `src/game/view.ts`     | World ↔ canvas mapping: `fitView` scales a level uniformly to the canvas and centres it (identity for 24 × 16), `toWorld` for the mouse, `applyView` sets the context transform.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `src/game/input.ts`    | `Input`: key presses become queued commands (no auto-repeat; M is `mute`), held keys become movement, the mouse position becomes a proportional turret command, the held button fires, each Space press drops one mine. CSS pixels are converted to canvas pixels; losing focus releases everything.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `src/game/loop.ts`     | `FixedStep` turns real time into whole 60 Hz ticks, keeps the remainder and caps a frame at 0.25 s (a background tab slows down instead of catching up); `startLoop` ticks, then draws, once per animation frame.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `src/game/session.ts`  | The state machine above: menu commands, briefings, the play tick (`collectActions` + `step`, the human through `PlayerInput`, enemies through `enemyController` of `src/game/opponents.ts`: rule bots, or a network on the `neuro` chassis), level results, lives, seeds per attempt, and `render` (world, HUD, banner of the mode). `roster` writes "2 × Rover, 1 × Sentry", or "3 × Neuro (Neural · Hard)". `start(level, enemies)` begins a run as the menu does; an optional pilot policy drives the player's tank instead of the human (the demo) until the session reaches the menu: Q from any screen of the demo, or the end of the run, drops the pilot, so the next run from the menu is the human's. It also drives the sound through a `SoundSink` (see [audio.md](audio.md)). |
| `src/game/menu.ts`     | Title menu state (`updateMenu`: highlight, level choice and enemy mode with wrap-around, start; pause, quit and mute change nothing) and `drawMenu`. The Enemies entry is described in [evaluation.md](evaluation.md#in-the-game--srcgameopponentsts).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `src/game/render.ts`   | `drawWorld` (floor, scorches, tiles, mines, tanks, bullets, rings, particles), `drawTank`, `shade`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `src/game/effects.ts`  | `Effects`: engine events become muzzle rings, bounce sparks, blast rings, particles and scorch marks; its own seeded `Rng`, never fed back into the simulation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `src/game/hud.ts`      | `drawHud` (level, enemies left, lives, mines in hand, gun reload bar, controls reminder ending with "M mute" or "M sound on", or a demo notice when a rule bot drives) and `drawOverlay` (centred banner).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

## Tests

`tests/game/` runs without a browser: `fake-canvas.ts` records every call and assignment on a stand-in
2D context; input and boot tests run on jsdom with synthetic keyboard and mouse events and a
fake `requestAnimationFrame`; session tests drive the state machine with a scripted input and
destroy tanks directly to reach each outcome.

## Limits

- No sound, no touch controls, no gamepad.
- The campaign has no saved progress: practice any level from the menu instead.
- The canvas is 960 × 640 logical pixels scaled by CSS; on very small screens text gets small.
