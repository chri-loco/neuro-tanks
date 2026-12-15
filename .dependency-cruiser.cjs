/**
 * Layer rules for neuro-tanks (see CLAUDE.md, "Layers"). `pnpm depcruise` runs them in CI and
 * tests/conventions.test.ts runs them in the test suite.
 */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'No import cycles anywhere.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'engine-is-pure',
      severity: 'error',
      comment: 'src/engine imports only src/engine: no Node builtins, no packages, no other layer.',
      from: { path: '^src/engine/' },
      to: { pathNot: '^src/engine/' },
    },
    {
      name: 'ai-imports-only-engine',
      severity: 'error',
      comment: 'src/ai imports only src/ai and src/engine: it runs in the browser and in Node.',
      from: { path: '^src/ai/' },
      to: { pathNot: '^src/(ai|engine)/' },
    },
    {
      name: 'evolve-never-imports-game',
      severity: 'error',
      comment: 'src/evolve is headless (Node only): no renderer, input or DOM code.',
      from: { path: '^src/evolve/' },
      to: { path: '^src/game/' },
    },
    {
      name: 'game-never-imports-evolve',
      severity: 'error',
      comment: 'src/game runs in the browser: training code stays out of the bundle.',
      from: { path: '^src/game/' },
      to: { path: '^src/evolve/' },
    },
    {
      name: 'game-no-node-builtins',
      severity: 'error',
      comment: 'src/game runs in the browser: no Node builtins.',
      from: { path: '^src/game/' },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'src-never-imports-scripts-or-tests',
      severity: 'error',
      comment: 'scripts/ and tests/ depend on src/, never the other way round.',
      from: { path: '^src/' },
      to: { path: '^(scripts|tests)/' },
    },
    {
      name: 'scripts-never-import-game',
      severity: 'error',
      comment: 'CLI scripts run in Node: the browser game is not theirs to import.',
      from: { path: '^scripts/' },
      to: { path: '^src/game/' },
    },
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      comment: 'Every import resolves.',
      from: {},
      to: { couldNotResolve: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.js', '.json'],
    },
  },
};
