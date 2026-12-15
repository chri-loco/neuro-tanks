# Changelog

All notable changes to this project are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning: [SemVer](https://semver.org/).

## [Unreleased]

### Added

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
