# Changelog

## Unreleased
- Phase 1: module skeleton, `flow.json` / `diff.json` / config v1 schemas, validator, portability check.
- Phase 4: TypeScript extractor (`scripts/extract.mjs`, ts-morph) reads `@flow` / `@step` tags and inline `@outcome` / `@when` / `@calls` / `@links` comments and writes a valid `flow.json`; config gains optional `tsconfig`.
- Phase 5: `scripts/diff.mjs` compares the flows at a git ref with the head (working tree or another ref) and writes `diff.html`, `diff.json` and both `flow.json` files; a changed start node is now readable in the diff view.
- Phase 7: `flowmap-author` and `flowmap-review` skills (`skills/`), `scripts/install-skills.mjs` to copy them where an agent reads skills; `diff.mjs` lists changed files that no flow covers.
