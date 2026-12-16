# neuro-tanks documentation

How neuro-tanks works, part by part. The root [README](../README.md) is the project pitch and
quickstart; these pages explain the logic.

| Page                                       | What it covers                                                               |
| ------------------------------------------ | ---------------------------------------------------------------------------- |
| [plan.md](plan.md)                         | Plan of record, current status and the dated log of what was agreed          |
| [architecture.md](architecture.md)         | Layers, dependency rules, determinism, module map                            |
| [development.md](development.md)           | Workflow, tooling, quality gates, CI and Pages, Claude Code hooks and skills |
| [design-decisions.md](design-decisions.md) | Design decisions with their trade-offs; what was tried and replaced          |
| [roadmap.md](roadmap.md)                   | Milestones M0–M6 and what each one measures                                  |
| [uat/](uat/)                               | Manual acceptance checklists, one per milestone or change                    |

## Features

| Page                                                     | Milestone                                                                                                                                                                                                               |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [features/engine.md](features/engine.md)                 | M1: deterministic simulation, tiles, chassis, bouncing bullets, mines, friendly fire, simultaneous hits, levels as JSON, state hash, replays, rays and shot traces                                                      |
| [features/rule-bots.md](features/rule-bots.md)           | M2: rule bots in four tiers (sentry, rover, lancer, warden) and the idle/random baselines; honest perception, path fields, aiming, bank shots, dodging, mines, friendly-fire discipline                                 |
| [features/game.md](features/game.md)                     | M2: the browser game: controls, session flow, the 12-level campaign, procedural rendering, HUD, effects, fixed-step loop                                                                                                |
| [features/evaluation.md](features/evaluation.md)         | M4: the study (main runs and ablations), test protocol, Wilson intervals, baselines, `pnpm eval`, `pnpm bench`, the three in-game difficulties and their cross-play matrix, the Enemies menu entry, `pnpm check-readme` |
| [features/audio.md](features/audio.md)                   | M6: sound and music synthesized in the browser: title theme, menu clicks, engines, shots, bounces, mines, explosions, end-of-level jingles, the M mute switch                                                           |
| [features/demo-gif.md](features/demo-gif.md)             | M5: `pnpm gif` records the README animation in headless Chromium and encodes it with the project's own GIF encoder                                                                                                      |
| [features/neuroevolution.md](features/neuroevolution.md) | M3: honest sensors, MLP and genome files, policies, train/validation/test arenas, fitness, curriculum, genetic algorithm, worker pool, checkpoints, the training loop and `pnpm train`                                  |

## Rule

Every module in `src/` and `scripts/` is described in at least one page here, by its path
(e.g. `src/engine/rng.ts`). `tests/conventions.test.ts` fails if a module is missing.
When code changes behaviour, the page describing it changes in the same commit.
