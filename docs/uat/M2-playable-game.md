# UAT — M2 Playable game

## 1. What changed

The page is now a game: a title menu, a 12-level campaign of original arenas, your amber tank
driven with WASD and the mouse, and enemies driven by rule bots in four tiers (sentry, rover,
lancer, warden) that only know what they see and hold fire when an ally is in the way. Briefings,
pause, lives, retries, game over and victory screens frame the levels.

## 2. Prerequisites

- Tools: Node 26 LTS, pnpm 12, a desktop browser with a mouse.
- Setup: `pnpm install`.
- Start: `pnpm dev`, then open http://localhost:5173 (or the Pages demo
  https://chri-loco.github.io/neuro-tanks/ after the push).

## 3. Scenarios

| #   | Type          | Action (exact)                                                               | Expected result (verifiable)                                                                                                               | ✅/❌ |
| --- | ------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----- |
| 1   | Happy path    | `pnpm check`                                                                 | typecheck, lint, depcruise green; `267 passed`; coverage 100% statements, branches, functions, lines                                       | ✅    |
| 2   | Happy path    | `pnpm build`                                                                 | `dist/index.html` and one JS bundle of about 41 kB (14 kB gzip)                                                                            | ✅    |
| 3   | Bots          | `pnpm exec vitest run tests/ai/bots.test.ts -t "rank stronger"`              | 1 passed: rover > sentry, lancer > rover, warden > sentry in ≥ 75% of matches (both sides, 8 seeds each); warden > lancer in > 50%         | ✅    |
| 4   | Bots          | `pnpm exec vitest run tests/ai/bots.test.ts -t "does nothing"`               | 1 passed: an idle tank wins 0 matches against every tier                                                                                   | ✅    |
| 5   | Fairness      | `pnpm exec vitest run tests/ai/bots.test.ts -t "mirrored"`                   | 1 passed: warden vs warden and lancer vs lancer on the point-symmetric arena, each side wins between 1/3 and 2/3 of the decisive matches   | ✅    |
| 6   | Friendly fire | `pnpm exec vitest run tests/ai/bots.test.ts -t "an ally is first"`           | 1 passed: the same aimed shot is fired in the open and held when an ally stands on the traced path                                         | ✅    |
| 7   | Levels        | `pnpm exec vitest run tests/game/campaign.test.ts`                           | 5 passed: 12 files bundled in order, every level 24 × 16, every enemy spawn reachable by the player                                        | ✅    |
| 8   | In browser    | Open the page                                                                | Title "NEURO TANKS" in amber on a dark grid with a cyan frame; "▶ Start campaign" highlighted; three lines of controls at the bottom       |       |
| 9   | In browser    | Press Enter                                                                  | Level 1 "Boot Sequence" with a banner "LEVEL 1 / Enemies: 1 × Sentry"; after ~2.5 s (or a click) the banner disappears                     |       |
| 10  | In browser    | Hold W, then D; move the mouse around the tank; hold the left button         | The tank drives up then right and slides along walls; the barrel follows the pointer; bullets leave every ~0.3 s and bounce once off walls |       |
| 11  | In browser    | Press Space twice, drive away for 2 s                                        | Two mines appear (grey light, then blinking red once armed); the HUD "MINES" dots go dark; a third press does nothing while two are down   |       |
| 12  | In browser    | Destroy the sentry                                                           | Orange blast and a dark scorch mark; "ENEMIES 0/1" turns cyan; a "CLEARED" banner, then the Level 2 briefing                               |       |
| 13  | Edge case     | During play press P, then Q                                                  | "PAUSED" banner and the bullets freeze; Q returns to the title menu                                                                        |       |
| 14  | Edge case     | In the menu press S, then D three times, then Enter                          | The second entry reads "◀ Level 4: Ditchwater ▶" and Enter starts level 4 directly                                                         |       |
| 15  | Error case    | Stand still in front of a sentry's line of fire until destroyed, three times | "DESTROYED" with "Lives left: 2", then 1; the third time "GAME OVER / Reached level N of 12"; Enter returns to the menu                    |       |
| 16  | Error case    | Stop three tiles from a wall, aim straight at it, click once                 | The bullet comes back and destroys your own tank; the banner says "Your own shot came back for you"                                        |       |
| 17  | Regression    | `pnpm exec vitest run tests/engine/replay.test.ts -t "pinned"`               | 1 passed: the M1 golden match still ends with hash `4ba76de4983c6438` (the engine did not change)                                          | ✅    |

## 4. Not covered / known limits

- Evolved enemies are not in the game yet (M3 trains them, M4 adds three neural difficulties).
- No sound, touch controls, gamepad or saved progress.
- Bots dodge only straight bullet paths and plan paths ignoring other tanks; two bots can briefly
  block each other in a one-tile corridor.
- The tier ranking is checked on one mirrored arena with a few seeds; the evaluation with
  confidence intervals comes in M4.
- The in-browser scenarios were checked during development in headless Chromium screenshots
  (menu, briefing, play, defeat banner); they still need a human run with a real mouse.
