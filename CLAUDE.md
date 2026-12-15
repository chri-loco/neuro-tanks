# CLAUDE.md

An original top-down tank game in the browser whose enemies are small neural networks (MLPs)
evolved by a hand-written genetic algorithm. The human is always the player; the enemies are
driven by rule bots or by evolved networks. Training runs headless in Node against rule bots that
stand in for the player. See `README.md`, `docs/plan.md` (plan of record + discussion log) and
`docs/roadmap.md`.

Talk to the user in **Italian**. All code, TSDoc, docs, CHANGELOG and UAT checklists are in **English**.

## Stack

- TypeScript 6.0 strict, Node 26 LTS running `.ts` directly (native type stripping:
  `erasableSyntaxOnly`, imports with the `.ts` extension; no tsx/ts-node), pnpm 12 via corepack.
- Browser: Vite build, Canvas 2D rendering, no game framework, procedural graphics only (no
  downloaded assets).
- No ML libraries, no GPU, no paid services: MLP forward pass and genetic algorithm are ours.
- Training: `worker_threads` over every core.
- Tooling: Vitest + v8 coverage (100% required), ESLint (`typescript-eslint` strict-type-checked +
  `eslint-plugin-jsdoc` TSDoc mode), Prettier, dependency-cruiser.
- Demo on GitHub Pages, deployed by GitHub Actions after the tests pass on `main`.

## Layers (`src/`)

| Layer     | Contains                                                                                                                      | May import                    |
| --------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `engine/` | Pure, **deterministic** simulation: world, tanks, bullets with bounces, mines, collisions, levels as data, replay, state hash | `engine` only                 |
| `ai/`     | Sensors, MLP forward pass, genome encoding, `Policy` interface, rule bots (baselines)                                         | `engine`                      |
| `evolve/` | Genetic algorithm, fitness, evaluation harness, checkpoints, worker pool (Node only)                                          | `engine`, `ai`, Node builtins |
| `game/`   | Browser: Canvas renderer, input, HUD, menus, champion genomes loaded from JSON                                                | `engine`, `ai`, JSON data     |

- `scripts/` (CLI: `train.ts`, `experiments.ts`, `eval.ts`, `difficulties.ts`, `bench.ts`,
  `check-readme.ts`, `gif.ts`, plus the `gif-encoder.ts` helper) may import `engine`, `ai`, `evolve`,
  never `game`. Nothing in `src/` imports `scripts/` or `tests/`.
- `.dependency-cruiser.cjs` encodes these rules; `pnpm depcruise` and `tests/conventions.test.ts`
  enforce them.

## Invariants (do not break)

- **The engine is deterministic.** No `Math.random`, `Date`, `performance`, DOM or Node APIs in
  `src/engine/`; randomness comes only from the seeded `Rng` held in the state; fixed timestep;
  no `Math.sin/cos/atan2/exp/pow/...` or `**` (not bit-identical across JS engines): use the
  engine's own math. Same seed + same inputs → same state hash, on every OS and browser
  (a pinned golden hash in the tests).
- **Friendly fire is on.** Bullets and mine blasts hit every tank, allies and the shooter
  included; kill events record killer and victim teams. Networks learn to avoid it; it is never
  "fixed" by filtering hits by team.
- **Hits within a tick are resolved simultaneously**: tank order never gives a first-mover edge.
- **Sensors are honest**: a network sees the opponent only with line of sight (plus a fading
  last-seen memory); a test proves nothing leaks through walls.
- **Train / validation / test levels are separate.** Champions are picked on validation; win rates
  are measured only on test levels, never seen in training.
- **The game is original**: names, graphics, levels, colours and texts are ours; no reference to
  existing games or trademarks in code, assets or docs.

## Autonomy

Do **everything** yourself; never hand a step back to the user. Install missing tools (`winget`,
`corepack`, `npm i -g` for global CLIs), run training and evals in the background with progress
printed, fix the environment, run every check. Only when an action physically needs the user
(UAC prompt, reboot, account login, a decision only they can make) launch it yourself and tell them
the single action required. Windows machine, no GPU: commands must work in PowerShell and Git Bash.

**Continuous mode:** work through the whole roadmap without stopping to ask. After a milestone is
merged, pushed and green in CI, immediately branch the next one and continue, until every roadmap
item is done. Stop only for: a genuine doubt with no sensible default, spending money, or an action
that physically needs the user. Otherwise decide, record the decision and its trade-off in
`docs/design-decisions.md`, log it in `docs/plan.md`, and keep going.

**Measure, don't claim:** every number in the README comes from a re-runnable script whose output is
saved in `evals/results/*.json`, and `scripts/check-readme.ts` re-renders each one in the tests.
State the limits (sample sizes, seeds, confidence intervals, hardware). If a training run or eval
is slower than expected, tell the user at once with an honest estimate.

## Hard rules

- Packages only via pnpm (`package.json` + `pnpm-lock.yaml`). Never npm/yarn in the project.
- **Programs on C:, data on D:**: pnpm store `D:\Cache\pnpm\store`, corepack `D:\Cache\corepack`,
  npm cache `D:\Cache\npm`; training checkpoints and runs in `data/`, caches in `.cache/` (both
  gitignored). Never default a path to the user profile on C:.
