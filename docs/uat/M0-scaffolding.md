# UAT — M0 Scaffolding

## 1. What changed

The repository is a working pnpm + TypeScript project: a placeholder title screen ("NEURO TANKS"
on a dark tile grid) built by Vite and published on GitHub Pages, a seeded deterministic RNG for
the engine, enforced conventions (TSDoc, test mirror, docs, layer rules, engine purity, 100%
coverage), CI, and the Claude Code hooks and skills. No gameplay yet.

## 2. Prerequisites

- Tools: Node 26 LTS, pnpm 12 (`npm i -g corepack && corepack enable pnpm`), git, a desktop browser.
- Setup: `pnpm install`.
- Branch: `main` after the M0 merge.

## 3. Scenarios

| #   | Type       | Action (exact)                                                                                                    | Expected result (verifiable)                                                                                   | ✅/❌ |
| --- | ---------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ----- |
| 1   | Happy path | `pnpm check`                                                                                                      | tsc, ESLint, Prettier, depcruise green; `25 passed`; coverage `100%` on statements, branches, functions, lines | ✅    |
| 2   | Happy path | `pnpm build`                                                                                                      | `dist/index.html` and one `dist/assets/index-*.js` (≈ 1.5 kB); `✓ built`                                       | ✅    |
| 3   | Happy path | `pnpm dev`, open http://localhost:5173                                                                            | Dark navy grid, cyan frame, amber "NEURO TANKS" title and a grey subtitle; canvas scales with the window       |       |
| 4   | Happy path | Open https://chri-loco.github.io/neuro-tanks/                                                                     | The same title screen, served by the Pages deploy of the last green CI run on `main`                           |       |
| 5   | Edge case  | `pnpm exec vitest run tests/engine/rng.test.ts`                                                                   | 13 tests pass, including the golden values `1828152527, 3394835397, 2967886022, 2251045104` for seed 1         | ✅    |
| 6   | Error case | Create `src/engine/zz.ts` with `export const t = Math.random();`, run `pnpm lint`, then delete the file           | ESLint: `'Math.random' is restricted ... no-restricted-properties`, exit code 1                                | ✅    |
| 7   | Error case | Create `src/engine/zz.ts` with `import '../game/main.ts';`, run `pnpm depcruise`, then delete the file            | `error engine-is-pure: src/engine/zz.ts → src/game/main.ts`, exit code 1                                       | ✅    |
| 8   | Error case | Create `src/engine/zz.ts` with a documented function and no `tests/engine/zz.test.ts`, run `pnpm test`, delete it | `conventions > mirrors every source module` fails listing `src/engine/zz.ts -> tests/engine/zz.test.ts`        | ✅    |
| 9   | Hook       | In Claude Code, edit a `.ts` file adding a function without TSDoc                                                 | The PostToolUse hook reports `Missing JSDoc comment` and Claude fixes it in the same turn                      | ✅    |
| 10  | Regression | `git status --short --ignored node_modules`                                                                       | `!! node_modules/` (ignored, never staged)                                                                     | ✅    |

## 4. Not covered / known limits

- No gameplay, engine, AI or training yet: they arrive in M1–M3.
- The determinism golden hash of a whole match comes with the engine (M1); M0 pins only the RNG.
- `pnpm depcruise` cruises `src/` only until `scripts/` exists (M3); the conventions test cruises
  whichever source directories exist.
