---
name: flowdelta-author
description: Write or change a feature the flowdelta way, so a reviewer can follow it as a flow. Use when adding or restructuring a feature, when asked to split code into steps, tag it, or map a flow, and before handing over a change that touches a flow.
---

# Write a feature the flowdelta way

The rules and tags are in the paradigm guide (`docs/PARADIGM.md` in the flowdelta module). Read it first if you have not this session. This skill is the working order.

## Steps
0. **Check flowdelta is set up. Do this before anything else.** Run `npm run flowdelta:setup -- --check` (or `node <flowdelta>/scripts/setup.mjs --check`). Setup puts in place the agent guard (it stops an agent skipping a pre-commit check with `--no-verify`) and the installed skills. The git pre-commit hook is **optional and off by default**: setup does not install it and the check does not report it, so do not add it or ask for it. If the guard or the skills are reported missing, **stop and tell the person** what is missing and ask their OK to run `npm run flowdelta:setup`. It adds one hook entry to `.claude/settings.json` and copies the skills; nothing else, and no git config. Do not start the work until the check passes. Carry on without it only if the person says so in so many words, and say in your summary that it was skipped.
1. **Find the flow.** Run the extractor to see which flows exist (`npm run flowdelta:extract`, or `node <flowdelta>/scripts/extract.mjs --config flowdelta.config.json`), and look in the maps folder for hand-mapped ones. Reuse a flow rather than starting a second one for the same event.
2. **Run the tests that cover it now**, so you know what "unchanged behaviour" means.
3. **Shape the code.** An orchestrator that only calls named steps, and steps that each do one capability.
   - Split when a piece has its own reason to change, different data in or out, is reused, can be tested alone, or cannot be described without "and".
   - Do not split one-liners, formatters, guard clauses or loop bodies.
   - Names are a verb and a noun (`checkPaymentForm`, not `handle` or `process`). Business rules are pure: inputs in, result out; database, network and screen stay at the edges.
4. **Tag it.**
   - The entry: `@flow` `@feature` `@actor` `@trigger <type> "<text>"` (all four are required) and `@touches` if known.
   - Each step: `@step <what it does>  @layer <layer>`.
   - Every exit: a `// @outcome ok|error <what the person sees>  @when <why>` comment on its line, including the error exits.
   - Wiring the code cannot show: `// @calls name`. Another flow: `// @links <flow>`.
   - Use only actors, layers, features and entities from `flowdelta.config.json`. If one is genuinely new, add it to the config and say so in your summary.
5. **Run the extractor again** and fix every problem it reports for your flow (missing trigger, name outside the config, step no flow reaches, flow with no outcome).
6. **Keep committed maps fresh.** `npm run flowdelta:check` says which map is stale. A map written by the extractor is regenerated (use the `fix:` command it prints), never edited; a hand-mapped one follows the `flowdelta-sync` skill. Never accept new hashes without reading the stale steps.
7. **Read your own diff.** Run `npm run flowdelta:coverage`, then `npm run flowdelta:diff -- --base <base ref> --coverage <the coverage-final.json it wrote>`, and open the diff. Check the test flags on every step and exit you added or changed: an untested exit means a test is missing. The deviations must be exactly what you meant to change. Anything surprising is a bug or a missing tag.
8. **Run the project's tests and checks**, then summarise: the flows you touched, and each deviation in one line.

## Rules
- Restructuring must not change behaviour. If it must, say so and ask first.
- Tags are comments. Do not change code only to make a tag fit.
- Do not tag everything: only steps a reviewer would want to see. Private helpers stay inside their step.
- Do not edit generated pages or `hash` values by hand.
