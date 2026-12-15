/**
 * Repository-wide conventions that the type checker and ESLint do not enforce on their own
 * (see CLAUDE.md): test mirror, every module documented, a pure engine, TSDoc everywhere and the
 * layer rules of dependency-cruiser.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_DIRS = ['src', 'scripts'];

/**
 * Every `.ts` file under a directory, as POSIX paths relative to the repo root.
 *
 * @param dir - Directory relative to the repo root.
 * @returns Sorted relative paths; empty if the directory does not exist.
 */
function tsFiles(dir: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(join(ROOT, dir), { recursive: true, encoding: 'utf8' });
  } catch {
    return [];
  }
  return entries
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.d.ts'))
    .map((name) => join(dir, name).split(sep).join('/'))
    .sort();
}

/**
 * All source modules under `src/` and `scripts/`.
 *
 * @returns Relative POSIX paths.
 */
function sourceModules(): string[] {
  return SOURCE_DIRS.flatMap(tsFiles);
}

/**
 * Where the mirrored test of a source module lives.
 *
 * @param path - `src/<layer>/<name>.ts` or `scripts/<name>.ts`.
 * @returns `tests/<layer>/<name>.test.ts` or `tests/scripts/<name>.test.ts`.
 */
export function mirroredTest(path: string): string {
  const inner = path.startsWith('src/') ? path.slice('src/'.length) : path;
  return `tests/${inner.replace(/\.ts$/, '.test.ts')}`;
}

/** Forbidden in src/engine: nondeterministic or host-specific APIs. */
const ENGINE_FORBIDDEN =
  /\bMath\.(random|sin|cos|tan|asin|acos|atan2?|sinh|cosh|tanh|exp|expm1|log1?p?|log2|log10|pow|hypot|cbrt)\b|\bDate\b|\bperformance\b|\bwindow\b|\bdocument\b|\bprocess\b|\bglobalThis\b|\brequire\s*\(|\*\*/g;

/**
 * Remove comments and string literals so the purity scan only sees code.
 *
 * @param source - TypeScript source text.
 * @returns The source with comments and string contents blanked.
 */
export function codeOnly(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/(['"`])(?:\\.|(?!\1)[^\\])*\1/g, "''");
}

/**
 * Forbidden API uses in a source text.
 *
 * @param source - TypeScript source text.
 * @returns Matched tokens, empty when the code is pure.
 */
export function engineViolations(source: string): string[] {
  return codeOnly(source).match(ENGINE_FORBIDDEN) ?? [];
}

/**
 * Declarations without a TSDoc comment that has a description.
 *
 * @param path - Relative file path, used in messages.
 * @param source - TypeScript source text.
 * @returns `path:line name` for every undocumented function, method, class, const arrow,
 *   interface or type alias.
 */
export function undocumented(path: string, source: string): string[] {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const missing: string[] = [];
  const check = (node: ts.Node, name: string): void => {
    const docs = ts.getJSDocCommentsAndTags(node).filter(ts.isJSDoc);
    const described = docs.some((doc) => ts.getTextOfJSDocComment(doc.comment)?.trim());
    if (!described) {
      const { line } = file.getLineAndCharacterOfPosition(node.getStart());
      missing.push(`${path}:${line + 1} ${name}`);
    }
  };
  const visit = (node: ts.Node): void => {
    if (
      ts.isFunctionDeclaration(node) ||
      ts.isMethodDeclaration(node) ||
      ts.isClassDeclaration(node) ||
      ts.isInterfaceDeclaration(node) ||
      ts.isTypeAliasDeclaration(node) ||
      ts.isGetAccessorDeclaration(node) ||
      ts.isSetAccessorDeclaration(node)
    ) {
      check(node, node.name?.getText() ?? '(anonymous)');
    } else if (
      ts.isVariableDeclaration(node) &&
      node.initializer !== undefined &&
      (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
    ) {
      check(node, node.name.getText());
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return missing;
}

describe('conventions', () => {
  it('mirrors every source module with a test file', () => {
    const tests = new Set(tsFiles('tests'));
    const missing = sourceModules()
      .filter((path) => !tests.has(mirroredTest(path)))
      .map((path) => `${path} -> ${mirroredTest(path)}`);
    expect(missing, 'Modules without a mirrored test file').toEqual([]);
  });

  it('documents every source module in docs/', () => {
    const docs = tsFilesLike('docs', '.md')
      .map((path) => readFileSync(join(ROOT, path), 'utf8'))
      .join('\n');
    const undocumentedModules = sourceModules().filter((path) => !docs.includes(path));
    expect(undocumentedModules, 'Modules not referenced in docs/*.md').toEqual([]);
  });

  it('keeps src/engine pure and deterministic', () => {
    const violations = tsFiles('src/engine').flatMap((path) =>
      engineViolations(readFileSync(join(ROOT, path), 'utf8')).map((token) => `${path}: ${token}`),
    );
    expect(violations, 'Forbidden APIs in src/engine').toEqual([]);
  });

  it('puts a TSDoc comment on every function, method, class and type', () => {
    const missing = sourceModules().flatMap((path) =>
      undocumented(path, readFileSync(join(ROOT, path), 'utf8')),
    );
    expect(missing, 'Missing TSDoc').toEqual([]);
  });

  it('respects the layer rules (dependency-cruiser)', () => {
    const cli = join(ROOT, 'node_modules', 'dependency-cruiser', 'bin', 'dependency-cruiser.mjs');
    const result = spawnSync(
      process.execPath,
      [
        cli,
        ...SOURCE_DIRS.filter((dir) => existsSync(join(ROOT, dir))),
        '--config',
        '.dependency-cruiser.cjs',
        '--output-type',
        'err',
      ],
      { cwd: ROOT, encoding: 'utf8' },
    );
    expect(result.status, result.stdout + result.stderr).toBe(0);
  }, 60_000);
});

describe('convention checkers catch violations', () => {
  it('maps source modules to mirrored tests', () => {
    expect(mirroredTest('src/engine/world.ts')).toBe('tests/engine/world.test.ts');
    expect(mirroredTest('scripts/train.ts')).toBe('tests/scripts/train.test.ts');
  });

  it('flags nondeterministic APIs but ignores comments and strings', () => {
    expect(engineViolations('const x = Math.random() * Math.sin(a) + 2 ** 3;')).toEqual([
      'Math.random',
      'Math.sin',
      '**',
    ]);
    expect(engineViolations('// Math.random\nconst s = "Date window";')).toEqual([]);
    expect(engineViolations('const t = Date.now(); const y = Math.sqrt(2);')).toEqual(['Date']);
  });

  it('flags declarations without TSDoc', () => {
    const source = [
      '/** Documented. */',
      'export function ok(): void {}',
      'function bare(): void {}',
      'const arrow = (): number => 1;',
      '/** */',
      'class Empty { method(): void {} }',
      '/** Type with docs. */',
      'type T = number;',
      'interface I { a: number }',
    ].join('\n');
    expect(undocumented('x.ts', source)).toEqual([
      'x.ts:3 bare',
      'x.ts:4 arrow',
      'x.ts:6 Empty',
      'x.ts:6 method',
      'x.ts:9 I',
    ]);
  });
});

/**
 * Every file with an extension under a directory.
 *
 * @param dir - Directory relative to the repo root.
 * @param extension - File extension including the dot.
 * @returns Relative POSIX paths.
 */
function tsFilesLike(dir: string, extension: string): string[] {
  return readdirSync(join(ROOT, dir), { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith(extension))
    .map((name) =>
      relative(ROOT, join(ROOT, dir, name))
        .split(sep)
        .join('/'),
    );
}
