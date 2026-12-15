/**
 * Check that every number in the README comes from a saved result file.
 *
 * @remarks
 * Usage: `pnpm check-readme`. Each {@link Claim} renders one README phrase from one
 * `evals/results/*.json` file, with the README's own wording. The check fails (exit code 1) when a
 * rendered phrase is missing from the README (a number drifted, or was typed by hand), when a
 * results file is not linked, or when the README says "TBD" or "work in progress". Whitespace and
 * blockquote markers are normalised first, so line wraps and table padding do not matter. `tests/scripts/check-readme.test.ts`
 * runs it on the real files, so CI enforces it.
 *
 * @packageDocumentation
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** A Wilson interval as the result files store it. */
interface Interval {
  /** Observed rate. */
  readonly rate: number;
  /** Lower bound. */
  readonly low: number;
  /** Upper bound. */
  readonly high: number;
}

/** The part of a policy report the README quotes. */
interface ReportView {
  /** Every match. */
  readonly overall: { readonly wins: Interval };
  /** Per rule-bot tier. */
  readonly byOpponent: Readonly<Record<string, { readonly wins: Interval }>>;
  /** Team levels. */
  readonly teams: { readonly friendlyKillsPerMatch: number };
}

/** The part of a spread across seeds the README quotes. */
interface SpreadView {
  /** Rate of each seed's champion. */
  readonly perSeed: readonly number[];
  /** Their mean. */
  readonly mean: number;
  /** Their standard deviation. */
  readonly sd: number;
}

/** `evals/results/main.json`, as far as the README needs it. */
interface MainView {
  /** Test protocol. */
  readonly protocol: {
    readonly testLevels: readonly string[];
    readonly opponents: readonly string[];
    readonly seedsPerLevelAndOpponent: number;
    readonly matchesPerPolicy: number;
  };
  /** One entry per main run. */
  readonly champions: readonly {
    readonly seed: number;
    readonly generation: number;
    readonly test: ReportView;
  }[];
  /** Spread across the main runs. */
  readonly summary: { readonly overall: SpreadView };
  /** Baselines by name. */
  readonly baselines: Readonly<Record<string, ReportView>>;
}

/** `evals/results/ablations.json`, as far as the README needs it. */
interface AblationsView {
  /** One entry per ablation group. */
  readonly groups: readonly {
    readonly group: string;
    readonly champions: readonly unknown[];
    readonly summary: { readonly overall: SpreadView };
  }[];
}

/** `evals/results/difficulties.json`, as far as the README needs it. */
interface DifficultiesView {
  /** Test report of each difficulty. */
  readonly test: Readonly<Record<string, ReportView>>;
  /** Round robin; `wins[i][j]` is the share of i–j matches won by i. */
  readonly crossPlay: { readonly order: readonly string[]; readonly wins: readonly number[][] };
}

/** `evals/results/throughput.json`, as far as the README needs it. */
interface ThroughputView {
  /** A network driving, one thread. */
  readonly networkOneThread: { readonly ticksPerSecond: number };
}

/** Every result file the README quotes, parsed. */
export interface Results {
  /** `main.json`. */
  readonly main: MainView;
  /** `ablations.json`. */
  readonly ablations: AblationsView;
  /** `difficulties.json`. */
  readonly difficulties: DifficultiesView;
  /** `throughput.json`. */
  readonly throughput: ThroughputView;
}

/** The result files, by key of {@link Results}. */
export const RESULT_FILES: Readonly<Record<keyof Results, string>> = {
  main: 'main.json',
  ablations: 'ablations.json',
  difficulties: 'difficulties.json',
  throughput: 'throughput.json',
};

/** One README phrase and the file it is rendered from. */
export interface Claim {
  /** The results file it comes from. */
  readonly source: keyof Results;
  /**
   * Build the exact phrase.
   *
   * @param results - Every result file.
   * @returns The phrase the README must contain.
   */
  readonly render: (results: Results) => string;
}

/** Phrases the README must never contain (case ignored). */
export const FORBIDDEN = ['TBD', 'work in progress'] as const;

/**
 * Format a fraction as a percentage.
 *
 * @param value - Fraction between 0 and 1.
 * @param digits - Decimal places.
 * @returns For example `54.2%`.
 */
export function pct(value: number, digits = 1): string {
  return `${(value * 100).toFixed(digits)}%`;
}

/**
 * Format an integer with a thin space between thousands, as the README writes them.
 *
 * @param value - The number.
 * @returns For example `1 800`.
 */
