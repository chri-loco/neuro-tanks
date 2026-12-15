# UAT — M4 eval: measured win rates, ablations, in-game neural difficulties

## 1. What changed

The evolved networks are now measured on 9 test arenas they never saw (win rate with 95%
intervals, three training seeds, idle/random/Warden baselines, ablations, friendly kills), the
whole training study can run locally or on GitHub Actions, and the game menu offers the networks
as enemies at three difficulties (Easy, Medium, Hard).

## 2. Prerequisites

- Tools: Node 26, pnpm (corepack), `gh` CLI logged in (scenario 10 only), a desktop browser
- Setup: `pnpm install`
- Start: `pnpm dev`, then open http://localhost:5173 (game scenarios); every other scenario is a
  command in the repository root

## 3. Scenarios

| #   | Type       | Action (exact)                                                                                                                 | Expected result (verifiable)                                                                                                                                                                                                       | ✅/❌ |
| --- | ---------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 1   | Happy path | `pnpm check`                                                                                                                   | typecheck, lint, depcruise green; 432 tests pass; coverage 100% (exit code 0)                                                                                                                                                      |       |
| 2   | Happy path | Open `evals/results/main.json`                                                                                                 | `protocol.matchesPerPolicy` is `1800`, `protocol.testLevels` lists 9 `test-*` ids; `summary.overall.perSeed` is `[0.542, 0.49, 0.371]` (rounded); `baselines.warden.overall.wins.rate` ≈ `0.595`                                   |       |
| 3   | Happy path | `pnpm experiments -- --list`                                                                                                   | 39 lines: `main-s1`…`main-s3`, then `abl-<group>-s<seed>` for 12 groups including `abl-no-rehearsal-s1`                                                                                                                            |       |
| 4   | Happy path | `pnpm train -- --run uat-m4 --generations 3 --matches 2 --no-rehearsal` (about 30 s)                                           | 3 progress lines `gen 1/3 …` to `gen 3/3 …` ending with `done: 3 generations`; `data/runs/uat-m4/checkpoint.json` has `"rehearsal": false` in its config. Delete `data/runs/uat-m4` afterwards                                     |       |
| 5   | Happy path | In the browser: on the title menu press ↓ until **Enemies** is highlighted, press → three times, then select a level and start | The Enemies entry reads `Rule bots` → `Neural · Easy` → `Neural · Medium` → `Neural · Hard`; the level brief lists the enemies as `N × Neuro (Neural · Hard)`; in play the enemy tanks move and shoot on their own                 |       |
| 6   | Edge case  | On the Enemies entry, press → four times from `Rule bots`                                                                      | The value wraps around to `Rule bots`                                                                                                                                                                                              |       |
| 7   | Happy path | `pnpm bench -- --seconds 2` (about 10 s, nothing else running)                                                                 | Three lines (rule bots 1 thread, network 1 thread, network N threads) with ticks/s; `evals/results/throughput.json` rewritten with a `speedup` field. Restore the committed file with `git checkout evals/results/throughput.json` |       |
| 8   | Error case | `pnpm eval -- --only nothing`                                                                                                  | Exit code 2; prints `error: --only must be "main" or "ablations", got "nothing"` and the usage                                                                                                                                     |       |
| 9   | Error case | `pnpm eval -- --seeds 0`                                                                                                       | Exit code 2; prints `--seeds must be a positive integer, got "0"`                                                                                                                                                                  |       |
| 10  | Happy path | `gh run list --workflow study.yml --limit 3`                                                                                   | The study runs on `study/m4` are listed with conclusion `success` (the branch itself is deleted after the merge)                                                                                                                   |       |
| 11  | Happy path | Open `evals/results/difficulties.json`                                                                                         | `picked.easy/medium/hard` name a run and generation; `test.easy/medium/hard.overall.wins.rate` ≈ 0.368 / 0.448 / 0.542; `crossPlay.matchesPerPair` is 600                                                                          |       |
| 12  | Regression | In the browser: leave Enemies on `Rule bots` and play level 1                                                                  | The campaign plays as in M2: the brief lists rule-bot names (e.g. Sentry), not `Neuro`                                                                                                                                             |       |
| 13  | Regression | `pnpm test -- tests/engine/replay.test.ts`                                                                                     | Passes: the pinned golden state hash is unchanged (the engine's simulation did not change; `traceShot` only gained an option)                                                                                                      |       |

## 4. Not covered / known limits

- Re-running the full study (`pnpm experiments`, about 3 hours on a 4-thread laptop) and
  `pnpm eval` / `pnpm difficulties` (several minutes each) is not part of this checklist; the
  committed `evals/results/*.json` are the outputs of those runs. Training is deterministic, so a
  re-run reproduces the same champions.
- Result files record the base commit `9711372` as `commit`: they were produced from the working
  tree that became the M4 commit.
- The difficulty labels rest on the win rate against the rule bots; network against network, Easy
  beat Medium in the round robin.
- How strong the networks feel to a human player is not measured: rule bots stand in for the player.
