# Architecture

## Overview

```mermaid
flowchart LR
    subgraph Browser
        Game[game/<br/>renderer · input · HUD · menus]
    end
    subgraph Node[Node, headless]
        Evolve[evolve/<br/>GA · fitness · worker pool · checkpoints]
        Scripts[scripts/<br/>train · eval · check-readme]
    end
    AI[ai/<br/>sensors · MLP · rule bots]
    Engine[engine/<br/>deterministic simulation]
    Game --> AI --> Engine
    Game --> Engine
    Scripts --> Evolve --> AI
    Evolve --> Engine
    Evolve -. champions .-> Genomes[(genomes/*.json)]
    Genomes -.-> Game
    Levels[(levels/*.json)] -.-> Engine
```

The same `engine/` and `ai/` code runs in the browser (the game) and in Node (training and evals).
That is what makes a genome trained headless behave the same way in the game, and what lets a
match be replayed from its seed and the list of actions.

## Layers

| Layer      | Contains                                                                                                                  | May import                            |
| ---------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `engine/`  | Pure, deterministic simulation: world, tanks, bullets with bounces, mines, collisions, levels as data, replay, state hash | `engine` only                         |
| `ai/`      | Sensors, MLP forward pass, genome encoding, `Policy` interface, rule bots                                                 | `engine`                              |
| `evolve/`  | Genetic algorithm, fitness, evaluation harness, checkpoints, worker pool                                                  | `engine`, `ai`, Node builtins         |
| `game/`    | Canvas renderer, input, HUD, menus, champion genomes from JSON                                                            | `engine`, `ai`, JSON data             |
| `scripts/` | CLIs: `train.ts`, `eval.ts`, `check-readme.ts`                                                                            | `engine`, `ai`, `evolve` (not `game`) |

Rules, all enforced by `.dependency-cruiser.cjs` (run by `pnpm depcruise` and by
`tests/conventions.test.ts`):

- `engine-is-pure`: `src/engine` imports only `src/engine` (no Node builtins, no packages).
- `ai-imports-only-engine`: `src/ai` imports only `src/ai` and `src/engine`.
- `evolve-never-imports-game`, `game-never-imports-evolve`, `game-no-node-builtins`: training code
  stays out of the browser bundle and the DOM stays out of training.
- `src-never-imports-scripts-or-tests`, `scripts-never-import-game`, `no-circular`,
  `not-to-unresolvable`.

## Determinism

A match must be reproducible from its seed and the actions of every tank, on Windows, on the Linux
CI runner and in any browser. JavaScript numbers are IEEE-754 doubles, and `+ - * /` and
`Math.sqrt` are correctly rounded everywhere, but `Math.sin`, `Math.cos`, `Math.atan2`,
`Math.exp`, `Math.pow` and `**` are not required to give the same last bit in every engine.
So `src/engine`:

- draws randomness only from `Rng` (`src/engine/rng.ts`), whose state is part of the world state;
- never reads the clock, the DOM or the process (`Math.random`, `Date`, `performance`, `window`,
  `document`, `process` are banned by ESLint and by the purity scan in `tests/conventions.test.ts`);
- uses its own polynomial trigonometry instead of the `Math` transcendental functions
  (`src/engine/math.ts`);
- advances with a fixed timestep.

`tests/engine/rng.test.ts` pins the first outputs of the generator as golden values;
`tests/engine/replay.test.ts` pins the final hash of a whole random match, so a platform
difference turns CI red. Every engine module is described in [features/engine.md](features/engine.md).

`src/ai` feeds actions into the engine, both in training and in the game, so the same ESLint bans
apply to it (no `Math.random`, no clock, no transcendental `Math` functions, no `**`): rule bots
draw from their own seeded `Rng`, and a match between bots is reproducible from its seeds. The rule
bots are described in [features/rule-bots.md](features/rule-bots.md).

`src/evolve` runs only in Node and is not under these bans: the genetic algorithm draws gaussian
noise with Box–Muller (`Math.log`, `Math.cos`) from the run's seeded `Rng`. What must be identical
in the browser — the network's forward pass and its sensors — lives in `src/ai`, whose activation
function uses only `+ - * /`. The training pipeline is described in
[features/neuroevolution.md](features/neuroevolution.md).

## Module map

| Module              | Logic                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/engine/rng.ts` | Seeded generator for the engine: sfc32 (128-bit state) seeded through splitmix32, then 12 warm-up draws so close seeds diverge at once. Only 32-bit integer operations (`Math.imul`, shifts, `>>> 0`), so the sequence is bit-identical in every JS engine. `nextUint32`, `nextFloat` ([0, 1), 32 random bits), `nextRange`, `nextInt` (throws `RangeError` unless `n` is a positive integer). `state()` / `Rng.fromState()` save and resume the exact sequence, which replays need. Gaussian draws for mutation live in `evolve/`, not here: Box–Muller needs `Math.log` and `Math.cos`. |
| `src/game/main.ts`  | Browser entry point, imported by an inline module script in `index.html` that calls `boot(document)`; the module has no side effects so tests can import it. It wires the canvas, the input, the play session and the frame loop; every `src/game` module is described in [features/game.md](features/game.md).                                                                                                                                                                                                                                                                           |