export function thousands(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/**
 * A rate with its interval, as in the results table.
 *
 * @param wins - The interval.
 * @returns For example `54.2% (51.9–56.5)`.
 */
function rateWithInterval(wins: Interval): string {
  return `${pct(wins.rate)} (${(wins.low * 100).toFixed(1)}–${(wins.high * 100).toFixed(1)})`;
}

/**
 * One table row's cells for a policy.
 *
 * @param label - The first cell.
 * @param report - The policy's test report.
 * @returns The row from the first to the last cell.
 */
function row(label: string, report: ReportView): string {
  const warden = report.byOpponent['warden'];
  if (warden === undefined) {
    throw new Error(`no result against the warden for "${label}"`);
  }
  return [
    label,
    rateWithInterval(report.overall.wins),
    pct(warden.wins.rate),
    report.teams.friendlyKillsPerMatch.toFixed(2),
  ].join(' | ');
}

/**
 * A baseline's test report.
 *
 * @param results - Every result file.
 * @param name - Baseline name.
 * @returns Its report.
 * @throws Error if the baseline is missing.
 */
function baseline(results: Results, name: string): ReportView {
  const found = results.main.baselines[name];
  if (found === undefined) {
    throw new Error(`no baseline "${name}" in main.json`);
  }
  return found;
}

/**
 * An ablation group's mean test win rate.
 *
 * @param results - Every result file.
 * @param group - Group name.
 * @returns For example `21.3%`.
 * @throws Error if the group is missing.
 */
function ablation(results: Results, group: string): string {
  const found = results.ablations.groups.find((entry) => entry.group === group);
  if (found === undefined) {
    throw new Error(`no ablation group "${group}" in ablations.json`);
  }
  return pct(found.summary.overall.mean);
}

/**
 * A difficulty's test win rate.
 *
 * @param results - Every result file.
 * @param name - Difficulty.
 * @returns For example `54.2%`.
 * @throws Error if the difficulty is missing.
 */
function difficulty(results: Results, name: string): string {
  const found = results.difficulties.test[name];
  if (found === undefined) {
    throw new Error(`no difficulty "${name}" in difficulties.json`);
  }
  return pct(found.overall.wins.rate);
}

/**
 * Who wins more often head to head, Easy or Medium.
 *
 * @param results - Every result file.
 * @returns `Easy beats Medium` or `Medium beats Easy` (a tie counts for Medium).
 * @throws Error if the round robin does not list both.
 */
function easyVersusMedium(results: Results): string {
  const { order, wins } = results.difficulties.crossPlay;
  const easy = order.indexOf('easy');
  const medium = order.indexOf('medium');
  if (easy < 0 || medium < 0) {
    throw new Error('the round robin must list easy and medium');
  }
  const easyWins = wins[easy]?.[medium] ?? 0;
  const mediumWins = wins[medium]?.[easy] ?? 0;
  return easyWins > mediumWins ? 'Easy beats Medium' : 'Medium beats Easy';
}

/** Every number of the README, with its source. */
export const CLAIMS: readonly Claim[] = [
  {
    source: 'main',
    render: (r) =>
      `the best evolved network wins ${pct(Math.max(...r.main.champions.map((c) => c.test.overall.wins.rate)))} ` +
      `of ${thousands(r.main.protocol.matchesPerPolicy)} matches`,
  },
  {
    source: 'main',
    render: (r) =>
      `below the ${pct(baseline(r, 'warden').overall.wins.rate)} of the best hand-written bot`,
  },
  {
    source: 'main',
    render: (r) =>
      `far above the ${pct(baseline(r, 'random').overall.wins.rate)} of random actions`,
  },
  {
    source: 'main',
    render: (r) => `${String(r.main.protocol.testLevels.length)} test arenas`,
  },
  {
    source: 'main',
    render: (r) =>
      `${String(r.main.protocol.opponents.length)} rule-bot tiers × ` +
      `${String(r.main.protocol.seedsPerLevelAndOpponent)} seeds = ` +
      `${thousands(r.main.protocol.matchesPerPolicy)} matches per policy`,
  },
  ...[0, 1, 2].map((i): Claim => ({
    source: 'main',
    render: (r) => {
      const champion = r.main.champions[i];
      if (champion === undefined) {
        throw new Error(`main.json has no champion ${String(i + 1)}`);
      }
      return row(
        `Evolved network, seed ${String(champion.seed)} (generation ${String(champion.generation)})`,
        champion.test,
      );
    },
  })),
  {
    source: 'main',
    render: (r) => row('Warden rule bot (hand-written, best tier)', baseline(r, 'warden')),
  },
  { source: 'main', render: (r) => row('Random actions', baseline(r, 'random')) },
  { source: 'main', render: (r) => row('Idle', baseline(r, 'idle')) },
  {
    source: 'main',
    render: (r) =>
      `mean ${pct(r.main.summary.overall.mean)}, standard deviation ` +
      `${(r.main.summary.overall.sd * 100).toFixed(1)} points`,
  },
  {
    source: 'main',
    render: (r) => {
      const best = Math.max(...r.main.summary.overall.perSeed);
      return `${pct(best, 0)} at best against ${pct(baseline(r, 'warden').overall.wins.rate, 0)}`;
    },
  },
  {
    source: 'main',
    render: (r) => {
      const rates = r.main.summary.overall.perSeed;
      return `differ by up to ${((Math.max(...rates) - Math.min(...rates)) * 100).toFixed(0)} points`;
    },
  },
  {
    source: 'ablations',
    render: (r) =>
      `${String(
        r.main.champions.length +
          r.ablations.groups.reduce((sum, group) => sum + group.champions.length, 0),
      )} training runs`,
  },
  { source: 'ablations', render: (r) => `the ${ablation(r, 'control')} of its control` },
  { source: 'ablations', render: (r) => `shot-trace sensors ${ablation(r, 'no-aim')}` },
  { source: 'ablations', render: (r) => `curriculum ${ablation(r, 'no-curriculum')}` },
  { source: 'ablations', render: (r) => `crossover ${ablation(r, 'no-crossover')}` },
  {
    source: 'ablations',
    render: (r) => `rehearsal of earlier bots ${ablation(r, 'no-rehearsal')}`,
  },
  {
    source: 'difficulties',
    render: (r) =>
      `Easy ${difficulty(r, 'easy')}, Medium ${difficulty(r, 'medium')}, ` +
      `Hard ${difficulty(r, 'hard')} on test`,
  },
  { source: 'difficulties', render: (r) => `${easyVersusMedium(r)} head to head` },
  {
    source: 'throughput',
    render: (r) =>
      `${thousands(r.throughput.networkOneThread.ticksPerSecond)} ticks per second on one thread`,
  },
];

/**
 * Drop blockquote markers at line starts, then collapse every run of whitespace (line wraps, table
 * padding) to one space.
 *
 * @param text - Markdown.
 * @returns The normalised text.
 */
export function normalise(text: string): string {
  return text.replace(/^>[ \t]?/gm, '').replace(/\s+/g, ' ');
}

/**
 * Read every result file.
 *
 * @param root - Repository root.
 * @returns The parsed files.
 * @throws Error naming the file if one is missing or not JSON.
 */
export function loadResults(root: string): Results {
  /**
   * Parse one result file.
   *
   * @param file - File name under `evals/results`.
   * @returns The parsed JSON.
   * @throws Error naming the path if it cannot be read or parsed.
   */
  const read = (file: string): unknown => {
    const path = join(root, 'evals', 'results', file);
    try {
      return JSON.parse(readFileSync(path, 'utf8'));
    } catch (error) {
      throw new Error(`cannot read ${path}: ${(error as Error).message}`, { cause: error });
    }
  };
  return {
    main: read(RESULT_FILES.main) as MainView,
    ablations: read(RESULT_FILES.ablations) as AblationsView,
    difficulties: read(RESULT_FILES.difficulties) as DifficultiesView,
    throughput: read(RESULT_FILES.throughput) as ThroughputView,
  };
}

/**
 * Every problem of a README against the results.
 *
 * @param readme - README text.
 * @param results - Every result file.
 * @param claims - The claims to check.
 * @returns One message per problem; empty when the README is in sync.
 */
export function problems(
  readme: string,
  results: Results,
  claims: readonly Claim[] = CLAIMS,
): string[] {
  const text = normalise(readme);
  const found: string[] = [];
  for (const claim of claims) {
    const phrase = normalise(claim.render(results));
    if (!text.includes(phrase)) {
      found.push(`missing (from ${RESULT_FILES[claim.source]}): "${phrase}"`);
    }
  }
  for (const file of Object.values(RESULT_FILES)) {
    if (!readme.includes(`(evals/results/${file})`)) {
      found.push(`not linked: evals/results/${file}`);
    }
  }
  for (const phrase of FORBIDDEN) {
    if (text.toLowerCase().includes(phrase.toLowerCase())) {
      found.push(`forbidden phrase: "${phrase}"`);
    }
  }
  return found;
}

/** What {@link main} needs from the outside world. */
export interface CheckReadmeDeps {
  /** Repository root. */
  readonly root: string;
  /**
   * Print a line.
   *
   * @param line - The line.
   */
  log(line: string): void;
}

/** The real repository and console. */
export const DEFAULT_DEPS: CheckReadmeDeps = {
  root: join(import.meta.dirname, '..'),
  log: (line) => {
    console.log(line);
  },
};

/**
 * Run the check.
 *
 * @param argv - Command-line arguments (none are accepted).
 * @param deps - Repository root and output.
 * @returns 0 when the README is in sync, 1 when it is not, 2 on bad arguments or unreadable files.
 */
export function main(argv: readonly string[], deps: CheckReadmeDeps = DEFAULT_DEPS): number {
  const args = argv[0] === '--' ? argv.slice(1) : argv;
  if (args.length > 0) {
    deps.log(`error: unexpected arguments: ${args.join(' ')}\nUsage: pnpm check-readme`);
    return 2;
  }
  let found: string[];
  try {
    found = problems(readFileSync(join(deps.root, 'README.md'), 'utf8'), loadResults(deps.root));
  } catch (error) {
    deps.log(`error: ${(error as Error).message}`);
    return 2;
  }
  for (const problem of found) {
    deps.log(problem);
  }
  deps.log(
    found.length === 0
      ? `README in sync: ${String(CLAIMS.length)} numbers checked against evals/results`
      : `README out of sync: ${String(found.length)} problem(s)`,
  );
  return found.length === 0 ? 0 : 1;
}

/* v8 ignore next */
if (import.meta.main) process.exit(main(process.argv.slice(2)));
