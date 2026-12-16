# Plan and discussion log

Living document: the plan of record for neuro-tanks and a dated log of what was agreed in
conversation. When something here changes, the log says when and why. Code starts only when the
owner says so.

## The project in plain words

- A browser game: you drive a tank seen from above, in an arena split into rooms by walls.
  WASD moves, the mouse aims, click fires, space drops a mine. Destroy every enemy tank to clear the
  level; 10+ original levels in sequence.
- Bullets bounce off walls a limited number of times (bank shots, and you can hit yourself). Mines
  explode after a timer or when a tank comes close.
- **The player is always the human.** The **enemies** are tanks driven either by hand-written rules
  (4 skill tiers) or by small neural networks.
- The neural enemies are not programmed: they are **evolved**. During training (headless, fast, on
  the CPU) a population of networks fights a **rule bot that stands in for the human player**; the
  best networks are bred and mutated, generation after generation, against stand-ins of increasing
  skill (curriculum). In the game, the human takes the stand-in's place.
- **Enemies are a team, and friendly fire is on**: a bullet or a mine hurts anyone, allies included.
  The networks must learn to kill the player and not their teammates (see "Friendly fire" below).
- In the game you pick the neural difficulty: networks from early, middle and late generations.
- What the project measures: the evolved enemies' win rate against the rule bots, on levels never
  seen in training, with confidence intervals, several seeds and stated limits.

## Status

| Date       | State                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-15 | Public repo `chri-loco/neuro-tanks` created (topics set, Pages from Actions), empty `chore: initial commit` on `main`. Node 26.15 LTS + pnpm 12.29 (store `D:\Cache\pnpm\store`).                                                                                                                                                                                                                          |
| 2026-12-15 | **M0 scaffolding** done on `feature/m0-scaffolding`: configs, conventions test, RNG, placeholder page, CI + Pages, CLAUDE.md, hooks and skills, docs. Next: M1 engine.                                                                                                                                                                                                                                     |
| 2026-12-15 | **M1 engine** done on `feature/m1-engine`: deterministic simulation, friendly fire, simultaneous hits, replays with a pinned hash; ~290k ticks/s per core (150k with 8 rays per tank). Next: M2 playable game.                                                                                                                                                                                             |
| 2026-12-15 | **M2 playable game** done on `feature/m2-playable`: rule bots in 4 tiers + idle/random baselines (honest perception, friendly-fire discipline), 12 original campaign levels, Canvas renderer, input, HUD, menu, session with lives, fixed-step loop. Bot matches run at ~350k ticks/s (1 core, 2 tanks). Next: M3 neuroevolution.                                                                          |
| 2026-12-15 | **M3 neuroevolution** done on `feature/m3-neuroevolution`: 32 honest sensors, MLP 32→16→5, GA, fitness vs rule bots, curriculum to Warden + team levels, worker pool on 4 cores, resumable checkpoints, `pnpm train` with progress in `progress.log`; 20 train/validation/test arenas. Measured on 4 cores: 1.2–2.2 s per generation (64 networks × 8–16 matches), 46–57k ticks/s per core. Next: M4 eval. |
| 2026-12-15 | **M4 eval** done on `feature/m4-eval`: on 9 unseen test arenas (1 800 matches each) the three seeds' champions win 54.2%, 49.0%, 37.1% (Warden bot 59.5%, random 5.7%, idle 0.5%), 0.04–0.14 allies destroyed per team match; ablations, difficulties (Easy 36.8% < Medium 44.8% < Hard 54.2% vs bots), throughput. Study on GitHub Actions. Next: M5 README and demo.                                     |
| 2026-12-15 | **M5 README and demo** done on `feature/m5-readme`: measured headline (best network 54.2% on unseen arenas vs 59.5% for the Warden bot), every README number checked against `evals/results` by `pnpm check-readme` in CI, demo mode `?demo`, GIF recorded in headless Chromium with an own encoder. Roadmap complete.                                                                                     |
| 2026-12-16 | **M6 sound** done on `feature/m6-audio`: every sound synthesized with the Web Audio API (no audio files): original title theme in the menu from the first gesture, menu clicks, engines following speed, shots, bounces, mines, explosions, end-of-level jingles, M to mute (remembered).                                                                                                                  |

## Toolchain decisions

