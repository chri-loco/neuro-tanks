// PostToolUse hook: lint and format-check the file Claude just wrote or edited.
//
// Reads the hook payload from stdin. Exit code 2 sends the ESLint / Prettier output back to Claude
// so it fixes TSDoc, type-aware lint and formatting errors immediately.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const payload = JSON.parse(readFileSync(0, 'utf8').replace(/^\uFEFF/, '') || '{}');
const filePath = payload.tool_input?.file_path ?? '';
const rel = relative(root, filePath).split('\\').join('/');

if (!/\.(ts|js|mjs|cjs)$/.test(rel) || rel.startsWith('..') || rel.startsWith('.claude/')) {
  process.exit(0);
}

/**
 * Run a Node CLI from node_modules on the edited file.
 *
 * @param {string} script - Path of the CLI entry point relative to node_modules.
 * @param {string[]} args - Arguments before the file path.
 * @returns {string} Combined output if the command failed, otherwise an empty string.
 */
function run(script, args) {
  const result = spawnSync(process.execPath, [join(root, 'node_modules', script), ...args, rel], {
    cwd: root,
    encoding: 'utf8',
  });
  return result.status === 0 ? '' : `${result.stdout}${result.stderr}`;
}

const problems = [
  run('eslint/bin/eslint.js', ['--no-warn-ignored']),
  run('prettier/bin/prettier.cjs', ['--check']),
].join('');

if (problems.trim() !== '') {
  process.stderr.write(
    `Lint/format failed on ${rel} (run \`pnpm format\` for formatting):\n${problems}`,
  );
  process.exit(2);
}
