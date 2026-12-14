# flowdelta

Turn tagged code into a click-to-expand **flow mind map**, and show every pull request as a **before / after mind-map diff** that points at the exact step where the flow deviates.

Status: **pre-release**. Working: the three JSON contracts and validator, the TypeScript extractor, hand-written maps with a hash check, the differ and the viewer (single flow, before/after diff, whole-application page, coverage panel), the coverage-gap report, ESLint rules, the agent guard (and an optional, opt-in git commit hook), the author, review and sync skills, and, on the whole-application page, following a portal to the flow it leads to and back. Not yet: the GitHub Action / PR comment and publishing. The plan is in the host repository's `docs/dev-paradigm-plan.md`.

## The idea in one minute
- Code is written as small **steps** (one business capability each). A **flow** is the steps that follow one **entry-point event** (a tap, a route, an action) to an **outcome**. A **feature** is a collection of flows. Flows are grouped by **actor**.
- Entry points and key steps are tagged in ordinary doc comments (`@flow`, `@step`, ...), so the tags work in any language.
- An **extractor adapter** reads the tags and emits `flow.json`. A **differ** compares two `flow.json` files and emits `diff.json`. A **renderer** draws both as a horizontal, curved mind map.

```
 source ──extract──▶ flow.json ──┬──render──▶ flow-map.html
                                 └──diff(base,head)──▶ diff.json ──render──▶ before/after view
```

## The words, in short
| Term | Meaning |
| --- | --- |
| **Actor** | Who starts a flow (Owner, Customer, System...). Set by the project in the config. |
| **Feature** | A named set of flows about one business capability ("Checkout"). |
| **Flow** | One entry-point event (the **trigger**: a tap, a route, a server action, a schedule...) followed to its outcomes. |
| **Step** | One function that does one job; the unit the map draws. Helpers inside it are not drawn. |
| **Outcome** | An end of a flow, `ok` or `error`. |
| **Portal** | A step that continues in another flow. Follow it with **Open** or a right-click, and come back with **◂ Back** (see [docs/VIEWER.md](docs/VIEWER.md)). |
| **Layer** | Where a step runs (ui, client, auth, business, api, db...), shown as a colour. |

The full glossary, the shapes, the colour codes, the test marks and the viewer's controls are in [docs/VIEWER.md](docs/VIEWER.md).

## The paradigm

How to split code into steps, name them and tag them: [docs/PARADIGM.md](docs/PARADIGM.md).

## Extract a map from tagged code

```
node scripts/extract.mjs --config flowdelta.config.json --root . --out .flowdelta/extracted.flow.json --page .flowdelta/extracted.map.html [--strict]
```

Reads the `@flow` / `@step` tags (see the paradigm guide) with the TypeScript adapter, prints problems (flows missing a trigger, names outside the config, steps no flow reaches, flows with no outcome), and writes a valid `flow.json`. Exit 1 on errors, or on any warning with `--strict`. Set `tsconfig` in the config so path aliases resolve.

## Commit an extracted map

```
node scripts/extract.mjs ... --coverage .flowdelta/coverage/coverage-final.json --write-map docs/flowdelta/sign-in.flow.json --only sign-in-account/LoginScreen
```

Writes the flows whose id starts with `--only` into one map file (it will not overwrite a hand-written map without `--force`), then `sync` renders its page. `check` re-extracts and reports **drift** if a committed extracted map no longer matches the code (a tag edited, a step added or removed), which line hashes alone cannot see. Test reach and the generator version are ignored by that comparison. To fix drift, run the same `--write-map` command again.

## Test reach

Add `--coverage <coverage-final.json>` to `extract.mjs` or `diff.mjs` (an Istanbul report from running the tests on the same code: jest, vitest, nyc and c8 all write one). Each node then gets `testReach`: `true` if a test ran at least one statement in its lines, `false` if it has statements and none ran, `null` if the report does not mention the file or the lines hold no statement. An exit is judged on its own line, so an untested error branch shows up even when its flow is tested. It means the code ran, not that a test would fail if it broke. A report describes one checkout, so with `diff.mjs --head <ref>` it is ignored and the flags stay unknown.

## Review a change as a before/after diff

```
node scripts/diff.mjs --base main [--head <ref>] --config flowdelta.config.json --root . [--out-dir .flowdelta/diff] [--fail-on-change]
```

Extracts the flows at the base ref (unpacked with `git archive` into a temporary folder; your working tree is not touched) and at the head (the working tree, or `--head <ref>`), compares them, and writes `diff.html` (before on top, after below, the changed area shaded, a bar to step through each deviation), plus `diff.json` for agents and the two `flow.json` files. It prints the deviations and exits 0, so it is informational; `--fail-on-change` makes any change exit 1. A base ref with no tags yet shows every flow as added.

