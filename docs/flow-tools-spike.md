# Phase 0b: tool spike (graph-diff and cograph)

Date: 2026-12-13. Part of [dev-paradigm-plan.md](dev-paradigm-plan.md). Question: can an existing tool give us the step-level flow map and the before/after deviation diff, or do we build `flowdelta`?

**Answer: build our own thin tool. Borrow four ideas from graph-diff (section 4).**

## 1. What I did
| Tool | Version / date | How I tested it |
| --- | --- | --- |
| [graph-diff](https://github.com/007vasy/graph-diff) (MIT) | 0.1.0, last commit 2026-10-05 | Cloned into a scratch folder, `npm ci --ignore-scripts` (no install scripts run), built, ran `export` on (a) a sample pricing repo with a feature branch that adds a loyalty step, changes the platform fee and re-orders nothing, and (b) a real Fitcheq range (`4e31bbd..99d9238`). Opened the exported site in headless Chrome |
| [cograph](https://github.com/thraenbe/cograph) (MIT, plus one proprietary component) | 1.4.4, last commit 2026-12-01 | **Not run**: it is a VS Code extension and VS Code is not installed here. Assessed from its README, `docs/` and source layout only. Treat its rows below as "documented", not "verified" |

## 2. graph-diff: verified results
Screenshot of the sample run: ![graph-diff on the sample pricing change](images/spike-graph-diff-sample.png)

What it did well (verified):
- **Works offline on local refs**: `graph-diff export --base main --head feature -o out/` gave a static site plus `summary.md` and `graph-0.json`, no GitHub access needed.
- **Found the right change set** in the sample: 2 functions added (`calculateLoyaltyDiscount`, `convertPointsToMoney`), 3 changed (`calculateCartPrice`, `calculatePlatformFee`, file top level), 2 new call edges. Correct.
- **Useful extras**: "test reach" (flags changed functions no test reaches, 0 of 4 here, correctly, since the sample has no tests), lcov coverage of new lines, a sticky PR comment and a commit status via its GitHub Action, `j`/`k` keys to jump between changed functions.
- Parses TypeScript/TSX (tree-sitter), so it handles this repo's language.

Where it falls short of our requirements (verified):
| Our requirement | graph-diff |
| --- | --- |
| Show only **functional steps**, no helper noise | No. It draws every function. On the real Fitcheq range the "changed functions" were `as`, `asNew`, `guarded`, `secrets`, `client`, `passwordOf`, `day`, `back`: small helpers of one test script, so the call graph says little about the flow |
| **Actor → feature → flow → step** hierarchy from entry points | No concept of it. Output is a flat call graph |
| **Horizontal curved mind map** | No. It is a 3D force-directed graph. Labels overlap (see `calculatePlatformFee` / `calculateLoyaltyDiscount` in the screenshot) and the layout moves between runs |
| **Before (top) / after (bottom)** panes | No. One merged graph coloured green/amber/red |
| **Deviation path** from the root to the first changed node, re-root | No. You can pick a node and a depth, but there is no "where did the flow first differ" |
| **Moved / re-ordered** step marker | No (added, modified, removed only) |
| Machine-readable for AI review | Partly: `graph-0.json` exists, but it has no versioned schema documented as a contract that I could find |
| Private by default | Its Action publishes to GitHub Pages by default; it refuses private repos unless `allow-private-pages` is set. Artifact mode exists. Fine, but needs care |

## 3. cograph: documented results (not run)
- VS Code extension: a "metro map" of functions and calls, TS/JS/Python/Java/C++, force layouts, class and folder overlays, git-status colours.
- **Pull requests**: sidebar lists PRs (via `gh`), opens the PR's commit read-only, and **colours changed files** green/orange/red. The README describes the diff at file level; I could not confirm function-level or edge-level diff colouring from it (the earlier search summary suggested it, so treat that as unconfirmed).
- **MCP server** so an agent can query the graph, and a headless Markdown/TSV export of the call-graph context.
- **Licence note**: the repo is MIT, but the marketplace build also ships a **proprietary "PR Tour" component** (`COMMERCIAL-COMPONENT.md`). The open build omits it. Not a blocker, but we should not depend on it.
- Same gaps as graph-diff against our requirements: raw call graph, no step tagging, no entry-point hierarchy, no before/after mind-map panes. It also lives only inside VS Code, so a reviewer cannot open it from a PR comment.

## 4. Ideas worth borrowing
1. **Test reach per changed step.** Show "no test reaches this step" in the side panel and diff.json. Cheap and valuable for reviewers.
2. **Sticky PR comment + commit status** linking to the page, as graph-diff's Action does.
3. **Private by default**: publish as a workflow artifact, not Pages, unless the repo opts in.
4. **Jump keys** (next/previous changed node) in the diff view, matching our deviation list.
5. **Agent access**: both tools expose structured output for agents; ours is `flow.json` / `diff.json`. An MCP server is a possible later addition (cograph does this).
6. **Parser choice**: graph-diff uses tree-sitter (many languages). We stay with `ts-morph` for v1 (exact TypeScript types, JSDoc tags), and keep tree-sitter as a candidate for later language adapters.

## 5. Decision for the plan
- **Build `flowdelta`** as planned. Neither tool offers step-level tagging, the actor/feature/flow hierarchy, the curved mind map, or the before/after deviation view, and those are the point of the project.
- **No hard dependency** on either tool. graph-diff could optionally run in CI beside ours as a raw call-graph view, but I recommend not adding it now (it publishes code to Pages by default and would duplicate our PR comment).
- Update the plan: add "test reach per step" to the diff view and to `diff.json`; default publishing to artifact; Phase 1 can start.

## 6. Limits of this spike
- cograph was not run (no VS Code here). Re-check it if someone installs the extension; it would only change the "borrow" list, not the decision.
- graph-diff was tried on one small sample and one real Fitcheq range, not on a large repo or a real PR via `gh`.
- Version numbers and "last commit" dates are as cloned today and will age.
