# UAT — M5 README and demo: measured headline, README check, demo mode, GIF

## 1. What changed

The README opens with measured numbers and an animation of the game playing itself; every number
in it is checked against `evals/results/*.json` by a script the tests run. The game has a demo
mode (`?demo`) where a rule bot plays in the player's seat, and `pnpm gif` re-records the
animation in a headless browser.

## 2. Prerequisites

- Tools: Node 26, pnpm (corepack), a desktop browser; headless Chromium for scenarios 6–7
  (`pnpm exec playwright install chromium-headless-shell`, already in `D:\Cache\ms-playwright` on
  the development machine)
- Setup: `pnpm install`
- Start: `pnpm dev`, then open the URLs below; the other scenarios are commands in the repository
  root

## 3. Scenarios

| #   | Type       | Action (exact)                                                                                                | Expected result (verifiable)                                                                                                                                                                                                      | ✅/❌ |
| --- | ---------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 1   | Happy path | `pnpm check`                                                                                                  | typecheck, lint, depcruise green; 467 tests pass; coverage 100% (exit code 0)                                                                                                                                                     |       |
| 2   | Happy path | `pnpm check-readme`                                                                                           | Prints `README in sync: 23 numbers checked against evals/results`, exit code 0                                                                                                                                                    |       |
| 3   | Error case | In `README.md` change `54.2% (51.9–56.5)` to `55.0% (51.9–56.5)`, run `pnpm check-readme`, then undo the edit | Exit code 1; prints `missing (from main.json): "Evolved network, seed 1 (generation 400) \| 54.2% (51.9–56.5) \| 49.3% \| 0.05"` and `README out of sync: 1 problem(s)`                                                           |       |
| 4   | Happy path | Open http://localhost:5173/?demo=3                                                                            | No menu: the level 3 briefing shows `Enemies: 2 × Neuro (Neural · Hard)`; after about 2.5 s the orange tank moves and fires by itself (keyboard and mouse do nothing to it); within ~10 s it is destroyed with `An enemy got you` |       |
| 5   | Edge case  | Open http://localhost:5173/?demo=99&enemies=godlike                                                           | Falls back to the defaults: level 1 briefing, `Neural · Hard` enemies, the game plays itself                                                                                                                                      |       |
| 6   | Happy path | `pnpm gif -- --out .cache/uat.gif` (about 10 s)                                                               | Prints `wrote .cache/uat.gif: 258 frames, 755 KiB, level defeated` (path separator may differ); the file opened in a browser shows the animation looping                                                                          |       |
| 7   | Regression | Compare the two files: `git hash-object .cache/uat.gif docs/media/demo.gif`                                   | The two hashes are identical (the recording is deterministic)                                                                                                                                                                     |       |
| 8   | Error case | `pnpm gif -- --width 0`                                                                                       | Exit code 2; prints `error: --width must be a positive integer, got "0"` and the usage                                                                                                                                            |       |
| 9   | Happy path | Open the README on GitHub (https://github.com/chri-loco/neuro-tanks)                                          | The headline quotes 54.2%, 59.5% and 5.7%; the GIF plays under it; the four result files are linked from the Results section; the "Watch it play itself" link opens the Pages demo in demo mode                                   |       |
| 10  | Regression | Open http://localhost:5173/ (no query)                                                                        | The title menu appears as before; Enter starts level 1 with the keyboard and mouse driving the player's tank                                                                                                                      |       |

## 4. Not covered / known limits

- The GIF shows one scene picked because the networks win it (level 3); against the bots the
  networks win about half of their matches, as the Results table says.
- In demo mode the rule bot keeps driving after a return to the menu: reload without `?demo` to
  play.
- `pnpm gif` needs headless Chromium; CI installs it for the one test that opens the real game.
