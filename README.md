# neuro-tanks

[![ci](https://github.com/chri-loco/neuro-tanks/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/chri-loco/neuro-tanks/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Node](https://img.shields.io/badge/node-26%20LTS-5fa04e)
![coverage](https://img.shields.io/badge/coverage-100%25-brightgreen)

> **A top-down tank game in the browser whose enemies are small neural networks evolved by a
> hand-written genetic algorithm. On 9 test arenas they never saw, the best evolved network wins
> 54.2% of 1 800 matches against rule bots standing in for the player: below the 59.5% of the best
> hand-written bot, far above the 5.7% of random actions. No ML libraries, no GPU, no paid
> services.**

![The Warden rule bot, in the player's seat, against two evolved networks on Hard](docs/media/demo.gif)

**Demo:** https://chri-loco.github.io/neuro-tanks/ (in the menu, set **Enemies** to
`Neural · Hard`). Watch it play itself: https://chri-loco.github.io/neuro-tanks/?demo=3

You drive a tank through an arena of rooms and walls. Bullets bounce off walls a limited number of
times, mines explode on a timer or when a tank comes close, and friendly fire is always on. The
enemies are either hand-written rule bots or networks that were never programmed: they were evolved,
generation after generation, by fighting rule bots that stand in for the player, on levels of
growing difficulty. Their win rate is then measured on levels they never saw in training.

The demo plays a 12-level campaign. By default the enemies are rule bots in four tiers: a fixed
**Sentry**, a patrolling **Rover**, a dodging **Lancer** and a **Warden** that banks shots off walls
and lays mines. Like the networks, they only know what they can see, and they hold fire when an
ally is in the way. In the menu, **Enemies** swaps them for the evolved networks at three
difficulties (Easy, Medium, Hard). Controls: WASD to drive, the mouse to aim, click to fire, Space
for a mine, P to pause, M to mute. Sound and music are synthesized in the browser, no audio files.

| Problem                             | What neuro-tanks does                                                                                                                        |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Game AI is usually scripted by hand | Enemies are 33 → 16 → 5 MLPs whose weights are evolved (tournament selection, elitism, neuron-wise crossover, gaussian mutation, curriculum) |
| "It learned" is easy to claim       | Win rate on unseen test arenas, with Wilson confidence intervals, three seeds, baselines, ablations and stated limits                        |
| Friendly fire is on                 | Honest sensors (no wall-hack) include "would this shot, if it missed, hit an ally?"; allies destroyed per team match are measured            |
| Training needs to be cheap          | A deterministic headless simulation on every CPU core, no GPU; the whole study also runs on free GitHub Actions runners                      |
| Results must be reproducible        | Seeded RNG, fixed timestep, own trigonometry: a match replays bit for bit, and a training run gives the same weights on Linux and Windows    |

Milestones: [docs/roadmap.md](docs/roadmap.md). The plan of record and discussion log:
[docs/plan.md](docs/plan.md).

## Results

Measured on 9 test arenas the networks never saw in training: 4 rule-bot tiers × 50 seeds = 1 800
matches per policy, the network (or baseline) in the enemy role against a rule bot in the player's
role. Champions are picked on separate validation arenas; intervals are Wilson 95%. Source:
[main.json](evals/results/main.json), produced by `pnpm eval`.

| Policy in the enemy role                  | Win rate (95% interval) | vs Warden | Allies destroyed per team match |
| ----------------------------------------- | ----------------------- | --------- | ------------------------------- |
| Evolved network, seed 1 (generation 400)  | 54.2% (51.9–56.5)       | 49.3%     | 0.05                            |
| Evolved network, seed 2 (generation 485)  | 49.0% (46.7–51.3)       | 39.8%     | 0.04                            |
| Evolved network, seed 3 (generation 445)  | 37.1% (34.9–39.3)       | 30.2%     | 0.14                            |
| Warden rule bot (hand-written, best tier) | 59.5% (57.2–61.7)       | 46.9%     | 0.05                            |
| Random actions                            | 5.7% (4.7–6.9)          | 4.7%      | 0.99                            |
| Idle                                      | 0.5% (0.3–0.9)          | 0.2%      | 0.00                            |

- **Seeds.** Three training seeds: mean 46.8%, standard deviation 8.8 points.
- **Ablations** ([ablations.json](evals/results/ablations.json), 200 generations each, three seeds):
  every removal scores below the 39.2% of its control: shot-trace sensors 21.3%, curriculum 23.9%,
  crossover 25.9%, rehearsal of earlier bots 33.7%. The 39 training runs of the study are listed in
  [src/evolve/experiments.ts](src/evolve/experiments.ts).
- **In-game difficulties** ([difficulties.json](evals/results/difficulties.json), snapshots from
  different generations picked on validation): Easy 36.8%, Medium 44.8%, Hard 54.2% on test.
- **Speed** ([throughput.json](evals/results/throughput.json), `pnpm bench`): 101 623 ticks per
  second on one thread with a network driving every enemy, on a 2-core laptop CPU (i7-7500U).

How each number is produced, and the fitness curves: [docs/features/evaluation.md](docs/features/evaluation.md).
`pnpm check-readme` (run by the tests in CI) re-renders every number above from those files.

**Limits.** The networks are below the best hand-written bot (54% at best against 60%), and the
training seeds differ by up to 17 points. The test arenas were replaced once: the first test set
exposed a validation flaw (champions picked on only 3 arenas), it became part of validation, and a
fresh set was generated and measured once ([docs/design-decisions.md](docs/design-decisions.md),
"What didn't work"). Network against network the difficulties are not ordered: Easy beats Medium
head to head. Rule bots stand in for the player; human players may rank the networks differently.
Nine 18 × 12 arenas are a small sample of possible layouts.

## Quickstart

```bash
corepack enable pnpm     # Node 26: npm i -g corepack first
pnpm install
pnpm dev                 # http://localhost:5173
pnpm check               # typecheck, lint, layer rules, tests with 100% coverage
```

Open http://localhost:5173/?demo=3 to watch the Warden rule bot play level 3 against the Hard
networks (`?demo=<level>&enemies=easy|medium|hard|rules`). Press Q to leave the demo: the next
run from the menu is yours.

## Reproduce the numbers

```bash
pnpm train -- --run my-run       # one training run, progress in data/runs/my-run/progress.log
pnpm experiments                 # the whole study: 3 main runs + 12 ablations × 3 seeds (hours on a laptop)
pnpm eval                        # test arenas → evals/results/main.json, ablations.json
pnpm difficulties                # in-game networks → genomes/*.json, evals/results/difficulties.json
pnpm bench                       # ticks per second → evals/results/throughput.json
pnpm check-readme                # every README number re-rendered from evals/results
pnpm gif                         # the animation above, recorded in headless Chromium
```

The study also runs on free GitHub Actions runners: push a `study/**` branch and
`.github/workflows/study.yml` trains every run as its own job (one artifact per run). Training is
deterministic, so a run gives the same networks wherever it runs.

## Architecture

```
src/engine   deterministic simulation (no DOM, no Node, no Math.random)
src/ai       sensors, MLP, rule bots            → imports engine
src/evolve   genetic algorithm, worker pool     → imports engine, ai (Node only)
src/game     Canvas renderer, input, HUD, demo  → imports engine, ai (browser only)
scripts      train, experiments, eval, difficulties, bench, check-readme, gif (CLI)
```

Layers, determinism and the module map: [docs/architecture.md](docs/architecture.md).
The game: [docs/features/game.md](docs/features/game.md). The rule bots:
[docs/features/rule-bots.md](docs/features/rule-bots.md). Sensors, network and genetic algorithm:
[docs/features/neuroevolution.md](docs/features/neuroevolution.md). The animation:
[docs/features/demo-gif.md](docs/features/demo-gif.md).
Tooling, quality gates and CI: [docs/development.md](docs/development.md).
Decisions and what didn't work: [docs/design-decisions.md](docs/design-decisions.md).
The other projects: [chri-loco.github.io](https://chri-loco.github.io/).

## License

[MIT](LICENSE)
