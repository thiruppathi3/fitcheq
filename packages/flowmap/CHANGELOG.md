# Changelog

## Unreleased
- Phase 1: module skeleton, `flow.json` / `diff.json` / config v1 schemas, validator, portability check.
- Phase 4: TypeScript extractor (`scripts/extract.mjs`, ts-morph) reads `@flow` / `@step` tags and inline `@outcome` / `@when` / `@calls` / `@links` comments and writes a valid `flow.json`; config gains optional `tsconfig`.
