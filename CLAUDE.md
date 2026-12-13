# Notes for AI agents working in this repo

## Flow maps and the flowmap paradigm

New and changed features follow the flowmap paradigm: small named steps, a short orchestrator on top, tags in doc comments. The guide is `packages/flowmap/docs/PARADIGM.md`. Read it before writing or restructuring a feature.

- `npm run lint` in `native/` also runs the flowmap rules (warnings): a `@step` over 30 lines, 4 parameters or depth 3, and a vague name such as `handle…` on a `@step` or `@flow`. Fix them, or say why a step has to stay as it is.
- Split code by capability, not by line. Do not extract one-liners into functions of their own.
- Keep money in paise, as `inr(paise)` in `native/src/lib/format.ts` already does.
- Flow maps live in `docs/flowmap/` and are committed. `npm run flowmap:check` fails when code behind a mapped step changed. A pre-commit hook runs it; enable it once per clone with `npm run flowmap:hooks`, and skip it only deliberately with `git commit --no-verify`. Use the `flowmap-sync` skill: review each stale step, update the map, then sync. Maps whose `generator.name` is `flowmap-typescript` (Sign in, Add member) are extracted from tagged code: regenerate them with the command `flowmap:check` prints, never edit them. Never run `flowmap:sync -- --accept-hashes` without reading the steps first.
- To see what a change does to the flows, run `npm run flowmap:coverage` (about 30 seconds, writes `.flowmap/coverage/coverage-final.json`), then `npm run flowmap:diff -- --base main --coverage .flowmap/coverage/coverage-final.json` and open `.flowmap/diff/diff.html` (git-ignored), or read `.flowmap/diff/diff.json`. Review each deviation before reading the line diff.
- Skills: `flowmap-author` when writing or changing a feature, `flowmap-review` when reviewing a change (for example one an agent wrote), `flowmap-sync` when a committed map is stale. They ship with the module in `packages/flowmap/skills/`; `npm run flowmap:skills` copies them into `.claude/skills/` (the test run checks the copies match).
- The pilot flows in the paradigm are Sign in and Add member (tagged, committed as extracted maps) and Record payment (tagged and extractable; its committed map is still hand-mapped because it also covers the database side). The server side of Add member (`create-login.flow.json`, the Edge Function) is hand-mapped; the extracted flow links to it by its label. Elsewhere, do not restructure code just to fit the paradigm; follow it when you next change a feature.
- This work is on the fork branch `feature/flowmap-phase1`. Do not push it to the prod repo (`upstream`), and do not open a pull request for it, unless the owner asks.
