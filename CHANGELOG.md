# Changelog

All notable changes to this project are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning: [SemVer](https://semver.org/).

## [Unreleased]

### Added

- M6 sound: every sound synthesized in the browser with the Web Audio API, no audio files.
  An original title theme in the menu (from the first key press or click), menu clicks, the
  player's engine following its speed and a drone for moving enemies, shots, bounces, bullet
  clashes, mines (placed, armed, exploding), tanks destroyed, and jingles for a cleared level,
  the campaign won, a defeat and game over. M mutes from any screen and is remembered
  (`src/game/synth.ts`, `src/game/music.ts`, `src/game/sound.ts`).

### Fixed

- Demo mode: the rule bot kept driving the player's tank after returning to the menu. Reaching
  the menu now ends the demo (`Session` drops its pilot), Q leaves the demo from any screen, and
  the briefing and HUD say when a rule bot is driving. README GIF re-recorded with the notice.

### Changed

- README links the portfolio page (https://chri-loco.github.io/) with the other projects.

### Added

- M5 README and demo: the README headline and results come from `evals/results/*.json`, and
  `pnpm check-readme` (`scripts/check-readme.ts`, run by the tests and so by CI) fails when a
  number drifts, a results file is not linked, or the README says "TBD".
- Demo mode: `?demo[=level]&enemies=…` makes the game play itself, the Warden rule bot in the
  player's seat (`src/game/demo.ts`, `Session` pilot and `start`); `&capture` advances it frame by
  frame for recording.
- `pnpm gif` (`scripts/gif.ts`) records the README animation in headless Chromium (Playwright) and
  encodes it with the project's own GIF encoder (`scripts/gif-encoder.ts`: global palette, LZW,
  changed-box frames); `docs/media/demo.gif`, byte-identical across runs.
- README sections: the animation, a link that watches the game play itself, how to reproduce every
  number.

- M4 evaluation: `pnpm eval` measures the champions of three training seeds on 9 unseen test arenas
  (4 rule-bot tiers × 50 seeds = 1 800 matches each) with Wilson intervals, against idle, random
  and Warden baselines in the same role, and the ablations of the study
  (`evals/results/main.json`, `ablations.json`); `src/evolve/evaluation.ts` and `stats.ts`.
- The training study as data (`src/evolve/experiments.ts`): 3 main runs and 12 ablation groups
  × 3 seeds, run by `pnpm experiments` locally or by `.github/workflows/study.yml` on free GitHub
  Actions runners (one job per run, about 13 minutes for all 39).
- `pnpm difficulties`: Easy, Medium and Hard networks picked on validation from the main runs'
  snapshots, measured on test and in a network-vs-network round robin
  (`evals/results/difficulties.json`, `genomes/*.json`); `pnpm bench` measures ticks per second
  (`evals/results/throughput.json`).
- In the game, the menu's **Enemies** entry swaps the rule bots for the evolved networks at three
  difficulties (`src/game/opponents.ts`).
- A 33rd sensor, `traceMiss`: whether a shot at the opponent would end on an ally or the shooter if
  it missed (`traceShot` with `throughOpponents`).
- Curriculum rehearsal: from the Rover on, half of the matches against an earlier stage's bot
  (`--no-rehearsal` to turn it off).
- 8 more training duels, 4 more 3-network training team levels; validation grows to 8 arenas and the
  test set is a fresh one of 9 arenas.

### Changed

- Validation plays every rule-bot tier, not the Warden alone.
- A friendly kill costs −1.5 in the fitness (was −0.75); fitness weights are part of the run
  configuration.

- M3 neuroevolution: honest sensors for networks (`src/ai/sensors.ts`, 32 named inputs in seven
  groups: wall rays, self, opponent in line of sight with a fading memory, bounce-aware shot trace,
  ally, incoming bullet, mines; a test proves nothing leaks through walls), a deterministic MLP
  with a rational `tanh` (`src/ai/mlp.ts`), genome files `neuro-tanks-genome/1`
  (`src/ai/genome.ts`) and policies that drive tanks with rule bots or networks
  (`src/ai/policy.ts`).
- Training pipeline in `src/evolve/`: genetic algorithm with elitism, tournament selection,
  neuron-wise crossover and gaussian mutation; fitness from headless matches against rule bots
  standing in for the player (win, speed, draw, approach, friendly-kill and self-kill penalties);
  curriculum from an idle target to the Warden and then team levels; evaluation on every core with
  `worker_threads`; validation-picked champion; resumable checkpoints, history, progress log and
  champion snapshots in `data/runs/<run>/`.
- `pnpm train` (`scripts/train.ts`, `make train`): one progress line per generation with the ETA,
  printed and appended to `progress.log`; ablation flags (`--no-curriculum`, `--no-teams`,
  `--no-crossover`, `--disable`, `--population`, `--sigma`, …).
- 20 original 18 × 12 arenas with point-symmetric obstacles in separate `levels/train` (12),
  `levels/validation` (3) and `levels/test` (5) sets, duels and team levels.
- `castRay` takes an optional predicate for what stops the ray.
- M2 playable game: rule bots in `src/ai/` in four tiers (sentry, rover, lancer, warden) plus idle
  and random baselines, with line-of-sight perception and a fading memory, BFS path fields, lead
  aiming, bank-shot search, per-bullet dodge chance, mine escape and placement rules, and no shot
  when the traced path meets an ally or the shooter first. Sanity tests on a mirrored arena:
  stronger tiers beat weaker ones, an idle tank never wins, neither side has an edge.
- The browser game in `src/game/`: 12 original campaign levels (`levels/campaign/`), procedural
  Canvas renderer, effects (sparks, blast rings, scorch marks), HUD, title menu with level select,
  session with briefings, pause, lives, retries and victory, keyboard and mouse input, fixed-step
  60 Hz loop.
- The engine's determinism lint rules now also cover `src/ai/`.
- M1 engine (`src/engine/`): deterministic 60 Hz simulation with own trigonometry, levels as
  validated JSON (walls, ditches, crates), six chassis, world-frame tank movement with circle
  collisions, bouncing bullets with per-chassis bounce limits, mines (arming, proximity, fuse,
  chained blasts that clear crates), friendly fire with kill attribution (enemy, friendly, self),
  simultaneous hit resolution with swept bullet clashes, 64-bit state hash, match runner with
  pluggable controllers, replays verified by hash, grid raycasts, line of sight and bounce-aware
  shot traces. A random 453-tick match has a pinned final hash checked on Windows and Linux.
- M0 scaffolding: pnpm 12 project (Node 26 LTS running TypeScript natively), TypeScript 6 strict,
  Vite build, placeholder title screen on a Canvas (`src/game/main.ts`), seeded deterministic RNG
  for the engine (`src/engine/rng.ts`, sfc32, golden values pinned in the tests).
- Tooling: ESLint `typescript-eslint` strict-type-checked + `eslint-plugin-jsdoc` TSDoc mode on
  every declaration, engine-only bans on nondeterministic APIs, Prettier, dependency-cruiser layer
  rules, Vitest with 100% v8 coverage thresholds.
- `tests/conventions.test.ts`: test mirror, every module referenced in `docs/`, engine purity scan,
  TSDoc on every declaration (compiler API), dependency-cruiser with zero violations.
- GitHub Actions CI (typecheck, lint, layer rules, tests, build) and GitHub Pages deploy on `main`.
- `CLAUDE.md`, Claude Code hooks (ESLint + Prettier on edit, Vitest on stop) and skills (`/finish`,
  `/uat`), `Makefile`.
- `docs/`: plan and discussion log, architecture, development, design decisions, roadmap, UAT.
