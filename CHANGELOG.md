# Changelog

All notable changes to this project are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning: [SemVer](https://semver.org/).

## [Unreleased]

### Added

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
