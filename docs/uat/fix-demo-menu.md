# UAT — Demo hands the tank back at the menu

## 1. What changed

In demo mode (`?demo`) the rule bot used to keep driving the player's tank after a return to the
menu. Now Q leaves the demo from any screen; reaching the menu, by Q or at the end of the run, ends the demo,
and the next run from the menu is played by the human. The briefing and the HUD say when a rule bot
is driving.

## 2. Prerequisites

- Tools: Node 26, pnpm (corepack), a desktop browser
- Setup: `pnpm install`
- Start: `pnpm dev`, then open http://localhost:5173/?demo=3 (or, after the push,
  https://chri-loco.github.io/neuro-tanks/?demo=3)

## 3. Scenarios

| #   | Type       | Action (exact)                                                            | Expected result (verifiable)                                                                                                             | ✅/❌ |
| --- | ---------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 1   | Happy path | Open `?demo=3` and wait                                                   | Briefing "LEVEL 3" with the line "Demo: a rule bot drives your tank. Q for the menu, then play yourself"; the amber tank moves by itself |       |
| 2   | Happy path | During play, look at the bottom-right of the HUD                          | It reads "DEMO · a rule bot drives your tank · Q menu, then play" in cyan instead of the controls                                        |       |
| 3   | Happy path | Press Q while the tanks are fighting                                      | The title menu appears at once                                                                                                           |       |
| 4   | Regression | From that menu press Enter, then WASD after the briefing                  | The briefing says "Click or press Enter to start"; the amber tank only moves with WASD; the HUD shows the controls again                 |       |
| 5   | Edge case  | Open `?demo=3`, press P (pause), then Q                                   | Back to the menu; the next run is the human's (as in 4)                                                                                  |       |
| 6   | Edge case  | Open `?demo=3` and let it run until "DESTROYED" / "GAME OVER", then click | At the menu the demo is over; a new run is the human's                                                                                   |       |
| 7   | Error case | Open http://localhost:5173/ (no `?demo`) and press Q in the menu          | Nothing happens; no demo notice anywhere                                                                                                 |       |
| 8   | Regression | `pnpm check`                                                              | typecheck, lint, depcruise green; 470 tests pass with 100% coverage                                                                      |       |
| 9   | Regression | `pnpm gif`                                                                | "wrote docs\media\demo.gif: 258 frames, 755 KiB, level defeated"; the first frame shows the demo line                                    |       |

## 4. Not covered / known limits

- Reloading a URL with `?demo` starts the demo again; there is no menu entry to resume it.
- Scenarios 1–7 need a human at the browser; the session tests cover the same paths with a
  scripted input.
