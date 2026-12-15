# Evaluation (M4)

How the numbers about the evolved networks are produced: which runs are trained, how a champion
is measured, which baselines it is compared with, what the ablations change, how fast the
simulation runs, and how the three in-game difficulties are chosen and checked. Every number lands
in `evals/results/*.json` together with the command, the commit, the date and the hardware that
produced it; the README only quotes those files.

```mermaid
flowchart LR
    Exp[pnpm experiments<br/>36 training runs] --> Runs[(data/runs/*)]
    Runs --> Eval[pnpm eval] --> Main[(main.json · ablations.json)]
    Runs --> Diff[pnpm difficulties] --> Genomes[(genomes/easy·medium·hard.json)]
    Diff --> DiffRes[(difficulties.json)]
    Bench[pnpm bench] --> Thr[(throughput.json)]
    Genomes --> Game[the game: Enemies menu entry]
```

## Re-running everything

```bash
pnpm experiments      # trains every run (about 3 hours on 4 cores); resumable, skips finished runs
pnpm eval             # main.json and ablations.json
pnpm difficulties     # genomes/{easy,medium,hard}.json and difficulties.json
pnpm bench            # throughput.json
```

Training is deterministic for a given Node version: the same commands give the same networks.

## The study — `src/evolve/experiments.ts`, `scripts/experiments.ts`

`experiments()` lists every training run as data (name, group, seed, generations, `pnpm train`
arguments, cost in matches):

- **Main runs** `main-s1`…`main-s3`: the configuration the game's networks come from, 500
  generations × 16 matches per network, seeds 1–3.
- **Ablations** `abl-<group>-s<seed>`: 200 generations × 8 matches (the `pnpm train` defaults), so
  twelve groups × three seeds fit in a few hours on one PC. `control` changes nothing; each other group
  changes one thing:

| Group            | Change                                           | Question it answers                             |
| ---------------- | ------------------------------------------------ | ----------------------------------------------- |
| `no-curriculum`  | Warden and team levels from the first generation | Does the curriculum help?                       |
| `no-rehearsal`   | Each stage against its own bot only              | Does rehearsing earlier bots stop forgetting?   |
| `no-crossover`   | Mutation only                                    | Does neuron-wise crossover help?                |
| `no-teams`       | Duels only in training                           | Do team stages teach friendly-fire restraint?   |
| `no-aim`         | Shot-trace sensors forced to 0                   | How much do the pre-digested aim inputs matter? |
| `no-threat`      | Incoming-bullet sensors forced to 0              | Does seeing bullets coming matter?              |
| `no-ally`        | Ally sensors forced to 0                         | Do allies need to know where allies are?        |
| `sigma-0.03`     | Mutation σ 0.03                                  | Too small a step?                               |
| `sigma-0.3`      | Mutation σ 0.3                                   | Too large a step?                               |
| `population-32`  | 32 networks × 400 generations                    | Smaller population at **equal compute**         |
| `population-128` | 128 networks × 100 generations                   | Larger population at **equal compute**          |

`pnpm experiments` trains the list in order through `pnpm train`'s own `main` (every core), skips a
run whose checkpoint already holds all its generations, resumes an interrupted one, and stops at the
first failure. It prints and appends one line per run to `data/runs/experiments.log`: start, done,
elapsed time and the ETA of the whole study (from the matches still to play). `--only <prefix>`
selects runs, `--list` prints them.

**On GitHub's runners.** `.github/workflows/study.yml` runs the same study for free on GitHub
Actions (public repository): a `list` job reads `--list`, then every run is a matrix job of its own
(`--only <name>`, 4 vCPU each, up to 20 in parallel) that uploads `data/runs/<name>`, with a
`runner.json` (CPU, cores, memory, Node, OS, commit), as the artifact `<name>`, kept 7 days. It
triggers on a push to a `study/**` branch or by hand (`workflow_dispatch`, optional prefix). The
whole study took 10 to 26 minutes there (13 for the final one), against about 3 hours on the 4-core
development PC. Training is deterministic, so where it runs does not change the result: the
`main-s1` champion trained on a Linux runner (AMD EPYC) and on the Windows PC had bit-identical
weights and the same 500-generation history, timings aside. Download with `gh run download <id> -D
data/runs` and evaluate locally.

## The protocol — `src/evolve/evaluation.ts`

`testSpecs` crosses every **test** level with every tier (`sentry`, `rover`, `lancer`, `warden`) and
`--seeds` seeds (50 by default, starting at `TEST_SEED` = 500 001, far from training and validation
seeds): 9 levels × 4 tiers × 50 = 1 800 matches per policy, the same for every policy. The test
levels are never used for training or for picking a champion.

- `playNetwork` plays one network through the scenarios on every worker thread (the scenarios are
  cut into jobs so each thread gets work) and returns the results in scenario order;
  `playPolicy` plays a rule policy in the calling thread.
- `summarize` counts wins, draws, losses, friendly kills and self kills per match, and gives the
  win rate with its 95% Wilson interval; `report` splits a policy's matches by tier and by duel /
  team level.
- `acrossSeeds` combines the champions of the three training seeds: the win rate of each, their
  mean and standard deviation (how much the result depends on the training seed), and the pooled
  rate over all their matches with its Wilson interval (how precisely it was measured).
