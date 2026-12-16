# UAT — M6 sound and music

## 1. What changed

The game now has sound, all synthesized in the browser (no audio files): an original title theme
in the menu, menu clicks, engines that follow the tanks' speed, shots, bounces, mines, explosions,
and jingles for a cleared level, the campaign won, a defeat and game over. M switches the sound off
and on and is remembered.

## 2. Prerequisites

- Tools: Node 26, pnpm (corepack), a desktop browser with speakers or headphones
- Setup: `pnpm install`
- Start: `pnpm dev`, then open http://localhost:5173 (or, after the push,
  https://chri-loco.github.io/neuro-tanks/)

## 3. Scenarios

| #   | Type       | Action (exact)                                            | Expected result (verifiable)                                                                                                | ✅/❌ |
| --- | ---------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----- |
| 1   | Edge case  | Open the page and wait 5 s without touching anything      | Silence (browsers allow audio only after a gesture)                                                                         |       |
| 2   | Happy path | Press S in the menu                                       | A short blip, then the march theme starts and loops (about 16.6 s per loop)                                                 |       |
| 3   | Happy path | Press W, S, A, D in the menu                              | One blip per key                                                                                                            |       |
| 4   | Happy path | Press Enter                                               | Two rising notes; the theme fades out within a second; the briefing is silent                                               |       |
| 5   | Happy path | After the briefing, drive with D, then stop               | A low engine hum that rises while moving and settles to a quiet idle when stopped                                           |       |
| 6   | Happy path | Click to fire at a wall, then press Space                 | A shot crack, a ping at each bounce; a thunk for the mine, two short beeps a second later, then an explosion                |       |
| 7   | Happy path | Destroy every enemy of level 1                            | Explosion at each kill, then the short rising fanfare with "CLEARED"                                                        |       |
| 8   | Happy path | Let an enemy destroy you                                  | Explosion plus a falling wail, then the slow sliding "DESTROYED" jingle; after the last life a longer descent ("GAME OVER") |       |
| 9   | Happy path | Press M during play, then reload the page and press a key | Sound off at once; the HUD ends with "M sound on"; after the reload it stays off; M again brings it back ("M mute")         |       |
| 10  | Edge case  | Open http://localhost:5173/?demo=3 and press any key      | No theme (the demo starts past the menu); the effects and engines of the demo are heard                                     |       |
| 11  | Regression | `pnpm check`                                              | typecheck, lint, depcruise green; 515 tests pass with 100% coverage                                                         |       |
| 12  | Regression | `pnpm gif`                                                | "wrote docs\media\demo.gif: 258 frames, 755 KiB, level defeated" (the capture has no sound)                                 |       |
| 13  | Regression | `pnpm check-readme`                                       | "README in sync: 23 numbers checked against evals/results"                                                                  |       |

## 4. Not covered / known limits

- How it sounds is judged by ear: the tests check what is scheduled (timing, pitch, volume) on a
  recording fake, not the audio itself. A headless Chromium run confirmed that no audio context
  exists before the first key, that it runs after it, and that playing raises no error.
- No positional audio: enemy sounds have the same volume wherever they are.
- Rendered copies of the music (theme and jingles) can be produced from the dev server with an
  `OfflineAudioContext`; they are not part of the repository.