- TypeScript **6.0.x**, not 7 (native port): typescript-eslint supports `<6.1`, and the conventions
  test uses the TS compiler API.
- Node runs `.ts` directly (native type stripping): `erasableSyntaxOnly`, `allowImportingTsExtensions`,
  `noEmit`, imports with `.ts` extension. No tsx/ts-node. Vite builds the browser bundle.
- `eslint-plugin-tsdoc` dropped (it pins an old typescript-eslint); TSDoc is enforced by
  eslint-plugin-jsdoc `flat/recommended-typescript-error` + `require-jsdoc` on functions, methods,
  classes, const arrows, interfaces and types (`publicOnly: false`) + hyphen before param descriptions.
- Node 26 LTS (24.14 was below eslint-plugin-jsdoc's minimum); corepack installed from npm (Node 26
  no longer bundles it).

## Repo layout

`src/{engine,ai,evolve,game}`, `scripts/{train,eval,check-readme}.ts`, `tests/` mirror
(`src/engine/x.ts → tests/engine/x.test.ts`), `levels/{train,validation,test}/*.json`, `genomes/*.json`,
`evals/results/*.json`, `docs/`; `data/` and `.cache/` gitignored. Config: `tsconfig.json`,
`vite.config.ts` (`base: './'`), `vitest.config.ts` (v8 coverage, thresholds 100 on `src` + `scripts`),
`eslint.config.js`, `.prettierrc.json`, `.dependency-cruiser.cjs`, `Makefile`, `.github/workflows/ci.yml`.

## Rules enforced by tests (`tests/conventions.test.ts` and friends)

1. dependency-cruiser, zero violations: engine imports only engine; ai → engine; evolve → engine, ai,
   Node; game → engine, ai, JSON data (no Node builtins, no evolve); scripts never import game; no cycles.
2. Test mirror for every `src/**/*.ts` and `scripts/*.ts`.
3. Every module path mentioned in `docs/**/*.md`.
4. Engine purity: no `Math.random`, `Date`, `performance`, `window`, `document`, `process`; trig only
   through the engine's own deterministic math (also ESLint `no-restricted-*` on `src/engine/**`).
5. TSDoc on every function, class and method (TS compiler API walk; ESLint does the same in CI).
6. Determinism: same seed + same inputs → same state hash, plus a pinned golden hash so Windows and
   Linux CI must agree.

- Only allowed coverage exclusion: `/* v8 ignore next */` on `if (import.meta.main)` / worker entry lines.

## Milestones

One `feature/m<n>-<slug>` branch each, one Conventional Commit, `merge --no-ff`, push `main`,
`gh run watch` until green.

- **M0 scaffolding**: configs above, `index.html` + placeholder `src/game/main.ts` (canvas title),
  `src/engine/rng.ts` (seeded RNG), CLAUDE.md, `.claude/settings.json` (Node hooks: ESLint on the
  edited `.ts`, Vitest at the end of a turn when code changed), skills `finish` and `uat` adapted to
  pnpm, docs, CHANGELOG, CI (lint, typecheck, depcruise, tests with coverage, build) and a Pages
  deploy job on `main`.
- **M1 engine**: tile arena (wall / ditch that blocks tanks only / crate destroyed by mines), circle
  tanks with **teams**, world-frame movement + turret turn rate, bullets with bounces and a max
  bounce count, bullet–bullet and bullet–mine hits, mines (arming, proximity, timer, chained blasts,
  crates). **Friendly fire on**: bullets and blasts hit every tank, allies and the shooter included;
  every kill records killer, victim and teams. Hits resolved simultaneously within a tick. Fixed
  60 Hz tick, seeded RNG in the state, FNV-1a state hash, levels as JSON, replay (seed + action log).
- **M2 playable game**: Canvas renderer (own look: dark navy floor, cyan walls, amber player; no
  names or colours from existing games), WASD / mouse / click / space / pause, HUD, menu, 10+
  original levels, rule bots in 4 tiers (Sentry, Rover, Lancer, Warden: static → patrol → dodge +
  bank shots → + mines). **Rule bots hold fire when their shot trace would hit an ally.**
- **M3 neuroevolution**: grouped sensors (rays, opponent, allies, aim trace with bounces, incoming
  bullets, mines, cooldowns), MLP, GA (tournament, elitism, neuron-wise crossover, gaussian
  mutation), fitness from headless matches vs rule bots, curriculum (1v1 tiers 1→4, then team
  stages), `worker_threads` pool on all cores, resumable checkpoints in `data/runs/<run>/`,
  per-generation progress + ETA, runs in the background.