- `curve` thins a run's history to every fifth generation for the fitness curves.

### Wilson intervals — `src/evolve/stats.ts`

A win rate is a binomial proportion; `wilson(successes, trials)` gives the 95% score interval,
which stays inside [0, 1] and does not collapse to zero width at 0% or 100% the way the textbook
normal approximation does. `mean` and `standardDeviation` (sample, n − 1) summarise the seeds.

## `pnpm eval` — `scripts/eval.ts`

Loads the champion of each run (`best.json`, picked on validation during training; a run that is
missing or unfinished stops the command with its name), then writes:

- `evals/results/main.json`: protocol, training configuration, each main champion's test report
  (overall, by tier, duels, teams), the across-seed summary, friendly kills per team match, the
  same scenarios played by three **baselines** in the networks' place (`idle`, `random`, and the
  `warden` rule bot on the same `neuro` chassis) and the training curves of the main runs;
- `evals/results/ablations.json`: for every ablation group, each champion's results and the
  across-seed summary.

Each file starts with a provenance block (`systemProvenance`: command, short commit hash from
`readCommit`, ISO date, Node version, CPU model, cores, OS). `--only main|ablations` writes one
file, `--workers` sets the threads.

## Simulation speed — `scripts/bench.ts`

`pnpm bench` measures ticks per second (one tick = one 1/60 s step of the whole world) on the test
levels against the Warden, each measurement running whole matches until `--seconds` (default 5)
are spent (`measure`): the Warden rule bot on one thread, a seeded random network on one thread
(the cost training pays: 33 sensors and a forward pass per tank per tick), and the same network on
every worker thread. `evals/results/throughput.json` holds the three rates, the per-thread rate,
the speed-up and the provenance.

`cores` in the provenance is the **logical** core count (Node cannot see physical cores). On the
development laptop (Intel i7-7500U: 2 physical cores, 4 hardware threads) the 4 threads gave only
about 1.45× one thread: two threads share each core, and the low-power chip lowers its clock under
all-core load. Per-thread rates measured there say little about a desktop or a cloud runner.

## The in-game difficulties — `src/evolve/difficulty.ts`, `scripts/difficulties.ts`

1. **Candidates**: every champion snapshot of the three main runs (`champions/gen-XXXX.json`, every
   10 generations) and each run's `best.json` (`snapshotsOf`).
2. **Scored on validation**: each candidate plays the validation levels against every tier
   (`--seeds`, default 10, per level and tier); its score is the overall win rate.
3. **Picked** (`pickDifficulties`): Hard is the best score; Medium and Easy are the candidates
   closest to 70% and 40% of Hard's score (`DIFFICULTY_TARGETS`), all three distinct; ties go to
   the earlier generation.
4. **Written** to `genomes/{easy,medium,hard}.json` with where they come from; the game bundles
   these files.
5. **Measured on test**: each one against every tier (`--test-seeds`, default 50), and a round robin
   between them (`crossPlay`) on the duel test levels, both sides on the `neuro` chassis, every
   seed played twice with the sides swapped so neither spawn gives an edge. `wins[i][j]` is the
   share of the matches between i and j won by i. Easy < Medium < Hard has to show in this matrix,
   not be assumed. It did not, in the M4 picks: against the rule bots the order holds (Easy
   36.8%, Medium 44.8%, Hard 54.2% on test), but head to head Easy beat Medium 38% to 8% and drew
   most matches against Hard. Strength against the stand-ins for the player is not transitive
   between networks, so the game's difficulty labels rest on the win rate against the bots.

Everything goes to `evals/results/difficulties.json`: protocol, every candidate's score, the picks,
the test reports and the matrix.

## In the game — `src/game/opponents.ts`

The title menu has an **Enemies** entry (A/D or ←/→): `Rule bots`, `Neural · Easy`,
`Neural · Medium`, `Neural · Hard`. `NETWORKS` holds the three bundled genomes, validated by
`parseGenome` when the module loads. In a neural mode every enemy spawn of the campaign level gets
the `neuro` chassis and its own copy of the network (`enemyController`), exactly as in training;
the briefing reads e.g. "3 × Neuro (Neural · Hard)". The campaign levels (24 × 16) are larger than
the training arenas (18 × 12) and were never used in training or evaluation, so how the networks
play there is not part of the measured results.

## The README check — `scripts/check-readme.ts`

Every number in the README is a **claim**: a phrase rendered from one result file with the README's
own wording (`CLAIMS`: the headline, each row of the results table, the seed spread, the ablations,
the difficulties, the throughput). `pnpm check-readme` loads `main.json`, `ablations.json`,
`difficulties.json` and `throughput.json`, normalises the README (blockquote markers dropped,
whitespace collapsed, so line wraps and table padding do not matter) and reports:

- a rendered phrase missing from the README: a number drifted after a re-run, or was typed by hand;
- a result file the README does not link (`(evals/results/<file>)`);
- a forbidden phrase (`TBD`, `work in progress`).

Exit code 0 when in sync, 1 when not, 2 on arguments or result files it cannot read or render (a
missing baseline, ablation group or difficulty names itself). Its test runs it on the real README
and results, so CI fails as soon as they disagree. After a new `pnpm eval`, update the README
phrases the check names, then run it again.
