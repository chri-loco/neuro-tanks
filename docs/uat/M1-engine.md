# UAT — M1 Engine

## 1. What changed

A deterministic simulation of the arena exists: levels load from JSON, tanks drive and collide,
bullets bounce off walls up to their chassis limit, mines arm, trigger and chain, friendly fire
destroys allies and shooters, and two tanks that shoot each other on the same tick both die. A
match can be stored as a replay and re-simulated to the same 64-bit state hash on any OS. Nothing
is rendered yet (M2).

## 2. Prerequisites

- Tools: Node 26 LTS, pnpm 12.
- Setup: `pnpm install`.
- Branch: `main` after the M1 merge.

## 3. Scenarios

| #   | Type        | Action (exact)                                                                                                      | Expected result (verifiable)                                                                                | ✅/❌ |
| --- | ----------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ----- |
| 1   | Happy path  | `pnpm check`                                                                                                        | typecheck, lint, depcruise green; `148 passed`; coverage 100% statements, branches, functions, lines        | ✅    |
| 2   | Determinism | `pnpm exec vitest run tests/engine/replay.test.ts -t "pinned final state"`                                          | 1 passed: the random 453-tick match ends with hash `4ba76de4983c6438` (same value in the Linux CI run)      | ✅    |
| 3   | Determinism | `pnpm exec vitest run tests/engine/replay.test.ts`                                                                  | 9 passed, including the JSON round trip and the tampered hash / tampered inputs that fail verification      | ✅    |
| 4   | Rules       | `pnpm exec vitest run tests/engine/world.test.ts -t "simultaneously"`                                               | 1 passed: two tanks firing at each other on the same tick die on the same tick, each credited with one kill | ✅    |
| 5   | Rules       | `pnpm exec vitest run tests/engine/combat.test.ts -t "friendly"`                                                    | 1 passed: one enemy kill, one friendly kill and one self kill credited to the same tank                     | ✅    |
| 6   | Edge case   | `pnpm exec vitest run tests/engine/projectiles.test.ts -t "inside a wall"`                                          | 1 passed: a tank against a wall spends its cooldown and fires no bullet                                     | ✅    |
| 7   | Error case  | `pnpm exec vitest run tests/engine/level.test.ts`                                                                   | 23 passed: 19 malformed levels rejected, each with a message naming the level and the position              | ✅    |
| 8   | Error case  | Add `export const s = Math.sin(1);` to `src/engine/math.ts`, run `pnpm exec eslint src/engine/math.ts`, then revert | `'Math.sin' is restricted from being used. Not bit-identical across JS engines` (no-restricted-properties)  | ✅    |
| 9   | Regression  | `pnpm build` then open `pnpm preview`                                                                               | The M0 title screen still renders                                                                           |       |

## 4. Not covered / known limits

- No rendering, controls or bots yet: the engine is exercised by tests and random drivers (M2).
- Bullets bounce axis by axis; near wall corners the bounce and the `traceShot` prediction can
  differ from a true circle (documented in `docs/features/engine.md`).
- Engine speed (~290k ticks/s per core, ~150k with 8 rays per tank) was measured with a scratch
  benchmark; the reproducible sims/s number comes with the eval scripts (M3/M4).
