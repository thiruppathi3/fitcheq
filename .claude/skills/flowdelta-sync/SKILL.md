---
name: flowdelta-sync
description: Keep the committed flow maps in docs/flowdelta in step with the code. Use before committing changes to code that a flow map covers, when `npm run flowdelta:check` fails, when the pre-commit hook blocks a commit, or when asked to map a new or changed flow.
---

# Keep the flow maps up to date

Flow maps live in `docs/flowdelta/` and are committed on purpose, so nobody has to rebuild them:
- `<name>.flow.json` is the map (steps, code names, descriptions, `file:line–endLine`, a hash of those lines, test reach).
- `<name>.map.html` is its page. It is generated from the JSON and the code; never edit it by hand.

Two kinds of map live there. Check which one is stale by looking at `generator.name` in the JSON:
- **`flowdelta-typescript`** (`sign-in` and `add-member`) was extracted from tagged code. Never edit it. Fix the tags or the code, then regenerate it with the `fix:` command that `npm run flowdelta:check` prints (add `--coverage .flowdelta/coverage/coverage-final.json` after `npm run flowdelta:coverage` to keep the test flags), then `npm run flowdelta:sync`.
- **`hand-mapped`** (`record-payment`, and `create-login`, the server side of Add member) is written by hand, so keeping it right is a judgement: follow the steps below.

## Steps
0. **Check flowdelta is set up first.** Run `npm run flowdelta:setup -- --check`. Setup puts in place the agent guard (it stops an agent skipping a pre-commit check with `--no-verify`) and the installed skills. The git pre-commit hook is **optional and off by default**: setup does not install it and the check does not report it, so do not add it or ask for it. If the guard or the skills are missing, stop, tell the person what, and ask their OK to run `npm run flowdelta:setup` (it adds one hook entry to `.claude/settings.json` and copies the skills; no git config). Do not carry on until the check passes, unless the person says to continue without it; then say so in your summary.
1. Run `npm run flowdelta:check`. If it says "up to date", stop.
2. For each stale step it lists, open the code at `file:line` and the step in the JSON, and decide:
   - **The code changed but the step still describes it.** Nothing to edit.
   - **The flow changed** (a step was added, removed, split, renamed or reordered; a branch or outcome changed). Edit the JSON: `symbol` is the real method name, `label` and `description` say what it does, `source.line`/`endLine` bracket the code, children are in call order, `testReach` is true only if an existing test reaches the step (check the tests; use `null` if unknown).
   - **Lines only moved.** Update `line`/`endLine`.
3. Run `npm run flowdelta:sync -- --accept-hashes`. This records the new hashes and re-renders the page. Only run it after step 2, never to silence the check.
4. Run `npm run flowdelta:check` again, then `npm run test:flowdelta`.
5. Commit the JSON and the page together with the code change. The JSON diff shows exactly which hashes moved.

## Rules
- Do not edit the `.map.html` file or the `hash` values by hand.
- Do not delete a stale step to make the check pass; map what the code now does.
- New flow: add `<name>.flow.json` anywhere under `docs/flowdelta/` (`sync` moves it into its feature's folder and writes its page beside it) (validate with `node packages/flowdelta/scripts/validate.mjs flow <file>`), then sync.
- Per-PR diff pages (`render.mjs --base --head`) go to the git-ignored `.flowdelta/` folder; they are not committed.