- No secrets are needed. If one ever is: only in `.env` (gitignored), never read or printed.
- TSDoc on **every** function, method, class, const arrow function, interface and type alias in
  `src/` and `scripts/`, private and nested ones included: a description, `@param name - ...` for
  each parameter, `@returns` when something is returned, `@throws` when it throws. Enforced by
  ESLint (`eslint-plugin-jsdoc`) and `tests/conventions.test.ts`.
- No `any`, no non-null assertions, no `@ts-ignore`. The only coverage exclusion allowed is
  `/* v8 ignore next */` on a process entry line (`if (import.meta.main)`, worker bootstrap).

## Documentation (`docs/`)

- Every module in `src/` and `scripts/` is described, by its path, in a page under `docs/`
  (`architecture.md`, `development.md`, `features/<name>.md`). `tests/conventions.test.ts` fails on
  an undocumented module.
- Document the **logic**: what it does, why, inputs/outputs, failure modes. Not a copy of the code.
- Create the page when you create the module; update it in the same commit when behaviour changes.
- New feature → new `docs/features/<name>.md`, linked from `docs/README.md`.
- Decisions → `docs/design-decisions.md` (decision / why / trade-off, plus "What didn't work").
- `docs/plan.md`: plan of record and dated discussion log; update Status at every milestone and log
  what was agreed with the user.
- README: headline sentence with measured numbers, problem → solution → measured table, Results
  with a link to the details of every number, demo link, limits. Never "TBD" or "work in progress".

## Tests

- Mirror 1:1: `src/<layer>/<name>.ts` → `tests/<layer>/<name>.test.ts`; `scripts/<name>.ts` →
  `tests/scripts/<name>.test.ts`. Enforced by `tests/conventions.test.ts`.
- `engine/` and `ai/` tests are pure unit tests; `game/` tests use fakes (recording Canvas context)
  and jsdom; `evolve/` tests use small populations and short matches; scripts are tested through
  their exported `main(argv, deps)`.
- Coverage stays at 100% (lines, branches, functions, statements).

## Commands

```bash
pnpm install          # install deps (store on D:)
pnpm dev              # game on http://localhost:5173
pnpm build            # production build in dist/
pnpm typecheck        # tsc strict
pnpm lint             # ESLint + Prettier check
pnpm format           # Prettier write + ESLint fix
pnpm depcruise        # layer rules
pnpm test / test:cov  # Vitest / with 100% coverage
pnpm check            # typecheck + lint + depcruise + test:cov (what CI runs, plus build)
pnpm train / experiments / eval / difficulties / bench   # training and measurements (evals/results)
pnpm check-readme     # every README number against evals/results (also run by the tests)
pnpm gif              # record the README animation in headless Chromium
make help             # the same as make targets
```

## Workflow (every milestone)

```
git switch main  →  git switch -c feature/m<n>-<slug>
  → loop per step: write code → write/update mirrored tests → lint + tests green
      → log the step in docs/plan.md → local WIP commit on the feature branch
  → /finish: docs + CHANGELOG + /uat → squash the WIP commits into ONE commit → merge --no-ff
      into main → delete branch
  → git push origin main → `gh run watch` until CI (tests + Pages deploy) is green → next milestone
```

- One roadmap milestone at a time (`docs/roadmap.md`), on its own `feature/` branch. Never code on `main`.
- At **every** step write the tests yourself and run them. Never start the next step with red lint or tests.
- **Track as you go**: after every step, log decisions and measurements in `docs/plan.md` (and
  `docs/design-decisions.md`) and make a local WIP commit on the feature branch, so work is never
  left uncommitted for long.
- **Exactly one commit** per milestone on `main`'s history (the WIP commits are squashed with
  `git reset --soft main` before the final commit), Conventional Commits, e.g. `feat(engine): deterministic simulation with bouncing bullets and mines (M1)`.
  It ticks the roadmap and adds the `CHANGELOG.md` entry. Commit email: `328026305+chri-loco@users.noreply.github.com`.
- Merge into `main` with `git merge --no-ff`, re-run the tests on `main`, delete the branch. **No PRs.**
- After every merge, **push `main`** and confirm CI is green; if CI fails, fix on a new
  `feature/fix-...` branch. Feature branches stay local. Never force-push.
- Never commit `.env`, secrets, `data/`, `.cache/`, `dist/` or `coverage/`.
- Hooks in `.claude/settings.json` enforce this mechanically: ESLint + Prettier on every edited
  `.ts`/`.js` file, Vitest before ending a turn when code changed.

## Definition of Done

A task is done only when:

1. `pnpm check` (typecheck, lint, depcruise, tests with 100% coverage) and `pnpm build` are green.
2. The test mirror is respected for every touched file in `src/` and `scripts/`.
3. `docs/` describes every new or changed module; decisions are in `docs/design-decisions.md`;
   `docs/plan.md`, `README.md` and `CHANGELOG.md` (`Unreleased`) are updated when relevant.
4. A UAT checklist is produced with the `/uat` skill. Use `/finish` to run the whole closing checklist.
5. For a milestone: one commit on its `feature/` branch, merged `--no-ff` into `main`, pushed, CI green.