## The contracts (v1)
| File | Schema | Meaning |
| --- | --- | --- |
| `flow.json` | [`schemas/flow.schema.json`](schemas/flow.schema.json) | Flows, each a tree of nodes (`entry`, `step`, `branch`, `outcome`, `portal`) with source location, body hash and test reach. Emitted by every adapter |
| `diff.json` | [`schemas/diff.schema.json`](schemas/diff.schema.json) | Per flow, the ordered list of deviations (`added`, `removed`, `changed`, `moved`) with the path from the flow root, before/after snapshots and test reach. Read by the renderer and by AI reviewers |
| `flowdelta.config.json` | [`schemas/config.schema.json`](schemas/config.schema.json) | Project settings: source globs, actors, layers, entities, features, lint limits. **All project-specific names live here, never in the tool** |

The schemas are closed (`additionalProperties: false`) and versioned (`schemaVersion: 1`). A change that breaks them means a new major schema version.

## Set up (the first step)
```bash
node scripts/setup.mjs --root <project>            # fix what is missing
node scripts/setup.mjs --root <project> --check    # change nothing; exit 1 if anything is missing
node scripts/setup.mjs --root <project> --hooks    # also install the optional git pre-commit hook
```
It makes sure two things are in place in the project:
1. **The agent guard**, a Claude Code hook in `.claude/settings.json` (`scripts/guard-commit.mjs`) that refuses `git commit --no-verify`, `-n`, and changes to `core.hooksPath` when an agent tries them. It does not affect a person's own terminal. It is a guard rail against shortcuts, not a security boundary.
2. **The skills**, copied to where agents read them.

And, **only if you pass `--hooks`**, a third:
3. **The git pre-commit hook**, which runs the map check before every commit (`.githooks/pre-commit`, with `core.hooksPath` pointing at it). It is **opt-in and off by default**: plain setup never installs it, and `--check` does not report it missing, so a project that does not want a commit hook is never given one. It is a setting of each clone, so if you want it, everyone who clones the project runs `setup --hooks` once.

The skills run `setup --check` before they start. The two that write (author and sync) stop until it passes, and the review skill, which is read-only, reports it as a finding. CI is the real backstop: it runs the same map check for commits that skipped a hook.

