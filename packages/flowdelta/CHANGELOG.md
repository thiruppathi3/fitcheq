# Changelog

## Unreleased
- **Renamed from `flowmap` to `flowdelta`** (the change in the flow). Folder, config file (`flowdelta.config.json`), npm scripts (`flowdelta:*`), the generator name in extracted maps (`flowdelta-typescript`), the skills (`flowdelta-author`, `flowdelta-review`), the ESLint rule prefix (`flowdelta/…`), the maps folder (`docs/flowdelta/`) and the scratch folder (`.flowdelta/`) all follow. The tags (`@flow`, `@step`, …) and the schemas' contents are unchanged. Earlier entries below were written before the rename.
- Phase 1: module skeleton, `flow.json` / `diff.json` / config v1 schemas, validator, portability check.
- Phase 4: TypeScript extractor (`scripts/extract.mjs`, ts-morph) reads `@flow` / `@step` tags and inline `@outcome` / `@when` / `@calls` / `@links` comments and writes a valid `flow.json`; config gains optional `tsconfig`.
- Phase 5: `scripts/diff.mjs` compares the flows at a git ref with the head (working tree or another ref) and writes `diff.html`, `diff.json` and both `flow.json` files; a changed start node is now readable in the diff view.
- Phase 7: `flowdelta-author` and `flowdelta-review` skills (`skills/`), `scripts/install-skills.mjs` to copy them where an agent reads skills; `diff.mjs` lists changed files that no flow covers.
- Test reach: `--coverage` (Istanbul JSON) on `extract.mjs` and `diff.mjs` sets `testReach` per node; own-line `//` tags before a closing brace now apply to the line above.
- Sign in tagged and extracted: `@actor A, B` gives a flow per actor with `@for` to keep steps to one actor; `@calls path#name`; `useCallback` steps; calls through import aliases; exits judged on their last statement or branch arm; `--write-map` / `--only`; `check` reports drift of extracted maps.
- Viewer: a green or red outline outside each node shows tested or not tested (no ring when unknown), next to the existing text; legend updated.
- Extractor: a `@links` target may be a hand-mapped flow committed in the maps folder (for code the extractor cannot read, such as a server function), not only a flow it extracted itself.
- ESLint rules (`eslint/index.cjs`): `flowdelta/step-size` and `flowdelta/step-name`, for functions tagged `@step` or `@flow`; limits come from the config's `lint` section; warnings by default. `lint.paths` is now optional.
- Viewer: the green outline is gone; only untested nodes get a dashed red outline (tested and unknown nodes stay plain), plus the "no test" text.
- Setup (`scripts/setup.mjs`): checks and fixes the git pre-commit hook, the Claude Code guard against `--no-verify` (`scripts/guard-commit.mjs`, a PreToolUse hook), and the installed skills. The author and sync skills stop until `setup --check` passes; the review skill reports it.
- Guard: refuses any abbreviation of `--no-verify` that git accepts, `--config-env` and every other option that sets `core.hooksPath`, and finds `git` behind wrappers (`env -i`, `sudo -u x`, `timeout`, `xargs`, backticks, `$(...)`); `-uno` is no longer mistaken for `-n`. Found by the code review.
