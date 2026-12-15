# Neuroevolution (M3)

The enemies of the game can be small neural networks instead of rule bots. Nobody writes their
behaviour: a genetic algorithm evolves the weights of a fixed-shape network by playing headless
matches against the rule bots, which stand in for the human player. This page describes every
part of that pipeline, from what a network perceives to the files a training run leaves behind.

```mermaid
flowchart LR
    Pop[population<br/>64 weight vectors] --> Eval[evaluate<br/>every core]
    Eval -->|MatchStats| Fit[fitness]
    Fit --> GA[selection · crossover · mutation]
    GA --> Pop
    Fit --> Cur{elites win ≥ 70%?}
    Cur -->|yes| Stage[next curriculum stage]
    Fit --> Val[best on validation levels] --> Best[(best.json)]
    Eval --> Log[(history.jsonl · progress.log · checkpoint.json)]
```

## What a network perceives — `src/ai/sensors.ts`

A network sees a fixed vector of 32 named inputs, in seven groups, each value scaled to about
[-1, 1]. `SENSORS` lists them in order; `groupOffset` gives where a group starts.

| Group      | Inputs | Meaning                                                                                                                                                                                                                                                  |
| ---------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rays`     | 8      | Closeness of the nearest tile that stops a tank (wall, ditch, crate), in 8 world directions: 0 = nothing within 320 units, 1 = touching. Uses `castRay` with `blocksTank`.                                                                               |
| `self`     | 4      | Turret direction (cos, sin), gun ready (cooldown over and a bullet slot free), share of mines in hand.                                                                                                                                                   |
| `opponent` | 6      | Nearest opponent **in line of sight**, else the last one seen while the 3 s memory lasts: visible flag, freshness, relative position, turret error toward it (sin, cos).                                                                                 |
| `aim`      | 4      | The engine's trace of a shot fired now, bounces included: it reaches an opponent the network may know about, an ally, or the shooter itself; plus `traceMiss`: the same shot, had it passed through every opponent, would end on an ally or the shooter. |
| `ally`     | 3      | Nearest living ally: present flag and relative position (allies always know where each other are).                                                                                                                                                       |
| `threat`   | 5      | The most urgent bullet on course (straight path, within 45 ticks): urgency, relative position, direction. Every bullet counts, own and allies' included: friendly fire is on.                                                                            |
| `mine`     | 3      | Push away from nearby mines (every mine, own included) and whether one of them is armed.                                                                                                                                                                 |

**Honesty.** The sensors never leak what the tank could not see. The opponent group is zero when
nothing is in sight and the memory has expired. The `aim` trace reports an opponent only if it is
visible, or if the shot passes near where it was last seen: a bank shot around a corner counts
only once the network has seen the target there. `traceMiss` ignores opponents altogether (it is
`traceShot` with `throughOpponents`), so it depends only on walls, allies and the shooter: it tells
the network that a missed or dodged shot would come back on its own side. `tests/ai/sensors.test.ts` moves a hidden
opponent to several places behind a wall and asserts the whole input vector does not change.

**Why pre-digested inputs.** The trace, the threat and the mine push are the same helpers the rule
bots use (`src/engine/trace.ts`, `src/ai/danger.ts`, `src/ai/perception.ts`). Giving them to the
network means it learns _decisions_ (when to fire, where to move, when to flee) instead of having
to rediscover bullet geometry with 600 weights.

`Senses` holds the memory of one tank in one match; disabled groups (ablations) are forced to zero
after reading.

## The network — `src/ai/mlp.ts`

A multilayer perceptron with a shape `{ inputs, hidden[], outputs }`; the default is 33 → 16 → 5
(613 parameters). Weights are one flat `Float64Array`, stored neuron by neuron: each neuron's bias,
then its incoming weights. `neuronSpans` returns the `[start, length]` of every neuron, which the
crossover uses to swap whole neurons.

The activation is a rational approximation of `tanh`, `x(27 + x²) / (27 + 9x²)`, clamped to ±1
beyond ±3 (error below 0.03). It uses only `+ - * /`, which are bit-identical on every JavaScript
engine, so a network gives the same outputs in Node and in every browser (the determinism rules of
`src/ai` forbid `Math.tanh`). `Mlp.forward` reuses its buffers: no allocation per tick.

## Genomes — `src/ai/genome.ts`

A genome is a shape plus its weights. `randomGenome` draws each layer uniformly in
±√(6 / (fan-in + fan-out)) (Xavier), so the first generation's outputs neither saturate nor vanish.
`genomeToJSON` / `parseGenome` read and write the file format `neuro-tanks-genome/1`
(`{ format, shape, weights, meta }`); parsing rejects a wrong tag, a non-integer shape, non-finite
weights or a weight count that does not match the shape (`GenomeError`). Champion files of runs use
this format, and the game will load it in M4.

## Policies — `src/ai/policy.ts`

A `Policy` creates a fresh `Controller` per tank and per match, so a rule bot's memory or a
network's senses never carry over. `rulePolicy(brain)` wraps a rule bot; `neuralPolicy(name,
genome, disabled)` wraps a network. `decodeAction` maps the five outputs: move X, move Y and turret
rate are used as they are (already in [-1, 1]); fire and mine trigger when their output is above 0.
`neuralController` refuses a network that does not take 33 inputs and give 5 outputs.

## Levels — `src/evolve/levels.ts`

Three separate folders: `levels/train` (16 duels, 8 team levels), `levels/validation` (5 + 3),
`levels/test` (6 + 3). Networks train only on `train`; the champion is chosen on `validation`;
M4 measures win rates only on `test`, which no run ever sees. All are 18 × 12 arenas whose
obstacles are point-symmetric (neither side gets better cover) and whose spawns are all reachable;
team levels put 2 or 3 networks against one stand-in. `loadLevels(root, split)` reads a folder in
file-name order through the engine's `parseLevel` and names the broken file if one fails.
`isTeamLevel` tells a team level by its enemy count. `tests/evolve/levels.test.ts` checks the split
sizes, that no id appears twice, reachability and symmetry.

## Matches — `src/evolve/harness.ts`

`playScenario(policy, scenario)` plays one match: the stand-in rule bot drives tank 0 on the
`player` chassis (the human's chassis in the game), and the policy under test drives **every**
enemy spawn on the `neuro` chassis. On a team level that means copies of the same network side by
side, which is how they learn not to shoot each other. It returns `MatchStats`: outcome for the
networks (win, loss, draw at the tick limit; both sides wiped out at once counts as a loss), ticks,
team size and survivors, friendly kills, self kills, shots, and the closest any network came to
the stand-in.

Scenarios cross thread boundaries as `ScenarioSpec`s that name their level by id;
`resolveScenario` finds the level (unknown id → error) and `evaluateWeights` plays a weight vector
through a list of specs.

## Fitness — `src/evolve/fitness.ts`

Per match, for the networks' side:

| Term          | Value                                                                  |
| ------------- | ---------------------------------------------------------------------- |
| win           | 1, plus up to 0.25 for winning early (`0.25 × (1 − ticks / maxTicks)`) |
| draw          | 0.2                                                                    |
| loss          | 0                                                                      |
| approach      | up to 0.1 for getting close to the stand-in (`1 − closest / 600`)      |
| friendly kill | −1.5 each                                                              |
| self kill     | −0.5 each                                                              |

Fitness is the mean over the generation's matches. Firing earns nothing by itself (spraying
bullets is not rewarded, and with bounces it often kills allies). The approach term gets a random
first generation looking for the opponent but can never outweigh a win; a draw is below any win, so
hiding until the timeout never pays as well as winning. A friendly kill costs more than a win
gives, so killing an ally on the way to a win never pays. `tally` counts outcomes, friendly fire
and ticks for logs and reports.

The weights (`FitnessWeights`, default `FITNESS_WEIGHTS`) are part of a run's configuration, so a
checkpoint cannot be resumed under different weights.

**Why −1.5 and not −0.75.** The first runs used −0.75. Measured on the validation team level
(3 networks), their champion destroyed 0.42 allies per match against 0.12 on the training team
levels, and more than half of the matches with a friendly kill were still won: with a win worth 1,
an ally was a price worth paying, and the habit did not carry over to new layouts. The penalty was
doubled and four 3-network team levels were added to the training set (see
[design-decisions.md](../design-decisions.md)).

## Curriculum — `src/evolve/curriculum.ts`

Stages: `idle` (a target that never moves) → `sentry` → `rover` → `lancer` → `warden` →
`warden-teams` (Warden, with the team levels added to the duel levels). The population moves on
when its elites win at least 70% of their matches in a generation. Every individual of a
generation plays the **same** scenarios (`drawScenarios`: random level of the stage, fresh seed),
so fitness differences come from the networks and not from easier draws. `stagesFor` applies the
ablations: no curriculum → only the last stage; no teams → the team stage is dropped.

**Rehearsal.** From the Rover on, each scenario is, with probability `REHEARSAL_SHARE` (0.5),
against a bot of an earlier stage (`Stage.rehearse`: Sentry; then Sentry and Rover; then Sentry,
Rover and Lancer). Without it the population forgot the earlier bots: a champion trained against
the Warden alone at the end won 39% of its validation matches against the Warden but only 6%
against the Sentry, with 71% draws, because it no longer went to find a turret that never moves.
`drawScenarios(..., rehearsal = false)` is the `--no-rehearsal` ablation. `RULE_TIERS` lists the
four rule-bot tiers, the opponents of validation and of the test levels.

## Genetic algorithm — `src/evolve/ga.ts`

Defaults (`DEFAULT_GA`): population 64, 4 elites, tournament of 4, crossover rate 0.5, mutation
rate 0.1 per weight, σ = 0.1.

- `rank`: best first, ties by index (stable).
- `tournament`: draw `size` individuals with replacement, keep the fittest.
- `crossover`: neuron-wise uniform: each neuron (bias + incoming weights) comes whole from one
  parent. Swapping single weights would tear apart the feature detectors both parents built.
- `mutate`: gaussian noise of σ on each weight with the mutation rate. `gaussian` uses Box–Muller
  (`Math.log`, `Math.cos`), allowed here because `src/evolve` runs only in Node.
- `nextGeneration`: elites copied unchanged (best first), then children: tournament parent, second
  parent with the crossover rate, mutation.

All randomness comes from the run's seeded `Rng`, so a run is reproducible on the same Node
version.

## Evaluation on every core — `src/evolve/pool.ts`, `src/evolve/worker.ts`

`workerEvaluator(levels, threads)` starts one `worker_threads` worker per core with the levels in
`workerData`. A batch is a list of jobs (one network and its scenarios each); each idle worker takes
the next job, and results come back in job order. Job ids never repeat across batches, so a reply
still in flight from a failed batch is ignored by the next one. A job that throws, or a worker
that crashes, rejects the whole batch. `localEvaluator` does the same in the calling thread (tests,
one-off checks); since matches are deterministic, both give identical results.

The worker module (`handleRequest`, `serve`) plays the matches of one request with
`evaluateWeights` and turns an exception into an error reply. Its last line starts it when loaded
as a worker thread.

## Run configuration — `src/evolve/config.ts`

`TrainConfig` holds everything that changes what a run computes: seed, generations, GA parameters,
hidden layers, matches per network per generation (8), tick limit (1800 = 30 s), validation and
champion cadence, curriculum, rehearsal and team switches, disabled sensor groups, the advance threshold and
the fitness weights.
`DEFAULT_TRAIN` is the default run; `networkShape` builds the network shape; `sameConfig` compares
two configurations ignoring `generations`, so a run can be extended but never resumed under
different settings.

## Run files — `src/evolve/checkpoint.ts`

A run lives in `data/runs/<run>/` (gitignored):

| File                      | Content                                                                                        |
| ------------------------- | ---------------------------------------------------------------------------------------------- |
| `checkpoint.json`         | Config, generations done, curriculum stage, RNG state, next population, best network, seconds  |
| `history.jsonl`           | One `GenerationRecord` per generation: fitness best/mean, win rates, friendly fire, validation |
| `progress.log`            | The progress lines as printed, to follow a background run                                      |
| `best.json`               | Best network on validation so far (genome file with its metadata)                              |
| `champions/gen-XXXX.json` | The generation's best every 10 generations, for the in-game difficulties of M4                 |

`writeJson` writes to a temporary file and renames it, so a run killed mid-write keeps its previous
checkpoint. `loadCheckpoint` returns `null` for a new run and refuses a file of another format.
`trimHistory` drops records past the checkpoint on resume, so a generation logged but not
checkpointed is not counted twice.

## The training loop — `src/evolve/trainer.ts`

`train(config, deps)` runs or resumes a run until `config.generations` are done. Each generation it
draws the stage's scenarios, evaluates the population, ranks it, validates the generation's best
every `validateEvery` generations and at the last one, saves a champion every `championEvery`,
advances the curriculum if the elites win enough, breeds the next generation, then appends the
history record and the progress line and saves the checkpoint.

**Validation picks the champion, not training fitness.** Training fitness is measured on the very
matches the population was selected on, so the best value of a generation is optimistic.
`validationSpecs` builds a fixed set (every validation level × every rule-bot tier × 8 seeds, the
same opponent mix as the test levels); the best validation score so far becomes `best.json`.
Validating against the Warden alone picked champions that had forgotten the weaker bots. Even so, the best of many validations is itself
optimistic: the honest number is the test-level win rate of M4.

A progress line (`formatProgress`, `formatDuration`) looks like:

```
gen 90/200 | warden-teams 6/6 | fit best 0.97 mean 0.35 | win elite 66% all 26% | ff 0.04/match | val 0.61 win 46% *best* | 1.2 s/gen | ETA 2m 10s
```

stage and its index, best and mean fitness, elite and population win rates, friendly kills per
match, validation score and win rate when validated (`*best*` when it is a new best), seconds per
generation and the remaining time.

Resuming is bit for bit: the RNG state and the next population are in the checkpoint, so a run
interrupted and resumed produces the same records as one that never stopped
(`tests/evolve/trainer.test.ts` simulates a crash).

## The CLI — `scripts/train.ts`

```bash
pnpm train -- --run main                        # 200 generations, every core
pnpm train -- --run main --generations 400      # extend the same run
pnpm train -- --run no-curr --no-curriculum     # an ablation
pnpm train -- --help                            # every option
```

`main(argv, deps)` parses the options (`parseTrainArgs`, `numberOption`: unknown options, bad
numbers, unknown sensor groups, elites above the population, run names with path characters are
refused with exit code 2 and the usage), loads the train and validation levels, starts the
evaluator on every core (or `--workers`), runs `train` and always releases the threads. Exit code
1 when the run fails (for instance a different configuration in an existing run folder), 0 when it
completes; the last line names the best network on validation.
