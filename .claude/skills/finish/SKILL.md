---
name: finish
description: Close a task or milestone - verify the test mirror, run typecheck/lint/depcruise/tests with 100% coverage and the build, update docs, README, CHANGELOG and docs/plan.md, produce the UAT checklist, then commit on the feature branch, merge into main, push and watch CI. Use when a milestone or task is complete, or when the user says finish, close, wrap up or merge.
---

# /finish — closing checklist

Run every step in order. Stop and fix at the first failure; never skip a step silently.
Report a short table at the end: step → ✅/❌ → note.

## 1. Branch sanity

- `git branch --show-current` must be a `feature/...` branch, not `main`.
  If on `main`, stop and tell the user (work must happen on a feature branch).
- `git status --short` to list what will go into the commit. Make sure no `.env`, secret,
  `data/`, `.cache/`, `dist/` or `coverage/` file is staged.

## 2. Test mirror

For every changed or new file `src/<layer>/<name>.ts` or `scripts/<name>.ts`, check that
`tests/<layer>/<name>.test.ts` (or `tests/scripts/<name>.test.ts`) exists and was updated.
`tests/conventions.test.ts` fails on a missing file, not on a stale one: check staleness yourself.

```bash
git diff main --name-only -- src/ scripts/ ; git ls-files --others --exclude-standard -- src/ scripts/
```

## 3. Quality gates (all must be green)

```bash
pnpm typecheck        # tsc strict
pnpm lint             # ESLint strict-type-checked + TSDoc + Prettier check
pnpm depcruise        # layer rules
pnpm test:cov         # Vitest, coverage must stay at 100%
pnpm build            # Vite production build of the game
```

`pnpm check` runs the first four in a row.

## 4. Docs

- `docs/`: every new or changed module in `src/` or `scripts/` is described by its path in a page
  (`architecture.md`, `development.md` or `features/<name>.md`), explaining the logic, not
  restating the code. New feature → new `docs/features/<name>.md` linked from `docs/README.md`.
- `docs/design-decisions.md`: every decision taken without asking the user has a row
  (decision / why / trade-off); every approach that was tried and replaced goes in "What didn't work".
- TSDoc: every function, method, class, const arrow, interface and type alias (private and nested
  too) has a comment with a description; `@param name - ...`, `@returns`, `@throws` match the code.
- `CHANGELOG.md`: add the change under `## [Unreleased]` (Added / Changed / Fixed / Removed).
- `README.md`: update if behaviour, controls, metrics or quickstart changed. Numbers only from real
  runs of a script saved in `evals/results/*.json`, each with a link to its details; never "TBD" or
  "work in progress". Update the headline sentence as soon as a real number exists.
- `docs/roadmap.md`: tick the milestone. `docs/plan.md`: update Status and the discussion log.
- `CLAUDE.md`: update only if a rule, layer boundary or command changed.

## 5. UAT

Run the `/uat` skill. It saves `docs/uat/<milestone>.md` and prints the checklist.

## 6. Commit and merge (milestones)

Exactly one commit per milestone on the feature branch (the step WIP commits are squashed into
it), then merge into `main`:

```bash
git reset --soft main   # squash the WIP commits of the branch; the changes stay staged
git add -A
git commit -m "<type>(<scope>): <summary> (M<n>)" -m "<body: what and why>" -m "<Co-Authored-By trailer required by Claude Code>"
git switch main
git merge --no-ff feature/<branch> -m "Merge feature/<branch> (M<n>)"
pnpm test             # re-check on main after the merge
git branch -d feature/<branch>
git push origin main
gh run watch --exit-status   # CI (tests + Pages deploy) must be green
```

- Conventional Commits types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `ci`, `perf`.
- No PRs. Push only `main`, never feature branches, never `--force`.
- If CI fails: open a new `feature/fix-...` branch, fix, and go through this checklist again.
- If the merge conflicts, stop and report; never resolve by discarding changes.

## 7. Report

Print the step table, the commit hash, the CI run URL and the path of the UAT file. Then, in
continuous mode (`CLAUDE.md` → Autonomy), immediately branch the next roadmap milestone and start it
without asking.
