// Stop hook: run the test suite before Claude ends a turn.
//
// Skipped when no code, config or data file changed since the last commit, so plain Q&A turns stay
// fast. Exit code 2 blocks the stop and sends the failures back to Claude.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const payload = JSON.parse(readFileSync(0, 'utf8').replace(/^﻿/, '') || '{}');

// Already continuing because of this hook: let Claude stop to avoid an endless loop.
if (payload.stop_hook_active) {
  process.exit(0);
}

const status = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], {
  cwd: root,
  encoding: 'utf8',
}).stdout;
const relevant = status
  .split('\n')
  .some((line) => /\.(ts|js|mjs|cjs|json|html|yaml)$/.test(line.trim()));
if (!relevant) {
  process.exit(0);
}

const result = spawnSync(
  process.execPath,
  [join(root, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--reporter=dot'],
  { cwd: root, encoding: 'utf8' },
);
if (result.status !== 0) {
  process.stderr.write(
    `Vitest is red, fix before finishing:\n${`${result.stdout}${result.stderr}`.slice(-4000)}`,
  );
  process.exit(2);
}
