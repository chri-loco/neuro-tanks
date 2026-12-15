import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import {
  CLAIMS,
  DEFAULT_DEPS,
  FORBIDDEN,
  loadResults,
  main,
  normalise,
  pct,
  problems,
  RESULT_FILES,
  thousands,
} from '../../scripts/check-readme.ts';
import type { Results } from '../../scripts/check-readme.ts';

const ROOT = DEFAULT_DEPS.root;
const README = readFileSync(join(ROOT, 'README.md'), 'utf8');
const RESULTS = loadResults(ROOT);
const temps: string[] = [];

afterAll(() => {
  for (const dir of temps) {
    rmSync(dir, { recursive: true, force: true });
  }
});

/**
 * A deep copy of the real results, changed by a callback.
 *
 * @param change - Mutates the copy.
 * @returns The changed copy.
 */
function changed(change: (copy: Record<string, Record<string, unknown>>) => void): Results {
  const copy = structuredClone(RESULTS) as unknown as Record<string, Record<string, unknown>>;
  change(copy);
  return copy as unknown as Results;
}

/**
 * A repository root holding a README and the result files.
 *
 * @param readme - README text.
 * @param files - Result files to write (default: the real ones).
 * @returns The root.
 */
function makeRoot(
  readme: string,
  files: Partial<Record<keyof Results, unknown>> = RESULTS,
): string {
  const root = mkdtempSync(join(tmpdir(), 'check-readme-'));
  temps.push(root);
  mkdirSync(join(root, 'evals', 'results'), { recursive: true });
  writeFileSync(join(root, 'README.md'), readme);
  for (const key of Object.keys(RESULT_FILES) as (keyof Results)[]) {
    if (key in files) {
      writeFileSync(join(root, 'evals', 'results', RESULT_FILES[key]), JSON.stringify(files[key]));
    }
  }
  return root;
}

/**
 * Run `main` and capture what it prints.
 *
 * @param argv - Arguments.
 * @param root - Repository root.
 * @returns Exit code and lines.
 */
function run(argv: readonly string[], root: string): { code: number; lines: string[] } {
  const lines: string[] = [];
  const code = main(argv, { root, log: (line) => lines.push(line) });
  return { code, lines };
}

describe('formatting', () => {
  it('writes percentages and thousands as the README does', () => {
    expect(pct(0.5417)).toBe('54.2%');
    expect(pct(0.5417, 0)).toBe('54%');
    expect(thousands(1800)).toBe('1 800');
    expect(thousands(101622.9)).toBe('101 623');
    expect(thousands(42)).toBe('42');
  });

  it('ignores line wraps, table padding and blockquote markers', () => {
    expect(normalise('> one\n> two   |  three\n')).toBe('one two | three ');
  });
});

describe('the real README', () => {
  it('is in sync with evals/results', () => {
    expect(problems(README, RESULTS)).toEqual([]);
    const { code, lines } = run([], ROOT);
    expect(code).toBe(0);
    expect(lines.at(-1)).toBe(
      `README in sync: ${String(CLAIMS.length)} numbers checked against evals/results`,
    );
    expect(run(['--'], ROOT).code).toBe(0);
  });
});

describe('problems', () => {
  it('finds a number that drifted, an unlinked file and a forbidden phrase', () => {
    const drifted = README.replace('54.2% (51.9–56.5)', '55.0% (51.9–56.5)')
      .replace('(evals/results/throughput.json)', '(evals/results/)')
      .concat('\nNumbers: TBD.\n');
    const found = problems(drifted, RESULTS);
    expect(found).toContain(
      'missing (from main.json): "Evolved network, seed 1 (generation 400) | 54.2% (51.9–56.5) | 49.3% | 0.05"',
    );
    expect(found).toContain('not linked: evals/results/throughput.json');
    expect(found).toContain(`forbidden phrase: "${FORBIDDEN[0]}"`);
  });

  it('says who wins head to head from the round robin', () => {
    const reversed = changed((copy) => {
      copy['difficulties'] = {
        ...copy['difficulties'],
        crossPlay: { order: ['easy', 'medium', 'hard'], wins: [[0, 0.1], [0.3, 0], []] },
      };
    });
    expect(problems(README, reversed)).toContain(
      'missing (from difficulties.json): "Medium beats Easy head to head"',
    );
    const empty = changed((copy) => {
      copy['difficulties'] = {
        ...copy['difficulties'],
        crossPlay: { order: ['easy', 'medium'], wins: [] },
      };
    });
    expect(problems(README, empty)).toContain(
      'missing (from difficulties.json): "Medium beats Easy head to head"',
    );
  });

  it('throws when a result the README needs is missing', () => {
    const cases: [string, (copy: Record<string, Record<string, unknown>>) => void][] = [
      [
        'no result against the warden',
        (c) => {
          const main = c['main'] as { champions: { test: { byOpponent: object } }[] };
          (main.champions[0] as { test: { byOpponent: object } }).test.byOpponent = {};
        },
      ],
      [
        'no baseline "warden"',
        (c) => {
          (c['main'] as { baselines: Record<string, unknown> }).baselines = {};
        },
      ],
      [
        'no champion 3',
        (c) => {
          const main = c['main'] as { champions: unknown[] };
          main.champions = main.champions.slice(0, 2);
        },
      ],
      [
        'no ablation group "control"',
        (c) => {
          (c['ablations'] as { groups: unknown[] }).groups = [];
        },
      ],
      [
        'no difficulty "easy"',
        (c) => {
          (c['difficulties'] as { test: object }).test = {};
        },
      ],
      [
        'must list easy and medium',
        (c) => {
          (c['difficulties'] as { crossPlay: object }).crossPlay = { order: [], wins: [] };
        },
      ],
    ];
    for (const [message, change] of cases) {
      expect(() => problems(README, changed(change))).toThrow(message);
    }
  });
});

describe('main', () => {
  it('fails on a README out of sync', () => {
    const { code, lines } = run([], makeRoot(README.replace('46.8%', '47.0%')));
    expect(code).toBe(1);
    expect(lines.at(-1)).toBe('README out of sync: 1 problem(s)');
  });

  it('refuses arguments, unreadable files and results it cannot render', () => {
    expect(run(['--fix'], ROOT)).toEqual({
      code: 2,
      lines: ['error: unexpected arguments: --fix\nUsage: pnpm check-readme'],
    });
    const missing = run([], makeRoot(README, { main: RESULTS.main }));
    expect(missing.code).toBe(2);
    expect(missing.lines[0]).toMatch(/^error: cannot read .*ablations\.json/);
    const broken = run([], makeRoot(README, { ...RESULTS, ablations: { groups: [] } }));
    expect(broken).toEqual({
      code: 2,
      lines: ['error: no ablation group "control" in ablations.json'],
    });
  });
});

describe('DEFAULT_DEPS', () => {
  it('points at the repository and prints to the console', () => {
    expect(readFileSync(join(DEFAULT_DEPS.root, 'package.json'), 'utf8')).toContain('neuro-tanks');
    const original = console.log;
    const printed: unknown[] = [];
    console.log = (line: unknown) => printed.push(line);
    try {
      DEFAULT_DEPS.log('hello');
    } finally {
      console.log = original;
    }
    expect(printed).toEqual(['hello']);
  });
});
