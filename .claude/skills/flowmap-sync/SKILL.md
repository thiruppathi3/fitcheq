---
name: flowmap-sync
description: Keep the committed flow maps in docs/flowmap in step with the code. Use before committing changes to code that a flow map covers, when `npm run flowmap:check` fails, when the pre-commit hook blocks a commit, or when asked to map a new or changed flow.
---

# Keep the flow maps up to date

Flow maps live in `docs/flowmap/` and are committed on purpose, so nobody has to rebuild them:
- `<name>.flow.json` is the map (steps, code names, descriptions, `file:line–endLine`, a hash of those lines, test reach).
- `<name>.map.html` is its page. It is generated from the JSON and the code; never edit it by hand.

The committed maps are hand-mapped, so keeping one right is a judgement, not a regenerate. (Code that carries `@flow` / `@step` tags can also be extracted with `npm run flowmap:extract`; see the `flowmap-author` skill.)

## Steps
1. Run `npm run flowmap:check`. If it says "up to date", stop.
2. For each stale step it lists, open the code at `file:line` and the step in the JSON, and decide:
   - **The code changed but the step still describes it.** Nothing to edit.
   - **The flow changed** (a step was added, removed, split, renamed or reordered; a branch or outcome changed). Edit the JSON: `symbol` is the real method name, `label` and `description` say what it does, `source.line`/`endLine` bracket the code, children are in call order, `testReach` is true only if an existing test reaches the step (check the tests; use `null` if unknown).
   - **Lines only moved.** Update `line`/`endLine`.
3. Run `npm run flowmap:sync -- --accept-hashes`. This records the new hashes and re-renders the page. Only run it after step 2, never to silence the check.
4. Run `npm run flowmap:check` again, then `npm run test:flowmap`.
5. Commit the JSON and the page together with the code change. The JSON diff shows exactly which hashes moved.

## Rules
- Do not edit the `.map.html` file or the `hash` values by hand.
- Do not delete a stale step to make the check pass; map what the code now does.
- New flow: add `docs/flowmap/<name>.flow.json` (validate with `node packages/flowmap/scripts/validate.mjs flow <file>`), then sync.
- Per-PR diff pages (`render.mjs --base --head`) go to the git-ignored `.flowmap/` folder; they are not committed.
