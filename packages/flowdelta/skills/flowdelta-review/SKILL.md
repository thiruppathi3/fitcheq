---
name: flowdelta-review
description: Review a change as a flow diff first and as lines second. Use when asked to review a branch, pull request or set of changes, to check what an AI agent changed, or to validate a change against what was asked.
---

# Review a change as a flow diff

The map shows tagged steps only, so it is the front door to a review, not the whole review. Work in this order, and say clearly what you could not check.

## Steps
0. **Check flowdelta is set up.** Run `npm run flowdelta:setup -- --check` (or `node <flowdelta>/scripts/setup.mjs --check`). Reviewing is read-only, so do not fix anything here. If it reports something missing (the guard against `--no-verify`, the installed skills), put that first in your report as a finding: commits in this clone can skip a pre-commit check, and the person should run `npm run flowdelta:setup`. The git pre-commit hook is optional and off by default, so it is not a finding. Then carry on with the review.
1. **Know the intent.** What was the change supposed to do? Take it from the task or pull request text. If you cannot find it, say so; you can still describe what changed but not whether it is right.
2. **Build the diff.** First run the tests with coverage (`npm run flowdelta:coverage`) so each step gets a test flag, then `npm run flowdelta:diff -- --base <base ref> --coverage <the coverage-final.json it wrote>` (the base defaults to `main` only if you omit `--base`; use the working tree as the head so the coverage matches the code; with `--head <ref>` the flags stay unknown). It prints each deviation and the files changed outside any flow, and writes `.flowdelta/diff/diff.html` (for a person) and `.flowdelta/diff/diff.json` (for you). Tell the person where the page is.
3. **Go through the deviations in order.** For each one in `diff.json`: read the code before (`git show <base>:<file>`) and after (`before` and `after` give file and line), say in one sentence what the behaviour change is, and give a verdict:
   - *expected*: it is what was asked;
   - *unexpected*: nobody asked for it;
   - *question*: you cannot tell; say what you need to know.
   Look especially at **moved** steps (order matters: a check that now runs after the save is a bug) and **removed** steps (lost behaviour).
4. **Check every exit.** Each new branch must end in an outcome the person sees, including the error case. A new failure path with no outcome is a finding.
5. **Check tests.** For each changed or added step, look at its test flag (`testReach`): `true` means some test ran at least one line of it, `false` means no test ran any of it, unknown means there was no coverage run or the file is not in the report. `true` only means the code ran, not that a test would fail if it broke: for each changed step, find a test that checks the new behaviour, and recommend one if there is none. Treat a `false` exit (an error branch no test reaches) as a finding.
6. **Read what the map cannot see.** The files listed as changed outside any flow have no map; read their line diff in full. Also note when code changed and the diff shows no deviation: either it is behaviour-neutral, or that code is not tagged.
7. **Check the paradigm rules** (the review checklist in `docs/PARADIGM.md`): an orchestrator doing work itself, a vague name, a step doing two jobs, a flow with no trigger or no outcome, a tag that says one thing while the code does another.
8. **Check freshness.** `npm run flowdelta:check`. A stale map means the change did not update it; that is a finding.
9. **Then read the line diff** for the steps that changed.

## Report
- First line: the verdict (approve, changes requested, or questions) and why in one sentence.
- A table of deviations: step, change, one-sentence behaviour, verdict.
- Findings, most serious first, each with `file:line`.
- Files not covered by any flow, and anything you could not verify.

## Rules
- Reviewing is read-only: do not edit code, tags or maps, and do not accept hashes.
- Do not approve because the map looks tidy. The map is generated from tags the author wrote; judge the code.
- Do not invent a deviation or a test result: if a tool failed or a ref was missing, say so.
