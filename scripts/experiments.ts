/**
 * `pnpm experiments`: train every run of the study (main runs and ablations), one after another.
 *
 * @remarks
 * Usage: `pnpm experiments [-- --only <prefix>] [--list]`. Each run goes through `pnpm train`'s own
 * `main`, so it uses every core, prints its progress lines and keeps its files in
 * `data/runs/<name>/`. A run whose checkpoint already holds all its generations is skipped, and an
 * interrupted one resumes, so the command can be launched again at any time. One line per run (start,
 * done, elapsed time and the ETA of the whole study) is printed and appended to
 * `data/runs/experiments.log`.
 *
 * Exit codes: 0 every selected run done, 1 a run failed (the next ones are not started),
 * 2 bad arguments.
 *
 * @packageDocumentation
 */

import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadCheckpoint, runPaths } from '../src/evolve/checkpoint.ts';
import { experiments } from '../src/evolve/experiments.ts';
import type { Experiment } from '../src/evolve/experiments.ts';
import { formatDuration } from '../src/evolve/trainer.ts';
import { main as trainMain } from './train.ts';

/** What `main` needs from the outside world. */
export interface ExperimentsDeps {
  /** Repository root. */
  readonly root: string;
  /**
   * Print a line.
   *
   * @param line - The line.
   */
  log(line: string): void;
  /**
   * Current time.
   *
   * @returns Milliseconds from any fixed origin.
   */
  now(): number;
  /**
   * Run `pnpm train` with arguments.
   *
   * @param argv - Its arguments.
   * @returns Its exit code.
   */
  train(argv: readonly string[]): Promise<number>;
}

/** Real dependencies. */
export const DEFAULT_DEPS: ExperimentsDeps = {
  root: fileURLToPath(new URL('..', import.meta.url)),
  log: (line) => {
    console.log(line);
  },
  now: () => Date.now(),
  train: (argv) => trainMain(argv),
};

/**
 * Whether a run already holds all its generations.
 *
 * @param root - Repository root.
 * @param experiment - The run.
 * @returns `true` if its checkpoint reached its generation count.
 */
export function isDone(root: string, experiment: Experiment): boolean {
  const checkpoint = loadCheckpoint(runPaths(join(root, 'data', 'runs', experiment.name)));
  return checkpoint !== null && checkpoint.generation >= experiment.generations;
}

/**
 * Run the command.
 *
 * @param argv - Arguments after the script name.
 * @param deps - Outside world (tests pass fakes).
 * @returns The exit code.
 */
export async function main(
  argv: readonly string[],
  deps: ExperimentsDeps = DEFAULT_DEPS,
): Promise<number> {
  let only: string;
  let list: boolean;
  try {
    const { values } = parseArgs({
      args: argv[0] === '--' ? argv.slice(1) : [...argv],
      options: { only: { type: 'string' }, list: { type: 'boolean' } },
      strict: true,
      allowPositionals: false,
    });
    only = values.only ?? '';
    list = values.list === true;
  } catch (error) {
    deps.log(
      `error: ${(error as Error).message}\nUsage: pnpm experiments -- [--only <prefix>] [--list]`,
    );
    return 2;
  }
  const selected = experiments().filter((experiment) => experiment.name.startsWith(only));
  if (list) {
    for (const experiment of selected) {
      deps.log(`${experiment.name}  ${experiment.args.join(' ')}`);
    }
    return 0;
  }
  const logFile = join(deps.root, 'data', 'runs', 'experiments.log');
  mkdirSync(join(deps.root, 'data', 'runs'), { recursive: true });
  /**
   * Print a line and append it to the study log.
   *
   * @param line - The line.
   */
  const report = (line: string): void => {
    deps.log(line);
    appendFileSync(logFile, `${line}\n`);
  };

  const pending = selected.filter((experiment) => !isDone(deps.root, experiment));
  const total = pending.reduce((sum, experiment) => sum + experiment.cost, 0);
  report(
    `study: ${selected.length} runs selected, ${selected.length - pending.length} already done, ${pending.length} to train`,
  );
  const start = deps.now();
  let spent = 0;
  for (const [k, experiment] of pending.entries()) {
    const label = `[${k + 1}/${pending.length}] ${experiment.name}`;
    report(`${label}: start (${experiment.args.join(' ')})`);
    const runStart = deps.now();
    const code = await deps.train(experiment.args);
    if (code !== 0) {
      report(`${label}: failed with exit code ${code}`);
      return 1;
    }
    spent += experiment.cost;
    const elapsed = (deps.now() - start) / 1000;
    const eta = (elapsed / spent) * (total - spent);
    report(
      `${label}: done in ${formatDuration((deps.now() - runStart) / 1000)} | study ETA ${formatDuration(eta)}`,
    );
  }
  report('study: done');
  return 0;
}

/* v8 ignore next */
if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
