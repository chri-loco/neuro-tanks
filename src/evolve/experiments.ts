/**
 * The list of training runs behind every number of the evaluation: main runs and ablations.
 *
 * @remarks
 * Keeping the list as data makes the whole study re-runnable with one command
 * (`pnpm experiments`) and lets the evaluation find each run by name.
 *
 * - **Main runs** (`main-s1`…`main-s3`): the configuration the game's networks come from, 500
 *   generations × 16 matches per network, three seeds.
 * - **Ablations** (`abl-<group>-s<seed>`): a smaller budget (200 generations × 8 matches, the
 *   `pnpm train` defaults) so eleven configurations × three seeds fit in a few hours. `control`
 *   is the unchanged configuration at that budget; every other group changes one thing. The
 *   population groups keep the compute equal: 32 networks for 400 generations and 128 for 100
 *   evaluate as many matches as 64 for 200.
 *
 * @packageDocumentation
 */

import { DEFAULT_TRAIN } from './config.ts';

/** One training run of the study. */
export interface Experiment {
  /** Run name (folder under `data/runs`). */
  readonly name: string;
  /** `main` or the ablation group. */
  readonly group: string;
  /** Run seed. */
  readonly seed: number;
  /** Generations it runs for. */
  readonly generations: number;
  /** Arguments for `pnpm train`, run name and seed included. */
  readonly args: readonly string[];
  /** Matches it plays in training (networks × matches × generations), for ETAs. */
  readonly cost: number;
}

/** Training seeds of every configuration. */
export const SEEDS = [1, 2, 3] as const;

/** Generations of a main run. */
export const MAIN_GENERATIONS = 500;

/** Matches per network per generation in a main run. */
export const MAIN_MATCHES = 16;

/** Generations of an ablation run (unless the group changes it). */
export const ABLATION_GENERATIONS = 200;

/** An ablation group: what it changes. */
export interface Ablation {
  /** Group name. */
  readonly group: string;
  /** What it changes, for reports. */
  readonly label: string;
  /** Extra `pnpm train` arguments. */
  readonly args: readonly string[];
  /** Generations, if not {@link ABLATION_GENERATIONS}. */
  readonly generations?: number;
  /** Networks per generation, if not the default 64. */
  readonly population?: number;
}

/** The ablation groups, control first. */
export const ABLATIONS: readonly Ablation[] = [
  { group: 'control', label: 'Unchanged (200 generations × 8 matches)', args: [] },
  {
    group: 'no-curriculum',
    label: 'Warden and team levels from the start',
    args: ['--no-curriculum'],
  },
  {
    group: 'no-rehearsal',
    label: 'Each stage against its own bot only',
    args: ['--no-rehearsal'],
  },
  { group: 'no-crossover', label: 'Mutation only', args: ['--no-crossover'] },
  { group: 'no-teams', label: 'Duels only in training', args: ['--no-teams'] },
  { group: 'no-aim', label: 'Without the shot-trace sensors', args: ['--disable', 'aim'] },
  {
    group: 'no-threat',
    label: 'Without the incoming-bullet sensors',
    args: ['--disable', 'threat'],
  },
  { group: 'no-ally', label: 'Without the ally sensors', args: ['--disable', 'ally'] },
  { group: 'sigma-0.03', label: 'Mutation σ 0.03', args: ['--sigma', '0.03'] },
  { group: 'sigma-0.3', label: 'Mutation σ 0.3', args: ['--sigma', '0.3'] },
  {
    group: 'population-32',
    label: '32 networks × 400 generations (same compute)',
    args: ['--population', '32'],
    generations: 400,
    population: 32,
  },
  {
    group: 'population-128',
    label: '128 networks × 100 generations (same compute)',
    args: ['--population', '128'],
    generations: 100,
    population: 128,
  },
];

/**
 * Every run of the study, main runs first.
 *
 * @returns The experiments in the order they are trained.
 */
export function experiments(): Experiment[] {
  const main = SEEDS.map((seed) => ({
    name: `main-s${seed}`,
    group: 'main',
    seed,
    generations: MAIN_GENERATIONS,
    args: [
      '--run',
      `main-s${seed}`,
      '--seed',
      String(seed),
      '--generations',
      String(MAIN_GENERATIONS),
      '--matches',
      String(MAIN_MATCHES),
    ],
    cost: MAIN_GENERATIONS * DEFAULT_TRAIN.ga.population * MAIN_MATCHES,
  }));
  const ablations = ABLATIONS.flatMap((ablation) =>
    SEEDS.map((seed) => {
      const name = `abl-${ablation.group}-s${seed}`;
      const generations = ablation.generations ?? ABLATION_GENERATIONS;
      return {
        name,
        group: ablation.group,
        seed,
        generations,
        args: [
          '--run',
          name,
          '--seed',
          String(seed),
          '--generations',
          String(generations),
          ...ablation.args,
        ],
        cost:
          generations *
          (ablation.population ?? DEFAULT_TRAIN.ga.population) *
          DEFAULT_TRAIN.matches,
      };
    }),
  );
  return [...main, ...ablations];
}
