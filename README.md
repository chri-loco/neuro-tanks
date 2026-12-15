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
the way. In the menu, **Enemies** swaps them for the evolved networks at three difficulties
(Easy, Medium, Hard). Controls: WASD to drive, the mouse to aim, click to fire, Space for a mine, P to pause.

| Problem                             | What neuro-tanks does                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Game AI is usually scripted by hand | Enemies are MLPs whose weights are evolved (tournament selection, elitism, crossover, gaussian mutation)     |
| "It learned" is easy to claim       | Win rate on unseen test levels, with Wilson confidence intervals, several seeds, ablations and stated limits |
| Training needs to be cheap          | A deterministic headless simulation on every CPU core; no GPU                                                |
| Results must be reproducible        | Seeded RNG, fixed timestep, own trigonometry: a match replays bit for bit from its seed and inputs           |

Milestones and the metric each one adds: [docs/roadmap.md](docs/roadmap.md). The plan of record:
[docs/plan.md](docs/plan.md).

## Results

Measured on 9 test arenas the networks never saw in training: 4 rule-bot tiers × 50 seeds = 1 800
matches per policy, the network (or baseline) in the enemy role against a rule bot in the player's
role. Champions are picked on separate validation arenas; intervals are Wilson 95%.

| Policy in the enemy role                  | Win rate (95% interval) | vs Warden | Allies destroyed per team match |
| ----------------------------------------- | ----------------------- | --------- | ------------------------------- |
| Evolved network, seed 1 (generation 400)  | 54.2% (51.9–56.5)       | 49.3%     | 0.05                            |
| Evolved network, seed 2 (generation 485)  | 49.0% (46.7–51.3)       | 39.8%     | 0.04                            |
| Evolved network, seed 3 (generation 445)  | 37.1% (34.9–39.3)       | 30.2%     | 0.14                            |
| Warden rule bot (hand-written, best tier) | 59.5% (57.2–61.7)       | 46.9%     | 0.05                            |
| Random actions                            | 5.7% (4.7–6.9)          | 4.7%      | 0.99                            |
| Idle                                      | 0.5% (0.3–0.9)          | 0.2%      | 0.00                            |

Three training seeds: mean 46.8%, standard deviation 8.8 points. Ablations at equal budget (every
removal scores below the 39.2% of its control: shot-trace sensors 21.3%, curriculum 23.9%,
crossover 25.9%, rehearsal of earlier bots 33.7%), the fitness curves and the in-game difficulties
(Easy 36.8%, Medium 44.8%, Hard 54.2% on test) are in
[docs/features/evaluation.md](docs/features/evaluation.md); raw numbers in
[evals/results/](evals/results/). The whole study (39 training runs) took 13 minutes on free
GitHub Actions runners; training is deterministic, and a run gives bit-identical weights on Linux
and on Windows.

**Limits.** The networks are below the best hand-written bot (54% at best against 60%). Seeds
differ by up to 17 points. The test arenas were replaced once: the first test set showed a
validation flaw (champions picked on 3 arenas), it became part of validation, and a fresh set was
generated and measured once (details in [docs/design-decisions.md](docs/design-decisions.md)).
Network against network, the difficulties are not ordered: Easy beats Medium head to head. Rule
bots stand in for the player; human players may rank the networks differently.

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