- **M4 eval**: win rate on `levels/test` only, Wilson 95% CI, ≥ 3 training seeds, baselines (idle,
  random, Warden in the same role), fitness curve, ablations, sims/s per core, **friendly kills per
  match** → `evals/results/*.json`; in-game neural enemies at 3 difficulties (champions from
  different generations) with a cross-play matrix.
- **M5 README + demo**: headline with measured numbers, demo link, GIF (Playwright frames + pure-JS
  GIF encoder), `scripts/check-readme.ts` in tests and CI, limits stated.

If training turns out slower than the estimate (~5 s per generation on 4 cores for 64 genomes × 8
matches), the owner is told at once with a measured number and an honest ETA.

## Friendly fire (agreed 2026-12-15)

Friendly fire stays on, and the networks must learn to avoid it.

- **Engine (M1)**: no team filter on hits; kill events carry killer and victim teams, so friendly
  kills and self-kills are countable.
- **Sensors (M3)**: nearest ally(ies) relative position; the aim trace (simulated shot with bounces)
  reports whether the shot would hit the player, an ally or the shooter itself.
- **Training (M3)**: the last curriculum stages put the network on a team (allies = rule bots or
  copies of itself) against the stand-in player, like the real levels.
- **Fitness (M3)**: killing an ally costs almost as much as dying; a self-kill counts as dying.
- **Measure (M4)**: friendly kills per match, with and without the team stages (ablation), next to
  the win rate.
- **Rule bots (M2)**: also check their shot trace for allies, so the classic enemies do not wipe each
  other out either.

## Ideas adopted from similar repos (research 2026-12-15)

Sources: Quarkgluonmixture/evoshooter-arena (TS, deterministic sim, neuroevolution, Vite, workers),
Mosab246/NeuroDrive-Lab (RL vs NEAT, unseen tracks, seeds), hardmaru/slimevolleygym (GA vs a fixed
baseline, self-play), victorqribeiro/aimAndShoot (browser neuroevolution shooter),
uber-research/deep-neuroevolution (simple GA).

1. **Train / validation / test levels**: the champion is picked on validation, the win rate is
   measured only on test. (NeuroDrive)
2. **Simultaneous resolution per tick** (no first-mover edge from tank order) + a **fairness test**:
   the same bot in both roles on a mirrored level → win share within 33–67% over seeds. (evoshooter)
3. **"Environment rewards competence" tests**: Warden beats Sentry, a shooter beats an idle bot, idle
   never wins; bot-vs-bot matches stay bit-identical when only network code changes. (evoshooter)
4. **Sensor schema**: every input index named, grouped and tagged; the opponent's position only with
   line of sight, plus a last-seen memory that fades (no seeing through walls); a leak test moves the
   hidden opponent behind a wall and asserts the opponent inputs do not change. (evoshooter)
5. **GA defaults that keep heredity**: small σ (≈ 0.05–0.1) with a low per-gene rate, neuron-wise
   crossover, elites kept; curves show population mean and champion. (evoshooter, aimAndShoot)
6. **Fitness against fixed rule bots, not co-evolution** (avoids the shared "everyone hides" blind
   spot evoshooter measured: 0% against its scripted bots after 40 generations); a draw scores below
   a win; firing is not rewarded by itself; idle and random policies reported as baselines.
7. **Extra ablations at equal compute** (same number of matches): curriculum vs strongest bot from
   the start (slimevolley), crossover on/off (deep-neuroevolution), team stages on/off (friendly
   fire), plus sensor groups, population size and σ.
8. **Cross-play matrix** of the 3 in-game neural difficulties: proves Easy < Medium < Hard instead of
   assuming it. (evoshooter)
9. Every number records command, seed, commit, date and hardware; negative results stay in the
   README limits and in "What didn't work". (NeuroDrive)

## Discussion log

