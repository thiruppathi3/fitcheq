# flowmap

Turn tagged code into a click-to-expand **flow mind map**, and show every pull request as a **before / after mind-map diff** that points at the exact step where the flow deviates.

Status: **pre-release (Phase 1 of the plan)**. Only the contracts exist so far: three JSON schemas, a validator and a portability check. The extractor, differ and renderer come in later phases. See the plan in the host repository's `docs/dev-paradigm-plan.md`.

## The idea in one minute
- Code is written as small **steps** (one business capability each). A **flow** is the steps that follow one **entry-point event** (a tap, a route, an action) to an **outcome**. A **feature** is a collection of flows. Flows are grouped by **actor**.
- Entry points and key steps are tagged in ordinary doc comments (`@flow`, `@step`, ...), so the tags work in any language.
- An **extractor adapter** reads the tags and emits `flow.json`. A **differ** compares two `flow.json` files and emits `diff.json`. A **renderer** draws both as a horizontal, curved mind map.

```
 source ──extract──▶ flow.json ──┬──render──▶ flow-map.html
                                 └──diff(base,head)──▶ diff.json ──render──▶ before/after view
```

## The contracts (v1)
| File | Schema | Meaning |
| --- | --- | --- |
| `flow.json` | [`schemas/flow.schema.json`](schemas/flow.schema.json) | Flows, each a tree of nodes (`entry`, `step`, `branch`, `outcome`, `portal`) with source location, body hash and test reach. Emitted by every adapter |
| `diff.json` | [`schemas/diff.schema.json`](schemas/diff.schema.json) | Per flow, the ordered list of deviations (`added`, `removed`, `changed`, `moved`) with the path from the flow root, before/after snapshots and test reach. Read by the renderer and by AI reviewers |
| `flowmap.config.json` | [`schemas/config.schema.json`](schemas/config.schema.json) | Project settings: source globs, actors, layers, entities, features, lint limits. **All project-specific names live here, never in the tool** |

The schemas are closed (`additionalProperties: false`) and versioned (`schemaVersion: 1`). A change that breaks them means a new major schema version.

## Try it
```bash
cd packages/flowmap
npm ci
npm test                                                    # schemas, validator and portability check
node scripts/validate.mjs flow fixtures/flow.sample.json    # validate any file
node scripts/validate.mjs diff fixtures/diff.sample.json
node scripts/validate.mjs config fixtures/config.sample.json
```

## Staying portable
The module must not know which project hosts it. `scripts/check-portable.mjs --root <dir> --terms a,b` fails if any file under `<dir>` contains one of the given terms. The host project passes its own names (see the host's root `package.json`); the module holds none. Tests use only the generic fixtures in `fixtures/`.

## Integration steps (target, once the CLI exists)
1. `npm i -D flowmap`, then `npx flowmap init`.
2. Fill in `flowmap.config.json` (sources, actors, layers, entities).
3. Tag entry points (`@flow`, `@feature`, `@actor`, `@trigger`) and key steps (`@step`).
4. `npx flowmap lint` and `npx flowmap render`.
5. Add the GitHub Action so each PR gets the before/after diff.

## Licence
MIT, see [LICENSE](LICENSE).

## Generated files are never committed
`flow.json`, `diff.json` and the HTML pages are developer conveniences, created on demand and kept out of git (`outDir` in the config, default `.flowmap/`; the host project git-ignores it). Code snippets shown in the viewer are read from the code at render time (`--root`, and `--git-base <ref>` for the "before" code) and are never stored in `flow.json`.

```bash
node scripts/render.mjs --flow .flowmap/x.flow.json --root . -o .flowmap/map.html
node scripts/render.mjs --base .flowmap/base.json --head .flowmap/head.json --root . --git-base main -o .flowmap/diff.html
```