## Lint
ESLint rules for tagged code: size ceilings on `@step` functions and vague names on `@step` and `@flow` functions. They read the limits from the `lint` section of the config and report warnings. See [Lint in the guide](docs/PARADIGM.md#lint).

## Try it
```bash
cd packages/flowdelta
npm ci
npm test                                                    # schemas, validator and portability check
node scripts/validate.mjs flow fixtures/flow.sample.json    # validate any file
node scripts/validate.mjs diff fixtures/diff.sample.json
node scripts/validate.mjs config fixtures/config.sample.json
```

## Staying portable
The module must not know which project hosts it. `scripts/check-portable.mjs --root <dir> --terms a,b` fails if any file under `<dir>` contains one of the given terms. The host project passes its own names (see the host's root `package.json`); the module holds none. Tests use only the generic fixtures in `fixtures/`.

## Integration steps
The tool is not published yet, so today it is a folder you copy in (`packages/flowdelta/`) and run with `node scripts/<name>.mjs` (or npm scripts that wrap them).
1. Run **setup** (above): the agent guard and the skills (add `--hooks` if you want the optional commit hook). This comes first.
2. Fill in `flowdelta.config.json` (sources, actors, layers, entities, `layout`, `overviewPage`, `coverage`).
3. Tag entry points (`@flow`, `@feature`, `@actor`, `@trigger`) and key steps (`@step`), or hand-write maps in the maps folder.
4. `extract.mjs` reads tags, `sync.mjs` writes the pages and the whole-application page and files the maps, `check.mjs` verifies them, `gaps.mjs` lists code no flow covers.
5. `diff.mjs --base main` shows a change as a before/after map.
6. Later: the GitHub Action so each PR gets the diff.

## Coverage gaps
`node scripts/gaps.mjs` (`npm run flowdelta:gaps` here) lists the source files that no committed flow points at, read with ts-morph from every map (hand-mapped and extracted). `--functions` also lists functions inside mapped files that no step covers; `--json` prints it for tools; `--strict` exits 1 while a gap is left. Code you decided not to map goes in the config's `coverage.ignore` as `{ "glob", "reason" }`, so what remains in the list is a real gap, and each reason is reviewable. `coverage.scope` limits the files considered (default: `sources.include`). It does not judge whether a covered file has a flow for every handler in it.

The **Coverage** button on the whole-application page opens the same report as a panel (percentage, files in no flow, functions no step covers, what was ignored and why). On a diff page the button shows `before% → after%` and the panel compares the two versions: new code in no flow, files now in a flow, new functions no step covers. Each side is measured with the maps committed at that ref plus the flows extracted from tags there, against the source at that ref; the current config's `coverage` rules apply to both.

## Zoom
Every page has − / + buttons in the header (30% to 250%). The percentage button fits the map to the width; shift-click returns to 100%. Keys `+`, `-` and `0`, and ctrl/cmd + wheel (or a trackpad pinch) zoom around the pointer. A plain wheel still scrolls.

## Where maps live
The tool arranges the maps folder (`outDir`) itself. With the default `layout: "by-feature"`, each map sits in a folder named after the feature most of its flows belong to (`Fees & payments` → `fees-payments/`), with its page beside it. `sync` moves a map that is somewhere else (and its page), removes folders left empty and refuses to overwrite a file of the same name; `check` fails and names the right place when a map is misplaced, without touching hashes. Nobody files maps by hand: write a map anywhere under the folder and run `sync`. `layout: "flat"` turns this off (the tool still reads sub-folders). The generated whole-application page (`overviewPage`) stays at the top. Flow ids must be unique across all folders.

## The whole-application page
Set `overviewPage` in the config (for example `"docs/flowdelta/flowdelta-app-flow.html"`, a path from the repo root) and `sync` also writes one page that holds **every committed flow**, grouped as application > actor > feature > flow > steps. It opens with the actors and features open and each flow closed; click a flow to open all its steps. A "goes to flow" step (a portal) can be followed with **Open** in the side panel or by right-clicking it and choosing **Go to flow**; while you have followed one, a teal **◂ Back to <portal>** button stays in the top bar (the key **B**, the target flow's side panel and every right-click menu offer the same), and a flow that portals point to lists **Called from**, each caller clickable. Right-click any node and choose **Show flow from here** (or use the link in the side panel) to make that node the start of the view: the header shows the way down (`My app › Owner › Gym setup`), each part a link back to that level, and **Show entire view** returns to everything. `check` fails when that page is missing or out of date, like the per-map pages. Flow ids must be unique across all the maps in the folder (a second file reusing an id is reported).

```
node scripts/sync.mjs --root . --config flowdelta.config.json    # writes the maps' pages and the overview page
```

## Maps are committed, and checked
Flow maps are **kept in the repository on purpose** (`outDir` in the config, default `docs/flowdelta/`), so nobody has to rebuild them:

| File | What it is |
| --- | --- |
| `<name>.flow.json` | The map. Each node has the code's own name (`symbol`), a human `label` and `description`, `source` (file, line, endLine), a hash of those lines and test reach |
| `<name>.map.html` | Its page: self-contained, click to open next steps, details pane with description and code snippet. Generated; never edited by hand |

Two things are **not** committed: code snippets inside `flow.json` (they are read from the code when the page is rendered) and per-PR diff pages (`scratchDir`, default `.flowdelta/`, git-ignored).

**Staying fresh.** `check` recomputes each node's hash from the current code and re-renders each page in memory:
```bash
node scripts/check.mjs --dir docs/flowdelta --root .     # exit 1 and a list of stale steps if the map fell behind
node scripts/sync.mjs  --dir docs/flowdelta --root .     # re-render the pages
node scripts/sync.mjs  --dir docs/flowdelta --root . --accept-hashes   # after confirming the map still describes the changed code
```
Three layers keep it honest: an optional **git pre-commit hook** (`.githooks/pre-commit`, opt-in with `setup --hooks`, enabled per clone), the same check in **CI**, and an **agent skill** (`flowdelta-sync`) that tells an agent how to review a stale step and update the map. Optionally add a Claude Code hook that runs the check before any `git commit`:
```json
{ "hooks": { "PreToolUse": [ { "matcher": "Bash", "hooks": [ { "type": "command", "command": "case \"$CLAUDE_TOOL_INPUT\" in *'git commit'*) npm run --silent flowdelta:check ;; esac" } ] } ] } }
```
Limits: with hand-mapped flows, `check` can only see that code behind a *mapped* step changed. It cannot see brand-new code that belongs in a flow; the extractor (Phase 4) closes that gap.

Per-PR diff pages:
```bash
node scripts/render.mjs --base docs/flowdelta/x.flow.json --head <head.flow.json> --root . --git-base main -o .flowdelta/diff.html
```

## Licence
MIT, see [LICENSE](LICENSE).
