---
name: uat
description: Generate a human-executable UAT checklist for the change just made (or a given milestone) and save it under docs/uat/. Use at the end of every task or milestone, and whenever the user asks for UAT, acceptance tests or a manual test plan.
---

# /uat — User Acceptance Test checklist

Write a checklist that a human can execute **without reading the code**, to validate the change just
made. Language: English. Be concrete: exact commands, keys to press, URLs, expected output.

## 1. Gather context

- `git diff main...HEAD --stat` and `git status --short` to see what changed (or the files touched
  in this session).
- Read the changed modules and their tests, the `CHANGELOG.md` `Unreleased` section and
  `docs/roadmap.md`.
- Identify: new engine rules, game controls and screens, levels, bots, training or eval scripts and
  their outputs, changed behaviour, removed behaviour.

## 2. Write the checklist

Save it to `docs/uat/<milestone-or-topic>.md` (e.g. `docs/uat/M1-engine.md`), then print it in the
reply. Use exactly this structure:

```markdown
# UAT — <milestone / change title>

## 1. What changed

<2–3 lines: the behaviour a user can observe, not the implementation.>

## 2. Prerequisites

- Tools: <Node 26, pnpm (corepack), make (optional), a desktop browser>
- Setup: <`pnpm install`>
- Start: <exact command, e.g. `pnpm dev` then open http://localhost:5173>

## 3. Scenarios

| #   | Type       | Action (exact)                                     | Expected result (verifiable)                                | ✅/❌ |
| --- | ---------- | -------------------------------------------------- | ----------------------------------------------------------- | ----- |
| 1   | Happy path | `pnpm check`                                       | typecheck, lint, depcruise green; `All files 100%` coverage |       |
| 2   | Edge case  | ...                                                | ...                                                         |       |
| 3   | Error case | ...                                                | ...                                                         |       |
| 4   | Regression | <something that worked before and must still work> | ...                                                         |       |

## 4. Not covered / known limits

- <what this UAT does not verify, and why; known bugs or TODOs>
```

## Rules

- Every scenario has one **exact action** (command, key press, click, URL) and one **observable
  expected result** (exit code, printed line, JSON field, file content, something visible on the
  canvas). No "check it works".
- Cover at least: one happy path, one edge case, one error case, one regression check.
- Game changes need at least one in-browser scenario (`pnpm dev`, or the Pages URL after the push)
  that says exactly what to press and what appears on screen.
- Determinism is mandatory when the change touches `src/engine`: the same seed and inputs give the
  same state hash.
- Training and eval changes: give the exact command, how long it should take, where the output
  lands (`data/runs/...`, `evals/results/...`) and one field to check in it.
- Commands must work in Windows PowerShell and bash (`pnpm ...`, `node ...` work in both).
- Never put secrets in the checklist.