| Date       | Topic                                    | Outcome                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-15 | Brief                                    | Third portfolio project: original top-down tank game, neuroevolved enemies, same method as job-radar adapted to TypeScript. Continuous mode once started.                                                                                                                                                                                                                                                                                                                                                                                          |
| 2026-12-15 | ~29k untracked files in VS Code          | They were `node_modules/` (installed before `.gitignore` existed). `.gitignore` added: git now sees 4 files.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-12-15 | Research on GitHub                       | No equivalent project; ideas adopted listed above.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2026-12-15 | Who is the network?                      | The player is the human. Networks are the enemies. In training a rule bot stands in for the player; in the game the human takes its place. Networks do not fight each other.                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-12-15 | Allies and friendly fire                 | Friendly fire stays on and is taken into account: team training stages, ally sensors, fitness penalty, friendly-kill metric.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-12-15 | Working mode                             | No Claude Code plan mode (it asks approval for every command); the plan lives in this file. No code until the owner says go.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-12-15 | Rust?                                    | Rust (installed, 1.100) could run the engine as WebAssembly. Default chosen (no answer needed to start): TypeScript first; after M3, if measured sims/s make training too slow, add a Rust/WASM engine milestone with the TS engine as reference and an identical-hash test.                                                                                                                                                                                                                                                                       |
| 2026-12-15 | Go-ahead                                 | Owner said "iniziamo": M0 started, continuous mode through M5.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-12-15 | Engine speed vs Rust                     | Measured ~290k ticks/s per core: a generation is estimated at 1–2 s on 4 cores, so no Rust/WASM milestone for now; re-measured in M3 with real sensors.                                                                                                                                                                                                                                                                                                                                                                                            |
| 2026-12-15 | M2 rule bots                             | Bots see only in line of sight plus a fading memory, like the networks will; they hold fire when the shot trace meets an ally first. Tier order checked by tests on a mirrored arena (stronger beats weaker, idle never wins, no side advantage).                                                                                                                                                                                                                                                                                                  |
| 2026-12-15 | M2 campaign                              | 12 original 24 × 16 levels for the game only; training, validation and test arenas for the networks come in M3/M4 and stay separate from the campaign.                                                                                                                                                                                                                                                                                                                                                                                             |
| 2026-12-15 | Training on a weak PC?                   | Owner asked where the networks would train. Answer: on this PC; the network is tiny (≈600 weights), the cost is the simulation. Measured before writing the loop: ~57k ticks/s per core with network sensors, estimate 2–3 s per generation. Free fallback if ever needed: GitHub Actions runners (public repo).                                                                                                                                                                                                                                   |
| 2026-12-15 | Will the networks be dumb?               | Cannot be promised; it is measured: win rate on unseen test levels vs each bot, with confidence intervals, against random and Warden-in-the-same-role baselines (M4). If they lose, the README says so.                                                                                                                                                                                                                                                                                                                                            |
| 2026-12-15 | Following long runs                      | Owner wants to always know where a run is. Runs go in the background and write one line per generation with the ETA to `data/runs/<run>/progress.log`, read on demand.                                                                                                                                                                                                                                                                                                                                                                             |
| 2026-12-15 | First M3 runs (development, not results) | `pnpm train -- --run seed-1` (8 matches per network): 200 generations in ~4 min, last curriculum stage at gen 88, best validation 46% wins vs Warden (24 matches). `--matches 16 --generations 500`: last stage only at gen 267 (fewer lucky advances), best validation 58% wins vs Warden at gen 370. Validation is noisy and the best of many is optimistic: the README will use only M4 test-level numbers. M4 picks the training budget.                                                                                                       |
| 2026-12-15 | Friendly fire on validation              | The M3 champion destroyed 0.42 allies per 3-network validation match. A −1.5 penalty plus 4 more training team levels did not help (0.46). Diagnosis: it never fired knowingly at an ally; misses and bounces killed them. A 33rd honest sensor `traceMiss` cut it to 0.18, then rehearsal to 0.01–0.10 on validation, 0.04–0.14 on test.                                                                                                                                                                                                          |
| 2026-12-15 | Forgetting the weak bots                 | Without rehearsal the champion drew 71% of validation matches against the Sentry (it stopped seeking a turret that never moves); validation against the Warden alone hid it. Fixed with rehearsal and validation against every tier; `no-rehearsal` is now an ablation.                                                                                                                                                                                                                                                                            |
| 2026-12-15 | Study on GitHub Actions                  | Owner asked whether a cloud machine would be faster. Colab would not help (CPU-bound simulation, 2 free vCPUs). GitHub Actions runners are free for a public repo: one job per run, ~13 min for 39 runs against ~3 h on the laptop (i7-7500U, 2 physical cores). Owner agreed to a temporary `study/m4` branch on the public repo, deleted after the study. A run trained there and on the laptop gave bit-identical weights.                                                                                                                      |
| 2026-12-15 | Test set replaced once (disclosure)      | During M3 development the first champion was peeked at on the test levels (46%). In M4 the first full measurement on test gave 28% (Warden bot 53%) and exposed noisy champion selection (3 validation arenas). Owner chose an improvement round: the 5 old test arenas joined validation (8 in all), 8 training duels were added, 9 new test arenas were generated and measured once (46.8% mean). The README states this. Result files of M4 record the base commit 9711372: they were produced from the working tree that became the M4 commit. |
| 2026-12-15 | One commit per milestone                 | Owner asked why files pile up without commits. Answer: CLAUDE.md asks for one commit per milestone; offered local step commits squashed at merge from M5 on, pending the owner's choice.                                                                                                                                                                                                                                                                                                                                                           |
| 2026-12-15 | Track as you go                          | Owner: "traccia queste info via via". From M5 on: each step is logged here when it happens and committed locally on the feature branch; the WIP commits are squashed into the one milestone commit at merge (CLAUDE.md and `/finish` updated).                                                                                                                                                                                                                                                                                                     |
| 2026-12-15 | M5 step 1: README check                  | `scripts/check-readme.ts` renders 23 README phrases (headline, results table, seeds, ablations, difficulties, throughput) from `evals/results/*.json` and fails on drift, unlinked result files or "TBD"; its test runs it on the real README, so CI enforces it. README rewritten with the measured headline and limits. Playwright 1.66 added (browsers in `D:\Cache\ms-playwright`) for the GIF step.                                                                                                                                           |
| 2026-12-15 | M5 step 2: demo mode                     | `?demo[=level]&enemies=…` makes the game play itself: the Warden rule bot drives the player's tank (`Session` takes an optional pilot policy and a public `start`). `&capture` stops the real-time loop and exposes `window.neuroTanksCapture.advance(ticks)`, so the GIF is recorded frame by frame and identically on every run.                                                                                                                                                                                                                 |
| 2026-12-15 | M5 step 3: README GIF                    | `pnpm gif` serves the game with Vite, opens `?demo=3&enemies=hard&capture` in headless Chromium, advances 3 ticks per frame and encodes with `scripts/gif-encoder.ts` (own palette + LZW + changed-box frames): 258 frames, 755 KiB, byte-identical on a second run. Level 3 chosen because the networks win there (level 7: Warden wins; level 9: Warden self-kill). CI installs `chromium-headless-shell` for the real-browser test.                                                                                                             |
| 2026-12-15 | M5 step 4: README                        | GIF at the top, a "watch it play itself" link (`?demo=3`), a "Reproduce the numbers" section (train, experiments, eval, difficulties, bench, check-readme, gif, study on GitHub Actions), architecture with `scripts/`. No estimate without a results file in the README ("hours on a laptop", not "~3 h").                                                                                                                                                                                                                                        |
| 2026-12-15 | Demo kept driving after the menu         | Owner: the demo stays automatic after the menu. Fix on `feature/fix-demo-menu`: reaching the menu drops the pilot, Q works from any demo screen, briefing and HUD show a demo notice; GIF re-recorded.                                                                                                                                                                                                                                                                                                                                             |
| 2026-12-15 | Portfolio                                | Owner asked for a portfolio on GitHub Pages linking the three repositories. New public repo `chri-loco/chri-loco.github.io` (https://chri-loco.github.io/): one static page, every number carries the README phrase it comes from and a weekly workflow fails when a project README changes it; the copied GIFs are checked byte for byte. Repository homepages now point to the portfolio (neuro-tanks: to its demo).                                                                                                                             |
| 2026-12-16 | M6 sound                                 | Owner asked for a sound on every key, a royalty-free heroic tune at the start, tank, shot and mine sounds, and victory/defeat sounds. All synthesized with the Web Audio API (no files, nothing to license); the theme is an original eight-bar march in D major written in `src/game/music.ts`. Browsers allow audio only after a gesture, so the theme starts at the first key or click in the menu. M mutes.                                                                                                                                    |
