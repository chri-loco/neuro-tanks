import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import jsdoc from 'eslint-plugin-jsdoc';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Globals and Math functions the deterministic engine must never touch. */
const ENGINE_RESTRICTED_GLOBALS = [
  'window',
  'document',
  'performance',
  'process',
  'Date',
  'globalThis',
  'require',
].map((name) => ({ name, message: 'src/engine and src/ai are deterministic: inject it instead.' }));
const ENGINE_RESTRICTED_MATH = [
  'random',
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'atan2',
  'sinh',
  'cosh',
  'tanh',
  'exp',
  'expm1',
  'log',
  'log1p',
  'log2',
  'log10',
  'pow',
  'hypot',
  'cbrt',
].map((property) => ({
  object: 'Math',
  property,
  message: 'Not bit-identical across JS engines: use the seeded RNG / src/engine/math.ts.',
}));

export default defineConfig(
  { ignores: ['dist/', 'coverage/', 'node_modules/', 'data/', '.cache/', '.claude/'] },
  js.configs.recommended,
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/consistent-type-imports': 'error',
      // Conflicts with no-non-null-assertion (strict): an explicit `as T` is preferred to `!`.
      '@typescript-eslint/non-nullable-type-assertion-style': 'off',
      eqeqeq: 'error',
      'no-console': 'off',
    },
  },
  {
    // TSDoc on every function, method, class, const arrow, interface and type alias, private ones included.
    files: ['src/**/*.ts', 'scripts/**/*.ts'],
    extends: [jsdoc.configs['flat/recommended-tsdoc-error']],
    rules: {
      'jsdoc/require-jsdoc': [
        'error',
        {
          publicOnly: false,
          checkConstructors: false,
          require: {
            FunctionDeclaration: true,
            FunctionExpression: true,
            MethodDefinition: true,
            ClassDeclaration: true,
            ClassExpression: true,
            ArrowFunctionExpression: false,
          },
          contexts: [
            'VariableDeclarator > ArrowFunctionExpression',
            'PropertyDefinition > ArrowFunctionExpression',
            'TSInterfaceDeclaration',
            'TSTypeAliasDeclaration',
          ],
        },
      ],
      'jsdoc/require-description': ['error', { contexts: ['any'] }],
      'jsdoc/require-param': ['error', { checkDestructured: false }],
      'jsdoc/check-param-names': ['error', { checkDestructured: false }],
      'jsdoc/require-returns': ['error', { checkGetters: false }],
      'jsdoc/require-hyphen-before-param-description': 'error',
      'jsdoc/tag-lines': ['error', 'any', { startLines: 1 }],
      'jsdoc/check-tag-names': [
        'error',
        { definedTags: ['remarks', 'typeParam', 'packageDocumentation'] },
      ],
    },
  },
  {
    // Spying on methods of fakes (`expect(ctx.moveTo)`) is the point of a test.
    files: ['tests/**/*.ts'],
    rules: { '@typescript-eslint/unbound-method': 'off' },
  },
  {
    // The ai layer feeds actions into the engine, in training and in the game: same rules.
    files: ['src/engine/**/*.ts', 'src/ai/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', ...ENGINE_RESTRICTED_GLOBALS],
      'no-restricted-properties': ['error', ...ENGINE_RESTRICTED_MATH],
      'no-restricted-syntax': [
        'error',
        {
          selector: "BinaryExpression[operator='**']",
          message: 'Exponentiation is not bit-identical across JS engines.',
        },
      ],
    },
  },
  {
    files: ['**/*.js', '**/*.cjs', '**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs' },
  },
  prettier,
);
