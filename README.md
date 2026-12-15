# neuro-tanks

[![ci](https://github.com/chri-loco/neuro-tanks/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/chri-loco/neuro-tanks/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Node](https://img.shields.io/badge/node-26%20LTS-5fa04e)
![coverage](https://img.shields.io/badge/coverage-100%25-brightgreen)

> **A top-down tank game in the browser whose enemies are small neural networks evolved by a
> hand-written genetic algorithm: no ML libraries, no GPU, no paid services.**

**Demo:** https://chri-loco.github.io/neuro-tanks/

You drive a tank through an arena of rooms and walls. Bullets bounce off walls a limited number of
times, mines explode on a timer or when a tank comes close, and friendly fire is always on. The
enemies are either hand-written rule bots or networks that were never programmed: they were evolved,
generation after generation, by fighting rule bots that stand in for the player, on levels of
growing difficulty. Their win rate is then measured on levels they never saw in training.

The demo plays a 12-level campaign against the rule bots, in four tiers: a fixed **Sentry**, a
patrolling **Rover**, a dodging **Lancer** and a **Warden** that banks shots off walls and lays
mines. Like the networks, they only know what they can see, and they hold fire when an ally is in
the way. Controls: WASD to drive, the mouse to aim, click to fire, Space for a mine, P to pause.

| Problem                             | What neuro-tanks does                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Game AI is usually scripted by hand | Enemies are MLPs whose weights are evolved (tournament selection, elitism, crossover, gaussian mutation)     |
| "It learned" is easy to claim       | Win rate on unseen test levels, with Wilson confidence intervals, several seeds, ablations and stated limits |
| Training needs to be cheap          | A deterministic headless simulation on every CPU core; no GPU                                                |
| Results must be reproducible        | Seeded RNG, fixed timestep, own trigonometry: a match replays bit for bit from its seed and inputs           |

Milestones and the metric each one adds: [docs/roadmap.md](docs/roadmap.md). The plan of record:
[docs/plan.md](docs/plan.md).

## Quickstart

```bash
corepack enable pnpm     # Node 26: npm i -g corepack first
pnpm install
pnpm dev                 # http://localhost:5173
pnpm check               # typecheck, lint, layer rules, tests with 100% coverage
```

## Architecture

```
src/engine   deterministic simulation (no DOM, no Node, no Math.random)
src/ai       sensors, MLP, rule bots            → imports engine
src/evolve   genetic algorithm, worker pool     → imports engine, ai (Node only)
src/game     Canvas renderer, input, HUD        → imports engine, ai (browser only)
```

Layers, determinism and the module map: [docs/architecture.md](docs/architecture.md).
The game: [docs/features/game.md](docs/features/game.md). The rule bots:
[docs/features/rule-bots.md](docs/features/rule-bots.md).
Tooling, quality gates and CI: [docs/development.md](docs/development.md).
Decisions and what didn't work: [docs/design-decisions.md](docs/design-decisions.md).

## License

[MIT](LICENSE)
