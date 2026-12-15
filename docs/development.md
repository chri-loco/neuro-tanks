# Development

## Setup

- Node 26 LTS (Node runs the `.ts` files directly) and pnpm 12 through corepack
  (`npm i -g corepack && corepack enable pnpm`; Node 26 no longer bundles corepack).
- Caches on D:, programs on C:: `COREPACK_HOME=D:\Cache\corepack`, `npm_config_cache=D:\Cache\npm`,
  pnpm `store-dir` = `D:\Cache\pnpm\store` (global pnpm config).
- `pnpm install`, then `pnpm dev` and open http://localhost:5173.

## Workflow per milestone

```
git switch main → git switch -c feature/m<n>-<slug>
  → per step: code → mirrored tests → lint + tests green
  → /finish: docs + CHANGELOG + /uat → one commit → merge --no-ff into main → delete branch
  → git push origin main → CI green (tests + Pages deploy) → next milestone
```

No pull requests; feature branches stay local. The rules live in `CLAUDE.md`; the plan of record
and the log of what was agreed live in [plan.md](plan.md).

## Quality gates

| Gate        | Command                     | Enforces                                                                                                                                                                                                                                                                                                                                                                       |
| ----------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Types       | `pnpm typecheck`            | `tsc` strict, plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `erasableSyntaxOnly` (Node strips types: no enums, no parameter properties, no namespaces)                                                                                                                                                                  |
| Lint        | `pnpm lint`                 | ESLint `typescript-eslint` strict-type-checked + stylistic; `eslint-plugin-jsdoc` in TSDoc mode with `require-jsdoc` on every function, method, class, const arrow, interface and type alias (`publicOnly: false`), a description, `@param name - ...`, `@returns`; on `src/engine/**` bans nondeterministic globals, `Math` transcendental functions and `**`; Prettier check |
| Layers      | `pnpm depcruise`            | Import rules between `engine`, `ai`, `evolve`, `game`, `scripts` ([architecture.md](architecture.md#layers))                                                                                                                                                                                                                                                                   |
| Tests       | `pnpm test:cov`             | Vitest, v8 coverage on `src/` and `scripts/`, **fails under 100%** (lines, branches, functions, statements)                                                                                                                                                                                                                                                                    |
| Conventions | `tests/conventions.test.ts` | Every module has its mirrored test file; every module is referenced in `docs/`; `src/engine` uses no forbidden API (scan without comments and strings); every declaration has a TSDoc description (TypeScript compiler API walk); dependency-cruiser reports zero violations. Each checker is itself tested on a bad sample                                                    |
| Build       | `pnpm build`                | Vite production build of the game in `dist/`                                                                                                                                                                                                                                                                                                                                   |

`pnpm check` runs typecheck, lint, depcruise and tests; `make test` adds the build.

## Training

`pnpm train -- --run <name>` (or `make train RUN=<name>`) evolves networks on every core; runs,
checkpoints and champions go to `data/runs/<name>/` (gitignored). A long run is launched in the
background and followed through `data/runs/<name>/progress.log`, one line per generation with the
ETA. Running the same command again resumes from the checkpoint. Options and file layout:
[features/neuroevolution.md](features/neuroevolution.md).

## Evaluation

`pnpm experiments` trains every run of the study (main runs and ablations, about 3 hours on 4
cores, resumable), `pnpm eval` measures the champions on the test levels, `pnpm difficulties`
picks the game's three networks, `pnpm bench` measures the simulation speed; each writes
`evals/results/*.json` with its provenance (`make study` runs all four). `pnpm check-readme`
checks that every number in the README is rendered from those files (the tests run it, so CI does
too). Details: [features/evaluation.md](features/evaluation.md).

## CI and the demo

`.github/workflows/ci.yml` runs on every push to `main` (and `feature/**`, which are never pushed
by policy): install with the frozen lockfile, typecheck, lint, depcruise, tests with coverage,
build. On `main` the `dist/` folder is uploaded as the Pages artifact and the `deploy` job
publishes it to https://chri-loco.github.io/neuro-tanks/. The Vite `base` is `./`, so the same build
works under the `/neuro-tanks/` sub-path and locally with `pnpm preview`.

## Tests layout

`tests/` mirrors the source tree 1:1: `src/<layer>/<name>.ts` → `tests/<layer>/<name>.test.ts`,
`scripts/<name>.ts` → `tests/scripts/<name>.test.ts`. Game tests run in jsdom
(`// @vitest-environment jsdom` on the first line) with a recording fake of the Canvas 2D context,
since jsdom has no canvas.

## TSDoc

Every function, method, class, const arrow function, interface and type alias has a comment with a
description, even private ones; parameters use the TSDoc hyphen and tags are separated from the
description by an empty line:

```ts
/**
 * Draw an integer index.
 *
 * @param n - Number of possible values; a positive integer.
 * @returns An integer in [0, n).
 * @throws RangeError if `n` is not a positive integer.
 */
```

## Claude Code hooks and skills

| File                             | Does                                                                                                                                                        |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.claude/settings.json`          | Permissions (pnpm, node, make, git, `gh run`; force-push and hard reset ask; `.env` unreadable) and the two hooks below                                     |
| `.claude/hooks/lint-on-edit.mjs` | `PostToolUse` on Write/Edit: runs ESLint and `prettier --check` on the edited `.ts`/`.js` file; exit code 2 sends the errors back so they are fixed at once |
| `.claude/hooks/test-on-stop.mjs` | `Stop`: when git shows changed code, config or data files, runs Vitest; a red suite blocks the end of the turn                                              |
| `.claude/skills/finish/SKILL.md` | `/finish`: branch sanity, test mirror, quality gates, docs, CHANGELOG, `/uat`, one commit, merge `--no-ff`, push, `gh run watch`                            |
| `.claude/skills/uat/SKILL.md`    | `/uat`: writes `docs/uat/<milestone>.md`, a checklist a human can run without reading the code                                                              |

## Make targets

`make help` lists them: `install`, `dev`, `build`, `preview`, `test` (everything CI runs), `lint`,
`format`, `typecheck`, `depcruise`.
