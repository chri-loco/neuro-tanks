# UAT — M3 Neuroevolution

## 1. What changed

Enemy networks can now be trained. `pnpm train` evolves small neural networks (32 sensor inputs →
16 → 5 actions) with a genetic algorithm, playing headless matches on every core against the rule
bots, which stand in for the human player. A curriculum walks from a target that never moves up to
the Warden and then to team levels, where copies of the same network must avoid shooting each
other. Each run prints one progress line per generation and keeps checkpoints, history and
champions in `data/runs/<run>/`. The game itself does not use the networks yet (that is M4).

## 2. Prerequisites

- Tools: Node 26 LTS, pnpm 12; a machine with several cores (4 used here).
- Setup: `pnpm install`.
- Nothing to start: everything below is run from a terminal in the repository.

## 3. Scenarios

| #   | Type          | Action (exact)                                                                                    | Expected result (verifiable)                                                                                                                               | ✅/❌ |
| --- | ------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 1   | Happy path    | `pnpm check`                                                                                      | typecheck, lint, depcruise (src + scripts) green; `375 passed`; coverage 100% statements, branches, functions, lines                                       | ✅    |
| 2   | Happy path    | `pnpm build`                                                                                      | Build succeeds; the game bundle does not grow with training code (no `src/evolve` in `dist/`)                                                              | ✅    |
| 3   | Honesty       | `pnpm exec vitest run tests/ai/sensors.test.ts -t "leaks nothing"`                                | 1 passed: a hidden opponent at three places behind a wall gives identical inputs, opponent group all zero                                                  | ✅    |
| 4   | Honesty       | `pnpm exec vitest run tests/ai/sensors.test.ts -t "bank shot"`                                    | 1 passed: a bank shot at a hidden opponent is reported only after it was seen there                                                                        | ✅    |
| 5   | Splits        | `pnpm exec vitest run tests/evolve/levels.test.ts`                                                | 3 passed: 12 / 3 / 5 levels in train / validation / test, no id in two sets, every spawn reachable, obstacles point-symmetric                              | ✅    |
| 6   | Resume        | `pnpm exec vitest run tests/evolve/trainer.test.ts -t "after a crash"`                            | 1 passed: a run interrupted at generation 3 and resumed gives the same records as a run that never stopped                                                 | ✅    |
| 7   | Parallel      | `pnpm exec vitest run tests/evolve/pool.test.ts`                                                  | 6 passed: worker threads give exactly the results of the main thread; a failing job or a crashing worker rejects the batch; stale replies are ignored      | ✅    |
| 8   | Real run      | `pnpm train -- --run uat --generations 10`                                                        | 1 "new run" line, then 10 lines `gen k/10 \| idle 1/6 \| …` with s/gen and ETA, validation at gen 5 and 10, a final "done:" line; exit code 0 (about 15 s) | ✅    |
| 9   | Progress file | While (8) runs, in a second terminal: `Get-Content data/runs/uat/progress.log -Wait` (PowerShell) | The same lines appear as they are printed                                                                                                                  | ✅    |
| 10  | Files         | `ls data/runs/uat` and `ls data/runs/uat/champions`                                               | `best.json`, `checkpoint.json`, `history.jsonl`, `progress.log`; `champions/gen-0010.json`                                                                 | ✅    |
| 11  | Resume        | `pnpm train -- --run uat --generations 12`                                                        | First line "resuming at generation 10", then `gen 11/12` and `gen 12/12`                                                                                   | ✅    |
| 12  | Edge case     | `pnpm train -- --run uat --seed 2`                                                                | `error: … holds a run with a different configuration; pick another --run name`; exit code 1                                                                | ✅    |
| 13  | Edge case     | `pnpm train -- --disable eyes`                                                                    | `error: --disable: unknown sensor group "eyes"` followed by the usage; exit code 2                                                                         | ✅    |
| 14  | Help          | `pnpm train -- --help`                                                                            | The option list (run, seed, generations, population, …, workers)                                                                                           | ✅    |
| 15  | Cores         | During (8), Task Manager → Performance → CPU                                                      | All logical cores busy                                                                                                                                     |       |

## 4. Regression

- [ ] `pnpm dev`: the game still starts from the title menu and plays level 1 as in M2.
- [ ] `pnpm exec vitest run tests/engine/replay.test.ts`: the golden replay hash is unchanged
      (`castRay` gained an optional parameter only).
- [ ] `pnpm exec vitest run tests/ai/bots.test.ts`: rule bots behave as in M2.

## 5. Cleanup

`Remove-Item -Recurse -Force data/runs/uat` (PowerShell) or `rm -rf data/runs/uat` (Git Bash).
